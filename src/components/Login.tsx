// Sign-in screen: Google (popup, or in this tab), email and password, verification and no-access states.
import { useEffect, useState, type ReactNode } from 'react';
import { authMsg, emailSignIn, googlePopup, googleRedirect, logout, resendVerification, resetPassword, useGate } from '../lib/firebase';

const Box = ({ children }: { children: ReactNode }) => (
  <div id="login" className="on" role="dialog" aria-modal="true" aria-label="Вход"><div className="lbx"><h1>IT-оборудование</h1>{children}</div></div>
);

export function Login() {
  const g = useGate();
  const [err, setErr] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  useEffect(() => { if (g.phase === 'form') setErr(g.err); }, [g]);

  if (g.phase === 'in') return null;
  if (g.phase === 'loading') return <Box><p className="note">Загрузка…</p></Box>;
  if (g.phase === 'unverified') return (
    <Box>
      <p>Почта <b>{g.email}</b> ещё не подтверждена. Откройте письмо со ссылкой подтверждения, затем обновите страницу.</p>
      <button type="button" onClick={() => resendVerification().then(() => setErr('Письмо отправлено')).catch((e) => setErr(authMsg(e)))}>Отправить письмо ещё раз</button>
      <button type="button" className="ghost" onClick={logout}>Выйти</button>
      <p className="err" role="alert">{err}</p>
    </Box>
  );
  if (g.phase === 'denied') return (
    <Box>
      <p>Вы вошли как <b>{g.email}</b>, но доступа к системе нет.</p>
      <p className="note">{g.pd ? 'База отклонила запрос: правила Firestore для приложения не опубликованы или в них ошибка (Firebase Console → Firestore Database → Rules).' : 'Попросите администратора добавить эту почту в «Настройки → Доступ к системе».'}</p>
      <p className="note" style={{ fontSize: 12 }}>Проверка: {g.diag}</p>
      <button type="button" className="ghost" onClick={logout}>Выйти</button>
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
      <p className="note" style={{ margin: 0 }}>Войдите, чтобы открыть систему. Доступ выдаёт администратор.</p>
      <button type="button" className="hot" onClick={popup}>Войти через Google</button>
      <button type="button" className="linkbtn" style={{ alignSelf: 'center' }} onClick={redir}>Окно не открывается? Войти через Google в этой вкладке</button>
      <div className="or">или по почте и паролю</div>
      <form onSubmit={(e) => { e.preventDefault(); emailSignIn(email.trim(), pw).catch((x) => setErr(authMsg(x))); }}>
        <label>Почта<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Пароль<input type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
        <button type="submit">Войти</button>
      </form>
      <button type="button" className="linkbtn" style={{ alignSelf: 'flex-start' }} onClick={() => {
        const em = email.trim();
        if (!em) { setErr('Введите почту, затем нажмите «Забыли пароль?»'); return; }
        resetPassword(em).then(() => setErr('Если такая учётная запись есть, письмо для смены пароля отправлено')).catch((x) => setErr(authMsg(x)));
      }}>Забыли пароль?</button>
      <p className="err" role="alert">{err}</p>
    </Box>
  );
}
