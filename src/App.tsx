// Shell: header with navigation and connection status, the current page, dialogs, toast.
import { useEffect } from 'react';
import { S, useStore, useToast, toastState } from './lib/store';
import { IROLES } from './lib/model';
import { logout } from './lib/firebase';
import { useHash, VIEWS } from './components/nav';
import { Board } from './components/Board';
import { Request } from './components/Request';
import { Registry } from './components/Registry';
import { Staff } from './components/Staff';
import { Reports } from './components/Reports';
import { Dicts } from './components/Dicts';
import { Settings } from './components/Settings';
import { MoveDialog } from './components/MoveDialog';
import { Login } from './components/Login';
import { btn, cx } from './ui';

export const VERSION = 'версия 2.0 (React) · 22.12.2026';
const NAV: [string, string][] = [['doska', 'Заявки'], ['reestr', 'Реестр активов'], ['shtat', 'Сотрудники'], ['otchety', 'Отчёты'], ['spravochnik', 'Справочники'], ['nastroiki', 'Настройки']];

function Toast() {
  useToast();
  return <div id="toast" className={cx('pointer-events-none fixed bottom-5 left-1/2 z-9 max-w-[min(560px,92vw)] -translate-x-1/2 rounded-lg bg-ink px-4.5 py-3 font-medium text-bg transition-opacity duration-200 motion-reduce:transition-none', toastState.on ? 'opacity-100' : 'opacity-0')} role="status" aria-live="polite">{toastState.msg}</div>;
}

export function App({ firebase }: { firebase: boolean }) {
  useStore();
  const h = useHash();
  const req = h.startsWith('z-') ? h.slice(2) : null;
  const view = req ? 'z' : (VIEWS as readonly string[]).includes(h) ? h : 'doska';
  useEffect(() => { window.scrollTo(0, 0); }, [h]);

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b-2 border-b-ink px-[max(4vw,16px)] py-3.5">
        <a className="font-title text-2xl font-extrabold no-underline" href="#doska">IT-оборудование</a>
        <nav className="flex flex-wrap gap-1.5">{NAV.map(([k, l]) => <a key={k} href={'#' + k} className={cx('rounded-lg px-3.5 py-2.5 font-medium no-underline', (view === k || (view === 'z' && k === 'doska')) && 'bg-ink text-bg')}>{l}</a>)}</nav>
        <span className="text-xs text-mute">{S.mode}</span>
        {S.me && <span className="text-xs text-mute">{S.me.name} · {IROLES[S.me.role]} <button type="button" className={btn.link} onClick={logout}>Выйти</button></span>}
        <span className="text-xs text-mute" title="Версия приложения">{VERSION}</span>
      </header>
      <main className="px-[max(4vw,16px)] py-[clamp(20px,3vw,40px)]">
        <div className="mx-auto max-w-[1320px]">
          {view === 'z' ? <Request key={req!} id={req!} /> : view === 'reestr' ? <Registry /> : view === 'shtat' ? <Staff /> : view === 'otchety' ? <Reports /> : view === 'spravochnik' ? <Dicts /> : view === 'nastroiki' ? <Settings /> : <Board />}
        </div>
      </main>
      <MoveDialog />
      <Toast />
      {firebase && <Login />}
    </>
  );
}
