// One pass of the Telegram bot. No Google services here, so that it can be tested on the emulator.
// Lines of the journal only say which records have changed; what to send follows from their state now.
import { decode, runOp } from '../lib/db';
import type { Purchase, Req } from '../lib/model';
import { isBase, roleCan, type Act } from '../lib/roles';
import { fill, S, type Access } from '../lib/store';
import { mailKey, personKey, purNotices, reqNotices, TELL, type Notice, type Tg, type TgCode } from '../lib/tg';
import type { Store } from '../sheets/rest';

/** Telegram cannot take messages now: stop and do the same again on the next pass. */
export class Later extends Error {}
export interface Answer { ok: boolean; result?: any; error_code?: number; description?: string }
export type Api = (method: string, body?: object) => Promise<Answer>;
export interface Mem { get: (k: string) => string; set: (k: string, v: string) => void }
export interface Env { st: Store; tg: Api; mem: Mem; app: string; now: number }

const DAY = 864e5, iso = (t: number) => new Date(t).toISOString();
/** false: the person has blocked the bot or deleted the account. */
async function send(E: Env, chat: number, text: string, hash = '', label = ''): Promise<boolean> {
  const a = await E.tg('sendMessage', { chat_id: chat, text, ...(hash ? { reply_markup: { inline_keyboard: [[{ text: label, url: E.app + hash }]] } } : {}) });
  if (a.ok) return true;
  if (a.error_code === 403 || /chat not found|user is deactivated/i.test(a.description || '')) return false;
  const x = 'Telegram не принял сообщение: ' + (a.description || a.error_code || 'нет ответа');
  // Refused for this chat only, or Telegram as a whole is busy or unreachable.
  throw a.error_code && a.error_code < 500 && a.error_code !== 429 ? new Error(x) : new Later(x);
}

export async function load(st: Store, me: { email: string; name: string }) {
  const role = await st.get('roles/' + me.email); if (!role?.role) throw new Error('у ' + me.email + ' нет доступа в приложение');
  fill('rights', await st.list('rights'));
  const lack = (['all', 'commerce', 'journal', 'access'] as Act[]).filter((a) => !roleCan(role.role, a)); if (lack.length) throw new Error('скрипт бота должен работать от имени администратора: роли «' + role.role + '» не хватает прав');
  S.me = { email: me.email, name: role.name || me.name || me.email, role: role.role, dept: '' };
}

/** Chats and access lists, read only on a pass that has something to do. */
async function people(E: Env) {
  const tg = new Map((await E.st.list('tg')).filter(([id]) => id !== 'state').map(([id, v]) => [id, { ...v, id } as Tg]));
  const acc = (await E.st.list('roles')).map(([email, v]) => ({ ...v, email } as Access)).filter((a) => !a.off && (isBase(a.role) || S.rights[a.role]));
  let staff: any[] | null = null;
  return {
    tg, live: (m: string) => acc.some((a) => a.email === m) && tg.has(mailKey(m)),
    /** Everyone with the right. The superadministrator may do everything, so only steps in when nobody else is connected. */
    with: (a: Act) => { const L = acc.filter((x) => roleCan(x.role, a) && tg.has(mailKey(x.email))), W = L.filter((x) => x.role !== 'admin'); return (W.length ? W : L).map((x) => mailKey(x.email)); },
    staff: async () => (staff ||= (await E.st.list('staff')).map(([id, v]) => decode('staff', id, v))),
    drop: async (chat: number) => { for (const [id, x] of [...tg]) if (x.chat === chat) { tg.delete(id); await runOp(E.st.db, async (t) => t.del('tg', id)); } },
  };
}
type People = Awaited<ReturnType<typeof people>>;
const recipient = async (P: People, r: Req) => (r.empMail && P.live(r.empMail.toLowerCase()) ? mailKey(r.empMail) : [personKey(r, await P.staff()), 'r-' + r.id].find((k) => P.tg.has(k)) || '');

/** Tell everyone concerned what this record waits for, each person once. by: who made the last change. */
async function tell(E: Env, P: People, id: string, N: Notice[], hash: string, label: string, by: string, r?: Req, again = true): Promise<void> {
  const was: string[] = (await E.st.get('tgseen/' + id))?.k || [], seen = was.filter((k) => N.some((n) => k.startsWith(n.key + '>'))), box = new Map<number, { text: Set<string>; keys: string[]; user: boolean }>();
  for (const n of N) {
    let to: string[], text = n.text; const author = r?.creator && P.live(r.creator) ? [mailKey(r.creator)] : [];
    if (n.to === 'recipient') { const k = await recipient(P, r!); to = k ? [k] : author; if (!k) text = TELL(r!); } else to = n.to === 'author' ? author : P.with(n.to);
    for (const k of to) {
      const mark = n.key + '>' + k; if (seen.includes(mark)) continue;
      if (k === mailKey(by) && n.to !== 'recipient') { seen.push(mark); continue; }
      const c = P.tg.get(k)!.chat, b = box.get(c) || { text: new Set<string>(), keys: [], user: false }; b.text.add(text); b.keys.push(mark); b.user ||= k.startsWith('m-'); box.set(c, b);
    }
  }
  const save = async () => { if (seen.slice().sort().join() !== was.slice().sort().join()) await runOp(E.st.db, async (t) => { if (seen.length) t.put('tgseen', id, { k: seen }); else t.del('tgseen', id); }); };
  let gone = false, bad: unknown;
  try {
    for (const [chat, b] of box) {
      try { if (await send(E, chat, [...b.text].join('\n\n'), b.user ? hash : '', label)) seen.push(...b.keys); else { gone = true; await P.drop(chat); } } catch (e) { if (e instanceof Later) throw e; bad = e; }
    }
  } finally { await save(); }
  // The recipient has blocked the bot: now the author has to be told instead.
  if (gone && again) await tell(E, P, id, N, hash, label, by, r, false);
  if (bad) throw bad;
}
async function aboutReq(E: Env, P: People, r: Req, by: string) {
  const L = r.lines?.filter((l) => l.st === 'Готово к выдаче' && l.asset) || [], loc = new Set<string>();
  if (r.status === 'В работе') for (const l of L) { const a = await E.st.get('assets/' + l.asset); if (a) loc.add(decode('assets', l.asset!, a).loc || ''); }
  await tell(E, P, r.id, reqNotices(r, [...loc].filter(Boolean).join(', ')), '#z-' + r.id, 'Открыть заявку', by, r);
}
const getReq = async (E: Env, id: string) => { const v = await E.st.get('requests/' + id), r = v && (decode('requests', id, v) as Req & { legacy?: boolean }); return r && !r.legacy ? r : undefined; };

