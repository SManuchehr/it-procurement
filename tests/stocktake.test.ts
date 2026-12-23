// Stocktaking on the real Firestore engine with the real rules.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, denied, env, reset, start } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { addExtra, checkDoc, finishCheck, inScope, mark, settle, settled, startCheck, sums } from '../src/lib/stocktake';
import { FREE, ISSUE, MOVES } from '../src/lib/model';

beforeAll(() => start('demo-chk')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-23', NB = { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', cost: '9000', cur: 'TJS', acc: D };
const A = () => Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? -1 : 1));
const give = (id: string, emp: string, dept: string) => as('store', (t) => ops.move(t, [id], { a: ISSUE, d: D, emp, dept, pos: '', txt: emp, why: '', state: 'Исправно' }));
async function setup() { await as('store', (t) => ops.addAssets(t, NB, ['S1', 'S2', 'S3', 'S4'])); const L = A(); await give(L[0].id, 'Каримова Нигора', 'Продажи'); await give(L[1].id, 'Алиев Бахром', 'Продажи'); await give(L[2].id, 'Умаров Саид', 'IT'); return A(); }

test('проверка всей компании: отметки, акт, исправление расхождений', async () => {
  const L = await setup(), id = await as('store', (t) => startCheck(t, '')), c = () => S.checks[id];
  expect(c()).toMatchObject({ no: 'ИНВ-' + new Date().getFullYear() + '-001', status: 'open' }); expect(sums(c())).toMatchObject({ all: 4, left: 4 });
  await expect(as('store', (t) => startCheck(t, ''))).rejects.toThrow('уже идёт');
  await as('it', (t) => mark(t, id, { [L[0].id]: { st: 'ok' }, [L[1].id]: { st: 'other', who: 'Умаров Саид' } }));
  await as('store', (t) => mark(t, id, { [L[2].id]: { st: 'other', who: 'Склад' }, [L[3].id]: { st: 'no' } }));
  await expect(as('it', (t) => mark(t, id, { [L[0].id]: { st: 'other', who: 'Каримова Нигора' } }))).rejects.toThrow('и так числится');
  await as('it', (t) => addExtra(t, id, 'Монитор <LG>'));
  expect(sums(c())).toMatchObject({ ok: 1, no: 1, other: 2, left: 0 });
  expect(A().map((a) => a.holder)).toEqual(L.map((a) => a.holder)); // the register is untouched
  await denied(as('it', (t) => finishCheck(t, id, 'done')));
  await as('store', (t) => finishCheck(t, id, 'done')); expect(c().status).toBe('done');
  await expect(as('store', (t) => mark(t, id, { [L[0].id]: {} }))).rejects.toThrow('уже закончена');
  const h = checkDoc(c()); expect(h).toContain('найдено у другого: Умаров Саид'); expect(h).toContain('не найдено'); expect(h).toContain('Монитор &lt;LG&gt;');
  await as('store', (t) => settle(t, c(), L[1].id)); await as('store', (t) => settle(t, c(), L[2].id));
  expect(S.assets[L[1].id]).toMatchObject({ holder: 'Умаров Саид' }); expect(S.assets[L[1].id].hist.at(-1)).toMatchObject({ a: MOVES[1], why: 'Инвентаризация ' + c().no });
  expect(S.assets[L[2].id]).toMatchObject({ holder: '', status: FREE, chk: true });
  expect(settled(L[1].id, c().items[L[1].id])).toBe('переписано'); expect(settled(L[2].id, c().items[L[2].id])).toBe('возвращено на склад'); expect(settled(L[3].id, c().items[L[3].id])).toBe('');
  expect(await as('store', (t) => startCheck(t, 'Продажи'))).toBeTruthy(); expect(Object.values(S.checks).map((x) => x.no).sort()[1]).toMatch(/-002$/);
});
test('охват: подразделение и склад', async () => { const L = await setup(); expect(inScope('Продажи').map((a) => a.id)).toEqual([L[0].id, L[1].id]); expect(inScope('Склад').map((a) => a.id)).toEqual([L[3].id]); expect(inScope('')).toHaveLength(4); });
test('два человека отмечают одновременно, отметки не теряются', async () => {
  const L = await setup(), id = await as('store', (t) => startCheck(t, ''));
  await Promise.all([as('store', (t) => mark(t, id, { [L[0].id]: { st: 'ok' } })), as('it', (t) => mark(t, id, { [L[1].id]: { st: 'ok' } })), as('editor', (t) => mark(t, id, { [L[2].id]: { st: 'no' } }))]);
  expect(sums(S.checks[id])).toMatchObject({ ok: 2, no: 1, left: 1 });
});
test('права: кто не работает со складом, не начинает и не отмечает; удалить и переписать законченную нельзя', async () => {
  const L = await setup(); for (const u of ['head', 'buyer', 'fin', 'emp', 'viewer', 'hr', 'it']) await denied(as(u, (t) => startCheck(t, '')));
  const id = await as('store', (t) => startCheck(t, ''));
  for (const u of ['head', 'buyer', 'fin', 'emp', 'viewer', 'hr']) await denied(as(u, (t) => mark(t, id, { [L[0].id]: { st: 'ok' } })));
  await denied(as('store', async (t) => { const c = await t.must('checks', id, ''); c.no = 'X'; t.put('checks', id, c); }));
  await as('store', (t) => finishCheck(t, id, 'cancelled'));
  await denied(as('admin', async (t) => { const c = await t.must('checks', id, ''); c.status = 'open'; t.put('checks', id, c); }));
  await denied(as('admin', async (t) => { t.del('checks', id); }));
});
