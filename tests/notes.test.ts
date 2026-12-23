// What HR writes in plain words has to change the set of the grade the way a person would understand it.
import { beforeAll, expect, it, test } from 'vitest';
import { S } from '../src/lib/store';
import { fit, grades0, parseSpec } from '../src/lib/grades';
import { planFor } from '../src/lib/notes';

beforeAll(() => { S.grades = grades0(); });
const of = (note: string, g = 'G3') => planFor(g, note), mon = (note: string, g = 'G3') => of(note, g).lines.filter((l) => l.type === 'Монитор');
const types = (note: string, g = 'G3') => of(note, g).lines.map((l) => l.type);

it('монитор: размер меняется в любой обычной формулировке', () => {
  for (const n of ['монитор 27 не подходит, заменить на 32', 'Монитор 32 вместо 27', 'вместо монитора 27 нужен 32', 'Нужен монитор 32"', 'монитор 27 не подходит по его работе, нужно заменить на 32', 'Монитор 27″ заменить на 32″', 'экран 27 маловат, нужен 32 дюйма', '27 монитор поменять на 32', 'сотрудник подходит по грейду 3, но там монитор 27 который не подходит по его работе, нужно заменить на 32', 'заменить монитор 27 на 32', 'монитор 27 не нужен, нужен 32', 'монитор на 32 дюйма']) {
    const p = of(n), m = mon(n); expect(m.map((l) => [l.spec, l.min?.inch]), n).toEqual([['32″ IPS, QHD', 31.5]]); expect(p.rest, n).toEqual([]); expect(p.lines.length, n).toBe(4); expect(m[0].note, n).toBe('экран 32″ вместо 27″');
  }
});
it('убрать, добавить, количество', () => {
  expect(types('Без док-станции')).toEqual(['Ноутбук', 'Монитор', 'Клавиатура и мышь']);
  expect(types('гарнитура не нужна', 'G2')).toEqual(['Ноутбук', 'Монитор', 'Клавиатура и мышь']);
  expect(types('Монитор не нужен')).not.toContain('Монитор');
  expect(types('нужна гарнитура')).toContain('Гарнитура');
  expect(mon('два монитора').length).toBe(2); expect(mon('нужно 2 монитора 32').map((l) => l.min?.inch)).toEqual([31.5, 31.5]);
  expect(mon('второй монитор 24').map((l) => l.min?.inch)).toEqual([26.5, 23.5]);
});
it('память, диск, процессор и замена типа', () => {
  const nb = (n: string) => of(n).lines.find((l) => l.type === 'Ноутбук')!;
  expect(nb('ОЗУ 32 ГБ').min).toMatchObject({ ram: 32, ssd: 512, cpu: 7 }); expect(nb('ОЗУ 32 ГБ').spec).toContain('32 ГБ ОЗУ');
  expect(nb('ноутбук 32 гб и ssd 1 тб').min).toMatchObject({ ram: 32, ssd: 1000 }); expect(nb('ноутбук i9').min).toMatchObject({ cpu: 9 });
  expect(types('вместо ноутбука системный блок')[0]).toBe('Системный блок'); expect(types('ноутбук заменить на моноблок')[0]).toBe('Моноблок');
  const b = of('монитор 32, ноутбук 32 ГБ, без док-станции'); expect(b.lines.map((l) => l.type)).toEqual(['Ноутбук', 'Монитор', 'Клавиатура и мышь']); expect(b.lines[0].min?.ram).toBe(32); expect(b.lines[1].min?.inch).toBe(31.5);
});
it('непонятое не теряется и ничего не меняет', () => {
  const p = of('Работает удалённо 3 дня в неделю. Аллергия на никель'); expect(p.rest.length).toBe(2); expect(p.done).toEqual([]); expect(p.lines.length).toBe(4);
  expect(of('').rest).toEqual([]); expect(of('монитор с поворотной подставкой').rest.length).toBe(1);
  expect(mon('монитор 32')[0].price).toBeUndefined();
});

test('процессор: Core, Core Ultra и Ryzen одного класса равны, новые обозначения понятны', () => {
  const cpu = (s: string) => parseSpec(s).cpu;
  for (const [s, n] of [['Core i5-1335U 16GB', 5], ['Core Ultra 5 225U/16GB/512GB', 5], ['CPU Ultra 7 256V/16GB/1TB', 7], ['Intel Core Ultra X7 358H, 32 ГБ', 7], ['Core 7 150U', 7], ['U7-255H 32GB', 7], ['Ryzen AI 7 350 32GB 1TB', 7], ['Ryzen AI 9 HX 370', 9], ['Ryzen 7 PRO 8840U', 7], ['Apple M5 Pro 24GB', 0]] as [string, number][]) expect(cpu(s), s).toBe(n);
  const it = { type: 'Ноутбук', min: { cpu: 7, ram: 32 } };
  expect(fit(it, { type: 'Ноутбук', params: 'Core Ultra 7 255H, 32 ГБ' }).ok).toBe(true); expect(fit(it, { type: 'Ноутбук', params: 'Core Ultra 5 225H, 32 ГБ' }).ok).toBe(false);
});
