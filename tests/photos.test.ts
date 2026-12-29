// Photos of the condition of a unit: who may add, see and remove them, and that papers of purchases stay closed.
import { doc, getDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, denied, env, fs, reset, start } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { dropPic, purge, restore, toTrash } from '../src/lib/trash';
import { ISSUE, MOVES } from '../src/lib/model';
import type { Photo } from '../src/lib/files';

beforeAll(() => start('demo-photos')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-24', shot = (n: number, len = 40): Photo[] => Array.from({ length: n }, (_, i) => ({ name: 'Фото ' + i + '.jpg', size: 30, b: 'A'.repeat(len) }));
const add = async (sns: string[], p: Photo[] = []) => { await as('store', (t) => ops.addAssets(t, { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', acc: D }, sns, p)); return Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? -1 : 1)); };
const part = (u: string, id: string) => getDoc(doc(fs(u), 'files/' + id + '/parts/0'));

test('фото при добавлении: снимок один на все единицы, удаляется с последней', async () => {
  const [a, b] = await add(['A1', 'B1'], shot(6, 300000)); expect(a.pics).toHaveLength(6); expect(b.pics!.map((p) => p.id)).toEqual(a.pics!.map((p) => p.id)); expect(a.pics![0]).toMatchObject({ by: 'store' });
  const id = a.pics![0].id; expect((await part('store', id)).data()!.b).toHaveLength(300000);
  await denied(as('store', (t) => dropPic(t, a.id, id, 'x'))); await as('admin', (t) => dropPic(t, a.id, id, 'x')); expect(S.assets[a.id].pics).toHaveLength(5); expect((await part('store', id)).exists()).toBe(true);
  await as('admin', (t) => toTrash(t, 'assets', b.id, 'x')); expect(S.assets[b.id]).toBeUndefined(); expect((await part('admin', id)).exists()).toBe(true);
  const pic = 'pic~' + id + '-' + a.id; await as('admin', (t) => purge(t, pic, 'x')); expect((await part('admin', id)).exists()).toBe(true); expect(S.trash[pic].doc).toBeUndefined();
  await as('admin', (t) => purge(t, 'assets~' + b.id, 'x'));
  expect((await part('admin', id)).exists()).toBe(false); expect((await part('admin', a.pics![1].id)).exists()).toBe(true);
  expect((await add(['C1'])).at(-1)!.pics).toBeUndefined(); await expect(add(['D1'], shot(7))).rejects.toThrow('Не больше 6');
});
test('состояние снимает и IT: держатель и статус прежние, запись в истории есть', async () => {
  const [a] = await add(['A1']); await as('store', (t) => ops.move(t, [a.id], { a: ISSUE, d: D, emp: 'Каримова Нигора', dept: 'Продажи', pos: '', txt: '', why: '', state: 'Исправно' }));
  await as('it', (t) => ops.addPics(t, a.id, shot(6, 300000), ' царапина ')); const x = S.assets[a.id];
  expect(x).toMatchObject({ holder: 'Каримова Нигора', status: S.assets[a.id].status }); expect(x.pics).toHaveLength(6); expect(x.pics![0]).toMatchObject({ by: 'it', txt: 'царапина' }); expect(x.hist.at(-1)).toMatchObject({ a: ops.PICS, txt: 'добавлено: 6. царапина' });
  for (const u of ['it', 'hr', 'store', 'viewer', 'admin']) expect((await part(u, x.pics![0].id)).exists()).toBe(true);
  for (const u of ['emp', 'head', 'head2']) await denied(part(u, x.pics![0].id));
  for (const u of ['hr', 'viewer', 'fin', 'buyer', 'head', 'emp']) { await denied(as(u, (t) => ops.addPics(t, a.id, shot(1)))); await denied(as(u, (t) => dropPic(t, a.id, x.pics![0].id, 'x'))); }
  const id = x.pics![0].id, drop = (u: string) => as(u, (t) => dropPic(t, a.id, id, 'x')); await denied(drop('it')); await drop('admin'); expect(S.assets[a.id].pics).toHaveLength(5); await expect(drop('admin')).rejects.toThrow('уже удалено');
  await as('admin', (t) => restore(t, 'pic~' + id + '-' + a.id)); expect(S.assets[a.id].pics).toHaveLength(6); await drop('admin'); await as('admin', (t) => purge(t, 'pic~' + id + '-' + a.id, 'x')); await denied(part('it', id)); expect((await part('store', id)).exists()).toBe(false);
});
test('документы закупок: IT не видит и не добавляет, удалить не может никто', async () => {
  await as('buyer', async (t) => { t.put('files', 'f1', { name: 'КП.pdf', parts: 1, ref: 'p1' }); t.put('files/f1/parts', '0', { b: 'AAAA' }); });
  await denied(part('it', 'f1')); await denied(as('it', async (t) => { t.put('files', 'f2', { name: 'x', parts: 1, ref: 'p1' }); t.put('files/f2/parts', '0', { b: 'A' }); })); await denied(as('it', async (t) => { t.put('files/f1/parts', '1', { b: 'A' }); }));
  for (const u of ['admin', 'sysadmin', 'store', 'it', 'buyer']) { await denied(as(u, async (t) => { t.del('files', 'f1'); })); await denied(as(u, async (t) => { t.del('files/f1/parts', '0'); })); }
});
test('предел снимков и списанное', async () => {
  const [a] = await add(['A1']); for (let i = 0; i < 5; i++) await as('it', (t) => ops.addPics(t, a.id, shot(6))); await expect(as('it', (t) => ops.addPics(t, a.id, shot(1)))).rejects.toThrow('не больше 30');
  await as('store', (t) => ops.move(t, [a.id], { a: MOVES[4], d: D, why: 'сломан' })); await expect(as('store', (t) => ops.addPics(t, a.id, shot(1)))).rejects.toThrow('списано'); expect(S.assets[a.id].pics).toHaveLength(30);
});
