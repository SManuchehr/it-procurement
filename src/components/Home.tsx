// The first page: what waits for this person, then the figures their role works with.
import type { ReactNode } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { S } from '../lib/store';
import { duty, forecast, forMe, idleDays, isLate, isOpen, PHASE, phase, phases, rno, spentBy, yearBuds, type Phase } from '../lib/logic';
import { compare, overGuide } from '../lib/buy';
import { accessOf, unsettled } from '../lib/leave';
import { can, role, scope, writer } from '../lib/roles';
import { left, sum, sumC } from '../lib/money';
import { aName, FIX, FREE, OFF, RES, type Req } from '../lib/model';
import { days, daysTo, fd, money } from '../lib/util';
import { AssetTag, Inv, Loading, NowTag } from './bits';
import { BudLine } from './Budget';
import { showBoard } from './Board';
import { newRequest } from './ReqForm';
import { HrFile } from './HrFile';
import { HireButton } from './HireForm';
import { lateEta, offerOf } from './Purchases';
import { dueText } from './Request';
import { openMove } from './MoveDialog';
import { showPerson } from './Staff';
import { btn, cx, head, note, panel, stack, tbl } from '../ui';

const Row = ({ href, main, sub, side, bad }: { href: string; main: ReactNode; sub?: ReactNode; side?: ReactNode; bad?: boolean }) => (
  <li><a href={href} className="flex items-baseline justify-between gap-4 rounded-lg px-2 py-1.5 text-ink no-underline hover:bg-soft"><span><span className="font-medium">{main}</span>{sub && <span className={cx(note, 'block')}>{sub}</span>}</span>{side && <span className={cx('shrink-0 text-right text-xs', bad ? 'font-medium text-bad' : 'text-mute')}>{side}</span>}</a></li>
);
const List = ({ children }: { children: ReactNode }) => <ul className="-mx-2 m-0 mt-1 grid list-none gap-0.5 p-0">{children}</ul>;
const need = (r: Req) => (r.lines.length ? r.lines.map((l) => l.type) : r.need).join(', ').toLowerCase();

