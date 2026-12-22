// Asset register: figures, search and status filter, CSV export, movement button per unit.
import { useState } from 'react';
import { S } from '../lib/store';
import { download } from '../lib/docs';
import { csvCell, fd, today } from '../lib/util';
import { AssetTag, Figs, Smp } from './bits';
import { openMove } from './MoveDialog';
import { btn, cx, empty, emptyText, head, headText, note, panel, stack, tbl, toolField, tools } from '../ui';

let saved = { q: '', st: '' };

function exportCsv() {
  const A = Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? -1 : 1));
  const lines = [['Инв. номер', 'Тип', 'Производитель', 'Модель', 'Параметры', 'Серийный номер', 'Состояние', 'Статус', 'Пользователь', 'Должность', 'Подразделение', 'Принято на учёт', 'Гарантия до', 'Заявка'].map(csvCell).join(';')]
    .concat(A.map((a) => [a.inv, a.type || a.name, a.vendor, a.model, a.params, a.sn, a.cond, a.status, a.holder, a.pos, a.dept, fd(a.acc), fd(a.war), a.reqNo].map(csvCell).join(';')));
  download('Реестр_IT-активов_' + today() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
}

export function Registry() {
  const [f, setF] = useState(saved);
  const upd = (v: typeof f) => { saved = v; setF(v); };
  const A = Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? 1 : -1)), q = f.q.toLowerCase();
  const rows = A.filter((a) => (!f.st || a.status === f.st) && (!q || [a.inv, a.name, a.type, a.vendor, a.model, a.params, a.sn, a.holder, a.dept].join(' ').toLowerCase().includes(q)));
  const cnt = (s: string) => A.filter((a) => a.status === s).length;
  return (
    <>
      <div className={head}>
        <div className={headText}><h1>Реестр IT-активов</h1><p className={note}>Оборудование попадает сюда на этапе 8. Возвраты, передачи, ремонт и списание оформляются кнопкой «Движение», и сразу формируется акт.</p></div>
        <Figs list={[[cnt('Выдан'), 'выдано'], [cnt('На складе'), 'на складе'], [cnt('В ремонте'), 'в ремонте', cnt('В ремонте') > 0], [cnt('Списан'), 'списано'], [A.filter((a) => a.status !== 'Списан').length, 'единиц на учёте']]} />
      </div>
      <section className={panel}>
        <div className={tools}>
          <input type="search" className={toolField} placeholder="Поиск: инв. номер, модель, S/N, сотрудник" value={f.q} onChange={(e) => upd({ ...f, q: e.target.value })} aria-label="Поиск по реестру" />
          <select className={toolField} value={f.st} onChange={(e) => upd({ ...f, st: e.target.value })} aria-label="Статус">{['', 'Выдан', 'На складе', 'В ремонте', 'Списан'].map((s) => <option key={s} value={s}>{s || 'Все статусы'}</option>)}</select>
          <button type="button" className={btn.ghost} onClick={exportCsv}>Выгрузить в Excel (CSV)</button>
        </div>
        {!A.length ? <div className={empty}><p className={emptyText}>В реестре пока пусто. Оборудование появится после постановки на учёт (этап 8 заявки).</p></div> : (
          <div className="overflow-x-auto">
            <table className={cx(tbl, stack)}>
              <thead><tr><th>Инв. номер</th><th>Тип оборудования</th><th>Производитель</th><th>Модель</th><th>Параметры</th><th>Серийный номер</th><th>Состояние</th><th>Пользователь</th><th>Статус</th><th>Гарантия до</th><th /></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap" data-l="Инв. номер"><b>{a.inv}</b><Smp on={a.sample} /></td>
                    <td data-l="Тип">{a.type || a.name}<br /><small className={note}>заявка {a.req && S.reqs[a.req] ? <a href={'#z-' + a.req}>{a.reqNo}</a> : a.reqNo || '—'}</small></td>
                    <td data-l="Производитель">{a.vendor || '—'}</td>
                    <td data-l="Модель">{a.model || '—'}</td>
                    <td data-l="Параметры">{a.params}</td>
                    <td data-l="S/N">{a.sn}</td>
                    <td data-l="Состояние">{a.cond}</td>
                    <td data-l="Пользователь">{a.holder || '—'}{a.dept && <><br /><small className={note}>{a.dept}</small></>}</td>
                    <td data-l="Статус"><AssetTag a={a} /></td>
                    <td className="whitespace-nowrap" data-l="Гарантия до">{fd(a.war)}</td>
                    <td data-l=""><button type="button" className={btn.ghost} onClick={() => openMove(a.id)}>Движение</button></td>
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={11}>Ничего не найдено</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
