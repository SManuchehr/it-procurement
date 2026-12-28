// One way to change data: a transaction. Everything is read again inside it, and nothing shows up on screen as saved
// until the server has accepted the whole set of changes. The rules check the plain fields next to the JSON text.
import { clone, uid } from './util';
import type { Account } from './store';
import { roleCan } from './roles';

export type Col = 'requests' | 'assets' | 'staff' | 'settings' | 'settings/org/templates' | 'suppliers' | 'rates' | 'files' | 'docs' | 'counters' | 'journal' | 'ledger' | 'budgets' | 'purchases' | 'archive' | 'roles' | 'public' | 'rights' | 'checks' | 'repairs' | 'inv' | 'prices' | 'tg' | 'tgseen' | 'tgcodes' | `files/${string}/parts`;
export type Doc = Record<string, any>;

/** Message for the user; anything else is shown as a technical error. */
export class Stop extends Error {}
export const need = (ok: unknown, msg: string): void => { if (!ok) throw new Stop(msg); };

/** What stands beside the JSON text of a record for the rules to see. */
const PLAIN: Record<string, string[]> = {
  requests: ['v', 'rev', 'status', 'dept', 'creator', 'empMail', 'exc', 'src', 'auto'],
  assets: ['rev', 'status', 'res', 'chk', 'holder', 'hmail', 'dept', 'inv', 'op'],
  staff: ['rev', 'dept'], settings: [],
};
/** Records with a version number: a stale copy cannot replace a newer one. */
const REV = ['requests', 'assets', 'staff', 'budgets', 'purchases', 'checks'];
const JSONED = (c: string) => c in PLAIN || c === 'settings/org/templates';

export function encode(col: string, o: Doc, by: string): Doc {
  const at = new Date().toISOString(), { id: _id, ...x } = o;
  if (!JSONED(col)) return { ...clone(x), by, at };
  const out: Doc = { json: JSON.stringify(col === 'settings' ? x : o), by, at };
  for (const k of PLAIN[col] || []) if ((k !== 'src' && k !== 'auto') || o[k]) out[k] = o[k] ?? (k === 'rev' ? 0 : k === 'chk' ? false : '');
  return out;
}
export function decode(col: string, id: string, v: Doc): Doc {
  if (typeof v.json !== 'string') return { ...v, id };
  let o: Doc = {};
  try { o = JSON.parse(v.json); } catch { /* a damaged record is shown empty rather than breaking the page */ }
  for (const k of PLAIN[col] || []) if (k in v) o[k] = v[k];
  // Written before version 4: no plain status yet.
  if ((col === 'requests' || col === 'assets') && !('status' in v)) o.legacy = true;
  return col === 'settings' ? o : { ...o, id };
}

/** Raw access used by one transaction. */
export interface Raw { get: (path: string) => Promise<Doc | undefined>; set: (path: string, v: Doc) => void; del: (path: string) => void }
export interface Db { me: () => Account | null; tx: <R>(f: (r: Raw) => Promise<R>) => Promise<R> }

export class T {
  private read = new Map<string, Doc | null>();
  private out = new Map<string, { col: Col; o: Doc | null }>();
  private plain = new Map<string, Doc>();
  private notes: { act: string; txt: string; ref?: string }[] = [];
  readonly op = uid(); readonly now = Date.now();
  constructor(private raw: Raw, readonly me: { email: string; name: string; role: string; dept?: string }) {}

