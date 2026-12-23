// Rows of the HR list, whether they come from Excel or from Google Sheets: what each one means and the request made from it.
import { S } from './store';
import { fresh, hireReq, type HireForm } from './ops';
import { dictList, knownHead, personByName } from './logic';
import { suggest } from './grades';
import { planFor } from './notes';
import { clone, isoDate, norm, today } from './util';
import { DICT0, type Req } from './model';
import type { T } from './db';

export interface HrRow { row: number; n: string; emp: string; pos: string; dept: string; order: string; orderDate: string; due: string; dueRaw: string; grade: string; note: string }
const COLS: [keyof HrRow, RegExp][] = [['n', /^(№|n|номер|№ п\/п|п\/п)$/], ['emp', /^(фио|ф\.? ?и\.? ?о\.?|сотрудник|фамилия)/], ['pos', /^должность/], ['dept', /^(подразделение|отдел|департамент)/], ['due', /^дата (выхода|начала|приема)|^выход/], ['orderDate', /^дата( приказа)?$/], ['order', /^(приказ|№ приказа|номер приказа)/], ['grade', /^грейд/], ['note', /^(особые )?примечани|^комментари/]];
/** Find the headings wherever they are and read the rows under them. */
export function hrRows(g: string[][]): HrRow[] {
  const N = (c: string) => norm(c).replace(/[:*]+\s*$/, ''), at = g.findIndex((r) => r.some((c) => COLS[1][1].test(N(c))) && r.some((c) => /^должность/.test(N(c))));
  if (at < 0) throw new Error('в файле нет столбцов «ФИО» и «Должность» на первом листе');
  const H = g[at].map(N), ix = Object.fromEntries(COLS.map(([k, re]) => [k, H.findIndex((c) => re.test(c))])) as Record<string, number>;
  if (ix.due < 0) throw new Error('в файле нет столбца «Дата выхода»');
  if (ix.dept < 0) throw new Error('в файле нет столбца «Подразделение»');
  const out: HrRow[] = [];
  g.slice(at + 1).forEach((r, i) => {
    const v = (k: string) => { const t = ix[k] < 0 ? '' : String(r[ix[k]] ?? '').replace(/\s+/g, ' ').trim(); return t.startsWith('#') ? '' : t; };
    // The template has numbers and formulas in empty rows too.
    if (!v('emp') && !v('pos') && !v('due')) return;
    out.push({ row: at + i + 2, n: v('n'), emp: v('emp'), pos: v('pos'), dept: v('dept'), order: v('order'), orderDate: isoDate(v('orderDate')), due: isoDate(v('due')), dueRaw: v('due'), grade: v('grade'), note: v('note') });
  });
  return out;
}
/** "G2", "2", "G2 Офисный" or "Офисный". */
const gradeIn = (x: string) => { const k = norm(x).replace(/^грейд\s*/, ''); return k ? S.grades.find((g) => { const id = norm(g.id); return k === id || k.startsWith(id + ' ') || k === norm(g.name) || (/^\d+$/.test(k) && id.replace(/\D/g, '') === k); }) : undefined; };
const hash = (s: string) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } return 'hr' + (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/** The same person by the same order is one request, whatever else changes in the row. */
export const rowKey = (r: HrRow) => hash(norm(r.emp) + '|' + norm(r.order || r.due));

export type RowSt = 'new' | 'ask' | 'bad' | 'sent' | 'diff';
/** new: goes by itself; ask: complete, but a person has to decide; bad: to be corrected in the file; diff: sent, then changed in the file. */
export interface Checked { r: HrRow; st: RowSt; why: string; f: HireForm; best?: string; req?: Req; addPos?: boolean; addDept?: boolean }
export function checkRows(rows: HrRow[]): Checked[] {
  const seen = new Set<string>();
  return rows.map((r) => {
    const same = (L: string[], v: string) => L.find((x) => norm(x) === norm(v)), pos0 = same(dictList('positions'), r.pos), dept0 = same(dictList('depts'), r.dept), pos = pos0 || r.pos, dept = dept0 || r.dept;
    const best = suggest({ pos, dept, extra: r.note })?.g, named = gradeIn(r.grade), g = named || (r.grade ? undefined : best), odd = !!named && !!best && named.id !== best.id;
    const f: HireForm = { emp: r.emp, pos, dept, dir: '', head: knownHead(dept), empMail: '', due: r.due, grade: g?.id || '', gradeWhy: odd ? 'Грейд указан в файле HR' : '', note: r.note, order: r.order, orderDate: r.orderDate };
    const out = (st: RowSt, why = '', x: Partial<Checked> = {}): Checked => ({ r, st, why, f, best: best?.id, ...x }), k = rowKey(r);
    if (r.emp.split(' ').length < 2) return out('bad', r.emp ? 'Нужны фамилия и имя' : 'Нет ФИО');
    if (seen.has(k)) return out('bad', 'Строка повторяется'); seen.add(k);
    const req = (S.reqs[k]?.hire && S.reqs[k]) || Object.values(S.reqs).filter((q) => q.hire && norm(q.emp) === norm(r.emp) && (!r.order || !q.hire.order || norm(q.hire.order) === norm(r.order))).sort((a, b) => b.year - a.year || b.no - a.no)[0];
    if (req) {
      const open = fresh(req), d = (open || req.status === 'В работе') && r.due && g ? [norm(req.emp) !== norm(r.emp) && 'ФИО', norm(req.pos) !== norm(pos) && 'должность', norm(req.dept) !== norm(dept) && 'подразделение', req.due !== r.due && 'дата выхода', open && req.grade !== g.id && 'грейд', norm(req.hire!.note) !== norm(r.note) && 'примечания'].filter(Boolean) : [];
      return d.length && !open ? out('sent', 'В строке другие данные: ' + d.join(', ') + '. Сообщите NavTech', { req }) : d.length ? out('diff', 'В файле изменено: ' + d.join(', '), { req, f: { ...f, dir: req.dir || '', head: req.head || f.head, empMail: req.empMail || '' } }) : out('sent', '', { req });
    }
    if (!r.pos) return out('bad', 'Нет должности'); if (!r.dept) return out('bad', 'Нет подразделения');
    if (!r.due) return out('bad', r.dueRaw ? 'Не понятна дата выхода: ' + r.dueRaw : 'Нет даты выхода');
    if (r.grade && !named) return out('bad', 'Нет такого грейда: ' + r.grade);
    if (!g) return out('bad', 'К должности «' + pos + '» не привязан грейд');
    const add = { addPos: !pos0, addDept: !dept0 }, twin = personByName(r.emp);
    if (!pos0) return out('ask', 'Новая должность: «' + r.pos + '». При отправке добавится в справочник', add);
    if (!dept0) return out('ask', 'Новое подразделение: «' + r.dept + '». При отправке добавится в справочник', add);
    if (twin?.gone) return out('ask', 'Работал здесь раньше: вернётся в список сотрудников');
    if (twin) return out('ask', 'Уже есть в списке сотрудников' + (twin.pos ? ': ' + twin.pos : ''));
    if (r.due < today()) return out('ask', 'Дата выхода уже прошла');
    if (odd) return out('ask', 'В файле грейд ' + named!.id + ', а к должности подходит ' + best!.id);
    return out('new');
  });
}

/** Make the request of one row, or bring the one already sent in line with the file. run: how a transaction is carried out here; auto: straight into work, without the check by NavTech. */
export async function sendRow(c: Checked, run: <R>(f: (t: T) => Promise<R>) => Promise<R | undefined>, again = false, auto = false): Promise<Req | undefined> {
  const add = (k: string, v: string) => run(async (t) => { const x = (await t.get('settings', 'dicts')) || clone(DICT0), L: string[] = x[k] || []; if (!L.some((z) => norm(z) === norm(v))) { x[k] = L.concat(v); t.put('settings', 'dicts', x); } return true; });
  if ((c.addPos && !(await add('positions', c.f.pos))) || (c.addDept && !(await add('depts', c.f.dept)))) return undefined;
  const p = planFor(c.f.grade, c.f.note);
  return run((t) => hireReq(t, c.f, { lines: p.lines, rest: p.rest }, c.best, c.st === 'diff' ? c.req!.id : undefined, again ? undefined : rowKey(c.r), auto));
}
