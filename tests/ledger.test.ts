// The budget ledger: every correction is a line of its own, mistakes are taken back by an opposite line, nothing is counted twice.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { as, denied, env, fs, reset, start, USERS } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import * as buy from '../src/lib/buy';
import type { Budget, Ledger } from '../src/lib/model';
import { left } from '../src/lib/money';
import { spentBy } from '../src/lib/logic';
import { toTrash } from '../src/lib/trash';

beforeAll(() => start('demo-ledger')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-23', cat = (lim: number) => ({ lim, reserved: 0, spent: 0 });
const make = (name: string, total: number, cats: Budget['cats'] = {}, cur = 'TJS') => as('fin', (t) => buy.createBudget(t, { name, year: 2026, cur, item: '', dept: name, approved: D, status: 'Утверждён', total, cats }));
const L = () => Object.values(S.ledger).sort((a, b) => (a.no! < b.no! ? -1 : 1)), B = (b: Budget) => S.buds[b.id], n = (x: Partial<buy.Fix> = {}) => ({ key: 'k' + Math.random().toString(36).slice(2), why: 'приказ 5', ...x });
/** The budget worked out from the ledger alone. */
const replay = (b: Budget) => L().filter((o) => o.budget === b.id).reduce((s, o) => { expect([o.was, o.wasRes, o.wasSpent]).toEqual([s.total, s.reserved, s.spent]); for (const [k, d] of Object.entries(o.dLim || {})) s.lims[k] = (s.lims[k] || 0) + d; return { ...s, total: s.total + o.dTotal, reserved: s.reserved + o.dRes, spent: s.spent + o.dSpent }; }, { total: 0, reserved: 0, spent: 0, lims: {} as Record<string, number> });
const same = (b: Budget) => { const r = replay(b), x = B(b); expect(r).toMatchObject({ total: x.total, reserved: x.reserved, spent: x.spent }); for (const [k, c] of Object.entries(x.cats)) expect(r.lims[k] || 0).toBe(c.lim); };
async function bought(b: Budget, c = '', price = 3000) {
  const r = await as('head', (t) => ops.createReq(t, { emp: 'Каримова Нигора', pos: '', dept: 'Продажи', dir: '', head: '', empMail: '', kind: '', due: '', why: 'x', extra: '', need: ['Ноутбук'] })); await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: ops.linesFor(['Ноутбук'], 'G2') }));
  const p = await as('buyer', (t) => buy.createPurchase(t, r.id, [S.reqs[r.id].lines[0].id])); await as('buyer', (t) => buy.saveOffers(t, p.id, { offers: [{ sup: 'А', sum: 0, cur: 'TJS', items: [{ line: p.lines[0].id, model: 'x', price }] }], rec: 0, recWhy: '', overWhy: '' })); await as('buyer', (t) => buy.submit(t, p.id));
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: c, why: '' })); return { p, r };
}
const receive = async (p: { id: string }, cost: number) => { await as('buyer', (t) => buy.order(t, p.id, { dtype: 'Счёт', dno: '1', ddate: D, eta: '', pay: '' })); const x = S.purs[p.id]; await as('store', (t) => buy.receive(t, p.id, { date: D, waybill: '7', loc: '', mol: '', note: '', units: x.lines.map((l) => ({ line: l.id, type: l.type, vendor: '', model: '', params: '', sn: 'S' + p.id, cond: 'Новый', cost })) })); };

