// Who may do what. The same rights are enforced on the server by firestore.rules; here they only decide what to show.
// Built-in rights are below. The superadministrator can change them or add roles: such a role is a record in "rights".
import { S } from './store';

export type Act = 'all' | 'dept' | 'commerce' | 'journal' | 'export' | 'req.create' | 'hire' | 'req.process' | 'exc' | 'req.delete' | 'reserve' | 'prep' | 'issue' | 'stock' | 'repair' | 'buy' | 'suppliers' | 'approve' | 'budget' | 'staff' | 'grades' | 'dicts' | 'settings' | 'access' | 'restore';
export interface RoleDef { id?: string; name: string; note: string; acts: Act[]; by?: string; at?: string }

const BASE: Record<string, [string, string]> = {
  admin: ['Суперадминистратор', 'всё, включая удаление записей и корзину, роли и права, бюджет, доступ и восстановление базы'], sysadmin: ['Администратор', 'пользователи, настройки, заявки, склад и закупки; без финансовых решений'],
  head: ['Руководитель подразделения', 'заявки своего подразделения'], editor: ['NavTech Service', 'проверка заявок, грейд, склад, закупки, выдача'], it: ['IT-специалист', 'подготовка рабочих мест, ремонт и проверка техники'],
  hr: ['HR-специалист', 'оформление новых сотрудников: заявка на технику создаётся сама; список сотрудников'],
  store: ['Кладовщик', 'приёмка, склад, выдача и возврат'], buyer: ['Менеджер закупок', 'поставщики, предложения, заказы'], fin: ['Финансовый отдел', 'бюджет и его пересмотр, выбор поставщика и утверждение суммы'],
  emp: ['Сотрудник', 'своё оборудование и заявки'], viewer: ['Аудитор / наблюдатель', 'просмотр без изменений'],
};
/** Built-in rights. firestore.rules has the same lists for roles without a record in "rights". */
export const MATRIX: Record<Act, string[]> = {
  all: ['admin', 'sysadmin', 'editor', 'it', 'store', 'buyer', 'fin', 'viewer', 'hr'], dept: ['head'], hire: ['admin', 'sysadmin', 'hr'],
  'req.create': ['admin', 'sysadmin', 'editor', 'head'], 'req.process': ['admin', 'sysadmin', 'editor'], exc: ['admin', 'sysadmin'], 'req.delete': ['admin'],
  reserve: ['admin', 'sysadmin', 'editor'], prep: ['admin', 'sysadmin', 'editor', 'it'], issue: ['admin', 'sysadmin', 'editor', 'store'],
  stock: ['admin', 'sysadmin', 'editor', 'store'], repair: ['admin', 'sysadmin', 'editor', 'store', 'it'],
  buy: ['admin', 'sysadmin', 'editor', 'buyer'], commerce: ['admin', 'sysadmin', 'editor', 'buyer', 'store', 'fin', 'viewer'],
  approve: ['admin', 'fin'], budget: ['admin', 'fin'], suppliers: ['admin', 'sysadmin', 'editor', 'buyer'], staff: ['admin', 'sysadmin', 'editor', 'hr'],
  grades: ['admin', 'sysadmin', 'editor'], dicts: ['admin', 'sysadmin', 'editor', 'buyer', 'store', 'hr'], settings: ['admin', 'sysadmin'], access: ['admin', 'sysadmin'],
  journal: ['admin', 'sysadmin', 'editor', 'fin', 'viewer'], export: ['admin', 'sysadmin', 'editor', 'store', 'buyer', 'fin', 'viewer'], restore: ['admin'],
};
/** Rights as people see them, in groups. "restore" and "req.delete" (any deletion, the trash) are not here: they belong to the superadministrator only. */
export const GROUPS: [string, [Act, string][]][] = [
  ['Что видит', [['all', 'Все подразделения'], ['dept', 'Только своё подразделение'], ['commerce', 'Цены, закупки и бюджет'], ['journal', 'Журнал операций'], ['export', 'Отчёты и выгрузка']]],
  ['Заявки', [['req.create', 'Создать заявку'], ['hire', 'Оформить нового сотрудника (HR)'], ['req.process', 'Проверить, вернуть, отклонить, назначить грейд'], ['exc', 'Утвердить исключение из грейда']]],
  ['Склад и выдача', [['reserve', 'Зарезервировать со склада'], ['stock', 'Приёмка и движение оборудования'], ['prep', 'Подготовить рабочее место'], ['issue', 'Выдать сотруднику'], ['repair', 'Ремонт и проверка']]],
  ['Закупки и деньги', [['buy', 'Предложения и заказы'], ['suppliers', 'Поставщики'], ['approve', 'Утвердить или отклонить закупку'], ['budget', 'Создавать и пересматривать бюджет']]],
  ['Справочники и настройки', [['staff', 'Список сотрудников'], ['grades', 'Грейды'], ['dicts', 'Справочники'], ['settings', 'Организация и шаблоны'], ['access', 'Давать доступ людям']]],
];
export const ACT_NAME: [Act, string][] = GROUPS.flatMap(([, L]) => L);

