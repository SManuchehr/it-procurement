// Training example for work without an account: stock, budget, offers and four requests at different points of the way.
import { S, runNow as run } from './store';
import * as ops from './ops';
import * as buy from './buy';
import { grades0 } from './grades';
import { addDays, today, uid } from './util';
import type { Purchase } from './model';

export async function loadSample() {
  const t0 = today(), y = new Date().getFullYear(), C = S.org.cur;
  if (!S.grades.length) await run(async (t) => { t.put('settings', 'grades', { list: grades0() }); });
  for (const [name, pos, dept] of [['Каримова Нигора', 'Бухгалтер', 'Бухгалтерия'], ['Юсупов Тимур', 'Менеджер по продажам', 'Отдел продаж'], ['Ахмедов Рустам', 'Системный инженер', 'IT-отдел'], ['Ли Анна', 'Финансовый аналитик', 'Финансовый отдел'], ['Рахимов Далер', 'Менеджер по продажам', 'Отдел продаж'], ['Саидова Мадина', 'Экономист', 'Финансовый отдел']]) await run((t) => ops.savePerson(t, uid(), { name, pos, dept, mail: name === 'Ахмедов Рустам' ? 'sotrudnik@primer.tj' : '' }));
  const nb = { type: 'Ноутбук', vendor: 'HP', model: 'ProBook 450', params: 'Core i5/16GB/512GB/15.6″', cost: '9200', cur: C, acc: addDays(t0, -40), war: addDays(t0, 325), loc: 'Склад IT' };
  await run((t) => ops.addAssets(t, nb, ['5CD4401A', '5CD4402B', '5CD4403C']));
  await run((t) => ops.addAssets(t, { ...nb, type: 'Монитор', vendor: 'Dell', model: 'P2425H', params: '24″ FHD IPS', cost: '2100' }, ['CN0P24A1']));
  for (const [name, cats, pay, days] of [['ТехноМаркет', ['Ноутбук', 'Монитор'], '100% после поставки', 7], ['Компьютер Сервис', ['Ноутбук'], '50% предоплата', 12], ['Офис Системс', ['Монитор', 'Гарнитура'], '100% предоплата', 5]] as [string, string[], string, number][]) await run((t) => buy.saveSupplier(t, { id: uid(), name, cats, pay, days, war: 12 }));
  const b = await run((t) => buy.createBudget(t, { name: 'IT-оборудование', year: y, cur: C, item: 'Основные средства', dept: 'IT-отдел', approved: y + '-01-15', status: 'Утверждён', total: 12000000, cats: {} }));
  const mk = async (emp: string, pos: string, dept: string, need: string[], days: number, grade?: string) => {
    const r = await run((t) => ops.createReq(t, { emp, pos, dept, dir: '', head: 'Алиев Б.', empMail: emp === 'Ахмедов Рустам' ? 'sotrudnik@primer.tj' : '', kind: 'Новый сотрудник', due: addDays(t0, days), why: 'Выход нового сотрудника по штатному расписанию', extra: '', need }));
    if (grade) await run((t) => ops.acceptReq(t, r.id, { grade, lines: ops.linesFor(need, grade) })); return S.reqs[r.id];
  };
  const pick = (id: string) => run((t) => ops.reserve(t, id, S.reqs[id].lines.filter((l) => l.st === 'Проверка').flatMap((l) => { const a = Object.values(S.assets).find((z) => z.type === l.type && z.status === 'Свободно'); return a ? [{ line: l.id, asset: a.id }] : []; })));
  const buyIt = async (id: string, price: number) => {
    const p = await run((t) => buy.createPurchase(t, id, S.reqs[id].lines.filter((l) => l.st === 'Проверка').map((l) => l.id)));
    const of = (sup: string, k: number, days: number, war: number, pay: string) => ({ sup, sum: 0, cur: C, days, war, pay, avail: 'в наличии', items: p.lines.map((l: Purchase['lines'][0]) => ({ line: l.id, model: l.spec, price: Math.round(price * k) })) });
    await run((t) => buy.saveOffers(t, p.id, { offers: [of('ТехноМаркет', 1, 7, 12, '100% после поставки'), of('Компьютер Сервис', 0.96, 12, 24, '50% предоплата'), of('Офис Системс', 1.05, 5, 12, '100% предоплата')], rec: 1, recWhy: '', overWhy: '' })); await run((t) => buy.submit(t, p.id)); return p.id;
  };
  await mk('Каримова Нигора', 'Бухгалтер', 'Бухгалтерия', ['Ноутбук', 'Монитор'], 14);
  const r2 = await mk('Юсупов Тимур', 'Менеджер по продажам', 'Отдел продаж', ['Ноутбук', 'Гарнитура'], 10, 'G2'); await pick(r2.id); await buyIt(r2.id, 640);
  const r3 = await mk('Ахмедов Рустам', 'Системный инженер', 'IT-отдел', ['Ноутбук'], 5, 'G2'); await pick(r3.id);
  const r4 = await mk('Ли Анна', 'Финансовый аналитик', 'Финансовый отдел', ['Монитор'], 12, 'G3'); const p4 = await buyIt(r4.id, 3900);
  await run((t) => buy.approve(t, p4, { pick: 1, budget: b.id, cat: '', why: '' })); await run((t) => buy.order(t, p4, { dtype: 'Договор', dno: 'П-141/' + y, ddate: t0, eta: addDays(t0, 9), pay: '50% предоплата' }));
}
