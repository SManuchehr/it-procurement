// Purchases and the annual budget: offers, comparison, finance decision, order, receiving. Money moves only together with the purchase.
import { S } from './store';
import { need, type T } from './db';
import { daysTo, fd, norm, today, uid } from './util';
import { cents, convert, fromC, left, rateFor, sum, sumC } from './money';
import { parseSpec } from './grades';
import { MAXPHOTO, putPhoto, type Photo } from './photo';
import type { Budget, Ledger, Line, Offer, Purchase, Rate, Req, Supplier } from './model';
import { notWaiting, rno, say, step, unitsIn, type Unit } from './ops';

const getPur = (t: T, id: string) => t.must<Purchase>('purchases', id, 'Закупка');
const getReq = (t: T, id: string) => t.must<Req>('requests', id, 'Заявка');
const note = (t: T, p: Purchase, x: string) => { p.log = [...(p.log || []), { t: t.now, x, w: t.me.name }]; };
const save = (t: T, p: Purchase) => t.put('purchases', p.id, p);
/** Bring the positions of the request to the state of the purchase. */
async function lines(t: T, p: Purchase, st: Line['st'], txt: string, more?: (r: Req) => void) {
  const r = await getReq(t, p.req);
  for (const x of p.lines) { const l = r.lines.find((z) => z.id === x.id && z.pur === p.id); if (!l) continue; if (st === 'Проверка') delete l.pur; step(t, l, st, txt); }
  more?.(r); say(t, r, 'Закупка ' + p.no + ': ' + txt.toLowerCase()); t.put('requests', r.id, r); return r;
}

export async function createPurchase(t: T, reqId: string, ids: string[]): Promise<Purchase> {
  const r = await getReq(t, reqId); need(r.status === 'В работе', 'Заявка не в работе'); notWaiting(r); need(ids.length, 'Отметьте позиции для закупки');
  const y = new Date().getFullYear(), n = await t.next('pur-' + y, Object.values(S.purs).filter((p) => p.year === y).reduce((m, p) => Math.max(m, Number(p.no.split('-').pop()) || 0), 0));
  const p: Purchase = { id: uid(), no: 'ЗК-' + y + '-' + String(n).padStart(3, '0'), year: y, created: today(), req: r.id, reqNo: rno(r), dept: r.dept, emp: r.emp, status: 'draft', lines: [], offers: [], rec: -1, recWhy: '', overWhy: '', pick: -1, sum: 0, cur: '', rate: 0, rateOn: '', sumB: 0, budget: '', cat: '', fact: 0, decided: null, order: null, recv: null, log: [] };
  for (const id of ids) {
    const l = r.lines.find((z) => z.id === id); need(l && l.st === 'Проверка' && !l.pur && !l.asset, (l?.type || 'Позиция') + ': уже закупается или взято со склада');
    l!.pur = p.id; step(t, l!, 'Закупка', 'Нужна закупка: ' + p.no); p.lines.push({ id: l!.id, type: l!.type, spec: l!.spec, price: l!.price || 0, cur: l!.cur || '' });
  }
  note(t, p, 'Закупка создана'); say(t, r, 'Создана закупка ' + p.no + ': ' + p.lines.map((l) => l.type).join(', '));
  save(t, p); t.put('requests', r.id, r); t.note('Закупка', p.no + ' по заявке ' + rno(r), p.id); return p;
}

