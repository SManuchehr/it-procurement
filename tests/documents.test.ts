// The list of documents, the sheet of a person and the PDF, on the training example without a server.
import { beforeAll, expect, test } from 'vitest';
import { attachMemory, S } from '../src/lib/store';
import { loadSample } from '../src/lib/sample';
import { allDocs, findDocs, holdDoc, leaveDoc } from '../src/lib/doclist';
import { parse, pdfContent } from '../src/lib/pdf';
import { bundle, mailto } from '../src/lib/send';
import * as ops from '../src/lib/ops';
import { runNow } from '../src/lib/store';
import { FREE, ISSUE, MOVES } from '../src/lib/model';

const D = '2026-12-29';
beforeAll(async () => {
  attachMemory(new Map()); await loadSample();
  await runNow((t) => ops.addAssets(t, { type: 'Монитор', vendor: 'HP', model: 'S5', cost: '777', cur: 'TJS', acc: D }, ['Z1', 'Z2']));
  const L = Object.values(S.assets).filter((a) => a.status === FREE && a.sn.startsWith('Z')).map((a) => a.id);
  await runNow((t) => ops.move(t, L, { a: ISSUE, d: D, emp: 'Ғафуров <Ҳасан>', dept: 'Склад', pos: '', txt: '', why: '', state: 'Исправно' }));
  await runNow((t) => ops.move(t, [L[0]], { a: MOVES[0], d: D, txt: '', why: 'Замена', state: 'Исправно' }));
});

test('список: все виды, ключи не повторяются, один акт на несколько единиц, каждый документ собирается', () => {
  const L = allDocs(); expect(new Set(L.map((x) => x.k)).size).toBe(L.length);
  for (const k of ['person', 'req', 'pur', 'move'] as const) expect(findDocs(L, k, '').length, k).toBeGreaterThan(0);
  expect(L.filter((x) => x.kind === 'move' && x.sub.startsWith('Ғафуров') && x.t === 'Акт приёма-передачи оборудования')).toHaveLength(1);
  for (const x of L) { const h = x.html(); expect(h, x.t).toContain('</h3>'); expect(h, x.t).not.toMatch(/undefined|NaN|\[object/); expect(pdfContent([h]).length).toBeGreaterThan(2); }
  expect(findDocs(L, 'all', 'гафуров ведомость')).toHaveLength(1);
});
test('ведомость: только то, что числится сейчас, без цены и без выдуманного номера', () => {
  const h = holdDoc('Ғафуров <Ҳасан>'); expect(h.match(/Монитор/g)).toHaveLength(1); expect(h).toContain('&lt;Ҳасан&gt;'); expect(h).not.toMatch(/>\s*777|Стоимость/); expect(h).not.toContain('№ от');
  expect(leaveDoc('Ғафуров <Ҳасан>', D)).toContain('Необходимо сдать'); expect(leaveDoc('Никто Совсем', D)).toContain('не числится');
});
test('роли: без доступа к закупкам их документов нет, сотрудник видит только свои акты', () => {
  const was = S.me;
  try {
    S.me = { email: 'i@t.tj', name: 'IT', role: 'it', dept: '' }; expect(allDocs().some((x) => x.kind === 'pur')).toBe(false); expect(allDocs().some((x) => x.kind === 'req')).toBe(true);
    S.me = { email: 'e@t.tj', name: 'Кто-то Другой', role: 'emp', dept: '' }; expect(allDocs().filter((x) => x.kind === 'move')).toHaveLength(0);
  } finally { S.me = was; }
});
test('PDF: знаки, жирный, объединённые ячейки, новая страница у каждого документа, широкая таблица мельче', () => {
  const t = parse('<p class="b">А &amp; &lt;Б&gt; &#39;✔</p>'); expect((t.kids[0] as any).kids).toEqual(["А & <Б> '√"]);
  const c = pdfContent(['<h3>Раз</h3><table><tr><th>A</th><th>B</th></tr><tr><td colspan="2" class="b">Итого</td></tr></table>', '<h3>Два</h3><p>x<br>y <b>z</b></p><div>правка</div>']);
  expect(c.map((x) => x.pageBreak)).toEqual([undefined, undefined, 'before', undefined, undefined]);
  expect(c[1].table.headerRows).toBe(1); expect(c[1].table.body[1]).toHaveLength(2); expect(c[1].table.body[1][0]).toMatchObject({ colSpan: 2, bold: true });
  expect(c[3].text).toEqual([{ text: 'x', bold: false }, '\n', { text: 'y ', bold: false }, { text: 'z', bold: true }]); expect(c[4].text[0].text).toBe('правка');
  const wide = pdfContent(['<table><tr>' + '<td>ДлинноеСловоБезПробелов</td>'.repeat(8) + '</tr></table>'])[0]; expect(wide.fontSize).toBeLessThan(11); expect(pdfContent([holdDoc('Ғафуров <Ҳасан>')])[5].table.body[1][1].noWrap).toBe(true);
  expect(pdfContent(['<p>a</p><p style="page-break-before:always">&nbsp;</p><p>b</p>'])[1].pageBreak).toBe('before');
});
test('имя файла и письмо', () => {
  expect(bundle([{ t: 'Акт', no: 'А/1' }])).toBe('Акт_А-1'); expect(bundle([{ t: 'Акт', no: '1' }, { t: 'Акт', no: '2' }])).toMatch(/^Акт_2_шт_/); expect(bundle([{ t: 'Акт', no: '1' }, { t: 'Заявка', no: '2' }])).toMatch(/^Документы_2/);
  expect(mailto('a@b.tj', 'Акт № 1', 'x & y\nz')).toBe('mailto:a@b.tj?subject=' + encodeURIComponent('Акт № 1') + '&body=x%20%26%20y%0D%0Az');
});
