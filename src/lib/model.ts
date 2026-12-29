// Data types, statuses, reference values and the document forms.

import type { NumCfg } from './invno';
import type { Change, Kind } from './audit';

export interface Org {
  name: string; city: string; dir: string; it: string; proc: string; acc: string; hr: string; fin: string;
  prefix: string; cur: string; upd?: number;
  /** Format of inventory numbers; address for QR codes (see invno.ts). */
  num?: NumCfg; site?: string;
}

/** Values of one stage form: text fields, checkbox lists, row tables. */
export type StageData = Record<string, any>;

/** A request as it was kept before version 4: twelve stages in one form. Converted by migrate.ts, its forms stay in d. */
export interface OldReq {
  id: string; no: number; year: number; created: string; stage: number; status: string;
  d: Record<number, StageData>; done: Record<number, string>; log: Log[];
  stock?: string[]; skip?: number[]; sample?: boolean; upd?: number;
}
/** [time, what happened, who] */
export type Log = [number, string, string?];

export type LineSt = 'Проверка' | 'Закупка' | 'На утверждении' | 'Утверждено' | 'Заказано' | 'Зарезервировано' | 'Готово к выдаче' | 'Выдано' | 'Возвращено';
/** One unit the employee needs: it has its own source, status and history. */
export interface Line {
  id: string; type: string; spec: string; min?: { ram?: number; ssd?: number; cpu?: number; inch?: number };
  st: LineSt; asset?: string; inv?: string; name?: string; pur?: string;
  /** Guide price of the grade. */
  price?: number; cur?: string;
  /** Why the unit differs from the grade. */
  why?: string; hist: Log[];
  /** What the notes of HR changed against the grade. */
  note?: string;
}
export type ReqSt = 'На проверке' | 'На доработке' | 'В работе' | 'В эксплуатации' | 'Закрыта' | 'Отклонена' | 'Отозвана';
export interface Req {
  id: string; v: 2; rev?: number; no: number; year: number; created: string; status: ReqSt;
  /** Mail and name of the author. */
  creator?: string; author?: string;
  emp: string; pos: string; dept: string; dir?: string; head: string; empMail?: string;
  kind: string; due: string; why: string; extra?: string; need: string[]; note?: string;
  grade?: string; gradeWhy?: string;
  /** Another grade than the suggested one has to be confirmed by an administrator. */
  exc?: '' | 'wait' | 'ok'; excWhy?: string;
  lines: Line[]; eta?: string;
  src?: '' | 'hr';
  /** Taken into work by itself from the HR table, and nobody has touched it since: HR may still correct it. */
  auto?: boolean;
  /** Made from an offer by HR: the notes, the set worked out from them and what NavTech has to read themselves. */
  hire?: { note: string; lines: Line[]; rest: string[]; staff?: string; order?: string; orderDate?: string };
  prep?: StageData; issue?: StageData;
  log: Log[]; sample?: boolean; upd?: number;
  /** Forms of the former process, kept as they were. */
  old?: { stage: number; status: string; d: Record<number, StageData>; done: Record<number, string>; skip?: number[]; stock?: string[] };
}

