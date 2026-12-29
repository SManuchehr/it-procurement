// Corrections of a budget by hand and the ledger of all operations. A line is never changed: a mistake is taken back by an opposite one.
import { useState } from 'react';
import { act, S } from '../lib/store';
import { adjust, fixSpent, stopStorno, storno, transfer } from '../lib/buy';
import { can } from '../lib/roles';
import { cents, left, sumC } from '../lib/money';
import { match, uid } from '../lib/util';
import { LKIND, type Budget, type Ledger } from '../lib/model';
import { Drawer, Find, L, Loading, StarNote, Tabs, typed } from './bits';
import { Facts, Pick, when } from './Audit';
import { Days } from './Trash';
import { go } from './nav';
import { sure } from './Sure';
import { acts, btn, cx, empty, formGrid, head, note, rowLink, stack, tbl, tblBox, tools } from '../ui';

const sign = (n: number, cur?: string) => (n ? (n > 0 ? '+' : '−') + sumC(Math.abs(n), cur) : '');
const nameB = (b: Budget) => b.name + ', ' + b.year;
export const BudTabs = ({ value }: { value: 'budget' | 'operacii' }) => <Tabs label="Бюджет" value={value} onPick={(k) => go(k)} list={[['budget', 'Бюджеты'], ['operacii', 'Операции']]} />;

