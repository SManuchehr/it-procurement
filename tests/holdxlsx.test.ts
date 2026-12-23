// The Excel list of equipment by person: who is in it, in which order, and that the file opens.
import { readFileSync, writeFileSync } from 'node:fs';
import PizZip from 'pizzip';
import { expect, test } from 'vitest';
import { S } from '../src/lib/store';
import { holdRows, holdXlsx, NOBODY } from '../src/lib/holdxlsx';
import type { Asset } from '../src/lib/model';

const U = (inv: string, x: Partial<Asset>) => ({ id: inv, inv, name: '', type: 'Ноутбук', vendor: 'HP', model: 'X', sn: '', holder: '', pos: '', dept: '', status: 'Свободно', ...x }) as unknown as Asset;
const L = [U('NT-3', {}), U('NT-10', { holder: 'Яров', status: 'Выдано', since: '2026-12-01' }), U('NT-2', { holder: 'Яров', status: 'В ремонте', pos: 'Юрист', dept: 'Право' }), U('NT-4', { holder: 'Алиев', status: 'В эксплуатации', sn: '00123', model: 'A & <B>' }), U('NT-5', { status: 'Списано' }), U('NT-6', { sample: true } as Partial<Asset>)];

test('сотрудник в каждой строке, свободное в конце, списанного и примеров нет', () => {
  S.staff = { s1: { id: 's1', name: 'Алиев', pos: 'Инженер', dept: 'IT' } };
  const R = holdRows(L);
  expect(R.map((r) => [r[0], r[1], r[4]].join(' '))).toEqual(['1 Алиев NT-4', '2 Яров NT-2', '3 Яров NT-10', `4 ${NOBODY} NT-3`]);
  expect(R[0].slice(2, 4)).toEqual(['Инженер', 'IT']); expect(R[1].slice(2, 4)).toEqual(['Юрист', 'Право']);
});
test('файл: серийный номер остаётся текстом, дата — датой, фильтр на всю таблицу', async () => {
  const z = new PizZip(await holdXlsx(L).arrayBuffer()), x = z.file('xl/worksheets/sheet1.xml')!.asText();
  expect(x).toContain('>00123</t>'); expect(x).toContain('A &amp; &lt;B&gt;'); expect(x).toContain('<v>46357</v>'); expect(x).toContain('<autoFilter ref="A1:M5"/>');
});
// Check on a backup copy by hand: HOLD_FROM=copy.json HOLD_TO=file.xlsx npx vitest run tests/holdxlsx.test.ts
test.runIf(process.env.HOLD_FROM)('выгрузка из резервной копии', async () => {
  const b = JSON.parse(readFileSync(process.env.HOLD_FROM!, 'utf8')); S.staff = b.staff;
  writeFileSync(process.env.HOLD_TO!, Buffer.from(await holdXlsx(Object.values(b.assets)).arrayBuffer()));
});