/* ---------- comparison ---------- */
export interface Score { i: number; o: Offer; base: number | null; total: number; parts: Record<string, number>; flags: string[] }
export const WEIGHTS: [string, string, number][] = [['price', 'Цена', 45], ['spec', 'Соответствие требованиям', 20], ['war', 'Гарантия', 10], ['days', 'Срок поставки', 10], ['hist', 'История поставщика', 5], ['pay', 'Условия оплаты', 5], ['avail', 'Наличие', 5]];
const pdate = (v?: string) => { const m = (v || '').match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/); return m ? m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0') : v || ''; };
/** Past purchases of a supplier: how many, share delivered on time, last prices. */
/** Finished purchases from a supplier; `till` = as it was known on that day, `skip` = without this purchase. */
export function supHistory(name: string, till = '', skip = '') {
  const L = Object.values(S.purs).filter((p) => p.status === 'received' && p.id !== skip && (!till || p.recv!.date <= till) && norm(p.offers[p.pick]?.sup) === norm(name));
  const on = L.filter((p) => p.order?.eta && p.recv!.date <= p.order.eta).length, timed = L.filter((p) => p.order?.eta).length;
  const D = L.filter((p) => p.order?.ddate).map((p) => (Date.parse(p.recv!.date) - Date.parse(p.order!.ddate)) / 864e5);
  return { n: L.length, on, timed, days: D.length ? Math.round(D.reduce((a, b) => a + b, 0) / D.length) : 0, prices: L.flatMap((p) => p.offers[p.pick].items.map((i) => ({ date: p.recv!.date, no: p.no, id: p.id, what: i.model || p.lines.find((l) => l.id === i.line)?.type || '', price: i.price, cur: p.cur }))).sort((a, b) => (a.date < b.date ? 1 : -1)) };
}
/** Score every offer from 0 to 100. Sums are compared in one currency; an offer without a known rate is not ranked. */
export function compare(p: Purchase, r?: Req): Score[] {
  // After the decision the comparison stays as Finance saw it: later rates and deliveries do not change it.
  const base = S.org.cur, till = p.decided?.at.slice(0, 10) || '', R = Object.values(S.rates).filter((x) => !till || x.date <= till);
  const L: Score[] = p.offers.map((o, i) => ({ i, o, base: convert(o.sum, o.cur, base, R), total: 0, parts: {}, flags: [] }));
  for (const s of L) {
    const o = s.o, v = pdate(o.valid);
    if (s.base === null) s.flags.push('нет курса ' + o.cur + ' → ' + base);
    if (/^\d{4}-/.test(v) && (till ? v < till : (daysTo(v) as number) < 0)) s.flags.push('предложение просрочено (' + fd(v) + ')');
    const miss = p.lines.filter((l) => !o.items.some((i) => i.line === l.id && i.price > 0)); if (miss.length) s.flags.push('нет цены: ' + miss.map((l) => l.type).join(', '));
    if (!o.war) s.flags.push('не указана гарантия'); if (!o.days) s.flags.push('не указан срок');
  }
  const good = L.filter((s) => s.base !== null && !s.flags.some((f) => /^(нет|предлож)/.test(f))), G = good.length ? good : L.filter((s) => s.base !== null);
  const minP = Math.min(...G.map((s) => s.base!)), maxW = Math.max(0, ...G.map((s) => s.o.war || 0)), minD = Math.min(...G.filter((s) => s.o.days).map((s) => s.o.days!));
  for (const s of L) {
    const o = s.o, W = Object.fromEntries(WEIGHTS.map(([k, , w]) => [k, w])), h = supHistory(o.sup, till, p.id);
    let fitN = 0; for (const l of p.lines) {
      const m = r?.lines.find((z) => z.id === l.id)?.min, it = o.items.find((i) => i.line === l.id); if (!it?.price) continue;
      const have = parseSpec(it.model), want = Object.entries(m || {}).filter(([, v]) => v); if (!want.length) { fitN += 1; continue; }
      const low = want.filter(([k, v]) => have[k as 'ram'] && have[k as 'ram'] < v! * 0.9), ask = want.filter(([k]) => !have[k as 'ram']);
      if (low.length) s.flags.push(l.type + ': ниже требований'); fitN += (want.length - low.length - ask.length * 0.5) / want.length;
    }
    s.parts = {
      price: s.base ? Math.min(1, minP / s.base) * W.price : 0, spec: p.lines.length ? (fitN / p.lines.length) * W.spec : 0, war: maxW ? Math.min(1, (o.war || 0) / maxW) * W.war : 0,
      days: o.days && isFinite(minD) ? Math.min(1, minD / o.days) * W.days : 0, hist: h.timed ? (h.on / h.timed) * W.hist : h.n ? W.hist * 0.6 : W.hist * 0.4,
      pay: /после|постоплат|отсроч/i.test(o.pay || '') ? W.pay : /100\s*%?\s*предоплат|предоплата 100/i.test(o.pay || '') ? 0 : W.pay * 0.5, avail: /налич|склад/i.test(o.avail || '') && !/нет/i.test(o.avail || '') ? W.avail : o.avail ? 1 : W.avail * 0.4,
    };
    for (const k in s.parts) s.parts[k] = Math.round(s.parts[k] * 10) / 10;
    s.total = Math.max(0, Math.round(Object.values(s.parts).reduce((a, b) => a + b, 0)) - (G.includes(s) ? 0 : 20));
  }
  return L.sort((a, b) => b.total - a.total || (a.base ?? Infinity) - (b.base ?? Infinity));
}
export const cheapest = (L: Score[]) => L.filter((s) => s.base !== null).sort((a, b) => a.base! - b.base!)[0];
export function advice(L: Score[]): string {
  const b = L[0]; if (!b) return ''; const c = cheapest(L), next = L[1];
  return '«' + b.o.sup + '»: ' + b.total + ' из 100 баллов, ' + sum(b.o.sum, b.o.cur) + (c && c !== b ? ', дороже самого дешёвого на ' + Math.round((b.base! / c.base! - 1) * 100) + '%, но лучше по остальным условиям' : ', самая низкая цена') + (b.o.war ? ', гарантия ' + b.o.war + ' мес.' : '') + (b.o.days ? ', поставка ' + b.o.days + ' дн' : '') + '.' + (next ? ' Следующее: «' + next.o.sup + '», ' + next.total + '.' : '');
}
/** Positions of an offer above the guide price of the grade. */
export function overGuide(p: Purchase, o?: Offer): { type: string; price: number; cur: string; guide: number; pc: number }[] {
  if (!o) return [];
  return p.lines.flatMap((l) => {
    const it = o.items.find((i) => i.line === l.id); if (!it?.price || !l.price) return [];
    const g = convert(l.price, l.cur || S.org.cur, o.cur); return g && it.price > g * 1.0001 ? [{ type: l.type, price: it.price, cur: o.cur, guide: Math.round(g * 100) / 100, pc: Math.round((it.price / g - 1) * 100) }] : [];
  });
}

