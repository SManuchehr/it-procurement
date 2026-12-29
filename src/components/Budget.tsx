// Annual budgets: plan, spent, reserve and free money, with every operation behind them.
import { useState } from 'react';
import { ArrowLeftRight, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { act, S } from '../lib/store';
import { changeBudget, createBudget } from '../lib/buy';
import { forecast, spentBy } from '../lib/logic';
import { can } from '../lib/roles';
import { cents, CURS, fromC, left, sum, sumC } from '../lib/money';
import { fd, money, today } from '../lib/util';
import { LKIND, type Budget as Bud, type Ledger } from '../lib/model';
import { Bar, Drawer, L, Loading, StarNote, tag, typed } from './bits';
import { Del } from './Del';
import { BudTabs, Correct } from './BudgetOps';
import { sure } from './Sure';
import { Combo } from './Combo';
import { acts, btn, cx, empty, formGrid, head, note, panel, stack, tbl, tblBox } from '../ui';

const pc = (n: number, t: number) => (t ? Math.round((n / t) * 100) : 0);
/** New budget; revision of the sum and limits; details without money. */
type Mode = 'new' | 'rev' | 'card' | 'fix';
function Form({ b, mode, onClose, onRev }: { b?: Bud; mode: Mode; onClose: () => void; onRev: (b: Bud) => void }) {
  const card = mode !== 'rev', money_ = mode !== 'card', fresh = !!b && !b.approved;
  const [f, setF] = useState(() => ({ name: b?.name || 'IT-оборудование', year: String(b?.year || new Date().getFullYear()), cur: b?.cur || S.org.cur, item: b?.item || '', dept: b?.dept || 'IT-отдел', approved: b?.approved || (mode === 'card' ? '' : today()), status: mode === 'rev' && fresh ? 'Утверждён' : b?.status || ('Утверждён' as Bud['status']), total: b ? String(fromC(b.total)) : '', why: '' }));
  const [C, setC] = useState<[string, string][]>(() => Object.entries(b?.cats || {}).map(([k, c]) => [k, String(fromC(c.lim))])), [busy, setBusy] = useState(false);
  const I = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) }), cat = C.reduce((s, [, n]) => s + cents(n), 0), total = cents(f.total), d = b ? total - b.total : 0, used = b ? b.spent + b.reserved : 0, twin = mode === 'new' && Object.values(S.buds).find((z) => z.id === 'auto-' + f.year && !z.approved);
  const save = async () => {
    setBusy(true); const lims = Object.fromEntries(C.filter(([k]) => k.trim()).map(([k, n]) => [k.trim(), cents(n)]));
    const r = await sure<unknown>({ title: mode === 'rev' ? 'Пересмотреть бюджет?' : b ? 'Изменить данные бюджета?' : 'Создать бюджет?', text: mode === 'rev' ? 'Прежняя сумма, причина и ваше имя останутся в истории.' : undefined, bad: money_ && total < used, rows: [['Бюджет', f.name + ', ' + f.year], ['Было', mode === 'rev' ? sumC(b!.total, f.cur) : ''], [mode === 'rev' ? 'Станет' : 'Сумма', money_ ? sumC(total, f.cur) : ''], ['Изменение', d ? (d > 0 ? '+' : '−') + sumC(Math.abs(d), f.cur) : ''], ['Свободно станет', mode === 'rev' ? sumC(total - used, f.cur) : ''], ['Статус', f.status], ['Причина', f.why]], ok: mode === 'rev' ? 'Пересмотреть бюджет' : b ? 'Сохранить' : 'Создать бюджет' }, () => act<unknown>((t) => (b ? changeBudget(t, b.id, { name: f.name, item: f.item, dept: f.dept, approved: f.approved, status: f.status, total, lims }, f.why) : createBudget(t, { ...f, year: Number(f.year), total, cats: Object.fromEntries(Object.entries(lims).map(([k, lim]) => [k, { lim, reserved: 0, spent: 0 }])) })), 'Бюджет сохранён'));
    setBusy(false); if (r !== undefined) { typed.on = false; onClose(); }
  };
  return (
    <form className={formGrid} onSubmit={(e) => { e.preventDefault(); save(); }}>
      {twin && <p className="col-span-full rounded-lg bg-waitbg px-4 py-2.5">По {f.year} году уже есть закупки без бюджета: {sumC(twin.spent + twin.reserved, twin.cur)}. Чтобы они вошли в план, задайте сумму там. <button type="button" className={btn.link} onClick={() => onRev(twin)}>Задать сумму</button></p>}
      {card && <><L t="Название" wide req><input required {...I('name')} /></L>
      {!b && <><L t="Год" req><input required type="number" min="2020" max="2100" {...I('year')} /></L><L t="Валюта"><select {...I('cur')}>{[...new Set([S.org.cur, ...CURS])].map((c) => <option key={c}>{c}</option>)}</select></L></>}</>}
      {mode === 'rev' && <p className="col-span-full rounded-lg bg-soft px-4 py-3">Сейчас план <b className="tabular-nums">{sumC(b!.total, b!.cur)}</b>, занято закупками <b className="tabular-nums">{sumC(used, b!.cur)}</b>.{f.total !== '' && <> После пересмотра свободно <b className={cx('tabular-nums', total < used ? 'text-bad' : 'text-ok')}>{sumC(total - used, b!.cur)}</b>.</>}</p>}
      {money_ && <L t={(b ? 'Новая сумма, ' : 'Общая сумма, ') + f.cur} req><input required type="number" min="0" step="any" {...I('total')} /></L>}{card && <L t="Статья расходов"><input {...I('item')} /></L>}
      {card && <L t="Ответственное подразделение"><Combo list="dl-depts" value={f.dept} onChange={(v) => setF({ ...f, dept: v })} /></L>}{(card || fresh) && <L t="Дата утверждения" req={f.status === 'Утверждён'}><input required={f.status === 'Утверждён'} type="date" {...I('approved')} /></L>}
      {(card || fresh) && <L t="Статус"><select {...I('status')}>{['Утверждён', 'Проект', 'Закрыт'].map((s) => <option key={s}>{s}</option>)}</select></L>}
      {money_ && <fieldset className="col-span-full"><legend>Категории (не обязательно)</legend>
        <div className="grid gap-2">{C.map(([k, n], i) => { const u = b?.cats[k]; return <div key={i} className="flex gap-2"><input aria-label="Категория" placeholder="Категория" value={k} disabled={!!u && !!(u.reserved || u.spent)} onChange={(e) => setC(C.map((z, j) => (j === i ? [e.target.value, z[1]] : z)))} /><input aria-label="Лимит" type="number" min="0" step="any" className="w-36 flex-none" placeholder="Лимит" value={n} onChange={(e) => setC(C.map((z, j) => (j === i ? [z[0], e.target.value] : z)))} /><button type="button" className={btn.icon} aria-label="Убрать категорию" disabled={!!u && !!(u.reserved || u.spent)} onClick={() => setC(C.filter((_, j) => j !== i))}><X size={16} /></button></div>; })}</div>
        <button type="button" className={cx(btn.quiet, 'mt-1 -ml-2 px-2')} onClick={() => setC([...C, ['', '']])}><Plus size={16} />Категория</button>{C.length > 0 && <span className={cx(note, cat > total && 'text-bad!')}>распределено {sumC(cat)} из {sumC(total)}</span>}
      </fieldset>}
      {mode === 'rev' && <L t="Причина пересмотра" wide req><input required placeholder="Например: приказ № 12, дополнительное финансирование" {...I('why')} /></L>}
      <StarNote />
      <div className={acts}><button type="submit" className={btn.hot} disabled={busy}>{mode === 'rev' ? 'Пересмотреть бюджет' : b ? 'Сохранить' : 'Создать бюджет'}</button><button type="button" onClick={onClose}>Отмена</button>{d !== 0 && <span className={cx(note, 'self-center')}>{d > 0 ? '+' : '−'}{sumC(Math.abs(d), f.cur)}</span>}</div>
    </form>
  );
}

