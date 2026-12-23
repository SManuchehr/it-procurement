// Filling the register from Excel and by phone: what a file would change, and that writing it passes the published rules.
import PizZip from 'pizzip';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { as, denied, env, reset, start } from './env';
import { S } from '../src/lib/store';
import * as ops from '../src/lib/ops';
import { csvGrid } from '../src/lib/kp';
import { checkSheet, newPlaces, sheetRows, sheetXlsx } from '../src/lib/sheet';

beforeAll(() => start('demo-sheet')); afterAll(() => env.cleanup()); beforeEach(reset);
const D = '2026-12-24', V = { type: 'Ноутбук', vendor: 'HP', model: 'ProBook', loc: 'Регус', acc: '', cost: '', cur: '' };
const add = async (n: number, v: object = V) => { await as('store', (t) => ops.addUnits(t, Array.from({ length: n }, () => ({ ...v })))); return Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? -1 : 1)); };
const HEAD = ['Инв. номер', 'Пользователь', 'Тип', 'Модель', 'Серийный номер', 'Место', 'Состояние', 'Принято на учёт', 'Гарантия до', 'Стоимость', 'Валюта'];
const plan = (...R: string[][]) => { S.me = { ...S.me!, role: 'store' } as typeof S.me; return checkSheet(sheetRows([['Реестр'], HEAD, ...R])); };

test('пустое не стирает, прежнее показано, ошибки не проходят', async () => {
  const [a, b, c] = await add(3); await as('store', (t) => ops.fillAssets(t, [{ id: c.id, v: { sn: 'ZZ9', acc: D }, was: {} }]));
  const P = plan([a.inv, 'кто угодно', '', '', '00123', 'каб. 5', 'б/у', '', '46357', '1 250,50', ''], [b.inv, '', 'Ноутбук', 'ProBook', '', '', '', '', '', '', ''], [c.inv, '', '', 'EliteBook', 'zz9', '', '', '24.12.2026', '', '', '']);
  expect(P.map((p) => p.st)).toEqual(['fill', 'same', 'fill']);
  expect(P[0].v).toEqual({ sn: '00123', loc: 'каб. 5', cond: 'Used', war: '2026-12-01', cost: '1250.5', cur: S.org.cur }); expect(P[0].over).toEqual(['cond', 'loc'].sort((x) => (x === 'cond' ? -1 : 1)));
  expect(P[2].v).toEqual({ model: 'EliteBook', sn: 'zz9' }); expect(newPlaces(P)).toEqual(['каб. 5']);
  const bad = (x: Record<number, string>) => { const r = Array(11).fill(''); for (const [i, v] of Object.entries(x)) r[+i] = v; return plan(r)[0]; };
  for (const [x, why] of [[{ 0: 'NT-0' }, 'нет в реестре'], [{ 0: a.inv, 4: 'ZZ9' }, 'уже есть в реестре'], [{ 0: a.inv, 4: '1.23E+14' }, 'Excel испортил'], [{ 0: a.inv, 8: '31.02.2027' }, 'дата'], [{ 0: a.inv, 9: 'много' }, 'стоимость'], [{ 0: a.inv, 6: 'так себе' }, 'Состояние'], [{ 0: c.inv, 7: '01.01.2025' }, 'не меняется'], [{ 3: 'X' }, 'тип']] as [Record<number, string>, string][]) { const p = bad(x); expect([p.st, p.why]).toEqual(['bad', expect.stringContaining(why)]); }
  const twice = plan([a.inv, '', '', '', 'Q1'], [b.inv, '', '', '', 'q1'], [a.inv]); expect(twice.map((p) => p.st)).toEqual(['fill', 'bad', 'bad']);
  expect(plan(['', '', 'Мышь', 'M1'], ['', '', 'Мышь', 'M1', 'б/н'], ['', '', 'Мышь', 'M1', 'б/н']).map((p) => p.st)).toEqual(['new', 'new', 'new']);
});

test('двадцать карточек и двадцать новых за раз проходят правила, цена остаётся отдельно', async () => {
  const L = await add(20); const P = plan(...L.map((a, i) => [a.inv, '', '', 'G' + i, 'SN' + i, 'каб. 1', '', D, '2028-01-01', '900', 'USD']));
  await as('store', (t) => ops.fillAssets(t, P.map((p) => ({ id: p.a!.id, v: p.v, was: p.was })), 'Данные из Excel'));
  const a = S.assets[L[7].id]; expect(a).toMatchObject({ sn: 'SN7', loc: 'каб. 1', acc: D, war: '2028-01-01', cost: '900', cur: 'USD', name: 'Ноутбук HP G7', status: 'Свободно' });
  expect(a.hist.map((h) => h.a)).toEqual(['Постановка на учёт', 'Смена места', 'Исправление данных']); expect(JSON.stringify(a.hist)).not.toContain('900');
  expect((await add(20)).length).toBe(40); expect(new Set(Object.values(S.assets).map((x) => x.inv)).size).toBe(40);
});

test('чужая правка не затирается, без права склада нельзя', async () => {
  const [a] = await add(1); const f = { id: a.id, v: { sn: 'A1' }, was: { sn: '' } };
  await as('store', (t) => ops.fillAssets(t, [f])); await expect(as('store', (t) => ops.fillAssets(t, [{ ...f, v: { sn: 'B2' } }]))).rejects.toThrow('только что изменили');
  for (const u of ['hr', 'viewer']) await denied(as(u, (t) => ops.fillAssets(t, [{ id: a.id, v: { sn: 'B2' }, was: { sn: 'A1' } }])));
  await expect(as('store', (t) => ops.fillAssets(t, [{ id: a.id, v: { sn: 'a1' }, was: { sn: 'A1' } }]))).resolves.toBeUndefined();
});

test('файл: серийный номер текстом, пустое выделено; CSV с кавычками', async () => {
  await add(1); plan(); const x = new PizZip(await sheetXlsx(Object.values(S.assets)).arrayBuffer()).file('xl/worksheets/sheet1.xml')!.asText();
  expect(x).toContain('Серийный номер'); expect(x).toMatch(/<c r="F2" s="6"\/>/); expect(x).toContain('Стоимость');
  expect(csvGrid('a;"b;""c""\r\nd";e\r\n1;2″;3')).toEqual([['a', 'b;"c"\r\nd', 'e'], ['1', '2″', '3']]);
});
