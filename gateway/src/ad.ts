// Everything that talks to Active Directory. Only LDAPS with a checked certificate: there is no option for anything else.
import { rootCertificates } from 'node:tls';
import { Client, InvalidCredentialsError, NoSuchObjectError, type Entry } from 'ldapts';
import type { Config } from './config.ts';

export type Code = 'dns' | 'down' | 'tls' | 'bind' | 'base' | 'other';
const TEXT: Record<Code, string> = { dns: 'Ошибка DNS: имя сервера не найдено', down: 'Сервер недоступен', tls: 'Ошибка TLS-сертификата', bind: 'Ошибка технической учётной записи или её пароля', base: 'Неверный Base DN или OU', other: 'Ошибка Active Directory' };
export class AdError extends Error { code: Code; detail: string; constructor(code: Code, detail = '') { super(TEXT[code]); this.code = code; this.detail = detail; } }
export function explain(e: any): AdError {
  if (e instanceof AdError) return e;
  const c = String(e?.code ?? ''), m = String(e?.message ?? e), d = (c && !/^\d+$/.test(c) ? c + ': ' : '') + m.slice(0, 200);
  if (/ENOTFOUND|EAI_AGAIN/.test(c + m)) return new AdError('dns', d);
  if (/CERT|SELF_SIGNED|UNABLE_TO|ALTNAME|ERR_TLS|ERR_SSL|EPROTO|ssl|certificate/i.test(c + ' ' + m)) return new AdError('tls', d);
  if (/ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|timeout|closed|socket/i.test(c + ' ' + m)) return new AdError('down', d);
  if (e instanceof InvalidCredentialsError) return new AdError('bind', d);
  if (e instanceof NoSuchObjectError || /INVALID_DN|invalid dn/i.test(m)) return new AdError('base', d);
  return new AdError('other', d);
}
/** RFC 4515: nothing typed by a person can change the meaning of a filter. */
export const esc = (s: string) => s.replace(/[\\*()\0]|[^\x20-\x7e]/gu, (c) => [...Buffer.from(c)].map((b) => '\\' + b.toString(16).padStart(2, '0')).join(''));

export interface AdUser { dn: string; guid: string; login: string; mail: string; name: string; dept: string; title: string; empId: string; manager: string; off: '' | 'disabled' | 'locked' | 'expired' }
const CHAIN = '1.2.840.113556.1.4.1941', TIME = 8000;
const one = (e: Entry, k: string) => { const f = Object.keys(e).find((x) => x.toLowerCase() === k.toLowerCase()), v = f ? e[f] : undefined, x = Array.isArray(v) ? v[0] : v; return x === undefined ? '' : String(x).trim(); };
const cnOf = (dn: string) => (dn.match(/^CN=((?:\\.|[^,\\])+)/i)?.[1] || '').replace(/(?:\\[0-9a-f]{2})+/gi, (h) => Buffer.from(h.replace(/\\/g, ''), 'hex').toString('utf8')).replace(/\\(.)/g, '$1');

