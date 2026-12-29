// Blocks of the overview: figures, equipment by type, movement by month, departments, steps of requests, latest actions. Every figure opens its list.
import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { S } from '../lib/store';
import { byDept, fleet, flow, holders, PLACES, scale, worth, type Place } from '../lib/dash';
import { isLate, isOpen, phases, WAY, yearBuds } from '../lib/logic';
import { left, sum, sumC } from '../lib/money';
import { can } from '../lib/roles';
import { NONE } from '../lib/register';
import { BAD, FIX } from '../lib/model';
import { showBoard, showStep } from './Board';
import { showRegistry } from './Registry';
import { go } from './nav';
import { cx, note, panel } from '../ui';

const FILL: Record<Place, string> = { use: 'bg-c-use', free: 'bg-c-free', res: 'bg-c-res', fix: 'bg-c-fix' };
const units = () => Object.values(S.assets);
const bare = 'min-h-0! rounded-md border-0 bg-transparent p-0 text-left font-normal';
const Key = ({ c }: { c: string }) => <span className={cx('size-2.5 shrink-0 rounded-[3px]', c)} aria-hidden="true" />;
const More = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} className="inline-flex shrink-0 items-center gap-1 text-xs">{children}<ArrowRight size={14} /></a>;
const Top = ({ t, side }: { t: string; side?: ReactNode }) => <div className="mb-4 flex items-baseline justify-between gap-3"><h2>{t}</h2>{side}</div>;

type Fig = { t: string; v: ReactNode; sub?: ReactNode; bad?: boolean; wait?: boolean; part?: number; on: () => void };
/** The figures of the role in one strip. */
export function Figures({ fin }: { fin: boolean }) {
  const A = units(), F = fleet(A), open = Object.values(S.reqs).filter(isOpen), late = open.filter(isLate).length, pc = (n: number) => (F.n ? n / F.n : 0), y = new Date().getFullYear(), cur = S.org.cur;
  const cost = can('commerce') ? worth(A, cur) : null, B = yearBuds(y), wait = Object.values(S.purs).filter((p) => p.status === 'approval').length, people = holders(A);
  const reqs: Fig = { t: 'Открытые заявки', v: open.length, bad: late > 0, sub: late ? 'просрочено: ' + late : open.length ? 'все в срок' : 'новых нет', on: () => showBoard(late ? 'late' : 'act') };
  const all: Fig = { t: 'Техника на учёте', v: F.n, sub: cost?.sum ? 'на ' + sum(Math.round(cost.sum), cur) : F.types.length ? 'типов: ' + F.types.length : 'реестр пуст', on: () => showRegistry('reg') };
  const L: Fig[] = fin ? [
    { t: 'Закупки на утверждение', v: wait, wait: wait > 0, sub: wait ? 'ждут решения' : 'решать нечего', on: () => go('zakupki') },
    B.length === 1 ? { t: 'Свободно в бюджете', v: sumC(left(B[0])), bad: left(B[0]) < 0, sub: B[0].cur + ', план ' + sumC(B[0].total), on: () => go('budget') } : { t: 'Бюджеты ' + y, v: B.length, sub: B.length ? 'действуют' : 'ещё не созданы', on: () => go('budget') },
    all, reqs,
  ] : [
    reqs, all,
    { t: 'У сотрудников', v: F.by.use, part: pc(F.by.use), sub: people ? 'человек: ' + people : 'никому не выдано', on: () => showRegistry('use') },
    { t: 'Свободно на складе', v: F.by.free, part: pc(F.by.free), sub: F.by.res ? 'в резерве: ' + F.by.res : 'можно выдать', on: () => showRegistry('free') },
    { t: 'Ремонт и проверка', v: F.by.fix, wait: F.by.fix > 0, sub: F.by.fix ? ([['в ремонте', A.filter((a) => a.status === FIX && !a.chk).length], ['проверить', A.filter((a) => a.chk).length], ['неисправно', A.filter((a) => a.status === BAD && !a.chk).length]] as const).filter((x) => x[1]).map(([t, n]) => t + ': ' + n).join(', ') : 'всё исправно', on: () => showFix() },
  ];
  return (
    <section aria-label="Показатели" className={cx('mb-4 grid gap-px overflow-hidden rounded-xl border border-rule bg-rule', fin ? 'grid-cols-4 max-lg:grid-cols-2' : 'grid-cols-5 max-lg:grid-cols-6 max-sm:grid-cols-2')}>
      {L.map((f, i) => (
        <button key={f.t} type="button" onClick={f.on} className={cx('group flex-col items-start justify-start gap-0 rounded-none border-0 bg-card px-5 py-4 text-left font-normal hover:bg-soft focus-visible:-outline-offset-2 max-sm:px-4 max-sm:py-3', !fin && (i < 2 ? 'max-lg:col-span-3 max-sm:col-span-1' : 'max-lg:col-span-2 max-sm:col-span-1'), !fin && i === 0 && 'max-sm:col-span-2')}>
          <span className="flex w-full items-center justify-between gap-2 text-xs text-mute">{f.t}<ArrowRight size={14} className="opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" /></span>
          <span className={cx('mt-1.5 text-3xl leading-tight font-semibold tracking-[-0.02em]', f.bad ? 'text-bad' : 'text-ink')}>{f.v}{f.part !== undefined && F.n > 0 && <span className="ml-2 text-sm font-normal tracking-normal text-mute">{Math.round(f.part * 100)}%</span>}</span>
          <span className={cx('mt-0.5 text-xs', f.bad ? 'font-medium text-bad' : f.wait ? 'font-medium text-wait' : 'text-mute')}>{f.sub}</span>
        </button>
      ))}
    </section>
  );
}
const showFix = () => { const A = units(); showRegistry(A.some((a) => a.status === FIX) ? 'fix' : A.some((a) => a.chk) ? 'chk' : A.some((a) => a.status === BAD) ? 'bad' : 'reg'); };
const OPEN: Record<Place, () => void> = { use: () => showRegistry('use'), free: () => showRegistry('free'), res: () => showRegistry('res'), fix: showFix };
const words = (by: Record<Place, number>) => PLACES.filter(([k]) => by[k]).map(([k, l]) => l.toLowerCase() + ' ' + by[k]).join(', ');

