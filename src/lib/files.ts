// Offer files kept in the database in pieces: no paid storage is needed. A record holds up to 1 MB, so a piece is smaller.
import { act, readDoc } from './store';
import { need, type T } from './db';
import { b64ToBuf, bufToB64 } from './templates';
import { download } from './docs';
import { uid } from './util';
import { PART } from './photo';

const MAX = 3 * 1024 * 1024;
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
export * from './photo';
export async function readPhoto(id: string): Promise<string> { const p = await readDoc(`files/${id}/parts/0`); if (!p) throw new Error('фото не найдено'); return URL.createObjectURL(new Blob([b64ToBuf(p.b)], { type: 'image/jpeg' })); }

export async function openFile(id: string) {
  const h = await readDoc('files/' + id); if (!h) throw new Error('файл не найден');
  const P = await Promise.all(Array.from({ length: h.parts }, (_, i) => readDoc(`files/${id}/parts/${i}`)));
  download(h.name, new Blob([b64ToBuf(P.map((p) => p?.b || '').join(''))], { type: h.type || 'application/octet-stream' }), h.type);
}
