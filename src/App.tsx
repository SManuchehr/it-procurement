// Shell: side menu with search, account and connection status; the current page, dialogs, toast.
import { useEffect, useState } from 'react';
import { BookOpen, ChartColumn, ClipboardList, Laptop, LogOut, Menu as Burger, Moon, RefreshCw, Search as Loupe, Settings as Gear, Sun, Users, X } from 'lucide-react';
import { S, hasDb, useStore, useToast, toastState } from './lib/store';
import { IROLES } from './lib/model';
import { logout } from './lib/firebase';
import { leave, mayLeave, useHash, VIEWS } from './components/nav';
import { Board } from './components/Board';
import { Request } from './components/Request';
import { Registry } from './components/Registry';
import { Staff, personKey } from './components/Staff';
import { Reports } from './components/Reports';
import { Dicts } from './components/Dicts';
import { Settings } from './components/Settings';
import { MoveDialog } from './components/MoveDialog';
import { Search } from './components/Search';
import { Logo } from './components/Logo';
import { Login } from './components/Login';
import { cx } from './ui';

const MAIN = [['doska', 'Заявки', ClipboardList], ['reestr', 'Реестр активов', Laptop], ['shtat', 'Сотрудники', Users], ['otchety', 'Отчёты', ChartColumn]] as const;
const MORE = [['spravochnik', 'Справочники', BookOpen], ['nastroiki', 'Настройки', Gear]] as const;

function Toast() {
  useToast();
  return <div id="toast" className={cx('pointer-events-none fixed bottom-5 left-1/2 z-40 w-max max-w-[min(560px,92vw)] -translate-x-1/2 rounded-lg bg-ink px-4 py-2.5 font-medium text-bg shadow-pop transition-opacity duration-200 motion-reduce:transition-none', toastState.on ? 'opacity-100' : 'opacity-0')} role="status" aria-live="polite">{toastState.msg}</div>;
}

const darkNow = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
const sideBtn = 'min-h-9 justify-start gap-2.5 border-transparent bg-transparent px-3 font-normal text-sidetext hover:bg-sidehov';

function ThemeButton() {
  const [dark, setDark] = useState(darkNow);
  useEffect(() => { const m = matchMedia('(prefers-color-scheme: dark)'), f = () => setDark(darkNow()); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const flip = () => { const v = dark ? 'light' : 'dark'; document.documentElement.dataset.theme = v; try { localStorage.setItem('itp-theme', v); } catch { /* storage is off: the choice lasts until reload */ } setDark(!dark); };
  return <button type="button" className={sideBtn} onClick={flip}>{dark ? <Sun size={18} /> : <Moon size={18} />}{dark ? 'Светлая тема' : 'Тёмная тема'}</button>;
}

/** True once a newer build is on the site: people keep this page open for days. */
function useNewBuild() {
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const mine = document.querySelector<HTMLScriptElement>('script[type=module][src*="assets/"]')?.src.split('/').pop();
    let last = Date.now();
    const look = () => {
      if (document.hidden || !mine || Date.now() - last < 6e5) return;
      last = Date.now();
      fetch('./?' + last, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).then((t) => { if (/assets\/index-/.test(t) && !t.includes(mine)) setFresh(true); }).catch(() => { /* offline: look again later */ });
    };
    document.addEventListener('visibilitychange', look); const t = setInterval(look, 9e5);
    return () => { document.removeEventListener('visibilitychange', look); clearInterval(t); };
  }, []);
  return fresh;
}
function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => { const f = () => setOn(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f); }; }, []);
  return on;
}

