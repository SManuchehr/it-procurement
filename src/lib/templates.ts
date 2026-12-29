// User Word templates (.docx with {tags}) filled by docxtemplater, and starter templates.
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';
import { priced, S, toast } from './store';
import { d, org, reqAssets, rno } from './logic';
import { kpAnalyze, kpNum } from './kp';
import { download } from './docs';
import { invAt } from './invno';
import { LOGO_B64 } from './logo';
import { fd, money, safeName, today } from './util';
import { ISSUE, MOVEDOC, MOVES, ST, type Asset, type Move, type OldReq, type StageData } from './model';

export const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export interface TplDoc { id: string; t: string; n?: number; mv?: string }
export const TPLDOCS: TplDoc[] = ST.map((z) => ({ id: 's' + z.n, t: z.doc, n: z.n } as TplDoc)).concat(MOVES.map((m, i) => ({ id: 'mv' + (i + 1), t: MOVEDOC[m], mv: m })));
/** Handing out from stock uses the same act as stage 10. */
export const mvId = (m: string) => (m === ISSUE ? 's10' : 'mv' + (MOVES.indexOf(m) + 1));

const eqRow = (a: Partial<Asset> & StageData, i: number) => ({ '№': i + 1, 'Инв_номер': a.inv || '', 'Тип': a.type || a.name || '', 'Производитель': a.vendor || '', 'Модель': a.model || '', 'Параметры': a.params || '', 'Серийный_номер': a.sn || '', 'Состояние': a.cond || '', 'Стоимость': a.cost ? money(a.cost) : '' });
function baseData() { const o = org(); return { 'Организация': o.name, 'Город': o.city, 'Директор': o.dir, 'IT_специалист': o.it, 'Бухгалтер': o.acc, 'Закупки': o.proc, 'HR': o.hr, 'Финансы': o.fin, 'Валюта': o.cur, 'Сегодня': fd(today()) }; }

export function reqData(r: OldReq, n: number, x: StageData) {
  const D = (m: number) => (m === n ? x : d(r, m)), a = D(1), L = reqAssets(r), z = ST[n - 1];
  const eq: StageData[] = n === 7 || (n === 8 && !L.length) ? D(7).units || [] : L;
  return Object.assign(baseData(), {
    'Номер': z.code + '-' + rno(r), 'Дата': fd(x.date || x.ddate || today()), 'Заявка': rno(r),
    'Сотрудник': x.emp || a.emp || '', 'Должность': x.pos || a.pos || '', 'Подразделение': x.dept || a.dept || '', 'Руководитель': a.head || '', 'Основание': a.kind || '', 'Обоснование': a.why || '', 'Нужно_к': fd(a.due), 'Требуется': (a.need || []).join(', '),
    'Передал': x.giver || '', 'Принял': x.emp || a.emp || '', 'Комментарий': x.note || '',
    'Поставщик': D(5).sup || D(4).pick || '', 'Сумма': money(D(6).sum || D(5).sum), 'Договор': [D(6).dtype, D(6).dno].filter(Boolean).join(' № '), 'Накладная': D(7).waybill || '',
    'Имя_компьютера': D(9).host || '', 'Учётная_запись': D(9).login || '', 'Исполнитель': D(9).eng || '',
    'Оборудование': eq.map(eqRow),
    'Позиции': (D(3).items || []).map((i: StageData, k: number) => ({ '№': k + 1, 'Наименование': i.name || '', 'Характеристики': i.spec || '', 'Кол': i.qty || 1, 'Цена': money(i.price), 'Сумма': money((Number(i.qty) || 1) * (Number(i.price) || 0)) })),
    'Предложения': (D(4).offers || []).filter((o: StageData) => o.sup).map((o: StageData) => ({ 'Поставщик': o.sup, 'Сумма': money(kpNum(o.sum)), 'Срок': o.days || '', 'Гарантия': o.war || '', 'Оплата': o.pay || '', 'Балл': o.score ?? kpAnalyze(r, D(4).offers).L.find((z) => z.sup === o.sup)?.score ?? '', 'Примечание': o.note || '', 'Выбран': o.sup === D(4).pick ? '✔' : '' })),
    'Чек_лист': (ST[8].f[2][3] as string[]).map((c) => ({ 'Операция': c, 'Отметка': (D(9).chk || []).includes(c) ? '✔' : '—' })),
  });
}
export function mvData(a: Asset, m: Move) {
  const o = org(), f = m.from || {}, inv = invAt(a, m), row = eqRow({ ...priced(a), inv }, 0);
  return Object.assign(baseData(), row, { 'Номер': m.no || inv, 'Дата': fd(m.d), 'Действие': m.a, 'Причина': m.why || '', 'Техсостояние': m.state || '', 'Комиссия': m.com || '', 'Прежний_пользователь': f.holder || 'склад', 'Прежнее_подразделение': f.dept || '', 'Новый_пользователь': m.emp || '', 'Новая_должность': m.pos || '', 'Новое_подразделение': m.dept || '', 'Сотрудник': m.emp || f.holder || '', 'Должность': m.pos || f.pos || '', 'Подразделение': m.dept || f.dept || '', 'Передал': o.it, 'Принял': m.emp || o.it, 'Комментарий': m.why || '', 'Оборудование': (m.with || [a.id]).map((i, k) => eqRow((i === a.id ? a : S.assets[i]) || {}, k)) });
}