export const isBase = (r: string) => r in BASE;
/** Names of all roles, built-in first. */
export const roles = (): Record<string, string> => ({ ...Object.fromEntries(Object.entries(BASE).map(([k, [n]]) => [k, S.rights[k]?.name || n])), ...Object.fromEntries(Object.values(S.rights).filter((x) => !isBase(x.id!)).sort((a, b) => (a.name < b.name ? -1 : 1)).map((x) => [x.id!, x.name])) });
export const roleName = (r: string) => S.rights[r]?.name || BASE[r]?.[0] || r;
export const baseDef = (r: string): RoleDef => ({ name: BASE[r][0], note: BASE[r][1], acts: (Object.keys(MATRIX) as Act[]).filter((a) => MATRIX[a].includes(r)) });
/** Superadministrator is never taken from the database: nobody can lock themselves out. */
export const roleDef = (r: string): RoleDef => (r !== 'admin' && S.rights[r]) || (isBase(r) ? baseDef(r) : { name: r, note: '', acts: [] });
export const roleCan = (r: string, a: Act) => (r === 'admin' ? a !== 'dept' : a !== 'req.delete' && a !== 'restore' && roleDef(r).acts.includes(a));

export const role = () => S.me?.role || 'admin';
/** Without accounts (local mode) everything is allowed. */
export const can = (a: Act) => roleCan(role(), a);
/** Whose records the role gets. */
export const scopeOf = (r: string): 'all' | 'dept' | 'own' => (roleCan(r, 'all') ? 'all' : roleCan(r, 'dept') ? 'dept' : 'own');
export const scope = () => scopeOf(role());
const VIEW: Act[] = ['all', 'dept', 'commerce', 'journal', 'export'];
/** May change at least something. */
export const writer = () => ACT_NAME.some(([a]) => !VIEW.includes(a) && can(a));

/** Rights that make no sense without another one. */
const NEEDS = (a: Act): Act[] => (a === 'all' || a === 'dept' || a === 'req.create' ? [] : ['buy', 'approve', 'budget', 'suppliers'].includes(a) ? ['all', 'commerce'] : ['all']);
/** Switch one right and keep the set sensible: what it needs comes with it, what cannot work without it goes. */
export function flip(L: Act[], a: Act): Act[] {
  let x: Act[];
  if (L.includes(a)) x = L.filter((z) => z !== a && !NEEDS(z).includes(a)); else x = [...L, a, ...NEEDS(a)];
  if (x.includes('all')) x = x.filter((z) => z !== 'dept');
  if (x.includes('req.create') && !x.includes('all') && !x.includes('dept')) x = a === 'dept' ? x.filter((z) => z !== 'req.create') : [...x, 'dept'];
  return ACT_NAME.map(([k]) => k).filter((k) => x.includes(k));
}