export interface Offer {
  sup: string; supId?: string; sum: number; cur: string; days?: number; war?: number; pay?: string; valid?: string;
  avail?: string; note?: string; file?: string; fileName?: string;
  /** Model and price for every line of the purchase. */
  items: { line: string; model: string; price: number }[];
}
export type PurSt = 'draft' | 'approval' | 'approved' | 'ordered' | 'received' | 'rejected' | 'cancelled';
export const PST: Record<PurSt, string> = { draft: 'Сбор предложений', approval: 'На утверждении', approved: 'Утверждена', ordered: 'Заказано', received: 'Получено', rejected: 'Отклонена', cancelled: 'Отменена' };
export interface Purchase {
  id: string; rev?: number; no: string; year: number; created: string; req: string; reqNo: string; dept: string; emp: string; status: PurSt;
  lines: { id: string; type: string; spec: string; price: number; cur: string }[];
  offers: Offer[]; rec: number; recWhy: string; overWhy: string;
  /** Set by the finance decision. sumB and fact are in hundredths of the budget currency. */
  pick: number; sum: number; cur: string; rate: number; rateOn: string; sumB: number; budget: string; cat: string; fact: number;
  decided: { at: string; by: string; name: string; why: string } | null;
  order: { dtype: string; dno: string; ddate: string; eta: string; sum: number; pay: string; name: string } | null;
  recv: { date: string; waybill: string; sum: number; rate: number; loc: string; mol: string; note: string; name: string; assets: string[]; photos?: string[] } | null;
  log: { t: number; x: string; w: string }[]; by?: string; at?: string;
}
export interface Budget {
  id: string; rev?: number; name: string; year: number; cur: string; item: string; dept: string; approved: string; status: 'Утверждён' | 'Проект' | 'Закрыт';
  /** Hundredths of the currency. */
  total: number; reserved: number; spent: number; cats: Record<string, { lim: number; reserved: number; spent: number }>; last?: string; by?: string; at?: string;
}
export interface Ledger { id: string; /** БО-год-номер; operations before version 4.12 have none. */ no?: string; budget: string; kind: 'open' | 'fund' | 'move' | 'edit' | 'reserve' | 'spend' | 'release' | 'transfer' | 'fix' | 'storno'; dTotal: number; dRes: number; dSpent: number; pur?: string; cat?: string; txt: string;
  /** Plan, reserve and spent money before the operation. */ was?: number; wasRes?: number; wasSpent?: number; /** What was added to the limit of each category. */ dLim?: Record<string, number>;
  /** Kept as they were at that moment: the budget may be renamed later. */ bname?: string; dept?: string; cur?: string;
  /** Request and purchase; the order or decision that allows the correction; anything else. */ reqNo?: string; purNo?: string; basis?: string; com?: string;
  /** Second half of a transfer; the operation this one takes back. */ pair?: string; of?: string; /** What else changed: limits, dates, names. */ diff?: string; name?: string; by?: string; at: string }
export const LKIND: Record<Ledger['kind'], string> = { open: 'Бюджет создан', fund: 'Пересмотр суммы', move: 'Перераспределение', edit: 'Правка карточки', reserve: 'Резерв под закупку', spend: 'Фактический расход', release: 'Резерв снят', transfer: 'Перенос между бюджетами', fix: 'Корректировка расхода', storno: 'Сторно' };
export interface Supplier { id: string; name: string; contact?: string; phone?: string; mail?: string; inn?: string; cats: string[]; pay?: string; days?: number; war?: number; note?: string; off?: boolean; by?: string; at?: string }
export interface Rate { id: string; from: string; to: string; rate: number; date: string; src?: string; by?: string; at?: string; made?: { by?: string; at?: string } }
export interface Journal { id: string; act: string; txt: string; ref?: string; assets?: string[]; by: string; name: string; at: string;
  /** Since version 4.12: role of the person, sections, kind of the operation, reason, values before and after, result. ts: time of the server. */
  role?: string; mods?: string[]; kind?: Kind; why?: string; ch?: Change[]; res?: 'ok' | 'err'; err?: string; ts?: any }
/** A deleted record. doc is the record exactly as it was; once deleted for good only the note about it stays. */
export interface Trashed { id: string; col: string; key: string; what: string; name: string; why: string; at: string; by: string; who: string; op: string; doc?: any; price?: any; links?: string[]; keep?: string; purged?: string; purgedBy?: string; purgeWhy?: string }

export interface Move {
  d: string; a: string; txt?: string; why?: string; note?: string; state?: string; com?: string;
  emp?: string; pos?: string; dept?: string; no?: string;
  /** Other assets covered by the same act; who recorded it. */
  with?: string[]; by?: string;
  from?: { holder?: string; pos?: string; dept?: string; status?: string };
}

