// Training stand: a pretend domain, the gateway and an administrator, all on this computer. Start: node tests/stand.ts (needs both emulators, see docs/active-directory.md).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8787'; process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
const { EMPTY, Vault } = await import('../src/config.ts'), { Fire } = await import('../src/fire.ts'), { Gate } = await import('../src/gate.ts'), { serve } = await import('../src/server.ts'), { certs, dc, dn, GR, OU, SVC, SVCPW, world } = await import('./dc.ts');

const P = 'demo-gateway', K = certs(), dir = mkdtempSync(join(tmpdir(), 'itp-stand-')), D = await dc({ certificate: K.read('good.crt'), key: K.read('good.key') });
world.people = [['Назаров Фаррух', 'nazarov', 'Продажи', 'Аналитик'], ['Каримов Далер', 'karimov', 'Продажи', 'Руководитель отдела'], ['Олимова Зарина', 'olimova', 'Финансы', 'Финансист'], ['Саидов Рустам', 'saidov', 'IT', 'Системный администратор'], ['Гостев Иван', 'gostev', 'Склад', 'Стажёр']]
  .map(([cn, login, dept, title], i) => ({ cn, login, dept, title, pw: 'Stand-2026', mail: login + '@corp.test', id: String(100 + i), mgr: i ? undefined : 'Каримов Далер', guid: i + 1 }));
const [a, b, c, d] = world.people.map(dn); world.groups = { 'ITP-Users': [a, b, c], 'ITP-Managers': [b], 'ITP-Finance': [c], 'ITP-Administrators': [d] };
for (const x of ['8787/emulator/v1/projects/' + P + '/databases/(default)/documents', '9099/emulator/v1/projects/' + P + '/accounts']) await fetch('http://127.0.0.1:' + x, { method: 'DELETE' });
await fetch('http://127.0.0.1:8787/emulator/v1/projects/' + P + ':securityRules', { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync('../firestore.rules', 'utf8') }] } }) });
const fire = new Fire(P), vault = new Vault(join(dir, 'config.json'), join(dir, 'key'));
await fire.auth.createUser({ email: 'boss@corp.test', password: 'Stand-2026', emailVerified: true }); await fire.db.doc('roles/boss@corp.test').set({ role: 'admin', dept: '', name: 'Суперадминистратор' });
vault.save({ ...EMPTY, host: 'localhost', port: D.port, baseDn: 'DC=corp,DC=test', bindDn: SVC, bindPw: SVCPW, userBase: OU, groupBase: GR, ca: K.read('corp-ca.crt').trim() });
serve(new Gate(vault, fire, join(dir, 'state.json')), { origins: ['http://localhost:5183'] }).listen(18443, '127.0.0.1', () => console.log('Стенд готов: шлюз http://localhost:18443, приложение npm run dev:ad -- --port 5183. Пользователи: boss@corp.test (по почте), nazarov, karimov, olimova, saidov, gostev'));
// The pretend domain is changed over HTTP: /off?karimov, /on?karimov
(await import('node:http')).createServer((q, s) => { const [p, l] = (q.url || '').slice(1).split('?'), u = world.people.find((x) => x.login === l); if (u) u.uac = p === 'off' ? 514 : 512; s.end(u ? 'ok' : 'нет такого'); }).listen(18444, '127.0.0.1');
