// A training domain controller: LDAPS, the answers and error codes of Active Directory, nested groups. Not for real use.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-expect-error no types
import ldap from 'ldapjs';

// ldapjs turns a filter into text and reads it again, but forgets to escape this kind. The bytes from the gateway are right, so the training server is mended here.
const X = Object.getPrototypeOf(ldap.parseFilter('(member:1.2:=a)')), hex = /[\\()*]/g;
X.toString = function () { return '(' + this.matchType + ':' + this.matchingRule + ':=' + this.matchValue.replace(hex, (c: string) => '\\' + c.charCodeAt(0).toString(16)) + ')'; };

export interface P { cn: string; login: string; pw: string; mail?: string; dept?: string; title?: string; id?: string; mgr?: string; uac?: number; locked?: boolean; expires?: string; guid: number }
export const SVC = 'CN=svc-itp,OU=Service,DC=corp,DC=test', SVCPW = 'svc-secret-1', OU = 'OU=Staff,DC=corp,DC=test', GR = 'OU=Groups,DC=corp,DC=test';
export const world = { people: [] as P[], groups: {} as Record<string, string[]>, binds: [] as string[] };
export const dn = (p: { cn: string }) => 'CN=' + p.cn.replace(/,/g, '\\,') + ',' + OU;
const gdn = (g: string) => 'CN=' + g + ',' + GR, canon = (s: string) => ldap.parseDN(s).toString().toLowerCase();

