// Excel list of all equipment with the person it is assigned to: one unit per row, ready for filters.
import PizZip from 'pizzip';
import { XLSXM } from './kp';
import { isHeld, personByName } from './logic';
import { OFF, type Asset } from './model';

const COLS: [string, number][] = [['№', 6], ['Сотрудник', 34], ['Должность', 32], ['Подразделение', 30], ['Инв. номер', 14], ['Тип', 18], ['Производитель', 16], ['Модель', 30], ['Параметры', 44], ['Серийный номер', 22], ['Состояние', 12], ['Статус', 16], ['С какой даты', 14]];
export const NOBODY = 'Не закреплено';

/** Assigned units by name, then the ones nobody holds; written-off and sample units are left out. */
export function holdRows(all: Asset[]): string[][] {
  const C = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return all.filter((a) => !a.sample && a.status !== OFF).sort((a, b) => Number(isHeld(b)) - Number(isHeld(a)) || (isHeld(a) ? C.compare(a.holder, b.holder) : 0) || C.compare(a.inv, b.inv))
    .map((a, i) => {
      const h = isHeld(a), p = h ? personByName(a.holder) : undefined;
      return [String(i + 1), h ? a.holder : NOBODY, h ? a.pos || p?.pos || '' : '', h ? a.dept || p?.dept || '' : '', a.inv, a.type || a.name || '', a.vendor || '', a.model || '', a.params || '', a.sn || '', a.cond || '', a.status, h ? a.since || '' : ''];
    });
}

export function holdXlsx(all: Asset[]): Blob {
  const rows = holdRows(all), abc = 'ABCDEFGHIJKLM', end = rows.length + 1;
  const X = (v: string) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const cell = (v: string, ref: string, c: number) => {
    if (!c) return `<c r="${ref}" s="2"><v>${v}</v></c>`;
    // Excel counts days from 30.12.1899: a real date sorts and filters by year and month.
    if (c === COLS.length - 1 && /^\d{4}-\d\d-\d\d$/.test(v)) return `<c r="${ref}" s="3"><v>${Math.round(Date.parse(v + 'T00:00:00Z') / 864e5) + 25569}</v></c>`;
    return v ? `<c r="${ref}" s="2" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>` : `<c r="${ref}" s="2"/>`;
  };
  const data = `<row r="1" ht="24" customHeight="1">${COLS.map(([h], i) => `<c r="${abc[i]}1" s="1" t="inlineStr"><is><t>${h}</t></is></c>`).join('')}</row>` + rows.map((r, j) => `<row r="${j + 2}">${r.map((v, i) => cell(v, abc[i] + (j + 2), i)).join('')}</row>`).join('');
  const H0 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006/relationships', CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', z = new PizZip();
  z.file('[Content_Types].xml', H0 + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}styles+xml"/></Types>`);
  z.file('_rels/.rels', H0 + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${RT}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file('xl/workbook.xml', H0 + `<workbook xmlns="${NS}" xmlns:r="${RT}"><sheets><sheet name="Оборудование" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'Оборудование'!$A$1:$M$${end}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">'Оборудование'!$1:$1</definedName></definedNames></workbook>`);
  z.file('xl/_rels/workbook.xml.rels', H0 + `<Relationships xmlns="${PR}"><Relationship Id="rId1" Type="${RT}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RT}/styles" Target="styles.xml"/></Relationships>`);
  const side = (k: string) => `<${k} style="thin"><color rgb="FFD0D5E0"/></${k}>`, xf = (num: number, font: number, fill: number, al: string) => `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${al}/></xf>`;
  z.file('xl/styles.xml', H0 + `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1B2340"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map(side).join('')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(0, 1, 2, 'vertical="center"')}${xf(0, 0, 0, 'horizontal="left" vertical="top" wrapText="1"')}${xf(14, 0, 0, 'horizontal="left" vertical="top"')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
  z.file('xl/worksheets/sheet1.xml', H0 + `<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView tabSelected="1" workbookViewId="0"><pane xSplit="2" ySplit="1" topLeftCell="C2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>${COLS.map(([, w], i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${data}</sheetData><autoFilter ref="A1:M${end}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`);
  return z.generate({ type: 'blob', mimeType: XLSXM, compression: 'DEFLATE' });
}
