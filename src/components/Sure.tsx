// The one confirmation window: every action that moves a request, a purchase, money or equipment goes through it.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { btn, cx, lbl } from '../ui';

export interface Question {
  title: string;
  /** What will happen, in one or two sentences, and the facts to check. */
  text?: ReactNode; rows?: [string, ReactNode][];
  /** Names the action on the button. */
  ok: string; bad?: boolean;
  /** Label of a text that has to be written before the action. */
  why?: string;
  /** Only tells something: one button that closes the window. */
  info?: boolean;
}
interface Open extends Question { run: (why: string) => Promise<unknown>; done: (r: any) => void; n: number }
let now: Open | null = null, count = 0;
const subs = new Set<() => void>(), tell = () => subs.forEach((f) => f());
/** Ask, then run. Resolves to the result of the action, or undefined when the person changed their mind. The window stays open when the action was refused. */
export const sure = <R,>(q: Question, run: (why: string) => Promise<R>): Promise<R | undefined> => new Promise((done) => { now?.done(undefined); now = { ...q, run, done, n: ++count }; tell(); });

export function Sure() {
  const q = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);
  return q && <Window key={q.n} q={q} />;
}
function Window({ q }: { q: Open }) {
  const box = useRef<HTMLFormElement>(null), [why, setWhy] = useState(''), [busy, setBusy] = useState(false), lock = useRef(false);
  const shut = (r?: unknown) => { if (now === q) { now = null; tell(); } q.done(r); };
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; (box.current?.querySelector<HTMLElement>('textarea') || box.current?.querySelector<HTMLElement>('[type=submit]'))?.focus();
    // Caught before the side panel underneath can see it.
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!lock.current) shut(); return; }
      if (e.key !== 'Tab') return;
      e.preventDefault(); e.stopPropagation();
      const f = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled),textarea')], i = f.indexOf(document.activeElement as HTMLElement);
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    };
    // The question belongs to its page: leaving the page takes it back.
    const gone = () => { if (!lock.current) shut(); };
    addEventListener('keydown', key, true); addEventListener('hashchange', gone);
    return () => { removeEventListener('keydown', key, true); removeEventListener('hashchange', gone); document.body.style.overflow = overflow; if (was?.isConnected) was.focus(); };
  }, []);
  const go = async () => {
    if (lock.current || (q.why && !why.trim())) return;
    lock.current = true; setBusy(true);
    let r: unknown; try { r = await q.run(why.trim()); } finally { lock.current = false; setBusy(false); }
    if (r !== undefined) shut(r);
  };
  const rows = (q.rows || []).filter(([, v]) => v || v === 0);
  return (
    <div className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-[rgb(12_17_34/.5)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy && !why) shut(); }}>
      <form ref={box} role="alertdialog" aria-modal="true" aria-labelledby="sure-t" aria-describedby="sure-d" className="w-full max-w-[460px] rounded-xl bg-card p-5 text-ink shadow-pop starting:scale-97 starting:opacity-0 transition-[scale,opacity] duration-150 ease-out motion-reduce:transition-none" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); go(); }}>
        <h2 id="sure-t" className="wrap-anywhere">{q.title}</h2>
        <div id="sure-d">
          {q.text && <p className="mt-2 text-mute wrap-anywhere">{q.text}</p>}
          {rows.length > 0 && <dl className="m-0 mt-3 grid grid-cols-[minmax(90px,auto)_1fr] gap-x-4 gap-y-1.5 rounded-lg bg-soft px-3.5 py-3 [&_dd]:m-0 [&_dd]:font-medium [&_dd]:wrap-anywhere [&_dt]:text-mute">{rows.map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        </div>
        {q.why && <label className="mt-3 block"><span className={lbl}>{q.why}<span className="text-bad" aria-hidden="true"> *</span></span><textarea rows={3} required value={why} onChange={(e) => setWhy(e.target.value)} /></label>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {!q.info && <button type="button" disabled={busy} onClick={() => shut()}>Отмена</button>}
          <button type="submit" className={q.bad ? 'border-bad bg-bad text-card hover:border-bad hover:bg-bad hover:opacity-90' : btn.hot} disabled={busy || (!!q.why && !why.trim())}>{busy ? 'Выполняется…' : q.ok}</button>
        </div>
      </form>
    </div>
  );
}
