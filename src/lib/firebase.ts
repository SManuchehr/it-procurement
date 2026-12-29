// Firebase: Google / email sign-in and the shared Firestore database.
import { useSyncExternalStore } from 'react';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, onAuthStateChanged, getRedirectResult, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  signInWithEmailAndPassword, signInWithCustomToken, setPersistence, browserSessionPersistence, sendPasswordResetEmail, sendEmailVerification, signOut, type Auth, type User,
} from 'firebase/auth';
import {
  connectFirestoreEmulator, getFirestore, collection, doc, onSnapshot, getDoc, getDocs, limit, orderBy, query, runTransaction, serverTimestamp, startAfter, where,
  type Firestore, type QueryConstraint,
} from 'firebase/firestore';
import { attachShared, emit, fill, fillSetting, S, setMode, setOlder, toast, type Account } from './store';
import { logLine, type Db, type Doc } from './db';
import { adConf, ask, setAdConf, watchSession, type AdLog } from './ad';
import { mailKey, type Tg, type TgState } from './tg';
import { can, isBase, roleDef, scopeOf } from './roles';

export interface FbConfig { apiKey: string; authDomain: string; projectId: string; storageBucket?: string; messagingSenderId?: string; appId: string; prefix?: string }

export type Gate =
  | { phase: 'loading' }
  | { phase: 'form'; err: string }
  | { phase: 'unverified'; email: string; err: string }
  | { phase: 'denied'; email: string; pd: boolean; diag: string; off?: string }
  | { phase: 'in' };

let gate: Gate = { phase: 'loading' };
const subs = new Set<() => void>();
const setGate = (g: Gate) => { gate = g; for (const f of subs) f(); };
export const useGate = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => gate);

let auth: Auth, base: Firestore, prefix = '';
let user: User | null = null;

const MSG: Record<string, string> = {
  'auth/invalid-credential': 'Неверная почта или пароль', 'auth/wrong-password': 'Неверная почта или пароль', 'auth/user-not-found': 'Неверная почта или пароль',
  'auth/too-many-requests': 'Слишком много попыток. Подождите несколько минут', 'auth/popup-closed-by-user': 'Окно входа закрыто', 'auth/cancelled-popup-request': 'Окно входа закрыто',
  'auth/popup-blocked': 'Браузер заблокировал окно входа: разрешите всплывающие окна для этого сайта',
  'auth/unauthorized-domain': 'Этот адрес не разрешён в настройках Firebase (Authentication → Settings → Authorized domains)',
  'auth/network-request-failed': 'Нет связи с сервером входа',
};
export const authMsg = (e: any) => (MSG[e && e.code] || (e && e.message) || String(e)) + (e && e.code ? ' (' + e.code + ')' : '');

const gprov = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
export const googleRedirect = () => signInWithRedirect(auth, gprov());
/** Popup first; falls back to a full-page redirect when the browser blocks popups. */
export const googlePopup = () => signInWithPopup(auth, gprov()).catch((e) => {
  if (e && ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) return googleRedirect();
  throw e;
});
export const emailSignIn = (email: string, pw: string) => signInWithEmailAndPassword(auth, email, pw);
/** Corporate login: the gateway checks it in Active Directory. The session lives until the browser is closed. */
export async function adSignIn(login: string, password: string) {
  const { token } = await ask<{ token: string }>('/login', { login, password });
  await setPersistence(auth, browserSessionPersistence); await signInWithCustomToken(auth, token);
}
/** Request to the gateway on behalf of the administrator. */
export const adAsk = async <R,>(path: string, body?: unknown, url?: string) => ask<R>(path, body, await user!.getIdToken(), 90000, url);
export const adLogs = async (n = 300): Promise<AdLog[]> => (await getDocs(query(collection(base, prefix + 'adlog'), orderBy('ts', 'desc'), limit(n)))).docs.map((d) => { const x = d.data(); return { ...x, id: d.id, at: x.ts?.toDate?.().toISOString() || '' } as AdLog; });
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const resendVerification = () => (user ? sendEmailVerification(user) : Promise.resolve());
/** The line about leaving is written while the server still knows the person; a bad connection does not hold them. */
export async function logout() {
  if (S.me) await Promise.race([logLine(fireDb(base, () => S.me, prefix), { act: 'Выход из системы', txt: S.me.name, kind: 'logout', mods: ['auth'] }), new Promise((r) => setTimeout(r, 2500))]).catch(() => { /* the former rules do not take such lines */ });
  try { localStorage.removeItem(SEEN); } catch { /* storage is off */ }
  await signOut(auth); location.reload();
}
const SEEN = 'itp-login';
/** One line for one sign-in: opening the page again or in a second tab is the same sign-in. */
function logLogin(db: Firestore, u: User, pre: string) {
  const id = u.uid + ' ' + u.metadata.lastSignInTime; try { if (localStorage.getItem(SEEN) === id) return; localStorage.setItem(SEEN, id); } catch { return; }
  logLine(fireDb(db, () => S.me, pre), { act: 'Вход в систему', txt: S.me!.name, kind: 'login', mods: ['auth'] }).catch(() => { /* the former rules do not take such lines */ });
}

