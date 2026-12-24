// Printing inventory labels: which units, the size, a preview in true proportions, printing and one PDF.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Download, Printer } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { writer } from '../lib/roles';
import { findUnit, seqOf } from '../lib/invno';
import { drawLabel, FINE, LABEL0, labelsPdf, oneSheet, pages, printHtml, printLabels, SIZES, sizeErr, toBits, type LabelOpt } from '../lib/label';
import { download } from '../lib/docs';
import { today } from '../lib/util';
import { OFF, type Asset } from '../lib/model';
import { Drawer, typed } from './bits';
import { btn, cx, lbl, note, panel } from '../ui';

let cur: string[] | null = null;
const subs = new Set<() => void>(), emit = () => { for (const f of subs) f(); };
/** Open the window for these inventory numbers. */
export const openLabels = (invs: string[]) => { cur = invs; emit(); };
export const LabelsDialog = () => {
  const L = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);
  return L ? <Drawer mid title="Печать этикеток" onClose={() => { cur = null; emit(); }}><Labels first={L} /></Drawer> : null;
};

const KEY = 'itp-label';
const saved = (): LabelOpt => { try { return { ...LABEL0, ...JSON.parse(localStorage.getItem(KEY) || '{}'), copies: 1 }; } catch { return LABEL0; } };
const words = (n: number) => { const a = n % 100, b = n % 10; return n + ' ' + (a > 10 && a < 20 ? 'этикеток' : b === 1 ? 'этикетка' : b > 1 && b < 5 ? 'этикетки' : 'этикеток'); };