export class Ad {
  private c: Config;
  constructor(c: Config) { this.c = c; }
  private client() {
    const { host, port, ca } = this.c;
    return new Client({ url: 'ldaps://' + host + ':' + port, timeout: TIME, connectTimeout: TIME, tlsOptions: { host, servername: host, rejectUnauthorized: true, minVersion: 'TLSv1.2', ca: ca ? [ca] : [...rootCertificates] } });
  }
  /** Work under the service account. */
  async run<R>(f: (s: Session) => Promise<R>): Promise<R> {
    const k = this.client();
    try { await k.bind(this.c.bindDn, this.c.bindPw); return await f(new Session(k, this.c)); } catch (e) { throw explain(e); } finally { await k.unbind().catch(() => {}); }
  }
  /** Is this the password of this person? Another connection, so that the service account never mixes with people. */
  async check(dn: string, pw: string): Promise<{ ok: boolean; why: string }> {
    // An empty password is an anonymous bind for LDAP, and it succeeds.
    if (!pw || !dn) return { ok: false, why: 'пустой пароль' };
    const k = this.client();
    try { await k.bind(dn, pw); return { ok: true, why: '' }; }
    catch (e) {
      if (!(e instanceof InvalidCredentialsError)) throw explain(e);
      const n = /data ([0-9a-f]+)/i.exec(e.message)?.[1]?.toLowerCase() || '';
      return { ok: false, why: ({ '533': 'учётная запись отключена', '775': 'учётная запись заблокирована', '532': 'срок пароля истёк', '773': 'нужно сменить пароль при входе в Windows', '701': 'срок учётной записи истёк', '530': 'вход запрещён в это время', '531': 'вход с этого компьютера запрещён' } as Record<string, string>)[n] || 'неверный пароль' };
    } finally { await k.unbind().catch(() => {}); }
  }
}
export class Session {
  private k: Client; private c: Config;
  constructor(k: Client, c: Config) { this.k = k; this.c = c; }
  private get users() { return this.c.userBase || this.c.baseDn; }
  private async find(base: string, filter: string, attributes: string[], paged = true) { return (await this.k.search(base, { scope: 'sub', filter, attributes, paged: paged ? { pageSize: 500 } : false, explicitBufferAttributes: ['objectGUID'], timeLimit: 60 })).searchEntries; }
  private user(e: Entry): AdUser {
    const a = this.c.attrs, uac = Number(one(e, 'userAccountControl')) || 0, now = Number(one(e, 'msDS-User-Account-Control-Computed')) || 0, exp = one(e, 'accountExpires');
    const g = Object.entries(e).find(([k]) => k.toLowerCase() === 'objectguid')?.[1], raw = Array.isArray(g) ? g[0] : g;
    const over = /^\d+$/.test(exp) && exp !== '0' && exp !== '9223372036854775807' && Number(BigInt(exp) / 10000n) - 11644473600000 < Date.now();
    return { dn: e.dn, guid: Buffer.isBuffer(raw) ? raw.toString('hex') : '', login: one(e, a.login), mail: one(e, a.mail).toLowerCase(), name: one(e, a.name) || cnOf(e.dn), dept: one(e, a.dept), title: one(e, a.title), empId: one(e, a.empId), manager: cnOf(one(e, 'manager')), off: uac & 2 ? 'disabled' : over ? 'expired' : now & 16 ? 'locked' : '' };
  }
  private get fields() { return [...Object.values(this.c.attrs), 'objectGUID', 'userAccountControl', 'msDS-User-Account-Control-Computed', 'accountExpires', 'manager']; }
  /** login, DOMAIN\login or login@domain. */
  async byLogin(x: string): Promise<AdUser | null> {
    const t = x.trim().replace(/^[^\\]*\\/, ''); if (!t) return null;
    const L = await this.find(this.users, '(&' + this.c.userFilter + (t.includes('@') ? '(|(userPrincipalName=' + esc(t) + ')(' + this.c.attrs.mail + '=' + esc(t) + '))' : '(' + this.c.attrs.login + '=' + esc(t) + ')') + ')', this.fields, false);
    const u = L.length === 1 ? this.user(L[0]) : null;
    // Everything hangs on this identifier: limits, the link with the account.
    if (u && !u.guid) throw new AdError('other', 'сервер не вернул objectGUID'); return u;
  }
  async all(): Promise<AdUser[]> { return (await this.find(this.users, this.c.userFilter, this.fields)).map((e) => this.user(e)).filter((u) => u.guid); }
  /** Existing groups out of those in the settings: name in the settings → DN. */
  async groups(): Promise<Map<string, string>> {
    const out = new Map<string, string>(), M = this.c.map; if (!M.length) return out;
    const L = await this.find(this.c.groupBase || this.c.baseDn, '(&' + this.c.groupFilter + '(|' + M.map((m) => '(cn=' + esc(m.group) + ')').join('') + '))', ['cn'], false);
    for (const m of M) { const e = L.find((z) => one(z, 'cn').toLowerCase() === m.group.toLowerCase()); if (e) out.set(m.group, e.dn); }
    return out;
  }
  /** Members of a group, through nested groups as well. */
  async members(groupDn: string): Promise<Set<string>> { return new Set((await this.find(this.users, '(&' + this.c.userFilter + '(memberOf:' + CHAIN + ':=' + esc(groupDn) + '))', ['cn'])).map((e) => e.dn.toLowerCase())); }
  /** Groups of the settings this person is in, the most important first. */
  async groupsOf(u: AdUser): Promise<string[]> {
    const L = await this.find(this.c.groupBase || this.c.baseDn, '(&' + this.c.groupFilter + '(member:' + CHAIN + ':=' + esc(u.dn) + '))', ['cn']), have = new Set(L.map((e) => one(e, 'cn').toLowerCase()));
    return this.c.map.filter((m) => have.has(m.group.toLowerCase())).map((m) => m.group);
  }
}
