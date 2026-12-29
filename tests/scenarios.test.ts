// Acceptance scenarios A to I of the specification, on the real Firestore engine with the published rules.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { as, denied, env, fs, pull, raw, reset, start } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { toTrash } from '../src/lib/trash';
import * as buy from '../src/lib/buy';
import { planFor } from '../src/lib/notes';
import { checkRows, hrRows, rowKey } from '../src/lib/hrrows';
import { MOVES, type Offer, type Purchase, type Req } from '../src/lib/model';
import { left } from '../src/lib/money';

beforeAll(() => start('demo-scen')); afterAll(() => env.cleanup()); beforeEach(reset);

const D = '2026-12-23';
const form = (need: string[], emp = 'Каримова Нигора') => ({ emp, pos: 'Менеджер', dept: 'Продажи', dir: '', head: 'Алиев Б.', empMail: 'emp@test.tj', kind: 'Новый сотрудник', due: '2027-01-20', why: 'Новый сотрудник', extra: '', need });
const NB = { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', params: 'Core i5 / 16GB / 512GB / 15.6"', cost: '9000', cur: 'TJS', acc: D };
const req = () => Object.values(S.reqs)[0], R = (id: string) => S.reqs[id];
async function accepted(need: string[], price?: number): Promise<Req> {
  const r = await as('head', (t) => ops.createReq(t, form(need)));
  const lines = ops.linesFor(need, 'G2').map((l) => ({ ...l, ...(price ? { price, cur: 'TJS' } : {}) }));
  await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines })); return R(r.id);
}
const stock = (n: number, v = NB) => as('store', (t) => ops.addAssets(t, v, Array.from({ length: n }, (_, i) => 'SN' + v.type.length + i)));
const budget = (total: number, cats = {}) => as('fin2', (t) => buy.createBudget(t, { name: 'IT', year: 2026, cur: 'TJS', item: 'Техника', dept: 'IT', approved: D, status: 'Утверждён', total: total * 100, cats }));
const offer = (p: Purchase, sup: string, price: number, x: Partial<Offer> = {}): Offer => ({ sup, sum: 0, cur: 'TJS', days: 10, war: 12, items: p.lines.map((l) => ({ line: l.id, model: 'Core i5 16GB 512GB 24"', price })), ...x });
async function toFinance(r: Req, offers: (p: Purchase) => Offer[], rec = 0, recWhy = '', overWhy = '') {
  const p = await as('editor', (t) => buy.createPurchase(t, r.id, R(r.id).lines.filter((l) => l.st === 'Проверка').map((l) => l.id)));
  await as('buyer', (t) => buy.saveOffers(t, p.id, { offers: offers(p), rec, recWhy, overWhy })); await as('buyer', (t) => buy.submit(t, p.id)); return S.purs[p.id];
}
const orderIt = (id: string) => as('buyer', (t) => buy.order(t, id, { dtype: 'Договор', dno: '1', ddate: D, eta: '2027-01-10', pay: '' }));
const units = (p: Purchase, cost: number) => p.lines.map((l, i) => ({ line: l.id, type: l.type, vendor: 'HP', model: 'M', params: '', sn: 'NEW' + p.no + i, cond: 'Новый', cost }));
const shots = (n: number, len: number) => Array.from({ length: n }, (_, i) => ({ name: 'Фото ' + i + '.jpg', size: len, b: 'A'.repeat(len) }));
const take = (p: Purchase, cost: number, photos = shots(1, 40)) => as('store', (t) => buy.receive(t, p.id, { date: D, waybill: '77', loc: 'Склад IT', mol: 'Склад', note: '', units: units(p, cost), photos }));
async function handOver(id: string) { await as('it', (t) => ops.savePrep(t, id, { host: 'WS-1', chk: [] }, true)); await as('store', (t) => ops.issue(t, id, { date: D, giver: 'IT', signed: true })); }

test('A: всё есть на складе, закупка не создаётся', async () => {
  await stock(2); const r = await accepted(['Ноутбук']), a = Object.values(S.assets)[0];
  await as('editor', (t) => ops.reserve(t, r.id, [{ line: r.lines[0].id, asset: a.id }]));
  expect(S.assets[a.id]).toMatchObject({ status: 'Зарезервировано', res: r.id });
  await handOver(r.id);
  expect(S.assets[a.id]).toMatchObject({ status: 'В эксплуатации', holder: 'Каримова Нигора', res: '' });
  expect(R(r.id).status).toBe('В эксплуатации'); expect(Object.keys(S.purs)).toHaveLength(0); expect(R(r.id).lines[0].hist.length).toBeGreaterThanOrEqual(4);
});

