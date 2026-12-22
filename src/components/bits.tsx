// Small shared pieces: status tags, inventory tag, filter chips, decision buttons, menu, side drawer, two-click confirm.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { MoreHorizontal, Search as Loupe, X } from 'lucide-react';
import { daysTo } from '../lib/util';
import { S, toast } from '../lib/store';
import type { Asset, Req } from '../lib/model';
import { btn, cx } from '../ui';

const TAG = 'inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap ';
export const tag = {
  plain: TAG + 'bg-soft text-ink', dim: TAG + 'bg-soft text-mute', ok: TAG + 'bg-okbg text-ok',
  wait: TAG + 'bg-waitbg text-wait', red: TAG + 'bg-badbg text-bad', sel: TAG + 'bg-sel text-accink',
};

export function ReqTag({ r }: { r: Req }) {
  const c = r.status === 'Отклонена' ? tag.red : r.status === 'Закрыта' ? tag.dim : r.status === 'В эксплуатации' ? tag.ok : tag.sel;
  return <span className={c}>{r.status}</span>;
}

export function AssetTag({ a }: { a: Asset }) {
  const c = a.status === 'Списан' ? tag.dim : a.status === 'В ремонте' ? tag.wait : a.status === 'Выдан' ? tag.ok : tag.plain;
  return <span className={c}>{a.status}</span>;
}

/** Inventory number drawn as the tag stuck on the equipment. */
export const Inv = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-field bg-card py-px pr-2 pl-1.5 text-xs font-semibold whitespace-nowrap text-ink tabular-nums before:size-[5px] before:rounded-full before:border before:border-field before:content-['']">{children}</span>
);

export const warSoon = (a: Asset) => { const w = daysTo(a.war); return a.status !== 'Списан' && w !== null && w >= 0 && w <= 90; };

/** Row of filters with counters. */
export function Chips<T extends string>({ list, value, onPick, label }: { list: [T, string, number, ('wait' | 'red')?][]; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {list.map(([k, l, n, tone]) => (
        <button key={k} type="button" aria-pressed={k === value} onClick={() => onPick(k)}
          className={cx('min-h-8.5 rounded-full px-3 text-xs', k === value ? 'border-acc bg-sel text-accink hover:bg-sel' : 'border-rule bg-card')}>
          {l}<span className={cx('rounded-full px-1.5 font-semibold tabular-nums', n && tone === 'red' ? 'bg-badbg text-bad' : n && tone === 'wait' ? 'bg-waitbg text-wait' : 'text-mute')}>{n}</span>
        </button>
      ))}
    </div>
  );
}

/** One-click choice instead of a two-click select. */
export function Choice({ list, value, onPick, disabled, label }: { list: string[]; value: string; onPick: (v: string) => void; disabled?: boolean; label: string }) {
  const tone = (v: string) => (v === 'Согласовано' ? 'border-ok bg-okbg text-ok hover:bg-okbg' : v === 'Отклонено' ? 'border-bad bg-badbg text-bad hover:bg-badbg' : v === 'На доработку' ? 'border-wait bg-waitbg text-wait hover:bg-waitbg' : 'border-acc bg-sel text-accink hover:bg-sel');
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {list.map((v) => <button key={v} type="button" disabled={disabled} aria-pressed={v === value} onClick={() => onPick(v)} className={cx('px-3', v === value && tone(v) + ' disabled:opacity-100')}>{v}</button>)}
    </div>
  );
}

/** Button that asks for a second click before acting. */
export function Confirm({ onConfirm, ask, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { onConfirm: () => void; ask: string; children: ReactNode }) {
  const [sure, setSure] = useState(false);
  return <button type="button" {...rest} onClick={(e) => { e.stopPropagation(); if (sure) { setSure(false); onConfirm(); } else setSure(true); }} onBlur={() => setSure(false)}>{sure ? ask : children}</button>;
}

/** Rare actions behind a "more" button. */
export function Menu({ children, label }: { children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), b = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); b.current?.focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="relative shrink-0" ref={box}>
      <button type="button" ref={b} className={cx(btn.icon, 'pointer-coarse:size-11')} aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}><MoreHorizontal size={18} /></button>
      {open && <div className="absolute top-full right-0 z-6 mt-1 grid w-max max-w-[300px] rounded-lg border border-rule bg-card p-1 shadow-pop [&_button]:justify-start [&_button]:border-transparent [&_button]:bg-transparent [&_button]:text-left [&_button:hover]:bg-soft">{children}</div>}
    </div>
  );
}

