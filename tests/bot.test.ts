// The Telegram bot against the real rules of the emulator and a make-believe Telegram; the last test runs the very text that is pasted into Apps Script.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { deleteDoc, doc, getDoc, getDocs, collection, setDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, denied, EMU, env, fs, pull, raw, reset, start, USERS } from './env';
import { load, pass, type Api } from '../src/bot/run';
import { restStore, type Http } from '../src/sheets/rest';
import { makeCode, disconnect, mailKey, newCode, personKey } from '../src/lib/tg';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import type { Req } from '../src/lib/model';

const P = 'demo-bot', HOST = 'http://' + EMU, b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (u: string) => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + P, aud: P, sub: u, user_id: u, iat: 1, exp: 4102444800, email: USERS[u].email, email_verified: true, firebase: { sign_in_provider: 'google.com', identities: {} } }) + '.';
const http: Http = async (method, url, body, token) => { const r = await fetch(url, { method, body: body ? JSON.stringify(body) : undefined, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }); return { code: r.status, text: await r.text() }; };
beforeAll(async () => { if (!existsSync('public/tg-bot.txt')) throw new Error('сначала npm run sheets'); await start(P); }); afterAll(() => env.cleanup());

let sent: { chat: number; text: string; url?: string }[], updates: any[], props: Record<string, string>, blocked: Set<number>, down: boolean, n = 0;
const api: Api = async (method, b: any) => {
  if (down) return { ok: false, error_code: 502, description: 'Bad Gateway' };
  if (method === 'getUpdates') { updates = updates.filter((u) => u.update_id >= b.offset); return { ok: true, result: updates }; }
  if (blocked.has(b.chat_id)) return { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' };
  sent.push({ chat: b.chat_id, text: b.text, url: b.reply_markup?.inline_keyboard[0][0].url }); return { ok: true };
};
beforeEach(async () => { await reset(); sent = []; updates = []; blocked = new Set(); down = false; props = { since: String(Date.now() - 5000) }; });
/** One pass as the administrator; the state of the tests is put back afterwards. */
async function run(u = 'sysadmin', now = Date.now()) {
  const st = restStore(http, P, jwt(u), () => S.me, HOST); sent = [];
  try { await load(st, { email: USERS[u].email, name: u }); return await pass({ st, tg: api, app: 'https://x/', now, mem: { get: (k) => props[k] || '', set: (k, v) => { props[k] = v; } } }); } finally { S.me = null; await pull(); }
}
const chat = (u: string) => 100 + Object.keys(USERS).indexOf(u), write = (c: number, text: string, type = 'private') => updates.push({ update_id: ++n, message: { chat: { id: c, type }, text } });
const connect = (...L: string[]) => raw(async (set) => { for (const u of L) await set('tg/' + mailKey(USERS[u].email), { chat: chat(u), since: 1 }); });
const to = (c: number | string) => sent.filter((m) => m.chat === (typeof c === 'string' ? chat(c) : c)).map((m) => m.text);
const form = (x: object = {}) => ({ emp: 'Назаров Фаррух', pos: 'Аналитик', dept: 'Продажи', dir: '', head: '', empMail: '', kind: 'Новый сотрудник', due: '2027-02-01', why: 'x', extra: '', need: ['Монитор'], ...x }) as any;
const only = () => Object.values(S.reqs)[0];
/** From the request to the equipment being ready; the units are in stock. */
async function ready(r: Req, count = 1) {
  await as('store', (t) => ops.addAssets(t, { type: 'Монитор', vendor: 'HP', model: 'Z', acc: '2026-12-23', loc: 'Офис, каб. 5' }, Array.from({ length: count }, (_, i) => 'SN-' + ++n + i)));
  await as('editor', (t) => ops.acceptReq(t, r.id, { grade: '', lines: Array.from({ length: count }, () => ops.newLine({ type: 'Монитор' })) }));
  const free = Object.values(S.assets).filter((a) => a.status === 'Свободно'); await as('editor', (t) => ops.reserve(t, r.id, S.reqs[r.id].lines.map((l, i) => ({ line: l.id, asset: free[i].id, why: 'x' }))));
}

test('заявка приходит NavTech один раз, без имени сотрудника; автору действия и посторонним не приходит', async () => {
  await connect('editor', 'editor2', 'head', 'fin', 'viewer'); await as('head', (t) => ops.createReq(t, form())); await run();
  expect(sent.map((m) => m.chat).sort()).toEqual([chat('editor'), chat('editor2')].sort()); expect(sent[0]).toMatchObject({ text: `Заявка ${ops.rno(only())} ждёт проверки.`, url: 'https://x/#z-' + only().id }); expect(JSON.stringify(sent)).not.toContain('Назаров');
  await run(); expect(sent).toEqual([]);
  await as('head', (t) => ops.editReq(t, only().id, form({ extra: 'y' }))); await run(); expect(sent).toEqual([]);
  // Sent back to the author, then again to NavTech.
  await as('editor', (t) => ops.decideReq(t, only().id, 'На доработке', 'тайная причина')); await run(); expect(sent.map((m) => m.chat)).toEqual([chat('head')]); expect(sent[0].text).toContain('на доработку'); expect(sent[0].text).not.toContain('тайная');
  await as('head', (t) => ops.editReq(t, only().id, form())); await run(); expect(sent).toHaveLength(2);
  await as('editor', (t) => ops.createReq(t, form({ emp: 'Другой Человек' }))); await run(); expect(sent.map((m) => m.chat)).toEqual([chat('editor2')]);
});
test('суперадминистратор получает сообщение, только если больше некому; без доступа не приходит', async () => {
  await connect('admin', 'editor'); await as('head', (t) => ops.createReq(t, form())); await run(); expect(sent.map((m) => m.chat)).toEqual([chat('editor')]);
  await raw(async (set) => { await set('roles/' + USERS.editor.email, { role: 'editor', off: 'уволен' }); });
  await as('head', (t) => ops.createReq(t, form({ emp: 'Второй Человек' }))); await run(); expect([...new Set(sent.map((m) => m.chat))]).toEqual([chat('admin')]);
});
test('готово к выдаче: получателю по ссылке, а пока он не подключён, автору; подключился позже — узнаёт сразу', async () => {
  await connect('head', 'store', 'it'); await as('head', (t) => ops.createReq(t, form())); const id = only().id; await ready(only(), 2); await run();
  expect(to('it')).toEqual([`Заявка ${ops.rno(only())}: оборудование зарезервировано, подготовьте рабочее место.`]);
  await as('it', (t) => ops.savePrep(t, id, { date: '2026-12-24' }, true)); await run();
  expect(to('head')).toEqual([`Заявка ${ops.rno(only())}: оборудование готово к выдаче. Сообщите получателю: он не подключён к боту.`]); expect(to('store')).toEqual([`Заявка ${ops.rno(only())}: оборудование готово, выдайте его сотруднику.`]); expect(to('it')).toEqual([]);
  const code = newCode(), key = personKey(only(), Object.values(S.staff)); expect(code).toMatch(/^[\w-]{24}$/); expect(key).toBe('r-' + id); await as('head', (t) => makeCode(t, code, key)); write(777, '/start ' + code); await run();
  expect(to(777)[0]).toContain('Подключено'); expect(to(777)[1]).toBe(`Ваше оборудование готово к выдаче: монитор. Заявка ${ops.rno(only())}.\nГде получить: Офис, каб. 5.`); expect(sent.every((m) => !m.url)).toBe(true); expect(to('head')).toEqual([]);
  await run(); expect(sent).toEqual([]); write(778, '/start ' + code); await run(); expect(to(778)[0]).toContain('действует один раз');
  // After the hand-over nothing is waiting any more.
  await as('store', (t) => ops.issue(t, id, { date: '2026-12-24', giver: 'x', signed: true })); await run(); expect(sent).toEqual([]); await env.withSecurityRulesDisabled(async (c) => { expect((await c.firestore().collection('tgseen').get()).size).toBe(0); });
});
test('получатель заблокировал бота: сообщение уходит автору; /stop отключает; группы и чужие коды не действуют', async () => {
  await as('hr', (t) => ops.savePerson(t, 'p1', { name: 'Назаров Фаррух', dept: 'Продажи' })); await connect('head'); await as('head', (t) => ops.createReq(t, form())); const key = personKey(only(), Object.values(S.staff)); expect(key).toBe('s-p1');
  await raw(async (set) => { await set('tg/s-p1', { chat: 777, since: 1 }); }); await ready(only()); blocked.add(777); await as('it', (t) => ops.savePrep(t, only().id, { date: '2026-12-24' }, true)); await run();
  expect(to('head')[0]).toContain('Сообщите получателю'); await env.withSecurityRulesDisabled(async (c) => { expect((await c.firestore().doc('tg/s-p1').get()).exists).toBe(false); });
  write(chat('head'), '/stop'); await run(); expect(to('head')[0]).toContain('отключены'); expect((await getDoc(doc(fs('head'), 'tg/' + mailKey('head@test.tj')))).exists()).toBe(false);
  const code = newCode(); await as('emp', (t) => makeCode(t, code, mailKey('emp@test.tj'))); write(-5, '/start ' + code, 'group'); write(9, '/start ../roles/admin@test.tj/xxxxxxxx'); write(9, 'привет'); await run(); expect(to(-5)).toEqual([]); expect(to(9)).toHaveLength(2);
  await run('sysadmin', Date.now() + 8 * 864e5); write(9, '/start ' + code); await run('sysadmin', Date.now() + 8 * 864e5); expect(to(9)).toEqual(['Срок ссылки истёк. Попросите новую.']);
});
test('Telegram недоступен: ничего не теряется и не повторяется', async () => {
  await connect('editor', 'editor2'); await as('head', (t) => ops.createReq(t, form())); down = true; await expect(run()).rejects.toThrow('Telegram'); down = false;
  const since = props.since, real = blocked, bad = { has: (c: number) => { if (c === chat('editor2')) throw new Error('сбой'); return false; } }; blocked = bad as any; const r = await run(); expect(r.bad).toBe('сбой'); expect(sent.map((m) => m.chat)).toEqual([chat('editor')]);
  expect(props.since).toBe(since); blocked = real; await run(); expect(sent.map((m) => m.chat)).toEqual([chat('editor2')]);
});
test('закупка: финансам на утверждение, закупщикам о решении', async () => {
  const pur = (status: string, log: any[] = []) => raw(async (set) => { await set('purchases/p9', { no: 'З-1', status, req: 'нет', log }); await set('journal/j' + ++n, { ts: new Date(), at: '', ref: 'p9', by: 'editor@test.tj', act: 'Закупка' }); });
  await connect('fin', 'buyer', 'admin'); await pur('approval'); await run(); expect(sent.map((m) => [m.chat, m.text, m.url])).toEqual([[chat('fin'), 'Закупка З-1 ждёт утверждения.', 'https://x/#p-p9']]);
  await pur('draft', [{ t: 1, x: 'Возвращена на доработку: дорого', w: '' }]); await run(); expect(sent.map((m) => [m.chat, m.text])).toEqual([[chat('buyer'), 'Закупка З-1 возвращена на доработку.']]);
  await pur('draft', [{ t: 1, x: 'Предложения обновлены', w: '' }]); await run(); expect(sent).toEqual([]); await pur('approval'); await run(); expect(to('fin')).toHaveLength(1);
});
test('правила: чат и коды другого человека недоступны, ссылку получателю даёт тот, кто ведёт заявки', async () => {
  await as('hr', (t) => ops.savePerson(t, 'p1', { name: 'Назаров Фаррух', dept: 'Продажи' })); await as('head', (t) => ops.createReq(t, form())); await connect('editor'); await raw(async (set) => { await set('tg/state', { bot: 'b', run: 1 }); await set('tgcodes/' + 'c'.repeat(24), { to: 'm-x', until: 1 }); });
  for (const u of ['head', 'emp', 'viewer', 'editor']) { await getDoc(doc(fs(u), 'tg/state')); await as(u, (t) => makeCode(t, newCode(), mailKey(USERS[u].email))); await denied(as(u, (t) => makeCode(t, newCode(), 'm-admin@test.tj'))); }
  for (const k of ['s-p1', 'r-' + only().id]) { for (const u of ['head', 'editor', 'hr', 'store']) { await getDoc(doc(fs(u), 'tg/' + k)); await as(u, (t) => makeCode(t, newCode(), k)); } for (const u of ['head2', 'emp', 'viewer', 'it', 'fin']) { await denied(getDoc(doc(fs(u), 'tg/' + k))); await denied(as(u, (t) => makeCode(t, newCode(), k))); } }
  for (const u of ['editor', 'head', 'emp']) { await denied(getDocs(collection(fs(u), 'tg'))); await denied(getDocs(collection(fs(u), 'tgcodes'))); await denied(getDoc(doc(fs(u), 'tgcodes/' + 'c'.repeat(24)))); await denied(setDoc(doc(fs(u), 'tg/' + mailKey(USERS[u].email)), { chat: 1 })); await denied(getDocs(collection(fs(u), 'tgseen'))); await denied(deleteDoc(doc(fs(u), 'tg/state'))); }
  await denied(getDoc(doc(fs('head'), 'tg/' + mailKey('editor@test.tj')))); await denied(setDoc(doc(fs('emp'), 'tgcodes/' + newCode()), { to: 'm-emp@test.tj', until: Date.now() + 30 * 864e5, by: 'emp@test.tj' }));
  await as('editor', (t) => disconnect(t, mailKey('editor@test.tj'))); await expect(run('editor')).rejects.toThrow('администратора');
});
test('готовый текст скрипта в Apps Script: запуск, расписание, отправка; токен не попадает в ошибки и базу', async () => {
  const TOKEN = '123456789:' + 'A'.repeat(35), log: string[] = [], triggers: any[] = [], pr: Record<string, string> = {}; let user = 'sysadmin', net = true; const got: string[] = [];
  const ans = (code: number, text: string) => ({ getResponseCode: () => code, getContentText: () => text });
  const ctx: any = vm.createContext({
    console: { error: (x: any) => log.push(String(x)), log: (x: any) => log.push(String(x)) }, Date,
    ScriptApp: { AuthMode: { FULL: 1 }, requireAllScopes() {}, getIdentityToken: () => 'a.' + b64({ aud: 'client-77' }) + '.c', getProjectTriggers: () => triggers, deleteTrigger: (t: any) => triggers.splice(triggers.indexOf(t), 1), newTrigger: (f: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push({ getHandlerFunction: () => f }) }) }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => pr[k] ?? null, setProperty: (k: string, v: string) => { pr[k] = String(v); }, setProperties: (o: any) => { Object.assign(pr, o); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { base64DecodeWebSafe: (s: string) => Buffer.from(s, 'base64url'), newBlob: (b: Buffer) => ({ getDataAsString: () => b.toString() }) },
    UrlFetchApp: { fetch: (url: string, o: any) => {
      if (url.includes('identitytoolkit')) return user ? ans(200, JSON.stringify({ idToken: jwt(user), email: USERS[user].email })) : ans(400, '{"error":{"message":"INVALID_IDP_RESPONSE : its audience is not allowed"}}');
      if (url.includes('api.telegram.org')) { if (!net) throw new Error('Address unavailable: ' + url); const m = url.split('/').pop()!; got.push(m); return ans(200, JSON.stringify({ ok: true, result: m === 'getMe' ? { username: 'nav_bot' } : m === 'getUpdates' ? [] : {} })); }
      const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', '-X', o.method.toUpperCase(), '-H', 'Authorization: ' + o.headers.Authorization, '-H', 'Content-Type: application/json', ...(o.payload ? ['--data-binary', '@-'] : []), url.replace('https://firestore.googleapis.com', HOST)], { input: o.payload || '', encoding: 'utf8' }), i = out.lastIndexOf('\n'); return ans(Number(out.slice(i + 1)), out.slice(0, i));
    } },
  });
  vm.runInContext(readFileSync('public/tg-bot.txt', 'utf8').replace('/*CFG*/null', JSON.stringify({ apiKey: 'k', projectId: P, app: 'https://x/' })), ctx);
  await expect(ctx.navtechBotStart()).rejects.toThrow('TOKEN'); pr.TOKEN = TOKEN; user = ''; await expect(ctx.navtechBotStart()).rejects.toThrow('client-77'); user = 'editor'; await expect(ctx.navtechBotStart()).rejects.toThrow('администратора'); user = 'sysadmin';
  await ctx.navtechBotStart(); await ctx.navtechBotStart(); expect(triggers).toHaveLength(1); expect(log.join()).toContain('@nav_bot подключён');
  const state = async () => (await getDoc(doc(fs('emp'), 'tg/state'))).data()!; expect(await state()).toMatchObject({ bot: 'nav_bot', err: '' });
  await connect('editor'); await as('head', (t) => ops.createReq(t, form())); got.length = 0; await ctx.navtechBotTick(); expect(got).toEqual(['getUpdates', 'sendMessage']);
  net = false; await ctx.navtechBotTick(); expect((await state()).err).toContain('Telegram не отвечает'); expect(JSON.stringify([log, await state()])).not.toContain('AAAA'); net = true; await ctx.navtechBotTick(); expect((await state()).err).toBe('');
  await ctx.navtechBotStop(); expect(triggers).toHaveLength(0);
}, 60000);