/** Start with a code connects the chat, /stop takes it away. */
async function letter(E: Env, P: () => Promise<People>, u: any) {
  const x = u.my_chat_member, m = u.message;
  if (x) { if (x.chat?.type === 'private' && x.new_chat_member?.status === 'kicked') await (await P()).drop(x.chat.id); return; }
  if (m?.chat?.type !== 'private' || typeof m.text !== 'string') return;
  const chat = m.chat.id as number, say = (t: string) => send(E, chat, t);
  if (/^\/stop\b/.test(m.text)) { await (await P()).drop(chat); await say('Уведомления отключены. Чтобы включить их снова, нужна новая ссылка.'); return; }
  const code = /^\/start\s+([\w-]{20,64})$/.exec(m.text.trim())?.[1], c = code && (await E.st.get('tgcodes/' + code)) as TgCode | undefined;
  if (!c) { await say('Это бот учёта IT-оборудования. Чтобы получать уведомления, откройте личную ссылку: её даёт приложение или IT-отдел. Каждая ссылка действует один раз.'); return; }
  const p = await P(); if (c.until < E.now) { await runOp(E.st.db, async (t) => t.del('tgcodes', code!)); await say('Срок ссылки истёк. Попросите новую.'); return; }
  const v = { chat, since: E.now }; await runOp(E.st.db, async (t) => { t.put('tg', c.to, v); t.del('tgcodes', code!); }); p.tg.set(c.to, { ...v, id: c.to });
  // The link is used up by now: a message that did not get through must not turn into "wrong link" on the next pass.
  const hello = (c.to.startsWith('m-') ? 'Подключено. Сюда будут приходить заявки, по которым нужно ваше действие.' : 'Подключено. Я напишу, когда ваше оборудование будет готово к выдаче.') + ' Отключить: /stop';
  try { await say(hello); } catch (e) { if (!(e instanceof Later)) throw e; }
  if (c.to.startsWith('m-')) return;
  // The equipment may have been ready before the person connected.
  for (const [id, raw] of await E.st.list('requests')) { const r = decode('requests', id, raw) as Req; if (raw.status === 'В работе' && r.lines.some((l) => l.st === 'Готово к выдаче') && (await recipient(p, r)) === c.to) await aboutReq(E, p, r, ''); }
}

export async function pass(E: Env): Promise<{ letters: number; records: number; bad: string }> {
  let P: Promise<People> | null = null, bad = ''; const who = () => (P ||= people(E));
  const fails = (e: any) => { if (e instanceof Later) throw e; bad = e?.message || String(e); };
  const up = await E.tg('getUpdates', { offset: Number(E.mem.get('offset') || 0), limit: 100, timeout: 0, allowed_updates: ['message', 'my_chat_member'] });
  if (!up.ok) throw new Later('Telegram не отвечает: ' + (up.description || up.error_code || 'нет связи'));
  for (const u of up.result || []) { try { await letter(E, who, u); } catch (e) { fails(e); } E.mem.set('offset', String(u.update_id + 1)); }
  // A minute of overlap for operations that were being written during the last pass. After a long stop, only the last day.
  const from = Math.max(Number(E.mem.get('since') || E.now), E.now - DAY), last = new Map<string, string>();
  for (const [, j] of await E.st.since('journal', iso(from))) if (j.ref) last.set(j.ref, String(j.by || '').toLowerCase());
  const done = new Set<string>();
  for (const [ref, by] of last) {
    try {
      let r = await getReq(E, ref);
      if (!r) { const v = await E.st.get('purchases/' + ref); if (!v) continue; const p = decode('purchases', ref, v) as Purchase; await tell(E, await who(), p.id, purNotices(p), '#p-' + p.id, 'Открыть закупку', by); r = last.has(p.req) ? undefined : await getReq(E, p.req); }
      if (r && !done.has(r.id)) { done.add(r.id); await aboutReq(E, await who(), r, by); }
    } catch (e) { fails(e); }
  }
  // After a failure the same lines are read again: whoever has been told already is not told twice.
  if (!bad) E.mem.set('since', String(E.now - 6e4));
  return { letters: (up.result || []).length, records: last.size, bad };
}