export const TPLKEYS: [string, string][] = [['Организация, Город, Директор, IT_специалист, Бухгалтер, Закупки, HR, Финансы, Валюта, Сегодня', 'из «Настроек»'], ['Номер, Дата, Заявка', 'номер и дата документа, номер заявки'], ['Сотрудник, Должность, Подразделение, Руководитель, Основание, Обоснование, Нужно_к, Требуется', 'из заявки'], ['Передал, Принял, Комментарий', 'этап выдачи и примечание этапа'], ['Поставщик, Сумма, Договор, Накладная', 'закупка'], ['Имя_компьютера, Учётная_запись, Исполнитель', 'подготовка'], ['Инв_номер, Тип, Производитель, Модель, Параметры, Серийный_номер, Состояние, Стоимость', 'одна единица (в актах движения) или поля строки таблицы'], ['{#Оборудование} … {/Оборудование}', 'таблица оборудования: метку {#Оборудование} в первую ячейку строки, {/Оборудование} в последнюю'], ['{#Позиции} …: №, Наименование, Характеристики, Кол, Цена, Сумма', 'таблица ТЗ'], ['{#Предложения} …: Поставщик, Сумма, Срок, Гарантия, Примечание, Выбран', 'таблица КП'], ['{#Чек_лист} …: Операция, Отметка', 'чек-лист подготовки'], ['Действие, Причина, Техсостояние, Комиссия, Прежний_пользователь, Прежнее_подразделение, Новый_пользователь, Новая_должность, Новое_подразделение', 'акты возврата, передачи, ремонта, списания']];