export interface Asset {
  id: string; inv: string; name?: string; type: string; vendor: string; model: string; params: string;
  cond: string; sn: string; cost?: string | number; req?: string; reqNo?: string; acc?: string; war?: string;
  status: string; holder: string; pos: string; dept: string; loc?: string; mol?: string; since?: string;
  hist: Move[]; sample?: boolean; upd?: number; rev?: number;
  /** Request the unit is reserved for; returned and not checked yet; mail of the holder. */
  res?: string; chk?: boolean; hmail?: string;
  /** Currency of the cost; purchase it came with. */
  cur?: string; pur?: string;
  /** Former inventory numbers: labels with them still lead here. */
  old?: { inv: string; d: string; by?: string }[];
  /** Photos of its condition; the pictures themselves are in files. */
  pics?: Pic[];
}
export interface Pic { id: string; d: string; by?: string; txt?: string }
/** A fault reported by an employee or IT; taken care of when the unit goes to repair or the report is closed. */
export interface Repair { id: string; asset: string; inv: string; name: string; holder: string; dept: string; txt: string; status: 'new' | 'done'; who: string; mail: string; made: string; res?: string; done?: string; by?: string; at?: string }

export interface Person { id: string; n?: string; name?: string; pos?: string; posTj?: string; dept?: string; dir?: string; mail?: string; hired?: string; upd?: number; rev?: number;
  /** Last working day, once the person is leaving; the day everything was settled. */
  leave?: string; gone?: string }

export interface Tpl { id: string; name: string; size: number; at: string; b64: string }

export type Dict = Record<string, string[]> & { upd?: any };

/** [key, label, type?, options?] */
export type ColSpec = [string, string, string?, any?];
export type FieldSpec = [string, string, string?, any?];

export interface Stage { n: number; t: string; s: string; who: string; doc: string; code: string; f: FieldSpec[] }

export const ORG0: Org = { name: 'ООО «Компания»', city: '', dir: '', it: '', proc: '', acc: '', hr: '', fin: '', prefix: 'NT', cur: 'TJS' };
export const DEC = ['', 'Согласовано', 'Отклонено', 'На доработку'];
export const NEEDS = ['Ноутбук', 'Системный блок', 'Монитор', 'МФУ / принтер', 'Телефон', 'Гарнитура', 'Клавиатура и мышь', 'Док-станция', 'ПО / лицензии'];
export const TYPES = ['Ноутбук', 'Системный блок', 'Моноблок', 'Монитор', 'МФУ', 'Принтер', 'Телефон', 'Гарнитура', 'Клавиатура и мышь', 'Док-станция', 'Планшет', 'ИБП', 'Сетевое оборудование'];
export const VENDORS = ['HP', 'Dell', 'Lenovo', 'Apple', 'Asus', 'Acer', 'Samsung', 'Huawei', 'Canon', 'Logitech'];
export const COND = ['Новый', 'Used'];
export const CHECKLIST = ['ОС установлена и активирована', 'Драйверы', 'Антивирус', 'Корпоративное ПО', 'Ввод в домен', 'VPN', 'Шифрование диска', 'Групповые политики', 'Почта и мессенджер', 'Резервное копирование'];

/** The model is often written with the vendor in it: do not repeat it. */
export const aName = (a: Partial<Asset>) => (a.type ? [a.type, a.vendor && !(a.model || '').toLowerCase().startsWith(a.vendor.toLowerCase()) ? a.vendor : '', a.model].filter(Boolean).join(' ') : a.name || '');