export const budLabel = (b: Bud) => 'План ' + sumC(b.total, b.cur) + ', потрачено ' + sumC(b.spent) + ', в резерве ' + sumC(b.reserved) + ', свободно ' + sumC(left(b));
/** Numbers of one budget in one line with the bar under them. */
export function BudLine({ b }: { b: Bud }) {
  const free = left(b);
  return (
    <div><Bar total={b.total} spent={b.spent} reserved={b.reserved} label={budLabel(b)} />
      <dl className="mt-3 mb-0 flex flex-wrap gap-x-8 gap-y-2 [&_dd]:m-0 [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-xs [&_dt]:text-mute">
        <div><dt>План</dt><dd>{sumC(b.total, b.cur)}</dd></div><div><dt className="flex items-center gap-1.5 before:size-2 before:rounded-full before:bg-acc before:content-['']">Потрачено</dt><dd>{sumC(b.spent)}</dd></div><div><dt className="flex items-center gap-1.5 before:size-2 before:rounded-full before:bg-[#c98a1b] before:content-['']">В резерве</dt><dd>{sumC(b.reserved)}</dd></div><div><dt>{free < 0 ? 'В минусе' : 'Свободно'}</dt><dd className={free < 0 ? 'text-bad' : 'text-ok'}>{sumC(free)}</dd></div>{b.total > 0 && <div><dt>Исполнено</dt><dd>{pc(b.spent, b.total)}%</dd></div>}
      </dl>
    </div>
  );
}