/** Shown instead of a list until the data has arrived. */
export const Loading = () => <div className="rounded-xl border border-rule bg-card px-4 py-14 text-center text-mute" role="status">{/недоступна/.test(S.mode) ? 'Нет связи с базой. Проверьте интернет и обновите страницу.' : 'Загрузка данных…'}</div>;

/** Search field above a list. */
export const Find = ({ value, onChange, hint, label }: { value: string; onChange: (v: string) => void; hint: string; label: string }) => (
  <label className="relative w-[280px] max-sm:w-full"><Loupe size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-mute" /><input type="search" className="pl-9" placeholder={hint} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} /></label>
);

/** Two or three views of the same thing. */
export function Tabs<T extends string>({ list, value, onPick, label }: { list: [T, string][]; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <div className="mb-4 inline-flex gap-1 rounded-lg bg-rule/70 p-1" role="tablist" aria-label={label}>
      {list.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={k === value} className={cx('min-h-9 rounded-md border-transparent px-4', k === value ? 'bg-card shadow-[0_1px_2px_rgb(12_18_40/.2)] hover:bg-card' : 'bg-transparent text-mute')} onClick={() => onPick(k)}>{l}</button>)}
    </div>
  );
}

/** Typed but not saved in the open side panel. Set to false after saving. */
export const typed = { on: false };

/** Panel sliding over the page from the right. Focus stays inside and returns to where it was. Closing with unsaved text asks for a second try. */
export function Drawer({ title, sub, onClose, wide, mid, children }: { title: ReactNode; sub?: ReactNode; onClose: () => void; wide?: boolean; mid?: boolean; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null), close = useRef(() => {}), warned = useRef(0);
  close.current = () => {
    if (typed.on && Date.now() - warned.current > 6000) { warned.current = Date.now(); toast('Введённое не сохранено. Закройте ещё раз, чтобы не сохранять', 6000); return; }
    onClose();
  };
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; typed.on = false;
    el.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { close.current(); return; }
      if (e.key !== 'Tab' || !el.current) return;
      const f = [...el.current.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),input:not(:disabled):not([hidden]),select:not(:disabled),textarea:not(:disabled),summary,[contenteditable=true]')].filter((z) => z.offsetParent);
      if (!f.length) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === f[0] || at === el.current)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && at === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; typed.on = false; was?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-8 flex justify-end bg-[rgb(12_17_34/.5)]" onMouseDown={(e) => { if (e.target === e.currentTarget) close.current(); }}>
      <div ref={el} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dlgt" className={cx('flex h-dvh flex-col bg-bg shadow-pop outline-none! starting:translate-x-6 starting:opacity-0 transition-[translate,opacity] duration-200 ease-out motion-reduce:transition-none', wide ? 'w-[min(1180px,100%)]' : mid ? 'w-[min(760px,100%)]' : 'w-[min(520px,100%)]')}>
        <header className="flex items-start justify-between gap-3 border-b border-b-rule bg-card px-5 py-3.5 max-sm:px-4">
          <div className="pt-1"><h2 id="dlgt">{title}</h2>{sub && <div className="mt-1 text-xs text-mute">{sub}</div>}</div>
          <button type="button" className={cx(btn.icon, 'shrink-0')} aria-label="Закрыть" title="Закрыть (Esc)" onClick={() => close.current()}><X size={20} /></button>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 max-sm:p-4" onInput={() => { typed.on = true; }}>{children}</div>
      </div>
    </div>
  );
}

export const Smp = ({ on }: { on?: boolean }) => (on ? <span className="ml-1.5 text-2xs text-mute">пример</span> : null);
