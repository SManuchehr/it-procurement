// Supplier offers (КП): Excel template, reading filled files, scoring and recommendation.
import PizZip from 'pizzip';
import { d, org, rno, total } from './logic';
import { daysTo, esc, fd, isoDate as kpDate, money, norm } from './util';
import type { OldReq, StageData } from './model';

export const XLSXM = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const cur = () => (org().cur ? ' ' + esc(org().cur) : '');

export function kpNum(v: unknown): number {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').replace(/[\s\u00a0]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '').replace(/[^\d.\-]/g, '');
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}
export interface KpItem { n: string; m: string; q: number; p: number }
export const kpItems = (o: StageData): KpItem[] => { try { return JSON.parse(o.it || '[]'); } catch { return []; } };

type Cell = { v?: string | number; s?: number; n?: 1; f?: string };
export function kpTemplate(r: OldReq): Blob {
  const tz: StageData[] = d(r, 3).items || [], o = org(), rows: Cell[][] = [];
  const T = (v: unknown, s?: number): Cell => ({ v: (v ?? '') as string, s }), N = (v: unknown, s?: number): Cell => ({ v: Number(v) || 0, s, n: 1 }), F = (f: string, s?: number): Cell => ({ f, s });
  rows.push([T('Коммерческое предложение', 1)]);
  rows.push([T('для ' + o.name + ' по техническому заданию № ТЗ-' + rno(r))]);
  rows.push([T('Заполните жёлтые ячейки и отправьте файл обратно. Названия строк и столбцов не меняйте.')]);
  rows.push([]);
  for (const [l, h] of [['Поставщик', ''], ['ИНН', ''], ['Контактное лицо, телефон', ''], ['Дата КП', ''], ['КП действует до', 'дд.мм.гггг'], ['Срок поставки, дней', ''], ['Гарантия, мес.', ''], ['Условия оплаты', 'например: 100% после поставки'], ['Доставка', 'включена / не включена'], ['Цены с НДС', 'да / нет']])
    rows.push([T(l, 4), T('', 2), ...(h ? [T(h, 5)] : [])]);
  rows.push([]);
  const hr = rows.length + 1;
  rows.push(['№', 'Наименование', 'Требования (ТЗ)', 'Предлагаемая модель', 'Кол-во', 'Цена за ед.', 'Сумма'].map((v) => T(v, 3)));
  const L = tz.length ? tz : [{}, {}, {}];
  L.forEach((it, k) => { const rn = rows.length + 1; rows.push([N(k + 1, 4), tz.length ? T(it.name, 4) : T('', 2), T(it.spec || '', 4), T('', 2), tz.length ? N(it.qty || 1, 2) : T('', 2), T('', 2), F('E' + rn + '*F' + rn, 4)]); });
  const last = rows.length;
  rows.push([T('', 0), T('Итого', 3), T('', 0), T('', 0), T('', 0), T('', 0), F('SUM(G' + (hr + 1) + ':G' + last + ')', 3)]);
  const X = (v: unknown) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const sd = rows.map((rw, ri) => `<row r="${ri + 1}">${rw.map((c, ci) => {
    const ref = String.fromCharCode(65 + ci) + (ri + 1), st = c.s ? ` s="${c.s}"` : '';
    if (c.f) return `<c r="${ref}"${st}><f>${c.f}</f></c>`;
    if (c.n) return `<c r="${ref}"${st}><v>${c.v}</v></c>`;
    if (c.v === '') return `<c r="${ref}"${st}/>`;
    return `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${X(c.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const H0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const z = new PizZip();
  z.file('[Content_Types].xml', H0 + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
  z.file('_rels/.rels', H0 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + RT + '/officeDocument" Target="xl/workbook.xml"/></Relationships>');
  z.file('xl/workbook.xml', H0 + '<workbook xmlns="' + NS + '" xmlns:r="' + RT + '"><sheets><sheet name="КП" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="0" fullCalcOnLoad="1"/></workbook>');
  z.file('xl/_rels/workbook.xml.rels', H0 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + RT + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + RT + '/styles" Target="styles.xml"/></Relationships>');
  const bd = '<left style="thin"><color auto="1"/></left><right style="thin"><color auto="1"/></right><top style="thin"><color auto="1"/></top><bottom style="thin"><color auto="1"/></bottom><diagonal/>';
  z.file('xl/styles.xml', H0 + '<styleSheet xmlns="' + NS + '"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + bd + '</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
  z.file('xl/worksheets/sheet1.xml', H0 + '<worksheet xmlns="' + NS + '"><cols><col min="1" max="1" width="28" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/><col min="3" max="3" width="42" customWidth="1"/><col min="4" max="4" width="28" customWidth="1"/><col min="5" max="5" width="9" customWidth="1"/><col min="6" max="6" width="15" customWidth="1"/><col min="7" max="7" width="17" customWidth="1"/></cols><sheetData>' + sd + '</sheetData></worksheet>');
  return z.generate({ type: 'blob', mimeType: XLSXM });
}

/** Quoted cells may hold separators, quotes and line breaks. */
export function csvGrid(t: string): string[][] {
  const dl = [';', '\t', ','].sort((a, b) => t.split(b).length - t.split(a).length)[0], g: string[][] = [[]]; let c = '', q = false;
  const cell = () => { g[g.length - 1].push(c.trim()); c = ''; };
  for (let i = 0; i < t.length; i++) {
    const x = t[i];
    if (q) { if (x !== '"') c += x; else if (t[i + 1] === '"') { c += '"'; i++; } else q = false; }
    else if (x === '"' && !c.trim()) { q = true; c = ''; }
    else if (x === dl) cell(); else if (x === '\n') { cell(); g.push([]); } else if (x !== '\r') c += x;
  }
  cell(); return g;
}
/** Read a filled offer file (.xlsx, .docx, .csv) into a grid of text cells. */
export async function kpGrid(f: File): Promise<string[][]> {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') {
    // Excel on Windows saves CSV in the old encoding.
    const b = await f.arrayBuffer(), u = new TextDecoder().decode(b); return csvGrid(u.includes('\ufffd') ? new TextDecoder('windows-1251').decode(b) : u);
  }
  if (ext !== 'xlsx' && ext !== 'docx') throw new Error('нужен файл .xlsx, .docx или .csv' + (ext === 'xls' ? ' (сохраните его в Excel как .xlsx)' : ext === 'pdf' ? ' — PDF не читается, попросите КП по шаблону' : ''));
  const z = new PizZip(await f.arrayBuffer()), P = (t: string) => new DOMParser().parseFromString(t, 'application/xml');
  if (ext === 'docx') {
    const doc = P(z.file('word/document.xml')!.asText()), g: string[][] = [];
    for (const tr of Array.from(doc.getElementsByTagName('w:tr'))) g.push(Array.from(tr.getElementsByTagName('w:tc')).map((tc) => Array.from(tc.getElementsByTagName('w:t')).map((t) => t.textContent).join('').trim()));
    for (const pp of Array.from(doc.getElementsByTagName('w:p'))) {
      let q: Node | null = pp.parentNode, inT = false;
      while (q) { if (q.nodeName === 'w:tc') { inT = true; break; } q = q.parentNode; }
      if (inT) continue;
      const t = Array.from(pp.getElementsByTagName('w:t')).map((t) => t.textContent).join('').trim(), m = t.match(/^([^:]{2,40}):\s*(.+)$/);
      if (m) g.push([m[1].trim(), m[2].trim()]);
    }
    return g;
  }
  const sf = z.file('xl/sharedStrings.xml');
  const ss = sf ? Array.from(P(sf.asText()).getElementsByTagName('si')).map((si) => Array.from(si.getElementsByTagName('t')).map((t) => t.textContent).join('')) : [];
  const sh = z.file(/^xl\/worksheets\/sheet\d+\.xml$/).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))[0];
  if (!sh) throw new Error('в файле нет листов');
  const g: string[][] = [];
  for (const row of Array.from(P(sh.asText()).getElementsByTagName('row'))) {
    const ri = (+(row.getAttribute('r') || 0) || g.length + 1) - 1, cells: string[] = (g[ri] = []);
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      let ci = 0;
      for (const ch of (c.getAttribute('r') || '').replace(/\d+/g, '')) ci = ci * 26 + ch.charCodeAt(0) - 64;
      ci = ci ? ci - 1 : cells.length;
      const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
      cells[ci] = String(t === 's' ? (v ? ss[+(v.textContent || 0)] || '' : '') : t === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((x) => x.textContent).join('') : v ? v.textContent : '').trim();
    }
  }
  return Array.from(g, (rw) => Array.from(rw || [], (c) => c ?? ''));
}

/** Turn a grid into one offer row of stage 4. */
export function kpOffer(g: string[][], fname: string): StageData {
  const N = (c: unknown) => norm(String(c ?? '').replace(/[:*]+\s*$/, ''));
  const lab = (re: RegExp) => { for (const row of g) { const i = row.findIndex((c) => c && re.test(N(c))); if (i >= 0 && String(row[i + 1] ?? '').trim()) return String(row[i + 1]).trim(); } return ''; };
  let sup = lab(/^(поставщик|наименование поставщика|компания)/), warn = '';
  if (!sup) { sup = fname.replace(/\.[^.]+$/, ''); warn = 'не нашёл название поставщика, взял имя файла'; }
  const vRaw = lab(/^(кп действует|действует до|срок действия)/), vd = kpDate(vRaw);
  const dRaw = lab(/^срок постав/), wRaw = lab(/^гарант/);
  let days = kpNum(dRaw); if (/недел/.test(norm(dRaw))) days *= 7; else if (/мес/.test(norm(dRaw))) days *= 30;
  let war = kpNum(wRaw); if (/(год|лет)/.test(norm(wRaw)) && war < 10) war *= 12;
  const items: KpItem[] = []; let tot = 0;
  const h = g.findIndex((row) => row.some((c) => /наименован/.test(N(c))) && row.some((c) => /цена|стоимост/.test(N(c))));
  if (h >= 0) {
    const H = g[h].map(N), ix = (re: RegExp) => H.findIndex((c) => re.test(c)), cn = ix(/наименован/), cm = ix(/модел|предлага/), cq = ix(/кол/), cp = ix(/цена/), cs = H.findIndex((c) => /сумм|стоимост/.test(c) && !/цена/.test(c));
    for (let i = h + 1; i < g.length; i++) {
      const row = g[i] || [];
      if (!row.some((c) => String(c).trim())) break;
      if (row.some((c) => /^(итого|всего)/.test(N(c)))) { tot = kpNum(cs >= 0 ? row[cs] : row.filter((c) => String(c).trim()).pop()); break; }
      const name = String(row[cn] ?? '').trim(); if (!name) continue;
      const q = kpNum(row[cq]) || 1; let pr = cp >= 0 ? kpNum(row[cp]) : 0;
      const sm = (cs >= 0 ? kpNum(row[cs]) : 0) || q * pr; if (!pr && sm) pr = sm / q; if (!sm) continue;
      items.push({ n: name, m: cm >= 0 ? String(row[cm] ?? '').trim() : '', q, p: pr });
    }
  }
  const sum = items.reduce((s, i) => s + i.q * i.p, 0) || tot || kpNum(lab(/^(итого|всего|сумма)/));
  if (!sum) throw new Error('не нашёл цены. Попросите поставщика заполнить шаблон КП');
  const note = [items.map((i) => i.m).filter(Boolean).join(', '), lab(/^доставка/) && 'доставка: ' + lab(/^доставка/), lab(/^(цены с ндс|ндс)/) && 'НДС: ' + lab(/^(цены с ндс|ндс)/), lab(/^инн/) && 'ИНН ' + lab(/^инн/), lab(/^контакт/)].filter(Boolean).join('; ');
  return { sup, sum: String(Math.round(sum * 100) / 100), days: days ? String(days) : '', war: war ? String(war) : '', pay: lab(/^(условия оплаты|оплата)/), valid: vd ? fd(vd) : vRaw, note, it: items.length ? JSON.stringify(items) : '', file: fname, warn };
}

export interface Scored { sup: string; file?: string; sum: number; days: number; war: number; its: KpItem[]; flags: string[]; bad?: boolean; sp?: number; sd?: number; sw?: number; score: number; [k: string]: any }
export interface Analysis { L: Scored[]; best: Scored | null; text: string }

/** Score offers: price 60, delivery 20, warranty 20; expired or incomplete offers are flagged. */
export function kpAnalyze(r: OldReq, offers?: StageData[]): Analysis {
  const tz: StageData[] = d(r, 3).items || [], est = total(tz), need = tz.reduce((s, i) => s + (Number(i.qty) || 1), 0);
  const L: Scored[] = (offers || []).filter((o) => o.sup && kpNum(o.sum) > 0).map((o) => {
    const sum = kpNum(o.sum), days = kpNum(o.days), war = kpNum(o.war), its = kpItems(o), vd = kpDate(o.valid), flags: string[] = [];
    if (vd && (daysTo(vd) as number) < 0) flags.push('КП просрочено (' + fd(vd) + ')');
    if (its.length && tz.length) { const got = its.reduce((s, i) => s + (kpNum(i.q) || 0), 0); if (its.length < tz.length || got < need) flags.push('не все позиции ТЗ'); }
    if (est && sum > est * 1.1) flags.push('дороже оценки ТЗ на ' + Math.round((sum / est - 1) * 100) + '%');
    if (!days) flags.push('не указан срок');
    if (!war) flags.push('не указана гарантия');
    return Object.assign({}, o, { sum, days, war, its, flags, score: 0 }) as Scored;
  });
  if (!L.length) return { L, best: null, text: '' };
  const mxP = Math.max(0, ...L.map((o) => o.its.length));
  for (const o of L) if (o.its.length && o.its.length < mxP && !o.flags.includes('не все позиции ТЗ')) o.flags.push('не все позиции (меньше, чем у других)');
  for (const o of L) o.bad = o.flags.some((f) => /просроч|не все/.test(f));
  const G = L.some((o) => !o.bad) ? L.filter((o) => !o.bad) : L;
  const minS = Math.min(...G.map((o) => o.sum)), Dd = G.filter((o) => o.days).map((o) => o.days), minD = Dd.length ? Math.min(...Dd) : 0, maxW = Math.max(0, ...G.map((o) => o.war));
  for (const o of L) {
    o.sp = Math.min(60, (minS / o.sum) * 60);
    o.sd = o.days && minD ? Math.min(20, (minD / o.days) * 20) : 0;
    o.sw = o.war && maxW ? Math.min(20, (o.war / maxW) * 20) : 0;
    o.score = Math.max(0, Math.round(o.sp + o.sd + o.sw) - (o.bad ? 15 : 0));
  }
  L.sort((a, b) => b.score - a.score || a.sum - b.sum);
  const best = L.find((o) => !o.bad) || L[0], rest = G.filter((o) => o !== best), pc = (v: number) => (v * 100).toFixed(1).replace('.', ',') + '%', parts: string[] = [];
  if (best.sum <= minS) { const nx = rest.length ? Math.min(...rest.map((o) => o.sum)) : 0; parts.push('самая низкая цена — ' + money(best.sum) + cur() + (nx > best.sum ? ', на ' + pc(1 - best.sum / nx) + ' дешевле следующего предложения' : '')); }
  else parts.push('цена ' + money(best.sum) + cur() + ' (дороже минимальной на ' + pc(best.sum / minS - 1) + ', но лучше по сроку или гарантии)');
  if (best.days) parts.push('срок поставки ' + best.days + ' дн.' + (best.days === minD && rest.length ? ' — самый короткий' : ''));
  if (best.war) parts.push('гарантия ' + best.war + ' мес.' + (best.war === maxW && rest.length ? ' — самая длинная' : ''));
  const text = 'Рекомендуется «' + best.sup + '» — ' + best.score + ' баллов из 100: ' + parts.join('; ') + '. Сравнено предложений: ' + L.length + (rest.length ? ', следующее — «' + rest[0].sup + '» (' + rest[0].score + ' баллов)' : '') + '.' + (G.length < L.length ? ' Не учтены при сравнении цен (просрочены или неполные): ' + L.filter((o) => o.bad).map((o) => '«' + o.sup + '»').join(', ') + '.' : '') + ' Критерии: цена 60%, срок поставки 20%, гарантия 20%.' + (best.flags.length ? ' Обратить внимание: ' + best.flags.join(', ') + '.' : '');
  return { L, best, text };
}

/** Per-position unit prices across offers (HTML table, used on screen and in the document). */
export function kpPosTable(r: OldReq, A: Analysis): string {
  const W = A.L.filter((o) => o.its.length); if (!W.length) return '';
  const tz: StageData[] = d(r, 3).items || [], names: string[] = tz.map((i) => i.name), hit = (a: string, b: string) => { a = norm(a); b = norm(b); return a === b || a.includes(b) || b.includes(a); };
  for (const o of W) for (const i of o.its) if (!names.some((n) => hit(n, i.n))) names.push(i.n);
  const find = (o: Scored, nm: string) => o.its.find((i) => norm(i.n) === norm(nm)) || o.its.find((i) => hit(i.n, nm)) || null;
  return `<p>Цены за единицу по позициям:</p><table><tr><th>Позиция</th>${W.map((o) => `<th class="r">${esc(o.sup)}</th>`).join('')}</tr>${names.map((nm) => {
    const v = W.map((o) => find(o, nm)), ps = v.filter(Boolean).map((i) => kpNum(i!.p)), mn = ps.length ? Math.min(...ps) : 0;
    return `<tr><td>${esc(nm)}</td>${v.map((i) => (i ? `<td class="r${kpNum(i.p) === mn && W.length > 1 ? ' b' : ''}">${money(i.p)}${i.m ? `<br><small>${esc(i.m)}</small>` : ''}</td>` : '<td class="r">нет</td>')).join('')}</tr>`;
  }).join('')}</table>`;
}
