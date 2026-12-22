// App state: the shared Firebase database when configured, this browser's storage otherwise.
// State is one mutable object (as in the original app); every change calls emit() so React re-renders.
import { useSyncExternalStore } from 'react';
import { clone } from './util';
import { DICT0, ORG0, type Asset, type Dict, type Org, type Person, type Req, type Tpl } from './model';

export interface DbDoc { exists?: boolean; id?: string; data: () => any }
export interface DbSnap { docs: DbDoc[]; metadata: { fromCache: boolean } }
export interface DbDocSnap { exists: boolean; data: () => any; metadata: { fromCache: boolean } }
export interface Db {
  collection: (p: string) => { onSnapshot: (cb: (s: DbSnap) => void, fail: (e: any) => void) => () => void };
  doc: (p: string) => {
    onSnapshot: (cb: (s: DbDocSnap) => void, fail: (e: any) => void) => () => void;
    set: (obj: unknown) => Promise<void>;
    delete: () => Promise<void>;
  };
}

export interface Account { email: string; name: string; role: string; setRole: (e: string, r: string) => Promise<void>; delRole: (e: string) => Promise<void> }

export const S = {
  org: clone(ORG0) as Org,
  reqs: {} as Record<string, Req>,
  assets: {} as Record<string, Asset>,
  staff: {} as Record<string, Person>,
  tpl: {} as Record<string, Tpl>,
  dict: clone(DICT0) as Dict,
  /** A new request that has not been saved yet; it gets into reqs (and the database) on the first save. */
  draft: null as Req | null,
  /** All data has arrived: until then an empty list means "loading", not "nothing here". */
  ready: false,
  /** Writes the server has not confirmed yet. */
  pending: 0,
  /** Connection status shown in the header. */
  mode: 'Загрузка данных…',
  /** Signed-in account (Firebase only). */
  me: null as Account | null,
  /** Access list, loaded for admins. */
  acc: null as { email: string; role: string }[] | null,
};

let version = 0;
const subs = new Set<() => void>();
export function emit() { version++; for (const f of subs) f(); }
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Re-render the calling component whenever the state changes. */
export const useStore = () => useSyncExternalStore(subscribe, () => version);

/* ---------- toast ---------- */
export const toastState = { msg: '', on: false, n: 0 };
const toastSubs = new Set<() => void>();
let tt: ReturnType<typeof setTimeout> | undefined;
export function toast(m: string, ms?: number) {
  toastState.msg = m; toastState.on = true; toastState.n++;
  clearTimeout(tt);
  tt = setTimeout(() => { toastState.on = false; toastState.n++; for (const f of toastSubs) f(); }, ms || 3200);
  for (const f of toastSubs) f();
}
export const useToast = () => useSyncExternalStore((f) => { toastSubs.add(f); return () => { toastSubs.delete(f); }; }, () => toastState.n);

/* ---------- persistence ---------- */
let db: Db | null = null;
export const hasDb = () => !!db;
const LS = 'it-proc-v1';
const queue: Record<string, Promise<unknown>> = {};

export function loadLocal() {
  try {
    const j = JSON.parse(localStorage.getItem(LS) || '{}');
    S.reqs = j.reqs || {}; S.assets = j.assets || {}; S.staff = j.staff || {}; S.tpl = j.tpl || {};
    S.dict = Object.assign(clone(DICT0), j.dict || {});
    S.org = Object.assign(clone(ORG0), j.org || {});
  } catch { /* empty or broken storage: start clean */ }
  S.ready = true;
}
function saveLocal() {
  try { localStorage.setItem(LS, JSON.stringify({ reqs: S.reqs, assets: S.assets, staff: S.staff, tpl: S.tpl, dict: S.dict, org: S.org })); return true; }
  catch { toast('Браузер не дал сохранить данные'); return false; }
}

type Col = 'requests' | 'assets' | 'staff' | 'settings';
function bag(col: Col): Record<string, any> { return col === 'requests' ? S.reqs : col === 'staff' ? S.staff : S.assets; }