test('B: на складе пусто, три предложения, финансы выбирают, покупка и выдача', async () => {
  const b = await budget(50000), r = await accepted(['Ноутбук']);
  const p = await toFinance(r, (p) => [offer(p, 'А', 9500), offer(p, 'Б', 9000, { war: 24, days: 5 }), offer(p, 'В', 9900)], 1);
  expect(buy.compare(p, r)[0].o.sup).toBe('Б');
  await as('fin', (t) => buy.approve(t, p.id, { pick: 1, budget: b.id, cat: '', why: '' }));
  expect(S.buds[b.id]).toMatchObject({ reserved: 900000, spent: 0 });
  await orderIt(p.id); expect(R(r.id).eta).toBe('2027-01-10');
  await expect(take(p, 8800, shots(7, 40))).rejects.toThrow('Не больше 6');
  await take(p, 8800, shots(6, 600000)); const shot = S.purs[p.id].recv!.photos!; expect(shot).toHaveLength(6);
  expect((await getDoc(doc(fs('store'), 'files/' + shot[5] + '/parts/0'))).data()!.b).toHaveLength(600000);
  expect(S.buds[b.id]).toMatchObject({ reserved: 0, spent: 880000 }); expect(left(S.buds[b.id])).toBe(4120000);
  await denied(as('store', async (t) => { const x = await t.must('budgets', b.id, ''); x.spent += 1; t.put('budgets', b.id, x); }));
  await expect(take(p, 8800)).rejects.toThrow('уже принята');
  await handOver(r.id); expect(R(r.id).status).toBe('В эксплуатации');
  expect(Object.values(S.ledger).map((l) => l.kind).sort()).toEqual(['open', 'reserve', 'spend']);
});

test('C: 5 позиций, 3 со склада и 2 куплены, всё в одной заявке', async () => {
  const b = await budget(50000); await stock(3);
  const r = await accepted(['Ноутбук', 'Ноутбук', 'Ноутбук', 'Монитор', 'Гарнитура']), A = Object.values(S.assets), nb = r.lines.filter((l) => l.type === 'Ноутбук');
  await as('editor', (t) => ops.reserve(t, r.id, nb.map((l, i) => ({ line: l.id, asset: A[i].id }))));
  const p = await toFinance(r, (p) => [offer(p, 'А', 1000)]); expect(p.lines).toHaveLength(2);
  expect(R(r.id).lines.map((l) => l.st)).toEqual(['Зарезервировано', 'Зарезервировано', 'Зарезервировано', 'На утверждении', 'На утверждении']);
  await expect(as('editor', (t) => buy.createPurchase(t, r.id, [p.lines[0].id]))).rejects.toThrow('уже закупается');
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' })); await orderIt(p.id); await take(p, 1000);
  await handOver(r.id);
  expect(R(r.id).lines.every((l) => l.st === 'Выдано')).toBe(true); expect(Object.values(S.assets).filter((a) => a.holder === r.emp)).toHaveLength(5);
  expect(new Set(Object.values(S.assets).map((a) => a.inv)).size).toBe(5);
});

test('D: цена выше ориентира грейда, но в пределах бюджета: нужно обоснование, решают финансы', async () => {
  const b = await budget(50000), r = await accepted(['Ноутбук'], 8000);
  await expect(toFinance(r, (p) => [offer(p, 'А', 12000)])).rejects.toThrow('выше ориентира');
  const p = Object.values(S.purs)[0]; await as('buyer', (t) => buy.saveOffers(t, p.id, { offers: [offer(p, 'А', 12000)], rec: 0, recWhy: '', overWhy: 'Нужна видеокарта' })); await as('buyer', (t) => buy.submit(t, p.id));
  expect(buy.overGuide(S.purs[p.id], S.purs[p.id].offers[0])[0].pc).toBe(50);
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' })); expect(S.purs[p.id].status).toBe('approved');
});