type Pair = [string, string];
interface Spec { l?: Pair[]; t?: [string, Pair[]]; g?: Pair[]; p?: string; p2?: string }
const EQK: Pair[] = [['Инв. номер', 'Инв_номер'], ['Тип оборудования', 'Тип'], ['Производитель', 'Производитель'], ['Модель', 'Модель'], ['Параметры', 'Параметры'], ['Серийный номер', 'Серийный_номер'], ['Состояние', 'Состояние']];
const STARTER: Record<string, Spec> = {
  s1: { l: [['Подразделение', 'Подразделение'], ['Руководитель', 'Руководитель'], ['Сотрудник', 'Сотрудник'], ['Должность', 'Должность'], ['Основание', 'Основание'], ['Требуется', 'Требуется'], ['Нужно к дате', 'Нужно_к'], ['Обоснование', 'Обоснование']], g: [['Руководитель подразделения', 'Руководитель']] },
  s2: { l: [['Сотрудник', 'Сотрудник'], ['Должность', 'Должность'], ['Подразделение', 'Подразделение'], ['Комментарий', 'Комментарий']], g: [['Руководитель подразделения', 'Руководитель'], ['Финансовый отдел', 'Финансы']] },
  s3: { t: ['Позиции', [['№', '№'], ['Наименование', 'Наименование'], ['Характеристики', 'Характеристики'], ['Кол.', 'Кол'], ['Цена', 'Цена'], ['Сумма', 'Сумма']]], g: [['Составил (IT-отдел)', 'IT_специалист']] },
  s4: { t: ['Предложения', [['Поставщик', 'Поставщик'], ['Сумма', 'Сумма'], ['Срок, дн.', 'Срок'], ['Гарантия, мес.', 'Гарантия'], ['Примечание', 'Примечание'], ['Выбран', 'Выбран']]], l: [['Предлагается поставщик', 'Поставщик']], g: [['Подготовил', 'Закупки']] },
  s5: { l: [['Поставщик', 'Поставщик'], ['Сумма', 'Сумма'], ['Комментарий', 'Комментарий']], g: [['Утверждаю', 'Директор']] },
  s6: { l: [['Поставщик', 'Поставщик'], ['Основание', 'Договор'], ['Сумма', 'Сумма']], t: ['Позиции', [['№', '№'], ['Наименование', 'Наименование'], ['Характеристики', 'Характеристики'], ['Кол.', 'Кол']]], g: [['Оформил', 'Закупки'], ['Руководитель', 'Директор']] },
  s7: { l: [['Поставщик', 'Поставщик'], ['Документ поставки', 'Накладная'], ['Договор', 'Договор']], t: ['Оборудование', EQK.slice(1).concat([['Стоимость', 'Стоимость']])], g: [['Принял (IT-отдел)', 'IT_специалист'], ['Бухгалтер', 'Бухгалтер']] },
  s8: { t: ['Оборудование', EQK.concat([['Стоимость', 'Стоимость']])], g: [['Материально ответственный', 'IT_специалист'], ['Бухгалтер', 'Бухгалтер']] },
  s9: { l: [['Сотрудник', 'Сотрудник'], ['Имя компьютера', 'Имя_компьютера'], ['Учётная запись', 'Учётная_запись']], t: ['Чек_лист', [['Операция', 'Операция'], ['Отметка', 'Отметка']]], g: [['Исполнитель', 'Исполнитель']] },
  s10: { p: '{Организация} передаёт, а сотрудник {Сотрудник} ({Должность}) принимает во временное пользование для выполнения служебных обязанностей следующее оборудование:', t: ['Оборудование', ([['№', '№']] as Pair[]).concat(EQK)], p2: 'Сотрудник проверил комплектность и работоспособность, претензий не имеет. Сотрудник обязуется бережно использовать оборудование и вернуть его при увольнении или замене.', g: [['Передал', 'Передал'], ['Принял', 'Принял']] },
  s11: { l: [['Сотрудник', 'Сотрудник']], t: ['Оборудование', EQK], g: [['IT-отдел', 'IT_специалист']] },
  s12: { l: [['Сотрудник', 'Сотрудник'], ['Итог', 'Комментарий']], t: ['Оборудование', EQK], g: [['IT-отдел', 'IT_специалист'], ['Бухгалтер', 'Бухгалтер']] },
};
function starterSpec(id: string): Spec {
  if (STARTER[id]) return STARTER[id];
  const sp = id === 'mv5';
  return { l: [['Действие', 'Действие'], ['Прежний пользователь', 'Прежний_пользователь'], ['Новый пользователь', 'Новый_пользователь'], ['Причина', 'Причина'], ['Техническое состояние', 'Техсостояние'], [sp ? 'Члены комиссии' : 'Присутствовали', 'Комиссия']], t: ['Оборудование', EQK.concat(sp ? [['Стоимость', 'Стоимость']] : [])], g: sp ? [['Председатель комиссии', 'Директор'], ['Бухгалтер', 'Бухгалтер']] : [['Сдал', 'Прежний_пользователь'], ['Принял', 'Новый_пользователь'], ['IT-отдел', 'IT_специалист']] };
}
const XE = (v: string) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const wp = (t: string, o: { c?: 1; b?: 1; a?: number; sz?: number } = {}) => `<w:p><w:pPr>${o.c ? '<w:jc w:val="center"/>' : ''}<w:spacing w:after="${o.a ?? 80}"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${o.b ? '<w:b/>' : ''}<w:sz w:val="${o.sz || 24}"/></w:rPr><w:t xml:space="preserve">${XE(t)}</w:t></w:r></w:p>`;
const wtbl = (loop: string, cols: Pair[]) => `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join('')}</w:tblBorders></w:tblPr><w:tr>${cols.map((c) => `<w:tc>${wp(c[0], { b: 1, sz: 20, a: 0 })}</w:tc>`).join('')}</w:tr><w:tr>${cols.map((c, i) => `<w:tc>${wp((i === 0 ? '{#' + loop + '}' : '') + '{' + c[1] + '}' + (i === cols.length - 1 ? '{/' + loop + '}' : ''), { sz: 20, a: 0 })}</w:tc>`).join('')}</w:tr></w:tbl>`;

