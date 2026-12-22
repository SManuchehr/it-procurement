// Reports page: pick a report and period, see the table, export to Word, CSV or clipboard.
import { useState } from 'react';
import { copyDoc, download, saveDoc } from '../lib/docs';
import { REPS, repData, repDoc, type RepOpts } from '../lib/reports';
import { csvCell, fd, today } from '../lib/util';
import { btn, cx, head, headText, muted, note, panel, tbl } from '../ui';

const fld = 'flex flex-col gap-1 text-xs text-mute', fldIn = 'w-auto min-w-[150px]';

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
      <div className={head}><div className={headText}><h1>Отчёты</h1><p className={note}>Выберите отчёт и период. Отчёт можно скачать в Word (для подписи) или в Excel. Учебные примеры в отчёты не попадают.</p></div></div>
      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist">{REPS.map(([k, l]) => <button key={k} type="button" aria-current={k === o.k} className={k === o.k ? 'font-bold' : 'border-rule bg-transparent font-medium text-ink'} onClick={() => upd({ ...o, k })}>{l}</button>)}</div>
      <section className={panel}>
        <div className="mb-3.5 flex flex-wrap items-end gap-2.5">
          {per && <>
            <label className={fld}>С даты<input className={fldIn} type="date" value={o.from} onChange={(e) => upd({ ...o, from: e.target.value })} /></label>
            <label className={fld}>По дату<input className={fldIn} type="date" value={o.to || today()} onChange={(e) => upd({ ...o, to: e.target.value })} /></label>
            <button type="button" className={btn.ghost} onClick={() => thisPeriod(true)}>Этот месяц</button>
            <button type="button" className={btn.ghost} onClick={() => thisPeriod(false)}>Этот год</button>
          </>}
          {o.k === 'war' && <label className={fld}>Срок, дней<select className={fldIn} value={o.days} onChange={(e) => upd({ ...o, days: e.target.value })}>{['30', '90', '180', '365'].map((v) => <option key={v}>{v}</option>)}</select></label>}
          <span className="flex-1" />
          <button type="button" onClick={() => saveDoc(D.t, fd(today()), repDoc(D))}>Скачать Word</button>
          <button type="button" className={btn.ghost} onClick={csv}>Excel (CSV)</button>
          <button type="button" className={btn.ghost} onClick={() => copyDoc(repDoc(D))}>Копировать</button>
        </div>
        <h2>{D.t}</h2><p className={note}>{D.sub}</p>
        <div className="overflow-x-auto">
          <table className={cx(tbl, '[&_td:first-child]:whitespace-nowrap')}>
            <thead><tr>{D.cols.map((c, i) => <th key={i} className={N.has(i) ? 'text-right! tabular-nums' : undefined}>{c}</th>)}</tr></thead>
            <tbody>
              {D.rows.map((r, j) => ('g' in r
                ? <tr key={j}><td colSpan={D.cols.length} className="border-b-[1.5px]! border-b-ink! bg-soft font-bold">{r.g}</td></tr>
                : <tr key={j} className={'tot' in r ? 'font-bold [&>td]:border-t-2 [&>td]:border-t-ink' : undefined}>{('tot' in r ? r.tot : r).map((v, i) => <td key={i} className={N.has(i) ? 'text-right whitespace-nowrap tabular-nums' : undefined}>{v}</td>)}</tr>))}
              {!D.rows.length && <tr><td colSpan={D.cols.length}>Нет данных</td></tr>}
            </tbody>
          </table>
        </div>
        {D.note && <p className={cx(muted, 'mt-2.5 mb-0')}>{D.note}</p>}
      </section>
    </>
  );
}
