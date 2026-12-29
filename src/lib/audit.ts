// The audit log: what an operation touched, with the values before and after. Worked out from the operation itself,
// so that no section can forget to write it.
import type { Doc } from './db';

export const MODS: Record<string, string> = { requests: 'Заявки', assets: 'Реестр активов', purchases: 'Закупки', budgets: 'Бюджет', staff: 'Сотрудники', dicts: 'Справочники', stock: 'Инвентаризация', repairs: 'Ремонт', access: 'Доступ и роли', settings: 'Настройки', trash: 'Корзина', auth: 'Вход в систему' };
export const MOD_OF: Record<string, string> = { requests: 'requests', assets: 'assets', purchases: 'purchases', budgets: 'budgets', ledger: 'budgets', staff: 'staff', suppliers: 'dicts', rates: 'dicts', checks: 'stock', repairs: 'repairs', roles: 'access', rights: 'access', public: 'settings', 'settings/org/templates': 'settings', trash: 'trash' };
export const modOf = (col: string, id: string) => (col === 'settings' ? (id === 'dicts' || id === 'grades' ? 'dicts' : 'settings') : MOD_OF[col] || '');

export type Kind = 'create' | 'update' | 'status' | 'approve' | 'reject' | 'delete' | 'restore' | 'purge' | 'budget' | 'login' | 'logout';
export const KINDS: Record<Kind, string> = { create: 'Создание', update: 'Изменение', status: 'Смена статуса', approve: 'Согласование', reject: 'Отклонение', delete: 'Удаление в корзину', restore: 'Восстановление', purge: 'Окончательное удаление', budget: 'Операция с бюджетом', login: 'Вход', logout: 'Выход' };

/** One record touched by the operation: values that differ, before and after. */
export interface Change { c: string; k: string; n: string; b: Record<string, string>; a: Record<string, string> }

