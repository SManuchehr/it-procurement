// Six reports over assets and requests; shown as a table and exported to Word or CSV.
import { LOGO_IMG } from './logo';
import { S } from './store';
import { isHeld, isLate, org, PHASE, phase, rno } from './logic';
import { cur } from './kp';
import { convert, fromC, left, sum } from './money';
import { daysTo, esc, fd, money, today } from './util';
import { aName, ASTS, FIX, ISSUE, OFF, PST, type Asset } from './model';

/** [key, title, has a period] */
export const REPS: [string, string, boolean][] = [['hold', 'Оборудование по сотрудникам', false], ['sum', 'Сводка по оборудованию', false], ['move', 'Журнал движения', true], ['reqs', 'Заявки за период', true], ['war', 'Гарантия', false], ['cost', 'Затраты на закупку', true], ['purs', 'Закупки', true], ['bud', 'Исполнение бюджета', false]];

export interface RepOpts { k: string; from: string; to: string; days: string }
export type RepRow = (string | number)[] | { g: string } | { tot: (string | number)[] };
export interface Report { t: string; sub: string; cols: string[]; num?: number[]; rows: RepRow[]; note?: string }

export function repData(o: RepOpts): Report {
  const inP = (x?: string) => !!x && (!o.from || x >= o.from) && x <= (o.to || today());
  const A = Object.values(S.assets).filter((a) => !a.sample).sort((a, b) => (a.inv < b.inv ? -1 : 1)), R = Object.values(S.reqs).filter((r) => !r.sample);
  const per = 'за период ' + (o.from ? fd(o.from) : 'с начала') + ' – ' + fd(o.to || today());
  const unit = (a: Asset) => [a.inv, a.type || a.name || '', a.vendor, a.model, a.params, a.sn, a.cond, fd(a.since)];
  if (o.k === 'hold') {
    const by: Record<string, Asset[]> = {};
    for (const a of A) if (isHeld(a)) (by[a.holder] = by[a.holder] || []).push(a);
    const rows: RepRow[] = [];
    for (const n of Object.keys(by).sort((x, y) => x.localeCompare(y, 'ru'))) {
      const L = by[n], f = L[0], pd = [f.pos, f.dept].filter(Boolean);
      rows.push({ g: n + (pd.length ? ' — ' + pd.join(', ') : '') + ' (' + L.length + ' ед.)' });
      for (const a of L) rows.push(a.status === FIX ? unit(a).map((v, i) => (i === 6 ? v + ', в ремонте' : v)) : unit(a));
    }
    const st = A.filter((a) => !isHeld(a) && a.status !== OFF);
    if (st.length) { rows.push({ g: 'Без пользователя (' + st.length + ' ед.)' }); for (const a of st) rows.push(unit(a).map((v, i) => (i === 6 ? v + ', ' + a.status.toLowerCase() : v))); }
    return { t: 'Ведомость закреплённого IT-оборудования', sub: 'по состоянию на ' + fd(today()), cols: ['Инв. номер', 'Тип', 'Производитель', 'Модель', 'Параметры', 'Серийный номер', 'Состояние', 'С какой даты'], rows, note: Object.keys(by).length + ' сотрудников, числится за ними ' + Object.values(by).reduce((s, x) => s + x.length, 0) + ' ед.' };
  }
  if (o.k === 'sum') {
    const STS = ASTS;
    const grp = (f: (a: Asset) => string | undefined, lab: string): RepRow[] => {
      const m: Record<string, number[]> = {};
      for (const a of A) { const v = f(a) || '—'; (m[v] = m[v] || STS.map(() => 0))[Math.max(0, STS.indexOf(a.status))]++; }
      return [{ g: lab }, ...Object.keys(m).sort((x, y) => x.localeCompare(y, 'ru')).map((v) => [v, ...m[v], m[v].reduce((s, x) => s + x, 0)])];
    };
    const tot = STS.map((s) => A.filter((a) => a.status === s).length);
    return { t: 'Сводка по IT-оборудованию', sub: 'по состоянию на ' + fd(today()), cols: ['Группа', ...ASTS, 'Всего'], num: ASTS.concat('').map((_, i) => i + 1), rows: [...grp((a) => a.type || a.name, 'По типу оборудования'), ...grp((a) => a.vendor, 'По производителю'), ...grp((a) => [a.vendor, a.model].filter(Boolean).join(' '), 'По модели'), { tot: ['Итого', ...tot, A.length] }] };
  }
  if (o.k === 'move') {
    const rows: string[][] = [];
    for (const a of A) for (const h of a.hist || []) if (inP(h.d)) {
      const to = h.emp ? h.emp : h.a === ISSUE ? (h.txt || '').split(',')[0] : '';
      const from = (h.from && h.from.holder) || '';
      rows.push([h.d, a.inv, aName(a), h.a, from, to || (h.a.includes('склад') ? 'Склад' : ''), h.no || '', h.txt || h.why || h.note || '']);
    }
    rows.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)); rows.forEach((r) => (r[0] = fd(r[0])));
    const cnt: Record<string, number> = {}; for (const r of rows) cnt[r[3]] = (cnt[r[3]] || 0) + 1;
    return { t: 'Журнал движения IT-оборудования', sub: per, cols: ['Дата', 'Инв. номер', 'Оборудование', 'Операция', 'От кого', 'Кому', '№ документа', 'Примечание'], rows, note: Object.entries(cnt).map(([a, n]) => a + ': ' + n).join('; ') || 'Операций нет' };
  }
  if (o.k === 'reqs') {
    const L = R.filter((r) => inP(r.created)).sort((a, b) => a.no - b.no);
    const rows = L.map((r) => { const x = r; return [rno(r), fd(r.created), x.emp, [x.pos, x.dept].filter(Boolean).join(', '), x.kind, r.status === 'В работе' ? PHASE[phase(r)][0] : r.status, fd(x.due), isLate(r) ? 'просрочена' : '']; });
    const c = (s: string) => L.filter((r) => r.status === s).length;
    return { t: 'Отчёт по заявкам на IT-оборудование', sub: per, cols: ['№', 'Дата', 'Сотрудник', 'Должность, подразделение', 'Основание', 'Статус', 'Нужно к', 'Срок'], rows, note: 'Всего ' + L.length + ': на проверке ' + c('На проверке') + ', в работе ' + c('В работе') + ', в эксплуатации ' + c('В эксплуатации') + ', закрыто ' + c('Закрыта') + ', отклонено ' + c('Отклонена') + ', просрочено ' + L.filter(isLate).length };
  }
  if (o.k === 'war') {
    const n = Number(o.days) || 90, L = A.filter((a) => a.status !== OFF && a.war && (daysTo(a.war) as number) <= n).sort((a, b) => (a.war! < b.war! ? -1 : 1));
    return { t: 'Оборудование с истекающей гарантией', sub: 'гарантия закончилась или закончится в ближайшие ' + n + ' дн. (на ' + fd(today()) + ')', cols: ['Инв. номер', 'Оборудование', 'Серийный номер', 'Пользователь', 'Гарантия до', 'Осталось дней'], num: [5], rows: L.map((a) => [a.inv, aName(a), a.sn, a.holder || a.status, fd(a.war), (daysTo(a.war) as number) < 0 ? 'истекла' : (daysTo(a.war) as number)]), note: L.length ? '' : 'Таких единиц нет. Без даты гарантии: ' + A.filter((a) => !a.war && a.status !== OFF).length + ' ед.' };
  }
  if (o.k === 'purs') {
    const L = Object.values(S.purs).filter((p) => inP(p.created)).sort((a, b) => (a.no < b.no ? -1 : 1));
    return { t: 'Закупки IT-оборудования', sub: per, cols: ['№', 'Дата', 'Заявка', 'Сотрудник, подразделение', 'Поставщик', 'Сумма', 'Факт', 'Статус', 'Решение'], num: [5, 6], rows: L.map((p) => { const z = p.offers[p.pick >= 0 ? p.pick : p.rec]; return [p.no, fd(p.created), p.reqNo, p.emp + ', ' + p.dept, z?.sup || '', z ? sum(z.sum, z.cur) : '', p.recv ? sum(p.recv.sum, p.cur) : '', PST[p.status], p.decided ? p.decided.name + ', ' + fd(p.decided.at.slice(0, 10)) : '']; }), note: 'Всего закупок: ' + L.length };
  }
  if (o.k === 'bud') {
    const rows: RepRow[] = [];
    for (const b of Object.values(S.buds).sort((a, z) => z.year - a.year || (a.name < z.name ? -1 : 1))) {
      const pc = (n: number, t: number) => (t ? Math.round((n / t) * 100) + '%' : ''); rows.push({ g: b.name + ', ' + b.year + ', ' + b.cur + (b.status === 'Утверждён' ? '' : ' (' + b.status.toLowerCase() + ')') });
      for (const [k, c] of Object.entries(b.cats)) rows.push([k, money(fromC(c.lim)), money(fromC(c.spent)), money(fromC(c.reserved)), money(fromC(c.lim - c.spent - c.reserved)), pc(c.spent, c.lim)]);
      rows.push({ tot: ['Итого', money(fromC(b.total)), money(fromC(b.spent)), money(fromC(b.reserved)), money(fromC(left(b))), pc(b.spent, b.total)] });
    }
    return { t: 'Исполнение бюджета на IT-оборудование', sub: 'по состоянию на ' + fd(today()), cols: ['Категория', 'План', 'Факт', 'Резерв', 'Свободно', 'Исполнено'], num: [1, 2, 3, 4, 5], rows, note: 'Свободно = план − факт − резерв под утверждённые закупки. Минус означает расход сверх бюджета.' };
  }
  // cost: different currencies are brought to the main one by the latest rate
  const accD = (a: Asset) => a.acc || (a.hist && a.hist[0] && a.hist[0].d) || '', L = A.filter((a) => inP(accD(a))), m: Record<string, [number, number]> = {}, inB = (a: Asset) => convert(Number(a.cost) || 0, a.cur || org().cur, org().cur);
  for (const a of L) { const v = a.type || a.name || '—'; m[v] = m[v] || [0, 0]; m[v][0]++; m[v][1] += inB(a) || 0; }
  const rows: RepRow[] = [{ g: 'По типу оборудования' }, ...Object.keys(m).sort().map((v) => [v, m[v][0], money(m[v][1])]), { g: 'По единицам' }, ...L.map((a) => [a.inv + ' ' + aName(a) + ' (' + fd(accD(a)) + (a.cur && a.cur !== org().cur ? ', ' + sum(a.cost, a.cur) : '') + ')', 1, inB(a) === null ? 'нет курса' : money(inB(a))]), { tot: ['Итого', L.length, money(L.reduce((s, a) => s + (inB(a) || 0), 0)) + cur()] }];
  return { t: 'Затраты на закупку IT-оборудования', sub: per + ' (по дате приёмки)', cols: ['Наименование', 'Кол-во', 'Сумма, ' + org().cur], num: [1, 2], rows, note: [L.some((a) => !Number(a.cost)) && 'У части единиц не указана стоимость — они посчитаны как 0.', L.some((a) => inB(a) === null) && 'Для части валют нет курса — эти суммы не вошли в итог.'].filter(Boolean).join(' ') };
}

