// Prices kept apart from the cards, and leaving staff: on the real Firestore engine with the published rules.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { as, denied, env, fs, pull, raw, reset, start } from './env';
import { pricesInside, S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { toTrash } from '../src/lib/trash';
import * as leave from '../src/lib/leave';
import { backup, loadCopy, movePrices } from '../src/lib/backup';
import { useDb } from '../src/lib/store';
import { fireDb } from '../src/lib/firebase';
import { moveDoc } from '../src/lib/docs';
import { ISSUE, MOVES } from '../src/lib/model';
import { USERS } from './env';

beforeAll(() => start('demo-leave')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-23', NB = { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', cost: '9000', cur: 'TJS', acc: D };
const json = async (id: string) => { let s = ''; await env.withSecurityRulesDisabled(async (c) => { s = (await c.firestore().doc('assets/' + id).get()).data()!.json; }); return s; };
const add = async (n = 1, v: object = NB) => { await as('store', (t) => ops.addAssets(t, v, Array.from({ length: n }, (_, i) => 'S' + i))); return Object.values(S.assets); };
const old = (id: string, x: object = {}) => ({ json: JSON.stringify({ id, inv: 'NT-2026-' + id, type: 'Ноутбук', name: 'Ноутбук', cost: '7000', cur: 'USD', hist: [], ...x }), status: 'Свободно', res: '', chk: false, holder: '', hmail: '', dept: '', inv: 'NT-2026-' + id, rev: 1, op: 'x' });

test('цены нет в карточке, прочитать её могут только те, кто видит закупки', async () => {
  const [a] = await add(); expect(await json(a.id)).not.toContain('9000'); expect(a).toMatchObject({ cost: '9000', cur: 'TJS' });
  for (const u of ['admin', 'sysadmin', 'editor', 'buyer', 'store', 'fin', 'viewer']) expect((await getDoc(doc(fs(u), 'prices/' + a.id))).data()).toMatchObject({ cost: '9000' });
  await raw(async (set) => { await set('staff/p1', { json: JSON.stringify({ id: 'p1', name: 'Каримова Нигора', mail: 'emp@test.tj', dept: 'Продажи' }), rev: 1, dept: 'Продажи' }); }); await pull();
  await as('store', (t) => ops.move(t, [a.id], { d: D, a: ISSUE, emp: 'Каримова Нигора', dept: 'Продажи' }));
  for (const u of ['it', 'hr', 'head', 'emp']) { await denied(getDoc(doc(fs(u), 'prices/' + a.id))); await denied(getDocs(collection(fs(u), 'prices'))); expect(JSON.stringify((await getDoc(doc(fs(u), 'assets/' + a.id))).data())).not.toContain('9000'); }
  expect(S.assets[a.id].cost).toBe('9000');
});

test('цена меняется только вместе с карточкой и журналом; IT её не затирает', async () => {
  const [a] = await add(); const edit = (u: string, v: object) => as(u, (t) => ops.editAsset(t, a.id, { type: 'Ноутбук', ...v }));
  await edit('store', { cost: '9500', cur: 'TJS' }); expect(S.assets[a.id].cost).toBe('9500');
  await expect(edit('store', { cost: '9500', cur: 'TJS' })).rejects.toThrow('Изменений нет');
  await as('it', (t) => ops.move(t, [a.id], { d: D, a: MOVES[2], why: 'не включается' })); expect(S.assets[a.id].cost).toBe('9500');
  await denied(setDoc(doc(fs('store'), 'prices/' + a.id), { cost: '1', cur: 'TJS', by: 'store@test.tj', op: S.assets[a.id].op }));
  await denied(deleteDoc(doc(fs('store'), 'prices/' + a.id)));
  // Putting the price back inside the card is refused, whoever tries.
  for (const u of ['store', 'admin']) await denied(as(u, async (t) => { const x = await t.must('assets', a.id, ''); const { encode } = await import('../src/lib/db'); t.putRaw('assets/' + a.id, encode('assets', { ...x, cost: '5', rev: x.rev + 1, op: t.op }, USERS[u].email)); t.note('x', 'x'); }));
  await edit('store', { cost: '' }); expect(S.assets[a.id].cost).toBe('');
});

test('перенос цен: ничего не теряется, повтор безопасен, до переноса работать можно', async () => {
  await raw(async (set) => { for (let i = 1; i <= 45; i++) await set('assets/' + (100 + i), old(String(100 + i), i === 45 ? { cost: '', cur: '' } : {})); }); await pull();
  expect(pricesInside()).toHaveLength(45); expect(S.assets['101'].cost).toBe('7000');
  await as('it', (t) => ops.move(t, ['101'], { d: D, a: MOVES[2] })); expect(S.assets['101']).toMatchObject({ cost: '7000', cur: 'USD', status: 'В ремонте' });
  await as('store', (t) => ops.move(t, ['102'], { d: D, a: MOVES[2] })); expect(await json('102')).not.toContain('7000'); expect(S.assets['102']).toMatchObject({ cost: '7000', cur: 'USD' });
  useDb(fireDb(fs('admin'), () => USERS.admin)); expect(await movePrices(() => {})).toEqual([]); await pull();
  expect(pricesInside()).toHaveLength(0); expect(Object.values(S.assets).filter((a) => a.cost === '7000' && a.cur === 'USD')).toHaveLength(44);
  // The copy still has the prices and brings them back.
  const copy = JSON.parse(JSON.stringify(backup())); expect(copy.assets['103'].cost).toBe('7000');
  await as('store', (t) => ops.editAsset(t, '103', { type: 'Ноутбук', cost: '1' })); useDb(fireDb(fs('admin'), () => USERS.admin)); expect(await loadCopy(copy, () => {})).toEqual([]); await pull();
  expect(S.assets['103'].cost).toBe('7000'); expect(await json('103')).not.toContain('7000');
});

test('списание без причины не проходит, цена попадает в акт', async () => {
  const [a] = await add(), off = (why: string) => as('store', (t) => ops.move(t, [a.id], { d: D, a: MOVES[4], why }));
  await expect(off('  ')).rejects.toThrow('причину списания'); const x = await off('Не подлежит ремонту'); expect(S.assets[a.id].status).toBe('Списано');
  expect(moveDoc(x, x.hist[x.hist.length - 1])).toMatch(/Балансовая стоимость.*9.000/);
});

test('увольнение: сначала техника и заявки, потом уход из списка; история остаётся', async () => {
  const N = 'Каримова Нигора'; await as('hr', (t) => ops.savePerson(t, 'p1', { name: N, pos: 'Менеджер', dept: 'Продажи', mail: 'emp@test.tj', n: '7' })); const [a] = await add();
  const give = () => as('store', (t) => ops.move(t, [a.id], { d: D, a: ISSUE, emp: N, dept: 'Продажи' })); await give();
  await denied(as('store', (t) => leave.startLeave(t, 'p1', D))); await denied(as('it', (t) => leave.startLeave(t, 'p1', D)));
  await expect(as('hr', (t) => leave.finishLeave(t, 'p1'))).rejects.toThrow('не начато');
  await as('hr', (t) => leave.startLeave(t, 'p1', D)); expect(S.staff.p1.leave).toBe(D);
  await expect(as('hr', (t) => leave.finishLeave(t, 'p1'))).rejects.toThrow('примите на склад: ' + a.inv); await expect(as('admin', (t) => toTrash(t, 'staff', 'p1', 'x'))).rejects.toThrow('числится');
  await as('store', (t) => ops.move(t, [a.id], { d: D, a: MOVES[0], why: 'Увольнение' }));
  const f = { emp: N, pos: 'Менеджер', dept: 'Продажи', dir: '', head: 'А', empMail: '', kind: 'Замена', due: D, why: 'x', extra: '', need: ['Ноутбук'] }, r = await as('head', (t) => ops.createReq(t, f));
  await expect(as('hr', (t) => leave.finishLeave(t, 'p1'))).rejects.toThrow('закройте заявки'); await as('head', (t) => ops.decideReq(t, r.id, 'Отозвана'));
  await as('hr', (t) => leave.finishLeave(t, 'p1')); expect(S.staff.p1.gone).toBeTruthy(); expect(S.staff.p1.name).toBe(N);
  await as('it', (t) => ops.move(t, [a.id], { d: D, a: ops.CHECKED })); await expect(give()).rejects.toThrow('уволен'); await expect(as('head', (t) => ops.createReq(t, f))).rejects.toThrow('уволен');
  expect(S.assets[a.id].hist.some((h) => h.emp === N)).toBe(true);
  await denied(as('hr', (t) => leave.closeAccess(t, 'emp@test.tj'))); await as('sysadmin', (t) => leave.closeAccess(t, 'emp@test.tj')); await denied(getDocs(query(collection(fs('emp'), 'assets'), where('hmail', '==', 'emp@test.tj'))));
  await as('hr', (t) => leave.stopLeave(t, 'p1')); expect(S.staff.p1.leave).toBeUndefined(); expect(S.staff.p1.gone).toBeUndefined(); await give();
});

test('HR снова берёт бывшего сотрудника: та же строка, без двойника', async () => {
  await as('hr', (t) => ops.savePerson(t, 'p1', { name: 'Каримова Нигора', pos: 'Менеджер', dept: 'Продажи' })); await as('hr', (t) => leave.startLeave(t, 'p1', D)); await as('hr', (t) => leave.finishLeave(t, 'p1'));
  const { planFor } = await import('../src/lib/notes');
  await as('hr', (t) => ops.hireReq(t, { emp: 'Каримова Нигора', pos: 'Аналитик', dept: 'Финансы', dir: '', head: '', empMail: '', due: '2027-02-01', grade: 'G2', gradeWhy: '', note: '' }, planFor('G2', '')));
  expect(Object.keys(S.staff)).toEqual(['p1']); expect(S.staff.p1).toMatchObject({ pos: 'Аналитик', hired: '2027-02-01' }); expect(S.staff.p1.gone).toBeUndefined(); expect(S.staff.p1.leave).toBeUndefined();
});
