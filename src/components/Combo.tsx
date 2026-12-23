// Text field with a searchable dropdown of reference values; can add a typed value to the reference list.
// With `strict` it is a plain drop-down: typing only searches, the value is always one of the list.
import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { changeDict, S } from '../lib/store';
import { dictList } from '../lib/logic';
import { DICTS } from '../lib/model';
import { can } from '../lib/roles';
import { norm } from '../lib/util';
import { cx } from '../ui';

const DLKEY: Record<string, string> = Object.fromEntries(DICTS.map(([k, , id]) => [id, k]));

/** Values of a list id: reference lists, or staff names for dl-emps. */
export function listValues(id: string): string[] {
  if (id === 'dl-emps') return Object.values(S.staff).map((p) => (p.gone ? '' : p.name || '')).filter(Boolean);
  if (id === 'dl-sup') return dictList('suppliers');
  const k = DLKEY[id];
  return k ? dictList(k).filter(Boolean) : [];
}

function Mark({ v, q }: { v: string; q: string }) {
  if (!q) return <>{v}</>;
  const i = v.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{v}</>;
  return <>{v.slice(0, i)}<mark className="bg-transparent font-semibold text-accink">{v.slice(i, i + q.length)}</mark>{v.slice(i + q.length)}</>;
}

const opt = 'cursor-pointer rounded-md px-2.5 py-2 leading-[1.3] hover:bg-soft';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & { list: string; value: string; onChange: (v: string) => void; strict?: boolean; /** A strict list that may still be extended from here. */ add?: boolean };

export function Combo({ list, value, onChange, strict, add, className = 'pr-8.5', ...rest }: Props) {
  const inp = useRef<HTMLInputElement>(null), pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(-1);
  /** Search text of a strict list; null while nothing is being typed. */
  const [find, setFind] = useState<string | null>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});

  const all = open ? listValues(list) : [];
  const raw = ((strict ? find : value) || '').trim(), q = norm(raw);
  const items = (q ? all.filter((v) => norm(v).includes(q)) : all).slice(0, 300);
  const key = DLKEY[list], canAdd = (!strict || add) && !!key && can('dicts') && !!raw && !all.some((v) => norm(v) === q);

  const place = () => {
    const el = inp.current; if (!el) return;
    const r = el.getBoundingClientRect(), below = innerHeight - r.bottom, above = r.top, w = Math.max(r.width, 220);
    const p: React.CSSProperties = { left: Math.max(8, Math.min(r.left, innerWidth - w - 8)), width: w };
    if (below >= 200 || below >= above) Object.assign(p, { top: r.bottom + 3, bottom: 'auto', maxHeight: Math.max(120, Math.min(300, below - 12)) });
    else Object.assign(p, { top: 'auto', bottom: innerHeight - r.top + 3, maxHeight: Math.max(120, Math.min(300, above - 12)) });
    setPos(p);
  };
  useLayoutEffect(() => { if (open) place(); }, [open, value]);
  useEffect(() => {
    if (!open) return;
    const sc = (e: Event) => { if (!pop.current?.contains(e.target as Node)) place(); };
    addEventListener('scroll', sc, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', sc, true); removeEventListener('resize', place); };
  }, [open]);
  useEffect(() => { setIdx(items.length && q ? 0 : strict ? items.indexOf(value) : -1); }, [strict ? find : value, open]);
  useEffect(() => { pop.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [idx]);

  const pick = (v: string) => { onChange(v); setFind(null); setOpen(false); };
  /** Leaving a strict list: an exact match is taken, anything else returns to the chosen value. */
  const leave = () => { if (strict && find !== null) { const hit = listValues(list).find((v) => norm(v) === q); if (hit) onChange(hit); setFind(null); } setOpen(false); };
  const addNew = () => {
    if (!key || !raw) return;
    pick(raw); changeDict(key, (L) => (L.some((v) => norm(v) === q) ? L : L.concat(raw)), '«' + raw + '» добавлено в справочник');
  };
  const count = items.length + (canAdd ? 1 : 0);

  return (
    <>
      <input
        {...rest} ref={inp} className={cx('bg-chevron bg-position-[right_12px_center] bg-no-repeat', className)} data-dl={list} value={(strict ? find : null) ?? value ?? ''} autoComplete="off" role="combobox" aria-expanded={open}
        aria-autocomplete="list" onChange={(e) => { if (strict) setFind(e.target.value); else onChange(e.target.value); setOpen(true); }}
        onFocus={(e) => { setOpen(true); if (strict) e.target.select(); }}
        onMouseDown={() => { if (document.activeElement === inp.current && !open) setOpen(true); }}
        onBlur={leave}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setOpen(true); e.preventDefault(); return; }
          if (!open) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); if (count) setIdx((idx + 1 + count) % count); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); if (count) setIdx((idx - 1 + count) % count); }
          else if (e.key === 'Enter') {
            if (idx >= 0 && idx < items.length) { e.preventDefault(); pick(items[idx]); }
            else if (canAdd) { e.preventDefault(); addNew(); }
            else if (strict) e.preventDefault();
            else setOpen(false);
          } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setFind(null); setOpen(false); }
          else if (e.key === 'Tab') leave();
        }}
      />
      {open && !rest.disabled && createPortal(
        <div id="cbpop" className="z-20 overflow-y-auto overscroll-contain rounded-lg border border-rule bg-card p-1 text-ink shadow-pop" role="listbox" ref={pop} style={{ position: 'fixed', ...pos }} onMouseDown={(e) => e.preventDefault()}>
          {items.length
            ? items.map((v, i) => <div key={v + i} className={cx(opt, i === idx && 'bg-sel')} role="option" aria-selected={i === idx} onClick={() => pick(v)}><Mark v={v} q={raw} /></div>)
            : <div className="px-2.5 py-2 text-mute">{all.length ? 'Нет совпадений.' : 'Список пока пуст.'}{key && !raw && !strict ? ' Начните печатать, чтобы добавить новое значение.' : ''}</div>}
          {canAdd && <div className={cx(opt, 'mt-0.5 border-t border-t-rule font-semibold text-accink', idx === items.length && 'bg-sel')} role="option" aria-selected={idx === items.length} onClick={addNew}>+ Добавить «{raw}» в справочник</div>}
        </div>,
        document.body,
      )}
    </>
  );
}
