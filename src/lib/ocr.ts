// Text on a photo, recognised on the device itself. About 7 MB are loaded from our own site when it is used for the first time.
import type { Worker } from 'tesseract.js';

let worker: Promise<Worker> | null = null;
const start = () => (worker ||= import('tesseract.js').then(({ createWorker }) => {
  const at = new URL('vendor/ocr', document.baseURI).href;
  return createWorker('eng', 1, { workerPath: at + '/worker.min.js', corePath: at, langPath: at });
}).catch((e) => { worker = null; throw e; }));

/** A clear enough picture for reading: not too big for a phone, not too small for the letters. */
export async function readText(src: Blob): Promise<string> {
  const b = await createImageBitmap(src), k = Math.min(2, 2000 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.filter = 'grayscale(1)'; x.drawImage(b, 0, 0, c.width, c.height); b.close();
  return (await (await start()).recognize(c, { rotateAuto: true })).data.text;
}
