// Files of documents and ways to hand them over. The site has no mail server: the file goes through an application of the person.
import { download, wordBlob } from './docs';
import { DOCX, tplBlob } from './templates';
import { makePdf } from './pdf';
import { S } from './store';
import { safeName, today } from './util';

export interface Sheet { t: string; no: string; tpl?: string; data?: () => object; to?: string; /** Tells sheets without a number apart. */ who?: string }
/** Between two documents in one file or print job. Understood by the browser, Word and pdf.ts. */
export const BREAK = '<p style="page-break-before:always;margin:0;font-size:1pt">&nbsp;</p>';
export const nameOf = (x: Sheet) => safeName([x.t, x.no || x.who].filter(Boolean).join(' '));
export const ownTpl = (x: Sheet) => !!(x.tpl && S.tpl[x.tpl]);
const PDF = 'application/pdf';
export const pdfFile = async (htmls: string[], name: string) => new File([await makePdf(htmls, name)], name + '.pdf', { type: PDF });
export const tplFile = (x: Sheet) => new File([tplBlob(x.tpl!, x.data?.() || {})], nameOf(x) + '.docx', { type: DOCX });
export const wordFile = (htmls: string[], name: string) => new File([wordBlob(htmls.join(BREAK))], name + '.docx', { type: DOCX });
export const save = (L: File[]) => L.forEach((f, i) => setTimeout(() => download(f.name, f, f.type), i * 300));
/** Name of one file with several documents. */
export const bundle = (L: Sheet[]) => (L.length === 1 ? nameOf(L[0]) : (new Set(L.map((x) => x.t)).size === 1 ? safeName(L[0].t) : 'Документы') + '_' + L.length + '_шт_' + today());

/** The system window with applications: Telegram, WhatsApp, mail. The file is attached by itself. */
export const canShare = (files: File[]) => { try { return !!navigator.canShare?.({ files }); } catch { return false; } };
export const mailto = (to: string, subject: string, body: string) => 'mailto:' + encodeURIComponent(to).replace(/%40/g, '@').replace(/%2C/gi, ',') + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body.replace(/\n/g, '\r\n'));
export const gmail = (to: string, subject: string, body: string) => 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