test('увеличить, уменьшить, перенести: у каждой операции номер, было и стало, причина, основание', async () => {
  const a = await make('IT', 1000000, { Ноутбуки: cat(600000) }), b = await make('Склад', 200000);
  await as('fin', (t) => buy.adjust(t, { ...n({ basis: 'Приказ 12', com: 'квартал' }), budget: a.id, cat: 'Ноутбуки', d: 50000 })); await as('admin', (t) => buy.adjust(t, { ...n(), budget: a.id, cat: '', d: -30000 }));
  await as('fin', (t) => buy.transfer(t, { ...n(), from: a.id, fromCat: 'Ноутбуки', to: a.id, toCat: '', sum: 100000 })); await as('fin', (t) => buy.transfer(t, { ...n(), from: a.id, fromCat: '', to: b.id, toCat: '', sum: 20000 }));
  expect(B(a)).toMatchObject({ total: 1000000 }); expect(B(a).cats.Ноутбуки.lim).toBe(550000); expect(B(b).total).toBe(220000);
  expect(L().map((o) => o.no)).toEqual([1, 2, 3, 4, 5, 6, 7].map((i) => 'БО-' + new Date().getFullYear() + '-000' + i)); expect(L()[2]).toMatchObject({ was: 1000000, dTotal: 50000, txt: 'приказ 5', basis: 'Приказ 12', com: 'квартал', cur: 'TJS', dept: 'IT', cat: 'Ноутбуки', name: 'fin' });
  same(a); same(b); const j = Object.values(S.journal).filter((x) => x.kind === 'budget'); expect(j).toHaveLength(6); expect(j.every((x) => x.mods!.includes('budgets') && x.res === 'ok')).toBe(true);
  await expect(as('fin', (t) => buy.adjust(t, { ...n({ why: ' ' }), budget: a.id, cat: '', d: 1 }))).rejects.toThrow('причину'); await expect(as('fin', (t) => buy.adjust(t, { ...n(), budget: b.id, cat: '', d: -220001 }))).rejects.toThrow('меньше нуля'); await expect(as('fin', (t) => buy.transfer(t, { ...n(), from: b.id, fromCat: '', to: a.id, toCat: '', sum: 220001 }))).rejects.toThrow('не больше свободного');
  const usd = await make('USD', 1000, {}, 'USD'); await expect(as('fin', (t) => buy.transfer(t, { ...n(), from: b.id, fromCat: '', to: usd.id, toCat: '', sum: 5 }))).rejects.toThrow('Валюты');
}, 60000);

test('права: корректируют финансы и суперадминистратор, остальным отказывает сервер', async () => {
  const a = await make('IT', 1000000), b = await make('Б', 500000); for (const u of Object.keys(USERS)) { const may = ['admin', 'fin', 'fin2'].includes(u), f = [() => as(u, (t) => buy.adjust(t, { ...n(), budget: a.id, cat: '', d: 100 })), () => as(u, (t) => buy.fixSpent(t, { ...n(), budget: a.id, cat: '', d: 100 })), () => as(u, (t) => buy.transfer(t, { ...n(), from: a.id, fromCat: '', to: b.id, toCat: '', sum: 100 }))]; if (may) for (const g of f) await g(); else await Promise.all(f.map((g) => denied(g()))); }
  expect(B(a)).toMatchObject({ total: 1000000, spent: 300 }); same(a); same(b); const o = L().at(-1)!; await denied(as('store', (t) => buy.storno(t, o.id, 'x')));
  await Promise.all(Object.keys(USERS).flatMap((u) => [denied(updateDoc(doc(fs(u), 'ledger/' + o.id), { txt: 'y' })), denied(deleteDoc(doc(fs(u), 'ledger/' + o.id)))]));
}, 60000);

test('повтор той же операции не проходит: ни вторым нажатием, ни из двух окон сразу', async () => {
  const a = await make('IT', 1000000), x = { ...n({ key: 'one' }), budget: a.id, cat: '', d: 5000 }; await as('fin', (t) => buy.adjust(t, x)); await expect(as('fin', (t) => buy.adjust(t, x))).rejects.toThrow('уже проведена'); expect(B(a).total).toBe(1005000);
  const y = { ...x, key: 'two' }, two = await Promise.allSettled(['fin', 'fin2'].map((u) => as(u, (t) => buy.adjust(t, y)))); expect(two.filter((z) => z.status === 'fulfilled')).toHaveLength(1); expect(B(a).total).toBe(1010000);
  await Promise.all(['fin', 'fin2', 'admin'].map((u) => as(u, (t) => buy.adjust(t, { ...n(), budget: a.id, cat: '', d: 100 })))); expect(B(a).total).toBe(1010300); expect(new Set(L().map((o) => o.no)).size).toBe(L().length); same(a);
}, 60000);

