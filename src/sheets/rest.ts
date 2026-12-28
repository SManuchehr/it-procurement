// Firestore over plain HTTPS for places without the Firebase library (Google Apps Script). The person's own token goes
// with every request, so the same firestore.rules decide what is allowed.
import type { Db, Doc } from '../lib/db';
import type { Account } from '../lib/store';

export interface Answer { code: number; text: string }
export type Http = (method: 'get' | 'post', url: string, body?: unknown, token?: string) => Answer | Promise<Answer>;
export class Refused extends Error { constructor(public code: string, msg: string) { super(msg); } }

const enc = (v: any): Doc => v === null || v === undefined ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: fields(v) } };
const fields = (o: Doc) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enc(v)]));
const dec = (v: Doc): any => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? Number(v.doubleValue) : 'booleanValue' in v ? v.booleanValue : 'timestampValue' in v ? v.timestampValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? plain(v.mapValue.fields) : null;
const plain = (f?: Doc): Doc => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v as Doc)]));

export interface Store { get: (path: string) => Promise<Doc | undefined>; list: (col: string) => Promise<[string, Doc][]>; /** Records with the server time ts later than this. */ since: (col: string, ts: string) => Promise<[string, Doc][]>; db: Db }
export function restStore(http: Http, project: string, token: string, me: () => Account | null, host = 'https://firestore.googleapis.com', pre = ''): Store {
  const root = `projects/${project}/databases/(default)/documents`, url = host + '/v1/' + root;
  const call = async (method: 'get' | 'post', u: string, body?: unknown) => {
    const a = await http(method, u, body, token); if (a.code < 300) return JSON.parse(a.text || '{}');
    let e: any; try { e = JSON.parse(a.text); e = (Array.isArray(e) ? e[0] : e).error; } catch { /* not JSON */ }
    if (a.code === 404 && method === 'get') return null;
    throw new Refused(e?.status || String(a.code), e?.message || 'ответ базы ' + a.code);
  };
  const path = (p: string) => (pre + p).split('/').map(encodeURIComponent).join('/');
  /** The document and the time of its last change: it must still be the same when the changes are written. */
  const read = async (p: string) => { const d = await call('get', url + '/' + path(p)); return d ? { v: plain(d.fields), at: d.updateTime as string } : undefined; };
  return {
    get: async (p) => (await read(p))?.v,
    list: async (col) => { const out: [string, Doc][] = []; let next = ''; do { const r = await call('get', url + '/' + path(col) + '?pageSize=300' + (next ? '&pageToken=' + encodeURIComponent(next) : '')); for (const d of r?.documents || []) out.push([d.name.slice(d.name.lastIndexOf('/') + 1), plain(d.fields)]); next = r?.nextPageToken || ''; } while (next); return out; },
    since: async (col, ts) => { const r = await call('post', url + ':runQuery', { structuredQuery: { from: [{ collectionId: pre + col }], where: { fieldFilter: { field: { fieldPath: 'ts' }, op: 'GREATER_THAN', value: { timestampValue: ts } } }, orderBy: [{ field: { fieldPath: 'ts' } }], limit: 500 } }); return (r as any[]).filter((x) => x.document).map((x) => [x.document.name.slice(x.document.name.lastIndexOf('/') + 1), plain(x.document.fields)]); },
    db: {
      me,
      tx: async (f) => {
        for (let n = 0, was = ''; ; n++) {
          const seen = new Map<string, string>(), W: Doc[] = [], cond = (p: string) => (seen.has(p) ? { currentDocument: seen.get(p) ? { updateTime: seen.get(p) } : { exists: false } } : {});
          try {
            const r = await f({
              get: async (p) => { const d = await read(p); seen.set(p, d?.at || ''); return d?.v; },
              set: (p, v) => { W.push({ update: { name: root + '/' + pre + p, fields: fields(v) }, ...cond(p), ...(/^(journal|ledger)\//.test(p) && !v.restored ? { updateTransforms: [{ fieldPath: 'ts', setToServerValue: 'REQUEST_TIME' }] } : {}) }); },
              del: (p) => { W.push({ delete: root + '/' + pre + p, ...cond(p) }); },
            });
            if (W.length) await call('post', url + ':commit', { writes: W });
            return r;
          } catch (e: any) {
            // Someone changed the same data between reading and writing: do it all again on fresh data. A refusal by the rules is final once nothing has changed.
            const now = JSON.stringify([...seen]), retry = ['ABORTED', 'FAILED_PRECONDITION', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(e?.code) || (e?.code === 'PERMISSION_DENIED' && now !== was);
            if (!retry || n > 5) throw e; was = now;
          }
        }
      },
    },
  };
}

/** The Google identity of the person becomes a sign-in to the application's own Firebase project. */
export async function signIn(http: Http, key: string, google: string, host = 'https://identitytoolkit.googleapis.com'): Promise<{ token: string; email: string; name: string }> {
  const a = await http('post', host + '/v1/accounts:signInWithIdp?key=' + encodeURIComponent(key), { postBody: 'id_token=' + google + '&providerId=google.com', requestUri: 'http://localhost', returnSecureToken: true, returnIdpCredential: true });
  let j: any = {}; try { j = JSON.parse(a.text); } catch { /* not JSON */ }
  if (a.code >= 300 || !j.idToken) throw new Refused('SIGN_IN', j.error?.message || j.errorMessage || 'ответ входа ' + a.code);
  return { token: j.idToken, email: String(j.email || '').toLowerCase(), name: j.displayName || '' };
}
