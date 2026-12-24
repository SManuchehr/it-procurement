// Photos: made smaller on the device and stored next to the record they belong to. Kept apart from files.ts, which needs the documents.
import { need, type T } from './db';
import { uid } from './util';

/** What fits into one record of the database. */
export const PART = 700000;
/** A photo made small enough for one piece of the database. */
export interface Photo { name: string; size: number; b: string }
export const MAXPHOTO = 6;
/** Longest side and size: papers have to stay readable, the look of a unit needs less, and there are many more of those. */
const BIG = [1600, 600000], SMALL = [1280, 300000];
export async function shrink(src: Blob | HTMLVideoElement, name: string, small?: boolean): Promise<Photo> {
  const [SIDE, FIT] = small ? SMALL : BIG;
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
/** Photos of units have their own mark: IT staff may take and see them, unlike papers of a purchase. */
export const unitRef = (asset: string) => 'a-' + asset;
export const dropPhoto = (t: T, id: string) => { t.del(`files/${id}/parts`, '0'); t.del('files', id); };
export const photoSrc = (b: string) => 'data:image/jpeg;base64,' + b;