type Way = 'up' | 'down' | 'move' | 'fact';
const WAYS: [Way, string, string][] = [['up', 'Увеличить', 'Добавить деньги в план бюджета'], ['down', 'Уменьшить', 'Убрать деньги из плана'], ['move', 'Перенести', 'Между категориями или бюджетами подразделений'], ['fact', 'Исправить расход', 'Расход вне закупок или ошибка в нём']];
/** b: the budget the form was opened from. */
export function Correct({ b, onClose }: { b: Budget; onClose: () => void }) {
  // One key for one filled form: pressing twice or repeating after a lost connection books the operation once.
  const [key] = useState(uid), [way, setWay] = useState<Way>('up'), [f, setF] = useState({ sum: '', cat: '', to: b.id, toCat: '', minus: '', pur: '', why: '', basis: '', com: '' }), [busy, setBusy] = useState(false);
  const I = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) }), cats = Object.keys(b.cats), to = S.buds[f.to] || b, others = Object.values(S.buds).filter((z) => z.id !== b.id && z.cur === b.cur && z.status !== 'Закрыт').sort((x, y) => y.year - x.year || x.name.localeCompare(y.name, 'ru')), purs = Object.values(S.purs).filter((p) => p.budget === b.id && p.status === 'received').sort((x, y) => (x.no < y.no ? 1 : -1));
  const n = cents(f.sum), d = way === 'down' || (way === 'fact' && f.minus) ? -n : n, self = to.id === b.id, plan = way === 'fact' || (way === 'move' && self) ? b.total : way === 'move' ? b.total - n : b.total + d, free = plan - b.reserved - b.spent - (way === 'fact' ? d : 0);
  const Cat = ({ k, of, empty: e }: { k: 'cat' | 'toCat'; of: Budget; empty: string }) => <select {...I(k)}><option value="">{e}</option>{Object.keys(of.cats).map((c) => <option key={c}>{c}</option>)}</select>;
  const save = async () => {
    setBusy(true); const x = { key, why: f.why, basis: f.basis, com: f.com }, name = WAYS.find(([k]) => k === way)![1];
    const r = await sure({ title: name + (way === 'fact' ? '?' : way === 'move' ? ' деньги?' : ' бюджет?'), text: 'Операция получит номер и останется в истории. Исправить её можно будет только обратной операцией.', bad: free < 0, rows: [['Бюджет', nameB(b) + (f.cat && ', ' + f.cat)], ['Куда', way === 'move' ? nameB(to) + (f.toCat && ', ' + f.toCat) : ''], ['Закупка', way === 'fact' && f.pur ? S.purs[f.pur].no : ''], ['Сумма', way === 'move' ? sumC(n, b.cur) : sign(d, b.cur)], ['План', plan !== b.total ? sumC(b.total) + ' → ' + sumC(plan, b.cur) : ''], ['Расход', way === 'fact' ? sumC(b.spent) + ' → ' + sumC(b.spent + d, b.cur) : ''], ['Свободно станет', sumC(free, b.cur)], ['Причина', f.why], ['Основание', f.basis]], ok: 'Провести операцию' },
      () => act(async (t) => { if (way === 'move') await transfer(t, { ...x, from: b.id, fromCat: f.cat, to: to.id, toCat: f.toCat, sum: n }); else if (way === 'fact') await fixSpent(t, { ...x, budget: b.id, cat: f.cat, d, pur: f.pur || undefined }); else await adjust(t, { ...x, budget: b.id, cat: f.cat, d }); return true; }, 'Операция проведена'));
    setBusy(false); if (r) { typed.on = false; onClose(); }
  };
  return (
    <form className={formGrid} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="col-span-full grid grid-cols-2 gap-2 max-sm:grid-cols-1" role="group" aria-label="Что сделать">{WAYS.map(([k, t, h]) => <button key={k} type="button" aria-pressed={k === way} onClick={() => { setWay(k); setF({ ...f, cat: '', toCat: '', pur: '', to: k === 'move' && cats.length === 0 && others[0] ? others[0].id : b.id }); }} className={cx('flex-col items-start! gap-0.5 px-3.5 py-2.5 text-left', k === way && 'border-acc bg-sel text-accink hover:bg-sel')}><span>{t}</span><span className="text-xs font-normal text-mute">{h}</span></button>)}</div>
      <p className="col-span-full rounded-lg bg-soft px-4 py-3">Сейчас план <b className="tabular-nums">{sumC(b.total, b.cur)}</b>, в резерве <b className="tabular-nums">{sumC(b.reserved)}</b>, потрачено <b className="tabular-nums">{sumC(b.spent)}</b>, свободно <b className="tabular-nums">{sumC(left(b))}</b>.{n > 0 && <> После операции свободно <b className={cx('tabular-nums', free < 0 ? 'text-bad' : 'text-ok')}>{sumC(free, b.cur)}</b>.</>}</p>
      {way === 'fact' && <><L t="Что исправить"><select {...I('minus')}><option value="">Добавить расход</option><option value="1">Убавить расход</option></select></L><L t="Закупка"><select {...I('pur')}><option value="">Без закупки</option>{purs.map((p) => <option key={p.id} value={p.id}>{p.no}, {sumC(p.fact)}</option>)}</select></L></>}
      <L t={'Сумма, ' + b.cur} req><input required type="number" min="0.01" step="any" {...I('sum')} /></L>
      {cats.length > 0 && !(way === 'fact' && f.pur) && <L t={way === 'move' ? 'Из категории' : 'Категория'} req={way === 'fact'}>{Cat({ k: 'cat', of: b, empty: way === 'fact' ? 'Выберите' : 'Не распределено' })}</L>}
      {way === 'move' && <><L t="В бюджет" req><select value={f.to} onChange={(e) => setF({ ...f, to: e.target.value, toCat: '' })}>{cats.length > 0 && <option value={b.id}>Этот же, другая категория</option>}{others.map((z) => <option key={z.id} value={z.id}>{nameB(z)}{z.dept && ' (' + z.dept + ')'}</option>)}</select></L>{Object.keys(to.cats).length > 0 && <L t="В категорию">{Cat({ k: 'toCat', of: to, empty: 'Не распределено' })}</L>}{!cats.length && !others.length && <p className="col-span-full rounded-lg bg-waitbg px-4 py-2.5">Переносить некуда: в бюджете нет категорий, а других открытых бюджетов в {b.cur} нет.</p>}</>}
      <L t="Причина" wide req><input required placeholder="Например: дополнительное финансирование отдела" {...I('why')} /></L>
      <L t="Основание"><input placeholder="Приказ № 12 от 20.12.2026" {...I('basis')} /></L><L t="Комментарий"><input {...I('com')} /></L>
      <StarNote />
      <div className={acts}><button type="submit" className={btn.hot} disabled={busy || (way === 'move' && !cats.length && !others.length)}>Провести операцию</button><button type="button" onClick={onClose}>Отмена</button></div>
    </form>
  );
}

