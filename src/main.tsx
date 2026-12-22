import { createRoot } from 'react-dom/client';
import { App } from './App';
import { attachDb, loadLocal, setMode, toast } from './lib/store';
import { connectFirebase, type FbConfig } from './lib/firebase';
import { PAPERCSS } from './lib/docs';
import './tailwind.css';

declare global { interface Window { FB?: FbConfig | null } }

const st = document.createElement('style');
st.textContent = PAPERCSS;
document.head.append(st);

addEventListener('error', (e) => toast('Ошибка в приложении: ' + (e.message || e), 10000));
addEventListener('unhandledrejection', (e) => toast('Ошибка в приложении: ' + ((e.reason && e.reason.message) || e.reason), 10000));

// `npm run dev:local` ignores config.js and keeps data in this browser (for testing without sign-in).
const cfg = window.FB && window.FB.apiKey && !import.meta.env.VITE_LOCAL ? window.FB : null;
if (!cfg) { loadLocal(); setMode('Данные хранятся в этом браузере'); }
else {
  setMode('Подключение…');
  connectFirebase(cfg).then(attachDb).catch((e) => setMode('Общая база недоступна: ' + (e.message || e)));
}

createRoot(document.getElementById('root')!).render(<App firebase={!!cfg} />);
