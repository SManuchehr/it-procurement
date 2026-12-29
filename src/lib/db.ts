// One way to change data: a transaction. Everything is read again inside it, and nothing shows up on screen as saved
// until the server has accepted the whole set of changes. The rules check the plain fields next to the JSON text.
import { clone, uid } from './util';
import type { Account } from './store';
import { roleCan } from './roles';
import { diff, MODS, modOf, nameOf, quiet, type Change, type Kind } from './audit';

export type Col = 'requests' | 'assets' | 'staff' | 'settings' | 'settings/org/templates' | 'suppliers' | 'rates' | 'files' | 'docs' | 'counters' | 'journal' | 'ledger' | 'budgets' | 'purchases' | 'archive' | 'roles' | 'public' | 'rights' | 'checks' | 'repairs' | 'inv' | 'prices' | 'trash' | 'tg' | 'tgseen' | 'tgcodes' | `files/${string}/parts`;
export type Doc = Record<string, any>;

/** Message for the user; anything else is shown as a technical error. */
export class Stop extends Error {}
export const need = (ok: unknown, msg: string): void => { if (!ok) throw new Stop(msg); };

/** What stands beside the JSON text of a record for the rules to see. */
const PLAIN: Record<string, string[]> = {
  requests: ['v', 'rev', 'status', 'dept', 'creator', 'empMail', 'exc', 'src', 'auto'],
  assets: ['rev', 'status', 'res', 'chk', 'holder', 'hmail', 'dept', 'inv', 'op'],
  staff: ['rev', 'dept'], settings: [],
};
/** Records with a version number: a stale copy cannot replace a newer one. */
const REV = ['requests', 'assets', 'staff', 'budgets', 'purchases', 'checks'];
const COST = 'стоимость';
const JSONED = (c: string) => c in PLAIN || c === 'settings/org/templates';

/** Lists the rules have to look into, so that nobody but the superadministrator can shorten them, are kept beside the JSON text as they are. */
function open(id: string, x: Doc): Doc {
  if (id === 'dicts') return { lists: Object.fromEntries(Object.entries(clone(x)).filter(([, v]) => Array.isArray(v))) };
  if (id === 'grades') return { by_: Object.fromEntries((clone(x.list || []) as Doc[]).map((g, i) => [g.id, { ...g, i }])), pos: clone(x.pos || {}) };
  return {};
}
const closed = (id: string, o: Doc, v: Doc): Doc => id === 'dicts' && v.lists ? { ...o, ...v.lists } : id === 'grades' && v.by_ ? { ...o, list: Object.values<Doc>(v.by_).sort((a, b) => a.i - b.i).map(({ i: _i, ...g }) => g), pos: v.pos || {} } : o;

export function encode(col: string, o: Doc, by: string): Doc {
  const at = new Date().toISOString(), { id: _id, ...x } = o;
  if (!JSONED(col)) return { ...clone(x), by, at };
  const out: Doc = { json: JSON.stringify(col === 'settings' ? x : o), by, at, ...(col === 'settings' ? open(o.id, x) : {}) };
  for (const k of PLAIN[col] || []) if ((k !== 'src' && k !== 'auto') || o[k]) out[k] = o[k] ?? (k === 'rev' ? 0 : k === 'chk' ? false : '');
  return out;
}
export function decode(col: string, id: string, v: Doc): Doc {
  if (typeof v.json !== 'string') return { ...v, id };
  let o: Doc = {};
  try { o = JSON.parse(v.json); } catch { /* a damaged record is shown empty rather than breaking the page */ }
  for (const k of PLAIN[col] || []) if (k in v) o[k] = v[k];
  // Written before version 4: no plain status yet.
  if ((col === 'requests' || col === 'assets') && !('status' in v)) o.legacy = true;
  return col === 'settings' ? closed(id, o, v) : { ...o, id };
}

/** Raw access used by one transaction. */
export interface Raw { get: (path: string) => Promise<Doc | undefined>; set: (path: string, v: Doc) => void; del: (path: string) => void }
export interface Db { me: () => Account | null; tx: <R>(f: (r: Raw) => Promise<R>) => Promise<R> }

