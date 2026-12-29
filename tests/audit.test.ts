import { expect, test } from 'vitest';
import { diff } from '../src/lib/audit';
test('было и стало: длинные списки и тексты не теряют изменение, секреты и служебное не пишутся', () => {
  const L = Array.from({ length: 80 }, (_, i) => 'Должность номер ' + i), s = 'x'.repeat(500);
  expect(diff({ positions: L }, { positions: [...L, 'Юрист'] })).toEqual({ b: {}, a: { должности: 'Юрист' } });
  expect(diff({ positions: L }, { positions: L.slice(1) })).toEqual({ b: { должности: 'Должность номер 0' }, a: {} });
  expect(diff({ depts: ['a', 'b'] }, { depts: ['b', 'a'] }).a).toEqual({ подразделения: 'другой порядок' });
  const t = diff({ note: s + 'было' }, { note: s + 'стало' }); expect(t.b.примечание).toContain('было'); expect(t.a.примечание).toContain('стало'); expect(t.a.примечание.length).toBeLessThan(250);
  expect(diff({ name: 'a', rev: 1, password: 'q' }, { name: 'a', rev: 2, password: 'w', apiToken: 'z', b64: 'AA' })).toEqual({ b: {}, a: {} });
  expect(diff({ lines: [{ type: 'Мышь', st: 'Проверка' }] }, { lines: [{ type: 'Мышь', st: 'Закупка' }] })).toEqual({ b: { 'позиция · 1 Мышь · статус': 'Проверка' }, a: { 'позиция · 1 Мышь · статус': 'Закупка' } });
});