/** The whole park in one bar, then the same by type. */
export function Park() {
  const F = fleet(units()), top = F.types[0]?.n || 1, L = F.types.slice(0, 10), rest = F.types.length - L.length;
  return (
    <section className={panel}><Top t="Оборудование" side={<More href="#reestr">Реестр</More>} />
      {!F.n ? <p className="text-mute">В реестре пусто. Добавьте технику, и здесь появится сводка.</p> : <>
        <div className="flex h-7 gap-0.5" role="img" aria-label={'Всего ' + F.n + ': ' + words(F.by)}>{PLACES.filter(([k]) => F.by[k]).map(([k, l]) => { const p = F.by[k] / F.n; return <span key={k} title={l + ': ' + F.by[k] + ' (' + Math.round(p * 100) + '%)'} className={cx('flex min-w-1.5 items-center rounded-sm text-xs font-semibold', k === 'res' ? 'text-[#1b1305]' : 'text-white', p >= 0.09 && 'px-2', FILL[k])} style={{ flex: F.by[k] + ' 1 0' }}>{p >= 0.09 && Math.round(p * 100) + '%'}</span>; })}</div>
        <div className="mt-3 mb-5 flex flex-wrap gap-x-5 gap-y-1.5">{PLACES.filter(([k]) => F.by[k]).map(([k, l]) => <button key={k} type="button" className={cx(bare, 'gap-2 text-xs hover:underline')} onClick={OPEN[k]}><Key c={FILL[k]} />{l}<b className="font-semibold tabular-nums">{F.by[k]}</b></button>)}</div>
        <div className="grid gap-x-4 text-xs text-mute sm:grid-cols-[minmax(110px,170px)_1fr_64px_44px]" aria-hidden="true"><span className="max-sm:hidden">Тип</span><span className="max-sm:hidden" /><span className="text-right max-sm:hidden">Свободно</span><span className="text-right max-sm:hidden">Всего</span></div>
        <ul className="-mx-2 m-0 mt-1 list-none p-0">{L.map((t) => (
          <li key={t.type}><button type="button" title={t.type + ': ' + words(t.by)} aria-label={t.type + ', всего ' + t.n + ': ' + words(t.by) + '. Открыть в реестре'} onClick={() => showRegistry('reg', { type: t.type })} className="grid min-h-0! w-full grid-cols-[minmax(110px,170px)_1fr_64px_44px] items-center gap-x-4 rounded-lg border-0 bg-transparent px-2 py-2 text-left font-normal hover:bg-soft max-sm:grid-cols-[1fr_auto_auto] max-sm:gap-y-1.5 pointer-coarse:py-2.5">
            <span className="truncate">{t.type === NONE ? 'Не указан' : t.type}</span>
            <span className="max-sm:order-4 max-sm:col-span-3"><span className="flex h-2.5 gap-0.5" style={{ width: Math.max(3, (t.n / top) * 100) + '%' }}>{PLACES.filter(([k]) => t.by[k]).map(([k]) => <span key={k} className={cx('min-w-1 rounded-[3px]', FILL[k])} style={{ flex: t.by[k] + ' 1 0' }} />)}</span></span>
            <span className={cx('text-right tabular-nums', t.by.free ? 'text-ink' : 'text-mute')}><span className="text-xs text-mute sm:hidden">свободно </span>{t.by.free}</span>
            <span className="text-right font-semibold tabular-nums">{t.n}</span>
          </button></li>))}</ul>
        {rest > 0 && <button type="button" className={cx(bare, 'mt-2 text-xs text-accink underline')} onClick={() => showRegistry('reg')}>Ещё типов: {rest}</button>}
      </>}
    </section>
  );
}