/* ---------- preparation by NavTech ---------- */
export async function saveOffers(t: T, id: string, v: Pick<Purchase, 'offers' | 'rec' | 'recWhy' | 'overWhy'>, seen?: number) {
  const p = await getPur(t, id); need(p.status === 'draft', 'Закупка уже ' + (p.status === 'approval' ? 'на утверждении' : 'обработана'));
  need(seen === undefined || (p.rev || 0) === seen, 'Закупку только что изменил другой человек. Обновите данные и повторите');
  for (const o of v.offers) { need(o.sup.trim(), 'Укажите поставщика'); o.sum = Math.round(o.items.reduce((s, i) => s + (Number(i.price) || 0), 0) * 100) / 100; need(o.cur, o.sup + ': укажите валюту'); }
  Object.assign(p, v); note(t, p, 'Предложения сохранены: ' + p.offers.length); save(t, p); t.note('Закупка', p.no + ': предложения', id);
}
/** Why the purchase cannot go to finance yet ('' when it can). */
export function lacks(p: Purchase, r?: Req): string {
  if (!p.offers.length) return 'Добавьте предложения поставщиков';
  const o = p.offers[p.rec]; if (!o) return 'Выберите рекомендуемое предложение';
  if (p.lines.some((l) => !o.items.some((i) => i.line === l.id && i.price > 0))) return 'В рекомендуемом предложении есть позиции без цены';
  const L = compare(p, r), c = cheapest(L), me = L.find((s) => s.i === p.rec)!;
  if (me.base === null) return 'Укажите курс ' + o.cur + ' в «Справочники → Курсы валют»';
  if (c && c.base! < me.base && !p.recWhy.trim()) return 'Рекомендовано не самое дешёвое предложение: напишите почему';
  if (overGuide(p, o).length && !p.overWhy.trim()) return 'Цена выше ориентира грейда: напишите обоснование для финансов';
  return '';
}
export async function submit(t: T, id: string) {
  const p = await getPur(t, id); need(p.status === 'draft', 'Закупка уже отправлена'); const w = lacks(p, await getReq(t, p.req)); need(!w, w);
  p.status = 'approval'; note(t, p, 'Отправлена в финансовый отдел, рекомендовано: ' + p.offers[p.rec].sup); save(t, p);
  await lines(t, p, 'На утверждении', 'Отправлена финансам'); t.note('Закупка', p.no + ': на утверждение', id);
}
export async function withdraw(t: T, id: string) {
  const p = await getPur(t, id); need(p.status === 'approval', 'Закупка уже не на утверждении');
  p.status = 'draft'; note(t, p, 'Отозвана с утверждения'); save(t, p); await lines(t, p, 'Закупка', 'Отозвана с утверждения'); t.note('Закупка', p.no + ': отозвана', id);
}