/** Authority and certificates: a good one, one for another name, one signed by a stranger. */
export function certs() {
  const d = mkdtempSync(join(tmpdir(), 'itp-dc-')), at = (f: string) => join(d, f), run = (...a: string[]) => execFileSync('openssl', a, { stdio: 'pipe', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  const ca = (n: string) => run('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '30', '-subj', '/CN=' + n, '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign', '-keyout', at(n + '.key'), '-out', at(n + '.crt'));
  const leaf = (n: string, by: string, host: string) => { writeFileSync(at(n + '.ext'), 'subjectAltName=DNS:' + host + '\nbasicConstraints=CA:FALSE\n'); run('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=' + host, '-keyout', at(n + '.key'), '-out', at(n + '.csr')); run('x509', '-req', '-in', at(n + '.csr'), '-CA', at(by + '.crt'), '-CAkey', at(by + '.key'), '-CAcreateserial', '-days', '20', '-extfile', at(n + '.ext'), '-out', at(n + '.crt')); };
  ca('corp-ca'); ca('other-ca'); leaf('good', 'corp-ca', 'localhost'); leaf('name', 'corp-ca', 'dc9.corp.test'); leaf('alien', 'other-ca', 'localhost');
  return { dir: d, read: (f: string) => readFileSync(at(f), 'utf8') };
}

const groupsOf = (x: string, seen = new Set<string>()): Set<string> => { for (const [g, m] of Object.entries(world.groups)) if (!seen.has(gdn(g)) && m.some((z) => canon(z) === canon(x))) { seen.add(gdn(g)); groupsOf(gdn(g), seen); } return seen; };
export const inGroup = (g: string) => gdn(g);
function entries() {
  const guid = (n: number) => { const b = Buffer.alloc(16, 0xf0); b.writeUInt32LE(n); return b; };
  const people = world.people.map((p) => ({ dn: dn(p), a: { objectClass: ['top', 'person', 'user'], objectCategory: 'person', cn: p.cn, displayName: p.cn, sAMAccountName: p.login, userPrincipalName: p.login + '@corp.test', ...(p.mail ? { mail: p.mail } : {}), ...(p.dept ? { department: p.dept } : {}), ...(p.title ? { title: p.title } : {}), ...(p.id ? { employeeID: p.id } : {}), ...(p.mgr ? { manager: 'CN=' + p.mgr + ',' + OU } : {}), userAccountControl: String(p.uac ?? 512), 'msDS-User-Account-Control-Computed': p.locked ? '16' : '0', accountExpires: p.expires || '9223372036854775807', objectGUID: [guid(p.guid)] } as Record<string, any> }));
  const groups = Object.entries(world.groups).map(([g, m]) => ({ dn: gdn(g), a: { objectClass: ['top', 'group'], cn: g, member: m } as Record<string, any> }));
  return [...people, ...groups];
}
function hit(f: any, e: { dn: string; a: Record<string, any> }): boolean {
  const val = (n: string) => { const k = Object.keys(e.a).find((x) => x.toLowerCase() === String(n).toLowerCase()); return k ? [e.a[k]].flat().map((x: any) => String(x).toLowerCase()) : []; };
  const t = f.type.toLowerCase().replace('filter', '');
  if (t.startsWith('and')) return f.filters.every((x: any) => hit(x, e)); if (t.startsWith('or')) return f.filters.some((x: any) => hit(x, e)); if (t.startsWith('not')) return !hit(f.filter, e);
  if (t.startsWith('presen')) return val(f.attribute).length > 0;
  if (t.startsWith('equal')) return val(f.attribute).includes(String(f.value).toLowerCase());
  if (t.startsWith('ext')) {
    const v = String(f.matchValue).replace(/\\(5c|28|29|2a)/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))); if (f.matchingRule !== '1.2.840.113556.1.4.1941') throw new Error('rule ' + f.matchingRule);
    if (f.matchType.toLowerCase() === 'memberof') return [...groupsOf(e.dn)].some((g) => canon(g) === canon(v)); if (f.matchType.toLowerCase() === 'member') return [...groupsOf(v)].some((g) => canon(g) === canon(e.dn));
  }
  // Anything else means that a wildcard typed by a person has reached the filter.
  throw new Error('unexpected filter ' + f.type);
}
export function dc(cert: { certificate: string; key: string }) {
  const s = ldap.createServer(cert), wrong = (d: string) => new ldap.InvalidCredentialsError('80090308: LdapErr: DSID-0C090447, comment: AcceptSecurityContext error, data ' + d + ', v4563');
  s.on('error', () => {});
  s.bind('', (q: any, r: any, next: any) => {
    // ldapjs loses the text of an error on the way, and Active Directory puts the reason there.
    const n = (e?: any) => { if (e) r.diagnosticMessage = e.message; next(e); };
    const who = q.dn.toString(); world.binds.push(who);
    if (canon(who) === canon(SVC)) { if (q.credentials !== SVCPW) return n(wrong('52e')); r.end(); return n(); }
    const p = world.people.find((x) => canon(dn(x)) === canon(who)); if (!q.credentials) { r.end(); return n(); }
    if (!p) return n(wrong('525')); if (p.locked) return n(wrong('775')); if (p.pw !== q.credentials) return n(wrong('52e')); if ((p.uac ?? 512) & 2) return n(wrong('533')); r.end(); return n();
  });
  s.search('', (q: any, r: any, n: any) => {
    if (canon(q.connection.ldap.bindDN.toString()) !== canon(SVC)) return n(new ldap.InsufficientAccessRightsError('bind first'));
    r.attributes = []; const base = canon(q.dn.toString()); if (![OU, GR, 'DC=corp,DC=test'].some((x) => canon(x) === base)) return n(new ldap.NoSuchObjectError('0000208D: NameErr: DSID-03100245, problem 2001 (NO_OBJECT)'));
    try { for (const e of entries()) if ((canon(e.dn) + ',').endsWith(',' + base + ',') && hit(q.filter, e)) { const want = q.attributes.map((x: string) => x.toLowerCase()); r.send({ dn: e.dn, attributes: Object.fromEntries(Object.entries(e.a).filter(([k]) => want.includes(k.toLowerCase()))) }); } } catch (e: any) { return n(new ldap.OperationsError(e.message)); }
    r.end(); n();
  });
  return new Promise<{ port: number; stop: () => Promise<void> }>((ok) => s.listen(0, '127.0.0.1', () => ok({ port: s.address().port, stop: () => new Promise<void>((x) => { s.close(() => x()); setTimeout(x, 300); }) })));
}
