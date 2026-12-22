// Firebase: Google / email sign-in (as in the RAID check project) and the shared Firestore database.
import { useSyncExternalStore } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, getRedirectResult, GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut, type Auth, type User,
} from 'firebase/auth';
import { getFirestore, collection, doc, onSnapshot, setDoc, deleteDoc, getDoc, type Firestore } from 'firebase/firestore';
import { S, emit, type Db } from './store';
import { IROLES } from './model';

export interface FbConfig { apiKey: string; authDomain: string; projectId: string; storageBucket?: string; messagingSenderId?: string; appId: string; prefix?: string }

export type Gate =
  | { phase: 'loading' }
  | { phase: 'form'; err: string }
  | { phase: 'unverified'; email: string; err: string }
  | { phase: 'denied'; email: string; pd: boolean; diag: string }
  | { phase: 'in' };

let gate: Gate = { phase: 'loading' };
const subs = new Set<() => void>();
const setGate = (g: Gate) => { gate = g; for (const f of subs) f(); };
export const useGate = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => gate);

let auth: Auth;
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
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email);
export const resendVerification = () => (user ? sendEmailVerification(user) : Promise.resolve());
export const logout = () => signOut(auth).then(() => location.reload());

/** Map app paths (requests/…, settings/org/templates/…) to prefixed collections; docs are stored as JSON text. */
function fbDb(db: Firestore, pre: string): Db {
  const ref = (p: string) => { const a = p.split('/'); a[0] = pre + a[0]; return a.join('/'); };
  const dec = (v: any) => { if (!v) return undefined; if (typeof v.json === 'string') { try { return JSON.parse(v.json); } catch { return {}; } } return v; };
  const wrapE = (e: any) => { const o: any = new Error((e && e.message) || String(e)); o.code = e && e.code === 'permission-denied' ? 'invalid_argument' : (e && e.code) || ''; return o; };
  return {
    collection: (p) => ({ onSnapshot: (cb, fail) => onSnapshot(collection(db, ref(p)), (s) => cb({ docs: s.docs.map((x) => ({ id: x.id, data: () => dec(x.data()) })), metadata: { fromCache: s.metadata.fromCache } }), fail) }),
    doc: (p) => ({
      onSnapshot: (cb, fail) => onSnapshot(doc(db, ref(p)), (s) => cb({ exists: s.exists(), data: () => dec(s.data()), metadata: { fromCache: s.metadata.fromCache } }), fail),
      set: (obj) => setDoc(doc(db, ref(p)), { json: JSON.stringify(obj), at: new Date().toISOString(), by: S.me?.email || '' }).catch((e) => { throw wrapE(e); }),
      delete: () => deleteDoc(doc(db, ref(p))).catch((e) => { throw wrapE(e); }),
    }),
  };
}

/** Sign in, check the role, and resolve with the database once the user has access. */
export function connectFirebase(C: FbConfig): Promise<Db> {
  const app = initializeApp(C, 'itp'), db = getFirestore(app), pre = C.prefix || 'itp_';
  auth = getAuth(app); auth.languageCode = 'ru';
  let redirErr = '';
  const rr = getRedirectResult(auth).catch((e) => { redirErr = authMsg(e); });
  return new Promise((done) => {
    let started = false;
    onAuthStateChanged(auth, async (u) => {
      user = u;
      if (started) { if (!u) location.reload(); return; }
      if (!u) { await rr; setGate({ phase: 'form', err: redirErr }); return; }
      if (!u.emailVerified) { setGate({ phase: 'unverified', email: u.email || '', err: '' }); return; }
      const em = (u.email || '').toLowerCase(), diag: string[] = [];
      let role = '';
      try { const r = await getDoc(doc(db, pre + 'roles', em)); role = r.exists() ? r.data().role : ''; diag.push(pre + 'roles: ' + (r.exists() ? 'роль «' + role + '»' : 'записи нет')); }
      catch (e: any) { diag.push(pre + 'roles: ' + (e.code || e.message)); }
      if (!IROLES[role]) {
        try { const r = await getDoc(doc(db, 'roles', em)); diag.push('roles (RAID): ' + (r.exists() ? 'роль «' + r.data().role + '»' : 'записи нет')); if (r.exists() && r.data().role === 'admin') role = 'admin'; }
        catch (e: any) { diag.push('roles (RAID): ' + (e.code || e.message)); }
      }
      if (!IROLES[role]) { setGate({ phase: 'denied', email: em, pd: diag.some((x) => /permission-denied/.test(x)), diag: diag.join('; ') }); return; }
      started = true;
      const rcol = pre + 'roles';
      S.me = {
        email: em, name: u.displayName || em, role,
        setRole: (e, r) => setDoc(doc(db, rcol, e), { role: r, by: em, at: new Date().toISOString() }),
        delRole: (e) => deleteDoc(doc(db, rcol, e)),
      };
      if (role === 'admin') onSnapshot(collection(db, rcol), (s) => { S.acc = s.docs.map((x) => ({ email: x.id, role: x.data().role })).sort((a, b) => (a.email < b.email ? -1 : 1)); emit(); }, () => { S.acc = []; emit(); });
      setGate({ phase: 'in' }); emit();
      done(fbDb(db, pre));
    });
  });
}
