// Handing out the scripts for Google Apps Script with the address of the base already inside.
import { toast } from '../lib/store';

export async function scriptText(file: string) {
  const C = (window as any).FB; if (!C) throw new Error('общая база не настроена');
  const r = await fetch('./' + file, { cache: 'no-cache' }), t = r.ok ? await r.text() : ''; if (!t.includes('/*CFG*/null')) throw new Error('файл скрипта не найден на сайте');
  return t.replace('/*CFG*/null', () => JSON.stringify({ apiKey: C.apiKey, projectId: C.projectId, prefix: C.prefix || '', app: location.origin + location.pathname }));
}
/** What the script may do; names are added to the address of Google. */
export const manifestText = (more: string[]) => JSON.stringify({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dushanbe', dependencies: {}, exceptionLogging: 'STACKDRIVER', runtimeVersion: 'V8', oauthScopes: ['openid', ...['userinfo.email', 'userinfo.profile', ...more].map((s) => 'https://www.googleapis.com/auth/' + s)] }, null, 2);
export const copyText = async (f: () => string | Promise<string>, msg: string) => { try { await navigator.clipboard.writeText(await f()); toast(msg); } catch (e: any) { toast('Не скопировано: ' + (e?.message || e), 6000); } };
