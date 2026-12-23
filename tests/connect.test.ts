// A slow first connection: the database answers from the empty cache, and the real answer comes later.
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { env, fs, raw, reset, start, USERS } from './env';
import { listen } from '../src/lib/firebase';
import { S } from '../src/lib/store';

beforeAll(() => start('demo-connect')); afterAll(() => env.cleanup()); beforeEach(reset);
const till = async (f: () => boolean, ms: number) => { for (const t = Date.now(); !f() && Date.now() - t < ms;) await new Promise((r) => setTimeout(r, 50)); return f(); };

test('связь появилась не сразу: пустые разделы не держат приложение на «Нет связи с базой»', async () => {
  await raw(async (set) => { await set('staff/p1', { name: 'Каримова Нигора', dept: 'Продажи' }); });
  const db = fs('admin') as any, me = { email: USERS.admin.email, name: 'x', role: 'admin', dept: '' };
  S.me = me; S.ready = false; await disableNetwork(db); listen(db, '', me);
  await new Promise((r) => setTimeout(r, 700)); expect(S.ready).toBe(false);
  await enableNetwork(db); expect(await till(() => S.ready, 8000)).toBe(true);
  expect(S.mode).toContain('изменения видят все'); expect(Object.keys(S.staff)).toEqual(['p1']); expect(Object.keys(S.reqs)).toEqual([]);
}, 20000);