/** Tasks of the role, grouped by what has to be done. */
function Tasks() {
  const D = duty(), open = Object.values(S.reqs).filter(isOpen).sort((a, b) => (isLate(b) ? 1 : 0) - (isLate(a) ? 1 : 0) || ((a.due || '9') < (b.due || '9') ? -1 : 1));
  const G = D.map((p) => [p, open.filter((r) => phases(r).includes(p) && forMe(r, p))] as [Phase, Req[]]).filter(([, L]) => L.length), back = can('repair') ? Object.values(S.assets).filter((a) => a.chk) : [], fix = can('repair') || can('stock') ? Object.values(S.repairs).filter((x) => x.status === 'new').sort((a, b) => (a.made < b.made ? -1 : 1)) : [];
  // Whoever takes equipment back sees who still has some; whoever keeps the list sees who can be finished; access is closed by those who give it.
  const out = Object.values(S.staff).filter((p) => p.leave && (p.gone ? can('access') && accessOf(p) : can('staff') || (can('stock') && unsettled(p).eq.length))).sort((a, b) => (a.leave! < b.leave! ? -1 : 1));
  if (!G.length && !back.length && !fix.length && !out.length) return <section className={panel}><h2>Ждёт вас</h2><p className="mt-2 text-mute">Сейчас ничего. Новые задачи появятся здесь сами.</p></section>;
  return (
    <section className={panel}>
      <h2 className="mb-1">Ждёт вас</h2>
      <div className="grid gap-4">
        {G.map(([p, L]) => <div key={p}><h3 className="mt-3">{PHASE[p][0]} <span className="font-normal text-mute tabular-nums">{L.length}</span></h3>
          <List>{L.slice(0, 6).map((r) => { const pur = ['finance', 'order', 'delivery', 'offers'].includes(p) && Object.values(S.purs).find((z) => z.req === r.id && z.status === ({ offers: 'draft', finance: 'approval', order: 'approved', delivery: 'ordered' } as Record<string, string>)[p]); return <Row key={r.id} href={pur ? '#p-' + pur.id : '#z-' + r.id} main={r.emp} sub={rno(r) + ' · ' + r.dept + ' · ' + need(r)} bad={isLate(r)} side={p === 'delivery' && pur ? 'поставка ' + fd(pur.order?.eta) : dueText(r) || (idleDays(r) > 2 ? 'без движения ' + days(idleDays(r)) : '')} />; })}</List>
          {L.length > 6 && <button type="button" className={cx(btn.link, 'mt-1')} onClick={() => showBoard('mine')}>Ещё {L.length - 6}</button>}</div>)}
        {out.length > 0 && <div><h3 className="mt-3">Увольняются <span className="font-normal text-mute tabular-nums">{out.length}</span></h3><ul className="-mx-2 m-0 mt-1 grid list-none gap-0.5 p-0">{out.slice(0, 8).map((p) => { const u = unsettled(p), late = !p.gone && daysTo(p.leave)! < 0; return <li key={p.id}><a href="#shtat" onClick={() => showPerson(p.id)} className="flex items-baseline justify-between gap-4 rounded-lg px-2 py-1.5 text-ink no-underline hover:bg-soft"><span><span className="font-medium">{p.name}</span><span className={cx(note, 'block')}>{p.gone ? 'закрыть доступ в приложение' : u.eq.length ? 'принять техники: ' + u.eq.length : u.reqs.length ? 'закрыть заявки: ' + u.reqs.length : 'всё сдано, можно завершить'}</span></span><span className={cx('shrink-0 text-right text-xs', late ? 'font-medium text-bad' : 'text-mute')}>{fd(p.gone || p.leave)}</span></a></li>; })}</ul></div>}
        {fix.length > 0 && <div><h3 className="mt-3">Заявки на ремонт <span className="font-normal text-mute tabular-nums">{fix.length}</span></h3><List>{fix.slice(0, 8).map((x) => <Row key={x.id} href={'#a-' + encodeURIComponent(S.assets[x.asset]?.inv || x.inv)} main={x.name} sub={x.txt} side={x.holder || x.who} />)}</List></div>}
        {back.length > 0 && <div><h3 className="mt-3">Проверить возвращённое <span className="font-normal text-mute tabular-nums">{back.length}</span></h3><ul className="m-0 mt-1 grid list-none gap-1 p-0">{back.slice(0, 6).map((a) => <li key={a.id}><button type="button" className={cx(btn.quiet, '-ml-2 px-2 font-normal text-ink')} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv>{aName(a)}</button></li>)}</ul></div>}
      </div>
    </section>
  );
}