const MON = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], mon = (m: string) => MON[+m.slice(5) - 1], full = (m: string) => mon(m) + ' ' + m.slice(0, 4);
/** Units registered and handed out over a year. */
export function Flow() {
  const L = flow(units()), max = Math.max(...L.map((x) => Math.max(x.in, x.out))), T = scale(max), top = T[T.length - 1], sums = L.reduce((s, x) => ({ in: s.in + x.in, out: s.out + x.out }), { in: 0, out: 0 }); if (!max) return null;
  return (
    <section className={panel}><Top t="Движение за 12 месяцев" />
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-xs"><span className="inline-flex items-center gap-2"><Key c={FILL.free} />Поставлено на учёт<b className="font-semibold">{sums.in}</b></span><span className="inline-flex items-center gap-2"><Key c={FILL.use} />Выдано и закреплено<b className="font-semibold">{sums.out}</b></span></div>
      <div className="flex gap-2">
        <div className="relative w-7 shrink-0 text-right text-2xs text-mute tabular-nums" style={{ height: 168 }} aria-hidden="true">{T.map((t) => <span key={t} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: (t / top) * 100 + '%' }}>{t}</span>)}</div>
        <div className="relative flex-1" role="img" aria-label={'По месяцам. ' + L.filter((x) => x.in || x.out).map((x) => full(x.m) + ': на учёт ' + x.in + ', выдано ' + x.out).join('; ')}>
          <div className="absolute inset-x-0 top-0" style={{ height: 168 }}>{T.map((t) => <span key={t} className="absolute inset-x-0 h-px bg-rule" style={{ bottom: (t / top) * 100 + '%' }} />)}</div>
          <div className="relative flex">{L.map((x, i) => (
            <div key={x.m} className="group relative flex-1">
              <div className="flex items-end justify-center gap-0.5 rounded-t-md group-hover:bg-soft/70" style={{ height: 168 }}>{([['in', FILL.free], ['out', FILL.use]] as const).map(([k, c]) => <span key={k} className={cx('w-[34%] max-w-5 rounded-t-sm', c)} style={{ height: x[k] ? Math.max(1.5, (x[k] / top) * 100) + '%' : 0 }} />)}</div>
              <div className={cx('mt-1.5 text-center text-2xs whitespace-nowrap text-mute', (L.length - 1 - i) % 2 === 1 && 'max-sm:invisible')}>{mon(x.m)}</div>
              <div className={cx('pointer-events-none absolute bottom-full z-3 mb-1 hidden w-max rounded-lg border border-rule bg-card px-3 py-2 text-xs shadow-pop group-hover:block', i < 3 ? 'left-0' : i > 8 ? 'right-0' : 'left-1/2 -translate-x-1/2')}>
                <p className="mb-1 text-mute">{full(x.m)}</p>{([['На учёт', x.in, FILL.free], ['Выдано', x.out, FILL.use], ['Возвращено', x.back, '']] as const).filter((z, j) => j < 2 || z[1]).map(([l, n, c]) => <p key={l} className="flex items-center gap-2"><span className={cx('h-0.5 w-3 rounded-full', c)} /><b className="min-w-5 font-semibold tabular-nums">{n}</b><span className="text-mute">{l}</span></p>)}
              </div>
            </div>))}</div>
        </div>
      </div>
      <details className="mt-3 text-xs"><summary className="cursor-pointer text-accink">Таблицей</summary><table className="mt-2 w-full border-collapse [&_td]:border-t [&_td]:border-t-rule [&_td]:py-1.5 [&_td+td]:text-right [&_td+td]:tabular-nums [&_th]:pb-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:text-mute [&_th+th]:text-right"><thead><tr><th>Месяц</th><th>На учёт</th><th>Выдано</th><th>Возвращено</th></tr></thead><tbody>{L.filter((x) => x.in || x.out || x.back).reverse().map((x) => <tr key={x.m}><td>{full(x.m)}</td><td>{x.in}</td><td>{x.out}</td><td>{x.back}</td></tr>)}</tbody></table></details>
    </section>
  );
}