export class T {
  private read = new Map<string, Doc | null>();
  private asIs = new Map<string, Doc | undefined>();
  private out = new Map<string, { col: Col; o: Doc | null }>();
  private plain = new Map<string, Doc>();
  private notes: { act: string; txt: string; ref?: string; kind?: Kind; why?: string; mod?: string }[] = [];
  readonly op = uid(); readonly now = Date.now();
  constructor(private raw: Raw, readonly me: { email: string; name: string; role: string; dept?: string }) {}

  async get<X = any>(col: Col, id: string): Promise<X | undefined> {
    const k = col + '/' + id;
    if (this.out.has(k)) return (this.out.get(k)!.o as X) ?? undefined;
    if (!this.read.has(k)) { const v = await this.raw.get(k); this.asIs.set(k, v); this.read.set(k, v ? decode(col, id, v) : null); }
    const o = this.read.get(k); return o ? (clone(o) as X) : undefined;
  }
  /** The record exactly as the database keeps it. */
  async stored(col: Col, id: string): Promise<Doc | undefined> { await this.get(col, id); return this.asIs.get(col + '/' + id); }
  async must<X = any>(col: Col, id: string, what: string): Promise<X> { const o = await this.get<X>(col, id); need(o, what + ': запись не найдена, возможно, её удалили'); need(!(o as Doc).legacy, 'Данные ещё не переведены в новый формат. Администратор делает это в «Настройки → Резервная копия»'); return o!; }
  /** Existing records must be read first: the version is taken from what was read. */
  put(col: Col, id: string, o: Doc) {
    const k = col + '/' + id, was = this.read.get(k);
    if (REV.includes(col)) o.rev = ((was && was.rev) || 0) + 1;
    if (col === 'assets') o.op = this.op;
    this.out.set(k, { col, o: { ...o, id } });
  }
  /** Write a record exactly as given (moving data, going back). */
  putRaw(path: string, v: Doc) { this.plain.set(path, v); }
  del(col: Col, id: string) { this.out.set(col + '/' + id, { col, o: null }); }
  /** Line of the common journal; every stock operation has to have one. */
  note(act: string, txt: string, ref?: string, x: { kind?: Kind; why?: string; mod?: string } = {}) { this.notes.push({ act, txt, ref, ...x }); }
  /** What the operation was about, for the line about a refusal. */
  get tried() { return this.notes[0]; }
  /** Everything the operation changes, with the values before and after. */
  private changes(): (Change & { how: Kind })[] {
    return [...this.out].flatMap(([k, { col, o }]) => {
      const id = k.slice(col.length + 1), was = this.read.get(k); if (quiet(col) || (!o && !was)) return [];
      const d = diff(was, o);
      if (col === 'assets' && o) { // Not everyone who reads the log sees prices.
        delete d.a[COST]; delete d.b[COST]; const p = this.read.get('prices/' + id); if (was && 'cost' in o && String(o.cost ?? '') !== String(p?.cost ?? was.cost ?? '')) d.a[COST] = 'изменена';
      }
      return [{ c: col, k: id, n: nameOf(col, id, o || was!), ...d, how: !o ? 'delete' : !was ? 'create' : (col === 'requests' || col === 'purchases' || col === 'assets') && was.status !== o.status ? 'status' : 'update' }];
    });
  }
  /** Next number of a counter, unique for people working at the same time. floor: the largest number known so far. */
  async next(key: string, floor = 0, n = 1): Promise<number> {
    const c = await this.get('counters', key), from = Math.max(c?.n || 0, c ? 0 : floor);
    this.put('counters', key, { n: from + n });
    return from + 1;
  }
  /** The price of a unit is kept apart from its card: everyone who sees the card could read it there. */
  private split(id: string, o: Doc | null): Doc | null {
    if (!o) { if (this.read.get('prices/' + id)) this.raw.del('prices/' + id); return o; }
    const { cost, cur, ...x } = o, sees = roleCan(this.me.role, 'commerce') && roleCan(this.me.role, 'stock'), was = this.read.get('assets/' + id);
    // A card from before version 4.7 changed by someone who may not see prices stays as it is until the prices are moved.
    if (!sees) return was && 'cost' in was ? { ...x, cost: was.cost, ...(was.cur ? { cur: was.cur } : {}) } : x;
    if (String(cost ?? '') !== '' || ('cost' in o && this.read.get('prices/' + id))) this.raw.set('prices/' + id, encode('prices', { id, cost: cost ?? '', cur: cur || '', op: this.op }, this.me.email));
    return x;
  }
  /** Hand the changes over; the server applies all of them or none. */
  flush() {
    const assets = [...this.out.entries()].filter(([, v]) => v.col === 'assets' && v.o).map(([k]) => k.split('/')[1]);
    const C = this.out.has('journal/' + this.op) ? [] : this.changes();
    if (!this.out.has('journal/' + this.op) && (this.notes.length || C.length)) {
      const money = [...this.out.values()].some((v) => v.col === 'ledger'), kind = this.notes.find((n) => n.kind)?.kind || (money && !C.some((c) => c.c === 'purchases') ? 'budget' : C[0]?.how) || 'update', N = this.notes.length ? this.notes : [{ act: MODS[modOf(C[0].c, C[0].k)], txt: C.map((c) => c.n).join('; ') }];
      const mods = [...new Set([...this.notes.flatMap((n) => (n.mod ? [n.mod] : [])), ...C.map((c) => modOf(c.c, c.k)), ...(money ? ['budgets'] : []), ...(kind === 'restore' || kind === 'purge' || kind === 'delete' ? ['trash'] : [])])];
      // Many records at once (a big delivery, moving data): the names stay, the values are cut to what one line may hold.
      let room = 60000; const ch = C.slice(0, 80).map(({ how: _h, ...c }) => { const n = JSON.stringify(c).length; room -= n; return room > 0 ? c : { ...c, b: {}, a: {} }; });
      this.put('journal', this.op, { act: N[0].act, txt: N.map((n) => n.txt).filter(Boolean).join('; ').slice(0, 1500), ref: N.find((n) => n.ref)?.ref || '', assets, name: this.me.name, role: this.me.role, kind, mods, why: this.notes.find((n) => n.why)?.why || '', ch, res: 'ok' });
    }
    for (const [k, v] of this.out) {
      if (v.col === 'assets') v.o = this.split(k.split('/')[1], v.o);
      if (v.o) this.raw.set(k, encode(v.col, v.o, this.me.email)); else this.raw.del(k);
    }
    for (const [k, v] of this.plain) this.raw.set(k, v);
  }
}