function MyReqs() {
  const hr = scope() === 'all', R = Object.values(S.reqs).filter((r) => !hr || r.hire || r.creator === S.me?.email).sort((a, b) => b.year - a.year || b.no - a.no), emp = scope() === 'own';
  return (
    <section className={panel}><h2 className="mb-2">{hr ? 'Новые сотрудники' : emp ? 'Мои заявки' : 'Заявки подразделения'}</h2>
      {!R.length ? <p className="text-mute">{hr ? 'Оформите первого: заявка на технику создастся сама.' : emp ? 'Заявок на ваше имя нет.' : 'Заявок пока нет.'}</p> : <div className="overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Заявка</th><th>Сейчас</th><th>Готовность</th><th>Комментарий NavTech</th></tr></thead><tbody>{R.slice(0, 20).map((r) => { const ph = phase(r), eta = r.eta && isOpen(r) ? fd(r.eta) : ''; return (
        <tr key={r.id}><td data-l="Заявка"><span><a className="font-medium" href={'#z-' + r.id}>{r.emp}</a><span className={cx(note, 'block')}>{rno(r)} · {need(r)}</span></span></td><td data-l="Сейчас"><span><NowTag r={r} />{isOpen(r) && <span className={cx(note, 'mt-1 block')}>{PHASE[ph][1]}</span>}</span></td>
          <td className="whitespace-nowrap" data-l="Готовность"><span>{!isOpen(r) ? '' : eta ? 'поставка ' + eta : r.due ? 'нужно к ' + fd(r.due) : 'без срока'}{isLate(r) && <span className="block text-xs font-medium text-bad">{dueText(r)}</span>}</span></td><td data-l="Комментарий">{r.note || r.excWhy || ''}</td></tr>); })}</tbody></table></div>}
    </section>
  );
}
function MyAssets() {
  const A = Object.values(S.assets).filter((a) => a.holder);
  return <section className={panel}><h2 className="mb-2">{scope() === 'own' ? 'Моё оборудование' : 'Оборудование подразделения'}</h2>{!A.length ? <p className="text-mute">Оборудования нет.</p> : <ul className="m-0 grid list-none gap-2 p-0">{A.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1"><a href={'#a-' + encodeURIComponent(a.inv)} aria-label={'Открыть ' + a.inv}><Inv>{a.inv}</Inv></a><span className="flex-1 basis-40">{aName(a)}<span className={cx(note, 'block')}>{[scope() !== 'own' && a.holder, a.sn && 'S/N ' + a.sn, a.war && 'гарантия до ' + fd(a.war)].filter(Boolean).join(' · ')}</span></span><AssetTag a={a} /></li>)}</ul>}</section>;
}

function Approvals() {
  const P = Object.values(S.purs).filter((p) => p.status === 'approval');
  if (!P.length) return <section className={panel}><h2>Закупки на утверждение</h2><p className="mt-2 text-mute">Сейчас решать нечего.</p></section>;
  return <section className={panel}><h2 className="mb-2">Закупки на утверждение <span className="font-normal text-mute">{P.length}</span></h2><div className="overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Закупка</th><th>Рекомендовано</th><th className="text-right!">Сумма</th><th>На что смотреть</th></tr></thead><tbody>{P.map((p) => { const o = offerOf(p), g = overGuide(p, o), L = compare(p, S.reqs[p.req]); return (
    <tr key={p.id}><td data-l="Закупка"><span><a className="font-medium" href={'#p-' + p.id}>{p.no}</a><span className={cx(note, 'block')}>{p.emp}, {p.dept}: {p.lines.map((l) => l.type.toLowerCase()).join(', ')}</span></span></td><td data-l="Рекомендовано">{o?.sup}</td><td className="text-right whitespace-nowrap tabular-nums" data-l="Сумма">{sum(o?.sum, o?.cur)}</td>
      <td data-l="На что смотреть"><span>Предложений: {p.offers.length}{p.recWhy && <span className="block text-xs text-wait">не самое дешёвое</span>}{g.length > 0 && <span className="block text-xs text-wait">выше ориентира на {Math.max(...g.map((x) => x.pc))}%</span>}{L.find((s) => s.i === p.rec)?.flags.map((f) => <span key={f} className="block text-xs text-wait">{f}</span>)}</span></td></tr>); })}</tbody></table></div></section>;
}
function Money() {
  const y = new Date().getFullYear(), B = yearBuds(y);
  return <section className={panel}><div className="mb-3 flex items-baseline justify-between gap-3"><h2>Бюджет {y}</h2><a href="#budget" className="inline-flex items-center gap-1">Подробно<ArrowRight size={14} /></a></div>{!B.length ? <p className="text-mute">Бюджета на {y} год нет. Закупки утвердить можно, их сумма уйдёт в минус.</p> : <div className="grid gap-5">{B.map((b) => <div key={b.id}>{B.length > 1 && <h3 className="mb-2">{b.name}</h3>}<BudLine b={b} />{left(b) >= 0 && left(b) < b.total * 0.1 && <p className="mt-2 text-xs font-medium text-wait">Свободно меньше 10% плана: {sumC(left(b), b.cur)}</p>}</div>)}</div>}</section>;
}
function Deliveries() {
  const P = Object.values(S.purs).filter((p) => p.status === 'ordered').sort((a, b) => ((a.order?.eta || '9') < (b.order?.eta || '9') ? -1 : 1)); if (!P.length) return null;
  return <section className={panel}><h2 className="mb-1">Ожидаем поставки</h2><List>{P.slice(0, 8).map((p) => { const n = daysTo(p.order?.eta); return <Row key={p.id} href={'#p-' + p.id} main={offerOf(p)?.sup} sub={p.no + ' · ' + p.lines.map((l) => l.type.toLowerCase()).join(', ') + ' · ' + p.emp} bad={lateEta(p)} side={n === null ? 'без срока' : n < 0 ? 'опоздание ' + days(n) : fd(p.order!.eta)} />; })}</List></section>;
}
function Stock() {
  const m: Record<string, [number, number, number, number]> = {}; for (const a of Object.values(S.assets)) if (a.status !== OFF) { const v = (m[a.type || 'Другое'] ||= [0, 0, 0, 0]); v[a.status === FREE ? 0 : a.status === RES ? 1 : a.status === FIX ? 2 : 3]++; }
  const L = Object.entries(m).sort((a, b) => b[1][0] - a[1][0] || (a[0] < b[0] ? -1 : 1)), n = 'text-right tabular-nums';
  return <section className={panel}><div className="mb-2 flex items-baseline justify-between gap-3"><h2>Склад</h2><a href="#reestr" className="inline-flex items-center gap-1">Реестр<ArrowRight size={14} /></a></div>{!L.length ? <p className="text-mute">В реестре пусто.</p> : <div className="overflow-x-auto"><table className={tbl}><thead><tr><th>Тип</th><th className="text-right!">Свободно</th><th className="text-right!">Резерв</th><th className="text-right!">Ремонт</th><th className="text-right!">Другое</th></tr></thead><tbody>{L.slice(0, 8).map(([k, v]) => <tr key={k}><td>{k}</td><td className={cx(n, v[0] ? 'font-semibold text-ok' : 'text-mute')}>{v[0]}</td>{v.slice(1).map((x, i) => <td key={i} className={cx(n, !x && 'text-mute')}>{x}</td>)}</tr>)}</tbody></table></div>}</section>;
}
function Company() {
  const y = new Date().getFullYear(), cur = yearBuds(y)[0]?.cur || S.org.cur, D = spentBy(y, (p) => p.dept, cur), top = D[0]?.[1] || 1, f = forecast(), R = Object.values(S.purs).filter((p) => p.status === 'received' && p.year === y), saved_ = R.reduce((s, p) => s + (p.sumB - p.fact), 0);
  return <section className={panel}><h2 className="mb-3">Расходы и потребность</h2>
    {D.length > 0 && <><h3 className="mb-2">По подразделениям, {cur}</h3><ul className="m-0 mb-4 grid list-none gap-2 p-0">{D.slice(0, 8).map(([k, n]) => <li key={k}><span className="flex justify-between gap-3"><span>{k}</span><span className="tabular-nums">{money(n)}</span></span><span className="mt-1 block h-1.5 rounded-full bg-acc" style={{ width: Math.max(2, (n / top) * 100) + '%' }} aria-hidden="true" /></li>)}</ul></>}
    <p>{f.n ? <>Предстоит купить позиций: <b>{f.n}</b>{Object.keys(f.by).length > 0 && ', примерно ' + Object.entries(f.by).map(([c, n]) => sum(n, c)).join(' + ')}{f.blank > 0 && ' (без ориентира цены: ' + f.blank + ')'}.</> : 'Непокрытой потребности сейчас нет.'}</p>
    {R.length > 0 && <p className="mt-1.5">Закупок завершено за год: <b>{R.length}</b>{saved_ > 0 && ', экономия к утверждённым суммам ' + sumC(saved_)}.</p>}</section>;
}

