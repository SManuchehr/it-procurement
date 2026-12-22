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

export const VERSION = 'версия 2.0 (React) · 22.12.2026';
const NAV: [string, string][] = [['doska', 'Заявки'], ['reestr', 'Реестр активов'], ['shtat', 'Сотрудники'], ['otchety', 'Отчёты'], ['spravochnik', 'Справочники'], ['nastroiki', 'Настройки']];

function Toast() {
  useToast();
  return <div id="toast" className={toastState.on ? 'on' : ''} role="status" aria-live="polite">{toastState.msg}</div>;
}

export function App({ firebase }: { firebase: boolean }) {
  useStore();
  const h = useHash();
  const req = h.startsWith('z-') ? h.slice(2) : null;
  const view = req ? 'z' : (VIEWS as readonly string[]).includes(h) ? h : 'doska';
  useEffect(() => { window.scrollTo(0, 0); }, [h]);

  return (
    <>
      <header className="top">
        <a className="brand" href="#doska">IT-оборудование</a>
        <nav>{NAV.map(([k, l]) => <a key={k} href={'#' + k} className={view === k || (view === 'z' && k === 'doska') ? 'on' : ''}>{l}</a>)}</nav>
        <span className="mode">{S.mode}</span>
        {S.me && <span className="mode">{S.me.name} · {IROLES[S.me.role]} <button type="button" className="linkbtn" onClick={logout}>Выйти</button></span>}
        <span className="mode" title="Версия приложения">{VERSION}</span>
      </header>
      <main className="band">
        <div className="wrap">
          {view === 'z' ? <Request key={req!} id={req!} /> : view === 'reestr' ? <Registry /> : view === 'shtat' ? <Staff /> : view === 'otchety' ? <Reports /> : view === 'spravochnik' ? <Dicts /> : view === 'nastroiki' ? <Settings /> : <Board />}
        </div>
      </main>
      <MoveDialog />
      <Toast />
      {firebase && <Login />}
    </>
  );
}
