// The whole way against a training domain controller over real LDAPS, with the emulators of Firebase and the real firestore.rules.
// Needs: Firestore emulator on 8787, Auth emulator on 9099 (docs/active-directory.md).
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8787'; process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
import { Ad, esc } from '../src/ad.ts';
import { change, EMPTY, readCa, Vault, type Config } from '../src/config.ts';
import { Fire } from '../src/fire.ts';
import { Gate } from '../src/gate.ts';
import { serve } from '../src/server.ts';
import { certs, dc, dn, inGroup, OU, GR, SVC, SVCPW, world, type P } from './dc.ts';

const P_ = 'demo-gateway', SITE = 'https://site.test', K = certs(), dir = mkdtempSync(join(tmpdir(), 'itp-gw-'));
let D: { port: number; stop: () => Promise<void> }, fire: Fire, g: Gate, url = '', web: any, vault: Vault;
const base = (): Config => ({ ...structuredClone(EMPTY), on: true, host: 'localhost', port: D.port, baseDn: 'DC=corp,DC=test', bindDn: SVC, bindPw: SVCPW, userBase: OU, groupBase: GR, ca: K.read('corp-ca.crt').trim() });
const people = (): P[] => [
  { cn: 'Назаров Фаррух', login: 'nazarov', pw: 'Pa$$w0rd-ё', mail: 'Nazarov@corp.test', dept: 'Продажи', title: 'Аналитик', id: '101', mgr: 'Каримов Далер', guid: 1 }, { cn: 'Каримов Далер', login: 'karimov', pw: 'p2', mail: 'karimov@corp.test', dept: 'Продажи', title: 'Руководитель', guid: 2 },
  { cn: 'Off User', login: 'off', pw: 'p3', mail: 'off@corp.test', uac: 514, guid: 3 }, { cn: 'Locked User', login: 'locked', pw: 'p4', mail: 'locked@corp.test', locked: true, guid: 4 },
  { cn: 'No Group', login: 'nogroup', pw: 'p5', mail: 'nogroup@corp.test', guid: 5 }, { cn: 'No Mail', login: 'nomail', pw: 'p6', guid: 6 }, { cn: 'Admin, One (IT)', login: 'adm', pw: 'p7', mail: 'adm@corp.test', guid: 7 },
];
const who = (l: string) => world.people.find((p) => p.login === l)!, acc = async (m: string) => (await fire.db.doc('roles/' + m).get()).data() as any, logs = async () => (await fire.db.collection('adlog').orderBy('ts').get()).docs.map((d) => d.data());
const post = async (p: string, x: unknown, token = '', origin = SITE) => { const r = await fetch(url + p, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(x) }); return { s: r.status, b: (await r.json()) as any }; };
const enter = (login: string, password: string) => post('/login', { login, password });
/** Custom token → the token the browser works with. */
const idToken = async (custom: string) => ((await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=k', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: custom, returnSecureToken: true }) })).json()) as any).idToken as string;
/** Read as the browser does: through the rules. */
const read = async (id: string, path: string) => (await fetch('http://127.0.0.1:8787/v1/projects/' + P_ + '/databases/(default)/documents/' + path, { headers: { Authorization: 'Bearer ' + id } })).status;

beforeAll(async () => {
  fire = new Fire(P_); D = await dc({ certificate: K.read('good.crt'), key: K.read('good.key') });
  const r = await fetch('http://127.0.0.1:8787/emulator/v1/projects/' + P_ + ':securityRules', { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync('../firestore.rules', 'utf8') }] } }) }); if (!r.ok) throw new Error(await r.text());
});
afterAll(async () => { web?.close(); await D.stop(); });
beforeEach(async () => {
  await fetch('http://127.0.0.1:8787/emulator/v1/projects/' + P_ + '/databases/(default)/documents', { method: 'DELETE' }); await fetch('http://127.0.0.1:9099/emulator/v1/projects/' + P_ + '/accounts', { method: 'DELETE' });
  world.people = people(); world.binds = []; world.groups = { 'ITP-Users': [dn(world.people[0]), dn(world.people[2]), dn(world.people[3]), dn(world.people[5])], 'ITP-Managers': [dn(world.people[1])], 'ITP-Administrators': [inGroup('IT-Department')], 'IT-Department': [dn(world.people[6])] };
  vault = new Vault(join(dir, 'c' + Math.random()), join(dir, 'key')); vault.save(base()); g = new Gate(vault, fire, join(dir, 's' + Math.random()));
  web?.close(); web = serve(g, { origins: [SITE], wait: 150 }); await new Promise<void>((ok) => web.listen(0, '127.0.0.1', () => ok())); url = 'http://127.0.0.1:' + web.address().port;
  await fire.db.doc('roles/boss@corp.test').set({ role: 'admin', dept: '', name: 'Boss' });
});
const bossToken = async () => idToken((await fire.token('boss@corp.test', 'Boss')).token);

