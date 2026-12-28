// Inventory label: QR code with the NT mark, the picture of the label, printing and one PDF for many labels.
// Everything is measured in dots of the printer, so every module of the code is a whole number of dots and stays sharp.
import qrcode from 'qrcode-generator';
import { assetUrl, catOf } from './invno';
import { LOGO_PATHS } from './logo';
import { aName, type Asset } from './model';
import { esc } from './util';

export interface LabelOpt { w: number; h: number; dpi: 203 | 300; name: boolean; cat: boolean; copies: number; /** Label printer, or an ordinary printer with A4 paper. */ paper: 'roll' | 'a4' }
export const SIZES: [number, number][] = [[40, 30], [50, 30], [50, 50], [60, 40]];
export const LABEL0: LabelOpt = { w: 40, h: 30, dpi: 203, name: false, cat: false, copies: 1, paper: 'roll' };
export const BRAND = 'NAVTECH';
export const sizeErr = (o: LabelOpt) => (o.w >= 20 && o.w <= 150 && o.h >= 20 && o.h <= 150 ? '' : 'Размер этикетки: от 20 до 150 мм');

/** QR code of level H. The host and the number go in the compact alphabet (host names ignore case), which makes the modules larger. asIs: the address letter for letter, for links that open another application. */
export function qr(url: string, asIs = false): boolean[][] {
  const q = qrcode(0, 'H'), m = /^(https?:\/\/[^/]+\/)(.*?)([A-Z0-9-]*)$/.exec(url), head = m?.[1].toUpperCase() || '';
  if (!asIs && m && /^[0-9A-Z $%*+\-./:]+$/.test(head)) { q.addData(head, 'Alphanumeric'); if (m[2]) q.addData(m[2], 'Byte'); if (m[3]) q.addData(m[3], 'Alphanumeric'); } else q.addData(url, 'Byte');
  q.make(); const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}
/** White field for the mark in the centre, in modules: about 11% of the code, level H restores up to 30%. */
export const MARK = { w: 17, h: 11 }, QUIET = 4;

/** Dots per mm. An ordinary printer is about 600 dpi: finer steps let the code fill the label instead of falling to the next whole dot of a label printer. */
const dots = (o: LabelOpt) => (o.paper === 'a4' ? 24 : o.dpi === 203 ? 8 : o.dpi / 25.4);
/** Places on the label, in dots. */
export function layout(n: number, o: LabelOpt, extra: number) {
  const d = dots(o), mm = (x: number) => Math.round(x * d), cl = (x: number, a: number, b: number) => mm(Math.min(b, Math.max(a, x)));
  const W = Math.round(o.w * d), H = Math.round(o.h * d), pad = mm(1), title = cl(o.h * 0.085, 2.2, 5), num = cl(o.h * 0.085, 2.4, 5), small = cl(o.h * 0.07, 1.9, 3.6), gap = mm(0.4);
  const text = title + num + extra * (small + gap), mod = Math.max(1, Math.floor(Math.min(H - 2 * pad - text, W) / (n + 2 * QUIET)));
  const side = (n + 2 * QUIET) * mod, top = Math.max(0, Math.floor((H - text - side) / 2));
  return { d, W, H, pad, title, num, small, gap, mod, side, top, x: Math.floor((W - side) / 2), y: top + title, /** Size of a module in mm. */ mmMod: mod / d };
}
/** Phones read a printed code with confidence from this size of a module, mm. */
export const FINE = 0.33;

