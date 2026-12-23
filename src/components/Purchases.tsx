// All purchases with their state; a row opens the purchase.
import { useState } from 'react';
import { S } from '../lib/store';
import { overGuide } from '../lib/buy';
import { can } from '../lib/roles';
import { sum } from '../lib/money';
import { days, daysTo, fd, match } from '../lib/util';
import type { Purchase } from '../lib/model';
import { Chips, Find, Loading, PurTag, tag } from './bits';
import { go } from './nav';
import { actions, cx, empty, head, note, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'open' | 'draft' | 'approval' | 'approved' | 'ordered' | 'received' | 'off';
const fits = (p: Purchase, f: F) => (f === 'open' ? ['draft', 'approval', 'approved', 'ordered'].includes(p.status) : f === 'off' ? ['cancelled', 'rejected'].includes(p.status) : p.status === f);
const LABEL: [F, string, ('wait' | 'red')?][] = [['open', 'Открытые'], ['draft', 'Собрать предложения'], ['approval', 'На утверждении', 'wait'], ['approved', 'Заказать'], ['ordered', 'Ждём поставку'], ['received', 'Получено'], ['off', 'Отменённые']];
let saved: { q: string; f: F } = { q: '', f: 'open' };
export const lateEta = (p: Purchase) => p.status === 'ordered' && (daysTo(p.order?.eta) ?? 0) < 0;
export const offerOf = (p: Purchase) => p.offers[p.pick >= 0 ? p.pick : p.rec];

export function Purchases() {
  const [v, setV] = useState(saved), upd = (x: typeof v) => { saved = x; setV(x); };
  const all = Object.values(S.purs).sort((a, b) => (a.no < b.no ? 1 : -1)), rows = all.filter((p) => fits(p, v.f) && match(v.q, p.no, p.reqNo, p.emp, p.dept, offerOf(p)?.sup, p.lines.map((l) => l.type).join(' ')));
  return (
    <>
      <div className={head}><h1>Закупки</h1>{all.length > 0 && <div className={actions}><Find value={v.q} onChange={(q) => upd({ ...v, q })} hint="Номер, сотрудник, поставщик" label="Поиск закупок" /></div>}</div>
      {!S.ready ? <Loading /> : !all.length ? <div className={tblBox}><p className={empty}>Закупок пока нет. {can('buy') && 'Закупка создаётся из заявки, когда подходящей техники нет на складе.'}</p></div> : <>
        <div className="mb-3"><Chips label="Фильтр закупок" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.map(([k, l, t]) => [k, l, all.filter((p) => fits(p, k)).length, t])} /></div>
        <div className={tblBox}><table className={cx(tbl, stack)}>
          <thead><tr><th>Номер</th><th>Для кого</th><th>Что покупаем</th><th>Поставщик</th><th className="text-right!">Сумма</th><th>Статус</th></tr></thead>
          <tbody>{rows.map((p) => { const o = offerOf(p), n = daysTo(p.order?.eta), over = p.status === 'approval' && overGuide(p, o).length > 0; return (
            <tr key={p.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go('p-' + p.id); }}>
              <td className="whitespace-nowrap" data-l="Номер"><span><a className="font-medium tabular-nums" href={'#p-' + p.id}>{p.no}</a><span className={cx(note, 'block')}>заявка <a href={'#z-' + p.req}>{p.reqNo}</a></span></span></td>
              <td data-l="Для кого"><span>{p.emp}<span className={cx(note, 'block')}>{p.dept}</span></span></td><td data-l="Что покупаем">{p.lines.map((l) => l.type).join(', ')}</td>
              <td data-l="Поставщик"><span>{o?.sup || <span className="text-mute">не выбран</span>}{p.status === 'draft' && <span className={cx(note, 'block')}>предложений: {p.offers.length}</span>}</span></td>
              <td className="text-right whitespace-nowrap tabular-nums" data-l="Сумма">{o ? sum(p.recv?.sum || p.sum || o.sum, o.cur) : ''}</td>
              <td data-l="Статус"><span><PurTag st={p.status} />{over && <span className={cx(tag.wait, 'ml-1')}>выше ориентира</span>}{p.status === 'ordered' && <span className={cx('mt-1 block text-xs', lateEta(p) ? 'font-medium text-bad' : 'text-mute')}>поставка {fd(p.order?.eta)}{n !== null && n < 0 && ', опоздание ' + days(n)}</span>}</span></td>
            </tr>
          ); })}{!rows.length && <tr><td colSpan={6} className="text-mute">{v.q ? 'По запросу «' + v.q + '» ничего не найдено.' : 'В этом разделе закупок нет.'}</td></tr>}</tbody>
        </table></div>
      </>}
    </>
  );
}
