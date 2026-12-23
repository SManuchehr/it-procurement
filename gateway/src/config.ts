// Settings of the connection. They live on this server only: the password of the service account is encrypted and never leaves it.
import { createCipheriv, createDecipheriv, randomBytes, X509Certificate } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface Attrs { login: string; mail: string; name: string; dept: string; title: string; empId: string }
export interface Config {
  on: boolean; host: string; port: number; baseDn: string; bindDn: string; bindPw: string;
  userBase: string; userFilter: string; groupBase: string; groupFilter: string; attrs: Attrs;
  /** Certificates of the authority that signed the certificate of the domain controller, PEM. */
  ca: string;
  /** In order of importance: a person in several groups gets the first role. */
  map: { group: string; role: string }[];
  syncMin: number; sessH: number; idleMin: number;
}
export class Bad extends Error {}
const ok = (c: unknown, m: string): void => { if (!c) throw new Bad(m); };

export const EMPTY: Config = {
  on: false, host: '', port: 636, baseDn: '', bindDn: '', bindPw: '', userBase: '', userFilter: '(&(objectCategory=person)(objectClass=user))', groupBase: '', groupFilter: '(objectClass=group)',
  attrs: { login: 'sAMAccountName', mail: 'mail', name: 'displayName', dept: 'department', title: 'title', empId: 'employeeID' }, ca: '',
  map: [['ITP-Administrators', 'sysadmin'], ['ITP-NavTech', 'editor'], ['ITP-Finance', 'fin'], ['ITP-Procurement', 'buyer'], ['ITP-Managers', 'head'], ['ITP-Viewers', 'viewer'], ['ITP-Users', 'emp']].map(([group, role]) => ({ group, role })),
  syncMin: 60, sessH: 12, idleMin: 60,
};

/** What a certificate says about itself; refuses anything that is not a valid authority certificate. */
export function readCa(pem: string) {
  const L = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) || [];
  ok(L.length, 'Это не сертификат в формате PEM (Base-64)'); ok(!/PRIVATE KEY/.test(pem), 'В файле есть закрытый ключ. Нужен только сертификат центра сертификации');
  return L.map((p) => {
    let c: X509Certificate; try { c = new X509Certificate(p); } catch { throw new Bad('Сертификат повреждён'); }
    ok(c.ca, 'Это сертификат сервера, а нужен сертификат центра сертификации (CA)'); ok(new Date(c.validTo).getTime() > Date.now(), 'Срок действия сертификата истёк: ' + c.validTo);
    return { subject: c.subject.replace(/\n/g, ', '), to: new Date(c.validTo).toISOString().slice(0, 10), print: c.fingerprint256 };
  });
}