const when = (at: string) => new Date(at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
/** Every revision of the plan: what it was, what it became, why and by whom. Nobody can change these lines. */
function Revisions({ O, b }: { O: Ledger[]; b: Bud }) {
  // The oldest line first gives the running plan; lines written before revisions kept "was" are counted the same way.
  let plan = 0; const R = O.slice().reverse().map((o) => { const was = o.was ?? plan; plan = was + o.dTotal; return { o, was, now: plan }; }).filter(({ o }) => ['open', 'fund', 'move', 'edit', 'transfer'].includes(o.kind) || (o.kind === 'storno' && !o.dSpent)).reverse(), n = 'text-right whitespace-nowrap tabular-nums';
  if (!R.length) return <p className="mt-2 text-mute">Сумму ещё не задавали.</p>;
  return <div className="mt-2 overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Когда</th><th>Что сделано</th><th className="text-right!">Было</th><th className="text-right!">Стало</th><th>Кто</th></tr></thead><tbody>{R.map(({ o, was, now }) => <tr key={o.id}><td className="whitespace-nowrap tabular-nums" data-l="Когда">{when(o.at)}</td><td className="min-w-32" data-l="Что сделано"><span>{LKIND[o.kind]}<span className={cx(note, 'block wrap-break-word')}>{o.txt}</span>{o.diff && <span className={cx(note, 'block wrap-break-word')}>{o.diff}</span>}</span></td><td className={n} data-l="Было">{o.kind === 'open' ? '—' : sumC(was)}</td><td className={n} data-l="Стало"><span><span className="font-medium">{sumC(now, b.cur)}</span>{o.dTotal !== 0 && o.kind !== 'open' && <span className={cx('block text-xs', o.dTotal < 0 ? 'text-bad' : 'text-ok')}>{o.dTotal > 0 ? '+' : '−'}{sumC(Math.abs(o.dTotal))}</span>}</span></td><td data-l="Кто" title={o.by}>{o.name || o.by}</td></tr>)}</tbody></table></div>;
}

let savedY = new Date().getFullYear();
export function Budget() {
  const all = Object.values(S.buds), now = new Date().getFullYear(), years = [...new Set([now, now + 1, ...all.map((b) => b.year)])].sort(), [y, setYRaw] = useState(savedY), [side, setSide] = useState<{ b?: Bud; mode: Mode } | null>(null), [open, setOpen] = useState('');
  const setY = (n: number) => { savedY = n; setYRaw(n); }, L_ = all.filter((b) => b.year === y).sort((a, b) => (a.name < b.name ? -1 : 1)), man = can('budget'), fc = forecast(), ops = Object.values(S.ledger);
  return (
    <>
      <div className={head}><h1>Бюджет</h1>{man && S.ready && <button type="button" className={btn.hot} onClick={() => setSide({ mode: 'new' })}><Plus size={18} />Новый бюджет</button>}</div>
      <BudTabs value="budget" />
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Год">{years.map((n) => <button key={n} type="button" aria-pressed={n === y} className={cx('min-h-8.5 rounded-full px-3 text-xs tabular-nums', n === y ? 'border-acc bg-sel text-accink hover:bg-sel' : 'border-rule bg-card')} onClick={() => setY(n)}>{n}</button>)}</div>
      {!S.ready ? <Loading /> : !L_.length ? <div className={tblBox}><p className={empty}>На {y} год бюджета нет. {man ? 'Создайте его. До этого закупки можно утверждать, их сумма уйдёт в минус.' : 'Его создаёт финансовый отдел. До этого утверждённые закупки уходят в минус.'}</p></div> : (
        <div className="grid gap-4">{L_.map((b) => {
          const O = ops.filter((o) => o.budget === b.id).sort((p, q) => (p.at < q.at ? 1 : -1)), D = spentBy(y, (p) => (p.budget === b.id ? p.dept : ''), b.cur).filter(([k]) => k !== 'Не указано');
          return (
            <section key={b.id} className={panel}>
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><h2>{b.name} {b.status !== 'Утверждён' && <span className={cx(tag.wait, 'align-middle')}>{b.approved ? b.status : 'Сумма не утверждена'}</span>}</h2><p className={cx(note, 'mt-1')}>{[b.item, b.dept, b.approved && 'утверждён ' + fd(b.approved)].filter(Boolean).join(' · ')}</p></div>{man && <div className="flex flex-wrap gap-2">{b.approved && b.status !== 'Закрыт' && <button type="button" className={btn.hot} onClick={() => setSide({ b, mode: 'fix' })}><ArrowLeftRight size={16} />Корректировка</button>}<button type="button" className={b.approved ? undefined : btn.hot} onClick={() => setSide({ b, mode: 'rev' })}><RefreshCw size={16} />{b.approved ? 'Пересмотреть' : 'Задать сумму'}</button><button type="button" onClick={() => setSide({ b, mode: 'card' })}><Pencil size={16} />Данные</button><Del icon col="budgets" id={b.id} o={b} name={b.name + ', ' + b.year} /></div>}</div>
              <BudLine b={b} />
              {left(b) <= 0 && b.total + b.spent + b.reserved > 0 && <p className="mt-3 rounded-lg bg-badbg px-4 py-2.5">{left(b) < 0 ? <>Расход больше плана на <b className="tabular-nums">{sumC(-left(b), b.cur)}</b>.</> : 'Свободных денег нет.'} Новые закупки утвердить можно, они {left(b) < 0 ? 'увеличат минус' : 'уйдут в минус'}. Чтобы закрыть его, пересмотрите бюджет.</p>}
              {Object.keys(b.cats).length > 0 && <div className="mt-4 overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Категория</th><th className="text-right!">Лимит</th><th className="text-right!">Потрачено</th><th className="text-right!">В резерве</th><th className="text-right!">Свободно</th></tr></thead><tbody>{Object.entries(b.cats).map(([k, c]) => { const n = 'text-right tabular-nums'; return <tr key={k}><td data-l="Категория">{k}</td><td className={n} data-l="Лимит">{sumC(c.lim)}</td><td className={n} data-l="Потрачено">{sumC(c.spent)}</td><td className={n} data-l="В резерве">{sumC(c.reserved)}</td><td className={cx(n, c.lim < c.spent + c.reserved && 'font-medium text-bad')} data-l="Свободно">{sumC(c.lim - c.spent - c.reserved)}</td></tr>; })}</tbody></table></div>}
              {D.length > 0 && <p className="mt-4"><span className="text-mute">Потрачено по подразделениям: </span>{D.map(([k, n]) => k + ' ' + money(n)).join(', ')}</p>}
              <h3 className="mt-5">История бюджета</h3><Revisions O={O} b={b} />
              <button type="button" className={cx(btn.quiet, 'mt-3 -ml-2 px-2')} aria-expanded={open === b.id} onClick={() => setOpen(open === b.id ? '' : b.id)}>{open === b.id ? 'Скрыть операции' : 'Все операции: ' + O.length}</button>
              {open === b.id && <div className="mt-2 overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Когда</th><th>Операция</th><th className="text-right!">План</th><th className="text-right!">Резерв</th><th className="text-right!">Факт</th><th>Кто</th></tr></thead><tbody>{O.map((o) => { const n = 'text-right whitespace-nowrap tabular-nums', q = (v: number) => (v ? (v > 0 ? '+' : '−') + sumC(Math.abs(v)) : ''); return <tr key={o.id}><td className="whitespace-nowrap tabular-nums" data-l="Когда">{when(o.at)}</td><td data-l="Операция"><span>{LKIND[o.kind]}{o.cat && ', ' + o.cat}<span className={cx(note, 'block')}>{o.pur && S.purs[o.pur] ? <a href={'#p-' + o.pur}>{o.txt}</a> : o.txt}</span></span></td><td className={n} data-l="План">{q(o.dTotal)}</td><td className={n} data-l="Резерв">{q(o.dRes)}</td><td className={n} data-l="Факт">{q(o.dSpent)}</td><td data-l="Кто">{o.name}</td></tr>; })}</tbody></table></div>}
            </section>
          );
        })}</div>
      )}
      {S.ready && fc.n > 0 && <p className="mt-4 max-w-[80ch] text-mute">Прогноз: по открытым заявкам предстоит купить позиций: {fc.n}{Object.keys(fc.by).length > 0 && ', примерно ' + Object.entries(fc.by).map(([c, n]) => sum(n, c)).join(' + ')}{fc.blank > 0 && '. Без ориентировочной цены: ' + fc.blank + ', цены задаются в грейдах'}.</p>}
      {side && <Drawer title={side.b ? (side.mode === 'rev' ? 'Пересмотр: ' : side.mode === 'fix' ? 'Корректировка: ' : '') + side.b.name + ', ' + side.b.year : 'Новый бюджет'} onClose={() => setSide(null)}>{side.mode === 'fix' && side.b ? <Correct key={side.b.id} b={S.buds[side.b.id] || side.b} onClose={() => { typed.on = false; setSide(null); }} /> : <Form key={side.mode + (side.b?.id || '')} b={side.b} mode={side.mode} onRev={(b) => setSide({ b, mode: 'rev' })} onClose={() => { typed.on = false; setSide(null); }} />}</Drawer>}
    </>
  );
}