const curOf = (o: Ledger) => o.cur || S.buds[o.budget]?.cur || '', budOf = (o: Ledger) => o.bname || (S.buds[o.budget] ? nameB(S.buds[o.budget]) : 'Бюджет удалён');
/** What one operation changed: the plan, the reserve or the money spent. */
const parts = (o: Ledger): [string, number | undefined, number][] => ([['План', o.was, o.dTotal], ['Резерв', o.wasRes, o.dRes], ['Расход', o.wasSpent, o.dSpent]] as [string, number | undefined, number][]).filter(([, , d]) => d);
const step = (was: number | undefined, d: number, cur: string) => (was === undefined ? sign(d, cur) : sumC(was) + ' → ' + sumC(was + d, cur));
function One({ o, onOpen }: { o: Ledger; onOpen: (id: string) => void }) {
  const cur = curOf(o), stop = stopStorno(o), link = (id: string | undefined) => { const z = id && S.ledger[id]; return z ? <button type="button" className={btn.link} onClick={() => onOpen(id!)}>{z.no}</button> : null; }, free = o.was === undefined || o.wasRes === undefined ? undefined : o.was - o.wasRes - (o.wasSpent || 0);
  const undo = () => sure({ title: 'Сторнировать операцию ' + o.no + '?', text: 'Пройдёт обратная операция на ту же сумму' + (o.pair ? ', в обоих бюджетах' : '') + '. Исходная останется в истории.', rows: [['Бюджет', budOf(o)], ...parts(o).map(([k, , d]) => [k, sign(-d, cur)] as [string, string])], why: 'Причина сторно', bad: true, ok: 'Сторнировать' }, (why) => act(async (t) => { await storno(t, o.id, why); return true; }, 'Операция сторнирована'));
  return (
    <div className="grid gap-5">
      <Facts rows={[['Номер', o.no || 'нет: операция до версии 4.12'], ['Время', when(o.at || '', true)], ['Кто провёл', (o as { name?: string }).name], ['Операция', LKIND[o.kind]], ['Бюджет', budOf(o)], ['Подразделение', o.dept], ['Категория', o.cat], ...parts(o).map(([k, w, d]) => [k, <span className="tabular-nums">{step(w, d, cur)} <span className="text-mute">({sign(d)})</span></span>] as [string, any]), ['Свободно', free !== undefined && <span className="tabular-nums">{sumC(free)} → {sumC(free + o.dTotal - o.dRes - o.dSpent, cur)}</span>], ['Лимиты категорий', o.dLim && Object.entries(o.dLim).map(([k, d]) => k + ' ' + sign(d)).join(', ')], ['Что изменилось', o.diff], ['Причина', o.txt], ['Основание', o.basis], ['Комментарий', o.com], ['Закупка', o.pur && (S.purs[o.pur] ? <a href={'#p-' + o.pur}>{S.purs[o.pur].no}</a> : o.purNo)], ['Заявка', o.pur && S.purs[o.pur] && S.reqs[S.purs[o.pur].req] ? <a href={'#z-' + S.purs[o.pur].req}>{S.purs[o.pur].reqNo}</a> : o.reqNo], ['Вторая часть переноса', link(o.pair)], ['Сторнирует', link(o.of)], ['Сторнирована операцией', link('s-' + o.id)]]} />
      {can('budget') && o.kind !== 'storno' && (stop ? <p className={note}>{stop}.</p> : <div className={acts}><button type="button" className={btn.warn} onClick={undo}>Сторнировать</button></div>)}
    </div>
  );
}
export function Operations() {
  const [f, setF] = useState({ q: '', bud: '', dept: '', kind: '', who: '', from: '', to: '' }), [open, setOpen] = useState(''), [show, setShow] = useState(200), set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setShow(200); }, all = Object.values(S.ledger), who = (o: Ledger) => (o as { name?: string }).name || '', uniq = (g: (o: Ledger) => string) => [...new Set(all.map(g).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  const dept = (o: Ledger) => o.dept || S.buds[o.budget]?.dept || '', R = all.filter((o) => { const d = (o.at || '').slice(0, 10); return (!f.bud || o.budget === f.bud) && (!f.dept || dept(o) === f.dept) && (!f.kind || o.kind === f.kind) && (!f.who || who(o) === f.who) && (!f.from || d >= f.from) && (!f.to || d <= f.to) && match(f.q, o.no, o.txt, o.diff, o.cat, o.basis, o.com, o.purNo, o.reqNo, budOf(o)); }).sort((a, b) => ((a.at || '') < (b.at || '') ? 1 : (a.at || '') > (b.at || '') ? -1 : (a.no || '') < (b.no || '') ? 1 : -1)), one = S.ledger[open], n = 'whitespace-nowrap tabular-nums';
  return (
    <>
      <div className={head}><h1>Бюджет</h1><span className={note}>Операции не меняются и не удаляются. Ошибку исправляет обратная операция.</span></div>
      <BudTabs value="operacii" />
      {!S.ready ? <Loading /> : <>
        {all.length > 0 && <div className={tools}><Find value={f.q} onChange={(q) => set({ q })} hint="Номер, причина, закупка" label="Поиск операций" /><Pick label="Бюджет" value={f.bud} onPick={(bud) => set({ bud })} list={[...new Map(all.map((o) => [o.budget, budOf(o)]))]} /><Pick label="Подразделение" value={f.dept} onPick={(d) => set({ dept: d })} list={uniq(dept)} /><Pick label="Операция" value={f.kind} onPick={(kind) => set({ kind })} list={Object.entries(LKIND)} /><Pick label="Кто" value={f.who} onPick={(w) => set({ who: w })} list={uniq(who)} /><Days f={f} set={set} /></div>}
        <div className={tblBox}>{!R.length ? <p className={empty}>{all.length ? 'Ничего не найдено.' : 'Операций ещё не было.'}</p> : <table className={cx(tbl, stack)}><thead><tr><th>Номер</th><th>Когда</th><th>Операция</th><th>Бюджет</th><th className="text-right!">Было → стало</th><th>Кто</th></tr></thead><tbody>{R.slice(0, show).map((o) => <tr key={o.id} className={rowLink} onClick={() => setOpen(o.id)}><td className={n} data-l="Номер"><button type="button" className="min-h-0! border-0 bg-transparent p-0 hover:underline">{o.no || '—'}</button></td><td className={n} data-l="Когда">{when(o.at || '')}</td><td className="wrap-anywhere" data-l="Операция"><span>{LKIND[o.kind]}{S.ledger['s-' + o.id] && <span className="text-bad"> (сторнирована)</span>}<span className={cx(note, 'block')}>{o.txt}</span></span></td><td data-l="Бюджет"><span>{budOf(o)}{o.cat && <span className={cx(note, 'block')}>{o.cat}</span>}</span></td><td className={cx(n, 'text-right')} data-l="Было → стало"><span>{parts(o).map(([k, w, d]) => <span key={k} className="block"><span className="text-mute">{k}</span> {step(w, d, curOf(o))}</span>)}{!parts(o).length && <span className="text-mute">сумма прежняя</span>}</span></td><td data-l="Кто">{who(o)}</td></tr>)}</tbody></table>}</div>
        {R.length > show && <button type="button" className="mt-3" onClick={() => setShow(show + 200)}>Показать ещё</button>}
      </>}
      {one && <Drawer mid title={'Операция ' + (one.no || '')} sub={LKIND[one.kind]} onClose={() => setOpen('')}><One key={one.id} o={one} onOpen={setOpen} /></Drawer>}
    </>
  );
}
