// PDF of the printed documents: real text, A4, the same look as on the sheet. The library and the font are loaded on first use.
import { LOGO_B64 } from './logo';

interface El { tag: string; cls: string[]; span: number; brk: boolean; src: string; kids: (El | string)[] }
const VOID = ['br', 'img', 'hr'], BLOCK = ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'table', 'ul', 'ol', 'li'];
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const text = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m)).replace(/✔/g, '√').replace(/[ \t\r\n]+/g, ' ').replace(/№ /g, '№\u00a0');

/** The documents are simple and always well formed: they are made by this application or serialised by the browser. */
export function parse(html: string): El {
  const el = (tag: string, a = ''): El => ({ tag, cls: (/class="([^"]*)"/.exec(a)?.[1] || '').split(/\s+/), span: Number(/colspan="(\d+)"/.exec(a)?.[1]) || 1, brk: /page-break-before:\s*always|break-before:\s*page/.test(a), src: /src="([^"]*)"/.exec(a)?.[1] || '', kids: [] });
  const root = el('div'), up = [root];
  for (const m of html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|[^>"])*)>|([^<]+)/gi)) {
    const top = up[up.length - 1], tag = (m[2] || '').toLowerCase();
    if (m[4] !== undefined) top.kids.push(text(m[4]));
    else if (m[1]) { const i = up.map((x) => x.tag).lastIndexOf(tag); if (i > 0) up.length = i; }
    else { const e = el(tag, m[3]); top.kids.push(e); if (!VOID.includes(tag)) up.push(e); }
  }
  return root;
}

type Node = any; // content of pdfmake
const WIDE = 481; // width of the text on A4, pt
const isBlock = (k: El | string): boolean => typeof k !== 'string' && (BLOCK.includes(k.tag) || k.brk || k.kids.some(isBlock));
const plain = (k: El | string): string => (typeof k === 'string' ? k : k.tag === 'br' ? '\n' : k.kids.map(plain).join(''));
function runs(L: (El | string)[], bold = false): Node[] {
  return L.flatMap((k) => (typeof k === 'string' ? [{ text: k, bold }] : k.tag === 'br' ? ['\n'] : k.tag === 'u' ? [{ text: runs(k.kids, bold), decoration: 'underline' }] : runs(k.kids, bold || k.tag === 'b' || k.tag === 'strong' || k.cls.includes('mk'))));
}
/** Numbers of units and serial numbers stay in one piece. */
const code = (s: string) => /^[A-Z\d]+(-[A-Z\d]+)+$/.test(s.trim());
/** About how wide a word is, in shares of the letter size; a little more than it really is. */
const wide = (s: string) => [...s].reduce((n, c) => n + (/[A-ZА-ЯЁҒҲҶӮӢҚшщжмюфыwm]/.test(c) ? 0.76 : /[\s.,:;/|il-]/.test(c) ? 0.36 : 0.55), 0);
function table(t: El): Node {
  const rows: El[] = [], walk = (e: El) => e.kids.forEach((k) => { if (typeof k !== 'string') { if (k.tag === 'tr') rows.push(k); else walk(k); } }); walk(t);
  const kv = t.cls.includes('kv'), sg = t.cls.includes('sg'), cells = (r: El) => r.kids.filter((k): k is El => typeof k !== 'string' && (k.tag === 'td' || k.tag === 'th'));
  const n = Math.max(1, ...rows.map((r) => cells(r).reduce((s, c) => s + c.span, 0))), word = Array(n).fill(0), long = Array(n).fill(0);
  for (const r of rows) { let i = 0; for (const c of cells(r)) { if (c.span === 1) { const s = plain(c); word[i] = Math.max(word[i], ...(c.cls.includes('r') || code(s) ? s.split('\n') : s.split(/\s+|(?<=\/)|(?<=-)(?=\p{L})/u)).map(wide)); long[i] = Math.max(long[i], s.length); } i += c.span; } }
  // A wide table gets smaller letters instead of running over the edge of the paper.
  const size = Math.max(6, Math.min(11, Math.floor(((WIDE - 11 * n) / word.reduce((s, w) => s + w, 0.01)) * 2) / 2)), star = long.indexOf(Math.max(...long));
  const body = rows.map((r) => { const R = cells(r).flatMap((c) => [{ ...(sg ? { border: [false, false, false, false] } : {}), ...cell(c), ...(c.span > 1 ? { colSpan: c.span } : {}), ...(c.tag === 'th' ? { fillColor: '#eeeeee' } : {}) }, ...Array(c.span - 1).fill({})]); while (R.length < n) R.push({ text: '' }); return R; });
  const out = { fontSize: sg ? 11 : size, margin: [0, 4, 0, 10], table: { body, dontBreakRows: true, headerRows: rows[0] && cells(rows[0]).every((c) => c.tag === 'th') && rows.length > 1 ? 1 : 0, widths: kv && n === 2 ? ['38%', '*'] : sg && n === 3 ? ['*', '32%', '*'] : long.map((_, i) => (i === star ? '*' : 'auto')) },
    layout: sg ? { hLineWidth: () => 0.75, vLineWidth: () => 0, paddingTop: () => 16, paddingBottom: () => 0, paddingLeft: () => 4, paddingRight: () => 4 } : { hLineWidth: () => 0.75, vLineWidth: () => 0.75, paddingTop: () => 3, paddingBottom: () => 3, paddingLeft: () => 5, paddingRight: () => 5 } };
  return sg ? { unbreakable: true, stack: [out] } : out;
}
function cell(c: El): Node {
  const st = { bold: c.tag === 'th' || c.cls.includes('b'), ...(c.cls.includes('r') ? { alignment: 'right', noWrap: true } : code(plain(c)) ? { noWrap: true } : {}), ...(c.cls.includes('ln') ? { border: [false, false, false, true] } : {}) };
  return c.kids.some(isBlock) ? { stack: blocks(c.kids), ...st } : { text: runs(c.kids, st.bold), ...st };
}
function blocks(L: (El | string)[]): Node[] {
  const out: Node[] = []; let line: (El | string)[] = [], brk = false;
  const put = (x: Node) => { out.push(brk ? { ...x, pageBreak: 'before' } : x); brk = false; };
  const flush = () => { if (line.some((k) => plain(k).trim())) put({ text: runs(line), margin: [0, 0, 0, 6] }); line = []; };
  for (const k of L) {
    if (typeof k === 'string' || !isBlock(k)) { if (typeof k !== 'string' && k.tag === 'img') { flush(); put(img(k)); } else line.push(k); continue; }
    flush(); if (k.brk) { brk = true; if (!plain(k).trim()) continue; }
    if (k.tag === 'table') { put(table(k)); continue; }
    const pic = k.kids.find((z): z is El => typeof z !== 'string' && z.tag === 'img'); if (pic) put(img(pic));
    if (k.kids.some(isBlock)) { blocks(k.kids).forEach(put); continue; }
    if (pic && !plain(k).trim()) continue;
    const h = /^h\d$/.test(k.tag), dn = k.cls.includes('dn'), o = k.cls.includes('org');
    put({ text: runs(k.kids, h || k.cls.includes('b')), fontSize: h ? 14 : o ? 10 : 12, alignment: h || dn ? 'center' : 'left', margin: h ? [0, 10, 0, 2] : [0, 0, 0, o ? 14 : dn ? 12 : k.tag === 'div' ? 0 : 6] });
  }
  flush(); return out;
}
const img = (e: El): Node => (e.src.endsWith(LOGO_B64) ? { image: 'logo', width: 58, margin: [0, 0, 0, 5] } : { text: '' });
/** Every document starts on a new page. */
export const pdfContent = (htmls: string[]): Node[] => htmls.flatMap((h, i) => blocks(parse(h).kids).map((b, j) => (i && !j ? { ...b, pageBreak: 'before' } : b)));
export const pdfDef = (htmls: string[], title: string) => ({ info: { title }, pageSize: 'A4', pageMargins: [71, 57, 43, 57], defaultStyle: { font: 'Tinos', fontSize: 12, lineHeight: 1.05 }, images: { logo: 'data:image/png;base64,' + LOGO_B64 }, content: pdfContent(htmls) });

export async function makePdf(htmls: string[], title: string): Promise<Blob> {
  const [lib, a, b] = await Promise.all([import('pdfmake/build/pdfmake.min.js'), import('@expo-google-fonts/tinos/400Regular/Tinos_400Regular.ttf?url'), import('@expo-google-fonts/tinos/700Bold/Tinos_700Bold.ttf?url')]);
  const at = (u: string) => new URL(u, location.href.split('#')[0]).href, n = at(a.default), s = at(b.default);
  return make(lib.default, { Tinos: { normal: n, bold: s, italics: n, bolditalics: s } }).createPdf(pdfDef(htmls, title)).getBlob();
}
const make = <L extends { setFonts: (f: object) => void }>(lib: L, fonts: object): L => { lib.setFonts(fonts); return lib; };