/* ---------- budget ---------- */
/** The only way to change a budget: one numbered line of the ledger with the sums before it. The same key cannot be booked twice. */
async function book(t: T, b: Budget, x: Omit<Ledger, 'id' | 'budget' | 'at' | 'no'>, id = uid()) {
  need(!(await t.get('ledger', id)), 'Эта операция уже проведена');
  const y = new Date(t.now).getFullYear(), no = 'БО-' + y + '-' + String(await t.next('bud-' + y)).padStart(4, '0'), was = { was: b.total, wasRes: b.reserved, wasSpent: b.spent };
  b.total += x.dTotal; b.reserved += x.dRes; b.spent += x.dSpent; b.last = id;
  const c = x.cat && b.cats[x.cat]; if (c) { c.reserved += x.dRes; c.spent += x.dSpent; }
  t.put('ledger', id, { ...x, ...was, no, budget: b.id, bname: b.name + ', ' + b.year, dept: b.dept, cur: b.cur, name: t.me.name }); t.put('budgets', b.id, b);
}
export async function createBudget(t: T, v: Pick<Budget, 'name' | 'year' | 'cur' | 'item' | 'dept' | 'approved' | 'status'> & { total: number; cats: Budget['cats'] }) {
  need(v.name.trim(), 'Укажите название'); need(v.year > 2000, 'Укажите год'); need(v.cur, 'Укажите валюту'); need(v.total >= 0, 'Сумма бюджета не может быть меньше нуля');
  need(v.status !== 'Утверждён' || v.approved, 'Укажите дату утверждения'); catsOk(v.cats, v.total);
  const b: Budget = { ...v, total: 0, reserved: 0, spent: 0, id: uid() };
  await book(t, b, { kind: 'open', dTotal: v.total, dRes: 0, dSpent: 0, txt: v.name + ', ' + v.year, dLim: lims(v.cats, {}) }); t.note('Бюджет', 'Создан: ' + v.name + ' ' + v.year + ', ' + sumC(v.total, v.cur), b.id); return b;
}
/** By how much the limits differ. */
const lims = (now: Budget['cats'], was: Budget['cats']) => Object.fromEntries([...new Set([...Object.keys(was), ...Object.keys(now)])].map((k) => [k, (now[k]?.lim || 0) - (was[k]?.lim || 0)] as [string, number]).filter(([, n]) => n));
const catsOk = (c: Budget['cats'], total: number) => { const L = Object.values(c); need(!L.length || L.reduce((s, z) => s + z.lim, 0) <= total, 'Сумма категорий больше бюджета'); };
const CARD: [keyof Budget, string][] = [['name', 'название'], ['item', 'статья'], ['dept', 'подразделение'], ['approved', 'дата утверждения'], ['status', 'статус']];
/** Revision (new total or limits, with a reason) or a change of the details. What it was before stays in the ledger for good. */
export async function changeBudget(t: T, id: string, v: Partial<Pick<Budget, 'name' | 'item' | 'dept' | 'approved' | 'status'>> & { total: number; lims: Record<string, number> }, why: string) {
  const b = await t.must<Budget>('budgets', id, 'Бюджет'), d = v.total - b.total, cats: Budget['cats'] = {};
  for (const [k, lim] of Object.entries(v.lims)) cats[k] = { lim, reserved: b.cats[k]?.reserved || 0, spent: b.cats[k]?.spent || 0 };
  for (const [k, c] of Object.entries(b.cats)) need(cats[k] || (!c.reserved && !c.spent), 'Категорию «' + k + '» нельзя убрать: по ней есть расходы');
  need(!Object.keys(cats).length || Object.keys(b.cats).length || (!b.reserved && !b.spent), 'По бюджету уже есть расходы без категорий: разделить его нельзя');
  need(v.total >= 0, 'Сумма бюджета не может быть меньше нуля'); catsOk(cats, v.total);
  const moved = JSON.stringify(Object.entries(cats).map(([k, c]) => [k, c.lim])) !== JSON.stringify(Object.entries(b.cats).map(([k, c]) => [k, c.lim]));
  need(!(d || moved) || why.trim(), 'Напишите причину пересмотра');
  const { total: _t, lims: _l, ...rest } = v, s = (n?: number) => (n === undefined ? 'нет' : sumC(n));
  need((rest.status || b.status) !== 'Утверждён' || (rest.approved ?? b.approved), 'Укажите дату утверждения');
  const diff = [...[...new Set([...Object.keys(b.cats), ...Object.keys(cats)])].filter((k) => b.cats[k]?.lim !== cats[k]?.lim).map((k) => k + ': ' + s(b.cats[k]?.lim) + ' → ' + s(cats[k]?.lim)),
    ...CARD.filter(([k]) => k in rest && (rest as any)[k] !== b[k]).map(([k, n]) => { const f = (x: any) => (k === 'approved' ? fd(x) : x) || 'пусто'; return n + ': ' + f(b[k]) + ' → ' + f((rest as any)[k]); })].join('; ');
  need(d || moved || diff, 'Ничего не изменилось');
  const dLim = lims(cats, b.cats); Object.assign(b, rest); b.cats = cats;
  await book(t, b, { kind: d ? 'fund' : moved ? 'move' : 'edit', dTotal: d, dRes: 0, dSpent: 0, diff, dLim, txt: why.trim() || 'Изменены данные' }); t.note('Бюджет', b.name + ': ' + (d ? (d > 0 ? '+' : '') + sumC(d, b.cur) : moved ? 'перераспределение' : 'правка'), id, { kind: 'budget', why: why.trim() });
}