test('E: денег не хватает: закупку утверждают, бюджет уходит в минус, пересмотр его закрывает', async () => {
  const b = await budget(5000), r = await accepted(['Ноутбук']), p = await toFinance(r, (p) => [offer(p, 'А', 9000)]);
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' }));
  expect(left(S.buds[b.id])).toBe(-400000); expect(S.purs[p.id].log.at(-1)!.x).toContain('сверх бюджета на 4'); expect(Object.values(S.ledger).find((o) => o.kind === 'reserve')!.txt).toContain('сверх бюджета');
  await as('fin2', (t) => buy.changeBudget(t, b.id, { total: 1000000, lims: {} }, 'Доп. финансирование')); expect(left(S.buds[b.id])).toBe(100000);
  await orderIt(p.id); await take(p, 9000); expect(S.buds[b.id]).toMatchObject({ total: 1000000, reserved: 0, spent: 900000 });
});

test('бюджета на год нет: закупка проходит, минус записан, сумму задают потом', async () => {
  const y = new Date().getFullYear(), id = 'auto-' + y, r1 = await accepted(['Ноутбук']), p1 = await toFinance(r1, (p) => [offer(p, 'А', 9000)]), r2 = await accepted(['Ноутбук']), p2 = await toFinance(r2, (p) => [offer(p, 'Б', 1000)]);
  const go = (u: string, p: Purchase) => as(u, (t) => buy.approve(t, p.id, { pick: 0, budget: '', cat: '', why: '' }));
  await denied(go('editor', p1)); await Promise.all([go('fin', p1), go('fin2', p2)]); expect(Object.keys(S.buds)).toEqual([id]); expect(S.buds[id]).toMatchObject({ total: 0, reserved: 1000000, spent: 0, status: 'Проект' }); expect(left(S.buds[id])).toBe(-1000000);
  await orderIt(p1.id); await take(p1, 9000); await as('buyer', (t) => buy.cancel(t, p2.id, 'Не нужна')); expect(left(S.buds[id])).toBe(-900000);
  await as('fin', (t) => buy.changeBudget(t, id, { total: 2000000, lims: {}, status: 'Утверждён', approved: D }, 'Приказ 5')); expect(left(S.buds[id])).toBe(1100000); expect(S.buds[id].status).toBe('Утверждён');
  const r3 = await accepted(['Ноутбук']), p3 = await toFinance(r3, (p) => [offer(p, 'А', 100)]); await as('fin', (t) => buy.changeBudget(t, id, { total: 2000000, lims: {}, status: 'Закрыт' }, ''));
  await expect(go('fin', p3)).rejects.toThrow('закрыт');
});

