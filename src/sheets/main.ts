// The script inside the Google table of HR. Built into one text (vite.sheets.config.ts) that is pasted into Apps Script.
import { load, lists, pass, plan, type Ask, type Lists, type Out } from './run';
import { restStore, signIn, type Http } from './rest';
import { S } from '../lib/store';
import { norm } from '../lib/util';

declare const SpreadsheetApp: any, ScriptApp: any, UrlFetchApp: any, PropertiesService: any, LockService: any, Utilities: any;
export interface Cfg { apiKey: string; projectId: string; prefix?: string; app: string }

const NAME = 'Новые сотрудники', REF = 'Справочник', HEAD = ['№', 'ФИО', 'Должность', 'Подразделение', 'Приказ', 'Дата', 'Дата выхода', 'Грейд', 'Особые примечания', 'Заявка', 'Состояние'], WIDTH = [45, 240, 260, 200, 100, 100, 110, 80, 320, 100, 330], ROWS = 500, HOUR = 36e5;
const book = () => SpreadsheetApp.getActiveSpreadsheet(), props = () => PropertiesService.getDocumentProperties(), ui = () => SpreadsheetApp.getUi();
const heads = (v: any[]) => v.map((c) => norm(c).replace(/[:*]+\s*$/, ''));
/** The list is found by its headings, so the sheet may be renamed and may stand anywhere. */
function table() {
  for (const sh of book().getSheets()) {
    if (sh.getName() === REF || !sh.getLastRow()) continue; const v = sh.getRange(1, 1, Math.min(20, sh.getLastRow()), sh.getLastColumn()).getValues(), at = v.findIndex((r: any[]) => { const h = heads(r); return h.some((c) => /^(фио|ф\.? ?и\.? ?о)/.test(c)) && h.some((c) => /^должность/.test(c)); });
    if (at >= 0) return { sh, at, H: heads(v[at]) };
  }
  return null;
}
const col = (H: string[], re: RegExp) => H.findIndex((c) => re.test(c)) + 1;
function grid(sh: any): string[][] { const tz = book().getSpreadsheetTimeZone(); return sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues().map((r: any[]) => r.map((c) => (Object.prototype.toString.call(c) === '[object Date]' ? Utilities.formatDate(c, tz, 'yyyy-MM-dd') : String(c ?? '')))); }

const http: Http = (method, url, body, token) => { const r = UrlFetchApp.fetch(url, { method, muteHttpExceptions: true, ...(body ? { contentType: 'application/json', payload: JSON.stringify(body) } : {}), headers: token ? { Authorization: 'Bearer ' + token } : {} }); return { code: r.getResponseCode(), text: r.getContentText() }; };
/** Client number of this script: Firebase has to know it. */
function clientId() { const t = ScriptApp.getIdentityToken(); if (!t) return ''; return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(t.split('.')[1])).getDataAsString()).aud as string; }
async function open(C: Cfg) {
  const g = ScriptApp.getIdentityToken(); if (!g) throw new Error('Google не выдал удостоверение: проверьте, что файл appsscript.json вставлен полностью');
  let u; try { u = await signIn(http, C.apiKey, g); } catch (e: any) { throw new Error(/audience|not allowed|INVALID_IDP/i.test(e.message) ? 'приложение ещё не знает эту таблицу. Администратору: Firebase → Authentication → Sign-in method → Google → Safelist client IDs, добавьте ' + clientId() : 'вход не удался: ' + e.message); }
  const st = restStore(http, C.projectId, u.token, () => S.me, undefined, C.prefix || ''); await load(st, u); return st;
}

