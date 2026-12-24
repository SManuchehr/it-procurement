// Camera that reads QR codes in the browser: nothing to install, pictures never leave the phone.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Camera, Flashlight, ImageUp } from 'lucide-react';
import { btn, cx, fileBtn, note } from '../ui';

type Read = (im: ImageData, serial?: boolean) => Promise<string[]>;
let reader: Promise<Read> | null = null;
/** The decoder is loaded when it is needed for the first time, from the same site. */
const load = () => (reader ||= Promise.all([import('zxing-wasm/reader'), import('zxing-wasm/reader/zxing_reader.wasm?url')]).then(async ([z, w]) => {
  await z.prepareZXingModule({ overrides: { locateFile: () => w.default }, fireImmediately: true });
  // A sticker of a manufacturer has several codes; the ones shops use (EAN, UPC) are never a serial number.
  return async (im: ImageData, serial?: boolean) => (await z.readBarcodes(im, { formats: serial ? ['Code128', 'Code39Std', 'Code93', 'DataMatrix', 'QRCode'] : ['QRCode'], maxNumberOfSymbols: serial ? 8 : 1, tryHarder: true })).map((r) => r.text).filter(Boolean);
}).catch((e) => { reader = null; throw e; }));

/** Codes on a photo: the QR code of our label or, for a sticker of a manufacturer, all its barcodes. */
export async function codesOn(f: Blob, serial?: boolean): Promise<string[]> {
  const b = await createImageBitmap(f), k = Math.min(1, (serial ? 2200 : 1600) / Math.max(b.width, b.height)), cv = document.createElement('canvas'); cv.width = b.width * k; cv.height = b.height * k;
  const c = cv.getContext('2d')!; c.drawImage(b, 0, 0, cv.width, cv.height); b.close(); return (await load())(c.getImageData(0, 0, cv.width, cv.height), serial);
}

/* ---------- sound: heard without looking at the screen ---------- */
let audio: AudioContext | null = null;
export type Tone = 'ok' | 'again' | 'bad';
export function signal(t: Tone) {
  try { navigator.vibrate?.(t === 'ok' ? 60 : t === 'again' ? [30, 50, 30] : [160, 60, 160]); } catch { /* no motor */ }
  try {
    audio ||= new AudioContext(); void audio.resume();
    for (const [f, at, len] of t === 'ok' ? [[1250, 0, 0.09]] : t === 'again' ? [[700, 0, 0.07], [700, 0.12, 0.07]] : [[260, 0, 0.28]]) { const o = audio.createOscillator(), g = audio.createGain(), s = audio.currentTime + at; o.frequency.value = f; g.gain.setValueAtTime(0.18, s); g.gain.exponentialRampToValueAtTime(0.001, s + len); o.connect(g).connect(audio.destination); o.start(s); o.stop(s + len); }
  } catch { /* no sound */ }
}

