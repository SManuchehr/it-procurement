// The Telegram bot inside Google Apps Script. Built into one text (vite.sheets.config.ts --mode bot) that is pasted there.
// The token is kept in the properties of the script only: never in the base, the site or the messages of errors.
import { runOp } from '../lib/db';
import { S } from '../lib/store';
import { restStore, signIn, type Http } from '../sheets/rest';
import { load, pass, type Answer, type Api } from './run';

declare const ScriptApp: any, UrlFetchApp: any, PropertiesService: any, LockService: any, Utilities: any;
export interface Cfg { apiKey: string; projectId: string; prefix?: string; app: string }

const TICK = 'navtechBotTick', HOUR = 36e5, props = () => PropertiesService.getScriptProperties();
const token = () => { const t = String(props().getProperty('TOKEN') || '').trim(); if (!/^\d+:[\w-]{30,}$/.test(t)) throw new Error('в свойствах скрипта нет TOKEN: «Настройки проекта» → «Свойства скрипта», имя TOKEN, значение от @BotFather'); return t; };
const clean = (e: any) => String(e?.message || e).replace(/\d{5,}:[\w-]{30,}/g, '***');
const http: Http = (method, url, body, bearer) => { const r = UrlFetchApp.fetch(url, { method, muteHttpExceptions: true, ...(body ? { contentType: 'application/json', payload: JSON.stringify(body) } : {}), headers: bearer ? { Authorization: 'Bearer ' + bearer } : {} }); return { code: r.getResponseCode(), text: r.getContentText() }; };
const api = (): Api => { const t = token(); return async (method, body) => {
  // Google puts the whole address, token included, into the text of a network error.
  try { return JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + t + '/' + method, { method: 'post', muteHttpExceptions: true, contentType: 'application/json', payload: JSON.stringify(body || {}) }).getContentText()) as Answer; } catch (e) { return { ok: false, description: clean(e).slice(0, 200) }; }
}; };
async function open(C: Cfg) {
  const g = ScriptApp.getIdentityToken(); if (!g) throw new Error('Google не выдал удостоверение: проверьте, что файл appsscript.json вставлен полностью');
  const id = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(g.split('.')[1])).getDataAsString()).aud;
  let u; try { u = await signIn(http, C.apiKey, g); } catch (e: any) { throw new Error(/audience|not allowed|INVALID_IDP/i.test(e.message) ? 'база ещё не знает этот скрипт. Firebase → Authentication → Sign-in method → Google → Safelist client IDs, добавьте номер: ' + id : clean(e)); }
  const st = restStore(http, C.projectId, u.token, () => S.me, undefined, C.prefix || ''); await load(st, u); return st;
}
async function work(C: Cfg, first = false) {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(first ? 30000 : 1000)) { if (first) throw new Error('бот сейчас работает, повторите через минуту'); return null; }
  try {
    const P = props(), tg = api(), st = await open(C), now = Date.now(), put = async (err: string) => { P.setProperties({ shown: String(now), err }); await runOp(st.db, async (t) => t.put('tg', 'state', { bot: P.getProperty('bot'), run: now, err })); };
    if (first) {
      const me = await tg('getMe'); if (!me.ok) throw new Error('Telegram не принял TOKEN: ' + me.description); await tg('deleteWebhook');
      P.setProperty('bot', me.result.username); if (!P.getProperty('since')) P.setProperty('since', String(now));
    }
    if (!P.getProperty('bot')) throw new Error('сначала запустите navtechBotStart');
    let err = '', r = null;
    try { r = await pass({ st, tg, now, app: C.app, mem: { get: (k) => P.getProperty(k) || '', set: (k, v) => P.setProperty(k, v) } }); err = r.bad; } catch (e) { err = clean(e); }
    if (err) console.error(err);
    if (first || err !== (P.getProperty('err') || '') || now - Number(P.getProperty('shown') || 0) > HOUR) await put(err);
    if (first && err) throw new Error(err); return r;
  } finally { lock.releaseLock(); }
}
const attempt = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { console.error('Не получилось: ' + clean(e)); throw new Error(clean(e)); } };
const mine = () => ScriptApp.getProjectTriggers().filter((x: any) => x.getHandlerFunction() === TICK);

export const start = (C: Cfg) => attempt(async () => {
  if (ScriptApp.requireAllScopes) ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL);
  await work(C, true); if (!mine().length) ScriptApp.newTrigger(TICK).timeBased().everyMinutes(5).create();
  console.log('Бот @' + props().getProperty('bot') + ' подключён, проверка каждые 5 минут. Откройте приложение и нажмите «Подключить Telegram».');
});
export const tick = (C: Cfg) => attempt(() => work(C));
export const stop = () => attempt(async () => { for (const x of mine()) ScriptApp.deleteTrigger(x); console.log('Бот остановлен. Запустить снова: navtechBotStart'); });
