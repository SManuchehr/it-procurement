import { createRoot } from 'react-dom/client';
import { App } from './App';
import { setMode, toast, openLocal } from './lib/store';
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
const stand: FbConfig | null = import.meta.env.DEV && import.meta.env.VITE_EMU ? { apiKey: 'stand', authDomain: 'localhost', projectId: 'demo-gateway', appId: 'stand' } : null;
const cfg = stand || (window.FB && window.FB.apiKey && !import.meta.env.VITE_LOCAL ? window.FB : null);
if (!cfg) openLocal();
else {
  setMode('Подключение…');
  try { connectFirebase(cfg); } catch (e: any) { setMode('Общая база недоступна: ' + (e.message || e)); }
}

createRoot(document.getElementById('root')!).render(<App firebase={!!cfg} />);
