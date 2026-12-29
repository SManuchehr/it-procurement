// Questions to the state: who holds what, what is free, what waits for whom. Changes are made in ops.ts and buy.ts.
import { S } from './store';
import { personByName, rno as no } from './ops';
import { daysTo, nk } from './util';
import { fromC } from './money';
import { compare } from './buy';
import { fit } from './grades';
import { can, scope } from './roles';
import { FIX, FREE, OUT, RES, USE, type Asset, type Line, type OldReq, type Purchase, type Req, type StageData } from './model';

export const org = () => S.org;
export const rno = no;
export { personByName };
type AnyReq = OldReq & { assets?: string[] };
export const reqAssets = (r: Req | AnyReq): Asset[] => ('v' in r ? r.lines.map((l) => l.asset) : r.assets || []).map((i) => S.assets[i || '']).filter(Boolean).sort((a, b) => (a.inv < b.inv ? -1 : 1));
/** Saved data of stage n of the document forms (empty object when not filled). */
export const d = (r: OldReq, n: number): StageData => (r.d && r.d[n]) || {};
export const total = (rows?: StageData[]) => (rows || []).reduce((s, x) => s + (Number(x.qty) || 1) * (Number(x.price) || 0), 0);

export const isOpen = (r: Req) => ['На проверке', 'На доработке', 'В работе'].includes(r.status);
export const isLate = (r: Req) => isOpen(r) && !!r.due && (daysTo(r.due) as number) < 0;
/** Full days since the request last moved. */
export const idleDays = (r: Req) => { const L = r.log || [], t = L.length ? L[L.length - 1][0] : 0; return t ? Math.floor((Date.now() - t) / 864e5) : 0; };
export const reqPurs = (r: Req) => Object.values(S.purs).filter((p) => p.req === r.id).sort((a, b) => (a.no < b.no ? 1 : -1));

/** The next step of a request and who has to do it. */
export type Phase = 'check' | 'back' | 'exc' | 'source' | 'offers' | 'finance' | 'order' | 'delivery' | 'prep' | 'issue' | 'use' | 'end';
export const PHASE: Record<Phase, [string, string]> = {
  check: ['Проверить заявку', 'NavTech'], back: ['Доработать заявку', 'Автор заявки'], exc: ['Утвердить исключение', 'Администратор'], source: ['Подобрать со склада или купить', 'NavTech'],
  offers: ['Собрать предложения', 'NavTech, закупки'], finance: ['Утвердить закупку', 'Финансы'], order: ['Оформить заказ', 'NavTech, закупки'], delivery: ['Ждём поставку', 'NavTech, склад'],
  prep: ['Подготовить рабочее место', 'NavTech, IT'], issue: ['Выдать сотруднику', 'NavTech, склад'], use: ['В эксплуатации', ''], end: ['Завершена', ''],
};
const has = (r: Req, st: Line['st']) => r.lines.some((l) => l.st === st);
export function phase(r: Req): Phase {
  if (r.status === 'На проверке') return 'check'; if (r.status === 'На доработке') return 'back';
  if (r.status === 'В эксплуатации') return 'use'; if (r.status !== 'В работе') return 'end';
  if (r.exc === 'wait') return 'exc'; if (has(r, 'Проверка') || !r.lines.length) return 'source'; if (has(r, 'Закупка')) return 'offers'; if (has(r, 'На утверждении')) return 'finance'; if (has(r, 'Утверждено')) return 'order'; if (has(r, 'Заказано')) return 'delivery';
  if (has(r, 'Зарезервировано')) return 'prep'; return 'issue';
}
const OF: Record<Line['st'], Phase> = { 'Проверка': 'source', 'Закупка': 'offers', 'На утверждении': 'finance', 'Утверждено': 'order', 'Заказано': 'delivery', 'Зарезервировано': 'prep', 'Готово к выдаче': 'issue', 'Выдано': 'use', 'Возвращено': 'end' };
/** Everything that can be done now: positions of one request may be at different points. */
export const phases = (r: Req): Phase[] => (r.status === 'В работе' && r.exc !== 'wait' && r.lines.length ? [...new Set(r.lines.map((l) => OF[l.st]))].filter((p) => p !== 'use' && p !== 'end') : [phase(r)]);
/** What waits for this person follows from their rights. */
export const duty = (): Phase[] => ([['check', can('req.process')], ['back', (can('req.create') || can('hire')) && !can('req.process')], ['exc', can('exc')], ['source', can('reserve')], ['offers', can('buy')], ['finance', can('approve')], ['order', can('buy')], ['delivery', can('stock')], ['prep', can('prep')], ['issue', can('issue')]] as [Phase, boolean][]).filter(([, on]) => on).map(([p]) => p);
/** A returned request is corrected by its author, or by the head of the department. */
export const forMe = (r: Req, p: Phase) => p !== 'back' || scope() !== 'all' || r.creator === S.me?.email;
export const isMine = (r: Req) => { const D = duty(); return isOpen(r) && phases(r).some((p) => D.includes(p) && forMe(r, p)); };
/** Share of the way passed, by the slowest position. */
export const WAY: { k: Phase[]; t: string }[] = [{ k: ['check', 'back', 'exc'], t: 'Проверка' }, { k: ['source'], t: 'Подбор' }, { k: ['offers', 'finance', 'order', 'delivery'], t: 'Закупка' }, { k: ['prep'], t: 'Подготовка' }, { k: ['issue'], t: 'Выдача' }, { k: ['use', 'end'], t: 'В эксплуатации' }];

