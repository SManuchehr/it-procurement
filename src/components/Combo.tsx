// Text field with a searchable dropdown of reference values; can add a typed value to the reference list.
import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { S, saveDict, toast } from '../lib/store';
import { dictList } from '../lib/logic';
import { DICTS } from '../lib/model';
import { norm } from '../lib/util';

const DLKEY: Record<string, string> = Object.fromEntries(DICTS.map(([k, , id]) => [id, k]));

/** Values of a list id: reference lists, or staff names for dl-emps. */
export function listValues(id: string): string[] {
  if (id === 'dl-emps') return Object.values(S.staff).map((p) => p.name || '').filter(Boolean);
  const k = DLKEY[id];
  return k ? dictList(k).filter(Boolean) : [];
}

function Mark({ v, q }: { v: string; q: string }) {
  if (!q) return <>{v}</>;
  const i = v.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{v}</>;
  return <>{v.slice(0, i)}<mark>{v.slice(i, i + q.length)}</mark>{v.slice(i + q.length)}</>;
}

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & { list: string; value: string; onChange: (v: string) => void };

export function Combo({ list, value, onChange, ...rest }: Props) {
  const inp = useRef<HTMLInputElement>(null), pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(-1);
  const [pos, setPos] = useState<React.CSSProperties>({});

  const all = open ? listValues(list) : [];
  const raw = (value || '').trim(), q = norm(raw);
  const items = (q ? all.filter((v) => norm(v).includes(q)) : all).slice(0, 300);
  const key = DLKEY[list], canAdd = !!key && !!raw && !all.some((v) => norm(v) === q);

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
  useEffect(() => { setIdx(items.length && q ? 0 : -1); }, [value, open]);
  useEffect(() => { pop.current?.querySelector('.cbo.act')?.scrollIntoView({ block: 'nearest' }); }, [idx]);

  const pick = (v: string) => { onChange(v); setOpen(false); };
  const addNew = () => {
    if (!key || !raw) return;
    S.dict[key] = (S.dict[key] || []).concat(raw); saveDict();
    pick(raw); toast('«' + raw + '» добавлено в справочник');
  };
  const count = items.length + (canAdd ? 1 : 0);

  return (
    <>
      <input
        {...rest} ref={inp} data-dl={list} value={value ?? ''} autoComplete="off" role="combobox" aria-expanded={open}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onMouseDown={() => { if (document.activeElement === inp.current && !open) setOpen(true); }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { setOpen(true); e.preventDefault(); return; }
          if (!open) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); if (count) setIdx((idx + 1 + count) % count); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); if (count) setIdx((idx - 1 + count) % count); }
          else if (e.key === 'Enter') {
            if (idx >= 0 && idx < items.length) { e.preventDefault(); pick(items[idx]); }
            else if (canAdd) { e.preventDefault(); addNew(); }
            else setOpen(false);
          } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); }
          else if (e.key === 'Tab') setOpen(false);
        }}
      />
      {open && !rest.disabled && createPortal(
        <div id="cbpop" className="on" role="listbox" ref={pop} style={{ position: 'fixed', ...pos }} onMouseDown={(e) => e.preventDefault()}>
          {items.length
            ? items.map((v, i) => <div key={v + i} className={'cbo' + (i === idx ? ' act' : '')} role="option" aria-selected={i === idx} onClick={() => pick(v)}><Mark v={v} q={raw} /></div>)
            : <div className="cbe">{all.length ? 'Нет совпадений.' : 'Список пока пуст.'}{key && !raw ? ' Начните печатать, чтобы добавить новое значение.' : ''}</div>}
          {canAdd && <div className={'cbo cbadd' + (idx === items.length ? ' act' : '')} role="option" aria-selected={idx === items.length} onClick={addNew}>+ Добавить «{raw}» в справочник</div>}
        </div>,
        document.body,
      )}
    </>
  );
}
