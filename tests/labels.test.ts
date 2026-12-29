// Inventory numbers, former numbers, fault reports and scanned stocktaking on the real rules.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, denied, env, reset, start } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { toTrash } from '../src/lib/trash';
import { addExtra, ALL, checkDoc, finishCheck, inScope, mark, places, seen, settle, settled, startCheck, sums } from '../src/lib/stocktake';
import { moveDoc } from '../src/lib/docs';
import { renumberAll } from '../src/lib/backup';
import { useDb } from '../src/lib/store';
import { fireDb } from '../src/lib/firebase';
import { fs, pull, USERS } from './env';
import { codeOf, findUnit, NUM0, oldNumbers, numErr, numText, seqOf } from '../src/lib/invno';
import { ISSUE, MOVES } from '../src/lib/model';

beforeAll(() => start('demo-lbl')); afterAll(() => env.cleanup()); beforeEach(async () => { await reset(); S.org.num = undefined; S.org.site = 'https://x.test/app/'; });
const D = '2026-12-23', Y = new Date().getFullYear(), A = () => Object.values(S.assets).sort((a, b) => (seqOf(a.inv)?.n || 0) - (seqOf(b.inv)?.n || 0));
const add = (u: string, type: string, n = 1, loc = 'Склад IT') => as(u, (t) => ops.addAssets(t, { type, acc: D, loc }, Array.from({ length: n }, (_, i) => type + u + loc + i)));
const give = (id: string, emp: string, dept: string) => as('store', (t) => ops.move(t, [id], { a: ISSUE, d: D, emp, dept, pos: '', txt: emp, why: '', state: 'Исправно' }));

