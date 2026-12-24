// What is taken from the sticker of a manufacturer, with the mistakes text recognition usually makes.
import { expect, test } from 'vitest';
import { readSticker, serialOf } from '../src/lib/sticker';
import { VENDORS } from '../src/lib/model';

const K = [{ type: 'Монитор', vendor: 'HP', model: 'S5 532SF', params: '32″ FHD' }, { type: 'Ноутбук', vendor: 'HP', model: 'ProBook 460 G11', params: 'Ultra 5/16GB' }, { type: 'Ноутбук', vendor: 'HP', model: 'ProBook 460 G11', params: 'Ultra 7/32GB' }, { type: 'Мышь', vendor: 'HP', model: 'Мышь', params: '' }];
const read = (t: string, c: string[] = []) => readSticker(t, c, K, VENDORS);

test('из нескольких штрихкодов серийный номер выбран по подписи S/N, даже если текст прочитан с ошибкой', () => {
  expect(read('HP Notebook\nProdID: 9G2A1ES\nS/N: 5CGO1Z3ABC', ['9G2A1ES', '5CG01Z3ABC']).sns).toEqual(['5CG01Z3ABC', '9G2A1ES']);
  expect(read('S/N: PF3XK21A', ['21A5E0']).sns).toEqual(['PF3XK21A', '21A5E0']);
  expect(read('', ['AAA111', 'https://hp.com/x', 'NT-NB-2026-0001', 'S/N: BBB222']).sns).toEqual(['AAA111', 'BBB222']);
});
test('без штрихкода номер берётся из текста, слова вместо номера не проходят', () => {
  expect(read('Serial Number: PF3XK21A')).toMatchObject({ sns: ['PF3XK21A'], guess: true }); expect(read('S/N: PF3XK21A', ['PF3XK21A']).guess).toBeUndefined(); expect(read('SN: CN0ABC1234').sns).toEqual(['CN0ABC1234']); expect(read('S/N LABEL HERE').sns).toEqual([]); expect(read('CLASS 1 LASER PRODUCT').sns).toEqual([]);
});
test('модель из реестра узнаётся: тип и производитель верны, спорные параметры не подставляются', () => {
  expect(read('hp S5 532 SF monitor')).toMatchObject({ type: 'Монитор', vendor: 'HP', model: 'S5 532SF', params: '32″ FHD' });
  const x = read('HP ProBook 460 G11\nMouse'); expect(x).toMatchObject({ type: 'Ноутбук', model: 'ProBook 460 G11' }); expect(x.params).toBeUndefined();
});
test('новая модель: производитель, модель без лишнего хвоста, тип', () => {
  expect(read('Lenovo ThinkPad\nModel Name: Lenovo T14 Gen 5 S/N PF3XK21A\nInput 20V')).toMatchObject({ type: 'Ноутбук', vendor: 'Lenovo', model: 'T14 Gen 5', sns: ['PF3XK21A'] });
  expect(read('Canon Inc.\nLaserJet printer')).toMatchObject({ vendor: 'Canon', type: 'Принтер' }); expect(read('Asustek chlorine')).toEqual({ sns: [] });
  expect(serialOf('S/N: ABC123')).toBe('ABC123'); expect(serialOf('два слова')).toBe('');
});
