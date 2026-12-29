// Direct requests past the application: what the server itself refuses, role by role.
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test } from 'vitest';
import { collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { as, denied, env, fs, pull, raw, reset, start, USERS } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { toTrash } from '../src/lib/trash';
import * as buy from '../src/lib/buy';

beforeAll(() => start('demo-rules')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-23', mail = (u: string) => USERS[u].email, all = Object.keys(USERS);
const form = (dept = 'Продажи') => ({ emp: 'Каримова Нигора', pos: 'Менеджер', dept, dir: '', head: '', empMail: 'emp@test.tj', kind: 'Новый сотрудник', due: '', why: 'x', extra: '', need: ['Ноутбук'] });
const ok = async (u: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { throw new Error(u + ': ' + e); } };
const only = async (who: string[], f: (u: string) => Promise<unknown>) => { for (const u of all) if (who.includes(u)) await ok(u, () => f(u)); else await denied(f(u)); };

test('чтение по ролям; чужой и без роли не видят ничего', async () => {
  await raw(async (set) => { for (const c of ['requests', 'assets', 'purchases', 'budgets', 'suppliers', 'ledger', 'journal', 'staff']) await set(c + '/a', { dept: 'Продажи', empMail: 'emp@test.tj', hmail: 'emp@test.tj' }); await set('requests/b', { dept: 'Склад', empMail: 'x' }); });
  const staff = all.filter((u) => !['head', 'head2', 'emp'].includes(u)), money = staff.filter((u) => !['it', 'hr', 'hr2'].includes(u));
  await only([...staff, 'head', 'emp'], (u) => getDoc(doc(fs(u), 'requests/a'))); await only(staff.concat('head2'), (u) => getDoc(doc(fs(u), 'requests/b')));
  await only(money, (u) => getDoc(doc(fs(u), 'purchases/a'))); await only(money, (u) => getDoc(doc(fs(u), 'budgets/a')));
  await only(['admin', 'sysadmin', 'editor', 'editor2', 'fin', 'fin2', 'viewer'], (u) => getDoc(doc(fs(u), 'journal/a')));
  await denied(getDocs(collection(fs('head'), 'requests'))); expect((await getDocs(query(collection(fs('head'), 'requests'), where('dept', '==', 'Продажи')))).size).toBe(1);
  expect((await getDocs(query(collection(fs('emp'), 'requests'), where('empMail', '==', 'emp@test.tj')))).size).toBe(1); await denied(getDocs(query(collection(fs('head'), 'requests'), where('dept', '==', 'Склад'))));
  await denied(getDoc(doc(fs('stranger'), 'requests/a'))); await denied(getDoc(doc(fs('stranger'), 'settings/org')));
  const un = env.authenticatedContext('u', { email: mail('admin'), email_verified: false }).firestore(); await denied(un.doc('requests/a').get()); await denied(env.unauthenticatedContext().firestore().doc('requests/a').get());
});
test('файлы: предложения прикладывает закупка, фото при приёмке — склад; менять и удалять нельзя никому', async () => {
  const may = ['admin', 'sysadmin', 'editor', 'editor2', 'buyer', 'store'];
  await only(may, (u) => setDoc(doc(fs(u), 'files/' + u), { name: 'a.jpg', by: mail(u) })); await only(may, (u) => setDoc(doc(fs(u), 'files/' + u + '/parts/0'), { b: 'AAAA' }));
  await denied(setDoc(doc(fs('store'), 'files/x'), { name: 'a.jpg', by: mail('buyer') }));
  for (const u of all) { await denied(setDoc(doc(fs(u), 'files/store/parts/0'), { b: 'BBBB' })); await denied(deleteDoc(doc(fs(u), 'files/store'))); }
  await only(all.filter((u) => !['head', 'head2', 'emp', 'it', 'hr', 'hr2'].includes(u)), (u) => getDoc(doc(fs(u), 'files/store/parts/0')));
});
test('роли: себя не повысить, администратор не назначает администраторов', async () => {
  for (const u of all) await denied(setDoc(doc(fs(u), 'roles/' + mail(u)), { role: 'admin' }));
  await only(['admin', 'sysadmin'], (u) => setDoc(doc(fs(u), 'roles/new@test.tj'), { role: 'viewer' })); await only(['admin'], (u) => setDoc(doc(fs(u), 'roles/new2@test.tj'), { role: 'admin' }));
  await denied(setDoc(doc(fs('sysadmin'), 'roles/' + mail('admin')), { role: 'viewer' })); await denied(setDoc(doc(fs('sysadmin'), 'roles/new@test.tj'), { role: 'sysadmin' }));
});
test('свои права: действует запись роли, меняет её только суперадминистратор', async () => {
  const def = (u: string, acts: string[], x = {}) => ({ name: 'Р', note: '', acts, by: mail(u), at: '', ...x }), put = (u: string, id: string, acts: string[], x = {}) => setDoc(doc(fs(u), 'rights/' + id), def(u, acts, x));
  await only(['admin'], (u) => put(u, 'new', ['all'])); await only(['admin'], (u) => put(u, 'fin', ['all', 'commerce', 'approve', 'budget', 'journal']));
  await denied(put('admin', 'admin', ['all'])); await denied(put('admin', 'x', ['all', 'restore'])); await denied(put('admin', 'x', ['all'], { name: '' })); await denied(put('admin', 'x', ['all'], { by: mail('fin') }));
  for (const u of all.filter((z) => z !== 'admin')) await denied(deleteDoc(doc(fs(u), 'rights/new')));
  // A role of one's own: sees everything, checks requests, does nothing else.
  await raw(async (set) => { await set('roles/' + mail('viewer'), { role: 'checker' }); await set('requests/q', { dept: 'Склад', empMail: 'x' }); await set('purchases/q', { status: 'draft' }); });
  await denied(getDoc(doc(fs('viewer'), 'requests/q')));
  // The application learns the role from the same record the rules read.
  USERS.viewer.role = 'checker'; onTestFinished(() => { USERS.viewer.role = 'viewer'; });
  await put('admin', 'checker', ['all', 'req.process']); await getDoc(doc(fs('viewer'), 'requests/q')); await denied(getDoc(doc(fs('viewer'), 'purchases/q'))); await denied(getDoc(doc(fs('viewer'), 'journal/q')));
  const r = await as('head', (t) => ops.createReq(t, form())); await as('viewer', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: ops.linesFor(['Ноутбук'], 'G2') })); expect(S.reqs[r.id].status).toBe('В работе');
  await denied(as('viewer', (t) => ops.addAssets(t, { type: 'Ноутбук', acc: D }, ['A1']))); await denied(as('viewer', (t) => ops.createReq(t, form()))); await denied(as('viewer', (t) => buy.createPurchase(t, r.id, [S.reqs[r.id].lines[0].id])));
  // Rights taken from a built-in role stop working at once; the rest of its rights stay.
  await as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', acc: D }, ['A1'])); await put('admin', 'store', ['all', 'issue']); await denied(as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', acc: D }, ['A2'])));
  // Reserving only: takes a free unit and nothing more.
  await put('admin', 'checker', ['all', 'reserve']); const a = Object.values(S.assets)[0]; await as('viewer', (t) => ops.reserve(t, r.id, [{ line: S.reqs[r.id].lines[0].id, asset: a.id }]));
  expect(S.assets[a.id].res).toBe(r.id); await denied(as('viewer', (t) => ops.move(t, [a.id], { d: D, a: 'Списание', why: 'x' }))).catch((e) => { if (!/резерв|нельзя|сначала/i.test(e.message)) throw e; });
  // Who hands out access cannot give a role that does the same, whatever it is called.
  await put('admin', 'checker', ['all', 'access']); await put('admin', 'boss2', ['all', 'access']); await setDoc(doc(fs('viewer'), 'roles/n1@test.tj'), { role: 'editor' });
  for (const role of ['admin', 'sysadmin', 'boss2']) for (const u of ['viewer', 'sysadmin']) await denied(setDoc(doc(fs(u), 'roles/n2@test.tj'), { role }));
  // A deleted role gives nothing.
  await as('admin', (t) => toTrash(t, 'rights', 'checker', 'x')); await denied(getDoc(doc(fs('viewer'), 'requests/q'))); await denied(getDoc(doc(fs('viewer'), 'settings/org')));
});
test('бюджет ведут финансы: пересмотр с причиной, прежняя сумма остаётся, историю не подделать', async () => {
  const make = (u: string) => as(u, (t) => buy.createBudget(t, { name: 'IT ' + u, year: 2026, cur: 'TJS', item: '', dept: '', approved: D, status: 'Утверждён', total: 1000000, cats: {} }));
  await only(['admin', 'fin', 'fin2'], make); const b = Object.values(S.buds).find((z) => z.name === 'IT fin')!;
  await expect(as('fin', (t) => buy.changeBudget(t, b.id, { total: 1500000, lims: {} }, ' '))).rejects.toThrow('причину');
  await as('fin', (t) => buy.changeBudget(t, b.id, { total: 1500000, lims: { 'Ноутбуки': 900000 } }, 'Приказ 1')); await as('fin2', (t) => buy.changeBudget(t, b.id, { total: 1200000, lims: { 'Ноутбуки': 700000 } }, 'Приказ 2')); await as('fin', (t) => buy.changeBudget(t, b.id, { total: 1200000, name: 'IT-2026', lims: { 'Ноутбуки': 700000 } }, ''));
  const H = Object.values(S.ledger).filter((o) => o.budget === b.id).sort((x, y) => (x.at < y.at ? -1 : 1)); expect(H.map((o) => [o.kind, o.was, o.dTotal, o.txt])).toEqual([['open', 0, 1000000, 'IT fin, 2026'], ['fund', 1000000, 500000, 'Приказ 1'], ['fund', 1500000, -300000, 'Приказ 2'], ['edit', 1200000, 0, 'Изменены данные']]);
  expect(H[1].diff).toContain('Ноутбуки: нет → 9'); expect(H[3].diff).toBe('название: IT fin → IT-2026'); expect(H[2].by).toBe(mail('fin2'));
  await expect(as('fin', (t) => buy.changeBudget(t, b.id, { total: 1200000, lims: { 'Ноутбуки': 700000 } }, 'x'))).rejects.toThrow('Ничего не изменилось');
  const lie = (op: object, d = 100) => as('fin', async (t) => { const x = await t.must('budgets', b.id, ''); x.total += d; x.last = 'z' + t.op; t.put('budgets', b.id, x); const n = await t.next('bud-2026'); t.put('ledger', x.last, { no: 'БО-2026-' + String(n).padStart(4, '0'), budget: b.id, kind: 'fund', dTotal: d, dRes: 0, dSpent: 0, txt: 'y', was: x.total - d, wasRes: 0, wasSpent: 0, ...op }); });
  await denied(lie({ was: 1 })); await denied(lie({ txt: '' })); await denied(lie({ dTotal: 5 })); await denied(lie({ no: 'БО-2026-0001' })); await denied(lie({ wasSpent: 7 })); await lie({}); for (const u of all) await denied(deleteDoc(doc(fs(u), 'budgets/' + b.id)));
});
test('заявки: только свой отдел, после принятия руководитель не правит, исключение утверждает администратор', async () => {
  await only(['admin', 'sysadmin', 'editor', 'editor2', 'head'], (u) => as(u, (t) => ops.createReq(t, form()))); await denied(as('head', (t) => ops.createReq(t, form('Склад'))));
  expect(new Set(Object.values(S.reqs).map((r) => r.no)).size).toBe(5);
  const r = Object.values(S.reqs).find((x) => x.creator === mail('head'))!; await as('head', (t) => ops.editReq(t, r.id, { ...form(), why: 'y' }));
  await denied(as('head2', (t) => ops.editReq(t, r.id, form())));
  await expect(as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G5', suggested: 'G2', lines: ops.linesFor(['Ноутбук'], 'G5') }))).rejects.toThrow('напишите причину');
  await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G5', suggested: 'G2', why: 'Проект', lines: ops.linesFor(['Ноутбук'], 'G5') })); expect(S.reqs[r.id].exc).toBe('wait');
  await expect(as('editor', (t) => buy.createPurchase(t, r.id, [S.reqs[r.id].lines[0].id]))).rejects.toThrow('исключение');
  await denied(as('editor', (t) => ops.confirmExc(t, r.id))); await denied(as('head', (t) => ops.editReq(t, r.id, form()))); await as('sysadmin', (t) => ops.confirmExc(t, r.id)); expect(S.reqs[r.id].exc).toBe('ok');
});
test('одновременные заявки получают разные номера', async () => {
  await Promise.all(['editor', 'editor2', 'head', 'sysadmin'].map((u) => as(u, (t) => ops.createReq(t, form())))); await pull(); expect(Object.values(S.reqs).map((r) => r.no).sort()).toEqual([1, 2, 3, 4]);
});
test('склад: прямой перехват чужого резерва, запись без журнала, устаревшая копия', async () => {
  await as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', acc: D }, ['A1'])); const id = Object.keys(S.assets)[0];
  await raw(async (set) => { await set('assets/' + id, { json: '{}', status: 'Зарезервировано', res: 'req1', chk: false, holder: '', hmail: '', dept: '', inv: 'x', rev: 5, op: 'o', by: '', at: '' }); await set('journal/used', { by: 'x' }); });
  const base = { json: '{}', status: 'Зарезервировано', res: 'req2', chk: false, holder: '', hmail: '', dept: '', inv: 'x', rev: 6, op: 'zz', by: mail('editor'), at: '' };
  const steal = (x: object) => as('editor', async (t) => { t.note('x', 'x'); t.putRaw('assets/' + id, { ...base, op: t.op, ...x }); });
  await denied(steal({})); await denied(steal({ res: 'req1', rev: 5 })); await denied(steal({ res: 'req1', by: 'other@test.tj' }));
  await denied(setDoc(doc(fs('editor'), 'assets/' + id), { ...base, res: 'req1' })); await denied(setDoc(doc(fs('editor'), 'assets/' + id), { ...base, res: 'req1', op: 'used' })); await denied(deleteDoc(doc(fs('admin'), 'assets/' + id)));
  await steal({ res: 'req1' });
});
test('журналы нельзя исправить или удалить никому, даже администратору', async () => {
  await raw(async (set) => { await set('journal/j', { by: 'x' }); await set('ledger/l', { by: 'x', budget: 'b' }); });
  for (const u of all) for (const p of ['journal/j', 'ledger/l']) { await denied(updateDoc(doc(fs(u), p), { txt: 'y' })); await denied(deleteDoc(doc(fs(u), p))); }
  await denied(setDoc(doc(fs('editor'), 'journal/k'), { by: mail('fin'), ts: serverTimestamp() })); await denied(setDoc(doc(fs('viewer'), 'journal/k'), { by: mail('viewer'), role: 'admin', ts: serverTimestamp() })); await setDoc(doc(fs('viewer'), 'journal/k'), { by: mail('viewer'), role: 'viewer', ts: serverTimestamp() });
  for (const u of ['viewer', 'admin']) { await denied(updateDoc(doc(fs(u), 'journal/k'), { txt: 'y' })); await denied(deleteDoc(doc(fs(u), 'journal/k'))); }
});
test('бюджет: ни прямой записью, ни лишней суммой, ни дважды по одной закупке', async () => {
  const b = await as('admin', (t) => buy.createBudget(t, { name: 'IT', year: 2026, cur: 'TJS', item: '', dept: '', approved: D, status: 'Утверждён', total: 1000000, cats: {} }));
  for (const u of all) await denied(updateDoc(doc(fs(u), 'budgets/' + b.id), { total: 99999999 }));
  const r = await as('head', (t) => ops.createReq(t, form())); await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: ops.linesFor(['Ноутбук'], 'G2') }));
  const p = await as('buyer', (t) => buy.createPurchase(t, r.id, [S.reqs[r.id].lines[0].id]));
  await as('buyer', (t) => buy.saveOffers(t, p.id, { offers: [{ sup: 'А', sum: 0, cur: 'TJS', items: [{ line: p.lines[0].id, model: 'x', price: 3000 }] }], rec: 0, recWhy: '', overWhy: '' })); await as('buyer', (t) => buy.submit(t, p.id));
  // The buyer cannot touch the offers while finance decides; finance cannot change them at all.
  for (const u of ['buyer', 'fin', 'admin']) await denied(as(u, async (t) => { const x = await t.must('purchases', p.id, ''); x.offers[0].sum = 1; t.put('purchases', p.id, x); }));
  const cheat = (f: (x: any, bud: any, op: any) => void) => as('fin', async (t) => {
    const x = await t.must('purchases', p.id, ''), bud = await t.must('budgets', b.id, ''), op: any = { no: 'БО-2026-' + String(await t.next('bud-2026')).padStart(4, '0'), was: bud.total, wasRes: bud.reserved, wasSpent: bud.spent, budget: b.id, kind: 'reserve', dTotal: 0, dRes: 300000, dSpent: 0, pur: p.id, cat: '', txt: '', name: '' };
    Object.assign(x, { status: 'approved', pick: 0, sum: 3000, cur: 'TJS', rate: 1, rateOn: D, sumB: 300000, budget: b.id, cat: '', decided: {} }); bud.reserved += 300000; bud.last = 'op1' + t.op; f(x, bud, op); t.put('purchases', p.id, x); t.put('budgets', b.id, bud); t.put('ledger', bud.last, op);
  });
  await denied(cheat((x, bud, op) => { x.sumB = 100; bud.reserved = 100; op.dRes = 100; })); await denied(cheat((_x, bud) => { bud.reserved = 1; })); await denied(cheat((x) => { x.rate = 0.5; })); await denied(cheat((x) => { x.offers[0].sup = 'Б'; })); await denied(cheat((_x, bud) => { bud.total += 5; }));
  await denied(as('fin', async (t) => { const x = await t.must('purchases', p.id, ''); Object.assign(x, { status: 'approved', pick: 0, sum: 3000, cur: 'TJS', rate: 1, sumB: 300000, budget: b.id }); t.put('purchases', p.id, x); }));
  const two = await Promise.allSettled(['fin', 'fin2'].map((u) => as(u, (t) => buy.approve(t, p.id, { pick: 0, budget: b.id, cat: '', why: '' })))); expect(two.filter((x) => x.status === 'fulfilled')).toHaveLength(1); expect(S.buds[b.id].reserved).toBe(300000);
  await denied(cheat(() => {})); expect(S.buds[b.id].reserved).toBe(300000);
  await denied(as('buyer', async (t) => { const x = await t.must('purchases', p.id, ''); x.status = 'received'; t.put('purchases', p.id, x); }));
});
test('справочники, настройки, файлы, архив', async () => {
  await only(['admin', 'sysadmin'], (u) => as(u, async (t) => { t.put('settings', 'org', { name: 'x' }); })); await only(['admin', 'sysadmin', 'editor', 'editor2'], (u) => as(u, async (t) => { t.put('settings', 'grades', { list: [] }); }));
  await only(['admin', 'sysadmin', 'editor', 'editor2', 'buyer'], (u) => as(u, (t) => buy.saveSupplier(t, { id: 's' + u, name: 'S' + u, cats: [] }))); await only(['admin', 'sysadmin', 'editor', 'editor2', 'buyer', 'fin', 'fin2'], (u) => as(u, (t) => buy.addRate(t, { from: 'USD', to: 'TJS', rate: 10, date: D })));
  await only(['admin'], (u) => as(u, async (t) => { t.put('archive', 'a' + u, {}); })); await only(['admin', 'sysadmin', 'editor', 'editor2', 'hr', 'hr2'], (u) => as(u, (t) => ops.savePerson(t, 'p' + u, { name: 'A B' })));
});
test('каждая роль читает всё, что загружает приложение; записи ролей прежней версии состоят из одного поля role', async () => {
  const { MATRIX } = await import('../src/lib/roles'), { doc, orderBy, limit } = await import('firebase/firestore');
  await raw(async (set) => { for (const u of ['admin', 'editor', 'viewer', 'it', 'store', 'buyer', 'fin', 'sysadmin', 'hr']) await set('roles/' + u + '@test.tj', { role: u }); });
  for (const u of ['admin', 'sysadmin', 'head', 'editor', 'it', 'store', 'buyer', 'fin', 'emp', 'viewer', 'hr']) {
    const c = (n: string) => collection(fs(u), n), on = (a: string) => MATRIX[a as 'all'].includes(u), L: Promise<unknown>[] = ['org', 'dicts', 'grades'].map((k) => getDoc(doc(fs(u), 'settings/' + k)));
    L.push(getDocs(c('settings/org/templates')), getDoc(doc(fs(u), 'roles/' + u + '@test.tj')), getDocs(c('rights')));
    if (on('all')) L.push(...['requests', 'assets', 'staff', 'checks'].map((n) => getDocs(c(n))));
    else if (u === 'head') L.push(...['requests', 'assets', 'staff'].map((n) => getDocs(query(c(n), where('dept', '==', 'Продажи'))))); else L.push(getDocs(query(c('requests'), where('empMail', '==', 'emp@test.tj'))), getDocs(query(c('assets'), where('hmail', '==', 'emp@test.tj'))));
    if (on('commerce')) L.push(...['prices', 'purchases', 'budgets', 'suppliers', 'rates', 'ledger'].map((n) => getDocs(c(n))), getDocs(query(c('docs'), where('ref', '==', 'x'))));
    if (on('journal')) L.push(getDocs(query(c('journal'), orderBy('at', 'desc'), limit(400))));
    if (on('access')) L.push(getDocs(c('roles')));
    if (u === 'admin' || u === 'sysadmin') L.push(...['journal', 'docs', 'archive', 'files'].map((n) => getDocs(c(n))));
    await Promise.all(L.map((p, i) => p.catch((e) => { throw new Error(u + ' #' + i + ': ' + e.message); })));
  }
  const n = await as('editor', (t) => ops.addAssets(t, { type: 'Монитор', acc: '2026-12-23' }, ['Z'])); expect(n).toHaveLength(1);
  await as('admin', async (t) => { t.put('settings', 'org', { ...S.org, name: 'N' }); }); await denied(as('fin', async (t) => { await t.get('budgets', 'x'); t.put('settings', 'org', { ...S.org, name: 'M' }); }));
});

