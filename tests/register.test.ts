import { expect, test } from 'vitest';
import { choices, NONE, NOPICKS, picked, sorted } from '../src/lib/register';
import type { Asset } from '../src/lib/model';

const U = (inv: string, x: Partial<Asset>) => ({ id: inv, inv, name: '', type: 'Ноутбук', vendor: 'HP', holder: '', dept: '', cost: '', cur: 'TJS', war: '', ...x }) as unknown as Asset;
const L = [U('NT-2', { holder: 'Яров', dept: 'IT', cost: '900', war: '2027-05-01' }), U('NT-10', { type: 'Монитор', vendor: 'Dell', holder: 'алиев', dept: 'IT', cost: '10000' }), U('NT-1', { type: '', name: 'Монитор', vendor: 'HP', war: '2026-05-01' }), U('NT-3', { cost: '50', cur: 'USD' })];
const inv = (A: Asset[]) => A.map((a) => a.inv).join();

test('фильтры складываются; счётчик учитывает остальные фильтры; пустые значения отдельно', () => {
  const p = { ...NOPICKS, type: 'Монитор' };
  expect(inv(L.filter((a) => picked(a, p)))).toBe('NT-10,NT-1'); expect(inv(L.filter((a) => picked(a, { ...p, holder: NONE })))).toBe('NT-1');
  expect(choices(L, p, 'vendor')).toEqual([['Dell', 1], ['HP', 1]]); expect(choices(L, p, 'type')).toEqual([['Монитор', 2], ['Ноутбук', 2]]);
  expect(choices(L, NOPICKS, 'holder')).toEqual([['алиев', 1], ['Яров', 1], [NONE, 2]]); expect(choices(L, { ...p, vendor: 'Asus' }, 'vendor')).toContainEqual(['Asus', 0]);
});
test('порядок: числа в номерах, пустые в конце в обе стороны, суммы как числа и по валютам', () => {
  expect(inv(sorted(L, { k: 'inv', down: false }))).toBe('NT-1,NT-2,NT-3,NT-10'); expect(inv(sorted(L, { k: 'inv', down: true }))).toBe('NT-10,NT-3,NT-2,NT-1');
  expect(inv(sorted(L, { k: 'holder', down: false }))).toBe('NT-10,NT-2,NT-1,NT-3'); expect(inv(sorted(L, { k: 'holder', down: true }))).toBe('NT-2,NT-10,NT-1,NT-3');
  expect(inv(sorted(L, { k: 'war', down: false }))).toBe('NT-1,NT-2,NT-3,NT-10'); expect(inv(sorted(L, { k: 'cost', down: true }))).toBe('NT-10,NT-2,NT-3,NT-1');
});
