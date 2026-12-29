// Hand prepared documents over: the system window with applications, or a letter / chat with the file downloaded beside it.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Download, FileText, LoaderCircle, Mail, MessageCircle, Send, Share2, X } from 'lucide-react';
import { S, toast } from '../lib/store';
import { canShare, gmail, mailto, save } from '../lib/send';
import { btn, cx, lbl, note } from '../ui';

export interface Parcel { title: string; to?: string; files: () => Promise<File[]> }
let now: Parcel | null = null;
const subs = new Set<() => void>(), set = (p: Parcel | null) => { now = p; subs.forEach((f) => f()); };
export const openSend = (p: Parcel) => set(p);
export function SendDialog() {
  const p = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);
  return p && <Window key={p.title} p={p} />;
}
const size = (n: number) => (n > 1e6 ? (n / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(n / 1024)) + ' КБ');

function Window({ p }: { p: Parcel }) {
  const box = useRef<HTMLDivElement>(null), [files, setFiles] = useState<File[] | null>(null), [err, setErr] = useState(''), [to, setTo] = useState(p.to || ''), [msg, setMsg] = useState('Здравствуйте! Направляю: ' + p.title + '.'), [told, setTold] = useState('');
  useEffect(() => {
    let on = true; p.files().then((f) => { if (on) setFiles(f); }).catch((e) => { if (on) setErr(/^Шаблон/.test(e?.message) ? e.message : 'Файл не подготовлен. Проверьте интернет и повторите.'); });
    const was = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; box.current?.focus();
    // Caught before the side panel underneath can see it.
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); set(null); return; }
      if (e.key !== 'Tab') return; e.stopPropagation();
      const f = [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea')], i = f.indexOf(document.activeElement as HTMLElement);
      if (i < 0 || i === (e.shiftKey ? 0 : f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus(); }
    };
    const gone = () => set(null); addEventListener('keydown', key, true); addEventListener('hashchange', gone);
    return () => { on = false; removeEventListener('keydown', key, true); removeEventListener('hashchange', gone); document.body.style.overflow = overflow; if (was?.isConnected) was.focus(); };
  }, []);
  const share = async () => {
    try { await navigator.share({ files: files!, title: p.title, text: msg }); set(null); toast('Передано в выбранное приложение'); }
    catch (e: any) { if (e?.name !== 'AbortError') setErr('Окно приложений не открылось. Отправьте одним из способов ниже.'); }
  };
  const by = (name: string, href: string) => {
    save(files!); setTold(name);
    const l = document.createElement('a'); l.href = href; if (!href.startsWith('mailto:')) { l.target = '_blank'; l.rel = 'noopener'; } document.body.append(l); l.click(); l.remove();
  };
  const chat = (name: string, href: string) => { navigator.clipboard?.writeText(msg).catch(() => {}); by(name, href); };
  const sys = !!files && canShare(files), names = files?.map((f) => '«' + f.name + '»').join(', ');
  return (
    <div className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-[rgb(12_17_34/.5)] p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) set(null); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="send-t" className="w-full max-w-[520px] rounded-xl bg-card p-5 text-ink shadow-pop outline-none!">
        <div className="flex items-start justify-between gap-3"><h2 id="send-t">Отправить</h2><button type="button" className={cx(btn.icon, '-mt-1.5 -mr-1.5 shrink-0')} aria-label="Закрыть" onClick={() => set(null)}><X size={20} /></button></div>
        <ul className="m-0 mt-2 grid list-none gap-1 rounded-lg bg-soft px-3.5 py-2.5" role="status">
          {files ? files.map((f) => <li key={f.name} className="flex items-center gap-2"><FileText size={16} className="shrink-0 text-mute" /><span className="min-w-0 flex-1 wrap-anywhere">{f.name}</span><span className={cx(note, 'whitespace-nowrap')}>{size(f.size)}</span></li>) : <li className="flex items-center gap-2 text-mute">{err ? p.title : <><LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" />Готовлю файл…</>}</li>}
        </ul>
        {err && <p className="mt-2 rounded-lg bg-badbg px-3 py-2" role="alert">{err}</p>}
        <label className="mt-3.5 block"><span className={lbl}>Кому (для почты)</span><input type="email" multiple list="send-to" autoComplete="off" value={to} placeholder="Можно не заполнять" onChange={(e) => setTo(e.target.value)} /></label>
        <datalist id="send-to">{Object.values(S.staff).filter((x) => x.mail && !x.gone).map((x) => <option key={x.id} value={x.mail}>{x.name}</option>)}{Object.values(S.sups).filter((x) => x.mail && !x.off).map((x) => <option key={x.id} value={x.mail}>{x.name}</option>)}</datalist>
        <label className="mt-3 block"><span className={lbl}>Сообщение</span><textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
        {sys && <div className="mt-4"><button type="button" className={cx(btn.hot, 'w-full')} onClick={share}><Share2 size={16} />Выбрать приложение</button><p className={cx(note, 'mt-1.5')}>Откроется список приложений этого устройства: Telegram, WhatsApp, почта. Файл прикрепится сам.</p></div>}
        <div className="mt-4 border-t border-t-rule pt-3.5">
          <p className={cx(note, 'mb-2')}>{sys ? 'Или скачать файл и открыть:' : 'Файл скачается, прикрепите его в открывшемся окне:'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!files} onClick={() => by('письму', gmail(to, p.title, msg))}><Mail size={16} />Gmail</button>
            <button type="button" disabled={!files} onClick={() => by('письму', mailto(to, p.title, msg))}><Mail size={16} />Outlook и другая почта</button>
            <button type="button" disabled={!files} onClick={() => chat('чату', 'https://web.telegram.org/a/')}><Send size={16} />Telegram</button>
            <button type="button" disabled={!files} onClick={() => chat('чату', 'https://web.whatsapp.com/')}><MessageCircle size={16} />WhatsApp</button>
            <button type="button" className={btn.quiet} disabled={!files} onClick={() => { save(files!); set(null); }}><Download size={16} />Только скачать</button>
          </div>
          {told && <p className="mt-3 rounded-lg bg-waitbg px-3 py-2" role="status">Осталось прикрепить к {told} {names} из папки «Загрузки».{told === 'чату' && ' Текст сообщения скопирован, вставьте его в чат.'}</p>}
        </div>
      </div>
    </div>
  );
}