test('Active Directory: привязанный к AD входит только корпоративным логином, журнал пишет только шлюз', async () => {
  const m = mail('viewer'), ad = env.authenticatedContext('viewer', { email: m, email_verified: true, ad: true }).firestore() as any, google = fs('viewer');
  await raw(async (set) => { await set('roles/' + m, { role: 'viewer', dept: '', ad: { login: 'v' } }); await set('public/login', { url: 'https://x.test', on: true }); await set('requests/q', { dept: 'Склад', empMail: 'x' }); await set('adlog/a', { kind: 'login' }); });
  await getDoc(doc(ad, 'requests/q')); await denied(getDoc(doc(google, 'requests/q'))); await getDoc(doc(google, 'roles/' + m)); await getDoc(doc(fs('editor'), 'requests/q'));
  await raw((set) => set('public/login', { url: 'https://x.test', on: false })); await getDoc(doc(google, 'requests/q'));
  await raw((set) => set('roles/' + m, { role: '', was: 'viewer', off: 'x', ad: { login: 'v' } })); await denied(getDoc(doc(ad, 'requests/q'))); await setDoc(doc(fs('sysadmin'), 'roles/' + m), { role: 'emp', ad: { login: 'v' }, pin: true });
  await getDoc(doc(env.unauthenticatedContext().firestore() as any, 'public/login')); await only(['admin'], (u) => setDoc(doc(fs(u), 'public/login'), { url: 'https://y.test', on: true }));
  await only(['admin', 'sysadmin'], (u) => getDoc(doc(fs(u), 'adlog/a'))); for (const u of all) await denied(setDoc(doc(fs(u), 'adlog/b'), { kind: 'login', ok: true }));
});