export function App({ firebase }: { firebase: boolean }) {
  useStore();
  const fresh = useNewBuild(), online = useOnline() || !firebase;
  const h = useHash(), [menu, setMenu] = useState(false), [srch, setSrch] = useState(false);
  const req = h.startsWith('z-') ? h.slice(2) : null;
  const view = req ? 'z' : (VIEWS as readonly string[]).includes(h) ? h : 'doska';
  useEffect(() => { window.scrollTo(0, 0); setMenu(false); }, [h]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') { e.preventDefault(); if (!document.getElementById('login')) setSrch((v) => !v); }
      if (e.key === 'Escape') setMenu(false);
    };
    const bye = (e: BeforeUnloadEvent) => { if (leave.dirty || (hasDb() && S.pending)) e.preventDefault(); };
    addEventListener('keydown', key); addEventListener('beforeunload', bye);
    return () => { removeEventListener('keydown', key); removeEventListener('beforeunload', bye); };
  }, []);

  const title = view === 'z' ? 'Заявка' : [...MAIN, ...MORE].find(([k]) => k === view)![1];
  useEffect(() => { document.title = title + ' · IT-оборудование'; }, [title]);
  const bad = !online || /недоступна/.test(S.mode), wait = /…$/.test(S.mode) || (firebase && S.pending > 0);
  const state = !online ? 'Нет связи' + (S.pending ? ': не закрывайте вкладку, есть несохранённое' : '') : /недоступна|…$/.test(S.mode) || !firebase ? S.mode : S.pending ? 'Сохранение…' : 'Общая база подключена';
  const link = ([k, l, Ico]: (typeof MAIN)[number] | (typeof MORE)[number]) => {
    const on = view === k || (view === 'z' && k === 'doska');
    return <a key={k} href={'#' + k} aria-current={on ? 'page' : undefined} onClick={(e) => { if (!mayLeave()) e.preventDefault(); else setMenu(false); }} className={cx('flex min-h-10 items-center gap-2.5 rounded-lg px-3 no-underline focus-visible:outline-white', on ? 'bg-sidesel font-medium text-white' : 'text-sidetext hover:bg-sidehov')}><Ico size={18} />{l}</a>;
  };

  return (
    <>
      <div className="grid min-h-dvh grid-cols-[224px_minmax(0,1fr)] max-lg:grid-cols-1 max-lg:grid-rows-[auto_1fr]">
        <div className="sticky top-0 z-5 hidden items-center justify-between bg-side px-2 py-1.5 text-white max-lg:flex">
          <button type="button" className="size-11 border-transparent bg-transparent p-0 text-white hover:bg-sidehov" aria-label="Открыть меню" aria-expanded={menu} onClick={() => setMenu(true)}><Burger size={22} /></button>
          <span className="flex items-center gap-2.5 font-semibold"><Logo className="h-5 w-auto" />IT-оборудование</span>
          <button type="button" className="size-11 border-transparent bg-transparent p-0 text-white hover:bg-sidehov" aria-label="Поиск" onClick={() => setSrch(true)}><Loupe size={20} /></button>
        </div>
        {menu && <div className="fixed inset-0 z-6 bg-[rgb(12_17_34/.5)] lg:hidden" onClick={() => setMenu(false)} />}
        <aside className={cx('sticky top-0 flex h-dvh flex-col gap-1 overflow-y-auto bg-side px-3 py-4 text-sidetext max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-7 max-lg:w-[270px]', !menu && 'max-lg:hidden')}>
          <div className="mb-3 flex items-center justify-between pl-3">
            <a href="#doska" onClick={(e) => { if (!mayLeave()) e.preventDefault(); }} className="flex items-center gap-2.5 text-base leading-tight font-semibold text-white no-underline focus-visible:outline-white"><Logo className="h-[22px] w-auto shrink-0" />IT-оборудование</a>
            <button type="button" className="size-9 border-transparent bg-transparent p-0 text-sidetext hover:bg-sidehov lg:hidden" aria-label="Закрыть меню" onClick={() => setMenu(false)}><X size={20} /></button>
          </div>
          <button type="button" className="mb-3 justify-start gap-2.5 border-sidesel bg-sidehov px-3 font-normal text-sidetext hover:bg-sidesel" onClick={() => { setMenu(false); setSrch(true); }}><Loupe size={16} />Найти<kbd className="ml-auto font-sans text-2xs text-sidemute">Ctrl K</kbd></button>
          <nav className="grid gap-0.5" aria-label="Разделы">{MAIN.map(link)}</nav>
          <nav className="mt-auto grid gap-0.5 pt-4" aria-label="Справочники и настройки">{MORE.map(link)}</nav>
          <ThemeButton />
          {fresh && <button type="button" className="justify-start gap-2.5 border-sidesel bg-sidesel px-3 text-white hover:bg-sidehov" onClick={() => location.reload()}><RefreshCw size={18} />Обновить приложение</button>}
          <div className="mt-2 grid gap-1 border-t border-t-sidehov px-3 pt-3 text-2xs text-sidemute">
            {S.me && <div className="flex items-center justify-between gap-2"><span className="truncate"><b className="block truncate text-xs font-medium text-white" title={S.me.email}>{S.me.name}</b>{IROLES[S.me.role]}</span><button type="button" className="size-9 border-transparent bg-transparent p-0 text-sidetext hover:bg-sidehov" aria-label="Выйти" title="Выйти" onClick={() => { if (mayLeave()) { leave.dirty = false; logout(); } }}><LogOut size={18} /></button></div>}
            <span className={cx('flex gap-1.5 before:mt-[5px] before:size-2 before:shrink-0 before:rounded-full before:content-[\'\']', bad ? 'text-[#ffb3ab] before:bg-[#ff8278]' : wait ? 'before:bg-[#f3c274]' : 'before:bg-[#5fd0a0]')} role="status">{state}</span>
          </div>
        </aside>
        <main className="px-6 py-5 max-sm:px-4 max-sm:py-4">
          <div className="mx-auto max-w-[1440px]">
            {view === 'z' ? <Request key={req!} id={req!} /> : view === 'reestr' ? <Registry /> : view === 'shtat' ? <Staff key={personKey()} /> : view === 'otchety' ? <Reports /> : view === 'spravochnik' ? <Dicts /> : view === 'nastroiki' ? <Settings /> : <Board />}
          </div>
        </main>
      </div>
      <MoveDialog />
      {srch && <Search onClose={() => setSrch(false)} />}
      <Toast />
      {firebase && <Login />}
    </>
  );
}