/** Transactions on Firestore: the server checks the rules for the whole set and applies all of it or nothing. */
export function fireDb(db: Firestore, me: () => Account | null, pre = ''): Db {
  return {
    me,
    tx: async (f) => {
      // Someone else may commit between our reading and writing. The rules then refuse the stale version before the
      // database reports the conflict, so a refusal is final only when a second look finds the same data.
      for (let n = 0, was = ''; ; n++) {
        let seen: string[] = [];
        try {
          return await runTransaction(db, async (tx) => {
            seen = [];
            return f({
              get: async (p) => { const s = await tx.get(doc(db, pre + p)), v = s.exists() ? s.data() : undefined; seen.push(p + JSON.stringify(v ?? null)); return v; },
              // The time of journal and ledger lines is set by the server.
              set: (p, v) => { tx.set(doc(db, pre + p), /^(journal|ledger)\//.test(p) && !v.restored ? { ...v, ts: serverTimestamp() } : v); },
              del: (p) => { tx.delete(doc(db, pre + p)); },
            });
          });
        } catch (e: any) {
          const now = seen.sort().join();
          if (e?.code !== 'permission-denied' || now === was || n > 7) throw e;
          was = now; await new Promise((r) => setTimeout(r, 40 + Math.random() * 160 * (n + 1)));
        }
      }
    },
  };
}

/** Subscribe to everything the role may read, and only to that: the rules refuse wider queries. */
export function listen(db: Firestore, pre: string, me: Account) {
  setMode('Подключение к общей базе…');
  const slow = setTimeout(() => setMode('Общая база пока недоступна'), 10000), wait = new Set<string>();
  const fail = (name: string) => (e: any) => {
    clearTimeout(slow); setMode('Общая база недоступна (' + (e?.code || name) + ')');
    if (e?.code === 'permission-denied') toast('Нет доступа к разделу «' + name + '». Администратору: опубликуйте правила из файла firestore.rules', 10000);
  };
  // Without this an empty section that was first answered from the cache would never report that the server has answered too.
  const live = { includeMetadataChanges: true };
  const got = (k: string, cached: boolean) => { if (!cached) wait.delete(k); if (!wait.size) { clearTimeout(slow); S.ready = true; S.mode = 'Общая база: изменения видят все с доступом'; } emit(); };
  const col = (name: string, ...c: QueryConstraint[]) => { wait.add(name); onSnapshot(query(collection(db, pre + name), ...c), live, (s) => { fill(name, s.docs.map((d) => [d.id, d.data()])); got(name, s.metadata.fromCache); }, fail(name)); };
  const all = scopeOf(me.role) === 'all', head = scopeOf(me.role) === 'dept';
  for (const id of ['org', 'dicts', 'grades']) { wait.add(id); onSnapshot(doc(db, pre + 'settings/' + id), live, (s) => { fillSetting(id, s.exists() ? s.data() : undefined); got(id, s.metadata.fromCache); }, fail(id)); }
  col('settings/org/templates');
  // Rights decide what is loaded, so a change of one's own rights needs a fresh start of the page.
  const mine = () => roleDef(me.role).acts.slice().sort().join(), had = mine();
  onSnapshot(collection(db, pre + 'rights'), (s) => { fill('rights', s.docs.map((d) => [d.id, d.data()])); if (mine() !== had) toast('Ваши права изменили. Обновите страницу, чтобы они заработали полностью', 15000); emit(); }, () => {});
  // Not waited for: without the new rules the rest of the application works as before.
  if (all) onSnapshot(collection(db, pre + 'checks'), (s) => { fill('checks', s.docs.map((d) => [d.id, d.data()])); emit(); }, () => {});
  onSnapshot(all ? collection(db, pre + 'repairs') : query(collection(db, pre + 'repairs'), where('mail', '==', me.email)), (s) => { fill('repairs', s.docs.map((d) => [d.id, d.data()])); emit(); }, () => {});
  onSnapshot(doc(db, pre + 'tg/state'), (s) => { S.tg.state = s.data() as TgState | undefined; emit(); }, () => {});
  onSnapshot(doc(db, pre + 'tg/' + mailKey(me.email)), (s) => { S.tg.mine = (s.data() as Tg | undefined) || null; emit(); }, () => {});
  if (all) { col('requests'); col('assets'); col('staff'); }
  else if (head) { const own = where('dept', '==', me.dept || '-'); col('requests', own); col('assets', own); col('staff', own); }
  else { col('requests', where('empMail', '==', me.email)); col('assets', where('hmail', '==', me.email)); }
  if (can('commerce')) { col('prices'); col('purchases'); col('budgets'); col('suppliers'); col('rates'); col('ledger'); }
  if (can('journal')) col('journal', orderBy('at', 'desc'), limit(400));
  setOlder(async (before) => (await getDocs(query(collection(db, pre + 'journal'), orderBy('at', 'desc'), startAfter(before), limit(400)))).docs.map((d) => ({ ...d.data(), id: d.id } as Doc)));
  if (can('req.delete')) onSnapshot(collection(db, pre + 'trash'), (s) => { fill('trash', s.docs.map((d) => [d.id, d.data()])); emit(); }, () => {});
  if (can('access')) onSnapshot(collection(db, pre + 'roles'), (s) => { S.acc = s.docs.map((x) => ({ email: x.id, role: '', ...x.data() })).sort((a, b) => (a.email < b.email ? -1 : 1)); emit(); }, () => { S.acc = []; emit(); });
}

/** Sign in, check the role, and start loading once the user has access. */
export function connectFirebase(C: FbConfig) {
  const app = initializeApp(C, 'itp'), db = getFirestore(app), pre = C.prefix || '';
  auth = getAuth(app); auth.languageCode = 'ru'; base = db; prefix = pre;
  // Training stand (npm run dev:ad): never part of the published build.
  if (import.meta.env.DEV && import.meta.env.VITE_EMU) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8787); }
  // Not waited for: without it the screen offers the usual ways to sign in.
  const pub = getDoc(doc(db, pre + 'public', 'login')).then((s) => setAdConf(s.data()), () => {});
  let redirErr = '', started = false;
  const rr = getRedirectResult(auth).catch((e) => { redirErr = authMsg(e); });
  onAuthStateChanged(auth, async (u) => {
    user = u;
    if (started) { if (!u) location.reload(); return; }
    if (!u) { await rr; setGate({ phase: 'form', err: redirErr }); return; }
    if (!u.emailVerified) { setGate({ phase: 'unverified', email: u.email || '', err: '' }); return; }
    const em = (u.email || '').toLowerCase(); let a: Doc = {}, diag = '';
    try { const r = await getDoc(doc(db, pre + 'roles', em)); a = r.exists() ? r.data() : {}; diag = r.exists() ? 'роль «' + a.role + '»' : 'записи нет'; }
    catch (e: any) { diag = e.code || e.message; }
    if (a.off || (a.ad && !(await u.getIdTokenResult()).claims.ad)) {
      await pub; if (a.off || adConf().on) { setGate({ phase: 'denied', email: em, pd: false, diag: a.off || 'вход не через корпоративный логин', off: a.off ? 'Доступ закрыт. Обратитесь к администратору.' : 'Ваш доступ привязан к корпоративному логину. Выйдите и войдите с логином и паролем от компьютера.' }); return; }
    }
    let rights: [string, Doc][] = [];
    if (a.role) try { rights = (await getDocs(collection(db, pre + 'rights'))).docs.map((d) => [d.id, d.data()]); } catch { /* the rules of the former version do not know this collection: built-in rights work */ }
    if (!isBase(a.role) && !rights.some(([id]) => id === a.role)) { setGate({ phase: 'denied', email: em, pd: /permission-denied/.test(diag), diag }); return; }
    started = true;
    const tk = await u.getIdTokenResult(); if (tk.claims.ad) { await pub; watchSession(Number(tk.claims.auth_time) * 1000, logout); }
    // Access taken away while the page is open: the server refuses at once, the page follows.
    onSnapshot(doc(db, pre + 'roles', em), (s) => { const r = s.data()?.role || ''; if (!s.metadata.fromCache && r !== a.role) { if (r) toast('Вашу роль изменили. Обновите страницу', 15000); else location.reload(); } }, () => {});
    S.me = { email: em, name: a.name || u.displayName || em, role: a.role, dept: a.dept || '' };
    attachShared(fireDb(db, () => S.me, pre), async (p) => { const s = await getDoc(doc(db, pre + p)); return s.exists() ? { ...s.data(), id: s.id } : undefined; },
      async (c, f, v) => (await getDocs(f ? query(collection(db, pre + c), where(f, '==', v)) : collection(db, pre + c))).docs.map((d) => ({ ...d.data(), id: d.id } as Doc)));
    fill('rights', rights); listen(db, pre, S.me); setGate({ phase: 'in' }); emit(); logLogin(db, u, pre);
  });
}