const HELLO = { dept: 'Обзор подразделения', own: 'Моё рабочее место', all: 'Обзор' };
export function Home() {
  // The page follows the rights, so that roles added by the superadministrator get a sensible one too.
  const r = scope(), money_ = can('commerce'), hands = can('stock') || can('repair'), hr = can('hire') && !can('req.process'), doer = hands || duty().some((p) => p !== 'finance' && p !== 'back');
  return (
    <>
      <div className={head}><h1>{HELLO[r]}</h1><HireButton />{can('req.create') && S.ready && <button type="button" className={btn.hot} onClick={() => newRequest()}><Plus size={18} />Новая заявка</button>}</div>
      {!S.ready ? <Loading /> : r !== 'all' ? <div className="grid gap-4">{r === 'dept' && !S.me?.dept && <p className="rounded-lg bg-waitbg px-4 py-2.5">Вам ещё не назначено подразделение. Попросите администратора указать его в «Настройки → Доступ».</p>}{r === 'own' && <MyAssets />}<MyReqs />{r === 'dept' && <MyAssets />}</div> : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="grid gap-4">{(doer || !money_) && <Tasks />}{hr && <HrFile brief />}{hr && <MyReqs />}{money_ && !doer && <Approvals />}{money_ && (!doer || role() === 'admin') && <Company />}</div>
          <div className="grid gap-4">{money_ && (!can('stock') || can('buy')) && <Money />}{money_ && <Deliveries />}{(hands || !writer() || (!money_ && !hr)) && <Stock />}</div>
        </div>
      )}
    </>
  );
}
