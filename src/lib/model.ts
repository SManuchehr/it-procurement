// Data types and the fixed description of the 12-stage process.

export interface Org {
  name: string; city: string; dir: string; it: string; proc: string; acc: string; hr: string; fin: string;
  prefix: string; cur: string; upd?: number;
}

/** Values of one stage form: text fields, checkbox lists, row tables. */
export type StageData = Record<string, any>;

export interface Req {
  id: string; no: number; year: number; created: string;
  stage: number; status: string;
  d: Record<number, StageData>;
  done: Record<number, string>;
  /** [time, what happened, who] */
  log: [number, string, string?][];
  /** Assets taken from stock instead of buying, and the purchase stages this made unnecessary. */
  stock?: string[]; skip?: number[];
  sample?: boolean; upd?: number;
}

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
  hist: Move[]; sample?: boolean; upd?: number;
}

export interface Person { id: string; n?: string; name?: string; pos?: string; posTj?: string; dept?: string; hired?: string; upd?: number }

export interface Tpl { id: string; name: string; size: number; at: string; b64: string }

export type Dict = Record<string, string[]> & { upd?: any };

/** [key, label, type?, options?] */
export type ColSpec = [string, string, string?, any?];
export type FieldSpec = [string, string, string?, any?];

export interface Stage { n: number; t: string; s: string; who: string; doc: string; code: string; f: FieldSpec[] }

export const ORG0: Org = { name: 'ООО «Компания»', city: '', dir: '', it: '', proc: '', acc: '', hr: '', fin: '', prefix: 'IT', cur: 'сум' };
export const DEC = ['', 'Согласовано', 'Отклонено', 'На доработку'];
export const NEEDS = ['Ноутбук', 'Системный блок', 'Монитор', 'МФУ / принтер', 'Телефон', 'Гарнитура', 'Клавиатура и мышь', 'Док-станция', 'ПО / лицензии'];
export const SPEC: Record<string, [string, number]> = {
  'Ноутбук': ['Intel Core i5 / AMD Ryzen 5, 16 ГБ RAM, SSD 512 ГБ, 14–15,6″ IPS, Windows 11 Pro', 9800000],
  'Системный блок': ['Intel Core i5, 16 ГБ RAM, SSD 512 ГБ, Windows 11 Pro', 8500000],
  'Монитор': ['24″ IPS, 1920×1080, HDMI + DisplayPort, регулировка высоты', 2300000],
  'МФУ / принтер': ['Лазерное ч/б, A4, дуплекс, сеть, сканер ADF', 4200000],
  'Телефон': ['IP-телефон SIP, PoE, 2 линии', 1600000],
  'Гарнитура': ['USB, шумоподавление микрофона', 650000],
  'Клавиатура и мышь': ['Проводной комплект, русская раскладка', 350000],
  'Док-станция': ['USB-C, 2× DisplayPort/HDMI, Ethernet, PD 90 Вт', 1900000],
  'ПО / лицензии': ['Microsoft 365 Business / офисный пакет, 1 год', 3000000],
};
export const TYPES = ['Ноутбук', 'Системный блок', 'Моноблок', 'Монитор', 'МФУ', 'Принтер', 'Телефон', 'Гарнитура', 'Клавиатура и мышь', 'Док-станция', 'Планшет', 'ИБП', 'Сетевое оборудование'];
export const VENDORS = ['HP', 'Dell', 'Lenovo', 'Apple', 'Asus', 'Acer', 'Samsung', 'Huawei', 'Canon', 'Logitech'];
export const COND = ['Новый', 'Used'];
export const CHECKLIST = ['ОС установлена и активирована', 'Драйверы', 'Антивирус', 'Корпоративное ПО', 'Ввод в домен', 'VPN', 'Шифрование диска', 'Групповые политики', 'Почта и мессенджер', 'Резервное копирование'];

export const aName = (a: Partial<Asset>) => (a.type ? [a.type, a.vendor, a.model].filter(Boolean).join(' ') : a.name || '');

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
export const TECH_STATES = ['Исправно', 'Неисправно, ремонт возможен', 'Неисправно, ремонт нецелесообразен', 'Морально устарело'];

/** [key, title, datalist id] */
export const DICTS: [string, string, string][] = [
  ['types', 'Типы оборудования', 'dl-types'], ['vendors', 'Производители', 'dl-vendors'], ['depts', 'Подразделения', 'dl-depts'],
  ['positions', 'Должности', 'dl-pos'], ['suppliers', 'Поставщики', 'dl-sup'], ['locs', 'Места хранения', 'dl-locs'],
];
export const DICT0: Dict = { types: TYPES, vendors: VENDORS, depts: [], positions: [], suppliers: [], locs: ['Склад IT'] };
/** Stage form fields that get a searchable dropdown. */
export const LISTS: Record<string, string> = { dept: 'dl-depts', pos: 'dl-pos', emp: 'dl-emps', head: 'dl-emps', sup: 'dl-sup', loc: 'dl-locs', giver: 'dl-emps', mol: 'dl-emps' };

export const IROLES: Record<string, string> = { admin: 'Администратор', editor: 'Редактор', viewer: 'Наблюдатель' };
