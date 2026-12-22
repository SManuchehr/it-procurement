// Small shared pieces: figures row, status tags, two-click confirm button.
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { daysTo } from '../lib/util';
import type { Asset, Req } from '../lib/model';
import { cx } from '../ui';

const TAG = 'inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ';
export const tag = { plain: TAG + 'bg-soft', red: TAG + 'bg-acc text-white', ok: TAG + 'bg-ok text-card', dim: TAG + 'bg-soft opacity-70' };

export function Figs({ list }: { list: [number, string, boolean?][] }) {
  return (
    <div className="grid grid-cols-[repeat(5,minmax(0,auto))] gap-x-7 gap-y-2 max-lg:grid-cols-[repeat(3,minmax(0,auto))] max-sm:grid-cols-2">
      {list.map(([v, l, hot], i) => (
        <div key={i}>
          <div className={cx('font-title text-[clamp(34px,4vw,52px)] leading-[1.05] font-extrabold tracking-[-0.01em] tabular-nums', hot && 'text-accink')}>{v}</div>
          <span className="block max-w-[11em] text-xs text-mute">{l}</span>
        </div>
      ))}
    </div>
  );
}

export function ReqTag({ r }: { r: Req }) {
  const c = r.status === 'Отклонена' ? tag.red : r.status === 'Закрыта' ? tag.dim : r.status === 'В эксплуатации' ? tag.ok : tag.plain;
  return <span className={c}>{r.status}</span>;
}

export function AssetTag({ a }: { a: Asset }) {
  const w = daysTo(a.war);
  const c = a.status === 'Списан' ? tag.dim : a.status === 'В ремонте' ? tag.red : a.status === 'Выдан' ? tag.ok : tag.plain;
  return (
    <>
      <span className={c}>{a.status}</span>
      {a.status !== 'Списан' && w !== null && w <= 90 && <> <span className={w < 0 ? tag.dim : tag.red}>{w < 0 ? 'гарантия истекла' : 'гарантия ' + w + ' дн.'}</span></>}
    </>
  );
}

/** Button that asks for a second click before acting. */
export function Confirm({ onConfirm, ask, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { onConfirm: () => void; ask: string; children: ReactNode }) {
  const [sure, setSure] = useState(false);
  return <button type="button" {...rest} onClick={() => { if (sure) { setSure(false); onConfirm(); } else setSure(true); }} onBlur={() => setSure(false)}>{sure ? ask : children}</button>;
}

export const Smp = ({ on }: { on?: boolean }) => (on ? <span className="ml-1.5 rounded-sm border border-rule px-[5px] text-2xs font-medium text-mute">пример</span> : null);