function Labels({ first }: { first: string[] }) {
  const [text, setText] = useState(first.join('\n')), [o, setO] = useState(saved), [at, setAt] = useState(0), [busy, setBusy] = useState(''), box = useRef<HTMLDivElement>(null);
  const upd = (x: Partial<LabelOpt>) => { const v = { ...o, ...x }; setO(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* the choice lasts until the window is closed */ } };
  const { list, lost } = useMemo(() => { const m = new Map<string, Asset>(), lost: string[] = []; for (const w of text.split(/[\s,;]+/).filter(Boolean)) { const a = findUnit(w); if (a) m.set(a.id, a); else lost.push(w); } return { list: [...m.values()], lost }; }, [text, S.assets]);
  const own = !SIZES.some(([w, h]) => w === o.w && h === o.h), [custom, setCustom] = useState(own), bad = sizeErr(o), n = Math.min(at, Math.max(0, list.length - 1)), one = list[n];
  const shown = useMemo(() => (one && !bad ? drawLabel(one, o) : null), [one, o, bad]);
  useEffect(() => { const el = box.current; if (!el || !shown) return; shown.canvas.className = 'block h-auto w-full'; shown.canvas.setAttribute('role', 'img'); shown.canvas.setAttribute('aria-label', 'Этикетка ' + one!.inv); el.replaceChildren(shown.canvas); }, [shown]);
  const all = useMemo(() => Object.values(S.assets).filter((a) => a.status !== OFF).sort((a, b) => (seqOf(a.inv)?.n || 0) - (seqOf(b.inv)?.n || 0)), [S.assets]), isAll = all.length === list.length && all.every((a) => list.includes(a));
  const total = list.length * o.copies, a4 = o.paper === 'a4', per = a4 && !bad ? pages(total, o).per : 0, sheets = per ? Math.ceil(total / per) : 0;
  const one4 = total > 1 ? oneSheet(total, o, Number(o.name) + Number(o.cat)) : null, fitted = !!one4 && sheets === 1;
  const stop = !list.length || !!bad || !!busy;
  const run = async (what: 'print' | 'pdf') => {
    setBusy(what); await new Promise((r) => setTimeout(r, 30));
    try {
      const cv: HTMLCanvasElement[] = []; for (const [i, a] of list.entries()) { cv.push(drawLabel(a, o).canvas); if (i % 20 === 19) await new Promise((r) => setTimeout(r)); }
      const name = 'Этикетки_' + (list.length === 1 ? list[0].inv : list.length + '_шт') + '_' + today();
      if (what === 'pdf') download(name + '.pdf', (await labelsPdf(cv.map(toBits), o)) as BlobPart, 'application/pdf'); else printLabels(printHtml(cv.map((c) => c.toDataURL('image/png')), o, name));
      typed.on = false; if (writer()) void act(async (t) => { t.note('Печать этикеток', (what === 'pdf' ? 'PDF, ' : '') + words(total) + ': ' + list.map((a) => a.inv).join(', ')); });
    } catch (e: any) { toast('Не удалось подготовить этикетки: ' + (e?.message || e), 8000); }
    setBusy('');
  };
  const num = (k: 'w' | 'h', l: string) => <label><span className={lbl}>{l}, мм</span><input type="number" className="w-24" min={20} max={150} step={0.5} value={o[k] || ''} onChange={(e) => upd({ [k]: Number(e.target.value) })} /></label>;
  return (
    <div className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,300px)]">
      <div className={cx(panel, 'grid gap-4')}>
        <label><span className={lbl}>Инвентарные номера, каждый с новой строки</span><textarea rows={Math.min(8, Math.max(3, first.length + 1))} className="tabular-nums" value={text} onChange={(e) => { setText(e.target.value); setAt(0); }} spellCheck={false} /></label>
        {(!isAll || (one4 && !fitted)) && <div className="flex flex-wrap gap-2">
          {!isAll && all.length > 0 && <button type="button" onClick={() => { setText(all.map((a) => a.inv).join('\n')); setAt(0); }}>Все на учёте: {all.length}</button>}
          {one4 && !fitted && <button type="button" onClick={() => { setCustom(!SIZES.some(([w, h]) => w === one4.w && h === one4.h)); upd({ ...one4, paper: 'a4' }); }}>Всё на один лист A4</button>}</div>}
        {lost.length > 0 && <p className="text-bad" role="alert">Нет в реестре: {lost.slice(0, 8).join(', ')}{lost.length > 8 && ' и ещё ' + (lost.length - 8)}</p>}
        <div><span className={lbl}>Размер этикетки</span><div className="flex flex-wrap gap-1.5" role="group" aria-label="Размер этикетки">
          {SIZES.map(([w, h]) => { const on = !custom && o.w === w && o.h === h; return <button key={w + 'x' + h} type="button" aria-pressed={on} className={cx('px-3', on && 'border-acc bg-sel text-accink hover:bg-sel')} onClick={() => { setCustom(false); upd({ w, h }); }}>{w} × {h}</button>; })}
          <button type="button" aria-pressed={custom} className={cx('px-3', custom && 'border-acc bg-sel text-accink hover:bg-sel')} onClick={() => setCustom(true)}>Другой</button></div>
          {custom && <div className="mt-2 flex gap-3">{num('w', 'Ширина')}{num('h', 'Высота')}</div>}{bad && <p className="mt-1 text-bad">{bad}</p>}</div>
        <div className="flex flex-wrap gap-3">
          <label><span className={lbl}>Печатаем на</span><select value={o.paper} onChange={(e) => upd({ paper: e.target.value as LabelOpt['paper'] })}><option value="roll">Принтер этикеток</option><option value="a4">Обычный принтер, лист A4</option></select></label>
          {o.paper === 'roll' && <label><span className={lbl}>Точность принтера</span><select value={o.dpi} onChange={(e) => upd({ dpi: Number(e.target.value) as LabelOpt['dpi'] })}><option value={203}>203 dpi</option><option value={300}>300 dpi</option></select></label>}
          <label><span className={lbl}>Копий каждой</span><input type="number" className="w-24" min={1} max={20} value={o.copies} onChange={(e) => upd({ copies: Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || 1)) })} /></label>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2"><label className="flex items-center gap-2"><input type="checkbox" className="m-0 size-4 flex-none" checked={o.name} onChange={(e) => upd({ name: e.target.checked })} />Название и модель</label><label className="flex items-center gap-2"><input type="checkbox" className="m-0 size-4 flex-none" checked={o.cat} onChange={(e) => upd({ cat: e.target.checked })} />Категория</label></div>
      </div>
      <div className={cx(panel, 'grid gap-3')}>
        {shown ? <><div className="rounded-lg bg-soft p-4"><div ref={box} className="mx-auto overflow-hidden rounded-[3px] bg-white shadow-pop" style={{ maxWidth: Math.min(260, o.w * 4.6) }} /></div>
          <div className="flex items-center justify-between gap-2"><button type="button" className={btn.icon} aria-label="Предыдущая" disabled={!n} onClick={() => setAt(n - 1)}><ChevronLeft size={18} /></button><span className={note}>{n + 1} из {list.length}, {o.w} × {o.h} мм</span><button type="button" className={btn.icon} aria-label="Следующая" disabled={n >= list.length - 1} onClick={() => setAt(n + 1)}><ChevronRight size={18} /></button></div>
          {shown.mmMod < FINE && <p className="text-xs text-wait" role="alert">QR-код получается мелким, телефон может его не прочитать. Возьмите этикетку больше или уберите дополнительные строки.</p>}</>
          : <p className="text-mute">{bad || 'Впишите номера, чтобы увидеть этикетку.'}</p>}
        <button type="button" className={cx(btn.hot, 'justify-center')} disabled={stop} onClick={() => run('print')}><Printer size={18} />{busy === 'print' ? 'Готовим…' : 'Печать: ' + words(total) + (sheets ? ', ' + sheets + (sheets % 10 === 1 && sheets % 100 !== 11 ? ' лист' : sheets % 10 > 1 && sheets % 10 < 5 && (sheets % 100 < 10 || sheets % 100 > 20) ? ' листа' : ' листов') : '')}</button>
        <button type="button" className="justify-center" disabled={stop} onClick={() => run('pdf')}><Download size={16} />{busy === 'pdf' ? 'Готовим…' : 'Скачать PDF'}</button>
        <p className={note}>{per > 0 && `На листе помещается ${per}. `}В окне печати выберите принтер, размер бумаги {o.paper === 'a4' ? 'A4' : o.w + ' × ' + o.h + ' мм'}, поля «Нет», масштаб 100%.</p>
      </div>
    </div>
  );
}
