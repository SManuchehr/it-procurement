import { expect, test } from 'vitest';
import { byDept, fleet, flow, holders, place, scale, worth } from '../src/lib/dash';
import { BAD, FIX, FREE, ISSUE, OFF, OUT, RES, USE, type Asset } from '../src/lib/model';
const a = (type: string, status: string, x: Partial<Asset> = {}) => ({ id: type + status + Math.random(), inv: 'X', type, vendor: '', model: '', params: '', cond: '', sn: '', status, holder: '', pos: '', dept: '', hist: [], ...x }) as Asset;
test('сводка: каждая единица учтена один раз, списанное не считается, непроверенное не свободно', () => {
  const A = [a('Ноутбук', USE, { holder: 'А', dept: 'IT' }), a('Ноутбук', OUT, { holder: 'А', dept: 'IT' }), a('Ноутбук', FREE), a('Ноутбук', FREE, { chk: true }), a('Монитор', RES), a('Монитор', FIX, { holder: 'Б' }), a('', BAD), a('Монитор', OFF), a('Мышь', USE, { holder: 'В' })];
  const F = fleet(A); expect(F.n).toBe(8); expect(F.by).toEqual({ use: 3, free: 1, res: 1, fix: 3 }); expect(F.types.reduce((s, t) => s + t.n, 0)).toBe(8); expect(F.types[0]).toMatchObject({ type: 'Ноутбук', n: 4 });
  expect(place(A[7])).toBe(''); expect(byDept(A)).toEqual([['IT', 2], ['', 1]]); expect(holders(A)).toBe(3); expect(fleet([])).toMatchObject({ n: 0, types: [] });
});
test('движение: 12 месяцев подряд через границу года, чужие месяцы и операции не попадают', () => {
  const A = [a('Мышь', USE, { hist: [{ d: '2026-02-01', a: 'Постановка на учёт' }, { d: '2026-02-28', a: ISSUE }, { d: '2025-02-28', a: ISSUE }, { d: '2026-01-31', a: 'Возврат на склад' }, { d: '2026-02-10', a: 'Смена инвентарного номера' }, { d: '2025-03-01', a: 'Закрепление' }] })];
  const L = flow(A, 12, '2026-02-28'); expect(L).toHaveLength(12); expect(L[0]).toEqual({ m: '2025-03', in: 0, out: 1, back: 0 }); expect(L[9].m).toBe('2025-12'); expect(L[10].back).toBe(1); expect(L[11]).toEqual({ m: '2026-02', in: 1, out: 1, back: 0 });
  expect(flow([], 12, '2026-03-31').map((x) => x.m).at(-1)).toBe('2026-03');
});
test('стоимость и шкала', () => {
  expect(worth([a('М', USE, { cost: '100', cur: 'TJS' }), a('М', USE), a('М', OFF, { cost: 50 }), a('М', FREE, { cost: 9, cur: 'EUR' })], 'TJS')).toEqual({ sum: 100, blank: 2 });
  for (const n of [1, 2, 3, 7, 38, 84, 999]) { const T = scale(n); expect(T[0]).toBe(0); expect(T.at(-1)!).toBeGreaterThanOrEqual(n); expect(T.length).toBeLessThanOrEqual(6); expect(T.every(Number.isInteger)).toBe(true); }
});