/* ---------- people and what they hold ---------- */
const HELD = [OUT, USE, FIX];
export const isHeld = (a: Asset) => HELD.includes(a.status) && !!a.holder;
export const holds = (name?: string) => { const k = nk(name); return k ? Object.values(S.assets).filter((a) => isHeld(a) && nk(a.holder) === k).sort((a, b) => (a.inv < b.inv ? -1 : 1)) : []; };
/** Can be given out right now: free, checked and not reserved. */
export const freeAssets = () => Object.values(S.assets).filter((a) => a.status === FREE && !a.chk && !a.res).sort((a, b) => (a.inv < b.inv ? -1 : 1));
export const keptFor = (a: Asset) => (a.status === RES && a.res ? S.reqs[a.res] : undefined);
const lastReq = (f: (r: Req) => boolean) => Object.values(S.reqs).filter(f).sort((a, b) => b.year - a.year || b.no - a.no)[0];
/** Department and its head as they were given last time. */
export const knownDept = (name?: string): string => personByName(name)?.dept || holds(name).find((a) => a.dept)?.dept || (nk(name) && lastReq((r) => nk(r.emp) === nk(name) && !!r.dept)?.dept) || '';
export const knownHead = (dept?: string): string => (dept && lastReq((r) => r.dept === dept && !!r.head)?.head) || '';
export const staffReqs = (p: { name?: string }) => { const k = nk(p.name); return k ? Object.values(S.reqs).filter((r) => nk(r.emp) === k) : []; };

/** Free units for a position, best first: fits the grade, says enough about itself, cheaper and older first. */
export function candidates(l: Line): { a: Asset; f: ReturnType<typeof fit> }[] {
  return freeAssets().map((a) => ({ a, f: fit(l, a) })).filter((x) => x.f.type).sort((x, y) => x.f.low.length - y.f.low.length || x.f.ask.length - y.f.ask.length || (x.a.cond === 'Новый' ? 1 : 0) - (y.a.cond === 'Новый' ? 1 : 0) || ((x.a.acc || '') < (y.a.acc || '') ? -1 : 1));
}
/** A set of units for all open positions, every unit once. */
export function autoPick(r: Req) {
  const used = new Set<string>(), out: { line: string; asset: string }[] = [];
  for (const l of r.lines) if (l.st === 'Проверка') { const c = candidates(l).find((x) => x.f.ok && !used.has(x.a.id)); if (c) { used.add(c.a.id); out.push({ line: l.id, asset: c.a.id }); } }
  return out;
}

/** Values of a reference list, plus values found in the data where useful. */
export function dictList(k: string) {
  const L = (S.dict[k] || []).slice(), add = (v?: string) => { if (v && !L.includes(v)) L.push(v); };
  if (k === 'suppliers') { for (const s of Object.values(S.sups)) if (!s.off) add(s.name); }
  if (k === 'positions') for (const p of Object.values(S.staff)) add(p.pos);
  if (k === 'dirs') for (const p of Object.values(S.staff)) add(p.dir);
  if (k === 'depts') { for (const p of Object.values(S.staff)) add(p.dept); for (const r of Object.values(S.reqs)) add(r.dept); }
  return L;
}