test('F: двое резервируют один ноутбук одновременно: получает только один', async () => {
  await stock(1); const a = Object.values(S.assets)[0], r1 = await accepted(['Ноутбук']), r2 = await accepted(['Ноутбук']);
  for (let k = 0; k < 3; k++) {
    const res = await Promise.allSettled([as('editor', (t) => ops.reserve(t, r1.id, [{ line: r1.lines[0].id, asset: a.id }])), as('editor2', (t) => ops.reserve(t, r2.id, [{ line: r2.lines[0].id, asset: a.id }]))]);
    expect(res.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    const w = [r1, r2].filter((r) => R(r.id).lines[0].asset === a.id); expect(w).toHaveLength(1); expect(S.assets[a.id].res).toBe(w[0].id);
    await as('editor', (t) => ops.unreserve(t, w[0].id, w[0].lines[0].id));
  }
});

test('G: цена изменилась после утверждения', async () => {
  const b = await budget(50000), r = await accepted(['Ноутбук']), p = await toFinance(r, (p) => [offer(p, 'А', 9000)]);
  const ok = () => as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' })); await ok(); await orderIt(p.id);
  expect(await as('buyer', (t) => buy.changeApproved(t, p.id, offer(p, 'А', 8500), 'Скидка'))).toBe(''); expect(S.purs[p.id].status).toBe('ordered');
  await expect(take(p, 9500)).rejects.toThrow('повторное утверждение');
  expect(await as('buyer', (t) => buy.changeApproved(t, p.id, offer(p, 'А', 9500), 'Подорожало'))).toContain('цена выросла');
  expect(S.purs[p.id].status).toBe('approval'); expect(S.buds[b.id].reserved).toBe(0); expect(R(r.id).lines[0].st).toBe('На утверждении');
  await ok(); expect(S.buds[b.id].reserved).toBe(950000); await orderIt(p.id); await take(p, 9500); expect(S.buds[b.id]).toMatchObject({ reserved: 0, spent: 950000 });
});

test('H: увольнение: возврат на склад, история цела, доступно после проверки', async () => {
  await stock(1); const a0 = Object.values(S.assets)[0], r = await accepted(['Ноутбук']);
  await as('editor', (t) => ops.reserve(t, r.id, [{ line: r.lines[0].id, asset: a0.id }])); await handOver(r.id); const n = S.assets[a0.id].hist.length;
  await as('store', (t) => ops.move(t, [a0.id], { d: D, a: MOVES[0], why: 'Увольнение' }));
  expect(S.assets[a0.id]).toMatchObject({ status: 'Свободно', chk: true, holder: '' }); expect(S.assets[a0.id].hist).toHaveLength(n + 1); expect(R(r.id).status).toBe('Закрыта');
  const r2 = await accepted(['Ноутбук']), res = () => as('editor', (t) => ops.reserve(t, r2.id, [{ line: r2.lines[0].id, asset: a0.id }]));
  await expect(res()).rejects.toThrow('не проверили');
  await as('it', (t) => ops.move(t, [a0.id], { d: D, a: ops.CHECKED, state: 'Исправно' })); await res(); expect(S.assets[a0.id].res).toBe(r2.id);
});

test('I: финансы не меняют склад, NavTech не утверждает закупки', async () => {
  const b = await budget(50000); await stock(1); const a = Object.values(S.assets)[0], r = await accepted(['Монитор']), p = await toFinance(r, (p) => [offer(p, 'А', 900)]);
  await denied(as('fin', (t) => ops.editAsset(t, a.id, { type: 'Ноутбук', loc: 'Сейф' }))); await denied(as('fin', (t) => ops.move(t, [a.id], { d: D, a: MOVES[4], why: 'x' }))); await denied(as('fin', (t) => ops.addAssets(t, NB, ['X'])));
  for (const u of ['editor', 'sysadmin', 'buyer', 'store', 'it', 'head', 'viewer']) await denied(as(u, (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' })));
  await denied(as('editor', (t) => buy.changeBudget(t, b.id, { total: 9900000, lims: {} }, 'x'))); expect(S.purs[p.id].status).toBe('approval'); expect(S.buds[b.id].reserved).toBe(0); void req;
});

test('валюта, категории и отмена: резерв в валюте бюджета, снятие при отмене', async () => {
  const b = await budget(50000, { 'Ноутбуки': { lim: 2000000, reserved: 0, spent: 0 }, 'Прочее': { lim: 1000000, reserved: 0, spent: 0 } }), r = await accepted(['Ноутбук']);
  await as('buyer', (t) => buy.addRate(t, { from: 'USD', to: 'TJS', rate: 10.65, date: D }));
  const p = await toFinance(r, (p) => [offer(p, 'А', 999.99, { cur: 'USD' })]);
  await as('fin', (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: 'Ноутбуки', why: '' }));
  expect(S.purs[p.id]).toMatchObject({ rate: 10.65, rateOn: D, cur: 'USD', sum: 999.99, sumB: 1064989 }); expect(S.buds[b.id].cats['Ноутбуки'].reserved).toBe(1064989);
  await as('buyer', (t) => buy.cancel(t, p.id, 'Не нужна')); expect(S.buds[b.id].reserved).toBe(0); expect(S.buds[b.id].cats['Ноутбуки'].reserved).toBe(0); expect(R(r.id).lines[0].st).toBe('Проверка');
});
test('заявка удаляется, если её закупка отменена, даже когда копия вернула прежнюю связь; с живой закупкой нет', async () => {
  const r = await accepted(['Ноутбук']), p = await as('buyer', (t) => buy.createPurchase(t, r.id, [R(r.id).lines[0].id])), old = JSON.parse(JSON.stringify(R(r.id)));
  await expect(as('admin', (t) => toTrash(t, 'requests', r.id, 'x'))).rejects.toThrow('отмените закупку');
  await as('buyer', (t) => buy.cancel(t, p.id, 'Не нужна'));
  await as('admin', async (t) => { await t.get('requests', r.id); t.put('requests', r.id, old); }); expect(R(r.id).lines[0].pur).toBe(p.id);
  await as('admin', (t) => toTrash(t, 'requests', r.id, 'x')); expect(R(r.id)).toBeUndefined(); expect(S.purs[p.id].status).toBe('cancelled');
});

const offerOf = (x: Partial<ops.HireForm> = {}): ops.HireForm => ({ emp: 'Назаров Фаррух', pos: 'Аналитик', dept: 'Продажи', dir: '', head: 'Алиев Б.', empMail: 'Nazarov@test.tj', due: '2027-02-01', grade: 'G2', gradeWhy: '', note: 'монитор 24 не подходит, заменить на 32. Работает удалённо', ...x });
const hire = (u: string, f = offerOf(), id?: string) => as(u, (t) => ops.hireReq(t, f, planFor(f.grade, f.note), undefined, id));
test('HR оформляет сотрудника: заявка создаётся сама, замена из примечания доходит до склада', async () => {
  await raw((set) => set('staff/vac', { n: '7', name: '', pos: 'Аналитик', dept: 'Продажи' })); await pull();
  const r = await hire('hr'), m = r.hire!.lines.find((l) => l.type === 'Монитор')!;
  expect(R(r.id)).toMatchObject({ status: 'На проверке', kind: 'Новый сотрудник', grade: 'G2', emp: 'Назаров Фаррух', due: '2027-02-01', creator: 'hr@test.tj', need: ['Ноутбук', 'Монитор', 'Клавиатура и мышь', 'Гарнитура'] });
  expect(m).toMatchObject({ spec: '32″ IPS, Full HD', min: { inch: 31.5 } }); expect(R(r.id).hire!.rest).toEqual(['работает удаленно']);
  expect(Object.values(S.staff)).toHaveLength(1); expect(S.staff.vac).toMatchObject({ n: '7', name: 'Назаров Фаррух', hired: '2027-02-01', mail: 'nazarov@test.tj' });
  await expect(hire('hr2')).rejects.toThrow('уже есть заявка');
  await hire('hr', offerOf({ emp: 'Назаров Фарход' }), r.id); expect(Object.values(S.staff).map((p) => p.name)).toEqual(['Назаров Фарход']); expect(R(r.id).emp).toBe('Назаров Фарход');
  await denied(hire('hr2', offerOf({ emp: 'Назаров Фарход' }), r.id));
  await stock(1, { ...NB, type: 'Монитор', params: '24″' }); const small = Object.values(S.assets)[0];
  await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: R(r.id).hire!.lines })); const l = R(r.id).lines.find((z) => z.type === 'Монитор')!;
  expect(l.min).toEqual({ inch: 31.5 }); expect(l.note).toContain('32'); expect(R(r.id).exc).toBe('');
  await expect(as('editor', (t) => ops.reserve(t, r.id, [{ line: l.id, asset: small.id }]))).rejects.toThrow();
  await expect(hire('hr', offerOf(), r.id)).rejects.toThrow('приняли в работу');
});
test('HR не принимает заявки, не трогает склад и не видит закупок', async () => {
  const r = await hire('hr'); await stock(1); const a = Object.values(S.assets)[0];
  await denied(as('hr', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: r.hire!.lines }))); await denied(as('hr', (t) => ops.addAssets(t, NB, ['X9'])));
  await denied(as('hr', async (t) => { const x: any = await t.must('assets', a.id, ''); x.holder = 'Кто-то'; t.put('assets', a.id, x); }));
  await budget(1000); await denied(getDocs(collection(fs('hr'), 'budgets'))); await denied(getDocs(collection(fs('hr'), 'purchases')));
  await denied(hire('viewer', offerOf({ emp: 'Другой Человек' }))); await denied(hire('head', offerOf({ emp: 'Другой Человек' })));
  await as('hr', (t) => ops.decideReq(t, r.id, 'Отозвана')); expect(R(r.id).status).toBe('Отозвана');
});

