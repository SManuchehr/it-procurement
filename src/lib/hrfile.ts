// The Excel file HR works in is the source of offers: the application remembers it, reads it again after every save and sends the new rows.
// The file never leaves the computer; only the requests made from its rows are stored.
import PizZip from 'pizzip';
import { act, emit, S, toast } from './store';
import { rno } from './ops';
import { dictList } from './logic';
import { gradeOf, suggest } from './grades';
import { kpGrid, XLSXM } from './kp';
import { checkRows, hrRows, rowKey, sendRow, type Checked, type HrRow } from './hrrows';
import type { Req } from './model';
import { fd } from './util';

/* ---------- the connected file ---------- */
type Handle = { name: string; getFile(): Promise<File>; queryPermission?(o: object): Promise<string>; requestPermission?(o: object): Promise<string> };
export const HF = { name: '', rows: [] as HrRow[], at: 0, err: '', auto: false, live: false, perm: true, busy: false };
/** Rows refused by the database wait for a new version of the file instead of being tried again and again. */
let handle: Handle | null = null, seenAt = -1, failed = new Set<string>(), who = '';
/** Sent from this window: the list of requests may arrive a moment later. */
const gone = new Set<string>();
/** More new rows at once than this look like another file, not like a day of work. */
export const MANY = 15;
export const canWatch = () => 'showOpenFilePicker' in window;
const me = () => S.me?.email || 'local';

const idb = <R,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<R | undefined> => new Promise((ok) => {
  const o = indexedDB.open('it-proc-hr', 1); o.onupgradeneeded = () => { o.result.createObjectStore('file'); }; o.onerror = () => ok(undefined);
  o.onsuccess = () => { const d = o.result, q = f(d.transaction('file', mode).objectStore('file')); q.onsuccess = () => { ok(q.result as R); d.close(); }; q.onerror = () => { ok(undefined); d.close(); }; };
});
const keep = () => idb('readwrite', (s) => s.put({ handle, auto: HF.auto }, me()));

async function load(f: File) {
  try { HF.rows = hrRows(await kpGrid(f)); HF.err = ''; } catch (e: any) { HF.err = e?.message || String(e); }
  HF.name = f.name; HF.at = Date.now(); failed = new Set(); emit();
}
async function tick() {
  if (!handle || !S.ready || HF.busy) return;
  if (((await handle.queryPermission?.({ mode: 'read' })) ?? 'granted') !== 'granted') { if (HF.perm) { HF.perm = false; emit(); } return; }
  HF.perm = true;
  try { const f = await handle.getFile(); if (f.lastModified !== seenAt) { seenAt = f.lastModified; await load(f); } else if (HF.err === GONE) { HF.err = ''; } HF.at = Date.now(); }
  catch { if (HF.err !== GONE) { HF.err = GONE; emit(); } return; }
  if (HF.auto) await sendNew(true);
}
const GONE = 'файл не открывается: возможно, его переместили или переименовали. Выберите его заново';
/** Send every row that needs no decision. Only one window of the browser does it. */
export async function sendNew(auto = false): Promise<number> {
  if (HF.busy || HF.err || !navigator.onLine) return 0;
  const run = async () => {
    const L = checkRows(HF.rows).filter((c) => c.st === 'new' && !gone.has(rowKey(c.r)) && !(auto && failed.has(rowKey(c.r)))); if (!L.length || (auto && L.length > MANY)) return 0;
    HF.busy = true; emit(); const done: Req[] = [];
    try { for (const c of L) { const r = await sendRow(c, act); if (r) { done.push(r); gone.add(rowKey(c.r)); } else failed.add(rowKey(c.r)); } } finally { HF.busy = false; emit(); }
    if (done.length) toast(done.length === 1 ? 'Заявка ' + rno(done[0]) + ' из файла HR отправлена: ' + done[0].emp : 'Из файла HR отправлено заявок: ' + done.length, 6000);
    return done.length;
  };
  return navigator.locks ? navigator.locks.request('it-proc-hr', { ifAvailable: true }, (l) => (l ? run() : 0)) : run();
}
export async function connect(h: Handle) { handle = h; seenAt = -1; Object.assign(HF, { rows: [], err: '', auto: false, live: true, perm: true, name: h.name }); await keep(); await tick(); }
export async function pickFile() {
  let h: Handle; try { [h] = await (window as any).showOpenFilePicker({ types: [{ description: 'Excel', accept: { [XLSXM]: ['.xlsx'], 'text/csv': ['.csv'] } }] }); } catch { return; }
  await connect(h);
}
/** Browsers that cannot remember a file read it once. */
export async function readOnce(f: File) { handle = null; Object.assign(HF, { auto: false, live: false, perm: true }); await load(f); }
export async function allow() { if ((await handle?.requestPermission?.({ mode: 'read' })) === 'granted') await tick(); }
export async function setAuto(on: boolean) { HF.auto = on; emit(); if (handle) await keep(); if (on) await tick(); }
export async function forget() { handle = null; seenAt = -1; Object.assign(HF, { name: '', rows: [], err: '', auto: false, live: false, perm: true, at: 0 }); emit(); await idb('readwrite', (s) => s.delete(me())); }
/** Runs while a person who may hire has the application open. */
export function watchHr() {
  let on = true;
  if (who !== me()) {
    who = me(); handle = null; seenAt = -1; Object.assign(HF, { name: '', rows: [], err: '', auto: false, live: false, perm: true });
    idb<{ handle: Handle; auto: boolean }>('readonly', (s) => s.get(me())).then((x) => { if (!on || !x?.handle) return; handle = x.handle; Object.assign(HF, { auto: x.auto, live: true, name: x.handle.name }); emit(); tick(); });
  }
  const go = () => { if (!document.hidden) tick(); }, i = setInterval(tick, 30000); addEventListener('focus', go); document.addEventListener('visibilitychange', go);
  return () => { on = false; clearInterval(i); removeEventListener('focus', go); document.removeEventListener('visibilitychange', go); };
}