export function drawLabel(a: Asset, o: LabelOpt): { canvas: HTMLCanvasElement; mmMod: number } {
  const M = qr(assetUrl(a.inv)), n = M.length, extra = [o.name && aName(a), o.cat && catOf(a.type || a.name).name].filter(Boolean) as string[], g = layout(n, o, extra.length), PX = o.paper === 'a4' ? 1 : 3; // pixels per dot: letters are smoother, lines of the code still fall on whole dots
  const canvas = document.createElement('canvas'); canvas.width = g.W * PX; canvas.height = g.H * PX;
  const c = canvas.getContext('2d', { willReadFrequently: true })!; c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#000'; c.scale(PX, PX);
  const line = (t: string, y: number, h: number, wide = false) => {
    const max = g.W - 2 * g.pad, font = (s: number) => { c.font = `700 ${s}px Arial, "Liberation Sans", sans-serif`; }; let s = h; c.textAlign = 'center'; c.textBaseline = 'middle'; if ('letterSpacing' in c) (c as any).letterSpacing = wide ? h * 0.12 + 'px' : '0px';
    font(s); while (s > h * 0.62 && c.measureText(t).width > max) font(--s); while (t.length > 4 && c.measureText(t).width > max) t = t.replace(/…$/, '').slice(0, -1) + '…';
    c.fillText(t, g.W / 2, y + h / 2);
  };
  line(BRAND, g.top, g.title, true);
  const x0 = g.x + QUIET * g.mod, y0 = g.y + QUIET * g.mod;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (M[r][k]) c.fillRect(x0 + k * g.mod, y0 + r * g.mod, g.mod, g.mod);
  const mx = x0 + ((n - MARK.w) / 2) * g.mod, my = y0 + ((n - MARK.h) / 2) * g.mod, k = Math.min(((MARK.w - 1) * g.mod) / 305, ((MARK.h - 1) * g.mod) / 175);
  c.fillStyle = '#fff'; c.fillRect(mx, my, MARK.w * g.mod, MARK.h * g.mod); c.fillStyle = '#000';
  c.save(); c.translate(mx + (MARK.w * g.mod - 305 * k) / 2, my + (MARK.h * g.mod - 175 * k) / 2); c.scale(k, k); for (const p of LOGO_PATHS) c.fill(new Path2D(p)); c.restore();
  let y = g.y + g.side; line(a.inv, y, g.num); y += g.num; for (const t of extra) { y += g.gap; line(t, y, g.small); y += g.small; }
  // Only black and white: a thermal head has no greys and would turn them into dirt.
  const im = c.getImageData(0, 0, canvas.width, canvas.height), p = im.data; for (let i = 0; i < p.length; i += 4) { const v = p[i] < 140 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = 255; } c.putImageData(im, 0, 0);
  return { canvas, mmMod: g.mmMod };
}

/** Where the labels lie on the pages: one per page of a roll, or a grid on A4. Neighbours share the line to cut along. */
const EDGE = 8, ROOM = { w: 210 - 2 * EDGE, h: 297 - 2 * EDGE };
export function pages(count: number, o: LabelOpt): { w: number; h: number; at: [number, number][]; per: number } {
  if (o.paper === 'roll') return { w: o.w, h: o.h, at: [[0, 0]], per: 1 };
  const nx = Math.max(1, Math.floor(ROOM.w / o.w)), ny = Math.max(1, Math.floor(ROOM.h / o.h));
  return { w: 210, h: 297, per: nx * ny, at: Array.from({ length: Math.min(count, nx * ny) }, (_, i) => [EDGE + (i % nx) * o.w, EDGE + Math.floor(i / nx) * o.h]) };
}
/** The size with the largest code at which all these labels fit on one A4 sheet; null when there are too many. */
export function oneSheet(count: number, o: LabelOpt, extra: number): { w: number; h: number } | null {
  let best: { w: number; h: number } | null = null, top = 0; const half = (x: number, max: number) => Math.min(max, Math.floor(x * 2) / 2);
  for (let nx = 1; nx <= ROOM.w / 20; nx++) { const w = half(ROOM.w / nx, 60), h = half(ROOM.h / Math.ceil(count / nx), 40); if (w < 20 || h < 20) continue; const m = layout(41, { ...o, paper: 'a4', w, h }, extra).mmMod + w * h * 1e-6; if (m > top) { top = m; best = { w, h }; } }
  return best;
}

