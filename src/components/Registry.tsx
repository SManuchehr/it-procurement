// Asset register: status filters with counters, search, CSV export; a row opens the card with movements.
import { useState } from 'react';
import { Download, Search as Loupe } from 'lucide-react';
import { S } from '../lib/store';
import { download } from '../lib/docs';
import { csvCell, daysTo, fd, norm, today } from '../lib/util';
import type { Asset } from '../lib/model';
import { AssetTag, Chips, Inv, Smp, warSoon } from './bits';
import { days } from './Board';
import { openMove } from './MoveDialog';
import { actions, cx, empty, head, note, rowLink, stack, tbl, tblBox, toolField } from '../ui';

type F = 'use' | 'Выдан' | 'На складе' | 'В ремонте' | 'war' | 'Списан';
const fits = (a: Asset, f: F) => (f === 'use' ? a.status !== 'Списан' : f === 'war' ? warSoon(a) : a.status === f);
const LABEL: [F, string, ('wait' | 'red')?][] = [['use', 'На учёте'], ['Выдан', 'Выдано'], ['На складе', 'На складе'], ['В ремонте', 'В ремонте', 'wait'], ['war', 'Гарантия до 90 дней', 'wait'], ['Списан', 'Списано']];
let saved: { q: string; f: F } = { q: '', f: 'use' };

function exportCsv() {
  const A = Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? -1 : 1));
  const lines = [['Инв. номер', 'Тип', 'Производитель', 'Модель', 'Параметры', 'Серийный номер', 'Состояние', 'Статус', 'Пользователь', 'Должность', 'Подразделение', 'Принято на учёт', 'Гарантия до', 'Заявка'].map(csvCell).join(';')]
    .concat(A.map((a) => [a.inv, a.type || a.name, a.vendor, a.model, a.params, a.sn, a.cond, a.status, a.holder, a.pos, a.dept, fd(a.acc), fd(a.war), a.reqNo].map(csvCell).join(';')));
  download('Реестр_IT-активов_' + today() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
}

export function Registry() {
  const [v, setV] = useState(saved);
  const upd = (x: typeof v) => { saved = x; setV(x); };
  const A = Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? 1 : -1)), q = norm(v.q);
  const rows = A.filter((a) => fits(a, v.f) && (!q || norm([a.inv, a.name, a.type, a.vendor, a.model, a.params, a.sn, a.holder, a.dept].join(' ')).includes(q)));
  return (
    <>
      <div className={head}>
        <h1>Реестр активов</h1>
        {A.length > 0 && <div className={actions}>
          <label className={cx('relative', toolField)}><Loupe size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-mute" /><input type="search" className="pl-9" placeholder="Номер, модель, S/N, сотрудник" value={v.q} onChange={(e) => upd({ ...v, q: e.target.value })} aria-label="Поиск по реестру" /></label>
          <button type="button" onClick={exportCsv}><Download size={16} />Выгрузить в Excel (CSV)</button>
        </div>}
      </div>
      {!A.length ? <div className={tblBox}><p className={empty}>В реестре пока пусто. Оборудование появится здесь после этапа 8 заявки, «Постановка на учёт».</p></div> : (
        <>
          <div className="mb-3">
            <Chips label="Фильтр оборудования" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.map(([k, l, t]) => [k, l, A.filter((a) => fits(a, k)).length, t])} />
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack, '[&_td]:px-2 [&_td:first-child]:pl-3 [&_th]:px-2 [&_th:first-child]:pl-3')}>
              <thead><tr><th>Инв. номер</th><th>Тип</th><th>Производитель</th><th>Модель</th><th>Параметры</th><th>Серийный номер</th><th>Состояние</th><th>Пользователь</th><th>Статус и гарантия</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const w = daysTo(a.war), soon = warSoon(a);
                  return (
                    <tr key={a.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) openMove(a.id); }}>
                      <td className="whitespace-nowrap" data-l="Инв. номер"><span><button type="button" className="min-h-0! rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + a.inv} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv></button>
                        {a.reqNo && <span className={cx(note, 'mt-1 block whitespace-nowrap')}>заявка {a.req && S.reqs[a.req] ? <a href={'#z-' + a.req}>{a.reqNo}</a> : a.reqNo}<Smp on={a.sample} /></span>}</span></td>
                      <td className="font-medium" data-l="Тип">{a.type || a.name}</td>
                      <td data-l="Производитель">{a.vendor}</td>
                      <td data-l="Модель">{a.model}</td>
                      <td data-l="Параметры"><span className="line-clamp-2 min-w-[110px] text-xs wrap-anywhere" title={a.params}>{a.params}</span></td>
                      <td className="text-xs whitespace-nowrap max-sm:whitespace-normal" data-l="S/N">{a.sn}</td>
                      <td data-l="Состояние">{a.cond}</td>
                      <td data-l="Пользователь"><span>{a.holder || <span className="text-mute">нет</span>}{a.dept && <span className={cx(note, 'block')}>{a.dept}</span>}</span></td>
                      <td data-l="Статус"><span><AssetTag a={a} />{a.war && a.status !== 'Списан' && <span className={cx('mt-1 block text-xs lg:max-w-[92px]', soon ? 'font-medium text-wait' : 'text-mute')} title={'Гарантия до ' + fd(a.war)}>{w! < 0 ? 'гарантия истекла' : soon ? 'гарантия: ' + days(w!) : 'гарантия до ' + fd(a.war)}</span>}</span></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={9} className="text-mute">{q ? 'По запросу «' + v.q + '» ничего не найдено.' : 'Такого оборудования нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
