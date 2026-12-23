// Moving records of version 3, going back, the copy file and loading it into an empty database.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { as, denied, env, fs, pull, raw, reset, start, USERS } from './env';
import { fireDb } from '../src/lib/firebase';
import { S, useDb } from '../src/lib/store';
import { backup, fullBackup, loadCopy, moveAll, moveBack, readCopy } from '../src/lib/backup';
import { clone } from '../src/lib/util';
import * as ops from '../src/lib/ops';
import * as buy from '../src/lib/buy';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';

beforeAll(() => start('demo-move')); afterAll(() => env.cleanup()); beforeEach(async () => { await reset(); useDb(fireDb(fs('admin'), () => USERS.admin)); });
const REAL = 'dannye-navtech-2026-12-18.json';
const asset = (id: string, inv: string, x: object) => ({ id, inv, type: 'Ноутбук', vendor: 'HP', model: 'X', params: '', cond: 'Новый', sn: id, holder: '', pos: '', dept: '', status: 'На складе', hist: [{ d: '2026-01-01', a: 'Постановка на учёт' }], ...x });
const req = (id: string, no: number, x: any) => ({ id, no, year: 2026, created: '2026-01-01', stage: 9, status: 'В работе', d: { 1: { emp: 'Ли Анна', dept: 'Финансы', pos: 'Аналитик', need: ['Ноутбук'], date: '2026-01-01' } }, done: {}, log: [[1, 'Создана']], ...x });
const MADE = { reqs: { a: req('a', 1, {}), b: req('b', 2, { stage: 11, status: 'В эксплуатации' }), c: req('c', 3, { stage: 12, status: 'Закрыта' }), d: req('d', 4, { stage: 5, d: { 1: { emp: 'Юсупов Тимур', dept: 'Продажи', need: ['Ноутбук', 'МФУ / принтер'] }, 3: { items: [{ name: 'Ноутбук', spec: 's', qty: '2', price: '10' }, { name: 'МФУ / принтер', qty: '1' }] } } }), e: req('e', 5, { stage: 1 }), f: req('f', 6, { stage: 4, status: 'Отклонена' }) },
  assets: { a1: asset('a1', 'NT-2026-0001', { req: 'a' }), b1: asset('b1', 'NT-2026-0002', { req: 'b', status: 'Выдан', holder: 'Ли Анна' }), c1: asset('c1', 'NT-2026-0003', { req: 'c' }), f1: asset('f1', 'NT-2026-0007', {}), w: asset('w', 'NT-2026-0004', { status: 'Списан' }), r: asset('r', 'NT-2026-0005', { status: 'В ремонте', holder: 'Кто-то' }) }, staff: { s1: { id: 's1', name: 'Ли Анна', dept: 'Финансы' } }, org: { name: 'N', prefix: 'NT', cur: 'TJS' }, tpl: {}, dict: {} };
async function seed(j: any) { await raw(async (set) => { for (const [c, m] of [['requests', j.reqs], ['assets', j.assets], ['staff', j.staff]] as [string, any][]) for (const [k, o] of Object.entries(m)) await set(c + '/' + k, { json: JSON.stringify(o), at: 'x', by: 'old@test.tj' }); await set('settings/org', { json: JSON.stringify(j.org) }); }); await pull(); }
const state = () => clone({ r: S.reqs, a: S.assets }) as any, noRev = (x: any) => JSON.parse(JSON.stringify(x, (k, v) => (['rev', 'op', 'upd'].includes(k) ? undefined : k === 'cost' && v === '' ? undefined : v)));

