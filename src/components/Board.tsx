// Requests: filters with counters, the 12-stage strip (also a filter), and the list with the next step of each request.
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { S, toast } from '../lib/store';
import { d, idleDays, isLate, newReq, rno } from '../lib/logic';
import { loadSample } from '../lib/sample';
import { days, daysTo, fd, match } from '../lib/util';
import { ORG0, ST, type Req } from '../lib/model';
import { Chips, Find, Loading, ReqTag, Smp } from './bits';
import { canEdit, go, isAdmin } from './nav';
import { actions, btn, cx, empty, head, note, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'act' | 'wait' | 'give' | 'late' | 'use' | 'arch' | 'all';
const inWork = (r: Req) => r.status === 'В работе';
const TEST: Record<F, (r: Req) => boolean> = {
  act: inWork,
  wait: (r) => inWork(r) && (r.stage === 2 || r.stage === 5),
  give: (r) => inWork(r) && (r.stage === 9 || r.stage === 10),
  late: isLate,
  use: (r) => r.status === 'В эксплуатации',
  arch: (r) => r.status === 'Закрыта' || r.status === 'Отклонена',
  all: () => true,
};
const LABEL: [F, string, ('wait' | 'red')?][] = [['act', 'В работе'], ['wait', 'Ждут решения', 'wait'], ['give', 'К выдаче'], ['late', 'Срок прошёл', 'red'], ['use', 'В эксплуатации'], ['arch', 'Завершённые'], ['all', 'Все']];
let saved: { q: string; f: F; st: number } = { q: '', f: 'act', st: 0 };

/** Open a new request; it is saved, and gets its number for good, on the first "Save". */
export function draft(r: Req) { S.draft = r; go('z-' + r.id); }

/** Deadline in words for a request in work. */
export function dueText(r: Req) {
  const n = daysTo(d(r, 1).due);
  if (n === null || !inWork(r)) return '';
  return n < 0 ? 'просрочено на ' + days(n) : n === 0 ? 'сегодня' : 'через ' + days(n);
}

export function Board() {
  const [v, setV] = useState(saved);
  const upd = (x: typeof v) => { saved = x; setV(x); };
  const all = Object.values(S.reqs).sort((a, b) => b.year - a.year || b.no - a.no);
  const live = all.filter((r) => inWork(r) || r.status === 'В эксплуатации');
  const rows = (v.st ? live.filter((r) => r.stage === v.st) : all.filter(TEST[v.f]))
    .filter((r) => match(v.q, rno(r), d(r, 1).emp, d(r, 1).dept, d(r, 1).pos));
  const bare = isAdmin() && S.ready && (!S.org.name || S.org.name === ORG0.name || !S.org.it);

  return (
    <>
      <div className={head}>
        <h1>Заявки</h1>
        <div className={actions}>
          {all.length > 0 && <Find value={v.q} onChange={(q) => upd({ ...v, q })} hint="Номер, сотрудник, отдел" label="Поиск заявок" />}
          {canEdit() && S.ready && <button type="button" className={btn.hot} onClick={() => draft(newReq())}><Plus size={18} />Новая заявка</button>}
        </div>
      </div>
      {bare && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">В документы попадают реквизиты из настроек, а они не заполнены: сейчас там «{S.org.name || 'пусто'}»{!S.org.it && ', ответственный IT-отдела не указан'}. <a href="#nastroiki">Заполнить реквизиты</a></p>}
      {!S.ready ? <Loading /> : !all.length ? (
        <div className={tblBox}><div className={empty}>
          <p>Заявок пока нет. Создайте первую или загрузите пример: на нём видно, как заявка проходит этапы и какие документы получаются.</p>
          {canEdit() && <button type="button" onClick={() => { loadSample(); toast('Пример загружен: 4 заявки на разных этапах'); }}>Загрузить пример</button>}
        </div></div>
      ) : (
        <>
          <div className="mb-3 flex overflow-hidden rounded-xl border border-rule bg-card max-xl:grid max-xl:grid-cols-6 max-md:hidden" role="group" aria-label="Заявки по этапам">
            {ST.map((s) => {
              const here = live.filter((r) => r.stage === s.n), late = here.some(isLate), on = v.st === s.n;
              return (
                <button key={s.n} type="button" aria-pressed={on} disabled={!here.length && !on} title={s.n + '. ' + s.t + '. Ответственные: ' + s.who} onClick={() => upd({ ...v, st: on ? 0 : s.n })}
                  className={cx('min-h-15 flex-auto flex-col gap-0 rounded-none border-0 border-r border-r-rule px-1 py-2 last:border-r-0 disabled:opacity-100', on ? 'bg-sel hover:bg-sel' : !here.length && 'hover:bg-card')}>
                  <span className={cx('text-lg leading-tight font-semibold tabular-nums', !here.length ? 'text-mute/60' : late ? 'text-bad' : 'text-accink')}>{here.length}</span>
                  <span className={cx('w-full truncate text-center text-2xs font-normal tracking-[-0.015em]', here.length ? 'text-ink' : 'text-mute')}>{s.s}</span>
                </button>
              );
            })}
          </div>
          <div className="mb-3">
            {v.st
              ? <div className="flex items-center gap-3"><span>Этап {v.st}. {ST[v.st - 1].t}</span><button type="button" className={btn.link} onClick={() => upd({ ...v, st: 0 })}>Показать все этапы</button></div>
              : <Chips label="Фильтр заявок" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.map(([k, l, t]) => [k, l, all.filter(TEST[k]).length, t])} />}
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack)}>
              <thead><tr><th>Номер</th><th>Сотрудник</th><th className="sm:max-lg:hidden">Подразделение</th><th>Текущий этап</th><th>Кто действует</th><th>Нужно к</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const s = ST[Math.min(r.stage, 12) - 1], a = d(r, 1), run = inWork(r) || r.status === 'В эксплуатации';
                  return (
                    <tr key={r.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go('z-' + r.id); }}>
                      <td className="whitespace-nowrap tabular-nums" data-l="Номер"><span><a className="font-medium" href={'#z-' + r.id}>{rno(r)}</a><Smp on={r.sample} /></span></td>
                      <td data-l="Сотрудник"><span><span className="font-medium">{a.emp || 'Не указан'}</span>{a.pos && <span className={cx(note, 'block')}>{a.pos}</span>}{a.dept && <span className={cx(note, 'hidden sm:max-lg:block')}>{a.dept}</span>}</span></td>
                      <td className="sm:max-lg:hidden" data-l="Подразделение">{a.dept || <span className="text-mute">не указано</span>}</td>
                      <td data-l="Этап">
                        {inWork(r) ? (
                          <span className="block max-w-[260px]">{r.stage}. {s.t}{idleDays(r) > 2 && <span className={cx(note, 'block')}>без движения {days(idleDays(r))}</span>}
                            <span className="mt-1.5 block h-1 rounded-full bg-rule max-sm:hidden" aria-hidden="true"><span className={cx('block h-full rounded-full', isLate(r) ? 'bg-bad' : 'bg-acc')} style={{ width: ((r.stage - 1) / 12) * 100 + '%' }} /></span>
                          </span>
                        ) : <ReqTag r={r} />}
                      </td>
                      <td className="text-mute" data-l="Кто действует">{run ? s.who : ''}</td>
                      <td className="whitespace-nowrap" data-l="Нужно к"><span>{fd(a.due) || <span className="text-mute">без срока</span>}{dueText(r) && <span className={cx('block text-xs', isLate(r) ? 'font-medium text-bad' : 'text-mute')}>{dueText(r)}</span>}</span></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6} className="text-mute">{v.q ? 'По запросу «' + v.q + '» ничего не найдено.' : 'В этом разделе заявок нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