/* ---------- corrections by hand ---------- */
/** key is made when the form opens: a second click or a repeated request finds it already used. */
export interface Fix { key: string; why: string; basis?: string; com?: string }
const said = (x: Fix) => { need(x.why.trim(), 'Напишите причину'); return { txt: x.why.trim(), ...(x.basis?.trim() ? { basis: x.basis.trim() } : {}), ...(x.com?.trim() ? { com: x.com.trim() } : {}) }; };
const openBud = async (t: T, id: string) => { const b = await t.must<Budget>('budgets', id, 'Бюджет'); need(b.status !== 'Закрыт', 'Бюджет «' + b.name + '» закрыт: операции по нему не проводятся'); return b; };
const limit = (b: Budget, cat: string, d: number) => { if (!cat) return {}; need(b.cats[cat], 'Категории «' + cat + '» нет в бюджете'); b.cats[cat].lim += d; need(b.cats[cat].lim >= 0, 'Лимит категории «' + cat + '» не может быть меньше нуля'); return { dLim: { [cat]: d } }; };
const more = (n: number, cur: string) => (n > 0 ? '+' : '−') + sumC(Math.abs(n), cur);
/** Add money to the plan or take it away. d in hundredths. */
export async function adjust(t: T, x: Fix & { budget: string; cat: string; d: number }) {
  const w = said(x), b = await openBud(t, x.budget); need(x.d, 'Укажите сумму'); need(b.total + x.d >= 0, 'Бюджет не может стать меньше нуля: сейчас ' + sumC(b.total, b.cur));
  const l = limit(b, x.cat, x.d); catsOk(b.cats, b.total + x.d);
  await book(t, b, { kind: 'fund', dTotal: x.d, dRes: 0, dSpent: 0, cat: x.cat, ...l, ...w }, x.key); t.note('Бюджет', b.name + ': ' + more(x.d, b.cur) + (x.cat && ', ' + x.cat), b.id, { kind: 'budget', why: w.txt });
}
/** Between categories of one budget, or between budgets of departments: then the plan of one goes down and of the other up. */
export async function transfer(t: T, x: Fix & { from: string; fromCat: string; to: string; toCat: string; sum: number }) {
  const w = said(x), a = await openBud(t, x.from); need(x.sum > 0, 'Укажите сумму'); need(x.from !== x.to || x.fromCat !== x.toCat, 'Выберите, куда перенести');
  need(x.sum <= room(a, x.fromCat), 'Можно перенести не больше свободного: ' + sumC(Math.max(0, room(a, x.fromCat)), a.cur));
  if (x.from === x.to) {
    need(Object.keys(a.cats).length, 'Бюджет не разделён на категории'); const dLim = { ...limit(a, x.fromCat, -x.sum).dLim, ...limit(a, x.toCat, x.sum).dLim }; catsOk(a.cats, a.total);
    await book(t, a, { kind: 'move', dTotal: 0, dRes: 0, dSpent: 0, dLim, diff: (x.fromCat || 'не распределено') + ' → ' + (x.toCat || 'не распределено') + ': ' + sumC(x.sum, a.cur), ...w }, x.key);
    t.note('Бюджет', a.name + ': ' + sumC(x.sum, a.cur) + ' из «' + (x.fromCat || 'не распределено') + '» в «' + (x.toCat || 'не распределено') + '»', a.id, { kind: 'budget', why: w.txt }); return;
  }
  const b = await openBud(t, x.to); need(a.cur === b.cur, 'Валюты бюджетов разные: ' + a.cur + ' и ' + b.cur); const k1 = x.key + '-1', k2 = x.key + '-2', way = a.name + (x.fromCat && ', ' + x.fromCat) + ' → ' + b.name + (x.toCat && ', ' + x.toCat);
  const l1 = limit(a, x.fromCat, -x.sum), l2 = limit(b, x.toCat, x.sum); catsOk(a.cats, a.total - x.sum); catsOk(b.cats, b.total + x.sum);
  await book(t, a, { kind: 'transfer', dTotal: -x.sum, dRes: 0, dSpent: 0, cat: x.fromCat, ...l1, pair: k2, diff: way, ...w }, k1); await book(t, b, { kind: 'transfer', dTotal: x.sum, dRes: 0, dSpent: 0, cat: x.toCat, ...l2, pair: k1, diff: way, ...w }, k2);
  t.note('Бюджет', way + ': ' + sumC(x.sum, a.cur), a.id, { kind: 'budget', why: w.txt });
}
/** Real spending that no purchase shows, or a mistake in it. Never touches the plan and the reserve. */
export async function fixSpent(t: T, x: Fix & { budget: string; cat: string; d: number; pur?: string }) {
  const w = said(x), b = await openBud(t, x.budget), p = x.pur ? await t.must<Purchase>('purchases', x.pur, 'Закупка') : undefined; need(x.d, 'Укажите сумму');
  need(!p || (p.status === 'received' && p.budget === b.id), 'Закупка не получена или оплачена из другого бюджета'); const cat = p ? p.cat : x.cat, c = b.cats[cat];
  need(!Object.keys(b.cats).length || c, 'Выберите категорию бюджета'); need(b.spent + x.d >= 0 && (!c || c.spent + x.d >= 0), 'Расход не может стать меньше нуля');
  need(!p || p.fact + Object.values(S.ledger).reduce((s, o) => s + (o.pur === p.id && (o.kind === 'fix' || o.kind === 'storno') ? o.dSpent : 0), 0) + x.d >= 0, 'Расход по закупке ' + p?.no + ' не может стать меньше нуля');
  await book(t, b, { kind: 'fix', dTotal: 0, dRes: 0, dSpent: x.d, cat, ...(p ? { pur: p.id, purNo: p.no, reqNo: p.reqNo } : {}), ...w }, x.key); t.note('Бюджет', b.name + ': расход ' + more(x.d, b.cur) + (p ? ', закупка ' + p.no : ''), b.id, { kind: 'budget', why: w.txt });
}
/** Why the operation cannot be taken back; empty when it can. */
export function stopStorno(o: Ledger): string {
  if (['reserve', 'spend', 'release'].includes(o.kind)) return 'Операция связана с закупкой: резерв снимает отмена закупки, расход исправляет «Корректировка расхода»';
  if (!['fund', 'move', 'transfer', 'fix'].includes(o.kind)) return o.kind === 'storno' ? 'Это уже сторно: проведите операцию заново' : 'Эту операцию не сторнируют: измените сумму корректировкой';
  if (S.ledger['s-' + o.id]) return 'Операция уже сторнирована: ' + S.ledger['s-' + o.id].no;
  if (!o.no) return 'Операция старого формата: исправьте её обычной корректировкой'; const b = S.buds[o.budget]; return !b ? 'Бюджет удалён' : b.status === 'Закрыт' ? 'Бюджет закрыт' : '';
}
/** Take an operation back with an opposite one. The first line stays; its id gives the id of the second, so it can happen only once. */
export async function storno(t: T, id: string, why: string) {
  const o = await t.must<Ledger>('ledger', id, 'Операция'), stop = stopStorno({ ...o, id }), w = said({ key: '', why }); need(!stop, stop);
  for (const z of [{ ...o, id }, ...(o.pair ? [{ ...(await t.must<Ledger>('ledger', o.pair, 'Операция')), id: o.pair }] : [])]) {
    const b = await openBud(t, z.budget), dLim: Record<string, number> = {}, c = z.cat && b.cats[z.cat];
    need(b.total - z.dTotal >= 0, 'Бюджет «' + b.name + '» стал бы меньше нуля'); need(b.spent - z.dSpent >= 0 && (!c || c.spent - z.dSpent >= 0), 'Расход стал бы меньше нуля');
    for (const [k, d] of Object.entries(z.dLim || {})) { limit(b, k, -d); dLim[k] = -d; }
    catsOk(b.cats, b.total - z.dTotal);
    await book(t, b, { kind: 'storno', of: z.id, dTotal: -z.dTotal, dRes: 0, dSpent: -z.dSpent, cat: z.cat || '', dLim, ...(z.pur ? { pur: z.pur, purNo: z.purNo, reqNo: z.reqNo } : {}), ...(z.pair ? { pair: 's-' + z.pair } : {}), diff: 'Сторно операции ' + z.no, ...w }, 's-' + z.id);
  }
  t.note('Бюджет', 'Сторно операции ' + o.no, o.budget, { kind: 'budget', why: w.txt });
}

