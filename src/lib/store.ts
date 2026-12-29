// App state: the shared Firebase database when configured, this browser's storage otherwise.
// State is one mutable object; every change calls emit() so React re-renders. It changes only when the server has confirmed.
import { useSyncExternalStore } from 'react';
import { clone } from './util';
import { decode, logLine, memoryDb, runOp, Stop, T, type Db, type Doc } from './db';
import { DICT0, ORG0, type Asset, type Budget, type Dict, type Journal, type Ledger, type Org, type Person, type Purchase, type Rate, type Repair, type Req, type Supplier, type Tpl, type Trashed } from './model';
import type { Grade } from './grades';
import type { Check } from './stocktake';
import type { Tg, TgState } from './tg';
import { upgradeAll } from './migrate';
import { roleCan, scopeOf, type RoleDef } from './roles';

export interface Access {
  email: string; role: string; dept?: string; name?: string;
  /** Link with Active Directory, kept by the gateway. pin: the role was chosen by hand; off: why AD closed the access; was: the role before that. */
  ad?: { login: string; title?: string; empId?: string; manager?: string; groups?: string[]; last?: string }; pin?: boolean; off?: string; was?: string;
}
export interface Account { email: string; name: string; role: string; dept?: string }

const EMPTY = () => ({
  reqs: {} as Record<string, Req>, assets: {} as Record<string, Asset>, staff: {} as Record<string, Person>, tpl: {} as Record<string, Tpl>,
  purs: {} as Record<string, Purchase>, buds: {} as Record<string, Budget>, ledger: {} as Record<string, Ledger>, sups: {} as Record<string, Supplier>, rates: {} as Record<string, Rate>, journal: {} as Record<string, Journal>, rights: {} as Record<string, RoleDef>, checks: {} as Record<string, Check>, repairs: {} as Record<string, Repair>, trash: {} as Record<string, Trashed>,
});
export const S = {
  org: clone(ORG0) as Org, dict: clone(DICT0) as Dict, grades: [] as Grade[],
  /** Grade bound to a position: normalized position -> grade id. */
  posGrade: {} as Record<string, string>,
  ...EMPTY(),
  /** What a unit cost; loaded only for roles that may see it and shown as part of the card. */
  prices: {} as Record<string, { cost: string | number; cur?: string }>,
  /** All data has arrived: until then an empty list means "loading", not "nothing here". */
  ready: false,
  /** Records of version 3 are still in the database: they are shown converted, but have to be moved before work. */
  legacy: false,
  /** Changes the server has not confirmed yet. */
  pending: 0,
  mode: 'Загрузка данных…',
  me: null as Account | null,
  /** Telegram bot: its state, and the own chat. mine: undefined not known yet, null not connected. */
  tg: {} as { state?: TgState; mine?: Tg | null },
  /** Access list, loaded for administrators. */
  acc: null as Access[] | null,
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

/* ---------- changes ---------- */
let db: Db | null = null, shared = false;
export const hasDb = () => shared;
export const theDb = () => db!;
export function setMode(m: string) { S.mode = m; emit(); }

export const whyNot = (e: any): string => {
  if (e instanceof Stop) return e.message;
  const c = String(e?.code || '');
  return 'Не сохранено: ' + (c.includes('permission-denied') ? 'нет прав на это действие или данные только что изменил другой человек' : c.includes('resource-exhausted') ? 'исчерпан дневной лимит базы' : /unavailable|deadline|aborted/.test(c) ? (c.includes('aborted') ? 'данные одновременно меняет другой человек, повторите' : 'нет связи с базой, повторите') : e?.message || 'ошибка базы, повторите');
};
/** Run one operation. The result comes only after the server has accepted it; on refusal nothing changes and undefined is returned. */
export async function act<R>(f: (t: T) => Promise<R>, msg?: string | ((r: R) => string)): Promise<R | undefined> {
  if (!db) { toast('Данные ещё загружаются'); return undefined; }
  if (shared && !navigator.onLine) { toast('Нет связи: изменение не сохранено. Повторите, когда она появится', 8000); return undefined; }
  S.pending++; emit();
  try {
    const r = await runOp(db, f), m = typeof msg === 'function' ? msg(r) : msg;
    if (m) toast(m);
    return (r === undefined ? (true as R) : r);
  } catch (e: any) {
    toast(whyNot(e), 8000);
    // A refusal of the server is worth a line in the log; a form filled in wrongly is not.
    if (!(e instanceof Stop) && e?.tried) logLine(db, { act: e.tried.act, txt: e.tried.txt, kind: e.tried.kind || 'update', why: e.tried.why || '', mods: e.tried.mod ? [e.tried.mod] : [], res: 'err', err: whyNot(e).slice(0, 300) }).catch(() => { /* no connection: nothing to write with */ });
    return undefined;
  }
  finally { S.pending--; emit(); }
}

/** Reference lists and organisation details. */
export const saveSetting = (id: 'org' | 'dicts' | 'grades', v: Doc, msg?: string) => act(async (t) => { t.put('settings', id, v); if (id !== 'dicts') t.note('Настройки', id === 'org' ? 'Реквизиты организации' : 'Грейды'); }, msg);
/** Change one reference list, starting from what is in the database now. */
export const changeDict = (k: string, f: (L: string[]) => string[], msg?: string) => act(async (t) => { const x = (await t.get('settings', 'dicts')) || clone(DICT0); x[k] = f(x[k] || (DICT0[k] || []).slice()); t.put('settings', 'dicts', x); }, msg);
export const saveTpl = (o: Tpl, msg: string) => act(async (t) => { t.put('settings/org/templates', o.id, o); }, msg);

/* ---------- filling the state ---------- */
/** Collections and the part of the state they fill. */
export const PARTS: [string, keyof ReturnType<typeof EMPTY>][] = [['requests', 'reqs'], ['assets', 'assets'], ['staff', 'staff'], ['settings/org/templates', 'tpl'], ['purchases', 'purs'], ['budgets', 'buds'], ['ledger', 'ledger'], ['suppliers', 'sups'], ['rates', 'rates'], ['journal', 'journal'], ['rights', 'rights'], ['checks', 'checks'], ['repairs', 'repairs'], ['trash', 'trash']];
/** Raw records as they came, kept to convert old ones once everything has arrived. */
export const rawReqs: { requests: Record<string, Doc>; assets: Record<string, Doc> } = { requests: {}, assets: {} };
/** Cards that still carry the price inside, from before version 4.7. */
export const pricesInside = () => (S.legacy ? [] : Object.entries(rawReqs.assets).filter(([, a]) => 'cost' in a || 'cur' in a).map(([id]) => id));
/** The card together with its price. Inside an operation the card comes without it. */
export const priced = <A extends { id?: string }>(a: A): A => { const p = a.id && S.prices[a.id]; return p ? { ...a, cost: p.cost, cur: p.cur } : a; };
export function fill(col: string, docs: [string, Doc][]) {
  if (col === 'prices') { S.prices = Object.fromEntries(docs) as typeof S.prices; for (const id in S.assets) S.assets[id] = priced(S.assets[id]); return; }
  const m = Object.fromEntries(docs.map(([id, v]) => [id, decode(col, id, v)]));
  if (col === 'requests' || col === 'assets') {
    rawReqs[col] = m; const old = Object.values(rawReqs.requests).concat(Object.values(rawReqs.assets)).some((x) => x.legacy);
    S.legacy = old;
    if (old) { const u = upgradeAll(rawReqs.requests, rawReqs.assets); S.reqs = u.reqs; S.assets = u.assets; } else { S.reqs = rawReqs.requests as any; S.assets = rawReqs.assets as any; }
    S.assets = Object.fromEntries(Object.entries(S.assets).map(([id, a]) => [id, priced(a)]));
  } else (S as any)[PARTS.find(([c]) => c === col)![1]] = m;
}
export function fillSetting(id: string, v: Doc | undefined) {
  const o = v ? decode('settings', id, v) : {};
  if (id === 'dicts') S.dict = Object.assign(clone(DICT0), o); else if (id === 'grades') { S.grades = o.list || []; S.posGrade = o.pos || {}; } else if (id === 'org') { S.org = Object.assign(clone(ORG0), o); if (S.org.cur === 'сум') S.org.cur = ORG0.cur; /* the unfilled default of version 3 */ }
}

/* ---------- this browser only ---------- */
/** Look at the application as another role; only without accounts. */
export let tryRole: ((me: Account | null) => void) | null = null;
const LS = 'it-proc-v2', LS1 = 'it-proc-v1';
export function openLocal() {
  let docs = new Map<string, Doc>();
  try {
    const v2 = localStorage.getItem(LS), v1 = localStorage.getItem(LS1);
    if (v2) docs = new Map(Object.entries(JSON.parse(v2)));
    // Data of the former version stays under its own key as a copy.
    else if (v1) {
      const j = JSON.parse(v1), put = (c: string, m: any) => { for (const [k, o] of Object.entries<any>(m || {})) docs.set(c + '/' + k, { json: JSON.stringify(o) }); };
      put('requests', j.reqs); put('assets', j.assets); put('staff', j.staff); put('settings/org/templates', j.tpl); if (j.org) docs.set('settings/org', { json: JSON.stringify(j.org) }); if (j.dict) docs.set('settings/dicts', { json: JSON.stringify(j.dict) });
    }
  } catch { /* empty or broken storage: start clean */ }
  attachMemory(docs, () => { try { localStorage.setItem(LS, JSON.stringify(Object.fromEntries(docs))); } catch { throw new Stop('Браузер не дал сохранить данные: закончилось место'); } });
  setMode('Данные хранятся в этом браузере');
}
export function attachMemory(docs: Map<string, Doc>, save?: () => void) {
  const refill = () => {
    for (const [c] of PARTS) fill(c, [...docs].filter(([k]) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && (c !== 'trash' || !S.me || S.me.role === 'admin')).map(([k, v]) => [k.slice(c.length + 1), v]));
    fill('prices', S.me && !roleCan(S.me.role, 'commerce') ? [] : [...docs].filter(([k]) => k.startsWith('prices/')).map(([k, v]) => [k.slice(7), v]));
    for (const i of ['org', 'dicts', 'grades']) fillSetting(i, docs.get('settings/' + i));
    // Trying out a role: show what the server would give it.
    const me = S.me, sc = me ? scopeOf(me.role) : 'all', only = <X extends object>(m: Record<string, X>, f: (x: any) => boolean) => Object.fromEntries(Object.entries(m).filter(([, x]) => f(x)));
    if (me && sc === 'dept') { const f = (x: any) => x.dept === me.dept; S.reqs = only(S.reqs, f); S.assets = only(S.assets, f); S.staff = only(S.staff, f); }
    if (me && sc === 'own') { S.reqs = only(S.reqs, (r) => r.empMail === me.email); S.assets = only(S.assets, (a) => a.hmail === me.email); S.staff = {}; }
    S.tg = { state: docs.get('tg/state') as TgState | undefined, mine: me ? (docs.get('tg/m-' + me.email) as Tg | undefined) || null : undefined };
    if (me && sc !== 'all') S.repairs = only(S.repairs, (x) => x.mail === me.email);
    emit();
  };
  listDocs = async (c, f, v) => [...docs].filter(([k, x]) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && (!f || x[f] === v)).map(([k, x]) => ({ ...clone(x), id: k.slice(c.length + 1) }));
  tryRole = (me) => { S.me = me; refill(); };
  db = memoryDb(docs, () => S.me, () => { save?.(); refill(); }); shared = false; refill(); S.ready = true; emit();
}
/** Read one record that is not kept in the state (files, copies of documents). */
export let readDoc: (path: string) => Promise<Doc | undefined> = async (p) => runOp(db!, async (t) => t.get(p.slice(0, p.lastIndexOf('/')) as any, p.slice(p.lastIndexOf('/') + 1)));
/** Records of a collection, all or those with the given value; for data that is not kept in the state. */
export let listDocs: (col: string, field?: string, value?: string) => Promise<Doc[]> = async () => [];
export function attachShared(x: Db, read: typeof readDoc, list: typeof listDocs) { db = x; shared = true; readDoc = read; listDocs = list; Object.assign(S, EMPTY(), { prices: {} }); }
/** One transaction without messages, for long jobs that report by themselves. */
export const runNow = <R>(f: (t: T) => Promise<R>) => runOp(db!, f);
/** Lines of the log older than the given moment, newest first. */
export let olderJournal: (before: string) => Promise<Doc[]> = async () => [];
export const setOlder = (f: typeof olderJournal) => { olderJournal = f; };
export const useDb = (x: Db, list = listDocs) => { db = x; listDocs = list; };
