// Reports page: pick a report and period, see the table, export to Word, CSV or clipboard.
import { useState } from 'react';
import { Copy, Download } from 'lucide-react';
import { copyDoc, download, saveDoc } from '../lib/docs';
import { holdXlsx } from '../lib/holdxlsx';
import { XLSXM } from '../lib/kp';
import { REPS, repData, repDoc, type RepOpts } from '../lib/reports';
import { S } from '../lib/store';
import { csvCell, fd, today } from '../lib/util';
import { btn, cx, head, note, tbl, tblBox } from '../ui';

const fld = 'flex flex-col gap-1 text-xs font-medium text-mute', fldIn = 'w-auto min-w-[150px] text-sm font-normal';

let saved: RepOpts = { k: 'hold', from: new Date().getFullYear() + '-01-01', to: '', days: '90' };

export function Reports() {
  const [o, setO] = useState(saved);
  const upd = (v: RepOpts) => { saved = v; setO(v); };
  const per = REPS.find((z) => z[0] === o.k)![2], D = repData(o), N = new Set(D.num || []);
  const csv = () => {
    const lines = [csvCell(D.t) + ';' + csvCell(D.sub), D.cols.map(csvCell).join(';')].concat(D.rows.map((r) => ('g' in r ? csvCell(r.g) : ('tot' in r ? r.tot : r).map(csvCell).join(';'))));
    if (D.note) lines.push(csvCell(D.note));
    download(D.t.replace(/\s+/g, '_') + '_' + today() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  };
  const thisPeriod = (m: boolean) => { const y = new Date().getFullYear(), mm = String(new Date().getMonth() + 1).padStart(2, '0'); upd({ ...o, from: m ? y + '-' + mm + '-01' : y + '-01-01', to: '' }); };

  return (
    <>
      <div className={head}><h1>Отчёты</h1></div>
      <div>
        <nav className="mb-5 flex flex-wrap gap-1.5" aria-label="Виды отчётов">{REPS.map(([k, l]) => <button key={k} type="button" aria-current={k === o.k ? 'page' : undefined} className={cx('min-h-8.5 rounded-full px-3 text-xs', k === o.k ? 'border-acc bg-sel text-accink hover:bg-sel' : 'border-rule')} onClick={() => upd({ ...o, k })}>{l}</button>)}</nav>
        <div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div><h2>{D.t}</h2><p className={cx(note, 'mt-1')}>{D.sub}. Учебные примеры не учитываются.</p></div>
          <div className="flex flex-wrap gap-2">
            {o.k === 'hold' && <button type="button" className={btn.hot} title="Всё оборудование одной таблицей: сотрудник указан в каждой строке" onClick={() => download('Оборудование_по_сотрудникам_' + today() + '.xlsx', holdXlsx(Object.values(S.assets)), XLSXM)}><Download size={16} />Скачать Excel</button>}
            <button type="button" className={o.k === 'hold' ? undefined : btn.hot} onClick={() => saveDoc(D.t, fd(today()), repDoc(D))}><Download size={16} />Скачать Word</button>
            {o.k !== 'hold' && <button type="button" onClick={csv}><Download size={16} />Excel (CSV)</button>}
            <button type="button" className={btn.quiet} onClick={() => copyDoc(repDoc(D))}><Copy size={16} />Копировать</button>
          </div>
        </div>
        {(per || o.k === 'war') && <div className="mb-3 flex flex-wrap items-end gap-2">
          {per && <>
            <label className={fld}>С даты<input className={fldIn} type="date" value={o.from} onChange={(e) => upd({ ...o, from: e.target.value })} /></label>
            <label className={fld}>По дату<input className={fldIn} type="date" value={o.to || today()} onChange={(e) => upd({ ...o, to: e.target.value })} /></label>
            <button type="button" className={btn.quiet} onClick={() => thisPeriod(true)}>Этот месяц</button>
            <button type="button" className={btn.quiet} onClick={() => thisPeriod(false)}>Этот год</button>
          </>}
          {o.k === 'war' && <label className={fld}>Срок, дней<select className={fldIn} value={o.days} onChange={(e) => upd({ ...o, days: e.target.value })}>{['30', '90', '180', '365'].map((v) => <option key={v}>{v}</option>)}</select></label>}
        </div>}
        <div className={tblBox}>
          <table className={cx(tbl, '[&_td]:px-2 [&_th]:px-2 [&_td:first-child]:whitespace-nowrap')}>
            <thead><tr>{D.cols.map((c, i) => <th key={i} className={N.has(i) ? 'text-right! tabular-nums' : undefined}>{c}</th>)}</tr></thead>
            <tbody>
              {D.rows.map((r, j) => ('g' in r
                ? <tr key={j}><td colSpan={D.cols.length} className="bg-soft font-semibold">{r.g}</td></tr>
                : <tr key={j} className={'tot' in r ? 'font-semibold [&>td]:border-t [&>td]:border-t-field' : undefined}>{('tot' in r ? r.tot : r).map((v, i) => <td key={i} className={N.has(i) ? 'text-right whitespace-nowrap tabular-nums' : undefined}>{v}</td>)}</tr>))}
              {!D.rows.length && <tr><td colSpan={D.cols.length} className="text-mute">За выбранный период данных нет.</td></tr>}
            </tbody>
          </table>
        </div>
        {D.note && <p className={cx(note, 'mt-2.5')}>{D.note}</p>}
        </div>
      </div>
    </>
  );
}