/** Service data without a meaning of its own: counters, chats, parts of files, the logs themselves. */
export const quiet = (col: string) => !modOf(col, '') || col === 'ledger' || col === 'trash';
/** Service fields, logs that only repeat the operation, and bodies of files. */
const SKIP = new Set(['id', 'rev', 'by', 'at', 'op', 'upd', 'log', 'hist', 'json', 'b64', 'legacy', 'last', 'restored', 'lists', 'made']);
const SECRET = /passw|token|secret|парол/i;
const NAMES: Record<string, string> = {
  status: 'статус', dept: 'подразделение', pos: 'должность', emp: 'сотрудник', empMail: 'почта', mail: 'почта', name: 'название', grade: 'грейд', gradeWhy: 'почему грейд', exc: 'исключение', excWhy: 'причина исключения', note: 'примечание', due: 'срок', why: 'причина', need: 'потребность', head: 'руководитель', dir: 'направление', extra: 'требования', kind: 'основание', eta: 'поставка', lines: 'позиция',
  st: 'статус', asset: 'оборудование', inv: 'инв. номер', pur: 'закупка', type: 'тип', spec: 'характеристики', price: 'цена', vendor: 'производитель', model: 'модель', params: 'параметры', cond: 'состояние', sn: 'серийный номер', loc: 'место', mol: 'ответственный', holder: 'у кого', hmail: 'почта держателя', res: 'резерв за заявкой', chk: 'ждёт проверки', war: 'гарантия до', acc: 'на учёте с', since: 'с даты', pics: 'фото', cost: 'стоимость',
  total: 'план', reserved: 'резерв', spent: 'потрачено', cats: 'категория', lim: 'лимит', approved: 'утверждён', item: 'статья', year: 'год', cur: 'валюта', offers: 'предложение', rec: 'рекомендовано', pick: 'выбрано', sum: 'сумма', sumB: 'сумма в валюте бюджета', rate: 'курс', budget: 'бюджет', cat: 'категория', fact: 'факт', order: 'заказ', recv: 'приёмка', decided: 'решение', sup: 'поставщик',
  role: 'роль', acts: 'права', off: 'доступ закрыт', was: 'прежняя роль', leave: 'последний день', gone: 'уволен', hired: 'принят', posTj: 'вазифа', n: 'номер', phone: 'телефон', contact: 'контакт', inn: 'ИНН', pay: 'оплата', days: 'срок поставки, дн.', items: 'позиция', list: 'грейд', types: 'типы оборудования', vendors: 'производители', depts: 'подразделения', dirs: 'направления', positions: 'должности', needs: 'требования', locs: 'места хранения', suppliers: 'поставщики',
};
const label = (k: string) => NAMES[k] || k;
const text = (v: any): string => (v === true ? 'да' : v === false ? 'нет' : typeof v === 'object' ? JSON.stringify(v) : String(v));
/** A long text is shown from the place where it starts to differ. */
const short = (s: string, from = 0) => { const i = s.length > 240 ? Math.max(0, Math.min(from - 40, s.length - 240)) : 0; return (i ? '…' : '') + s.slice(i, i + 240) + (s.length > i + 240 ? '…' : ''); };
const fork = (x: string, y: string) => { let i = 0; while (i < x.length && x[i] === y[i]) i++; return i; };
const SEP = '\u0001';
/** Nested values as "позиция Ноутбук · статус" → value. Lists of plain values stay one value. */
function flat(v: any, path: string, out: Record<string, string>, deep: number) {
  if (v === null || v === undefined || v === '') return;
  if (typeof v !== 'object' || deep > 3 || (Array.isArray(v) && !v.some((x) => x && typeof x === 'object'))) { if (!Array.isArray(v) || v.length) out[path] = Array.isArray(v) ? SEP + v.map(text).join(SEP) : text(v); return; }
  for (const [k, x] of Object.entries<any>(v)) {
    if (SKIP.has(k) || SECRET.test(k)) continue;
    const name = Array.isArray(v) ? String(Number(k) + 1) + (x?.type || x?.name || x?.sup ? ' ' + (x.type || x.name || x.sup) : '') : label(k);
    flat(x, path ? path + ' · ' + name : name, out, deep + 1);
  }
}
const MAX = 60;
export function diff(was: Doc | null | undefined, now: Doc | null | undefined): Pick<Change, 'a' | 'b'> {
  const B: Record<string, string> = {}, A: Record<string, string> = {}, b: Record<string, string> = {}, a: Record<string, string> = {}; let n = 0;
  if (was) flat(was, '', B, 0); if (now) flat(now, '', A, 0);
  for (const k of new Set([...Object.keys(B), ...Object.keys(A)])) { if (B[k] === A[k]) continue; if (++n > MAX) continue; 
    const x = B[k], y = A[k];
    if ((x ?? y)[0] === SEP && (y ?? x)[0] === SEP) { // Of a list only what left it and what came.
      const p = (x || '').split(SEP).slice(1), q = (y || '').split(SEP).slice(1), gone = p.filter((z) => !q.includes(z)), came = q.filter((z) => !p.includes(z));
      if (!gone.length && !came.length) { b[k] = 'прежний порядок'; a[k] = 'другой порядок'; } if (gone.length) b[k] = short(gone.join(', ')); if (came.length) a[k] = short(came.join(', ')); continue;
    }
    const at = x && y ? fork(x, y) : 0; if (x) b[k] = short(x.replaceAll(SEP, ' '), at); if (y) a[k] = short(y.replaceAll(SEP, ' '), at);
  }
  if (n > MAX) a['и ещё полей'] = String(n - MAX);
  return { b, a };
}
/** How a record is called for people. */
export const nameOf = (col: string, id: string, o: Doc): string => {
  switch (col) {
    case 'requests': return '№ ' + (o.no ? o.year + '-' + String(o.no).padStart(3, '0') : id) + (o.emp ? ', ' + o.emp : '');
    case 'assets': return [o.inv, o.name || o.type].filter(Boolean).join(' '); case 'purchases': case 'checks': return o.no || id; case 'budgets': return o.name + ', ' + o.year; case 'repairs': return o.inv || id;
    case 'rates': return '1 ' + o.from + ' = ' + o.rate + ' ' + o.to; case 'settings': return ({ org: 'Организация', dicts: 'Справочники', grades: 'Грейды' } as Record<string, string>)[id] || id;
    default: return o.name || o.pos || id;
  }
};
/** Sections of a line. Lines from before version 4.12 do not name them, so they follow from the name of the operation. */
const OLD: [RegExp, string][] = [[/^(Заявка на ремонт)/, 'repairs'], [/^(Заявка|Резерв|Подготовка)/, 'requests'], [/^(Закупка)/, 'purchases'], [/^Бюджет/, 'budgets'], [/^Сотрудники/, 'staff'], [/^(Доступ|Роли)/, 'access'], [/^Инвентаризация/, 'stock'], [/^(Грейды|Поставщик|Курс)/, 'dicts']];
export const modsOf = (j: { mods?: string[]; act: string; assets?: string[] }): string[] => j.mods || [...new Set([...OLD.filter(([r]) => r.test(j.act)).slice(0, 1).map(([, m]) => m), ...(j.assets?.length ? ['assets'] : [])])];