/* ---------- PDF ---------- */
export interface Bits { w: number; h: number; data: Uint8Array }
export function toBits(cv: HTMLCanvasElement): Bits {
  const { width: w, height: h } = cv, p = cv.getContext('2d')!.getImageData(0, 0, w, h).data, row = Math.ceil(w / 8), data = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4] > 127) data[y * row + (x >> 3)] |= 128 >> (x & 7);
  return { w, h, data };
}
async function deflate(d: Uint8Array): Promise<Uint8Array | null> {
  try { return new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); } catch { return null; }
}
/** One file with all labels, true size. The viewer is asked not to scale the pages when printing. */
export async function labelsPdf(imgs: Bits[], o: LabelOpt): Promise<Uint8Array> {
  const enc = new TextEncoder(), out: Uint8Array[] = [], at: number[] = []; let len = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); len += b.length; }, obj = (n: number, ...x: (string | Uint8Array)[]) => { at[n] = len; put(n + ' 0 obj\n'); x.forEach(put); put('\nendobj\n'); };
  const order = imgs.flatMap((_, i) => Array.from({ length: o.copies }, () => i)), P = pages(order.length, o), count = Math.ceil(order.length / P.per), pt = (x: number) => ((x * 72) / 25.4).toFixed(3), I = (i: number) => 3 + i, G = (i: number) => 3 + imgs.length + i * 2;
  put('%PDF-1.7\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>');
  obj(2, `<</Type/Pages/Count ${count}/Kids[${Array.from({ length: count }, (_, i) => G(i) + ' 0 R').join(' ')}]>>`);
  for (let i = 0; i < imgs.length; i++) { const z = await deflate(imgs[i].data), b = z || imgs[i].data; obj(I(i), `<</Type/XObject/Subtype/Image/Width ${imgs[i].w}/Height ${imgs[i].h}/ColorSpace/DeviceGray/BitsPerComponent 1${z ? '/Filter/FlateDecode' : ''}/Length ${b.length}>>stream\n`, b, '\nendstream'); }
  for (let i = 0; i < count; i++) {
    const L = order.slice(i * P.per, (i + 1) * P.per), s = L.map((k, j) => { const [x, y] = P.at[j], b = pt(P.h - y - o.h); return `q ${pt(o.w)} 0 0 ${pt(o.h)} ${pt(x)} ${b} cm /I${k} Do Q` + (o.paper === 'a4' ? ` 0.8 G 0.25 w ${pt(x)} ${b} ${pt(o.w)} ${pt(o.h)} re S` : ''); }).join('\n');
    obj(G(i), `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pt(P.w)} ${pt(P.h)}]/Contents ${G(i) + 1} 0 R/Resources<</XObject<<${[...new Set(L)].map((k) => `/I${k} ${I(k)} 0 R`).join('')}>>>>>>`);
    obj(G(i) + 1, `<</Length ${enc.encode(s).length}>>stream\n${s}\nendstream`);
  }
  const start = len, n = at.length; put(`xref\n0 ${n}\n0000000000 65535 f \n${at.slice(1).map((x) => String(x).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${n}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  const all = new Uint8Array(len); let k = 0; for (const b of out) { all.set(b, k); k += b.length; } return all;
}

/* ---------- printing ---------- */
export function printHtml(src: string[], o: LabelOpt, title: string): string {
  const order = src.flatMap((s) => Array.from({ length: o.copies }, () => s)), P = pages(order.length, o), S: string[] = [];
  for (let i = 0; i < order.length; i += P.per) S.push(`<section>${order.slice(i, i + P.per).map((s, j) => `<img src="${s}" style="left:${P.at[j][0]}mm;top:${P.at[j][1]}mm">`).join('')}</section>`);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:${P.w}mm ${P.h}mm;margin:0}*{margin:0;padding:0}section{position:relative;width:${P.w}mm;height:${P.h - 0.05}mm;overflow:hidden;break-after:page}section:last-child{break-after:auto}img{position:absolute;width:${o.w}mm;height:${o.h}mm;image-rendering:pixelated;${o.paper === 'a4' ? 'outline:.1mm solid #ccc' : ''}}</style></head><body>${S.join('')}</body></html>`;
}
/** The ordinary print window of the browser, where the printer is chosen. */
export function printLabels(html: string) {
  document.getElementById('lblprint')?.remove(); const f = document.createElement('iframe'); f.id = 'lblprint'; f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
  f.onload = async () => { const w = f.contentWindow!; await Promise.all([...w.document.images].map((i) => i.decode().catch(() => {}))); w.focus(); w.print(); };
  f.srcdoc = html; document.body.append(f);
}