/* ---------- finance decision ---------- */
/** What the offer would take from the budget. null: no rate. */
export function cost(o: Offer, b: Budget, rate?: number): { rate: number; date: string; sumB: number } | null {
  const r = o.cur === b.cur ? { rate: 1, date: '' } : rate ? { rate, date: today() } : rateFor(o.cur, b.cur); return r && r.rate > 0 ? { ...r, sumB: Math.round(o.sum * r.rate * 100) } : null;
}
/** The record that keeps purchases of a year without a budget: plan 0, the balance goes below zero until finance sets a sum. */
export const zeroBudget = (year = new Date().getFullYear()): Budget => ({ id: 'auto-' + year, name: 'IT-оборудование', year, cur: S.org.cur, item: '', dept: '', approved: '', status: 'Проект', total: 0, reserved: 0, spent: 0, cats: {} });
/** Budgets a purchase can be charged to. */
export const openBudgets = () => Object.values(S.buds).filter((b) => b.status !== 'Закрыт').sort((a, b) => b.year - a.year || (a.name < b.name ? -1 : 1));
/** Free money for a purchase: of the category when the budget is split. Below zero when overspent. */
export const room = (b: Budget, cat: string) => { const c = b.cats[cat]; return c ? Math.min(left(b), c.lim - c.reserved - c.spent) : left(b); };
export async function approve(t: T, id: string, x: { pick: number; budget: string; cat: string; rate?: number; why: string }) {
  const p = await getPur(t, id); need(p.status === 'approval', 'Решение уже принято'); const o = p.offers[x.pick]; need(o, 'Выберите предложение');
  const r = await getReq(t, p.req), L = compare(p, r), me = L.find((s) => s.i === x.pick)!, c = cheapest(L);
  need(x.pick === p.rec || x.why.trim(), 'Выбран не рекомендованный поставщик: напишите причину');
  need(!c || me.base === null || me.base <= c.base! || x.why.trim() || (x.pick === p.rec && p.recWhy.trim()), 'Выбрано не самое дешёвое предложение: напишите причину');
  need(p.lines.every((l) => o.items.some((i) => i.line === l.id && i.price > 0)), 'В предложении есть позиции без цены');
  const zero = zeroBudget(), b = x.budget ? await t.must<Budget>('budgets', x.budget, 'Бюджет') : (await t.get<Budget>('budgets', zero.id)) || zero; need(b.status !== 'Закрыт', 'Бюджет закрыт: выберите другой');
  need(x.budget || !openBudgets().some((z) => z.year === zero.year && z.id !== zero.id), 'Выберите бюджет');
  need(!Object.keys(b.cats).length || b.cats[x.cat], 'Выберите категорию бюджета');
  const q = cost(o, b, x.rate); need(q, 'Нет курса ' + o.cur + ' → ' + b.cur + ': добавьте его в «Справочники → Курсы валют»');
  // Lack of money does not stop the purchase: the balance goes below zero and the overspend is written down.
  const over = q!.sumB - Math.max(0, room(b, x.cat)), extra = over > 0 ? 'сверх бюджета на ' + sumC(over, b.cur) : '', cat = Object.keys(b.cats).length ? x.cat : '';
  Object.assign(p, { status: 'approved', pick: x.pick, sum: o.sum, cur: o.cur, rate: q!.rate, rateOn: q!.date || today(), sumB: q!.sumB, budget: b.id, cat, decided: { at: new Date(t.now).toISOString(), by: t.me.email, name: t.me.name, why: x.why.trim() } });
  note(t, p, 'Утверждена: ' + o.sup + ', ' + sum(o.sum, o.cur) + (extra && ', ' + extra) + (x.why.trim() ? '. ' + x.why.trim() : '')); save(t, p);
  await book(t, b, { kind: 'reserve', dTotal: 0, dRes: q!.sumB, dSpent: 0, pur: id, purNo: p.no, reqNo: p.reqNo, cat, txt: p.no + ', ' + o.sup + (extra && '; ' + extra) });
  await lines(t, p, 'Утверждено', 'Утверждена финансами'); t.note('Решение финансов', p.no + ' утверждена: ' + sumC(q!.sumB, b.cur) + (extra && ', ' + extra), id, { kind: 'approve', why: x.why.trim() });
}
export async function refuse(t: T, id: string, to: 'draft' | 'rejected', why: string) {
  need(why.trim(), 'Напишите причину'); const p = await getPur(t, id); need(p.status === 'approval', 'Решение уже принято');
  p.status = to; note(t, p, (to === 'draft' ? 'Возвращена на доработку: ' : 'Отклонена: ') + why.trim()); save(t, p);
  await lines(t, p, to === 'draft' ? 'Закупка' : 'Проверка', (to === 'draft' ? 'Возвращена на доработку: ' : 'Отклонена: ') + why.trim()); t.note('Решение финансов', p.no + (to === 'draft' ? ': на доработку' : ': отклонена'), id, { kind: 'reject', why: why.trim() });
}

