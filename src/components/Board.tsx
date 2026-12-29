// Requests: what waits for me first, then filters and the strip of the way (also a filter).
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { S, toast } from '../lib/store';
import { idleDays, isLate, isMine, isOpen, PHASE, phase, phases, rno, WAY, duty } from '../lib/logic';
import { loadSample } from '../lib/sample';
import { can } from '../lib/roles';
import { days, fd, match } from '../lib/util';
import { ORG0, type Req } from '../lib/model';
import { Chips, Find, Loading, NowTag, Smp } from './bits';
import { dueText } from './Request';
import { newRequest } from './ReqForm';
import { HireButton } from './HireForm';
import { go } from './nav';
import { actions, btn, cx, empty, head, note, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'mine' | 'act' | 'late' | 'use' | 'arch' | 'all';
const TEST: Record<F, (r: Req) => boolean> = { mine: isMine, act: isOpen, late: isLate, use: (r) => r.status === 'В эксплуатации', arch: (r) => ['Закрыта', 'Отклонена', 'Отозвана'].includes(r.status), all: () => true };
const LABEL: [F, string, ('wait' | 'red')?][] = [['mine', 'Ждут меня', 'wait'], ['act', 'Открытые'], ['late', 'Срок прошёл', 'red'], ['use', 'В эксплуатации'], ['arch', 'Завершённые'], ['all', 'Все']];
let saved: { q: string; f: F; st: number } = { q: '', f: 'act', st: -1 };
export const showBoard = (f: F) => { saved = { q: '', f, st: -1 }; go('doska'); };
/** Open requests standing at one step of the way. */
export const showStep = (st: number) => { saved = { q: '', f: 'act', st }; go('doska'); };
export async function sample() { toast('Загружаю пример…', 9000); try { await loadSample(); toast('Пример загружен: 4 заявки на разных шагах, склад и бюджет'); } catch (e: any) { toast('Пример не загружен: ' + e.message, 8000); } }

export function Board() {
  const [v, setV] = useState(saved), upd = (x: typeof v) => { saved = x; setV(x); };
  const all = Object.values(S.reqs).sort((a, b) => b.year - a.year || b.no - a.no), live = all.filter(isOpen), D = duty();
  const rows = (v.st >= 0 ? live.filter((r) => phases(r).some((p) => WAY[v.st].k.includes(p))) : all.filter(TEST[v.f])).filter((r) => match(v.q, rno(r), r.emp, r.dept, r.pos, r.lines.map((l) => l.inv + ' ' + l.type).join(' ')));
  const bare = can('settings') && S.ready && (!S.org.name || S.org.name === ORG0.name || !S.org.it);
  return (
    <>
      <div className={head}>
        <h1>Заявки</h1>
        <div className={actions}>
          {all.length > 0 && <Find value={v.q} onChange={(q) => upd({ ...v, q })} hint="Номер, сотрудник, отдел" label="Поиск заявок" />}
          <HireButton />{can('req.create') && S.ready && <button type="button" className={btn.hot} onClick={() => newRequest()}><Plus size={18} />Новая заявка</button>}
        </div>
      </div>
      {bare && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">В документы попадают реквизиты из настроек, а они не заполнены: сейчас там «{S.org.name || 'пусто'}»{!S.org.it && ', ответственный IT-отдела не указан'}. <a href="#nastroiki">Заполнить реквизиты</a></p>}
      {!S.ready ? <Loading /> : !all.length ? (
        <div className={tblBox}><div className={empty}><p>{can('req.create') ? 'Заявок пока нет. Создайте первую: укажите сотрудника и что ему нужно, остальное сделает NavTech.' : 'Заявок пока нет.'}</p>{!S.me && <button type="button" onClick={sample}>Загрузить пример</button>}</div></div>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-5 overflow-hidden rounded-xl border border-rule bg-card max-md:hidden" role="group" aria-label="Открытые заявки по шагам">
            {WAY.slice(0, 5).map((w, i) => {
              const here = live.filter((r) => phases(r).some((p) => w.k.includes(p))), late = here.some(isLate), on = v.st === i;
              return (
                <button key={w.t} type="button" aria-pressed={on} disabled={!here.length && !on} title={w.k.map((k) => PHASE[k][0]).join(', ')} onClick={() => upd({ ...v, st: on ? -1 : i })} className={cx('min-h-15 flex-col gap-0 rounded-none border-0 border-r border-r-rule px-1 py-2 last:border-r-0 disabled:opacity-100', on ? 'bg-sel hover:bg-sel' : !here.length && 'hover:bg-card')}>
                  <span className={cx('text-lg leading-tight font-semibold tabular-nums', !here.length ? 'text-mute/60' : late ? 'text-bad' : 'text-accink')}>{here.length}</span>
                  <span className={cx('text-2xs font-normal', here.length ? 'text-ink' : 'text-mute')}>{w.t}</span>
                </button>
              );
            })}
          </div>
          <div className="mb-3">
            {v.st >= 0 ? <div className="flex items-center gap-3"><span>Шаг «{WAY[v.st].t}»</span><button type="button" className={btn.link} onClick={() => upd({ ...v, st: -1 })}>Показать все</button></div>
              : <Chips label="Фильтр заявок" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.filter(([k]) => k !== 'mine' || D.length).map(([k, l, t]) => [k, l, all.filter(TEST[k]).length, t])} />}
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack)}>
              <thead><tr><th>Номер</th><th>Сотрудник</th><th className="sm:max-lg:hidden">Подразделение</th><th>Оборудование</th><th>Сейчас</th><th>Нужно к</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const ph = phase(r), ready = r.lines.filter((l) => ['Зарезервировано', 'Готово к выдаче', 'Выдано', 'Возвращено'].includes(l.st)).length;
                  return (
                    <tr key={r.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go('z-' + r.id); }}>
                      <td className="whitespace-nowrap tabular-nums" data-l="Номер"><span><a className="font-medium" href={'#z-' + r.id}>{rno(r)}</a><Smp on={r.sample} /></span></td>
                      <td data-l="Сотрудник"><span><span className="font-medium">{r.emp || 'Не указан'}</span>{r.pos && <span className={cx(note, 'block')}>{r.pos}</span>}{r.dept && <span className={cx(note, 'hidden sm:max-lg:block')}>{r.dept}</span>}</span></td>
                      <td className="sm:max-lg:hidden" data-l="Подразделение">{r.dept || <span className="text-mute">не указано</span>}</td>
                      <td data-l="Оборудование"><span>{(r.lines.length ? r.lines.map((l) => l.type) : r.need).join(', ')}{isOpen(r) && r.lines.length > 0 && <span className={cx(note, 'block')}>есть {ready} из {r.lines.length}</span>}</span></td>
                      <td data-l="Сейчас"><span><NowTag r={r} />{isOpen(r) && <span className={cx(note, 'mt-1 block')}><span className={isMine(r) ? 'font-medium text-accink' : undefined}>{PHASE[ph][1]}</span>{idleDays(r) > 2 && ', без движения ' + days(idleDays(r))}</span>}</span></td>
                      <td className="whitespace-nowrap" data-l="Нужно к"><span>{fd(r.due) || <span className="text-mute">без срока</span>}{dueText(r) && <span className={cx('block text-xs', isLate(r) ? 'font-medium text-bad' : 'text-mute')}>{dueText(r)}</span>}</span></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6} className="text-mute">{v.q ? 'По запросу «' + v.q + '» ничего не найдено.' : v.f === 'mine' && v.st < 0 ? 'Сейчас вас ничего не ждёт.' : 'В этом разделе заявок нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
