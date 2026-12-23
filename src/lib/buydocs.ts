// Documents of a purchase: comparison of offers, finance decision, order, receiving act. Currency is taken from the purchase.
import { S } from './store';
import { H, KV, P, SG, assetTable } from './docs';
import { advice, compare, overGuide, WEIGHTS } from './buy';
import { left, sum, sumC } from './money';
import { esc, fd, money } from './util';
import type { Purchase } from './model';

const org = () => S.org, date = (s?: string) => (s || '').slice(0, 10);
export type PDoc = 'kp' | 'dec' | 'ord' | 'act';
export const PDOC: Record<PDoc, [string, string, string]> = { kp: ['Сравнение коммерческих предложений', 'КП', 's4'], dec: ['Решение финансового отдела по закупке', 'РФ', 's5'], ord: ['Заказ поставщику', 'ЗП', 's6'], act: ['Акт приёмки оборудования', 'АП', 's7'] };
/** Documents that already make sense for the state of the purchase. */
export const pdocs = (p: Purchase): PDoc[] => [...(p.offers.length ? ['kp'] : []), ...(p.decided ? ['dec'] : []), ...(p.order?.dno ? ['ord'] : []), ...(p.recv ? ['act'] : [])] as PDoc[];

export function purDoc(p: Purchase, k: PDoc): string {
  const r = S.reqs[p.req], [t, c] = PDOC[k], no = c + '-' + p.no.replace(/^ЗК-/, ''), o = p.offers[p.pick >= 0 ? p.pick : p.rec], b = S.buds[p.budget], base = `<p>Заявка № ЗЯ-${esc(p.reqNo)}, сотрудник ${esc(p.emp)}, подразделение ${esc(p.dept)}. Закупка № ${esc(p.no)}.</p>`;
  const list = (money_: boolean) => `<table><tr><th>№</th><th>Наименование</th><th>Требования</th><th>Модель</th>${money_ ? '<th class="r">Цена</th>' : ''}</tr>${p.lines.map((l, i) => { const it = o?.items.find((z) => z.line === l.id); return `<tr><td>${i + 1}</td><td>${esc(l.type)}</td><td>${esc(l.spec)}</td><td>${esc(it?.model)}</td>${money_ ? `<td class="r">${money(it?.price)}</td>` : ''}</tr>`; }).join('')}${money_ ? `<tr><td colspan="4" class="b">Итого</td><td class="r b">${sum(o?.sum, o?.cur)}</td></tr>` : ''}</table>`;
  if (k === 'kp') {
    const L = compare(p, r), g = overGuide(p, p.offers[p.rec]);
    return H(t, no, p.created) + base + `<table><tr><th>Место</th><th>Поставщик</th><th class="r">Сумма</th><th class="r">В ${esc(org().cur)}</th><th class="r">Гарантия, мес.</th><th class="r">Срок, дн.</th><th>Оплата, наличие</th><th class="r">Балл</th></tr>${L.map((s, i) => `<tr><td>${i + 1}</td><td>${s.i === p.rec ? '<span class="mk">✔ </span>' : ''}${esc(s.o.sup)}${s.flags.length ? '<br>' + esc(s.flags.join('; ')) : ''}</td><td class="r">${sum(s.o.sum, s.o.cur)}</td><td class="r">${s.base === null ? '—' : money(s.base)}</td><td class="r">${s.o.war || '—'}</td><td class="r">${s.o.days || '—'}</td><td>${esc([s.o.pay, s.o.avail].filter(Boolean).join('; '))}</td><td class="r">${s.total}</td></tr>`).join('')}</table>`
      + `<table><tr><th>Позиция</th>${p.offers.map((z) => `<th class="r">${esc(z.sup)}</th>`).join('')}</tr>${p.lines.map((l) => `<tr><td>${esc(l.type)}<br>${esc(l.spec)}</td>${p.offers.map((z) => { const i = z.items.find((q) => q.line === l.id); return `<td class="r">${i?.price ? sum(i.price, z.cur) : '—'}${i?.model ? '<br>' + esc(i.model) : ''}</td>`; }).join('')}</tr>`).join('')}</table>`
      + `<p>Критерии: ${WEIGHTS.map(([, n, w]) => n.toLowerCase() + ' — ' + w).join(', ')}.</p>${o ? `<p><b>Рекомендуется:</b> ${esc(p.offers[p.rec]?.sup)}. ${p.recWhy ? esc(p.recWhy) : esc(L[0]?.i === p.rec ? advice(L) : '')}</p>` : ''}` + (g.length ? `<p><b>Выше ориентировочной цены грейда:</b> ${g.map((x) => esc(x.type) + ' на ' + x.pc + '%').join(', ')}. ${esc(p.overWhy)}</p>` : '') + SG([['Подготовил', p.log.find((z) => z.x.startsWith('Отправлена'))?.w || org().proc]]);
  }
  if (k === 'dec') return H(t, no, date(p.decided?.at)) + base + `<p><b>Утвердить</b> закупку у поставщика <b>${esc(o?.sup)}</b> на сумму <b>${sum(p.sum, p.cur)}</b>.</p>` + list(true)
    + KV([['Бюджет', b ? b.name + ', ' + b.year + (p.cat ? ', ' + p.cat : '') : ''], ['Курс', p.rate === 1 ? 'валюта закупки совпадает с валютой бюджета' : '1 ' + p.cur + ' = ' + p.rate + ' ' + (b?.cur || '') + ' на ' + fd(p.rateOn)], ['Сумма в валюте бюджета', sumC(p.sumB, b?.cur)], b ? ['Свободно в бюджете на дату печати', sumC(left(b), b.cur)] : null]) + P(p.decided?.why) + SG([['Утвердил (финансовый отдел)', p.decided?.name]]);
  if (k === 'ord') return H(t, no, p.order?.ddate) + KV([['Поставщик', o?.sup], ['Контакты', (() => { const s = Object.values(S.sups).find((z) => z.name === o?.sup); return s ? [s.contact, s.phone, s.mail].filter(Boolean).join(', ') : ''; })()], ['Основание', p.order!.dtype + ' № ' + p.order!.dno + ' от ' + fd(p.order!.ddate)], ['Сумма', sum(p.order!.sum, p.cur)], ['Условия оплаты', p.order!.pay], ['Гарантия, мес.', o?.war], ['Ожидаемая поставка', fd(p.order!.eta)], ['Получатель', org().name]]) + list(true) + SG([['Оформил', p.order!.name], ['Руководитель', org().dir]]);
  const L = (p.recv?.assets || []).map((i) => S.assets[i]).filter(Boolean);
  return H(t, no, p.recv?.date) + `<p>Принято оборудование от поставщика ${esc(o?.sup)} по накладной ${esc(p.recv?.waybill)} (${esc(p.order?.dtype)} № ${esc(p.order?.dno)}).</p>` + assetTable(L, true, p.cur) + `<p>Комплектность, модели и серийные номера проверены. Место хранения: ${esc(p.recv?.loc) || '—'}.</p>` + P(p.recv?.note) + SG([['Принял', p.recv?.name], ['Материально ответственный', p.recv?.mol], ['Бухгалтер', org().acc]]);
}
