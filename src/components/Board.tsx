// Requests board: figures, the 12-station route with request chips, and the request list.
import { useState } from 'react';
import { S, put } from '../lib/store';
import { d, isLate, newReq, rno, stageShort } from '../lib/logic';
import { loadSample } from '../lib/sample';
import { toast } from '../lib/store';
import { daysTo, fd, short } from '../lib/util';
import { ST } from '../lib/model';
import { Figs, ReqTag, Smp, tag } from './bits';
import { go } from './nav';
import { btn, cx, empty, emptyText, head, headText, note, panel, stack, tbl, titleRow, toolField, tools } from '../ui';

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
      <div className={head}>
        <div className={headText}><h1>Закупка и выдача IT-оборудования</h1><p className={note}>12 этапов от потребности до списания. На каждом этапе — готовый документ для подписи.</p></div>
        <Figs list={[[work.length, 'заявок в работе'], [wait, 'ждут согласования или утверждения', wait > 0], [toGive, 'готовятся к выдаче'], [used, 'единиц выдано сотрудникам'], [war, 'гарантия кончается в 90 дней', war > 0]]} />
      </div>
      <div className="overflow-x-auto pb-1.5" aria-label="Маршрут заявки">
        <div className="relative grid min-w-[1584px] grid-cols-[repeat(12,minmax(132px,1fr))] before:absolute before:inset-x-0 before:top-[27px] before:h-1.5 before:rounded-[3px] before:bg-ink before:content-['']">
          {ST.map((s) => {
            const here = act.filter((r) => r.stage === s.n), late = here.some(isLate);
            const dot = !here.length ? 'border-ink bg-bg' : s.n === 2 || s.n === 5 || late ? 'border-acc bg-acc text-white' : 'border-ink bg-ink text-bg';
            return (
              <div key={s.n} className="relative px-1.5 pb-1">
                <div className={cx('relative mb-2 grid size-15 place-items-center rounded-full border-6 font-title text-3xl leading-[normal] font-extrabold', dot)}>{s.n}</div>
                <h3 className="m-0 mb-0.5 pr-1 text-sm leading-tight font-semibold wrap-break-word hyphens-auto">{s.t}</h3>
                <small className="mb-2 block text-xs text-mute">{s.who}</small>
                {here.slice(0, 6).map((r) => <a key={r.id} className={cx('mb-1.5 block rounded-sm border-l-4 bg-card px-2 py-1.5 text-xs leading-[1.3] no-underline shadow-[0_1px_0_var(--color-rule)] hover:outline-2 hover:outline-ink', isLate(r) ? 'border-l-acc' : 'border-l-ink')} href={'#z-' + r.id}><b className="block font-semibold">№ {rno(r)}</b>{short(d(r, 1).emp)}</a>)}
                {here.length > 6 && <div className="text-xs text-mute">и ещё {here.length - 6}</div>}
              </div>
            );
          })}
        </div>
      </div>
      <section className={cx(panel, 'mt-5')}>
        <div className={titleRow}><h2>Заявки</h2><button className={btn.hot} onClick={create}>+ Новая заявка</button></div>
        {!all.length ? (
          <div className={empty}>
            <p className={emptyText}>Заявок пока нет. Создайте первую или загрузите пример, чтобы посмотреть, как заявка проходит этапы и какие документы получаются.</p>
            <button className={btn.ghost} onClick={() => { loadSample(); toast('Пример загружен: 4 заявки на разных этапах'); }}>Загрузить пример</button>
          </div>
        ) : (
          <>
            <div className={tools}>
              <input type="search" className={toolField} placeholder="Поиск: номер, сотрудник, отдел" value={filt.q} onChange={(e) => upd({ ...filt, q: e.target.value })} aria-label="Поиск заявок" />
              <select className={toolField} value={filt.st} onChange={(e) => upd({ ...filt, st: e.target.value })} aria-label="Фильтр по статусу">{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <div className="overflow-x-auto">
              <table className={cx(tbl, stack)}>
                <thead><tr><th>№</th><th>Сотрудник</th><th>Подразделение</th><th>Этап</th><th>Статус</th><th>Нужно к</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="cursor-pointer hover:[&>td]:bg-soft" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go('z-' + r.id); }}>
                      <td className="whitespace-nowrap" data-l="№"><a href={'#z-' + r.id}>{rno(r)}</a><Smp on={r.sample} /></td>
                      <td data-l="Сотрудник">{d(r, 1).emp}<br /><small className={note}>{d(r, 1).pos}</small></td>
                      <td data-l="Подразделение">{d(r, 1).dept}</td>
                      <td data-l="Этап">{r.stage}. {stageShort(r)}</td>
                      <td data-l="Статус"><ReqTag r={r} /> {isLate(r) && <span className={tag.red}>срок прошёл</span>}</td>
                      <td className="whitespace-nowrap" data-l="Нужно к">{fd(d(r, 1).due)}</td>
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
