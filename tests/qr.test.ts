// The QR code is read back by an independent decoder: with the mark in the centre, small, turned, dirty and damaged.
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, expect, test } from 'vitest';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { FINE, LABEL0, labelsPdf, layout, MARK, oneSheet, pages, printHtml, qr, QUIET, SIZES } from '../src/lib/label';
import { assetUrl, findUnit } from '../src/lib/invno';
import { S } from '../src/lib/store';

const INV = 'NT-MON-2026-0085';
beforeAll(async () => { await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')).buffer as ArrayBuffer }, fireImmediately: true }); });
beforeEach(() => { S.org.site = 'https://smanuchehr.github.io/it-procurement/'; });
/** Picture as a phone would see it: px pixels per module, turned by deg, with noise. */
async function shot(M: boolean[][], px: number, deg = 0, noise = 0, hurt: (r: number, c: number) => boolean | undefined = () => undefined) {
  const n = M.length, N = n + 2 * QUIET, side = Math.ceil(N * px * 1.5), d = new Uint8ClampedArray(side * side * 4), a = (deg * Math.PI) / 180, m0 = (n - MARK.w) / 2, m1 = (n - MARK.h) / 2; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const u = x - side / 2, v = y - side / 2, c = Math.floor((u * Math.cos(a) + v * Math.sin(a)) / px + n / 2), r = Math.floor((v * Math.cos(a) - u * Math.sin(a)) / px + n / 2); let dark = r >= 0 && c >= 0 && r < n && c < n && M[r][c];
    if (r >= m1 && r < m1 + MARK.h && c >= m0 && c < m0 + MARK.w) dark = r > m1 && r < m1 + MARK.h - 1 && c > m0 && c < m0 + MARK.w - 1 && (r + c) % 3 > 0; // something like the letters
    dark = hurt(r, c) ?? dark; const g = Math.max(0, Math.min(255, (dark ? 40 : 225) + (rnd() - 0.5) * noise)), i = (y * side + x) * 4; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
  }
  return (await readBarcodes({ data: d, width: side, height: side } as ImageData, { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: true }))[0]?.text;
}
const same = (t?: string) => t && t.replace(/^HTTPS:\/\/[^/]+/, (x) => x.toLowerCase());

test('код с логотипом читается: разный масштаб, поворот, шум', async () => {
  const url = assetUrl(INV), M = qr(url); expect(url).toBe('https://smanuchehr.github.io/it-procurement/#a-' + INV); expect(M.length).toBeLessThanOrEqual(41);
  for (const [px, deg, noise] of [[4, 0, 0], [3, 0, 60], [6, 12, 60], [5, 45, 40], [6, 90, 80], [7, 200, 60]]) expect(same(await shot(M, px, deg, noise)), px + '/' + deg).toBe(url);
});
test('повреждённая этикетка: пятно и царапина не мешают, большое повреждение не даёт неверного номера', async () => {
  const M = qr(assetUrl(INV)), n = M.length;
  expect(same(await shot(M, 6, 0, 40, (r, c) => (r >= n - 8 && c >= n - 8 ? true : undefined)))).toBe(assetUrl(INV)); expect(same(await shot(M, 6, 0, 40, (r) => (r === 27 ? false : undefined)))).toBe(assetUrl(INV));
  expect(await shot(M, 6, 0, 40, (r, c) => (r > 8 && c > 8 && c < 32 ? true : undefined))).toBeFalsy();
});
test('у каждой единицы свой код, из кода находится карточка', async () => {
  const L = Array.from({ length: 30 }, (_, i) => 'NT-NB-2026-' + String(i + 1).padStart(6, '0')); expect(new Set(L.map((i) => JSON.stringify(qr(assetUrl(i))))).size).toBe(30);
  S.assets = { x: { id: 'x', inv: L[4] } as any }; expect(findUnit((await shot(qr(assetUrl(L[4])), 5))!)?.id).toBe('x'); expect(findUnit((await shot(qr(assetUrl(L[5])), 5))!)).toBeUndefined();
});
test('размеры: точка кода целая и достаточно крупная на всех стандартных этикетках, всё помещается', () => {
  const n = qr(assetUrl(INV)).length;
  for (const [w, h] of SIZES) for (const dpi of [203, 300] as const) for (const extra of [0, 1, 2]) { const g = layout(n, { ...LABEL0, w, h, dpi }, extra), low = g.y + g.side + g.num + extra * (g.small + g.gap); expect(Number.isInteger(g.mod)).toBe(true); expect(low).toBeLessThanOrEqual(g.H); expect(g.side).toBeLessThanOrEqual(g.W); if (extra < 2 || h > 30) expect(g.mmMod, w + 'x' + h + ' ' + dpi + ' +' + extra).toBeGreaterThanOrEqual(FINE); }
});
test('все этикетки на одном листе A4: размер подбирается сам, код остаётся крупным, лишнее не вылезает за край', () => {
  const n = qr(assetUrl(INV)).length;
  for (const k of [2, 33, 84, 88, 126]) { const s = oneSheet(k, LABEL0, 0)!, o = { ...LABEL0, ...s, paper: 'a4' as const }, P = pages(k, o); expect(P.per, String(k)).toBeGreaterThanOrEqual(k); expect(new Set(P.at.map(String)).size).toBe(k); for (const [x, y] of P.at) { expect(x + s.w).toBeLessThanOrEqual(202); expect(y + s.h).toBeLessThanOrEqual(289); } if (k <= 88) expect(layout(n, o, 0).mmMod).toBeGreaterThanOrEqual(FINE); }
  expect(oneSheet(127, LABEL0, 0)).toBeNull();
});
test('PDF и печать: размер страницы равен этикетке, копии, лист A4, без масштабирования', async () => {
  const b = { w: 16, h: 8, data: new Uint8Array(16) }, t = async (o: any, k: number) => new TextDecoder('latin1').decode(await labelsPdf(Array(k).fill(b), { ...LABEL0, ...o }));
  const a = await t({ copies: 2 }, 3); expect(a).toContain('/Count 6'); expect(a).toContain('/MediaBox[0 0 113.386 85.039]'); expect(a).toContain('/PrintScaling/None');
  const off = Number(/startxref\n(\d+)/.exec(a)![1]); expect(a.slice(off, off + 4)).toBe('xref'); for (const [i, m] of [...a.slice(off).matchAll(/(\d{10}) 00000 n/g)].entries()) expect(a.slice(Number(m[1])).startsWith(i + 1 + ' 0 obj')).toBe(true);
  expect(pages(100, { ...LABEL0, paper: 'a4' }).per).toBe(36); expect(await t({ paper: 'a4' }, 40)).toContain('/Count 2');
  const h = printHtml(['a', 'b'], { ...LABEL0, w: 50, copies: 2 }, '<x>'); expect(h).toContain('@page{size:50mm 30mm;margin:0}'); expect(h.match(/<section>/g)).toHaveLength(4); expect(h).toContain('&lt;x&gt;');
});
test('ссылка на бота Telegram читается буква в букву', async () => {
  const url = 'https://t.me/navtech_it_bot?start=80c5eacs70YfhxrsxcpLkf1i', M = qr(url, true), n = M.length + 8, k = 4, d = new Uint8ClampedArray((n * k) ** 2 * 4).fill(255);
  M.forEach((R, y) => R.forEach((v, x) => { if (v) for (let i = 0; i < k * k; i++) { const p = (((y + 4) * k + Math.floor(i / k)) * n * k + (x + 4) * k + (i % k)) * 4; d[p] = d[p + 1] = d[p + 2] = 0; } }));
  expect((await readBarcodes({ data: d, width: n * k, height: n * k } as ImageData, { formats: ['QRCode'] }))[0]?.text).toBe(url);
});
