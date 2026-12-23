// The Excel file of HR: which rows go by themselves, which wait for a person, and what the template contains.
import { beforeEach, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { S } from '../src/lib/store';
import { grades0, suggest } from '../src/lib/grades';
import { hrTemplate } from '../src/lib/hrfile';
import { checkRows, hrRows } from '../src/lib/hrrows';

const H = ['№', 'ФИО', 'Должность', 'Подразделение', 'Приказ', 'Дата', 'Дата выхода', 'Грейд'];
beforeEach(() => { S.grades = grades0(); S.posGrade = { 'бухгалтер': 'G3', 'менеджер по продажам': 'G2' }; S.staff = {}; S.reqs = {}; S.dict.positions = ['Бухгалтер', 'Менеджер по продажам', 'Курьер']; S.dict.depts = ['Бухгалтерия', 'Отдел продаж']; });
const one = (...r: string[]) => { const c = checkRows(hrRows([H, r]))[0]; return [c.st, c.f.grade, c.why]; };

it('грейд выбирается по должности', () => { expect(suggest({ pos: 'БУХГАЛТЕР' })?.g.id).toBe('G3'); expect(suggest({ pos: 'Курьер' })).toBeNull(); expect(one('1', 'Иванов Иван', 'Бухгалтер', 'Бухгалтерия', '7', '46000', '46500', '')).toEqual(['new', 'G3', '']); });
it('даты Excel и обычные, грейд в разных записях, заголовок не на первой строке', () => {
  const R = hrRows([['ООО'], [], H, ['1', 'Иванов  Иван', 'Бухгалтер', 'Бухгалтерия', '7', '20.01.2027', '46419', '3']]); expect(R).toHaveLength(1); expect(R[0]).toMatchObject({ row: 4, emp: 'Иванов Иван', orderDate: '2027-01-20', due: '2027-02-01' });
  for (const g of ['G3', '3', 'g3', 'G3 Специалист', 'грейд 3', '#N/A']) expect(one('1', 'Иванов Иван', 'Бухгалтер', 'Бухгалтерия', '7', '', '01.02.2027', g).slice(0, 2), g).toEqual(['new', 'G3']);
});
it('неполное не отправляется, сомнительное ждёт человека', () => {
  const st = (...r: string[]) => one(...r)[0], ok = ['1', 'Иванов Иван', 'Бухгалтер', 'Бухгалтерия', '7', '', '01.02.2027', ''], but = (i: number, v: string) => ok.map((x, j) => (j === i ? v : x));
  expect(st(...but(1, 'Иванов'))).toBe('bad'); expect(st(...but(1, ''))).toBe('bad'); expect(st(...but(2, ''))).toBe('bad'); expect(st(...but(3, ''))).toBe('bad'); expect(st(...but(6, ''))).toBe('bad'); expect(st(...but(6, 'скоро'))).toBe('bad'); expect(st(...but(7, 'G9'))).toBe('bad'); expect(st(...but(2, 'Курьер'))).toBe('bad');
  expect(st(...but(6, '01.02.2020'))).toBe('ask'); expect(st(...but(7, 'G2'))).toBe('ask'); expect(one(...but(2, 'Юрист').map((x, i) => (i === 7 ? 'G2' : x)))[2]).toContain('Новая должность');
  S.staff = { a: { id: 'a', name: 'Иванов Иван', pos: 'Бухгалтер' } }; expect(st(...ok)).toBe('ask');
  expect(checkRows(hrRows([H, ok, ok])).map((c) => c.st)).toEqual(['ask', 'bad']); expect(hrRows([H, ['1', '', '', '', '', '', '', ''], []])).toEqual([]);
  expect(() => hrRows([['a', 'b']])).toThrow('ФИО');
});
it('шаблон собирается', async () => { const b = await hrTemplate().arrayBuffer(); expect(b.byteLength).toBeGreaterThan(3000); if (process.env.HR_OUT) writeFileSync(process.env.HR_OUT, Buffer.from(b)); });
