// Adding equipment by its sticker: a photo or the live camera fills the form, the person only checks it.
import { useRef, useState } from 'react';
import { Camera, ImagePlus, ScanBarcode } from 'lucide-react';
import { S } from '../lib/store';
import { readSticker, serialOf, isLabel, type Sticker } from '../lib/sticker';
import { b64ToBuf } from '../lib/templates';
import { CameraBox, phone } from './Photos';
import { codesOn, Scanner, signal } from './Scanner';
import { cx, note, panel } from '../ui';

/** onFound says what it has put into the form; only empty fields are filled. */
export function StickerBox({ onFound }: { onFound: (x: Sticker) => string[] }) {
  const file = useRef<HTMLInputElement>(null), shot = useRef<HTMLInputElement>(null), [cam, setCam] = useState(false), [scan, setScan] = useState(false), [busy, setBusy] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null), seen = useRef(new Set<string>());
  const read = async (f: Blob) => {
    setMsg(null); setBusy('Читаем штрихкоды…'); let codes: string[] = [], text = '', failed = false;
    try { codes = await codesOn(f, true); } catch { failed = true; }
    // The first use loads the recognition; without it the barcodes still work.
    setBusy('Читаем текст. В первый раз это может занять до минуты…');
    try { const { readText } = await import('../lib/ocr'); text = await readText(f); } catch { if (failed) { setBusy(''); setMsg({ ok: false, t: 'Снимок не открылся. Нужен JPG, PNG или WebP.' }); return; } }
    setBusy(''); const x = readSticker(text, codes, Object.values(S.assets), [...S.dict.vendors, ...Object.values(S.assets).map((a) => a.vendor).filter(Boolean)]), got = onFound(x);
    signal(got.length ? 'ok' : 'bad'); setMsg(got.length ? { ok: true, t: 'Заполнено: ' + got.join(', ') + (x.guess && got.includes('серийный номер') ? '. Серийный номер прочитан из текста, а не из штрихкода: проверьте в нём 0 и O, 1 и I.' : '. Сверьте с наклейкой.') } : { ok: false, t: 'Ничего нового не прочитано. Снимите наклейку ближе, ровно и без бликов или введите данные вручную.' });
  };
  const code = (t: string) => { const x = isLabel(t) ? '' : serialOf(t); if (!x || seen.current.has(x)) return; seen.current.add(x); signal('ok'); const got = onFound({ sns: [x] }); setMsg({ ok: true, t: got.length ? 'Заполнено: ' + got.join(', ') + '.' : 'Прочитан ещё один код, он показан под серийными номерами.' }); };
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f); };
  const off = !!busy;
  return (
    <section className={cx(panel, 'mb-4')}>
      <h3>Заполнить по наклейке производителя</h3>
      <p className={cx(note, 'mt-1 mb-3')}>Она обычно снизу или сзади. Прочитаем серийный номер, производителя и модель.</p>
      <div className="flex flex-wrap gap-2 max-sm:grid max-sm:[&_button]:justify-center">
        <button type="button" disabled={off} onClick={() => (phone() || !navigator.mediaDevices?.getUserMedia ? shot.current?.click() : setCam(true))}><Camera size={16} />Сфотографировать</button>
        <button type="button" disabled={off} onClick={() => file.current?.click()}><ImagePlus size={16} />Выбрать фото</button>
        <button type="button" disabled={off} aria-expanded={scan} onClick={() => { seen.current.clear(); setMsg(null); setScan(!scan); }}><ScanBarcode size={16} />{scan ? 'Закрыть сканер' : 'Сканировать штрихкод'}</button>
      </div>
      <input ref={shot} type="file" hidden accept="image/*" capture="environment" aria-label="Снимок наклейки камерой" onChange={picked} /><input ref={file} type="file" hidden accept="image/*" aria-label="Фото наклейки из файла" onChange={picked} />
      <p className={cx('wrap-anywhere', (busy || msg) && 'mt-3', msg && !msg.ok && 'text-wait')} role="status">{busy || msg?.t}</p>
      {scan && <div className="mt-3"><Scanner serial live onCode={code} /></div>}
      {cam && <CameraBox left={1} onShot={(p) => { setCam(false); read(new Blob([b64ToBuf(p.b)], { type: 'image/jpeg' })); }} onClose={() => setCam(false)} />}
    </section>
  );
}
