// A person leaves: the last day is set, equipment and open requests are settled, then the record goes to the list of former staff.
// Nothing is erased: history, acts and requests keep the name.
import { S } from './store';
import { need, type T } from './db';
import { holds, isOpen, rno, staffReqs } from './logic';
import { fd, today } from './util';
import type { Person } from './model';

/** What is still in the way of finishing. */
export const unsettled = (p: { name?: string }) => ({ eq: holds(p.name), reqs: staffReqs(p).filter(isOpen) });
/** Access to the application that is still open for this mail. Known only to those who manage access. */
export const accessOf = (p: Person) => (p.mail ? (S.acc || []).find((a) => a.email === p.mail && (a.role || a.ad)) : undefined);
const person = (t: T, id: string) => t.must<Person>('staff', id, 'Сотрудник');

export async function startLeave(t: T, id: string, day: string) {
  const p = await person(t, id); need(p.name, 'У строки нет ФИО'); need(day, 'Укажите последний рабочий день'); need(!p.gone, 'Сотрудник уже уволен');
  t.put('staff', id, { ...p, leave: day }); t.note('Сотрудники', p.name + ': увольняется, последний день ' + fd(day));
}
/** Changed their mind, or came back to work. */
export async function stopLeave(t: T, id: string) {
  const { leave, gone, ...p } = await person(t, id); need(leave || gone, 'Сотрудник и так работает');
  t.put('staff', id, p); t.note('Сотрудники', p.name + (gone ? ': возвращён в штат' : ': увольнение отменено'));
}
export async function finishLeave(t: T, id: string) {
  const p = await person(t, id), u = unsettled(p); need(p.leave && !p.gone, 'Увольнение не начато или уже завершено');
  need(!u.eq.length, 'Сначала примите на склад: ' + u.eq.map((a) => a.inv).join(', ')); need(!u.reqs.length, 'Сначала закройте заявки: ' + u.reqs.map(rno).join(', '));
  t.put('staff', id, { ...p, gone: today() }); t.note('Сотрудники', p.name + ': увольнение завершено');
}
/** For rows entered by mistake; whoever has equipment leaves through the steps above. */
export async function delPerson(t: T, id: string) {
  const p = await person(t, id), n = holds(p.name).length; need(!n, 'За сотрудником числится оборудование: ' + n + ' ед. Сначала примите его на склад');
  t.del('staff', id); t.note('Сотрудники', 'Удалён из списка: ' + (p.name || p.pos));
}
export async function closeAccess(t: T, mail: string) { t.del('roles', mail); t.note('Доступ', mail + ': доступ убран'); }