function show(C: Cfg, t: any, out: Out[]) {
  let a = col(t.H, /^заявка$/), b = col(t.H, /^состояние$/), last = t.sh.getLastColumn();
  if (!a) { a = ++last; t.sh.getRange(t.at + 1, a).setValue('Заявка').setFontWeight('bold'); } if (!b) { b = ++last; t.sh.getRange(t.at + 1, b).setValue('Состояние').setFontWeight('bold'); }
  for (const o of out) {
    if (o.no) t.sh.getRange(o.row, a).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(o.no).setLinkUrl(C.app + '#z-' + o.id).build());
    const c = t.sh.getRange(o.row, b); if (c.getValue() !== o.text) c.setValue(o.text).setFontColor({ ok: '#1b7f4b', wait: '#9a6700', bad: '#c0342b' }[o.kind]);
  }
}
function putLists(L: Lists) {
  const sh = book().getSheetByName(REF) || book().insertSheet(REF, book().getSheets().length), n = Math.max(L.positions.length, L.depts.length, L.grades.length) + 1, rows: string[][] = [['Должность', 'Грейд', 'Подразделение', 'Код грейда', 'Название грейда']];
  for (let i = 0; i < n - 1; i++) rows.push([L.positions[i]?.[0] || '', L.positions[i]?.[1] || '', L.depts[i] || '', L.grades[i]?.[0] || '', L.grades[i]?.[1] || '']);
  if (JSON.stringify(sh.getDataRange().getValues()) === JSON.stringify(rows)) return; sh.clearContents(); sh.getRange(1, 1, n, 5).setNumberFormat('@').setValues(rows); sh.getRange(1, 1, 1, 5).setFontWeight('bold'); sh.setFrozenRows(1);
}
function checks(t: any) {
  const ref = book().getSheetByName(REF), from = t.at + 2, n = Math.max(ROWS, t.sh.getMaxRows() - from + 1); if (t.sh.getMaxRows() < from + n - 1) t.sh.insertRowsAfter(t.sh.getMaxRows(), from + n - 1 - t.sh.getMaxRows());
  const list = (re: RegExp, c: string) => { const k = col(t.H, re); if (k) t.sh.getRange(from, k, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInRange(ref.getRange(c + '2:' + c), true).setAllowInvalid(true).build()); };
  list(/^должность/, 'A'); list(/^(подразделение|отдел|департамент)/, 'C'); list(/^грейд/, 'D');
  for (const re of [/^дата( приказа)?$/, /^дата (выхода|начала|приема)/]) { const k = col(t.H, re); if (k) t.sh.getRange(from, k, n, 1).setNumberFormat('dd.mm.yyyy').setDataValidation(SpreadsheetApp.newDataValidation().requireDate().setAllowInvalid(true).build()); }
}
function makeTable() {
  const B = book(), first = B.getSheets()[0], fresh = !first.getLastRow(), sh = fresh ? first.setName(NAME) : B.insertSheet(NAME, 0);
  if (fresh) B.setSpreadsheetLocale('ru_RU'); // 23.12.2026 is a date, and 05.12 is the fifth of December
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setFontColor('#ffffff').setBackground('#1b2340'); sh.setFrozenRows(1); WIDTH.forEach((w, i) => sh.setColumnWidth(i + 1, w)); return table()!;
}

async function work(C: Cfg, ask?: Ask) {
  const lock = LockService.getDocumentLock(); if (!lock.tryLock(ask ? 20000 : 1000)) { if (ask) throw new Error('таблица сейчас обрабатывается, повторите через минуту'); return null; }
  try {
    const t = table(); if (!t) { if (ask) throw new Error('в таблице нет столбцов «ФИО» и «Должность»'); return null; }
    const P = props(), all = P.getProperties(), marks = Object.fromEntries(Object.entries<string>(all).filter(([k]) => k.startsWith('r_')).map(([k, v]) => [k.slice(2), v])), save = (x: Record<string, string>) => { if (Object.keys(x).length) P.setProperties(Object.fromEntries(Object.entries(x).map(([k, v]) => ['r_' + k, v]))); }, g = grid(t.sh);
    if (!ask) { const p = plan(g, marks, Date.now() - Number(all.seen || 0) > HOUR); save(p.set); if (!p.work || (Number(all.hold || 0) > Date.now() && !Object.keys(p.set).length)) return null; }
    // A failure, or rows waiting for a person, must not be read again every five minutes: once an hour, or when the table changes.
    P.setProperties({ seen: String(Date.now()), hold: String(Date.now() + HOUR) });
    const st = await open(C), r = await pass(st, g, marks, ask); save(r.set); show(C, t, r.out); putLists(lists()); P.deleteProperty('err'); if (!r.stopped) P.deleteProperty('hold'); return r;
  } finally { lock.releaseLock(); }
}
const tell = (title: string, x: string) => ui().alert(title, x, ui().ButtonSet.OK);
/** Google lets a person leave some permissions unticked and does not ask again by itself: this opens the request once more. */
const guard = (f: () => Promise<void>) => { ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); return attempt(f); };
const attempt = async (f: () => Promise<void>) => { try { await f(); } catch (e: any) { tell('Не получилось', (e?.message || String(e)).replace(/^./, (c: string) => c.toUpperCase())); } };
const summary = (r: any) => (r.sent.length ? 'Отправлено заявок: ' + r.sent.length + '.' : r.stopped ? 'Ничего не отправлено.' : 'Новых строк для отправки нет.') + (r.out.some((o: Out) => o.kind !== 'ok') ? '\nТребуют внимания: ' + r.out.filter((o: Out) => o.kind !== 'ok').length + ', причина в столбце «Состояние».' : '');
const TICK = 'navtechTick';