const DN = /^(\s*[A-Za-z][\w.-]*\s*=\s*(\\.|[^,\\])+)(,\s*[A-Za-z][\w.-]*\s*=\s*(\\.|[^,\\])+)*$/;
const balanced = (f: string) => { let n = 0; for (let i = 0; i < f.length; i++) { if (f[i] === '\\') i++; else if (f[i] === '(') n++; else if (f[i] === ')' && --n < 0) return false; } return n === 0 && f.startsWith('(') && f.endsWith(')'); };
/** New settings over the old ones. pw is empty when the password stays. */
export function change(was: Config, x: any, roleIds: string[]): Config {
  const s = (v: unknown, max = 500) => String(v ?? '').trim().slice(0, max), num = (v: unknown, a: number, b: number, t: string) => { const n = Number(v); ok(Number.isInteger(n) && n >= a && n <= b, t + ': от ' + a + ' до ' + b); return n; };
  const c: Config = {
    on: x.on === true, host: s(x.host, 253).toLowerCase(), port: num(x.port, 1, 65535, 'Порт'), baseDn: s(x.baseDn), bindDn: s(x.bindDn), bindPw: x.bindPw ? String(x.bindPw) : was.bindPw,
    userBase: s(x.userBase), userFilter: s(x.userFilter) || EMPTY.userFilter, groupBase: s(x.groupBase), groupFilter: s(x.groupFilter) || EMPTY.groupFilter,
    attrs: Object.fromEntries(Object.entries(EMPTY.attrs).map(([k, d]) => [k, s(x.attrs?.[k], 60) || d])) as unknown as Attrs, ca: s(x.ca ?? was.ca, 60000),
    map: (Array.isArray(x.map) ? x.map : []).map((m: any) => ({ group: s(m?.group, 256), role: s(m?.role, 60) })).filter((m: any) => m.group),
    syncMin: num(x.syncMin, 5, 1440, 'Синхронизация, минут'), sessH: num(x.sessH, 1, 24, 'Длительность сессии, часов'), idleMin: num(x.idleMin, 5, 480, 'Бездействие, минут'),
  };
  ok(/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(c.host), 'Укажите имя контроллера домена, без ldaps:// и порта');
  ok(c.port !== 389 && c.port !== 3268, 'Порт ' + c.port + ' не шифруется. Используйте LDAPS: 636 или 3269');
  for (const [k, t] of [['baseDn', 'Base DN'], ['userBase', 'OU пользователей'], ['groupBase', 'OU групп']] as const) ok((k !== 'baseDn' && !c[k]) || DN.test(c[k]), t + ': запишите как OU=Users,DC=company,DC=local');
  ok(c.bindDn, 'Укажите техническую учётную запись'); ok(c.bindPw, 'Укажите пароль технической учётной записи');
  // The stored password must not be sent to a server that was just typed in.
  ok(x.bindPw || (c.host === was.host && c.port === was.port && c.bindDn === was.bindDn && c.ca === was.ca), 'Изменился сервер, сертификат или учётная запись: введите её пароль заново');
  for (const f of [c.userFilter, c.groupFilter]) ok(balanced(f), 'Ошибка в фильтре: ' + f);
  for (const a of Object.values(c.attrs)) ok(/^[A-Za-z][\w-]*$/.test(a), 'Недопустимое имя атрибута: ' + a);
  if (c.ca) readCa(c.ca);
  const seen = new Set<string>();
  for (const m of c.map) { ok(m.role !== 'admin', 'Суперадминистратора нельзя назначать через группу AD: это аварийный доступ, его дают вручную'); ok(roleIds.includes(m.role), 'Нет такой роли: ' + m.role); ok(!seen.has(m.group.toLowerCase()), 'Группа повторяется: ' + m.group); seen.add(m.group.toLowerCase()); }
  ok(!c.on || c.map.length, 'Добавьте хотя бы одну группу AD');
  return c;
}
/** What may be shown: everything but the password. */
export const shown = (c: Config) => { const { bindPw, ...x } = c; return { ...x, hasPw: !!bindPw, caInfo: c.ca ? readCaSafe(c.ca) : [] }; };
const readCaSafe = (p: string) => { try { return readCa(p); } catch (e: any) { return [{ subject: e.message, to: '', print: '' }]; } };
const NAMES: Record<string, string> = { on: 'включение', host: 'сервер', port: 'порт', baseDn: 'Base DN', bindDn: 'техническая учётная запись', bindPw: 'пароль учётной записи', userBase: 'OU пользователей', userFilter: 'фильтр пользователей', groupBase: 'OU групп', groupFilter: 'фильтр групп', attrs: 'атрибуты', ca: 'сертификат CA', map: 'группы и роли', syncMin: 'период синхронизации', sessH: 'длительность сессии', idleMin: 'бездействие' };
/** Names of what changed, for the journal: without values of secrets. */
export const changed = (a: Config, b: Config) => (Object.keys(NAMES) as (keyof Config)[]).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => NAMES[k] + (k === 'on' ? (b.on ? ': включено' : ': выключено') : k === 'map' ? ': ' + b.map.map((m) => m.group + ' → ' + m.role).join(', ') : ''));

/** File with the settings; the key is another file, readable only by the service. */
export class Vault {
  private file: string; private key: Buffer;
  constructor(file: string, keyFile: string) {
    this.file = file;
    if (!existsSync(keyFile)) writeFileSync(keyFile, randomBytes(32).toString('base64'), { mode: 0o600, flag: 'wx' });
    this.key = Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'base64'); if (this.key.length !== 32) throw new Error('Повреждён файл ключа ' + keyFile);
  }
  load(): Config {
    if (!existsSync(this.file)) return structuredClone(EMPTY);
    const c = JSON.parse(readFileSync(this.file, 'utf8')); let bindPw = '';
    if (c.bindPw) { const [iv, tag, d] = c.bindPw.split('.').map((x: string) => Buffer.from(x, 'base64')); const z = createDecipheriv('aes-256-gcm', this.key, iv, { authTagLength: 16 }); z.setAuthTag(tag); bindPw = Buffer.concat([z.update(d), z.final()]).toString('utf8'); }
    return { ...structuredClone(EMPTY), ...c, bindPw };
  }
  save(c: Config) {
    const iv = randomBytes(12), z = createCipheriv('aes-256-gcm', this.key, iv), d = Buffer.concat([z.update(c.bindPw, 'utf8'), z.final()]);
    writeFileSync(this.file + '.new', JSON.stringify({ ...c, bindPw: c.bindPw ? [iv, z.getAuthTag(), d].map((b) => b.toString('base64')).join('.') : '' }, null, 1), { mode: 0o600 }); renameSync(this.file + '.new', this.file);
  }
}
