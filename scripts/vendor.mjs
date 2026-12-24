// Files the browser loads by itself, copied from node_modules after "npm install": the Word converter and the text recognition for stickers.
// They come from our own site, so a photo is read on the phone and nothing is asked from other servers.
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/vendor/ocr', { recursive: true });
copyFileSync('node_modules/html-docx-js/dist/html-docx.js', 'public/vendor/html-docx.js');
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', 'public/vendor/ocr/worker.min.js');
copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'public/vendor/ocr/eng.traineddata.gz');
// The browser takes only the one it can run.
for (const k of ['relaxedsimd-lstm', 'simd-lstm', 'lstm']) copyFileSync(`node_modules/tesseract.js-core/tesseract-core-${k}.wasm.js`, `public/vendor/ocr/tesseract-core-${k}.wasm.js`);