test('сторно: исходная операция остаётся, обратная проводится один раз, перенос возвращается целиком', async () => {
  const a = await make('IT', 1000000, { Ноутбуки: cat(600000), Мониторы: cat(100000) }), b = await make('Б', 500000), op = () => L().at(-1)!;
  await as('fin', (t) => buy.adjust(t, { ...n(), budget: a.id, cat: 'Ноутбуки', d: 70000 })); let o: Ledger = op(); await as('fin2', (t) => buy.storno(t, o.id, 'ошибка в сумме')); expect(B(a).total).toBe(1000000); expect(B(a).cats.Ноутбуки.lim).toBe(600000); expect(op()).toMatchObject({ kind: 'storno', of: o.id, dTotal: -70000, txt: 'ошибка в сумме' }); expect(S.ledger[o.id].dTotal).toBe(70000);
  await expect(as('fin', (t) => buy.storno(t, o.id, 'x'))).rejects.toThrow('уже сторнирована'); await expect(as('fin', (t) => buy.storno(t, op().id, 'x'))).rejects.toThrow('уже сторно'); await expect(as('fin', (t) => buy.storno(t, L()[0].id, 'x'))).rejects.toThrow('корректировкой');
  await as('fin', (t) => buy.transfer(t, { ...n(), from: a.id, fromCat: 'Ноутбуки', to: b.id, toCat: '', sum: 40000 })); o = op(); expect(B(b).total).toBe(540000); await as('fin', (t) => buy.storno(t, o.id, 'не туда')); expect([B(a).total, B(b).total, B(a).cats.Ноутбуки.lim]).toEqual([1000000, 500000, 600000]);
  await as('fin', (t) => buy.transfer(t, { ...n(), from: a.id, fromCat: 'Ноутбуки', to: a.id, toCat: 'Мониторы', sum: 1000 })); await as('fin', (t) => buy.storno(t, op().id, 'x')); expect(B(a).cats.Мониторы.lim).toBe(100000); same(a); same(b);
  // Past the application: a wrong sum, a second time under another name, half of a transfer.
  await as('fin', (t) => buy.adjust(t, { ...n(), budget: b.id, cat: '', d: 1000 })); o = op(); const cheat = (id: string, x: object, d: number) => as('fin', async (t) => { const z = await t.must('budgets', b.id, ''), no = 'БО-2026-' + String(await t.next('bud-2026')).padStart(4, '0'), w = { was: z.total, wasRes: 0, wasSpent: 0 }; z.total += d; z.last = id; t.put('budgets', b.id, z); t.put('ledger', id, { no, budget: b.id, kind: 'storno', of: o.id, dTotal: d, dRes: 0, dSpent: 0, txt: 'x', cur: 'TJS', ...w, ...x }); });
  await denied(cheat('s-' + o.id, {}, -500)); await denied(cheat('zz', {}, -1000)); await denied(cheat('zz', { kind: 'transfer', pair: 'yy' }, 1000)); await denied(cheat('zz', { kind: 'reserve' }, 0));
}, 60000);

test('резерв и расход: закупка не считается дважды, ошибку в расходе исправляет отдельная операция', async () => {
  const b = await make('IT', 1000000, { Ноутбуки: cat(900000) }), { p, r } = await bought(b, 'Ноутбуки'); expect(B(b)).toMatchObject({ reserved: 300000, spent: 0 }); await expect(as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: 'Ноутбуки', why: '' }))).rejects.toThrow('уже принято');
  const o = L().at(-1)!; expect(o).toMatchObject({ kind: 'reserve', purNo: p.no, reqNo: p.reqNo, wasRes: 0, dRes: 300000 }); await expect(as('fin', (t) => buy.storno(t, o.id, 'x'))).rejects.toThrow('связана с закупкой');
  for (const [c, id] of [['requests', r.id], ['purchases', p.id], ['budgets', b.id]] as const) await expect(as('admin', (t) => toTrash(t, c, id, 'x'))).rejects.toThrow();
  await receive(p, 2900); expect(B(b)).toMatchObject({ reserved: 0, spent: 290000 }); expect(left(B(b))).toBe(710000); same(b);
  await as('fin', (t) => buy.fixSpent(t, { ...n(), budget: b.id, cat: '', d: -10000, pur: p.id })); expect(B(b).spent).toBe(280000); expect(B(b).cats.Ноутбуки).toMatchObject({ spent: 280000, reserved: 0 }); expect(S.purs[p.id].fact).toBe(290000); expect(spentBy(2026, (z) => z.dept, 'TJS')).toEqual([['Продажи', 2800]]);
  await expect(as('fin', (t) => buy.fixSpent(t, { ...n(), budget: b.id, cat: '', d: -280001, pur: p.id }))).rejects.toThrow('меньше нуля'); await as('fin', (t) => buy.storno(t, L().at(-1)!.id, 'верно было раньше')); expect(B(b).spent).toBe(290000); await as('fin', (t) => buy.fixSpent(t, { ...n(), budget: b.id, cat: 'Ноутбуки', d: 5000 })); same(b);
  const two = await bought(b, 'Ноутбуки', 1000); await as('buyer', (t) => buy.cancel(t, two.p.id, 'передумали')); expect(B(b).reserved).toBe(0); const lines = L().length;
  // Deleting the request afterwards changes nothing about the money.
  const was = { ...B(b) }; await as('admin', (t) => toTrash(t, 'purchases', two.p.id, 'x')); await as('admin', (t) => toTrash(t, 'requests', two.r.id, 'x')); expect(B(b)).toEqual(was); expect(L()).toHaveLength(lines); same(b);
}, 60000);
