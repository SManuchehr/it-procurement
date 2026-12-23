// The very text that is pasted into Google Apps Script, run against a make-believe table and the real rules of the emulator.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, env, pull, raw, reset, start, USERS } from './env';
import { S } from '../src/lib/store';
import { grades0 } from '../src/lib/grades';
import * as ops from '../src/lib/ops';

const P = 'demo-sheets', b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (u: string) => b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + P, aud: P, sub: u, user_id: u, iat: 1, exp: 4102444800, email: USERS[u].email, email_verified: true, firebase: { sign_in_provider: 'google.com', identities: {} } }) + '.';
beforeAll(async () => { if (!existsSync('public/hr-sheets.txt')) throw new Error('сначала npm run sheets'); await start(P); }); afterAll(() => env.cleanup());
beforeEach(async () => { await reset(); await raw(async (set) => { await set('settings/grades', { json: JSON.stringify({ list: grades0(), pos: { 'аналитик': 'G3' } }) }); await set('settings/dicts', { json: JSON.stringify({ positions: ['Аналитик', 'Курьер'], depts: ['Продажи'] }) }); }); await pull(); });

/** Just enough of Google Sheets. */
function google(user: string, cells: Record<string, any[][]>) {
  const props: Record<string, string> = {}, alerts: string[] = [], triggers: any[] = [], calls: string[] = []; let yes = true, active = 2;
  const sheet = (name: string): any => {
    const g = () => cells[name], R = () => g().reduce((m, r, i) => (r.some((c) => c !== '') ? i + 1 : m), 0), W = () => Math.max(0, ...g().map((r) => r.reduce((m: number, c: any, i: number) => (c !== '' && c !== undefined ? i + 1 : m), 0)));
    const me: any = { getName: () => name, getSheetId: () => name, setName: (n: string) => { cells[n] = cells[name]; delete cells[name]; name = n; return me; }, getLastRow: R, getLastColumn: W, getMaxRows: () => 1000, setFrozenRows() {}, setColumnWidth() {}, clearContents() { cells[name] = []; }, insertRowsAfter() {}, getDataRange: () => me.getRange(1, 1, Math.max(1, R()), Math.max(1, W())), getActiveRange: () => me.getRange(active, 1),
      getRange: (r: any, c = 1, h = 1, w = 1): any => { if (typeof r === 'string') return {}; const x: any = { getSheet: () => me, getRow: () => r, getLastRow: () => r + h - 1, getColumn: () => c, getLastColumn: () => c + w - 1, getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => g()[r - 1 + i]?.[c - 1 + j] ?? '')), getValue: () => x.getValues()[0][0], setValues: (v: any[][]) => { v.forEach((l, i) => l.forEach((z, j) => { while (g().length < r + i) g().push([]); const q = g()[r - 1 + i]; while (q.length < c + j) q.push(''); q[c - 1 + j] = z; })); return x; }, setValue: (z: any) => x.setValues([[z]]), setRichTextValue: (z: any) => x.setValue(z.t) }; for (const k of ['setFontWeight', 'setFontColor', 'setBackground', 'setNumberFormat', 'setDataValidation']) x[k] = () => x; return x; } };
    return me;
  };
  const chain = (end: () => any): any => new Proxy({}, { get: (_t, k) => (k === 'build' ? () => ({}) : () => chain(end)) });
  const B = { getSheets: () => Object.keys(cells).map(sheet), getSheetByName: (n: string) => (cells[n] ? sheet(n) : null), insertSheet: (n: string) => { cells[n] = []; return sheet(n); }, getSpreadsheetTimeZone: () => 'x', setSpreadsheetLocale: () => {}, getActiveSheet: () => sheet(Object.keys(cells)[0]), toast: (x: string) => { alerts.push(x); } };
  const ctx: any = vm.createContext({
    console: { error() {}, log() {} }, Date,
    SpreadsheetApp: { getActiveSpreadsheet: () => B, getUi: () => ({ alert: (a: string, b: string) => { alerts.push(a + ' ' + b); return yes ? 1 : 0; }, ButtonSet: {}, Button: { OK: 1 }, createMenu: () => chain(() => 0) }), newRichTextValue: () => { const o: any = { t: '', setText: (t: string) => { o.t = t; return o; }, setLinkUrl: (u: string) => { o.u = u; return o; }, build: () => o }; return o; }, newDataValidation: () => chain(() => 0) },
    ScriptApp: { AuthMode: { FULL: 'FULL' }, requireAllScopes: () => {}, getIdentityToken: () => 'a.' + b64({ aud: 'client-77' }) + '.c', getProjectTriggers: () => triggers, deleteTrigger: (t: any) => triggers.splice(triggers.indexOf(t), 1), newTrigger: (n: string) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => triggers.push({ getHandlerFunction: () => n }) }) }) }) },
    PropertiesService: { getDocumentProperties: () => ({ getProperties: () => ({ ...props }), getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => { props[k] = v; }, setProperties: (o: any) => { Object.assign(props, o); }, deleteProperty: (k: string) => { delete props[k]; } }) },
    LockService: { getDocumentLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10), base64DecodeWebSafe: (s: string) => Buffer.from(s, 'base64url'), newBlob: (b: Buffer) => ({ getDataAsString: () => b.toString() }) },
    UrlFetchApp: { fetch: (url: string, o: any) => {
      calls.push(url); const ans = (code: number, text: string) => ({ getResponseCode: () => code, getContentText: () => text });
      if (url.includes('identitytoolkit')) return user ? ans(200, JSON.stringify({ idToken: jwt(user), email: USERS[user].email, displayName: 'Имя ' + user })) : ans(400, '{"error":{"message":"INVALID_IDP_RESPONSE : its audience is not allowed"}}');
      const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', '-X', o.method.toUpperCase(), '-H', 'Authorization: ' + o.headers.Authorization, '-H', 'Content-Type: application/json', ...(o.payload ? ['--data-binary', '@-'] : []), url.replace('https://firestore.googleapis.com', 'http://127.0.0.1:8787')], { input: o.payload || '', encoding: 'utf8' }), i = out.lastIndexOf('\n'); return ans(Number(out.slice(i + 1)), out.slice(0, i));
    } },
  });
  vm.runInContext(readFileSync('public/hr-sheets.txt', 'utf8').replace('/*CFG*/null', JSON.stringify({ apiKey: 'k', projectId: P, app: 'https://x/' })), ctx);
  return { ctx, props, alerts, triggers, calls, say: (v: boolean) => { yes = v; }, at: (r: number) => { active = r; } };
}
const H = ['№', 'ФИО', 'Должность', 'Подразделение', 'Приказ', 'Дата', 'Дата выхода', 'Грейд', 'Особые примечания'], day = new Date('2027-02-01T00:00:00Z');
const list = (...r: any[][]) => ({ 'Лист1': [H.slice(), ...r] }), man = (emp = 'Назаров Фаррух', x: any[] = []) => ['1', emp, 'Аналитик', 'Продажи', '15', day, day, '', 'монитор 27 заменить на 32', ...x], reqs = () => Object.values(S.reqs);