const Line = ({ t, n, top, bad, sub, on, c }: { t: string; n: number; top: number; bad?: boolean; sub?: string; on: () => void; c: string }) => (
  <li><button type="button" onClick={on} className="grid min-h-0! w-full justify-stretch gap-1.5 rounded-lg border-0 bg-transparent px-2 py-2 text-left font-normal hover:bg-soft pointer-coarse:py-2.5"><span className="flex items-baseline justify-between gap-3"><span>{t}{sub && <span className={cx('ml-2 text-xs', bad ? 'font-medium text-bad' : 'text-mute')}>{sub}</span>}</span><b className="font-semibold tabular-nums">{n}</b></span><span className="block h-2 rounded-[3px] bg-soft"><span className={cx('block h-full rounded-[3px]', c)} style={{ width: n ? Math.max(2, (n / top) * 100) + '%' : 0 }} /></span></button></li>
);
/** Who has the equipment. */
export function Depts() {
  const D = byDept(units()); if (!D.length) return null; const L = D.slice(0, 7), top = Math.max(...D.map((x) => x[1]));
  return <section className={panel}><Top t="Техника по подразделениям" /><ul className="-mx-2 -my-2 list-none p-0">{L.map(([k, n]) => <Line key={k} t={k || 'Без подразделения'} n={n} top={top} c={FILL.use} on={() => showRegistry('use', { dept: k || NONE })} />)}</ul>{D.length > L.length && <p className={cx(note, 'mt-3')}>Ещё подразделений: {D.length - L.length}</p>}</section>;
}
/** Open requests by the step they are at. */
export function Steps() {
  const O = Object.values(S.reqs).filter(isOpen); if (!O.length) return null;
  const L = WAY.slice(0, 5).map((w) => O.filter((r) => phases(r).some((p) => w.k.includes(p)))), top = Math.max(1, ...L.map((x) => x.length));
  return <section className={panel}><Top t="Заявки по шагам" side={<More href="#doska">Все заявки</More>} /><ul className="-mx-2 -my-2 list-none p-0">{L.map((x, i) => { const late = x.filter(isLate).length; return <Line key={WAY[i].t} t={WAY[i].t} n={x.length} top={top} c={FILL.use} bad={late > 0} sub={late ? 'просрочено: ' + late : ''} on={() => showStep(i)} />; })}</ul></section>;
}
/** The last lines of the log, without signing in and out. */
export function Latest() {
  if (!can('journal')) return null; const L = Object.values(S.journal).filter((x) => x.kind !== 'login' && x.kind !== 'logout').sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 6); if (!L.length) return null;
  return <section className={panel}><Top t="Последние действия" side={<More href="#zhurnal">Журнал</More>} /><ul className="m-0 list-none p-0">{L.map((x) => <li key={x.id} className="flex items-baseline justify-between gap-4 border-t border-t-rule py-2.5 first:border-t-0 first:pt-0 last:pb-0"><span><span className="font-medium">{x.act}</span><span className={cx(note, 'line-clamp-2 wrap-anywhere')}>{x.txt}</span></span><time dateTime={x.at} className="shrink-0 text-xs text-mute tabular-nums">{new Date(x.at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time></li>)}</ul></section>;
}