export async function runOp<R>(db: Db, f: (t: T) => Promise<R>): Promise<R> {
  const me = db.me() || { email: '', name: '', role: 'admin' }; let last: T | undefined;
  try { return await db.tx(async (raw) => { const t = (last = new T(raw, me)); const r = await f(t); t.flush(); return r; }); }
  catch (e) { if (e && typeof e === 'object' && last?.tried) (e as any).tried = last.tried; throw e; }
}
/** A line of the log that belongs to no record: signing in and out, an operation the database refused. */
export const logLine = (db: Db, x: { act: string; txt: string; kind: Kind; mods?: string[]; res?: 'ok' | 'err'; err?: string; why?: string }) => runOp(db, async (t) => { t.put('journal', t.op, { ref: '', assets: [], name: t.me.name, role: t.me.role, mods: [], ch: [], why: '', res: 'ok', ...x }); });

/** Database in memory, for work without an account and for tests. Transactions go one after another. */
export function memoryDb(docs: Map<string, Doc>, me: () => Account | null, saved?: () => void): Db {
  let line: Promise<unknown> = Promise.resolve();
  return {
    me,
    tx: (f) => {
      const p = line.then(async () => {
        const w: [string, Doc | null][] = [];
        const r = await f({ get: async (k) => docs.get(k), set: (k, v) => { w.push([k, v]); }, del: (k) => { w.push([k, null]); } });
        const was = w.map(([k]) => [k, docs.get(k)] as const);
        for (const [k, v] of w) if (v) docs.set(k, v); else docs.delete(k);
        try { saved?.(); } catch (e) { for (const [k, v] of was) if (v) docs.set(k, v); else docs.delete(k); throw e; }
        return r;
      });
      line = p.catch(() => {});
      return p;
    },
  };
}