export function menu() { ui().createMenu('NavTech').addItem('Подключить таблицу', 'navtechConnect').addSeparator().addItem('Отправить все', 'navtechAll').addItem('Отправить выбранную строку', 'navtechRow').addItem('Обновить состояние и списки', 'navtechRefresh').addSeparator().addItem('Отключить автоматическую отправку', 'navtechOff').addToUi(); }
export const connect = (C: Cfg) => guard(async () => {
  await open(C); putLists(lists()); const t = table() || makeTable(); checks(t);
  if (!ScriptApp.getProjectTriggers().some((x: any) => x.getHandlerFunction() === TICK)) ScriptApp.newTrigger(TICK).timeBased().everyMinutes(5).create();
  tell('Таблица подключена', 'Заявки отправляются от имени ' + S.me!.email + '.\nЗаполните строку: в течение 10 минут она сама станет заявкой, номер появится в столбце «Заявка». Закрывать таблицу можно.');
});
export const all = (C: Cfg) => guard(async () => { const r = await work(C, { all: true, ready: (n) => ui().alert('Отправить заявки в NavTech: ' + n + '?', 'Каждая готовая строка станет заявкой на оборудование.', ui().ButtonSet.OK_CANCEL) === ui().Button.OK }); tell('NavTech', summary(r)); });
export const row = (C: Cfg) => guard(async () => { const n = book().getActiveSheet().getActiveRange().getRow(), r = await work(C, { row: n, ready: () => ui().alert('Отправить строку ' + n + '?', 'Заявка уйдёт в NavTech, даже если строка требовала решения.', ui().ButtonSet.OK_CANCEL) === ui().Button.OK }), o = r!.out.find((x) => x.row === n); tell('Строка ' + n, o ? [o.no, o.text].filter(Boolean).join(': ') : 'В этой строке нет сотрудника.'); });
export const refresh = (C: Cfg) => guard(async () => { await work(C, { row: -1 }); tell('NavTech', 'Состояние заявок и списки обновлены.'); });
export const off = () => guard(async () => { for (const x of ScriptApp.getProjectTriggers()) if (x.getHandlerFunction() === TICK) ScriptApp.deleteTrigger(x); tell('NavTech', 'Автоматическая отправка отключена. Созданные заявки остались.'); });
/** Every five minutes. The base is asked only when there is a row to work on. */
export async function tick(C: Cfg) { try { await work(C); } catch (e: any) { const x = e?.message || String(e), P = props(); console.error(x); if (P.getProperty('err') !== x) { P.setProperty('err', x); book().toast(x, 'NavTech: заявки не отправлены', -1); } } }
/** The grade follows the position as soon as it is chosen. */
export function edit(e: any) {
  const sh = e?.range?.getSheet?.(); if (!sh || sh.getName() === REF) return; const t = table(); if (!t || t.sh.getSheetId() !== sh.getSheetId()) return;
  const p = col(t.H, /^должность/), g = col(t.H, /^грейд/), ref = book().getSheetByName(REF), a = e.range.getRow(), b = e.range.getLastRow(); if (!p || !g || !ref || !ref.getLastRow() || e.range.getColumn() > p || e.range.getLastColumn() < p || (e.range.getColumn() <= g && e.range.getLastColumn() >= g)) return;
  const M = new Map<string, string>(ref.getRange(1, 1, ref.getLastRow(), 2).getValues().map((r: any[]) => [norm(r[0]), String(r[1])]));
  for (let r = Math.max(a, t.at + 2); r <= b; r++) sh.getRange(r, g).setValue(M.get(norm(sh.getRange(r, p).getValue())) || '');
}