/** Count a write until the server answers; resolves to false when it was refused. */
function track(p: Promise<unknown>, why: (e: any) => string): Promise<boolean> {
  S.pending++; emit();
  return p.then(() => true, (e) => { toast(why(e), 8000); return false; }).finally(() => { S.pending--; emit(); });
}
/** Say it is saved only after it really is. */
export function done(p: Promise<boolean> | Promise<boolean>[], msg: string) {
  if (db && !navigator.onLine) { toast('Нет связи. Сохранится, когда она появится: не закрывайте вкладку', 8000); return; }
  Promise.all(Array.isArray(p) ? p : [p]).then((r) => { if (r.every(Boolean)) toast(msg); });
}

/** Save a record; resolves to false when it was not saved (the reason is already on screen). */
export function put(col: Col, id: string, obj: any): Promise<boolean> {
  obj.upd = Date.now();
  if (col === 'settings') { if (id === 'org') S.org = obj; else S.dict = obj; } else bag(col)[id] = obj;
  emit();
  if (!db) return Promise.resolve(saveLocal());
  const body = clone(obj), k = col + '/' + id, d = db;
  const p = track((queue[k] || Promise.resolve()).then(() => d.doc(k).set(body)), (e) =>
    'Не сохранено: ' + (e?.code === 'resource-exhausted' ? 'исчерпан дневной лимит базы' : e?.code === 'invalid_argument' ? 'нет прав на изменение данных' : 'ошибка базы, повторите'));
  queue[k] = p;
  return p;
}
export function del(col: Col, id: string): Promise<boolean> {
  delete bag(col)[id]; emit();
  if (!db) return Promise.resolve(saveLocal());
  return track(db.doc(col + '/' + id).delete(), () => 'Не удалось удалить');
}
export function putTpl(id: string, o: Tpl): Promise<boolean> {
  S.tpl[id] = o; emit();
  if (!db) return Promise.resolve(saveLocal());
  return track(db.doc('settings/org/templates/' + id).set(o), (e) => (e?.code === 'invalid_argument' ? 'Шаблоны может менять только администратор' : 'Не удалось сохранить шаблон'));
}
export function delTpl(id: string): Promise<boolean> {
  delete S.tpl[id]; emit();
  if (!db) return Promise.resolve(saveLocal());
  return track(db.doc('settings/org/templates/' + id).delete(), () => 'Не удалось удалить шаблон');
}
export function saveDict() { const o = clone(S.dict); delete o.upd; return put('settings', 'dicts', o); }
export function setMode(m: string) { S.mode = m; emit(); }

/** Switch to the shared database and keep the state in sync with it. */
export function attachDb(x: Db) {
  db = x;
  setMode('Подключение к общей базе…');
  const tmr = setTimeout(() => setMode('Общая база пока недоступна'), 10000);
  const got: Record<string, number> = {};
  const ok = () => { if (got.r && got.a && got.s && got.p) { clearTimeout(tmr); S.ready = true; setMode('Общая база: изменения видят все с доступом'); } };
  const fail = (e: any) => {
    clearTimeout(tmr);
    setMode('Общая база недоступна' + (e && e.code ? ' (' + e.code + ')' : ''));
    if (e && e.code === 'permission-denied') toast('Нет доступа к базе. Администратору: опубликуйте правила Firestore из файла firestore.rules', 10000);
  };
  const map = (s: DbSnap) => Object.fromEntries(s.docs.map((z) => [z.id!, Object.assign(clone(z.data()), { id: z.id })]));
  S.reqs = {}; S.assets = {}; S.staff = {}; S.tpl = {}; S.dict = clone(DICT0); S.org = clone(ORG0);
  x.collection('requests').onSnapshot((s) => { S.reqs = map(s); if (!s.metadata.fromCache) got.r = 1; ok(); emit(); }, fail);
  x.collection('assets').onSnapshot((s) => { S.assets = map(s); if (!s.metadata.fromCache) got.a = 1; ok(); emit(); }, fail);
  x.collection('staff').onSnapshot((s) => { S.staff = map(s); if (!s.metadata.fromCache) got.p = 1; ok(); emit(); }, fail);
  x.collection('settings/org/templates').onSnapshot((s) => { S.tpl = map(s); emit(); }, fail);
  x.doc('settings/dicts').onSnapshot((s) => { S.dict = Object.assign(clone(DICT0), s.exists ? clone(s.data()) : {}); emit(); }, fail);
  x.doc('settings/org').onSnapshot((s) => { if (s.exists) S.org = Object.assign(clone(ORG0), clone(s.data())); if (!s.metadata.fromCache) got.s = 1; ok(); emit(); }, fail);
}
