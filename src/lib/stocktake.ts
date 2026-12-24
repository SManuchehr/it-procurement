// Stocktaking: a list of what has to be in place, marks against every unit, and an act. The register itself does not
// change here: every difference is corrected by its own confirmed movement.
import { need, type T } from './db';
import { S } from './store';
import { can } from './roles';
import { knownDept, personByName } from './logic';
import { move, setPlace } from './ops';
import { codeOf, findUnit } from './invno';
import { aName, FIX, FREE, ISSUE, MOVES, OFF, type Asset } from './model';
import { H, KV, SG } from './docs';
import { esc, fd, nk, today } from './util';

/** On the spot, not found, with another person, in another place, damaged, has to be looked at. */
export type Mark = 'ok' | 'no' | 'other' | 'place' | 'dmg' | 'look';
export interface Item { inv: string; name: string; sn: string; holder: string; dept: string; loc?: string; st?: Mark; /** Person or place it was found at. */ who?: string; w?: string; t?: string }
export interface Check { id: string; rev?: number; no: string; year: number; scope: string; status: 'open' | 'done' | 'cancelled'; from: string; to: string; name: string; items: Record<string, Item>; extra: { txt: string; w: string; /** Scanned: the unit or the text of the code. */ k?: string }[]; by?: string; at?: string }

export const ALL = '', STORE = 'Склад', AT = 'место: ';
/** Who may put marks, and who may start and finish. */
export const mayMark = () => can('stock') || can('repair') || can('prep');
export const scopeName = (s: string) => (s.startsWith(AT) ? s.slice(AT.length) : s || 'Вся компания');
const within = (a: Asset, s: string) => a.status !== OFF && (s === ALL || (s.startsWith(AT) ? a.loc === s.slice(AT.length) : s === STORE ? !a.holder : a.dept === s && !!a.holder));
export const inScope = (s: string) => Object.values(S.assets).filter((a) => within(a, s)).sort((a, b) => (a.inv < b.inv ? -1 : 1));
export const depts = () => [...new Set(Object.values(S.assets).filter((a) => a.holder && a.dept && a.status !== OFF).map((a) => a.dept))].sort((a, b) => a.localeCompare(b, 'ru'));

export const places = () => [...new Set(Object.values(S.assets).filter((a) => a.loc && a.status !== OFF).map((a) => a.loc!))].sort((a, b) => a.localeCompare(b, 'ru'));

export function sums(c: Check) {
  const L = Object.values(c.items), n = (m?: Mark) => L.filter((i) => i.st === m).length;
  const left = n(undefined), ok = n('ok');
  return { all: L.length, ok, no: n('no'), other: n('other'), place: n('place'), dmg: n('dmg'), look: n('look'), left, bad: L.length - ok - left };
}
/** Groups by the person who has to have the units; the store goes last. */
export function groups(L: [string, Item][]): [string, [string, Item][]][] {
  const m = new Map<string, [string, Item][]>();
  for (const x of L) { const k = x[1].holder; m.set(k, [...(m.get(k) || []), x]); }
  return [...m].map(([k, v]) => [k, v.sort((a, b) => (a[1].inv < b[1].inv ? -1 : 1))] as [string, [string, Item][]]).sort((a, b) => (!a[0] ? 1 : !b[0] ? -1 : a[0].localeCompare(b[0], 'ru')));
}
export const resultOf = (i: Item) => (i.st === 'ok' ? 'на месте' : i.st === 'no' ? 'не найдено' : i.st === 'other' ? (i.who === STORE ? 'найдено на складе' : 'найдено у другого: ' + i.who) : i.st === 'place' ? 'в другом месте: ' + i.who : i.st === 'dmg' ? 'повреждено' : i.st === 'look' ? 'нужна проверка' : 'не проверено');
/** Has the register been brought in line with what was found? */
export function settled(id: string, i: Item): string {
  const a = S.assets[id]; if (!a) return 'карточки уже нет';
  if (a.status === OFF) return 'списано';
  if (i.st === 'place') return a.loc === i.who ? 'место исправлено' : '';
  if (i.st === 'dmg') return a.status === FIX ? 'в ремонте' : '';
  if (i.st === 'other') return i.who === STORE ? (a.holder ? '' : 'возвращено на склад') : nk(a.holder) === nk(i.who) ? 'переписано' : '';
  return '';
}