test('1, 6, 8. верный пароль: профиль и роль создаются сами, правила базы пускают; пароля нигде нет', async () => {
  const r = await enter('nazarov', 'Pa$$w0rd-ё'); expect(r.s).toBe(200); const id = await idToken(r.b.token);
  expect(await acc('nazarov@corp.test')).toMatchObject({ role: 'emp', name: 'Назаров Фаррух', dept: 'Продажи', by: 'active-directory', ad: { login: 'nazarov', title: 'Аналитик', empId: '101', manager: 'Каримов Далер', groups: ['ITP-Users'] } });
  expect(await read(id, 'roles/nazarov@corp.test')).toBe(200); expect(await read(id, 'settings/org')).toBe(404); expect(await read(id, 'roles/boss@corp.test')).toBe(403); expect(await read(id, 'purchases/x')).toBe(403);
  for (const l of ['CORP\\nazarov', 'nazarov@corp.test', 'NAZAROV']) expect((await enter(l, 'Pa$$w0rd-ё')).s).toBe(200);
  const all = JSON.stringify([await logs(), await acc('nazarov@corp.test'), g.state(), readFileSync((vault as any).file, 'utf8')]); expect(all).not.toContain('Pa$$'); expect(all).not.toContain(SVCPW);
  expect((await logs()).filter((l) => l.kind === 'login' && l.ok)).toHaveLength(4); expect((await logs())[0].ip || (await logs())[1].ip).toBe('127.0.0.1');
});
test('2, 3, 4, 5. неверный пароль, отключён, заблокирован, нет группы, нет в AD, нет почты: отказ, причина только в журнале', async () => {
  const t0 = Date.now(); await enter('ghost', 'x'); expect(Date.now() - t0).toBeGreaterThanOrEqual(145); await fire.db.recursiveDelete(fire.db.collection('adlog'));
  const R = [await enter('nazarov', 'no'), await enter('off', 'p3'), await enter('locked', 'p4'), await enter('ghost-pass', 'x'), await enter('nazarov', '')]; expect(new Set(R.map((r) => r.s + r.b.error)).size).toBe(1); expect(R[0].s).toBe(401);
  const n = await enter('nogroup', 'p5'), m = await enter('nomail', 'p6'); expect([n.s, m.s]).toEqual([403, 403]); expect(await acc('nogroup@corp.test')).toBeUndefined();
  expect((await logs()).map((l) => l.why)).toEqual(['неверный пароль', 'учётная запись отключена', 'учётная запись заблокирована', 'нет такого логина в AD', 'не входит в разрешённые группы AD', 'в AD не заполнена почта']); expect(JSON.stringify(await logs())).not.toContain('ghost-pass');
});
test('LDAP-инъекция и пустой пароль не проходят', async () => {
  for (const l of ['*', 'naz*', 'nazarov)(objectClass=*', '*)(|(cn=*', 'a\\2a', '\u0000']) expect((await enter(l, 'Pa$$w0rd-ё')).s).toBe(401); expect(esc('a*(b)\\')).toBe('a\\2a\\28b\\29\\5c');
  expect(await new Ad(base()).check(dn(who('nazarov')), '')).toMatchObject({ ok: false });
});
test('перебор: после 5 ошибок пауза даже для верного пароля, и домен больше не спрашивают', async () => {
  for (let i = 0; i < 5; i++) expect((await enter(i % 2 ? 'nazarov' : 'nazarov@corp.test', 'bad' + i)).s).toBe(401); const n = world.binds.filter((b) => !b.toLowerCase().includes('svc')).length;
  expect((await enter('nazarov', 'Pa$$w0rd-ё')).s).toBe(429); expect(world.binds.filter((b) => !b.toLowerCase().includes('svc')).length).toBe(n); expect((await enter('karimov', 'p2')).s).toBe(200);
  for (let i = 0; i < 20; i++) await g.login('x' + i, 'y', '10.0.0.9').catch(() => {}); await expect(g.login('karimov', 'p2', '10.0.0.9')).rejects.toThrow('Слишком много'); expect((await enter('karimov', 'p2')).s).toBe(200);
});
test('7, 9, 10. синхронизация: должность, отдел, смена и отзыв роли, отключение и возврат', async () => {
  await enter('nazarov', 'Pa$$w0rd-ё'); await enter('karimov', 'p2'); const id = await idToken((await enter('karimov', 'p2')).b.token); expect(await read(id, 'rights/x')).toBe(404);
  who('nazarov').title = 'Старший аналитик'; who('nazarov').dept = 'Маркетинг'; world.groups['ITP-Finance'] = [dn(who('nazarov'))];
  expect(await g.sync('boss')).toMatchObject({ ok: true, changed: 1, linked: 2 }); expect(await acc('nazarov@corp.test')).toMatchObject({ role: 'fin', dept: 'Маркетинг', ad: { title: 'Старший аналитик', groups: ['ITP-Finance', 'ITP-Users'] } });
  world.groups['ITP-Finance'] = []; await g.sync('boss'); expect((await acc('nazarov@corp.test')).role).toBe('emp');
  await fire.db.doc('assets/a1').set({ hmail: 'karimov@corp.test' }); await fire.db.doc('requests/r1').set({ creator: 'karimov@corp.test' }); who('karimov').uac = 514; await new Promise((r) => setTimeout(r, 1100)); // a revocation is counted in whole seconds
  const r = await g.sync('boss'); expect(r).toMatchObject({ ok: true, closed: 1 }); expect(r.warn.join()).toContain('числится 1 ед.'); expect(await acc('karimov@corp.test')).toMatchObject({ role: '', was: 'head', off: 'учётная запись AD отключена' });
  // The token in the open browser is still alive, but the rules no longer let it in; the history stays.
  expect(await read(id, 'rights/x')).toBe(403); expect(await read(id, 'requests/r1')).toBe(403); expect((await fire.db.doc('requests/r1').get()).exists).toBe(true); await expect(fire.auth.verifyIdToken(id, true)).rejects.toThrow();
  who('karimov').uac = 512; await g.sync('boss'); const b = await acc('karimov@corp.test'); expect(b.role).toBe('head'); expect(b.off).toBeUndefined();
  world.people = world.people.filter((p) => p.login !== 'karimov'); await g.sync('boss'); expect((await acc('karimov@corp.test')).off).toBe('нет в Active Directory');
  expect((await logs()).filter((l) => l.kind === 'role').map((l) => l.txt)).toEqual(['нет доступа → emp', 'нет доступа → head', 'emp → fin', 'fin → emp', 'head → доступ закрыт', 'нет доступа → head', 'head → доступ закрыт']);
  const n = (await logs()).length; await g.sync('по расписанию'); expect((await logs()).length).toBe(n);
});
test('массовое отключение, пустой ответ и пропавшая группа никого не лишают доступа', async () => {
  world.people = Array.from({ length: 8 }, (_, i) => ({ cn: 'U' + i, login: 'u' + i, pw: 'p', mail: 'u' + i + '@corp.test', guid: 100 + i })); world.groups = { 'ITP-Users': world.people.map(dn), 'ITP-Viewers': [] };
  for (const p of world.people) await fire.db.doc('roles/' + p.mail).set({ role: 'emp', dept: '', name: p.cn, ad: { guid: Buffer.concat([(() => { const b = Buffer.alloc(4); b.writeUInt32LE(p.guid); return b; })(), Buffer.alloc(12, 0xf0)]).toString('hex'), login: p.login, title: '', empId: '', manager: '', dept: '', groups: ['ITP-Users'] } });
  const roles = async () => [...(await fire.accounts()).values()].filter((a) => a.role === 'emp').length, all = world.people, gr = world.groups; expect(await g.sync('boss')).toMatchObject({ ok: true, changed: 0, linked: 8 });
  world.people = []; expect(await g.sync('boss')).toMatchObject({ ok: false }); expect(await roles()).toBe(8); world.people = all;
  world.groups = { 'ITP-Viewers': [] }; const l = await g.sync('boss', true); expect(l.warn.join()).toContain('ITP-Users'); expect(await roles()).toBe(8); world.groups = { ...gr, 'ITP-Users': gr['ITP-Users'].slice(4) };
  const r = await g.sync('boss'); expect(r.ok).toBe(false); expect(r.hold).toHaveLength(4); expect(await roles()).toBe(8); expect(await g.sync('boss', true)).toMatchObject({ ok: true, closed: 4 }); expect(await roles()).toBe(4);
});
test('прежние пользователи: роль сохраняется, суперадминистратор и чужая почта не захватываются', async () => {
  await fire.db.doc('roles/nazarov@corp.test').set({ role: 'hr', dept: '', name: 'Ф. Назаров' }); expect((await enter('nazarov', 'Pa$$w0rd-ё')).s).toBe(200); expect(await acc('nazarov@corp.test')).toMatchObject({ role: 'hr', pin: true, dept: 'Продажи' });
  await g.sync('boss'); expect((await acc('nazarov@corp.test')).role).toBe('hr'); who('nazarov').uac = 514; await g.sync('boss'); expect((await acc('nazarov@corp.test')).role).toBe(''); who('nazarov').uac = 512; await g.sync('boss'); expect((await acc('nazarov@corp.test')).role).toBe('hr');
  who('karimov').mail = 'boss@corp.test'; expect((await enter('karimov', 'p2')).s).toBe(403); expect((await acc('boss@corp.test')).ad).toBeUndefined();
  who('karimov').mail = 'nazarov@corp.test'; expect((await enter('karimov', 'p2')).s).toBe(403); expect((await acc('nazarov@corp.test')).ad.login).toBe('nazarov');
  await fire.db.doc('roles/karimov@corp.test').set({ role: 'sysadmin', dept: '', name: '' }); who('karimov').mail = 'karimov@corp.test'; expect((await enter('karimov', 'p2')).s).toBe(403); await fire.db.doc('roles/adm@corp.test').set({ role: 'sysadmin', dept: '', name: '' }); expect((await enter('adm', 'p7')).s).toBe(200);
  // A role of an administrator cannot be smuggled in through the field with the former role.
  await fire.db.doc('roles/adm@corp.test').set({ ...(await acc('adm@corp.test')), role: '', was: 'sysadmin', pin: true, off: 'x' }); await g.sync('boss'); expect((await acc('adm@corp.test')).role).toBe('');
});
test('чужой пароль Firebase на ту же почту не остаётся в силе', async () => {
  await fire.auth.createUser({ email: 'nazarov@corp.test', password: 'attacker1', emailVerified: false }); await enter('nazarov', 'Pa$$w0rd-ё'); const u = await fire.auth.getUserByEmail('nazarov@corp.test'); expect(u.emailVerified).toBe(true); expect(u.providerData).toHaveLength(0);
});
test('11. AD недоступен: войти нельзя, права не меняются, ошибка видна администратору', async () => {
  await enter('nazarov', 'Pa$$w0rd-ё'); g.cfg = { ...base(), port: await new Promise<number>((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as any).port; s.close(() => ok(p)); }); }) };
  const r = await enter('nazarov', 'Pa$$w0rd-ё'); expect(r.s).toBe(503); expect(r.b.error).not.toMatch(/ECONN|127|localhost|ldap/i); expect(await g.sync('boss')).toMatchObject({ ok: false, changed: 0 }); expect((await acc('nazarov@corp.test')).role).toBe('emp'); expect(g.state().errors[0].txt).toContain('Сервер недоступен');
});
test('12. только LDAPS с проверенным сертификатом; каждая ошибка названа', async () => {
  const t = async (x: Partial<Config>) => { g.cfg = { ...base(), ...x }; return g.test(undefined); }; expect(await t({})).toMatchObject({ ok: true, text: 'Подключение успешно. Пользователей: 7' });
  for (const [c, k] of [['name', 'name'], ['alien', 'alien']]) { const s = await dc({ certificate: K.read(c + '.crt'), key: K.read(k + '.key') }); expect((await t({ port: s.port })).text).toBe('Ошибка TLS-сертификата'); await s.stop(); }
  expect((await t({ ca: '' })).text).toBe('Ошибка TLS-сертификата'); expect((await t({ host: 'no-such-host.invalid' })).text).toContain('DNS'); expect((await t({ bindPw: 'x' })).text).toContain('технической'); expect((await t({ userBase: 'OU=Nope,DC=corp,DC=test' })).text).toContain('Base DN'); expect((await t({ userFilter: '(cn=nobody)' })).text).toContain('не найдены');
  const plain = createServer((s) => s.end('0')).listen(0, '127.0.0.1'); await new Promise((ok) => plain.once('listening', ok)); expect((await t({ port: (plain.address() as any).port })).ok).toBe(false); plain.close();
});
test('настройки: пароль зашифрован и не показывается, смена сервера требует его заново, меняет только суперадминистратор', async () => {
  const b = await bossToken(), cfg = { ...g.state().cfg, map: [{ group: 'ITP-Users', role: 'viewer' }] }; expect(await post('/admin/config', cfg, b)).toMatchObject({ s: 200, b: { cfg: { hasPw: true, map: [{ role: 'viewer' }] } } }); expect(vault.load().bindPw).toBe(SVCPW);
  for (const [x, m] of [[{ host: 'evil.test' }, 'пароль заново'], [{ port: 389 }, 'не шифруется'], [{ map: [{ group: 'A', role: 'admin' }] }, 'аварийный'], [{ map: [{ group: 'A', role: 'zzz' }] }, 'Нет такой роли'], [{ userFilter: '(cn=*' }, 'фильтре'], [{ ca: K.read('good.crt'), bindPw: 'x' }, 'сертификат сервера']] as const) { const r = await post('/admin/config', { ...cfg, ...x }, b); expect([r.s, r.b.error]).toEqual([400, expect.stringContaining(m)]); }
  expect(JSON.stringify((await post('/admin/config', { ...cfg, syncMin: 30 }, b)).b)).not.toContain(SVCPW); expect((await logs()).filter((l) => l.kind === 'config').map((l) => l.txt)).toEqual([expect.stringContaining('группы и роли'), 'Изменено: период синхронизации']);
  const a = await idToken((await enter('adm', 'p7')).b.token); g.cfg = base(); const a2 = await idToken((await enter('adm', 'p7')).b?.token || ''); expect((await acc('adm@corp.test')).role).toBe('sysadmin'); void a;
  expect((await post('/admin/config', cfg, a2)).s).toBe(403); expect((await post('/admin/test', {}, a2)).s).toBe(403); expect((await post('/admin/user', { login: 'nazarov' }, a2)).b).toMatchObject({ ok: true, role: 'emp', groups: ['ITP-Users'] }); expect((await post('/admin/sync', {}, a2)).b.ok).toBe(true);
  const e = await idToken((await enter('nazarov', 'Pa$$w0rd-ё')).b.token); expect((await post('/admin/user', { login: 'adm' }, e)).s).toBe(403); expect((await post('/admin/sync', {}, '')).s).toBe(401); expect((await post('/login', { login: 'nazarov', password: 'Pa$$w0rd-ё' }, '', 'https://evil.test')).s).toBe(403);
  expect(readCa(K.read('corp-ca.crt'))[0].subject).toContain('corp-ca'); expect(() => change(base(), { ...base(), ca: K.read('corp-ca.key') }, [])).toThrow();
});
test('сессия кончается по сроку, выключенная интеграция не пускает', async () => {
  const id = await idToken((await enter('nazarov', 'Pa$$w0rd-ё')).b.token); await g.sweep(); await fire.auth.verifyIdToken(id, true); (g as any).st.sess['nazarov@corp.test'] = Date.now() - 13 * 36e5; await new Promise((r) => setTimeout(r, 1100)); await g.sweep(); await expect(fire.auth.verifyIdToken(id, true)).rejects.toThrow('revoked');
  g.cfg = { ...base(), on: false }; expect((await enter('nazarov', 'Pa$$w0rd-ё')).s).toBe(503); expect((await g.sync('boss')).ok).toBe(false);
});