/* ---------- template ---------- */
const HEAD: [string, number][] = [['№', 6], ['ФИО', 34], ['Должность', 36], ['Подразделение', 28], ['Приказ', 14], ['Дата', 13], ['Дата выхода', 14], ['Грейд', 9], ['Особые примечания', 48]];
/** Lists of positions and departments are inside; the grade appears by itself when the position is chosen. */
export function hrTemplate(rows = 300): Blob {
  const X = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), T = (ref: string, v: string, s: number) => `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`, abc = 'ABCDEFGHI';
  const P = dictList('positions').sort((a, b) => a.localeCompare(b, 'ru')).map((p) => [p, suggest({ pos: p })?.g.id || '']), D = dictList('depts').sort((a, b) => a.localeCompare(b, 'ru')), G = S.grades, n = Math.max(P.length, D.length, G.length, 1), end = (k: number) => Math.max(2, k + 1);
  let sd = `<row r="1" ht="24" customHeight="1">${HEAD.map(([h], i) => T(abc[i] + '1', h, 1)).join('')}</row>`;
  for (let r = 2; r <= rows + 1; r++) sd += `<row r="${r}"><c r="A${r}" s="4" t="str"><f>IF(B${r}="","",ROW()-1)</f><v></v></c>${'BCDE'.split('').map((c) => `<c r="${c}${r}" s="2"/>`).join('')}<c r="F${r}" s="3"/><c r="G${r}" s="3"/><c r="H${r}" s="4" t="str"><f>IF(C${r}="","",IFERROR(VLOOKUP(C${r},'Справочник'!$A$2:$B$${end(P.length)},2,FALSE)&amp;"",""))</f><v></v></c><c r="I${r}" s="2"/></row>`;
  let ref = `<row r="1">${['Должность', 'Грейд', '', 'Подразделение', '', 'Код грейда', 'Название грейда'].map((h, i) => (h ? T(abc[i] + '1', h, 1) : '')).join('')}</row>`;
  for (let i = 0; i < n; i++) { const r = i + 2; ref += `<row r="${r}">${P[i] ? T('A' + r, P[i][0], 0) + (P[i][1] ? T('B' + r, P[i][1], 0) : '') : ''}${D[i] ? T('D' + r, D[i], 0) : ''}${G[i] ? T('F' + r, G[i].id, 0) + T('G' + r, G[i].name, 0) : ''}</row>`; }
  const list = (c: string, col: string, k: number, title: string, msg: string) => (k ? `<dataValidation type="list" errorStyle="warning" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="${title}" error="${msg}" sqref="${c}2:${c}${rows + 1}"><formula1>'Справочник'!$${col}$2:$${col}$${end(k)}</formula1></dataValidation>` : ''), date = (c: string) => `<dataValidation type="date" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="Дата" error="Введите дату, например 01.02.2027" sqref="${c}2:${c}${rows + 1}"><formula1>36526</formula1></dataValidation>`;
  const V = [list('C', 'A', P.length, 'Новая должность', 'Этой должности нет в справочнике. Оставить?'), list('D', 'D', D.length, 'Новое подразделение', 'Этого подразделения нет в справочнике. Оставить?'), date('F'), date('G'), list('H', 'F', G.length, 'Грейд', 'Такого грейда нет. Оставить?')].filter(Boolean);
  const H0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', z = new PizZip();
  z.file('[Content_Types].xml', H0 + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="${CT}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/></Types>`);
  z.file('_rels/.rels', H0 + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/workbook.xml', H0 + `<workbook xmlns="${NS}" xmlns:r="${RT}"><sheets><sheet name="Новые сотрудники" sheetId="1" r:id="rId1"/><sheet name="Справочник" sheetId="2" r:id="rId2"/></sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', H0 + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RT}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RT}/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="${RT}/styles" Target="styles.xml"/></Relationships>`);
  const side = (k: string) => `<${k} style="thin"><color rgb="FFD0D5E0"/></${k}>`, xf = (num: number, font: number, fill: number, b: number, al = '') => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ` applyAlignment="1">${al}</xf>` : '/>'}`;
  z.file('xl/styles.xml', H0 + `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B2340"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F3F8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">${xf(0, 0, 0, 0)}${xf(0, 1, 2, 1, '<alignment vertical="center"/>')}${xf(0, 0, 0, 1, '<alignment vertical="top" wrapText="1"/>')}${xf(14, 0, 0, 1, '<alignment horizontal="left" vertical="top"/>')}${xf(0, 0, 3, 1, '<alignment horizontal="center" vertical="top"/>')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  const sheet = (cols: number[], data: string, extra = '') => H0 + `<worksheet xmlns="${NS}"><sheetViews><sheetView workbookViewId="0"${extra ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData>${extra}</worksheet>`;
  z.file('xl/worksheets/sheet1.xml', sheet(HEAD.map(([, w]) => w), sd, `<dataValidations count="${V.length}">${V.join('')}</dataValidations>`)); z.file('xl/worksheets/sheet2.xml', sheet([40, 9, 3, 32, 3, 12, 34], ref));
  return z.generate({ type: 'blob', mimeType: XLSXM, compression: 'DEFLATE' });
}
/** What goes to the window before sending. */
export const brief = (c: Checked) => c.f.emp + ', ' + c.f.pos + ', выход ' + fd(c.f.due) + ', ' + (gradeOf(c.f.grade)?.id || '');