async function round(j: any) {
  await seed(j); expect(S.legacy).toBe(true); const shown = noRev(state()), file = JSON.stringify(backup());
  expect(JSON.parse(file).reqs).toEqual(j.reqs); expect(JSON.parse(file).assets).toEqual(j.assets);
  expect(await moveAll(() => {})).toEqual([]); await pull(); expect(S.legacy).toBe(false); expect(noRev(state())).toEqual(shown);
  for (const [id, o] of Object.entries<any>(j.reqs)) { expect(S.reqs[id].old!.d).toEqual(o.d); expect(S.reqs[id].log).toEqual(o.log); } for (const [id, a] of Object.entries<any>(j.assets)) expect(S.assets[id].hist).toEqual(a.hist);
  return file;
}
test('перевод: статусы, позиции, история, счётчики; откат возвращает прежние записи дословно', async () => {
  await round(MADE);
  expect(S.reqs.a.lines.map((l) => l.st)).toEqual(['Зарезервировано']); expect(S.assets.a1.res).toBe('a'); expect(S.reqs.b.status).toBe('В эксплуатации'); expect(S.reqs.b.lines[0].st).toBe('Выдано'); expect(S.reqs.c.status).toBe('Закрыта'); expect(S.assets.c1.status).toBe('Свободно'); expect(S.assets.w.status).toBe('Списано');
  expect(S.reqs.d.lines.map((l) => l.type + ':' + l.st)).toEqual(['Ноутбук:Проверка', 'Ноутбук:Проверка', 'МФУ:Проверка']); expect(S.reqs.e.status).toBe('На проверке'); expect(S.reqs.f.status).toBe('Отклонена');
  const n = await as('editor', (t) => ops.addAssets(t, { type: 'Монитор', acc: '2026-12-23' }, ['Z'])); expect(n).toEqual(['NT-MON-2026-000008']);
  const nr = await as('editor', (t) => ops.createReq(t, { emp: 'A B', pos: '', dept: 'X', head: '', kind: '', due: '', why: 'x', need: ['Ноутбук'] })); expect(nr.no).toBe(7);
  const L: any[] = []; for (const k of [...Object.keys(MADE.reqs).map((i) => 'requests~' + i), ...Object.keys(MADE.assets).map((i) => 'assets~' + i)]) L.push((await getDoc(doc(fs('admin'), 'archive/' + k))).data());
  expect(await moveBack(L, () => {})).toEqual([]); for (const [id, o] of Object.entries(MADE.assets)) expect(JSON.parse((await getDoc(doc(fs('admin'), 'assets/' + id))).data()!.json)).toEqual(o); for (const [id, o] of Object.entries(MADE.reqs)) expect(JSON.parse((await getDoc(doc(fs('admin'), 'requests/' + id))).data()!.json)).toEqual(o);
});
test('перевод может только суперадминистратор; прерванный перевод продолжается', async () => {
  await seed(MADE); useDb(fireDb(fs('editor'), () => USERS.editor)); expect((await moveAll(() => {})).length).toBeGreaterThan(5); await pull(); expect(S.legacy).toBe(true);
  await expect(as('editor', (t) => ops.reserve(t, 'a', [{ line: 'x', asset: 'a1' }]))).rejects.toThrow('ещё не переведены');
  await as('admin', async (t) => { const a = await t.get('assets', 'a1'); delete a.legacy; t.put('assets', 'a1', { ...S.assets.a1 }); t.note('x', 'x'); });
  useDb(fireDb(fs('admin'), () => USERS.admin)); expect(await moveAll(() => {})).toEqual([]); await pull(); expect(S.legacy).toBe(false); expect(S.reqs.a.lines[0].st).toBe('Зарезервировано'); void denied;
});
test('копия новой и прежней версии загружается в пустую базу', async () => {
  const old = await round(MADE), now = JSON.stringify(backup()), want = noRev(state());
  for (const f of [now, old]) { await reset(); expect(await loadCopy(readCopy(f).j, () => {})).toEqual([]); await pull(); expect(noRev(state())).toEqual(want); }
});
test.runIf(existsSync(REAL))('копия боевых данных от 18.12.2026', async () => {
  const j = JSON.parse(readFileSync(REAL, 'utf8')); await round(j); expect(Object.values(S.reqs).every((r) => r.status === 'В работе' && r.lines[0].st === 'Зарезервировано')).toBe(true);
  const r = Object.values(S.reqs)[0]; await as('it', (t) => ops.savePrep(t, r.id, { chk: [] }, true)); await as('store', (t) => ops.issue(t, r.id, { date: '2026-12-23', giver: '', signed: true })); expect(S.assets[r.lines[0].asset!].status).toBe('В эксплуатации');
});
test('полная копия: закупка, бюджет, файл предложения, версия документа и весь журнал восстанавливаются', async () => {
  const D = '2026-12-23', list = async (c: string) => (await getDocs(collection(fs('admin'), c))).docs.map((x) => ({ ...x.data(), id: x.id })) as any[]; useDb(fireDb(fs('admin'), () => USERS.admin), list);
  const b = await as('fin2', (t) => buy.createBudget(t, { name: 'IT', year: 2026, cur: 'TJS', item: '', dept: '', approved: D, status: 'Утверждён', total: 5e6, cats: {} }));
  const r = await as('head', (t) => ops.createReq(t, { emp: 'Ли Анна', pos: '', dept: 'Продажи', head: 'А', kind: '', due: '', why: 'x', need: ['Монитор'] })); await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: ops.linesFor(['Монитор'], 'G2') }));
  const p = await as('editor', (t) => buy.createPurchase(t, r.id, S.reqs[r.id].lines.map((l) => l.id)));
  await as('buyer', async (t) => { t.put('files', 'f1', { name: 'КП.pdf', size: 6, type: '', parts: 2, ref: p.id }); t.put('files/f1/parts', '0', { b: 'AAAA' }); t.put('files/f1/parts', '1', { b: 'BBBB' }); });
  await as('editor', async (t) => { t.put('docs', 'd1', { ref: r.id, key: 'k', title: 'Акт', ver: 1, name: 'x', html: '<p>1</p>' }); });
  await as('buyer', (t) => buy.saveOffers(t, p.id, { offers: [{ sup: 'А', sum: 0, cur: 'TJS', days: 1, war: 1, items: p.lines.map((l) => ({ line: l.id, model: '24"', price: 900 })) }], rec: 0, recWhy: '', overWhy: '' })); await as('buyer', (t) => buy.submit(t, p.id));
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' }));
  const file = JSON.stringify(await fullBackup()), money = noRev(S.buds[b.id]), pur = noRev(S.purs[p.id]), J = Object.keys(S.journal).length;
  await reset(); expect(await loadCopy(readCopy(file).j, () => {})).toEqual([]); await pull();
  expect(S.buds[b.id]).toMatchObject({ total: money.total, reserved: 90000, spent: 0 }); expect(S.purs[p.id]).toMatchObject({ no: pur.no, status: 'approved', sumB: 90000 }); expect(Object.keys(S.ledger)).toHaveLength(2); expect(Object.keys(S.journal).length).toBeGreaterThanOrEqual(J);
  expect((await getDoc(doc(fs('admin'), 'files/f1/parts/1'))).data()!.b).toBe('BBBB'); expect((await getDoc(doc(fs('admin'), 'docs/d1'))).data()!.html).toBe('<p>1</p>');
  // The restored purchase goes on, and loading the same file again changes no money.
  await as('buyer', (t) => buy.order(t, p.id, { dtype: 'Счёт', dno: '1', ddate: D, eta: D, pay: '' })); await as('store', (t) => buy.receive(t, p.id, { date: D, waybill: '1', loc: 'Склад', mol: '', note: '', units: p.lines.map((l) => ({ line: l.id, type: l.type, vendor: 'D', model: 'M', params: '', sn: 'Q1', cond: 'Новый', cost: 800 })) }));
  expect(await loadCopy(readCopy(file).j, () => {})).toEqual([]); await pull(); expect(S.buds[b.id]).toMatchObject({ reserved: 0, spent: 80000 }); expect(S.purs[p.id].status).toBe('received');
});