/* ---------- order, changes, receiving ---------- */
export async function order(t: T, id: string, x: Omit<NonNullable<Purchase['order']>, 'sum' | 'name'>) {
  const p = await getPur(t, id); need(p.status === 'approved' || p.status === 'ordered', 'Закупка ещё не утверждена'); need(x.dno.trim(), 'Укажите номер договора или счёта');
  const first = p.status === 'approved'; p.status = 'ordered'; p.order = { ...x, sum: p.order?.sum || p.sum, name: t.me.name }; note(t, p, first ? 'Заказано, поставка ' + (fd(x.eta) || 'без срока') : 'Данные заказа изменены'); save(t, p);
  await lines(t, p, 'Заказано', first ? 'Заказано у поставщика' : 'Заказ изменён', (r) => { r.eta = x.eta; }); t.note('Закупка', p.no + ': заказ ' + x.dno, id);
}
/** Does a change of the approved offer need a new decision? Only a lower or equal price from the same supplier does not. */
export function needsAgain(p: Purchase, o: Offer): string {
  const was = p.offers[p.pick]; if (norm(o.sup) !== norm(was.sup)) return 'сменился поставщик';
  if (o.cur !== p.cur) return 'сменилась валюта'; if (cents(o.sum) > cents(p.sum)) return 'цена выросла с ' + sum(p.sum, p.cur) + ' до ' + sum(o.sum, o.cur);
  if (o.items.some((i) => i.model !== (was.items.find((z) => z.line === i.line)?.model || ''))) return 'изменилась модель';
  return '';
}
async function release(t: T, p: Purchase, txt: string) {
  const b = await t.must<Budget>('budgets', p.budget, 'Бюджет');
  await book(t, b, { kind: 'release', dTotal: 0, dRes: -p.sumB, dSpent: 0, pur: p.id, purNo: p.no, reqNo: p.reqNo, cat: p.cat, txt: p.no + ': ' + txt });
  Object.assign(p, { budget: '', cat: '', sumB: 0, sum: 0, cur: '', rate: 0, rateOn: '', pick: -1, decided: null });
}
/** The supplier changed the conditions after approval. Returns the reason when finance has to decide again. */
export async function changeApproved(t: T, id: string, o: Offer, why: string): Promise<string> {
  need(why.trim(), 'Напишите, что изменилось'); const p = await getPur(t, id); need(p.status === 'approved' || p.status === 'ordered', 'Закупка не утверждена или уже получена');
  o.sum = Math.round(o.items.reduce((s, i) => s + (Number(i.price) || 0), 0) * 100) / 100; need(o.items.every((i) => i.price > 0), 'Укажите цены');
  const again = needsAgain(p, o);
  if (!again) {
    need(cents(o.sum) !== cents(p.order?.sum || p.sum), 'Условия не изменились');
    p.order = { dtype: 'Счёт', dno: '', ddate: '', eta: '', pay: '', name: '', ...(p.order || {}), sum: o.sum };
    need(p.status === 'ordered', 'Цена снизилась: утверждение не нужно. Оформите заказ и укажите новую сумму при приёмке'); note(t, p, 'Цена снижена до ' + sum(o.sum, p.cur) + ': ' + why.trim()); save(t, p); t.note('Закупка', p.no + ': цена снижена', id); return '';
  }
  const i = p.pick; await release(t, p, 'повторное утверждение, ' + again); p.offers[i] = o; p.rec = i; p.recWhy = p.recWhy || why.trim(); p.overWhy = p.overWhy || why.trim(); p.status = 'approval';
  note(t, p, 'Нужно новое утверждение: ' + again + '. ' + why.trim()); save(t, p); await lines(t, p, 'На утверждении', 'Повторное утверждение: ' + again); t.note('Закупка', p.no + ': повторное утверждение, ' + again, id); return again;
}
export async function cancel(t: T, id: string, why: string) {
  need(why.trim(), 'Напишите причину'); const p = await getPur(t, id); need(['draft', 'approved', 'ordered'].includes(p.status), p.status === 'approval' ? 'Сначала отзовите закупку с утверждения' : 'Закупка уже завершена');
  if (p.budget) await release(t, p, 'закупка отменена'); p.status = 'cancelled'; note(t, p, 'Отменена: ' + why.trim()); save(t, p); await lines(t, p, 'Проверка', 'Отменена: ' + why.trim()); t.note('Закупка', p.no + ': отменена', id, { why: why.trim() });
}
export async function receive(t: T, id: string, x: { date: string; waybill: string; loc: string; mol: string; note: string; rate?: number; units: Unit[]; photos?: Photo[] }) {
  const p = await getPur(t, id); need(p.status === 'ordered', p.status === 'received' ? 'Закупка уже принята' : 'Закупка не заказана'); need(x.date, 'Укажите дату'); need(x.waybill.trim(), 'Укажите номер накладной');
  need(x.units.length === p.lines.length && p.lines.every((l) => x.units.filter((u) => u.line === l.id).length === 1), 'Примите закупку, когда пришли все единицы'); need(x.units.every((u) => String(u.sn).trim()), 'Заполните серийные номера (если номера нет, напишите «б/н»)');
  const b = await t.must<Budget>('budgets', p.budget, 'Бюджет'), rate = p.cur === b.cur ? 1 : x.rate || p.rate, s = Math.round(x.units.reduce((z, u) => z + (Number(u.cost) || 0), 0) * 100) / 100, fact = Math.round(s * rate * 100);
  need(s > 0, 'Укажите стоимость'); need(fact <= p.sumB, 'Фактическая сумма ' + sumC(fact, b.cur) + ' больше утверждённой ' + sumC(p.sumB, b.cur) + '. Отправьте закупку на повторное утверждение');
  const r = await getReq(t, p.req), o = p.offers[p.pick], ids = await unitsIn(t, p, r, x.units, { ...x, war: o.war, cur: p.cur });
  need((x.photos || []).length <= MAXPHOTO, 'Не больше ' + MAXPHOTO + ' фото');
  const photos = (x.photos || []).map((f) => putPhoto(t, f, id));
  p.status = 'received'; p.fact = fact; p.recv = { date: x.date, waybill: x.waybill.trim(), sum: s, rate, loc: x.loc, mol: x.mol, note: x.note, name: t.me.name, assets: ids, photos };
  note(t, p, 'Получено: ' + x.units.length + ' ед., ' + sum(s, p.cur)); save(t, p);
  await book(t, b, { kind: 'spend', dTotal: 0, dRes: -p.sumB, dSpent: fact, pur: id, purNo: p.no, reqNo: p.reqNo, cat: p.cat, txt: p.no + ', ' + o.sup + (fact < p.sumB ? '; возвращено в бюджет ' + sumC(p.sumB - fact, b.cur) : '') });
  say(t, r, 'Закупка ' + p.no + ' получена и поставлена на учёт'); t.put('requests', r.id, r); t.note('Приёмка', p.no + ': ' + x.units.length + ' ед.', id);
}
export const planned = (p: Purchase) => fromC(p.sumB);

/* ---------- reference data ---------- */
export async function saveSupplier(t: T, s: Supplier) { need(s.name.trim(), 'Укажите название'); need(!Object.values(S.sups).some((z) => z.id !== s.id && norm(z.name) === norm(s.name)), 'Такой поставщик уже есть'); await t.get('suppliers', s.id); t.put('suppliers', s.id, s); t.note('Поставщики', s.name); }
export async function addRate(t: T, r: Omit<Rate, 'id'>) { need(r.from && r.to && r.from !== r.to, 'Выберите две разные валюты'); need(r.rate > 0, 'Укажите курс'); need(r.date, 'Укажите дату'); t.put('rates', uid(), r); t.note('Курсы', '1 ' + r.from + ' = ' + r.rate + ' ' + r.to + ' на ' + fd(r.date)); }
