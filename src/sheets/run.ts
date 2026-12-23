// One pass over the list in Google Sheets. No Google services here, so that it can be tested on the emulator.
import { fill, fillSetting, S } from '../lib/store';
import { runOp } from '../lib/db';
import { isBase, roleCan, roleName } from '../lib/roles';
import { checkRows, hrRows, rowKey, sendRow, type Checked, type HrRow } from '../lib/hrrows';
import { dictList, PHASE, phase, isOpen } from '../lib/logic';
import { suggest } from '../lib/grades';
import { rno } from '../lib/ops';
import type { Req } from '../lib/model';
import type { Store } from './rest';

/** Remembered between passes for every row: how it looked and what came of it. */
export type Mark = 'w' | 'd' | 'e';
export interface Out { row: number; no?: string; id?: string; text: string; kind: 'ok' | 'wait' | 'bad' }
export interface Lists { positions: [string, string][]; depts: string[]; grades: [string, string][] }
const sig = (r: HrRow) => { const s = [r.emp, r.pos, r.dept, r.order, r.orderDate, r.due || r.dueRaw, r.grade, r.note].join('|'); let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const MANY = 15;

export function rowsWithKeys(grid: string[][]) { const n = new Map<string, number>(); return hrRows(grid).map((r) => { const k = rowKey(r), i = n.get(k) || 0; n.set(k, i + 1); return { r, key: k + (i ? '_' + i : ''), sig: sig(r) }; }); }
/** What has to be done now. A row is taken when it has not changed since the last pass: nobody is typing in it any more. */
export function plan(grid: string[][], marks: Record<string, string>, retry: boolean) {
  const L = rowsWithKeys(grid), set: Record<string, string> = {}; let work = false;
  for (const x of L) { const [m, was] = (marks[x.key] || '').split(':'); if (was !== x.sig) set[x.key] = 'w:' + x.sig; else if (m === 'w' || (m === 'e' && retry)) work = true; }
  return { set, work };
}

export async function load(st: Store, me: { email: string; name: string }) {
  const role = await st.get('roles/' + me.email); if (!role?.role) throw new Error('у ' + me.email + ' нет доступа в приложение: администратор даёт его в «Настройки → Доступ»');
  fill('rights', await st.list('rights')); if (!isBase(role.role) && !S.rights[role.role]) throw new Error('роль «' + role.role + '» удалена, обратитесь к администратору');
  if (!roleCan(role.role, 'hire')) throw new Error('роль «' + roleName(role.role) + '» не может оформлять новых сотрудников: нужна роль HR-специалист');
  S.me = { email: me.email, name: role.name || me.name || me.email, role: role.role, dept: role.dept || '' };
  for (const id of ['org', 'dicts', 'grades']) fillSetting(id, await st.get('settings/' + id));
  if (!S.grades.length) throw new Error('в приложении не заведены грейды');
  await refresh(st); if (S.legacy) throw new Error('данные приложения ещё не переведены в новую версию');
}
async function refresh(st: Store) { fill('requests', await st.list('requests')); fill('staff', await st.list('staff')); }

const ruDate = () => new Date();
const stamp = (d = ruDate()) => [d.getDate(), d.getMonth() + 1].map((n) => String(n).padStart(2, '0')).join('.') + ' ' + [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
const status = (r: Req) => (isOpen(r) ? r.status + ': ' + PHASE[phase(r)][0].toLowerCase() + (r.status === 'На доработке' && r.note ? ' (' + r.note + ')' : '') : r.status + (r.note ? ' (' + r.note + ')' : ''));

export interface Ask { all?: boolean; row?: number; ready?: (n: number) => boolean }
/** auto: only rows at rest and only what needs no decision. row: the row a person has chosen, decisions included. */
export async function pass(st: Store, grid: string[][], marks: Record<string, string>, ask: Ask = {}) {
  const K = rowsWithKeys(grid), C = checkRows(K.map((x) => x.r)), out: Out[] = [], set: Record<string, string> = {}, sent: Req[] = [];
  const still = (i: number) => ask.all || (marks[K[i].key] || '').split(':')[1] === K[i].sig, mine = (c: Checked, i: number) => (ask.row ? c.r.row === ask.row && c.st !== 'bad' : (c.st === 'new' || c.st === 'diff') && still(i));
  const todo = C.map((c, i) => mine(c, i) && c.st !== 'sent'), n = todo.filter(Boolean).length, many = !ask.all && !ask.row && n > MANY, stop = many || (n > 0 && ask.ready && !ask.ready(n));
  for (let i = 0; i < C.length; i++) {
    const c = C[i], { key, sig: s } = K[i], put = (kind: Out['kind'], text: string, r?: Req) => out.push({ row: c.r.row, kind, text, ...(r ? { no: rno(r), id: r.id } : {}) });
    const dead = c.req && ['Отклонена', 'Отозвана'].includes(c.req.status);
    if (!stop && (todo[i] || (ask.row === c.r.row && dead))) {
      try {
        const r = (await sendRow(c, (f) => runOp(st.db, f), !!dead, true))!; S.reqs[r.id] = r; sent.push(r); set[key] = 'd:' + s; put('ok', (c.st === 'diff' ? 'Обновлена ' : 'Отправлена в NavTech ') + stamp() + (r.status === 'В работе' ? ', принята в работу' : ', ждёт проверки' + (r.hire!.rest.length ? ': примечание «' + r.hire!.rest.join('; ') + '»' : r.gradeWhy ? ': грейд не по должности' : '')), r);
      } catch (e: any) { set[key] = 'e:' + s; put('bad', e?.code === 'PERMISSION_DENIED' ? 'Нет прав: заявку мог создать другой человек' : e?.message || String(e), c.req); }
    } else if (c.st === 'sent') { set[key] = 'd:' + s; put(c.why ? 'wait' : 'ok', status(c.req!) + (c.why ? '. ' + c.why : ''), c.req); }
    else if (c.st === 'bad') { if (still(i)) set[key] = 'e:' + s; put('bad', c.why); }
    else if (c.st === 'ask') { if (still(i)) set[key] = 'e:' + s; put('wait', c.why + '. Если всё верно: меню NavTech → «Отправить выбранную строку»'); }
    else if (c.st === 'diff') put('wait', c.why, c.req); else put('wait', many ? 'Новых строк сразу ' + n + '. Проверьте их: меню NavTech → «Отправить все»' : 'Готова к отправке');
  }
  return { out, set, sent, n, stopped: !!stop };
}
/** Values for the drop-down lists and the grade of every position. */
export const lists = (): Lists => { const by = (a: string, b: string) => (a.toLowerCase() < b.toLowerCase() ? -1 : 1); return { positions: dictList('positions').sort(by).map((p) => [p, suggest({ pos: p })?.g.id || '']), depts: dictList('depts').sort(by), grades: S.grades.map((g) => [g.id, g.name]) }; };
