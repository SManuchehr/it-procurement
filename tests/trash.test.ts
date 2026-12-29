// Deleting, the trash, restoring and the audit log: the acceptance list, on the real Firestore engine with the published rules.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { as, denied, env, fs, pull, raw, reset, start, USERS } from './env';
import { fillSetting, S, useDb } from '../src/lib/store';
import { fireDb } from '../src/lib/firebase';
import { backup, loadCopy } from '../src/lib/backup';
import * as ops from '../src/lib/ops';
import * as buy from '../src/lib/buy';
import { closeAccess } from '../src/lib/leave';
import { dropGrade, dropWord, purge, restore, stopRestore, toTrash } from '../src/lib/trash';
import { ISSUE, MOVES } from '../src/lib/model';

beforeAll(() => start('demo-trash')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-23', all = Object.keys(USERS), others = all.filter((u) => u !== 'admin'), mail = (u: string) => USERS[u].email;
const form = (emp = 'Каримова Нигора') => ({ emp, pos: 'Менеджер', dept: 'Продажи', dir: '', head: '', empMail: 'emp@test.tj', kind: 'Замена', due: D, why: 'x', extra: '', need: ['Ноутбук'] });
const read = async (path: string) => { let v: any; await env.withSecurityRulesDisabled(async (c) => { v = (await c.firestore().doc(path).get()).data(); }); return v; };
const setting = async (id: string) => fillSetting(id, await read('settings/' + id));
const last = () => Object.values(S.journal).sort((a, b) => (a.at < b.at ? 1 : -1))[0];
const strip = ({ by: _b, at: _a, op: _o, rev: _r, json, made: _m, restored: _s, log: _g, ...x }: any) => { const { rev: _x, op: _y, hist: _h, log: _l, ...j } = json ? JSON.parse(json) : {}; return { ...x, j }; };

/** One record of every kind that can be deleted. */
async function world() {
  const inv = (await as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', cost: '9000', cur: 'TJS', acc: D }, ['A1'])))[0], a = Object.values(S.assets).find((x) => x.inv === inv)!;
  const r = await as('head', (t) => ops.createReq(t, form())), r2 = await as('head', (t) => ops.createReq(t, form('Юсупов Тимур')));
  await as('editor', (t) => ops.acceptReq(t, r2.id, { grade: 'G2', lines: ops.linesFor(['Ноутбук'], 'G2') })); const p = await as('buyer', (t) => buy.createPurchase(t, r2.id, [S.reqs[r2.id].lines[0].id])); await as('buyer', (t) => buy.cancel(t, p.id, 'не нужно'));
  await as('hr', (t) => ops.savePerson(t, 'p1', { name: 'Ахмедов Рустам', pos: 'Инженер', dept: 'IT' })); await as('buyer', (t) => buy.saveSupplier(t, { id: 's1', name: 'ТехноМаркет', cats: ['Ноутбук'] })); await as('buyer', (t) => buy.addRate(t, { from: 'USD', to: 'TJS', rate: 10.5, date: D }));
  const b = await as('fin', (t) => buy.createBudget(t, { name: 'Черновик', year: 2026, cur: 'TJS', item: '', dept: 'IT', approved: D, status: 'Утверждён', total: 100000, cats: {} }));
  await raw(async (set) => { const x = { by: 'x', at: D }; await set('checks/c1', { no: 'ИН-2026-01', year: 2026, status: 'cancelled', scope: '', from: D, items: {}, extra: [], rev: 2, ...x }); await set('repairs/f1', { asset: a.id, inv, txt: 'не включается', status: 'done', mail: 'emp@test.tj', who: 'emp', made: D, ...x }); await set('rights/own1', { name: 'Своя роль', note: '', acts: ['all'], ...x }); await set('roles/old@test.tj', { role: 'viewer', dept: '', name: 'Старый' }); await set('settings/org/templates/act', { json: JSON.stringify({ id: 'act', name: 'Акт.docx', size: 3, at: D, b64: 'AAAA' }), ...x }); });
  await pull(); S.acc = [];
  return { a, r, L: [['assets', a.id], ['requests', r.id], ['staff', 'p1'], ['suppliers', 's1'], ['rates', Object.keys(S.rates)[0]], ['budgets', b.id], ['purchases', p.id], ['checks', 'c1'], ['repairs', 'f1'], ['rights', 'own1'], ['roles', 'old@test.tj'], ['tpl', 'act']] as ['assets', string][] };
}
const path = ([c, id]: [string, string]) => ((c as string) === 'tpl' ? 'settings/org/templates' : c) + '/' + id;

test('удаляет только суперадминистратор: ни через приложение, ни прямым запросом другим ролям нельзя', async () => {
  const { L } = await world();
  for (const x of L) for (const u of others) await denied(deleteDoc(doc(fs(u), path(x))));
  for (const x of L) for (const u of ['sysadmin', 'editor']) await denied(as(u, (t) => toTrash(t, x[0], x[1], 'x')));
  // The superadministrator cannot go past the trash either: without a copy, with a wrong copy, without a reason.
  for (const x of L) await denied(deleteDoc(doc(fs('admin'), path(x))));
  const id = L[1][1], put = (over: object) => as('admin', async (t) => { t.put('trash', 'requests~' + id, { col: 'requests', key: id, what: 'Заявка', name: 'x', why: 'x', doc: await t.stored('requests', id), op: t.op, ...over }); t.del('requests', id); t.note('x', 'x'); });
  await denied(put({ doc: { json: '{}' } })); await denied(put({ why: '' })); await denied(put({ op: 'x' })); await expect(as('admin', (t) => toTrash(t, 'requests', id, '  '))).rejects.toThrow('причину');
  for (const u of others) { await denied(getDocs(collection(fs(u), 'trash'))); await denied(setDoc(doc(fs(u), 'trash/requests~z'), { col: 'requests', key: 'z', why: 'x', what: 'x', name: 'x', doc: {}, by: mail(u) })); }
}, 60000);

test('запись каждого раздела уходит в корзину и возвращается без потерь', async () => {
  const { a, L } = await world(), was: any = {}; for (const x of L) was[path(x)] = await read(path(x)); const price = await read('prices/' + a.id);
  for (const x of L) await as('admin', (t) => toTrash(t, x[0], x[1], 'по ошибке'));
  expect(Object.keys(S.trash)).toHaveLength(L.length); expect(await read('prices/' + a.id)).toBeUndefined();
  for (const x of L) { expect(await read(path(x))).toBeUndefined(); expect(S.trash[x[0] + '~' + x[1]]).toMatchObject({ why: 'по ошибке', by: mail('admin'), who: 'admin', key: x[1], doc: was[path(x)] }); }
  for (const u of ['sysadmin', 'fin']) await denied(as(u, async (t) => { t.del('trash', 'staff~p1'); }));
  // Not put back in place, a line cannot simply be thrown out.
  await denied(deleteDoc(doc(fs('admin'), 'trash/staff~p1')));
  for (const x of L) await as('admin', (t) => restore(t, x[0] + '~' + x[1]));
  expect(Object.keys(S.trash)).toHaveLength(0); for (const x of L) expect(strip(await read(path(x))), path(x)).toEqual(strip(was[path(x)]));
  expect(await read('prices/' + a.id)).toMatchObject({ cost: price.cost, cur: price.cur }); expect(Object.values(S.rates)[0].made).toMatchObject({ by: mail('buyer') });
  // Works as before: the unit can be given out, the budget can be charged, and the record can be deleted once more.
  await as('store', (t) => ops.move(t, [a.id], { d: D, a: ISSUE, emp: 'Каримова Нигора', dept: 'Продажи' })); await as('fin', (t) => buy.adjust(t, { key: 'k1', budget: L[5][1], cat: '', d: 500, why: 'x' })); await as('admin', (t) => toTrash(t, 'staff', 'p1', 'снова'));
}, 60000);

test('связи: нельзя удалить то, что в работе, и вернуть то, чьё место занято; причина понятна', async () => {
  const { a, r } = await world(), del = (c: any, id: string) => as('admin', (t) => toTrash(t, c, id, 'x'));
  await as('editor', (t) => ops.acceptReq(t, r.id, { grade: 'G2', lines: ops.linesFor(['Ноутбук'], 'G2') })); await as('editor', (t) => ops.reserve(t, r.id, [{ line: S.reqs[r.id].lines[0].id, asset: a.id }]));
  await expect(del('assets', a.id)).rejects.toThrow('снимите резерв'); await expect(del('requests', r.id)).rejects.toThrow('снимите резерв');
  // The same by a direct request with a perfect copy.
  for (const [c, id] of [['requests', r.id], ['assets', a.id]] as const) await denied(as('admin', async (t) => { t.put('trash', c + '~' + id, { col: c, key: id, what: 'x', name: 'x', why: 'x', doc: await t.stored(c, id), op: t.op }); t.del(c, id); t.note('x', 'x'); }));
  await as('editor', (t) => ops.unreserve(t, r.id, S.reqs[r.id].lines[0].id)); await del('assets', a.id);
  // A deleted unit keeps its number and serial number apart.
  await as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', acc: D }, ['A1'])); expect(Object.values(S.assets)[0].inv).not.toBe(a.inv); await expect(as('admin', (t) => restore(t, 'assets~' + a.id))).rejects.toThrow('A1');
  const p = Object.values(S.purs)[0]; await del('purchases', p.id); await del('requests', p.req); expect(stopRestore(S.trash['purchases~' + p.id])).toContain('сначала восстановите её'); await as('admin', (t) => restore(t, 'requests~' + p.req)); await as('admin', (t) => restore(t, 'purchases~' + p.id));
  await del('staff', 'p1'); await as('hr', (t) => ops.savePerson(t, 'p2', { name: 'Ахмедов Рустам' })); expect(stopRestore(S.trash['staff~p1'])).toContain('уже есть');
}, 60000);

test('окончательное удаление: только суперадминистратор, с причиной; след о записи и история остаются', async () => {
  const { a, r, L } = await world(), gone = (k: string, why = 'не нужно') => as('admin', (t) => purge(t, k, why));
  await as('admin', (t) => toTrash(t, 'requests', r.id, 'x')); await expect(gone('requests~' + r.id, ' ')).rejects.toThrow('причину'); for (const u of ['sysadmin', 'fin']) await denied(as(u, async (t) => { t.put('trash', 'requests~' + r.id, { ...S.trash['requests~' + r.id], purged: D }); }));
  await gone('requests~' + r.id); const x = S.trash['requests~' + r.id]; expect(x.doc).toBeUndefined(); expect(x).toMatchObject({ purgedBy: 'admin', purgeWhy: 'не нужно', why: 'x' }); expect(last()).toMatchObject({ kind: 'purge', why: 'не нужно', res: 'ok' });
  // The request behind a cancelled purchase stays too.
  const p0 = S.purs[L[6][1]]; await as('admin', (t) => toTrash(t, 'requests', p0.req, 'x')); await expect(gone('requests~' + p0.req)).rejects.toThrow(p0.no); await as('admin', (t) => restore(t, 'requests~' + p0.req));
  await denied(deleteDoc(doc(fs('admin'), 'trash/requests~' + r.id))); await expect(as('admin', (t) => restore(t, 'requests~' + r.id))).rejects.toThrow('окончательно');
  // Money and acts stay: purchases, budgets, units that were given out.
  await as('admin', (t) => toTrash(t, 'budgets', L[5][1], 'x')); await as('admin', (t) => toTrash(t, 'purchases', L[6][1], 'x')); await as('store', (t) => ops.move(t, [a.id], { d: D, a: ISSUE, emp: 'Каримова Нигора', dept: 'Продажи' })); await expect(as('admin', (t) => toTrash(t, 'assets', a.id, 'x'))).rejects.toThrow('верните его на склад');
  await as('store', (t) => ops.move(t, [a.id], { d: D, a: MOVES[4], why: 'сгорел' })); await as('admin', (t) => toTrash(t, 'assets', a.id, 'x'));
  for (const k of ['budgets~' + L[5][1], 'purchases~' + L[6][1], 'assets~' + a.id]) { expect(S.trash[k].keep).toBeTruthy(); await expect(gone(k)).rejects.toThrow('Окончательно удалить нельзя'); await denied(as('admin', async (t) => { const { doc: _d, price: _p, links: _l, ...z } = await t.must<any>('trash', k, ''); t.put('trash', k, { ...z, purged: D, purgeWhy: 'x', op: t.op }); t.note('x', 'x'); })); }
  expect(Object.values(S.ledger).some((o) => o.budget === L[5][1])).toBe(true);
}, 60000);

test('справочники и грейды: добавляют и переименовывают многие, убирает только суперадминистратор', async () => {
  const put = (u: string, types: string[]) => as(u, async (t) => { const x: any = (await t.get('settings', 'dicts')) || {}; t.put('settings', 'dicts', { ...x, types }); });
  await put('admin', ['Ноутбук', 'Монитор', 'Док-станция']); for (const u of ['sysadmin', 'editor', 'buyer', 'store', 'hr']) { await denied(put(u, ['Ноутбук', 'Монитор'])); await denied(put(u, ['a', 'b', 'c'])); } await denied(put('fin', ['Ноутбук', 'Монитор', 'Док-станция', 'x']));
  await put('store', ['Ноутбук', 'Монитор', 'Док-станция', 'Мышь']); await put('store', ['Ноутбук', 'Монитор', 'Док-станция USB', 'Мышь']);
  // An old window that still writes text only is refused, so the lists cannot be emptied that way.
  await denied(setDoc(doc(fs('store'), 'settings/dicts'), { json: '{"types":[]}', by: mail('store') }));
  await as('admin', (t) => dropWord(t, 'types', 'Монитор', 'x')); await setting('dicts'); expect(S.dict.types).toEqual(['Ноутбук', 'Док-станция USB', 'Мышь']);
  await as('admin', (t) => restore(t, Object.keys(S.trash)[0])); await setting('dicts'); expect(S.dict.types).toEqual(['Ноутбук', 'Монитор', 'Док-станция USB', 'Мышь']); expect(Object.keys(S.trash)).toHaveLength(0);
  const g = (id: string) => ({ id, name: 'N' + id, note: '', pos: [], dept: [], dir: [], needs: [], items: [{ id: 'i', type: 'Ноутбук', spec: '', min: {} }] });
  await as('editor', async (t) => { t.put('settings', 'grades', { list: [g('G1'), g('G2')], pos: { менеджер: 'G2' } }); });
  await denied(as('editor', async (t) => { t.put('settings', 'grades', { list: [g('G1')], pos: {} }); })); await as('admin', (t) => dropGrade(t, 'G2', 'x')); await setting('grades'); expect(S.grades.map((z) => z.id)).toEqual(['G1']); expect(S.posGrade).toEqual({});
  await as('admin', (t) => restore(t, Object.keys(S.trash)[0])); await setting('grades'); expect(S.grades.map((z) => z.id)).toEqual(['G1', 'G2']); expect(S.posGrade).toEqual({ менеджер: 'G2' });
}, 60000);

test('доступ закрывают, а не удаляют: человек не входит, запись остаётся', async () => {
  await raw((set) => set('requests/q', { dept: 'Склад', empMail: 'x' })); await as('sysadmin', (t) => closeAccess(t, mail('viewer'))); await denied(getDoc(doc(fs('viewer'), 'requests/q'))); expect(await read('roles/' + mail('viewer'))).toMatchObject({ role: '', was: 'viewer' });
  await denied(as('sysadmin', (t) => closeAccess(t, mail('admin')))); await setDoc(doc(fs('sysadmin'), 'roles/' + mail('viewer')), { role: 'viewer', dept: '' }); await getDoc(doc(fs('viewer'), 'requests/q'));
});

test('журнал: кто, роль, раздел, что было и стало, причина; дописать чужое или исправить нельзя', async () => {
  const { a, r } = await world(); await as('store', (t) => ops.editAsset(t, a.id, { type: 'Ноутбук', loc: 'Каб. 12', cost: '9500', cur: 'TJS' })); let j = last();
  expect(j).toMatchObject({ name: 'store', role: 'store', by: mail('store'), kind: 'update', mods: ['assets'], res: 'ok' }); expect(j.ch![0]).toMatchObject({ c: 'assets', k: a.id, b: {}, a: { место: 'Каб. 12', стоимость: 'изменена' } }); expect(JSON.stringify(j)).not.toContain('9500'); expect(j.ts).toBeTruthy();
  await as('editor', (t) => ops.decideReq(t, r.id, 'Отклонена', 'нет ставки')); j = last(); expect(j).toMatchObject({ kind: 'reject', why: 'нет ставки', mods: ['requests'] }); expect(j.ch![0]).toMatchObject({ b: { статус: 'На проверке' }, a: { статус: 'Отклонена' } });
  await as('sysadmin', (t) => { t.put('roles', 'n@test.tj', { role: 'store', dept: '', name: 'N', token: 'abc' }); return Promise.resolve(); }); j = last(); expect(j).toMatchObject({ kind: 'create', mods: ['access'] }); expect(j.ch![0].a).toEqual({ роль: 'store', название: 'N' });
  await as('admin', (t) => toTrash(t, 'requests', r.id, 'дубль')); j = last(); expect(j).toMatchObject({ kind: 'delete', why: 'дубль', role: 'admin' }); expect(j.mods).toEqual(['requests', 'trash']);
  await as('admin', (t) => restore(t, 'requests~' + r.id)); expect(last()).toMatchObject({ kind: 'restore' });
  // Even a person who changes nothing else leaves a line about a broken laptop.
  await as('store', (t) => ops.move(t, [a.id], { d: D, a: ISSUE, emp: 'Каримова Нигора', dept: 'Продажи', })); await raw(async (set) => { const v = await read('assets/' + a.id); await set('assets/' + a.id, { ...v, hmail: 'emp@test.tj' }); });
  await as('emp', (t) => ops.askRepair(t, a.id, 'гаснет экран')); expect(last()).toMatchObject({ name: 'emp', mods: ['repairs'], kind: 'create' });
  for (const u of all) { await denied(updateDoc(doc(fs(u), 'journal/' + j.id), { txt: 'y' })); await denied(deleteDoc(doc(fs(u), 'journal/' + j.id))); }
}, 60000);

test('копия базы: удалённое после неё не возвращается само, корзина переезжает вместе с базой', async () => {
  const { r, L } = await world(), copy = JSON.parse(JSON.stringify(backup())); await as('admin', (t) => toTrash(t, 'requests', r.id, 'x')); const full = JSON.parse(JSON.stringify(backup()));
  useDb(fireDb(fs('admin'), () => USERS.admin)); S.me = USERS.admin; expect(await loadCopy(copy, () => {})).toEqual([]); await pull(); expect(S.reqs[r.id]).toBeUndefined(); expect(S.trash['requests~' + r.id].doc).toBeTruthy(); expect(S.staff.p1).toBeTruthy();
  await reset(); await pull(); expect(await loadCopy(full, () => {})).toEqual([]); await pull(); expect(S.trash['requests~' + r.id].doc).toBeTruthy(); expect(S.reqs[r.id]).toBeUndefined(); await as('admin', (t) => restore(t, 'requests~' + r.id)); expect(S.reqs[r.id].emp).toBe('Каримова Нигора'); expect(L).toHaveLength(12); S.me = null;
}, 60000);