test('принятая без проверки заявка: HR отзывает её, пока NavTech не приступил; чужую и начатую не трогает', async () => {
  const go = (u: string, emp: string, note = '', id?: string) => as(u, (t) => ops.hireReq(t, offerOf({ emp, note }), planFor('G2', note), 'G2', id, undefined, true));
  const a = await go('hr', 'Назаров Фаррух'), b = await go('hr', 'Каримов Далер'); expect(R(a.id)).toMatchObject({ status: 'В работе', auto: true, exc: '' }); expect(R(a.id).lines.length).toBe(R(a.id).hire!.lines.length);
  await go('hr', 'Назаров Фарход', '', a.id); expect(R(a.id)).toMatchObject({ emp: 'Назаров Фарход', status: 'В работе', auto: true }); await go('hr', 'Назаров Фаррух', '', a.id);
  await denied(go('hr2', 'Назаров Фаррух', '', a.id)); await denied(as('hr2', (t) => ops.decideReq(t, a.id, 'Отозвана')));
  // Without the mark a request cannot start in work, whoever writes it.
  await denied(as('hr', async (t) => { const x: any = { ...R(a.id), id: 'zz', creator: t.me.email }; delete x.auto; t.put('requests', 'zz', x); })); await denied(as('head', async (t) => { t.put('requests', 'zy', { ...R(a.id), id: 'zy', creator: t.me.email, dept: 'Продажи' }); }));
  // The same with the rights of the role set by hand: the rules have more to read then.
  await raw((set) => set('rights/hr', { name: 'HR', acts: ['all', 'hire', 'staff'] })); await go('hr', 'Назаров Фарход', '', a.id); expect(R(a.id)).toMatchObject({ emp: 'Назаров Фарход', auto: true });
  await as('hr', (t) => ops.decideReq(t, a.id, 'Отозвана')); expect(R(a.id).status).toBe('Отозвана');
  await stock(1); const nb = Object.values(S.assets)[0], l = R(b.id).lines.find((z) => z.type === 'Ноутбук')!; await as('editor', (t) => ops.reserve(t, b.id, [{ line: l.id, asset: nb.id, why: 'x' }])); expect(R(b.id).auto).toBeFalsy();
  await expect(go('hr', 'Каримов Далер', '', b.id)).rejects.toThrow('приняли в работу'); await denied(as('hr', async (t) => { const x: any = await t.must('requests', b.id, ''); x.auto = true; x.due = '2027-03-01'; t.put('requests', b.id, x); }));
});