export const ST: Stage[] = [
  { n: 1, t: 'Формирование потребности', s: 'Потребность', who: 'Руководитель отдела', doc: 'Заявка на приобретение IT-оборудования', code: 'ЗЯ', f: [['date', 'Дата заявки', 'date'], ['due', 'Нужно к дате', 'date'], ['dept', 'Подразделение'], ['head', 'Руководитель (инициатор)'], ['emp', 'Сотрудник'], ['pos', 'Должность'], ['kind', 'Основание', 'select', ['Новый сотрудник', 'Замена устаревшего', 'Выход из строя', 'Расширение функций']], ['need', 'Что требуется', 'checks', NEEDS], ['why', 'Обоснование', 'area']] },
  { n: 2, t: 'Согласование заявки', s: 'Согласование', who: 'Руководитель, финансовый отдел', doc: 'Лист согласования заявки', code: 'ЛС', f: [['mg', 'Руководитель: ФИО'], ['mgD', 'Руководитель: решение', 'select', DEC], ['fn', 'Финансы: ФИО'], ['fnD', 'Финансы: решение', 'select', DEC], ['date', 'Дата согласования', 'date'], ['note', 'Комментарий', 'area']] },
  { n: 3, t: 'Технические требования', s: 'Требования', who: 'IT-отдел', doc: 'Техническое задание на оборудование', code: 'ТЗ', f: [['items', 'Конфигурация', 'rows', [['name', 'Наименование'], ['spec', 'Характеристики'], ['qty', 'Кол.', 'num'], ['price', 'Цена, ориент.', 'num']]], ['soft', 'Программное обеспечение', 'area'], ['author', 'Составил (IT)'], ['date', 'Дата', 'date']] },
  { n: 4, t: 'Запрос коммерческих предложений', s: 'КП', who: 'Закупочный отдел', doc: 'Сравнение коммерческих предложений', code: 'КП', f: [['offers', 'Предложения поставщиков', 'rows', [['sup', 'Поставщик', 'text', 'dl-sup'], ['sum', 'Сумма', 'num'], ['days', 'Срок, дн.', 'num'], ['war', 'Гарантия, мес.', 'num'], ['pay', 'Оплата'], ['valid', 'КП действует до'], ['note', 'Примечание'], ['it', '', 'hidden'], ['file', '', 'hidden']]], ['pick', 'Выбранный поставщик', 'select', null], ['author', 'Подготовил'], ['date', 'Дата', 'date'], ['reason', 'Обоснование выбора', 'area']] },
  { n: 5, t: 'Утверждение закупки', s: 'Утверждение', who: 'Руководство', doc: 'Решение об утверждении закупки', code: 'УЗ', f: [['sup', 'Поставщик'], ['sum', 'Сумма закупки', 'num'], ['budget', 'Источник / статья бюджета'], ['boss', 'Утверждает (ФИО, должность)'], ['dec', 'Решение', 'select', DEC], ['date', 'Дата', 'date'], ['note', 'Комментарий', 'area']] },
  { n: 6, t: 'Оформление заказа', s: 'Заказ', who: 'Закупочный отдел', doc: 'Заказ поставщику', code: 'ЗП', f: [['dtype', 'Документ', 'select', ['Договор', 'Счёт', 'Заказ']], ['dno', 'Номер договора / счёта'], ['ddate', 'Дата документа', 'date'], ['sum', 'Сумма', 'num'], ['pay', 'Условия оплаты'], ['eta', 'Ожидаемая поставка', 'date'], ['author', 'Оформил']] },
  { n: 7, t: 'Приёмка оборудования', s: 'Приёмка', who: 'IT-отдел, бухгалтерия', doc: 'Акт приёмки оборудования', code: 'АП', f: [['date', 'Дата приёмки', 'date'], ['waybill', 'Накладная / УПД №'], ['units', 'Принятые единицы (по одной строке на штуку)', 'rows', [['type', 'Тип', 'text', 'dl-types'], ['vendor', 'Производитель', 'text', 'dl-vendors'], ['model', 'Модель'], ['params', 'Параметры'], ['sn', 'Серийный номер'], ['cond', 'Состояние', 'select', COND], ['cost', 'Стоимость', 'num']]], ['accOk', 'Бухгалтерия: документы поставки проверены', 'check'], ['it', 'Принял (IT)'], ['acc', 'Бухгалтер'], ['note', 'Замечания', 'area']] },
  { n: 8, t: 'Постановка на учёт', s: 'Учёт', who: 'IT-отдел, бухгалтерия', doc: 'Ведомость постановки на учёт', code: 'ВУ', f: [['date', 'Дата', 'date'], ['mol', 'Материально ответственный'], ['loc', 'Место хранения']] },
  { n: 9, t: 'Подготовка оборудования', s: 'Подготовка', who: 'IT-отдел', doc: 'Чек-лист подготовки рабочего места', code: 'ЧЛ', f: [['host', 'Имя компьютера'], ['login', 'Учётная запись'], ['chk', 'Выполнено', 'checks', CHECKLIST], ['eng', 'Исполнитель'], ['date', 'Дата', 'date'], ['note', 'Примечание', 'area']] },
  { n: 10, t: 'Выдача сотруднику', s: 'Выдача', who: 'IT-отдел, сотрудник', doc: 'Акт приёма-передачи оборудования', code: 'АПП', f: [['date', 'Дата выдачи', 'date'], ['giver', 'Передал (IT)'], ['emp', 'Получатель'], ['pos', 'Должность'], ['dept', 'Подразделение'], ['ok', 'Сотрудник проверил комплектность и работоспособность', 'check']] },
  { n: 11, t: 'Эксплуатация и контроль', s: 'Эксплуатация', who: 'IT-отдел', doc: 'Карточка учёта оборудования', code: 'КУ', f: [['note', 'Заметки по эксплуатации', 'area']] },
  { n: 12, t: 'Возврат или списание', s: 'Возврат', who: 'IT-отдел, бухгалтерия', doc: 'Акты возврата и списания', code: 'АВ', f: [['note', 'Итог (почему заявка закрывается)', 'area']] },
];