export async function startCheck(t: T, scope: string): Promise<string> {
  const L = inScope(scope); need(L.length, 'В этой части реестра нет оборудования');
  need(!Object.values(S.checks).some((c) => c.status === 'open' && c.scope === scope), 'Такая проверка уже идёт: продолжайте её');
  const year = new Date().getFullYear(), no = 'ИНВ-' + year + '-' + String(await t.next('chk-' + year, Math.max(0, ...Object.values(S.checks).filter((c) => c.year === year).map((c) => Number(c.no.split('-')[2]) || 0)))).padStart(3, '0'), id = t.op;
  const items = Object.fromEntries(L.map((a) => [a.id, { inv: a.inv, name: aName(a), sn: a.sn || '', holder: a.holder || '', dept: a.dept || '', loc: a.loc || '' }]));
  t.put('checks', id, { no, year, scope, status: 'open', from: today(), to: '', name: t.me.name, items, extra: [] });
  t.note('Инвентаризация', no + ' начата: ' + scopeName(scope) + ', единиц ' + L.length); return id;
}
/** While a check is going on it shows the present numbers; a finished one keeps those it was finished with. */
export const nowInv = (c: Check): Check => (c.status !== 'open' ? c : { ...c, items: Object.fromEntries(Object.entries(c.items).map(([k, i]) => [k, { ...i, inv: S.assets[k]?.inv || i.inv }])) });
const current = async (t: T, id: string) => { const c = await t.must<Check>('checks', id, 'Инвентаризация'); need(c.status === 'open', 'Инвентаризация уже закончена: отметки изменить нельзя'); return nowInv(c); };
export type Marks = Record<string, { st?: Mark; who?: string }>;
/** Marks for several units at once; an empty one takes the mark back. */
export async function mark(t: T, id: string, marks: Marks) {
  const c = await current(t, id);
  for (const [k, { st, who = '' }] of Object.entries(marks)) {
    need(c.items[k], 'Этого оборудования нет в списке проверки'); need(st !== 'other' || who.trim(), 'Укажите, у кого нашли'); need(st !== 'place' || who.trim(), 'Укажите, где нашли');
    const { inv, name, sn, holder, dept, loc = '' } = c.items[k]; need(st !== 'place' || who.trim() !== loc, 'Это место и указано в реестре: отметьте «На месте»'); need(st !== 'other' || (who === STORE ? holder : nk(who) !== nk(holder)), 'Оборудование и так числится здесь: отметьте «На месте»');
    c.items[k] = { inv, name, sn, holder, dept, loc, ...(st ? { st, w: t.me.name, t: new Date().toISOString(), ...(st === 'other' || st === 'place' ? { who: who.trim() } : {}) } : {}) };
  }
  t.put('checks', id, c);
}
export async function addExtra(t: T, id: string, txt: string, k = '') {
  const c = await current(t, id); need(txt.trim(), 'Опишите, что нашли'); if (k && c.extra.some((x) => x.k === k)) return;
  c.extra.push({ txt: txt.trim().slice(0, 300), w: t.me.name, ...(k ? { k } : {}) }); t.put('checks', id, c);
}
/** What a scanned code means for this check. */
export type Seen = { kind: 'new'; k: string; i: Item } | { kind: 'again'; k: string; i: Item } | { kind: 'alien'; k: string; txt: string; again: boolean } | { kind: 'unknown'; k: string; txt: string; again: boolean };
export function seen(c: Check, text: string): Seen {
  const code = codeOf(text), a = findUnit(text), up = code.toUpperCase(), k = a?.id || Object.keys(c.items).find((x) => c.items[x].inv.toUpperCase() === up) || '', again = (z: string) => c.extra.some((x) => x.k === z);
  if (c.items[k]) return { kind: c.items[k].st ? 'again' : 'new', k, i: c.items[k] };
  if (a) return { kind: 'alien', k: a.id, txt: a.inv + ' ' + aName(a) + (a.status === OFF ? ': списано' : ': числится ' + (a.holder ? 'за ' + a.holder + (a.dept ? ', ' + a.dept : '') : 'на складе') + (a.loc ? ', ' + a.loc : '')), again: again(a.id) };
  return { kind: 'unknown', k: 'qr:' + code.slice(0, 120), txt: 'Неизвестный код: ' + code.slice(0, 120), again: again('qr:' + code.slice(0, 120)) };
}
export async function dropExtra(t: T, id: string, n: number, txt: string) { const c = await current(t, id); need(c.extra[n]?.txt === txt, 'Список уже изменился, повторите'); c.extra.splice(n, 1); t.put('checks', id, c); }
export async function finishCheck(t: T, id: string, status: 'done' | 'cancelled') {
  const c = await current(t, id), s = sums(c); c.status = status; c.to = today(); t.put('checks', id, c);
  t.note('Инвентаризация', c.no + (status === 'done' ? ' закончена: на месте ' + s.ok + ', не найдено ' + s.no + ', других расхождений ' + (s.bad - s.no) + ', не проверено ' + s.left : ' отменена'));
}
/** Bring the register in line with what was found: an ordinary movement with its act and history. */
export async function settle(t: T, c: Check, id: string) {
  const i = c.items[id], a = await t.must<Asset>('assets', id, 'Оборудование'); need((i.st === 'other' || i.st === 'place') && i.who, 'Исправлять нечего');
  if (i.st === 'place') { await setPlace(t, id, i.who!, 'Инвентаризация ' + c.no); return a; }
  const why = 'Инвентаризация ' + c.no, base = { d: today(), why, txt: i.who === STORE ? why : i.who!, state: 'Исправно' };
  return i.who === STORE ? move(t, [id], { ...base, a: MOVES[0] }) : move(t, [id], { ...base, a: a.status === FREE ? ISSUE : MOVES[1], emp: i.who!, pos: personByName(i.who)?.pos || '', dept: knownDept(i.who) });
}

