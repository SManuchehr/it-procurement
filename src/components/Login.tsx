// Sign-in screen: Google (popup, or in this tab), email and password, verification and no-access states.
import { useEffect, useState, type ReactNode } from 'react';
import { useAdConf } from '../lib/ad';
import { adSignIn, authMsg, emailSignIn, googlePopup, googleRedirect, logout, resendVerification, resetPassword, useGate } from '../lib/firebase';
import { btn, cx, note } from '../ui';
import { Logo } from './Logo';

const Box = ({ children }: { children: ReactNode }) => (
  <div id="login" className="fixed inset-0 z-30 flex items-center justify-center overflow-auto bg-side p-4" role="dialog" aria-modal="true" aria-label="Вход"><div className="flex w-[min(400px,100%)] flex-col gap-3 rounded-xl bg-card p-7 shadow-pop"><Logo className="mb-1 h-11 w-auto self-start text-ink" /><h1>IT-оборудование</h1>{children}</div></div>
);

export function Login() {
  const g = useGate(), ad = useAdConf(), [login, setLogin] = useState(''), [secret, setSecret] = useState(''), [busy, setBusy] = useState(false), [other, setOther] = useState(false);
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  useEffect(() => { if (g.phase === 'form') setErr(g.err); }, [g]);

  if (g.phase === 'in') return null;
  if (g.phase === 'loading') return <Box><p className={note}>Загрузка…</p></Box>;
  if (g.phase === 'unverified') return (
    <Box>
      <p>Почта <b>{g.email}</b> ещё не подтверждена. Откройте письмо со ссылкой подтверждения, затем обновите страницу.</p>
      <button type="button" className="justify-center" onClick={() => resendVerification().then(() => setErr('Письмо отправлено')).catch((e) => setErr(authMsg(e)))}>Отправить письмо ещё раз</button>
      <button type="button" onClick={logout}>Выйти</button>
      <p className="m-0 min-h-[1.2em] text-accink" role="alert">{err}</p>
    </Box>
  );
  if (g.phase === 'denied') return (
    <Box>
      <p>Вы вошли как <b>{g.email}</b>, но доступа к системе нет.</p>
      <p className={note}>{g.off ? g.off : g.pd ? 'База отклонила запрос: правила Firestore для приложения не опубликованы или в них ошибка (Firebase Console → Firestore Database → Rules).' : 'Попросите администратора добавить эту почту в «Настройки → Доступ».'}</p>
      <p className="mt-2 mb-0 text-2xs text-mute">Проверка: {g.diag}</p>
      <button type="button" onClick={logout}>Выйти</button>
    </Box>
  );

  const redir = () => { setErr('Переход на страницу входа Google…'); googleRedirect().catch((e) => setErr(authMsg(e))); };
  const popup = () => {
    setErr('Открывается окно Google…');
    const hint = setTimeout(() => setErr('Окно Google не появилось или не отвечает? Нажмите выше «Войти через Google в этой вкладке».'), 15000);
    googlePopup().then(() => { clearTimeout(hint); setErr(''); }).catch((e) => { clearTimeout(hint); setErr(authMsg(e)); });
  };
  return (
    <Box>
      <p className="text-mute">{ad.on && !other ? 'Войдите с логином и паролем от рабочего компьютера.' : ad.on ? 'Запасной вход: только для тех, чей доступ не связан с корпоративным логином.' : 'Войдите, чтобы открыть систему. Доступ выдаёт администратор.'}</p>
      {ad.on && !other && <form className="flex flex-col gap-2.5" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await adSignIn(login.trim(), secret); } catch (x: any) { setErr(x?.code ? authMsg(x) : x.message); } finally { setSecret(''); setBusy(false); } }}>
        <label className="flex flex-col gap-1 text-xs font-medium text-mute">Корпоративный логин<input autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus value={login} onChange={(e) => setLogin(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-mute">Пароль<input type="password" autoComplete="current-password" required value={secret} onChange={(e) => setSecret(e.target.value)} /></label>
        <button type="submit" className={cx(btn.hot, 'min-h-11 justify-center')} disabled={busy}>{busy ? 'Проверяю…' : 'Войти'}</button>
      </form>}
      {ad.on && !other && <><p className="m-0 min-h-[1.2em] text-accink" role="alert">{err}</p><button type="button" className={cx(btn.link, 'self-start')} onClick={() => { setErr(''); setOther(true); }}>Другой способ входа</button></>}
      {(!ad.on || other) && <>
      {ad.on && <button type="button" className={cx(btn.link, 'self-start')} onClick={() => { setErr(''); setOther(false); }}>Войти по корпоративному логину</button>}
      <button type="button" className={cx(!ad.on && btn.hot, 'min-h-11 justify-center')} onClick={popup}>Войти через Google</button>
      <button type="button" className={cx(btn.link, 'justify-center self-center')} onClick={redir}>Окно не открывается? Войти через Google в этой вкладке</button>
      <div className="mt-1.5 flex items-center gap-2.5 text-xs text-mute before:flex-1 before:border-t before:border-t-rule before:content-[''] after:flex-1 after:border-t after:border-t-rule after:content-['']">или по почте и паролю</div>
      <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); emailSignIn(email.trim(), pw).catch((x) => setErr(authMsg(x))); }}>
        <label className="flex flex-col gap-1 text-xs font-medium text-mute">Почта<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-mute">Пароль<input type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button type="submit">Войти</button>
      </form>
      <button type="button" className={cx(btn.link, 'justify-center self-start')} onClick={() => {
        const em = email.trim();
        if (!em) { setErr('Введите почту, затем нажмите «Забыли пароль?»'); return; }
        resetPassword(em).then(() => setErr('Если такая учётная запись есть, письмо для смены пароля отправлено')).catch((x) => setErr(authMsg(x)));
      }}>Забыли пароль?</button>
      <p className="m-0 min-h-[1.2em] text-accink" role="alert">{err}</p>
      </>}
    </Box>
  );
}