/** The request as forms of the documents, so that every Word document and the users' own templates keep working. */
export function forms(r: Req, p: Purchase | undefined = reqPurs(r).find((x) => !['cancelled', 'rejected'].includes(x.status))): AnyReq {
  const D: Record<number, StageData> = {}, o = p?.offers[p.pick >= 0 ? p.pick : p.rec], old = r.old?.d || {}, items = new Map<string, StageData>(), src = p ? r.lines.filter((l) => p.lines.some((z) => z.id === l.id)) : r.lines;
  for (const l of src) { const k = l.type + '|' + l.spec + '|' + (l.price || ''), i = items.get(k); if (i) i.qty++; else items.set(k, { name: l.type, spec: l.spec, qty: 1, price: l.price || '' }); }
  const day = (x: string) => { const l = r.log.find((z) => z[1].startsWith(x)); return l ? new Date(l[0]).toISOString().slice(0, 10) : ''; };
  D[1] = { ...old[1], date: old[1]?.date || r.created, due: r.due, dept: r.dept, head: r.head, emp: r.emp, pos: r.pos, kind: r.kind, need: r.need, why: r.why };
  D[3] = items.size && !old[3] ? { items: [...items.values()], soft: r.extra || '', author: S.org.it, date: day('Принята') || r.created } : old[3] || {};
  if (p) {
    const sc = compare(p, r);
    D[4] = { offers: p.offers.map((z, i) => ({ sup: z.sup, sum: z.sum, days: z.days || '', war: z.war || '', pay: z.pay || '', valid: z.valid || '', note: z.note || '', score: sc.find((q) => q.i === i)?.total ?? '' })), pick: o?.sup || '', reason: p.recWhy, author: S.org.proc, date: p.created };
    D[5] = { sup: o?.sup || '', sum: p.sum || '', budget: S.buds[p.budget]?.name || '', boss: p.decided?.name || '', dec: p.decided ? 'Согласовано' : p.status === 'rejected' ? 'Отклонено' : '', date: p.decided?.at.slice(0, 10) || '', note: p.decided?.why || '' };
    D[6] = p.order ? { ...p.order, author: p.order.name } : {};
    D[7] = p.recv ? { date: p.recv.date, waybill: p.recv.waybill, units: p.recv.assets.map((i) => S.assets[i]).filter(Boolean), accOk: true, it: p.recv.name, acc: S.org.acc, note: p.recv.note } : {};
    D[8] = p.recv ? { date: p.recv.date, mol: p.recv.mol, loc: p.recv.loc } : {};
  } else for (const n of [4, 5, 6, 7, 8]) if (old[n]) D[n] = old[n];
  D[9] = r.prep || {}; D[10] = r.issue || {}; D[11] = old[11] || {}; D[12] = old[12] || {};
  return { id: r.id, no: r.no, year: r.year, created: r.created, stage: 12, status: r.status, d: D, done: {}, log: r.log, assets: r.lines.map((l) => l.asset!).filter(Boolean) };
}

/* ---------- budget and forecast ---------- */
export const yearBuds = (y: number) => Object.values(S.buds).filter((b) => b.year === y && (b.status !== 'Проект' || b.reserved + b.spent > 0)).sort((a, b) => (a.name < b.name ? -1 : 1));
/** What open requests will still cost by guide prices, per currency; positions without a price are counted apart. */
export function forecast() {
  const by: Record<string, number> = {}; let blank = 0, n = 0;
  for (const r of Object.values(S.reqs)) if (r.status === 'В работе') for (const l of r.lines) if (['Проверка', 'Закупка', 'На утверждении'].includes(l.st) && !(l.st === 'Проверка' && candidates(l).some((c) => c.f.ok))) {
    const p = l.pur ? S.purs[l.pur] : undefined, o = p?.offers[p.rec], it = o?.items.find((i) => i.line === l.id); n++;
    if (it?.price) by[o!.cur] = (by[o!.cur] || 0) + it.price; else if (l.price) by[l.cur || S.org.cur] = (by[l.cur || S.org.cur] || 0) + l.price; else blank++;
  }
  return { by, blank, n };
}
/** Later corrections of what a purchase cost. */
const fixes = (id: string) => Object.values(S.ledger).reduce((s, o) => s + (o.pur === id && (o.kind === 'fix' || o.kind === 'storno') ? o.dSpent : 0), 0);
export const spentBy = (y: number, key: (p: Purchase) => string, cur: string) => {
  const m: Record<string, number> = {}; for (const p of Object.values(S.purs)) if (p.status === 'received' && p.recv!.date.startsWith(String(y)) && S.buds[p.budget]?.cur === cur) m[key(p) || 'Не указано'] = (m[key(p) || 'Не указано'] || 0) + fromC(p.fact + fixes(p.id)); return Object.entries(m).sort((a, b) => b[1] - a[1]);
};