test('файл HR: строка становится заявкой один раз, даже из двух окон; правка в файле обновляет её', async () => {
  await raw((set) => set('settings/dicts', { json: JSON.stringify({ positions: ['Аналитик'], depts: ['Продажи'] }) })); S.dict.positions = ['Аналитик']; S.dict.depts = ['Продажи']; S.posGrade = { 'аналитик': 'G3' };
  const H = ['№', 'ФИО', 'Должность', 'Подразделение', 'Приказ', 'Дата', 'Дата выхода', 'Грейд', 'Особые примечания'], file = (due: string, note = 'монитор 27 заменить на 32') => checkRows(hrRows([H, ['1', 'Назаров Фаррух', 'Аналитик', 'Продажи', '15-К', '20.01.2027', due, 'G3', note]]))[0];
  const c = file('01.02.2027'), send = (u: string) => { const p = planFor(c.f.grade, c.f.note); return as(u, (t) => ops.hireReq(t, c.f, p, c.best, undefined, rowKey(c.r))); };
  expect(c.st).toBe('new'); const two = await Promise.allSettled([send('hr'), send('hr2')]); expect(two.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  expect(Object.values(S.reqs)).toHaveLength(1); expect(Object.values(S.staff)).toHaveLength(1);
  expect(req()).toMatchObject({ grade: 'G3', due: '2027-02-01', gradeWhy: '', why: 'Новый сотрудник: Аналитик, Продажи. Выход 01.02.2027. Приказ № 15-К от 20.01.2027', hire: { order: '15-К', orderDate: '2027-01-20' } }); expect(req().hire!.lines.find((l) => l.type === 'Монитор')!.min).toEqual({ inch: 31.5 });
  expect(file('01.02.2027').st).toBe('sent'); const d = file('2027-02-08'); expect([d.st, d.why]).toEqual(['diff', 'В файле изменено: дата выхода']);
  await as(req().creator!.split('@')[0], (t) => ops.hireReq(t, d.f, planFor(d.f.grade, d.f.note), d.best, d.req!.id)); expect(req().due).toBe('2027-02-08'); expect(Object.values(S.reqs)).toHaveLength(1);
  S.posGrade = {};
});
