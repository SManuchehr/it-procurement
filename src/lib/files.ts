// Offer files kept in the database in pieces: no paid storage is needed. A record holds up to 1 MB, so a piece is smaller.
import { act, readDoc } from './store';
import { need, type T } from './db';
import { b64ToBuf, bufToB64 } from './templates';
import { download } from './docs';
import { uid } from './util';

const PART = 700000, MAX = 3 * 1024 * 1024;
export async function saveFile(f: File, ref: string): Promise<string | undefined> {
  return act(async (t) => {
    need(f.size <= MAX, 'Файл больше 3 МБ: сожмите его или приложите без картинок');
    const b = bufToB64(await f.arrayBuffer()), id = uid(), n = Math.ceil(b.length / PART) || 1;
    t.put('files', id, { name: f.name, size: f.size, type: f.type, parts: n, ref });
    for (let i = 0; i < n; i++) t.put(`files/${id}/parts`, String(i), { b: b.slice(i * PART, (i + 1) * PART) });
    return id;
  });
}
/* ---------- photos ---------- */
/** A photo made small enough for one piece of the database. */
export interface Photo { name: string; size: number; b: string }
export const MAXPHOTO = 6;
const SIDE = 1600, FIT = 600000;
export async function shrink(src: Blob | HTMLVideoElement, name: string): Promise<Photo> {
  let img: ImageBitmap; try { img = await createImageBitmap(src as ImageBitmapSource); } catch { throw new Error('«' + name + '» не открывается как фото: нужен JPG, PNG или WebP'); }
  const c = document.createElement('canvas'); let k = Math.min(1, SIDE / Math.max(img.width, img.height)), b = '';
  for (let q = 0.8; ; q -= 0.15) {
    if (q < 0.4) { q = 0.8; k *= 0.7; }
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    b = c.toDataURL('image/jpeg', q).split(',')[1]; if (b.length <= FIT) break;
  }
  img.close(); return { name: name.replace(/\.\w+$/, '') + '.jpg', size: Math.round(b.length * 0.75), b };
}
/** Store a photo in the same transaction as the record it belongs to. */
export function putPhoto(t: T, p: Photo, ref: string): string {
  const id = uid(); need(p.b.length <= PART, 'Фото слишком большое: ' + p.name);
  t.put('files', id, { name: p.name, size: p.size, type: 'image/jpeg', parts: 1, ref }); t.put(`files/${id}/parts`, '0', { b: p.b }); return id;
}
export const photoSrc = (b: string) => 'data:image/jpeg;base64,' + b;
export async function readPhoto(id: string): Promise<string> { const p = await readDoc(`files/${id}/parts/0`); if (!p) throw new Error('фото не найдено'); return URL.createObjectURL(new Blob([b64ToBuf(p.b)], { type: 'image/jpeg' })); }

export async function openFile(id: string) {
  const h = await readDoc('files/' + id); if (!h) throw new Error('файл не найден');
  const P = await Promise.all(Array.from({ length: h.parts }, (_, i) => readDoc(`files/${id}/parts/${i}`)));
  download(h.name, new Blob([b64ToBuf(P.map((p) => p?.b || '').join(''))], { type: h.type || 'application/octet-stream' }), h.type);
}