const why = (e: any) => (!window.isSecureContext || !navigator.mediaDevices ? 'Камера работает только по защищённому адресу https://.' : e?.name === 'NotAllowedError' ? 'Нет доступа к камере. Разрешите его в настройках сайта в браузере и нажмите «Включить камеру».' : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError' ? 'Камера не найдена.' : e?.name === 'NotReadableError' ? 'Камера занята другим приложением. Закройте его и попробуйте снова.' : 'Камера не включилась. Попробуйте ещё раз или введите номер.');

/** onCode gets the text of every new code; the same one is reported again only after it has left the picture for a moment. */
/** serial: reads the barcodes of the manufacturer, and the number is typed in elsewhere. live: photos are taken elsewhere too. */
export function Scanner({ onCode, serial, live, children }: { onCode: (text: string) => void; serial?: boolean; live?: boolean; children?: ReactNode }) {
  const video = useRef<HTMLVideoElement>(null), say = useRef(onCode), [state, setState] = useState<'wait' | 'on' | 'off'>('wait'), [err, setErr] = useState(''), [go, setGo] = useState(0), [lamp, setLamp] = useState<null | boolean>(null), [typed, setTyped] = useState('');
  const track = useRef<MediaStreamTrack | null>(null); say.current = onCode;
  useEffect(() => {
    let dead = false, stream: MediaStream | null = null, timer = 0; const seen = new Map<string, number>(); const cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true })!;
    const stop = () => { clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); stream = null; track.current = null; };
    const start = async () => {
      setState('wait'); setErr('');
      try {
        const [read, s] = await Promise.all([load().catch(() => { throw new Error('decoder'); }), navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }).then((x) => { if (dead) x.getTracks().forEach((t) => t.stop()); stream = x; return x; })]);
        if (dead) { stop(); return; }
        const v = video.current!; v.srcObject = s; await v.play(); track.current = s.getVideoTracks()[0]; setLamp((track.current.getCapabilities?.() as any)?.torch ? false : null); setState('on');
        const look = async () => {
          if (dead || !stream) return;
          if (v.videoWidth) {
            // The middle of the picture is enough and keeps the phone cool.
            const side = Math.min(v.videoWidth, v.videoHeight), k = Math.min(side, 720); cv.width = cv.height = k; c.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, k, k);
            const L = await read(c.getImageData(0, 0, k, k), serial).catch(() => [] as string[]), now = Date.now();
            for (const t of L) { if (dead) break; const was = seen.get(t) || 0; seen.set(t, now); if (now - was > 1800) say.current(t); }
          }
          timer = window.setTimeout(look, 110);
        };
        look();
      } catch (e: any) { stop(); if (!dead) { setState('off'); setErr(e?.message === 'decoder' ? 'Не загрузился модуль распознавания. Проверьте интернет и попробуйте снова.' : why(e)); } }
    };
    // A phone takes the camera away when the page is hidden.
    const back = () => { if (document.hidden) stop(); else if (!stream) start(); };
    start(); document.addEventListener('visibilitychange', back);
    return () => { dead = true; stop(); document.removeEventListener('visibilitychange', back); };
  }, [go]);
  const light = async () => { try { await track.current?.applyConstraints({ advanced: [{ torch: !lamp } as MediaTrackConstraintSet] }); setLamp(!lamp); } catch { setLamp(null); } };
  const photo = async (f: File) => {
    setErr('');
    try { const L = await codesOn(f, serial); if (L.length) L.forEach((t) => say.current(t)); else setErr(serial ? 'На снимке нет читаемого штрихкода. Снимите ближе и ровнее или введите номер.' : 'На снимке нет читаемого QR-кода. Снимите ближе и ровнее или введите номер.'); } catch { setErr('Не удалось прочитать снимок.'); }
  };
  const enter = (e: FormEvent) => { e.preventDefault(); const t = typed.trim(); if (t) { setTyped(''); say.current(t); } };
  return (
    <div className="mx-auto grid w-full max-w-[520px] gap-3">
      <div className="relative aspect-square max-h-[52dvh] w-full overflow-hidden rounded-xl bg-[#0c1122] text-white">
        <video ref={video} muted playsInline className={cx('size-full object-cover', state !== 'on' && 'opacity-0')} aria-label="Изображение с камеры" />
        {state === 'on' && <div aria-hidden="true" className="absolute inset-[16%] rounded-2xl border-2 border-white/85 shadow-[0_0_0_100vmax_rgb(12_17_34/.35)]" />}
        {state !== 'on' && <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-6 text-center" role="status"><Camera size={28} /><p>{state === 'wait' ? 'Включаем камеру…' : err}</p>{state === 'off' && <button type="button" onClick={() => setGo(go + 1)}>Включить камеру</button>}</div>}
        {state === 'on' && lamp !== null && <button type="button" className="absolute right-3 bottom-3 size-11 border-white/40 bg-[#0c1122]/70 p-0 text-white hover:bg-[#0c1122]" aria-pressed={lamp} aria-label="Фонарик" onClick={light}><Flashlight size={20} /></button>}
      </div>
      {state === 'on' && err && <p className="text-wait" role="alert">{err}</p>}
      {children}
      {!live && <form className="flex gap-2" onSubmit={enter}>{!serial && <><input className="min-w-0 flex-1" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Номер с этикетки или S/N" aria-label="Ввести номер вручную" autoCapitalize="characters" autoComplete="off" spellCheck={false} /><button type="submit" className={cx(typed.trim() && btn.hot)} disabled={!typed.trim()}>Найти</button></>}
        <label className={cx(fileBtn, !serial && 'px-3')} title="Прочитать код с фотографии"><ImageUp size={18} /><span className={cx(!serial && 'sr-only')}>Прочитать код с фотографии</span><input type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) photo(f); }} /></label></form>}
      <p className={note}>{serial ? 'Наведите камеру на штрихкод S/N на наклейке производителя.' : 'Наведите камеру на этикетку. Если она повреждена, введите номер вручную.'}</p>
    </div>
  );
}
