// Sign-in with the corporate login. The password goes to the gateway inside the company network and nowhere else; the application only gets a pass for Firebase.
import { useSyncExternalStore } from 'react';

/** Document public/login: known before sign-in, so it holds nothing secret. */
export interface AdLogin { url: string; on: boolean; sessH: number; idleMin: number }
export interface AdCfg {
  on: boolean; host: string; port: number; baseDn: string; bindDn: string; bindPw?: string; hasPw: boolean; userBase: string; userFilter: string; groupBase: string; groupFilter: string;
  attrs: Record<'login' | 'mail' | 'name' | 'dept' | 'title' | 'empId', string>; ca: string; caInfo: { subject: string; to: string; print: string }[]; map: { group: string; role: string }[]; syncMin: number; sessH: number; idleMin: number;
}
export interface AdSync { at: string; ok: boolean; by: string; found: number; linked: number; changed: number; closed: number; txt: string; warn: string[]; hold?: string[] }
export interface AdState { cfg: AdCfg; last: AdSync | null; errors: { at: string; txt: string }[] }
export interface AdLog { id: string; kind: 'login' | 'role' | 'sync' | 'config'; ok: boolean; at: string; login?: string; mail?: string; why?: string; ip?: string; by?: string; txt?: string }

let conf: AdLogin = { url: '', on: false, sessH: 12, idleMin: 60 };
const subs = new Set<() => void>();
export const adConf = () => conf;
export const setAdConf = (x: Partial<AdLogin> | undefined) => { conf = { ...conf, ...x }; subs.forEach((f) => f()); };
export const useAdConf = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => conf);

/** Address of the gateway: https only, a local one is allowed for development. */
export function gateUrl(s: string): string {
  let u: URL; try { u = new URL(s.trim()); } catch { return ''; }
  return (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) && !u.username && !u.search && !u.hash ? (u.origin + u.pathname).replace(/\/+$/, '') : '';
}
export async function ask<R>(path: string, body?: unknown, token?: string, ms = 30000, url = conf.url): Promise<R> {
  const base = gateUrl(url); if (!base) throw new Error('Адрес шлюза не задан');
  let r: Response, x: any;
  try { r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(ms), credentials: 'omit', referrerPolicy: 'no-referrer' }); }
  catch { throw new Error('Нет связи со шлюзом. Он доступен из офиса и через VPN'); }
  try { x = await r.json(); } catch { throw new Error('Шлюз ответил непонятно (' + r.status + ')'); }
  if (!r.ok) throw new Error(x?.error || 'Ошибка шлюза ' + r.status);
  return x as R;
}

const SEEN = 'itp.seen';
/** Ends the session of a corporate sign-in: after its full time, or when nobody has touched the page. */
export function watchSession(startedMs: number, end: () => void) {
  const now = () => Date.now(), touch = () => { try { sessionStorage.setItem(SEEN, String(now())); } catch { /* private window */ } };
  const late = () => now() - startedMs > conf.sessH * 36e5 || now() - Number(sessionStorage.getItem(SEEN) || now()) > conf.idleMin * 6e4;
  if (now() - startedMs < 60000) touch();
  if (late()) { end(); return; }
  touch(); let last = now();
  for (const e of ['pointerdown', 'keydown', 'scroll']) addEventListener(e, () => { if (now() - last > 5000 && !late()) { last = now(); touch(); } }, { passive: true, capture: true });
  const t = setInterval(() => { if (late()) { clearInterval(t); end(); } }, 15000);
}
