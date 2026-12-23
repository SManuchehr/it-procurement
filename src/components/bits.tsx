// Small shared pieces: status tags, inventory tag, filter chips, decision buttons, menu, side drawer, two-click confirm.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Check, MoreHorizontal, Search as Loupe, X } from 'lucide-react';
import { daysTo } from '../lib/util';
import { S, toast } from '../lib/store';
import { BAD, FIX, OFF, OUT, PST, RES, USE, type Asset, type LineSt, type PurSt, type Req } from '../lib/model';
import { isOpen, PHASE, phase } from '../lib/logic';
import { sure } from './Sure';
import { btn, cx, lbl } from '../ui';

const TAG = 'inline-block rounded-md px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap ';
export const tag = {
  plain: TAG + 'bg-soft text-ink', dim: TAG + 'bg-soft text-mute', ok: TAG + 'bg-okbg text-ok',
  wait: TAG + 'bg-waitbg text-wait', red: TAG + 'bg-badbg text-bad', sel: TAG + 'bg-sel text-accink',
};

export function ReqTag({ r }: { r: Req }) {
  const c = r.status === 'Отклонена' ? tag.red : r.status === 'Закрыта' || r.status === 'Отозвана' ? tag.dim : r.status === 'В эксплуатации' ? tag.ok : r.status === 'В работе' ? tag.sel : tag.wait;
  return <span className={c}>{r.status}</span>;
}
/** What happens to a request now: the next step while it is open, the outcome afterwards. Amber waits for a decision, blue is in progress, green is done. */
export function NowTag({ r }: { r: Req }) {
  if (!isOpen(r)) return <ReqTag r={r} />;
  const p = phase(r);
  return <span className={['check', 'back', 'exc', 'finance'].includes(p) ? tag.wait : p === 'use' ? tag.ok : tag.sel}>{PHASE[p][0]}</span>;
}
export function AssetTag({ a }: { a: Asset }) {
  const c = a.status === OFF ? tag.dim : a.status === BAD ? tag.red : a.status === FIX || a.chk ? tag.wait : a.status === OUT || a.status === USE ? tag.ok : a.status === RES ? tag.sel : tag.plain;
  return <span className={c}>{a.status}{a.chk && ', ждёт проверки'}</span>;
}
export function LineTag({ st }: { st: LineSt }) {
  const c = st === 'Выдано' ? tag.ok : st === 'Возвращено' ? tag.dim : st === 'Проверка' || st === 'На утверждении' ? tag.wait : tag.sel;
  return <span className={c}>{st === 'Проверка' ? 'Нужно подобрать' : st}</span>;
}
export function PurTag({ st }: { st: PurSt }) {
  const c = st === 'received' ? tag.ok : st === 'cancelled' ? tag.dim : st === 'rejected' ? tag.red : st === 'approval' ? tag.wait : tag.sel;
  return <span className={c}>{PST[st]}</span>;
}
/** Steps already passed, the present one and those ahead. */
export function Way({ list, at, label, end }: { list: string[]; at: number; label: string; end?: boolean }) {
  return (
    <ol className="m-0 mb-4 grid list-none auto-cols-fr grid-flow-col rounded-xl border border-rule bg-card p-0 py-3 max-sm:px-1" aria-label={label}>
      {list.map((t, i) => {
        const done = i < at || (end && i === at), now = i === at && !end;
        return (
          <li key={t} aria-current={now ? 'step' : undefined} className="relative flex flex-col items-center gap-1 text-center">
            {i > 0 && <span aria-hidden="true" className={cx('absolute top-3 right-[calc(50%+16px)] left-[calc(-50%+16px)] h-px', i <= at ? 'bg-ok' : 'bg-field/50')} />}
            <span className={cx('grid size-6 place-items-center rounded-full border text-2xs font-semibold tabular-nums', done ? 'border-ok bg-okbg text-ok' : now ? 'border-acc bg-acc text-white' : 'border-field text-mute')}>{done ? <Check size={14} strokeWidth={2.5} /> : i + 1}</span>
            <span className={cx('text-2xs leading-tight', now ? 'font-medium text-accink' : done ? 'text-ink' : 'text-mute', !now && 'max-sm:hidden')}>{t}</span>
          </li>
        );
      })}
    </ol>
  );
}
/** Used share of a sum: spent, reserved, free. Says the same in words for screen readers. */
export function Bar({ total, spent, reserved, label }: { total: number; spent: number; reserved: number; label: string }) {
  // Over the plan the strip shows everything used, with the part beyond the plan in red.
  const used = spent + reserved, all = Math.max(total, used), p = (n: number) => (all > 0 ? Math.max(0, Math.min(100, (n / all) * 100)) : 0);
  return <div role="img" aria-label={label} className="relative flex h-2 overflow-hidden rounded-full bg-rule"><span className="bg-acc" style={{ width: p(spent) + '%' }} /><span className="bg-[#c98a1b]" style={{ width: p(reserved) + '%' }} />{used > total && <span className="absolute inset-y-0 right-0 border-l-2 border-l-card bg-bad" style={{ width: p(used - total) + '%' }} />}</div>;
}
/** Log of a request or purchase, newest first. */
export const LogList = ({ L }: { L: [number, string, string?][] }) => (
  <ul className="m-0 grid list-none gap-1.5 p-0">{L.slice().reverse().map(([t, m, by], i) => <li key={i} className="flex gap-3 max-sm:flex-col max-sm:gap-0"><span className="w-32 shrink-0 text-mute tabular-nums">{new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</span><span className="wrap-anywhere">{m}{by && <span className="block text-xs text-mute">{by}</span>}</span></li>)}</ul>
);
/** Mark of a field that has to be filled in. The field itself carries `required`. */
export const Star = () => <span className="text-bad" aria-hidden="true" title="Обязательное поле"> *</span>;
export const StarNote = () => <p className="col-span-full text-xs text-mute"><span className="text-bad">*</span> обязательные поля</p>;
/** Label over a field. */
export const L = ({ t, wide, req, children }: { t: string; wide?: boolean; req?: boolean; children: ReactNode }) => <label className={wide ? 'col-span-full' : undefined}><span className={lbl}>{t}{req && <Star />}</span>{children}</label>;

/** Inventory number drawn as the tag stuck on the equipment. */
export const Inv = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-field bg-card py-px pr-2 pl-1.5 text-xs font-semibold whitespace-nowrap text-ink tabular-nums before:size-[5px] before:rounded-full before:border before:border-field before:content-['']">{children}</span>
);

export const warSoon = (a: Asset) => { const w = daysTo(a.war); return a.status !== OFF && w !== null && w >= 0 && w <= 90; };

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

/** Button that opens the confirmation window before acting. */
export function Confirm({ onConfirm, ask, text, ok, bad = true, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { onConfirm: () => unknown; ask: string; text?: ReactNode; ok: string; bad?: boolean; children: ReactNode }) {
  return <button type="button" {...rest} onClick={(e) => { e.stopPropagation(); sure({ title: ask, text, ok, bad }, async () => { await onConfirm(); return true; }); }}>{children}</button>;
}

/** Rare actions behind a "more" button. The list goes away after the click is over: removed earlier, the pressed item would never get it. */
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
      {open && <div onClickCapture={(e) => { if ((e.target as HTMLElement).closest('button')) { b.current?.focus(); setTimeout(() => setOpen(false)); } }} className="absolute top-full right-0 z-6 mt-1 grid w-max max-w-[300px] rounded-lg border border-rule bg-card p-1 shadow-pop [&_button]:justify-start [&_button]:border-transparent [&_button]:bg-transparent [&_button]:text-left [&_button:hover]:bg-soft">{children}</div>}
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