  async get<X = any>(col: Col, id: string): Promise<X | undefined> {
    const k = col + '/' + id;
    if (this.out.has(k)) return (this.out.get(k)!.o as X) ?? undefined;
    if (!this.read.has(k)) { const v = await this.raw.get(k); this.read.set(k, v ? decode(col, id, v) : null); }
    const o = this.read.get(k); return o ? (clone(o) as X) : undefined;
  }
  async must<X = any>(col: Col, id: string, what: string): Promise<X> { const o = await this.get<X>(col, id); need(o, what + ': запись не найдена, возможно, её удалили'); need(!(o as Doc).legacy, 'Данные ещё не переведены в новый формат. Администратор делает это в «Настройки → Резервная копия»'); return o!; }
  /** Existing records must be read first: the version is taken from what was read. */
  put(col: Col, id: string, o: Doc) {
    const k = col + '/' + id, was = this.read.get(k);
    if (REV.includes(col)) o.rev = ((was && was.rev) || 0) + 1;
    if (col === 'assets') o.op = this.op;
    this.out.set(k, { col, o: { ...o, id } });
  }
  /** Write a record exactly as given (moving data, going back). */
  putRaw(path: string, v: Doc) { this.plain.set(path, v); }
  del(col: Col, id: string) { this.out.set(col + '/' + id, { col, o: null }); }
  /** Line of the common journal; every stock operation has to have one. */
  note(act: string, txt: string, ref?: string) { this.notes.push({ act, txt, ref }); }
  /** Next number of a counter, unique for people working at the same time. floor: the largest number known so far. */
  async next(key: string, floor = 0, n = 1): Promise<number> {
    const c = await this.get('counters', key), from = Math.max(c?.n || 0, c ? 0 : floor);
    this.put('counters', key, { n: from + n });
    return from + 1;
  }
  /** The price of a unit is kept apart from its card: everyone who sees the card could read it there. */
  private split(id: string, o: Doc | null): Doc | null {
    if (!o) { this.raw.del('prices/' + id); return o; }
    const { cost, cur, ...x } = o, sees = roleCan(this.me.role, 'commerce') && roleCan(this.me.role, 'stock'), was = this.read.get('assets/' + id);
    // A card from before version 4.7 changed by someone who may not see prices stays as it is until the prices are moved.
    if (!sees) return was && 'cost' in was ? { ...x, cost: was.cost, ...(was.cur ? { cur: was.cur } : {}) } : x;
    if (String(cost ?? '') !== '' || ('cost' in o && this.read.get('prices/' + id))) this.raw.set('prices/' + id, encode('prices', { id, cost: cost ?? '', cur: cur || '', op: this.op }, this.me.email));
    return x;
  }
  /** Hand the changes over; the server applies all of them or none. */
  flush() {
    const assets = [...this.out.entries()].filter(([, v]) => v.col === 'assets' && v.o).map(([k]) => k.split('/')[1]);
    if (this.notes.length || assets.length) {
      const N = this.notes.length ? this.notes : [{ act: 'Изменение', txt: '' }];
      this.put('journal', this.op, { act: N[0].act, txt: N.map((n) => n.txt).filter(Boolean).join('; ').slice(0, 1500), ref: N.find((n) => n.ref)?.ref || '', assets, name: this.me.name });
    }
    for (const [k, v] of this.out) {
      if (v.col === 'assets') v.o = this.split(k.split('/')[1], v.o);
      if (v.o) this.raw.set(k, encode(v.col, v.o, this.me.email)); else this.raw.del(k);
    }
    for (const [k, v] of this.plain) this.raw.set(k, v);
  }
}

export async function runOp<R>(db: Db, f: (t: T) => Promise<R>): Promise<R> {
  const me = db.me() || { email: '', name: '', role: 'admin' };
  return db.tx(async (raw) => { const t = new T(raw, me); const r = await f(t); t.flush(); return r; });
}

/** Database in memory, for work without an account and for tests. Transactions go one after another. */
export function memoryDb(docs: Map<string, Doc>, me: () => Account | null, saved?: () => void): Db {
  let line: Promise<unknown> = Promise.resolve();
  return {
    me,
    tx: (f) => {
      const p = line.then(async () => {
        const w: [string, Doc | null][] = [];
        const r = await f({ get: async (k) => docs.get(k), set: (k, v) => { w.push([k, v]); }, del: (k) => { w.push([k, null]); } });
        const was = w.map(([k]) => [k, docs.get(k)] as const);
        for (const [k, v] of w) if (v) docs.set(k, v); else docs.delete(k);
        try { saved?.(); } catch (e) { for (const [k, v] of was) if (v) docs.set(k, v); else docs.delete(k); throw e; }
        return r;
      });
      line = p.catch(() => {});
      return p;
    },
  };
}
