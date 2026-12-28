// Telegram: who is connected, and what is waiting for whom. Used by the application and by the bot script (src/bot).
import type { Line, Purchase, Req } from './model';
import type { Act } from './roles';
import type { T } from './db';
import { rno } from './ops';
import { nk } from './util';

/** A connected chat. The key says whose it is: m-<mail> user of the application, s-<id> row of the staff list, r-<id> request. */
export interface Tg { id: string; chat: number; since: number }
/** Written by the script; the application shows by it whether the bot works. */
export interface TgState { bot: string; run: number; err?: string }
/** One-time code of the link that connects a chat. */
export interface TgCode { id: string; to: string; until: number }
export const LIFE = 7 * 864e5, SILENT = 2 * 36e5;

export const mailKey = (m: string) => 'm-' + m.toLowerCase();
/** Whom to write about the equipment being ready. A person with a mail is the user of the application, if connected as one. */
export function personKey(r: Req, staff: { id: string; name?: string; gone?: string }[]): string {
  const L = staff.filter((p) => !p.gone && p.name && nk(p.name) === nk(r.emp)), own = L.find((p) => p.id === r.hire?.staff);
  // Namesakes: the link then belongs to this request only.
  return own ? 's-' + own.id : L.length === 1 ? 's-' + L[0].id : 'r-' + r.id;
}
export const newCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_');
export const linkOf = (bot: string, code: string) => 'https://t.me/' + bot + '?start=' + code;
export async function makeCode(t: T, code: string, to: string) { t.put('tgcodes', code, { to, until: t.now + LIFE }); }
export async function disconnect(t: T, key: string) { t.del('tg', key); }

/** Something waiting for a person. key: the same thing is told to the same person once, until it is over. */
export interface Notice { key: string; to: 'recipient' | 'author' | Act; text: string }
const kinds = (L: Line[]) => [...new Set(L.map((l) => l.type.toLowerCase()))].join(', ');
/** Everything a request waits for now. Names, prices, serial numbers and reasons stay in the application: Telegram is an outside service. */
export function reqNotices(r: Req, place = ''): Notice[] {
  if (r.sample) return [];
  const no = rno(r), N: Notice[] = [], add = (key: string, to: Notice['to'], text: string) => { N.push({ key, to, text }); };
  if (r.status === 'На проверке') add('check', 'req.process', `Заявка ${no} ждёт проверки.`);
  if (r.status === 'На доработке') add('back', 'author', `Заявка ${no} возвращена на доработку. Что исправить, написано в заявке.`);
  if (r.status === 'Отклонена') add('no', 'author', `Заявка ${no} отклонена. Причина указана в заявке.`);
  if (r.status !== 'В работе') return N;
  if (r.exc === 'wait') add('exc', 'exc', `Заявка ${no}: утвердите исключение из грейда.`);
  if (r.auto && r.lines.every((l) => l.st === 'Проверка')) add('auto', 'req.process', `Новая заявка ${no} от HR: подберите оборудование.`);
  if (r.lines.some((l) => l.st === 'Зарезервировано')) add('prep', 'prep', `Заявка ${no}: оборудование зарезервировано, подготовьте рабочее место.`);
  const ready = r.lines.filter((l) => l.st === 'Готово к выдаче');
  for (const l of ready) {
    add('ready:' + l.id, 'recipient', `Ваше оборудование готово к выдаче: ${kinds(ready)}. Заявка ${no}.\nГде получить: ${place || 'уточните в IT-отделе'}.`);
    add('give:' + l.id, 'issue', `Заявка ${no}: оборудование готово, выдайте его сотруднику.`);
  }
  return N;
}
export const TELL = (r: Req) => `Заявка ${rno(r)}: оборудование готово к выдаче. Сообщите получателю: он не подключён к боту.`;
export function purNotices(p: Purchase): Notice[] {
  if (p.status === 'approval') return [{ key: 'approval', to: 'approve', text: `Закупка ${p.no} ждёт утверждения.` }];
  if (p.status === 'approved') return [{ key: 'approved', to: 'buy', text: `Закупка ${p.no} утверждена: оформите заказ.` }];
  if (p.status === 'rejected') return [{ key: 'rejected', to: 'buy', text: `Закупка ${p.no} отклонена. Причина указана в закупке.` }];
  // Back from finance, not merely a new draft.
  if (p.status === 'draft' && /^Возвращена на доработку/.test(p.log[p.log.length - 1]?.x || '')) return [{ key: 'redo', to: 'buy', text: `Закупка ${p.no} возвращена на доработку.` }];
  return [];
}