export function checkDoc(c: Check): string {
  const s = sums(c), L = Object.values(c.items).sort((a, b) => (a.inv < b.inv ? -1 : 1)), bad = L.filter((i) => i.st && i.st !== 'ok'), left = L.filter((i) => !i.st);
  const table = (X: Item[]) => `<table><tr><th>№</th><th>Инв. номер</th><th>Оборудование</th><th>Серийный номер</th><th>Числится за</th><th>Место</th><th>Результат</th></tr>${X.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.inv)}</td><td>${esc(i.name)}</td><td>${esc(i.sn)}</td><td>${esc(i.holder || STORE)}</td><td>${esc(i.loc || '')}</td><td>${esc(resultOf(i))}</td></tr>`).join('')}</table>`;
  return H('Акт инвентаризации IT-оборудования', c.no, c.to || today())
    + KV([['Что проверено', scopeName(c.scope)], ['Срок проведения', fd(c.from) + ' – ' + (c.to ? fd(c.to) : 'идёт')], ['Всего по учёту', s.all + ' ед.'], ['На месте', s.ok + ' ед.'], ['Не найдено', s.no + ' ед.'], ['Найдено у другого сотрудника', s.other + ' ед.'], s.place > 0 && ['Найдено в другом месте', s.place + ' ед.'], s.dmg > 0 && ['Повреждено', s.dmg + ' ед.'], s.look > 0 && ['Нужна проверка', s.look + ' ед.'], s.left > 0 && ['Не проверено', s.left + ' ед.']])
    + (bad.length ? '<p class="b">Расхождения</p>' + table(bad) : '<p>Расхождений нет.</p>')
    + (left.length ? '<p class="b">Не проверено</p>' + table(left) : '')
    + (c.extra.length ? '<p class="b">Найдено вне списка проверки</p><table><tr><th>№</th><th>Описание</th></tr>' + c.extra.map((x, n) => `<tr><td>${n + 1}</td><td>${esc(x.txt)}</td></tr>`).join('') + '</table>' : '')
    + (s.ok ? '<p class="b">На месте</p>' + table(L.filter((i) => i.st === 'ok')) : '')
    + SG([['Проверку провёл', c.name], ['Ответственный IT-отдела', S.org.it], ['Бухгалтер', S.org.acc], ['Руководитель', S.org.dir]]);
}