test('пустая таблица: подключение создаёт столбцы, списки и расписание; грейд ставится по должности', async () => {
  const c: Record<string, any[][]> = { 'Лист1': [] }, g = google('hr', c); await g.ctx.navtechConnect(); expect(g.alerts.join()).toContain('Таблица подключена');
  expect(c['Новые сотрудники'][0].slice(0, 9)).toEqual(H); expect(c['Справочник'].slice(0, 2)).toEqual([['Должность', 'Грейд', 'Подразделение', 'Код грейда', 'Название грейда'], ['Аналитик', 'G3', 'Продажи', 'G1', 'Базовый']]); expect(g.triggers).toHaveLength(1);
  c['Новые сотрудники'][1] = ['', 'Назаров Фаррух', 'Аналитик', '', '', '', '', '', '']; const sh = g.ctx.SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Новые сотрудники'); g.ctx.onEdit({ range: sh.getRange(2, 3) }); expect(c['Новые сотрудники'][1][7]).toBe('G3');
  await g.ctx.navtechOff(); expect(g.triggers).toHaveLength(0);
});
test('строка уходит сама со второго прохода, сразу в работу и один раз; дальше база не читается', async () => {
  const c = list(man()), g = google('hr', c); await g.ctx.navtechTick(); await pull(); expect(reqs()).toHaveLength(0); expect(g.calls).toHaveLength(0);
  await g.ctx.navtechTick(); await pull(); expect(reqs()).toHaveLength(1);
  expect(reqs()[0]).toMatchObject({ emp: 'Назаров Фаррух', grade: 'G3', due: '2027-02-01', creator: 'hr@test.tj', status: 'В работе', src: 'hr', auto: true }); expect(reqs()[0].lines.map((l) => l.st)).toEqual(reqs()[0].hire!.lines.map(() => 'Проверка')); expect(c['Лист1'][1][10]).toContain('принята в работу'); expect(reqs()[0].hire!.lines.find((l) => l.type === 'Монитор')!.min).toEqual({ inch: 31.5 });
  expect(Object.values(S.staff).map((p) => p.name)).toEqual(['Назаров Фаррух']); expect(Object.values(S.journal)).toHaveLength(1);
  expect(c['Лист1'][0].slice(9)).toEqual(['Заявка', 'Состояние']); expect(c['Лист1'][1][9]).toBe('2026-001'); expect(c['Лист1'][1][10]).toContain('Отправлена');
  const n = g.calls.length; await g.ctx.navtechTick(); await g.ctx.navtechTick(); expect(g.calls.length).toBe(n);
  // Changed in the table: the request follows while NavTech has not started on it.
  c['Лист1'][1][6] = new Date('2027-02-08T00:00:00Z'); await g.ctx.navtechTick(); await g.ctx.navtechTick(); await pull(); expect(reqs()).toHaveLength(1); expect(reqs()[0]).toMatchObject({ due: '2027-02-08', status: 'В работе', auto: true });
  // Once NavTech has touched it, the table no longer changes it and says so.
  await as('editor', (t) => ops.acceptReq(t, reqs()[0].id, { grade: 'G3', lines: reqs()[0].lines })); expect(reqs()[0].auto).toBeFalsy(); await g.ctx.navtechRefresh(); expect(c['Лист1'][1][10]).toBe('В работе: подобрать со склада или купить');
  c['Лист1'][1][6] = new Date('2027-02-15T00:00:00Z'); await g.ctx.navtechTick(); await g.ctx.navtechTick(); await pull(); expect(reqs()[0].due).toBe('2027-02-08'); expect(c['Лист1'][1][10]).toContain('другие данные: дата выхода'); c['Лист1'][1][6] = day;
  // A second copy of the table cannot send it again.
  const two = google('hr', list(man())); await two.ctx.navtechAll(); await pull(); expect(reqs()).toHaveLength(1);
});
test('непонятое примечание и грейд не по должности идут на проверку NavTech', async () => {
  const c = list(man('Иванов Иван').map((x, i) => (i === 8 ? 'нужен пропуск на парковку' : x)), man('Петров Пётр').map((x, i) => (i === 7 ? 'G2' : x))), g = google('hr', c); await g.ctx.navtechAll(); await pull();
  expect(reqs()).toHaveLength(1); expect(reqs()[0]).toMatchObject({ emp: 'Иванов Иван', status: 'На проверке', lines: [] }); expect(c['Лист1'][1][10]).toContain('ждёт проверки: примечание');
  g.at(3); await g.ctx.navtechRow(); await pull(); expect(reqs().find((r) => r.emp === 'Петров Пётр')).toMatchObject({ status: 'На проверке', grade: 'G2' }); expect(c['Лист1'][2][10]).toContain('грейд не по должности');
});
test('сомнительное ждёт человека, неполное объяснено, лишнего чтения нет', async () => {
  const c = list(man('Иванов Иван').map((x, i) => (i === 2 ? 'Курьер' : x)), man('Петров Пётр').map((x, i) => (i === 2 ? 'Юрист' : i === 7 ? 'G2' : x))), g = google('hr', c); await g.ctx.navtechTick(); await g.ctx.navtechTick(); await pull(); expect(reqs()).toHaveLength(0);
  expect(c['Лист1'][1][10]).toContain('не привязан грейд'); expect(c['Лист1'][2][10]).toContain('Новая должность'); const n = g.calls.length; await g.ctx.navtechTick(); expect(g.calls.length).toBe(n);
  g.at(3); await g.ctx.navtechRow(); await pull(); expect(reqs().map((r) => r.emp)).toEqual(['Петров Пётр']); expect(S.dict); 
});
test('чужая роль, незнакомая таблица и отказ в окне: ничего не создаётся, причина сказана', async () => {
  const a = google('viewer', list(man())); await a.ctx.navtechAll(); expect(a.alerts.join()).toContain('нужна роль HR'); const b = google('', list(man())); await b.ctx.navtechAll(); expect(b.alerts.join()).toContain('client-77');
  await b.ctx.navtechTick(); await b.ctx.navtechTick(); const n = b.calls.length; await b.ctx.navtechTick(); expect(b.calls.length).toBe(n);
  const d = google('hr', list(man())); d.say(false); await d.ctx.navtechAll(); const many = google('hr', list(...Array.from({ length: 16 }, (_, i) => man('Человек Номер' + i)))); await many.ctx.navtechTick(); await many.ctx.navtechTick(); await pull(); expect(reqs()).toHaveLength(0);
});