function repTable(D: Report) {
  const N = new Set(D.num || []), td = (v: unknown, i: number) => `<td${N.has(i) ? ' class="r"' : ''}>${esc(v)}</td>`;
  return `<table><thead><tr>${D.cols.map((c, i) => `<th${N.has(i) ? ' class="r"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${D.rows.map((r) => ('g' in r ? `<tr class="grp"><td colspan="${D.cols.length}" style="font-weight:bold">${esc(r.g)}</td></tr>` : 'tot' in r ? `<tr class="tot" style="font-weight:bold">${r.tot.map(td).join('')}</tr>` : `<tr>${r.map(td).join('')}</tr>`)).join('') || `<tr><td colspan="${D.cols.length}">Нет данных</td></tr>`}</tbody></table>`;
}
/** Report as a document for Word. */
export function repDoc(D: Report) {
  const o = org();
  return `<p class="lg">${LOGO_IMG}</p><p class="org">${esc(o.name || '')}${o.city ? ', ' + esc(o.city) : ''}</p><h3>${esc(D.t)}</h3><p class="dn">${esc(D.sub)}</p>${repTable(D)}${D.note ? `<p style="margin-top:8pt">${esc(D.note)}</p>` : ''}<p style="margin-top:24pt">Составил: ${esc(o.it || '')} ________________ &nbsp; Дата: ${fd(today())}</p>`;
}