/** Logo paragraph of the starter template (77 x 44 px in EMU). */
const WLOGO = '<w:p><w:pPr><w:spacing w:after="100"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="733425" cy="419100"/><wp:docPr id="1" name="NavTech" descr="NavTech"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="logo.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdLogo"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="733425" cy="419100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';

/** A ready .docx with all tags of the document, to restyle in Word. */
export function starterDocx(id: string): Blob {
  const td = TPLDOCS.find((z) => z.id === id)!, sp = starterSpec(id);
  let b = WLOGO + wp('{Организация}', { b: 1, sz: 20 }) + wp('{Город}', { sz: 20, a: 240 }) + wp(td.t, { b: 1, c: 1, sz: 28, a: 40 }) + wp('№ {Номер} от {Дата}', { c: 1, a: 240 });
  if (sp.p) b += wp(sp.p);
  for (const [l, k] of sp.l || []) b += wp(l + ': {' + k + '}');
  if (sp.t) b += wtbl(sp.t[0], sp.t[1]) + wp('', { a: 120 });
  if (sp.p2) b += wp(sp.p2);
  for (const [l, k] of sp.g || []) b += wp(l + '  _______________  / {' + k + '} /', { a: 240 });
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${b}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1417" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const z = new PizZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>');
  z.file('word/media/logo.png', LOGO_B64, { base64: true });
  z.file('word/document.xml', xml);
  return z.generate({ type: 'blob', mimeType: DOCX });
}

export function b64ToBuf(b: string) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
export function bufToB64(buf: ArrayBuffer) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, Array.from(u.subarray(i, i + 32768))); return btoa(s); }
export function tplErr(e: any): string {
  const L = e && e.properties && e.properties.errors;
  return L && L.length ? L.slice(0, 3).map((x: any) => (x.properties && x.properties.explanation) || x.message).join('; ') : (e && e.message) || 'ошибка шаблона';
}
export const compile = (buf: Uint8Array) => new Docxtemplater(new PizZip(buf), { paragraphLoop: true, linebreaks: true, nullGetter: () => '' });

/** The user's template filled with the data. */
export function tplBlob(id: string, data: object): Blob {
  const t = S.tpl[id];
  try { const doc = compile(b64ToBuf(t.b64)); doc.render(data); return doc.getZip().generate({ type: 'blob', mimeType: DOCX }); }
  catch (e) { throw new Error('Шаблон «' + t.name + '» не заполнился: ' + tplErr(e)); }
}
/** Fill the user's template for this document and download it. Returns false when there is no template. */
export async function fillTpl(id: string, name: string, data: object): Promise<boolean> {
  if (!S.tpl[id]) return false;
  try { download(safeName(name) + '.docx', tplBlob(id, data), DOCX); } catch (e: any) { toast(e.message, 8000); }
  return true;
}
