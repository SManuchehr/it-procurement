// Sign-in screen: Google (popup, or in this tab), email and password, verification and no-access states.
import { useEffect, useState, type ReactNode } from 'react';
import { authMsg, emailSignIn, googlePopup, googleRedirect, logout, resendVerification, resetPassword, useGate } from '../lib/firebase';
import { btn, cx, muted, note } from '../ui';

const Box = ({ children }: { children: ReactNode }) => (
  <div id="login" className="fixed inset-0 z-30 flex items-center justify-center overflow-auto bg-bg p-4" role="dialog" aria-modal="true" aria-label="Вход"><div className="flex w-[min(420px,100%)] flex-col gap-2.5 rounded-xl border-[1.5px] border-rule bg-card p-7"><h1 className="text-5xl">IT-оборудование</h1>{children}</div></div>
);

export function Login() {
  const g = useGate();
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
      <button type="button" className={cx(btn.ghost, 'justify-center')} onClick={logout}>Выйти</button>
      <p className="m-0 min-h-[1.2em] text-sm text-accink" role="alert">{err}</p>
    </Box>
  );
  if (g.phase === 'denied') return (
    <Box>
      <p>Вы вошли как <b>{g.email}</b>, но доступа к системе нет.</p>
      <p className={note}>{g.pd ? 'База отклонила запрос: правила Firestore для приложения не опубликованы или в них ошибка (Firebase Console → Firestore Database → Rules).' : 'Попросите администратора добавить эту почту в «Настройки → Доступ к системе».'}</p>
      <p className="mt-2 mb-0 text-2xs text-mute">Проверка: {g.diag}</p>
      <button type="button" className={cx(btn.ghost, 'justify-center')} onClick={logout}>Выйти</button>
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
      <p className={cx(muted, 'm-0')}>Войдите, чтобы открыть систему. Доступ выдаёт администратор.</p>
      <button type="button" className={cx(btn.hot, 'justify-center')} onClick={popup}>Войти через Google</button>
      <button type="button" className={cx(btn.link, 'justify-center self-center')} onClick={redir}>Окно не открывается? Войти через Google в этой вкладке</button>
      <div className="mt-1.5 flex items-center gap-2.5 text-xs text-mute before:flex-1 before:border-t before:border-t-rule before:content-[''] after:flex-1 after:border-t after:border-t-rule after:content-['']">или по почте и паролю</div>
      <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); emailSignIn(email.trim(), pw).catch((x) => setErr(authMsg(x))); }}>
        <label className="flex flex-col gap-1 text-sm text-mute">Почта<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="flex flex-col gap-1 text-sm text-mute">Пароль<input type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button type="submit" className="justify-center">Войти</button>
      </form>
      <button type="button" className={cx(btn.link, 'justify-center self-start')} onClick={() => {
        const em = email.trim();
        if (!em) { setErr('Введите почту, затем нажмите «Забыли пароль?»'); return; }
        resetPassword(em).then(() => setErr('Если такая учётная запись есть, письмо для смены пароля отправлено')).catch((x) => setErr(authMsg(x)));
      }}>Забыли пароль?</button>
      <p className="m-0 min-h-[1.2em] text-sm text-accink" role="alert">{err}</p>
    </Box>
  );
}
