// Requests board: figures, the 12-station route with request chips, and the request list.
import { useState } from 'react';
import { S, put } from '../lib/store';
import { d, isLate, newReq, rno, stageShort } from '../lib/logic';
import { loadSample } from '../lib/sample';
import { toast } from '../lib/store';
import { daysTo, fd, short } from '../lib/util';
import { ST } from '../lib/model';
import { Figs, ReqTag, Smp } from './bits';
import { go } from './nav';

const FILTERS: [string, string][] = [['act', 'Активные'], ['all', 'Все'], ['В работе', 'В работе'], ['В эксплуатации', 'В эксплуатации'], ['Закрыта', 'Закрытые'], ['Отклонена', 'Отклонённые']];
let saved = { q: '', st: 'act' };

export function Board() {
  const [filt, setFilt] = useState(saved);
  const upd = (f: typeof filt) => { saved = f; setFilt(f); };
  const all = Object.values(S.reqs).sort((a, b) => b.year - a.year || b.no - a.no);
  const act = all.filter((r) => r.status === 'В работе' || r.status === 'В эксплуатации');
  const work = all.filter((r) => r.status === 'В работе'), A = Object.values(S.assets);
  const wait = work.filter((r) => r.stage === 2 || r.stage === 5).length, toGive = work.filter((r) => r.stage === 9 || r.stage === 10).length;
  const used = A.filter((a) => a.status === 'Выдан').length;
  const war = A.filter((a) => { const x = daysTo(a.war); return a.status !== 'Списан' && x !== null && x >= 0 && x <= 90; }).length;
  const create = () => { const r = newReq(); put('requests', r.id, r); go('z-' + r.id); };
  const q = filt.q.toLowerCase();
  const rows = all.filter((r) => (filt.st === 'all' || (filt.st === 'act' ? act.includes(r) : r.status === filt.st)) && (!q || (rno(r) + ' ' + d(r, 1).emp + ' ' + d(r, 1).dept).toLowerCase().includes(q)));

  return (
    <>
      <div className="headrow">
        <div><h1>Закупка и выдача IT-оборудования</h1><p className="note">12 этапов от потребности до списания. На каждом этапе — готовый документ для подписи.</p></div>
        <Figs list={[[work.length, 'заявок в работе'], [wait, 'ждут согласования или утверждения', wait > 0], [toGive, 'готовятся к выдаче'], [used, 'единиц выдано сотрудникам'], [war, 'гарантия кончается в 90 дней', war > 0]]} />
      </div>
      <div className="route" aria-label="Маршрут заявки">
        <div className="track">
          {ST.map((s) => {
            const here = act.filter((r) => r.stage === s.n), late = here.some(isLate);
            return (
              <div key={s.n} className={'st ' + (here.length ? 'has ' : '') + (here.length && (s.n === 2 || s.n === 5 || late) ? 'act' : '')}>
                <div className="dot">{s.n}</div><h3>{s.t}</h3><small>{s.who}</small>
                {here.slice(0, 6).map((r) => <a key={r.id} className={'chip ' + (isLate(r) ? 'late' : '')} href={'#z-' + r.id}><b>№ {rno(r)}</b>{short(d(r, 1).emp)}</a>)}
                {here.length > 6 && <div className="more">и ещё {here.length - 6}</div>}
              </div>
            );
          })}
        </div>
      </div>
      <section className="panel" style={{ marginTop: 20 }}>
        <div className="stitle"><h2>Заявки</h2><button className="hot" onClick={create}>+ Новая заявка</button></div>
        {!all.length ? (
          <div className="empty">
            <p>Заявок пока нет. Создайте первую или загрузите пример, чтобы посмотреть, как заявка проходит этапы и какие документы получаются.</p>
            <button className="ghost" onClick={() => { loadSample(); toast('Пример загружен: 4 заявки на разных этапах'); }}>Загрузить пример</button>
          </div>
        ) : (
          <>
            <div className="tools">
              <input type="search" placeholder="Поиск: номер, сотрудник, отдел" value={filt.q} onChange={(e) => upd({ ...filt, q: e.target.value })} aria-label="Поиск заявок" />
              <select value={filt.st} onChange={(e) => upd({ ...filt, st: e.target.value })} aria-label="Фильтр по статусу">{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <div className="scroll">
              <table className="list stack">
                <thead><tr><th>№</th><th>Сотрудник</th><th>Подразделение</th><th>Этап</th><th>Статус</th><th>Нужно к</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="go" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go('z-' + r.id); }}>
                      <td className="nw" data-l="№"><a href={'#z-' + r.id}>{rno(r)}</a><Smp on={r.sample} /></td>
                      <td data-l="Сотрудник">{d(r, 1).emp}<br /><small className="note">{d(r, 1).pos}</small></td>
                      <td data-l="Подразделение">{d(r, 1).dept}</td>
                      <td data-l="Этап">{r.stage}. {stageShort(r)}</td>
                      <td data-l="Статус"><ReqTag r={r} /> {isLate(r) && <span className="tag red">срок прошёл</span>}</td>
                      <td className="nw" data-l="Нужно к">{fd(d(r, 1).due)}</td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={6}>Ничего не найдено</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}