test('формат: категория, год, сквозной номер; настройки проверяются', async () => {
  expect(await add('store', 'Ноутбук')).toEqual([`NT-NB-${Y}-0001`]); expect(await add('store', 'Монитор', 2)).toEqual([`NT-MON-${Y}-0002`, `NT-MON-${Y}-0003`]); expect(await add('store', 'Проектор')).toEqual([`NT-IT-${Y}-0004`]);
  S.org.num = { ...NUM0, cat: false, digits: 4 }; expect(await add('store', 'Ноутбук', 1, 'Z')).toEqual([`NT-${Y}-0005`]);
  expect(numErr(NUM0, 'NT')).toBe(''); expect(numErr(NUM0, 'нт')).toContain('Префикс'); expect(numErr({ ...NUM0, digits: 2 }, 'NT')).toContain('Цифр'); expect(numErr({ ...NUM0, other: 'NB' }, 'NT')).toContain('дважды'); expect(numErr({ ...NUM0, cats: [...NUM0.cats, { code: 'X', name: '', types: ['ноутбук'] }] }, 'NT')).toContain('двух категориях');
  expect(numText('МФУ', 2026, 12, NUM0, 'NT')).toBe('NT-PRN-2026-0012');
});
test('одновременная регистрация: 8 операций по 5 единиц, все 40 номеров разные и подряд', async () => {
  await Promise.all(Array.from({ length: 8 }, (_, i) => add(['store', 'editor', 'admin', 'sysadmin'][i % 4], 'Ноутбук', 5, 'M' + i)));
  const n = A().map((a) => seqOf(a.inv)!.n); expect(n).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
});
test('много единиц одной операцией помещаются в пределы правил', async () => { expect(await add('store', 'Мышь', 60)).toHaveLength(60); });
test('сервер отклоняет занятый, будущий и произвольный номер', async () => {
  await add('store', 'Ноутбук', 2); const one = A()[0], bad = (inv: string, bump = 0) => as('store', async (t) => { if (bump) await t.next('inv-' + Y, 0, bump); const { id: _i, rev: _r, ...x } = one; t.put('assets', 'zz', { ...x, sn: '', inv }); t.note('x', inv); });
  await denied(bad(one.inv)); await denied(bad(one.inv, 1)); await denied(bad(`NT-NB-${Y}-0099`)); await denied(bad(`NT-NB-${Y}-0099`, 1)); await denied(bad('ABC')); await denied(bad('NT-NB-XX-YY', 1)); await bad(`NT-NB-${Y}-0003`, 1); expect(S.assets.zz.inv).toBe(`NT-NB-${Y}-0003`);
});
test('смена номера: только администратор, прежний номер занят навсегда и ведёт на ту же карточку', async () => {
  await add('store', 'Ноутбук', 3); const [a, b, c] = A(), was = a.inv;
  await expect(as('store', (t) => ops.renumber(t, a.id, 'X-1', 'y'))).rejects.toThrow('только администратор');
  await denied(as('store', async (t) => { const x = await t.must('assets', a.id, ''); x.inv = 'HACK-1'; t.put('assets', a.id, x); t.put('inv', 'HACK-1', { asset: a.id, inv: 'HACK-1' }); t.note('x', 'x'); }));
  await expect(as('sysadmin', (t) => ops.renumber(t, a.id, 'SRV-01', ''))).rejects.toThrow('причину'); await expect(as('sysadmin', (t) => ops.renumber(t, a.id, 'СРВ', 'y'))).rejects.toThrow('латинских'); await expect(as('sysadmin', (t) => ops.renumber(t, a.id, b.inv, 'y'))).rejects.toThrow('уже использован'); await expect(as('sysadmin', (t) => ops.renumber(t, a.id, `NT-NB-${Y}-0050`, 'y'))).rejects.toThrow('автоматически');
  expect(await as('sysadmin', (t) => ops.renumber(t, a.id, 'srv-01', 'Особый учёт'))).toBe('SRV-01');
  expect(S.assets[a.id]).toMatchObject({ inv: 'SRV-01', old: [{ inv: was, by: 'sysadmin' }] }); expect(S.assets[a.id].hist.at(-1)).toMatchObject({ a: 'Смена инвентарного номера', txt: was + ' → SRV-01', why: 'Особый учёт' });
  expect(findUnit(was)?.id).toBe(a.id); expect(findUnit('https://old.test/#a-' + was)?.id).toBe(a.id);
  await expect(as('sysadmin', (t) => ops.renumber(t, b.id, was, 'y'))).rejects.toThrow('уже использован');
  expect(await as('sysadmin', (t) => ops.renumber(t, a.id, '', 'По формату'))).toBe(`NT-NB-${Y}-0004`);
  S.assets = {}; await expect(as('sysadmin', (t) => ops.renumber(t, c.id, 'SRV-01', 'y'))).rejects.toThrow('повторно'); // even when the list is not loaded
  await as('admin', (t) => toTrash(t, 'assets', c.id, 'x')); await expect(as('admin', (t) => ops.renumber(t, b.id, c.inv, 'y'))).rejects.toThrow('повторно'); expect((await add('store', 'Ноутбук', 1, 'Q'))[0]).toBe(`NT-NB-${Y}-0005`);
});
test('старые номера переходят в новый формат все сразу: порядковый номер, история, акты и инвентаризация на месте', async () => {
  S.org.num = { ...NUM0, cat: false, digits: 4 }; await add('store', 'Ноутбук', 9); await add('store', 'Проектор', 4); const [a, b] = A(), was = a.inv; expect(was).toBe(`NT-${Y}-0001`);
  await as('store', (t) => ops.move(t, [a.id, b.id], { a: ISSUE, d: D, emp: 'Каримова Нигора', dept: 'Продажи', pos: '', txt: '', why: '', state: 'Исправно' })); await as('store', (t) => startCheck(t, ALL)); const act = moveDoc(S.assets[a.id], S.assets[a.id].hist.at(-1)!);
  S.org.num = undefined; expect(oldNumbers()).toHaveLength(13); useDb(fireDb(fs('sysadmin'), () => USERS.sysadmin)); expect(await renumberAll(() => {})).toEqual([]); await pull();
  expect(oldNumbers()).toEqual([]); expect(A().map((x) => x.inv)).toEqual(Array.from({ length: 13 }, (_, i) => `NT-${i < 9 ? 'NB' : 'IT'}-${Y}-${String(i + 1).padStart(4, '0')}`));
  const x = S.assets[a.id]; expect(x.old).toMatchObject([{ inv: was }]); expect(x.holder).toBe('Каримова Нигора'); expect(findUnit(was)?.id).toBe(a.id);
  expect(moveDoc(x, x.hist.find((h) => h.a === ISSUE)!)).toBe(act); expect(act).toContain(b.inv);
  const c = Object.values(S.checks)[0]; expect(c.items[a.id].inv).toBe(was); await as('store', (t) => mark(t, c.id, { [a.id]: { st: 'ok' } })); expect(S.checks[c.id].items[a.id]).toMatchObject({ inv: x.inv, st: 'ok' });
  expect(await add('store', 'Ноутбук', 1, 'N')).toEqual([`NT-NB-${Y}-0014`]);
});
test('содержимое кода: ссылка, прежний адрес, просто номер, серийный номер, чужая ссылка', async () => {
  await add('store', 'Ноутбук'); const a = A()[0];
  for (const x of ['HTTPS://X.TEST/app/#a-' + a.inv, 'https://procurement.navtech.tj/assets/' + a.inv, 'https://x.test/assets/' + a.inv + '?from=1', ' ' + a.inv.toLowerCase() + ' ', a.sn]) expect(findUnit(x)?.id).toBe(a.id);
  for (const x of ['', 'https://evil.test/', 'WIFI:S:x;;', '#a-%E0%A4%A', 'NT']) expect(findUnit(x)).toBeUndefined(); expect(codeOf('https://x/#a-%41B')).toBe('AB');
});
test('место и заявка на ремонт: права, одна открытая заявка, закрывается передачей в ремонт', async () => {
  await add('store', 'Ноутбук', 2); const [a, b] = A(); await as('store', (t) => ops.setPlace(t, a.id, 'Кабинет 5')); expect(S.assets[a.id].hist.at(-1)).toMatchObject({ a: 'Смена места', txt: 'Склад IT → Кабинет 5' });
  await denied(as('viewer', (t) => ops.setPlace(t, a.id, 'X'))); await as('admin', async (t) => { t.put('staff', 's', { name: 'Каримова Нигора', mail: 'emp@test.tj' }); }); await give(a.id, 'Каримова Нигора', 'Продажи');
  await denied(as('emp', (t) => ops.askRepair(t, b.id, 'чужое'))); await as('emp', (t) => ops.askRepair(t, a.id, 'Не включается')); await expect(as('head', (t) => ops.askRepair(t, a.id, 'ещё'))).rejects.toThrow('уже есть'); const r = Object.values(S.repairs)[0]; expect(r).toMatchObject({ status: 'new', mail: 'emp@test.tj', holder: 'Каримова Нигора' });
  await denied(as('emp', (t) => ops.closeRepair(t, r.id, 'сам'))); await denied(as('viewer', (t) => ops.closeRepair(t, r.id, 'x')));
  await as('store', (t) => ops.move(t, [a.id], { a: MOVES[2], d: D, why: 'ремонт', txt: '', state: 'Неисправно' })); expect(S.repairs[r.id]).toMatchObject({ status: 'done', res: 'Передано в ремонт' });
  await as('it', (t) => ops.askRepair(t, b.id, 'Шумит')); const q = Object.values(S.repairs).find((x) => x.asset === b.id)!; await as('it', (t) => ops.closeRepair(t, q.id, 'Почищен')); await denied(as('it', async (t) => { t.put('repairs', q.id, { ...q, status: 'new' }); }));
});
test('сканирование: найдено, повтор, чужое, неизвестное; все виды расхождений и их исправление', async () => {
  await add('store', 'Ноутбук', 5, 'Кабинет 5'); await add('store', 'Монитор', 1, 'Кабинет 7'); const L = A(); expect(places()).toEqual(['Кабинет 5', 'Кабинет 7']); expect(inScope('место: Кабинет 5')).toHaveLength(5);
  const id = await as('store', (t) => startCheck(t, 'место: Кабинет 5')), c = () => S.checks[id]; expect(c().items[L[0].id].loc).toBe('Кабинет 5');
  expect(seen(c(), '#a-' + L[0].inv)).toMatchObject({ kind: 'new', k: L[0].id }); await as('it', (t) => mark(t, id, { [L[0].id]: { st: 'ok' } })); expect(seen(c(), L[0].inv).kind).toBe('again');
  const alien = seen(c(), L[5].inv); expect(alien).toMatchObject({ kind: 'alien', again: false }); for (let i = 0; i < 2; i++) await as('it', (t) => addExtra(t, id, (alien as any).txt, alien.k));
  const un = seen(c(), 'https://evil.test/<b>'); expect(un.kind).toBe('unknown'); await as('it', (t) => addExtra(t, id, (un as any).txt, un.k)); expect(c().extra).toHaveLength(2); expect(seen(c(), L[5].inv)).toMatchObject({ again: true });
  await expect(as('it', (t) => mark(t, id, { [L[1].id]: { st: 'place', who: 'Кабинет 5' } }))).rejects.toThrow('На месте');
  await as('it', (t) => mark(t, id, { [L[1].id]: { st: 'place', who: 'Кабинет 9' }, [L[2].id]: { st: 'dmg' }, [L[3].id]: { st: 'look' }, [L[4].id]: { st: 'no' } })); expect(sums(c())).toMatchObject({ ok: 1, place: 1, dmg: 1, look: 1, no: 1, left: 0, bad: 4 });
  await as('store', (t) => finishCheck(t, id, 'done')); const h = checkDoc(c()); for (const x of ['в другом месте: Кабинет 9', 'повреждено', 'нужна проверка', 'не найдено', 'Кабинет 7', 'evil.test/&lt;b&gt;']) expect(h).toContain(x);
  await as('store', (t) => settle(t, c(), L[1].id)); expect(S.assets[L[1].id].loc).toBe('Кабинет 9'); expect(settled(L[1].id, c().items[L[1].id])).toBe('место исправлено');
});