export const MOVES = ['Возврат на склад', 'Передача другому сотруднику', 'Передача в ремонт', 'Возврат из ремонта', 'Списание'];
/** Handing out from stock. Stage 10 writes the same operation without emp: its act belongs to the request. */
export const ISSUE = 'Выдача сотруднику';
export const hasAct = (h?: Move) => !!h && !!MOVEDOC[h.a] && (h.a !== ISSUE || !!h.emp);
export const MOVEDOC: Record<string, string> = {
  [ISSUE]: 'Акт приёма-передачи оборудования',
  'Возврат на склад': 'Акт возврата оборудования',
  'Передача другому сотруднику': 'Акт приёма-передачи (перемещения) оборудования',
  'Передача в ремонт': 'Акт передачи оборудования в ремонт',
  'Возврат из ремонта': 'Акт приёма оборудования из ремонта',
  'Списание': 'Акт списания оборудования',
};
/** Statuses of a unit; the first two mean it is in stock. */
export const FREE = 'Свободно', RES = 'Зарезервировано', OUT = 'Выдано', USE = 'В эксплуатации', FIX = 'В ремонте', BAD = 'Неисправно', OFF = 'Списано';
export const ASTS = [FREE, RES, OUT, USE, FIX, BAD, OFF];
export const KINDS = ['Новый сотрудник', 'Замена устаревшего', 'Выход из строя', 'Расширение функций'];
export const TECH_STATES = ['Исправно', 'Неисправно, ремонт возможен', 'Неисправно, ремонт нецелесообразен', 'Морально устарело'];

/** [key, title, datalist id] */
export const DICTS: [string, string, string][] = [
  ['types', 'Типы оборудования', 'dl-types'], ['vendors', 'Производители', 'dl-vendors'], ['depts', 'Подразделения', 'dl-depts'], ['dirs', 'Направления', 'dl-dirs'],
  ['positions', 'Должности', 'dl-pos'], ['needs', 'Требования к работе', 'dl-needs'], ['locs', 'Места хранения', 'dl-locs'],
];
export const DICT0: Dict = { types: TYPES, vendors: VENDORS, depts: [], dirs: [], positions: [], suppliers: [], needs: [], locs: ['Склад IT'] };
/** Stage form fields that get a searchable dropdown. */
export const LISTS: Record<string, string> = { dept: 'dl-depts', pos: 'dl-pos', emp: 'dl-emps', head: 'dl-emps', sup: 'dl-sup', loc: 'dl-locs', giver: 'dl-emps', mol: 'dl-emps' };

