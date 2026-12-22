// Small shared pieces: figures row, status tags, two-click confirm button.
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { daysTo } from '../lib/util';
import type { Asset, Req } from '../lib/model';

export function Figs({ list }: { list: [number, string, boolean?][] }) {
  return <div className="figs">{list.map(([v, l, hot], i) => <div key={i} className={'fig1 ' + (hot ? 'hot' : '')}><div className="big">{v}</div><span>{l}</span></div>)}</div>;
}

export function ReqTag({ r }: { r: Req }) {
  const c = r.status === 'Отклонена' ? 'red' : r.status === 'Закрыта' ? 'dim' : r.status === 'В эксплуатации' ? 'ok' : '';
  return <span className={'tag ' + c}>{r.status}</span>;
}

export function AssetTag({ a }: { a: Asset }) {
  const w = daysTo(a.war);
  const c = a.status === 'Списан' ? 'dim' : a.status === 'В ремонте' ? 'red' : a.status === 'Выдан' ? 'ok' : '';
  return (
    <>
      <span className={'tag ' + c}>{a.status}</span>
      {a.status !== 'Списан' && w !== null && w <= 90 && <> <span className={'tag ' + (w < 0 ? 'dim' : 'red')}>{w < 0 ? 'гарантия истекла' : 'гарантия ' + w + ' дн.'}</span></>}
    </>
  );
}

/** Button that asks for a second click before acting. */
export function Confirm({ onConfirm, ask, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { onConfirm: () => void; ask: string; children: ReactNode }) {
  const [sure, setSure] = useState(false);
  return <button type="button" {...rest} onClick={() => { if (sure) { setSure(false); onConfirm(); } else setSure(true); }} onBlur={() => setSure(false)}>{sure ? ask : children}</button>;
}

export const Smp = ({ on }: { on?: boolean }) => (on ? <span className="smp">пример</span> : null);
