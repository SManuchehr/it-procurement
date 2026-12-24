// Photos of a delivery or of one unit: from files or straight from the camera, and how they are shown later.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, ImagePlus, X } from 'lucide-react';
import { MAXPHOTO, photoSrc, readPhoto, shrink, type Photo } from '../lib/files';
import { toast } from '../lib/store';
import { btn, cx, note } from '../ui';

type Set_ = (f: (L: Photo[]) => Photo[]) => void;
export const phone = () => matchMedia('(pointer: coarse)').matches;

export function AddPhotos({ list, set, title, small }: { list: Photo[]; set: Set_; title?: string; small?: boolean }) {
  const file = useRef<HTMLInputElement>(null), shot = useRef<HTMLInputElement>(null), [cam, setCam] = useState(false), [busy, setBusy] = useState(false), full = list.length >= MAXPHOTO;
  const add = async (fs: File[]) => {
    setBusy(true); let left = MAXPHOTO - list.length; const bad: string[] = [];
    for (const f of fs) { if (left <= 0) { bad.push('Можно приложить не больше ' + MAXPHOTO + ' фото'); break; } try { const p = await shrink(f, f.name || 'Фото', small); set((L) => [...L, p]); left--; } catch (e: any) { bad.push(e.message); } }
    setBusy(false); if (bad.length) toast(bad.join('. '), 7000);
  };
  const picked = (e: React.ChangeEvent<HTMLInputElement>) => { const f = [...(e.target.files || [])]; e.target.value = ''; add(f); };
  return (
    <fieldset className={cx(!small && 'mt-4')}><legend className={cx(small && !title && 'sr-only')}>{title || (small ? 'Фото состояния' : 'Фото оборудования и накладной')}</legend>
      {list.length > 0 && <ul className="m-0 mb-3 flex list-none flex-wrap gap-2 p-0">{list.map((p, i) => (
        <li key={i} className="relative"><img src={photoSrc(p.b)} alt={'Фото ' + (i + 1)} className="size-24 rounded-lg border border-rule object-cover" />
          <button type="button" className="absolute top-1 right-1 size-7 min-h-0 rounded-full border-rule bg-card p-0 text-ink pointer-coarse:size-9" aria-label={'Убрать фото ' + (i + 1)} onClick={() => set((L) => L.filter((z) => z !== p))}><X size={14} /></button></li>
      ))}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || full} onClick={() => (phone() || !navigator.mediaDevices?.getUserMedia ? shot.current?.click() : setCam(true))}><Camera size={16} />Сфотографировать</button>
        <button type="button" disabled={busy || full} onClick={() => file.current?.click()}><ImagePlus size={16} />Добавить фото</button>
        <span className={note} role="status">{busy ? 'Обрабатывается…' : list.length ? list.length + ' из ' + MAXPHOTO : 'не больше ' + MAXPHOTO}</span>
      </div>
      <input ref={file} type="file" hidden multiple accept="image/*" aria-label="Фото из файлов" onChange={picked} /><input ref={shot} type="file" hidden accept="image/*" capture="environment" aria-label="Снимок камерой" onChange={picked} />
      {cam && <CameraBox small={small} left={MAXPHOTO - list.length} onShot={(p) => set((L) => [...L, p])} onClose={() => setCam(false)} />}
    </fieldset>
  );
}

/** Live picture from the computer's camera. */
export function CameraBox({ left, small, onShot, onClose }: { left: number; small?: boolean; onShot: (p: Photo) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), box = useRef<HTMLDivElement>(null), [state, setState] = useState<'wait' | 'on' | 'no'>('wait'), [why, setWhy] = useState(''), [n, setN] = useState(0), [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false, stream: MediaStream | undefined; const was = document.activeElement as HTMLElement | null; box.current?.focus();
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false }).then((s) => {
      if (gone) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s; const v = video.current!; v.srcObject = s; v.play().catch(() => {}); setState('on');
    }).catch((e) => { if (!gone) { setState('no'); setWhy(e?.name === 'NotAllowedError' ? 'Браузер не разрешил доступ к камере. Разрешите его в настройках сайта или добавьте фото файлом.' : 'Камера не найдена или занята другой программой. Добавьте фото файлом.'); } });
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return; e.preventDefault(); e.stopPropagation();
      const f = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = f.indexOf(document.activeElement as HTMLElement); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    };
    addEventListener('keydown', key, true);
    return () => { gone = true; stream?.getTracks().forEach((t) => t.stop()); removeEventListener('keydown', key, true); if (was?.isConnected) was.focus(); };
  }, []);
  const snap = async () => { setBusy(true); try { onShot(await shrink(video.current!, 'Снимок ' + (n + 1), small)); setN(n + 1); if (left <= 1) onClose(); } catch { toast('Снимок не получился, попробуйте ещё раз'); } setBusy(false); };
  return (
    <div className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-[rgb(12_17_34/.5)] p-4">
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Камера" className="w-full max-w-[720px] rounded-xl bg-card p-5 shadow-pop outline-none!">
        <h2 className="mb-3">Сфотографировать</h2>
        {state === 'no' ? <p className="rounded-lg bg-waitbg px-4 py-2.5">{why}</p> : <video ref={video} playsInline muted className="aspect-video w-full rounded-lg bg-side object-contain" />}
        {state === 'wait' && <p className={cx(note, 'mt-2')} role="status">Разрешите браузеру доступ к камере.</p>}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">{n > 0 && <span className={cx(note, 'mr-auto')} role="status">Снимков: {n}</span>}<button type="button" onClick={onClose}>{n ? 'Готово' : 'Закрыть'}</button>{state !== 'no' && <button type="button" className={btn.hot} disabled={state !== 'on' || busy} onClick={snap}><Camera size={16} />Снять</button>}</div>
      </div>
    </div>
  );
}

/** Saved photos; a click opens the full size in a new tab. */
export function PhotoRow({ ids, title = 'Фото при приёмке', alt = 'Фото при приёмке', onDrop }: { ids: string[]; title?: ReactNode; alt?: string; onDrop?: (id: string) => void }) {
  const [L, setL] = useState<(string | null)[]>([]), key = ids.join();
  useEffect(() => {
    let gone = false; const made: string[] = [];
    Promise.all(ids.map((i) => readPhoto(i).then((u) => { made.push(u); return u; }).catch(() => null))).then((x) => { if (gone) made.forEach(URL.revokeObjectURL); else setL(x); });
    return () => { gone = true; made.forEach(URL.revokeObjectURL); };
  }, [key]);
  return (
    <div className="mt-3"><h3 className="mb-2">{title}</h3>
      {!L.length ? <p className={note} role="status">Загружаются…</p> : <ul className="m-0 flex list-none flex-wrap gap-2 p-0">{L.map((u, i) => <li key={ids[i] || i} className="relative">{u ? <a href={u} target="_blank" rel="noreferrer" title="Открыть крупно"><img src={u} alt={alt + ' ' + (i + 1)} className="size-24 rounded-lg border border-rule object-cover" /></a> : <span className={cx(note, 'grid size-24 place-items-center rounded-lg border border-rule text-center')}>не открылось</span>}{onDrop && ids[i] && <button type="button" className="absolute top-1 right-1 size-7 min-h-0 rounded-full border-rule bg-card p-0 text-ink pointer-coarse:size-9" aria-label={'Удалить фото ' + (i + 1)} onClick={() => onDrop(ids[i])}><X size={14} /></button>}</li>)}</ul>}
    </div>
  );
}
