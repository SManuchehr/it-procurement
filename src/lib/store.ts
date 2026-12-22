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
}
function saveLocal() {
  try { localStorage.setItem(LS, JSON.stringify({ reqs: S.reqs, assets: S.assets, staff: S.staff, tpl: S.tpl, dict: S.dict, org: S.org })); }
  catch { toast('Браузер не дал сохранить данные'); }
}

type Col = 'requests' | 'assets' | 'staff' | 'settings';
function bag(col: Col): Record<string, any> { return col === 'requests' ? S.reqs : col === 'staff' ? S.staff : S.assets; }

export function put(col: Col, id: string, obj: any): Promise<unknown> {
  obj.upd = Date.now();
  if (col === 'settings') { if (id === 'org') S.org = obj; else S.dict = obj; } else bag(col)[id] = obj;
  emit();
  if (!db) { saveLocal(); return Promise.resolve(); }
  const body = clone(obj), k = col + '/' + id, d = db;
  queue[k] = (queue[k] || Promise.resolve()).then(() => d.doc(col + '/' + id).set(body)).catch((e) => {
    toast(e && e.code === 'quota_exceeded' ? 'База заполнена: удалите старые записи' : e && e.code === 'invalid_argument' ? 'Нет прав на изменение данных' : 'Не удалось сохранить, повторите');
  });
  return queue[k];
}
export function del(col: Col, id: string): Promise<unknown> {
  delete bag(col)[id]; emit();
  if (!db) { saveLocal(); return Promise.resolve(); }
  return db.doc(col + '/' + id).delete().catch(() => toast('Не удалось удалить'));
}
export function putTpl(id: string, o: Tpl): Promise<unknown> {
  S.tpl[id] = o; emit();
  if (!db) { saveLocal(); return Promise.resolve(); }
  return db.doc('settings/org/templates/' + id).set(o).catch((e) =>
    toast(e && e.code === 'invalid_argument' ? 'Шаблоны может менять только администратор' : e && e.code === 'quota_exceeded' ? 'Шаблон слишком большой' : 'Не удалось сохранить шаблон'));
}
export function delTpl(id: string) {
  delete S.tpl[id]; emit();
  if (!db) { saveLocal(); return; }
  db.doc('settings/org/templates/' + id).delete().catch(() => toast('Не удалось удалить шаблон'));
}
export function saveDict() { const o = clone(S.dict); delete o.upd; put('settings', 'dicts', o); }
export function setMode(m: string) { S.mode = m; emit(); }

/** Switch to the shared database and keep the state in sync with it. */
export function attachDb(x: Db) {
  db = x;
  setMode('Подключение к общей базе…');
  const tmr = setTimeout(() => setMode('Общая база пока недоступна'), 10000);
  const got: Record<string, number> = {};
  const ok = () => { if (got.r && got.a && got.s) { clearTimeout(tmr); setMode('Общая база: изменения видят все с доступом'); } };
  const fail = (e: any) => {
    clearTimeout(tmr);
    setMode('Общая база недоступна' + (e && e.code ? ' (' + e.code + ')' : ''));
    if (e && e.code === 'permission-denied') toast('Нет доступа к базе. Администратору: добавьте правила Firestore из файла firestore-rules-itp.txt', 10000);
  };
  const map = (s: DbSnap) => Object.fromEntries(s.docs.map((z) => [z.id!, Object.assign(clone(z.data()), { id: z.id })]));
  S.reqs = {}; S.assets = {}; S.staff = {}; S.tpl = {}; S.dict = clone(DICT0); S.org = clone(ORG0);
  x.collection('requests').onSnapshot((s) => { S.reqs = map(s); if (!s.metadata.fromCache) got.r = 1; ok(); emit(); }, fail);
  x.collection('assets').onSnapshot((s) => { S.assets = map(s); if (!s.metadata.fromCache) got.a = 1; ok(); emit(); }, fail);
  x.collection('staff').onSnapshot((s) => { S.staff = map(s); emit(); }, fail);
  x.collection('settings/org/templates').onSnapshot((s) => { S.tpl = map(s); emit(); }, fail);
  x.doc('settings/dicts').onSnapshot((s) => { S.dict = Object.assign(clone(DICT0), s.exists ? clone(s.data()) : {}); emit(); }, fail);
  x.doc('settings/org').onSnapshot((s) => { if (s.exists) S.org = Object.assign(clone(ORG0), clone(s.data())); if (!s.metadata.fromCache) got.s = 1; ok(); emit(); }, fail);
}
