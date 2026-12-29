// Stocktaking: start, marks person by person (made for a phone), the act, corrections, history.
import { useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check as Tick, ClipboardCheck, ScanLine, X } from 'lucide-react';
import { act, S, useStore } from '../lib/store';
import { can } from '../lib/roles';
import { addExtra, ALL, AT, checkDoc, depts, dropExtra, finishCheck, groups, inScope, mark, mayMark, nowInv, places, resultOf, seen, scopeName, settle, settled, startCheck, STORE, sums, type Check, type Item, type Marks } from '../lib/stocktake';
import { saveDoc } from '../lib/docs';
import { fd, match, nk } from '../lib/util';
import { Bar, Chips, Confirm, Drawer, Find, Inv, Loading, Menu } from './bits';
import { openMove } from './MoveDialog';
import { Scanner, signal, type Tone } from './Scanner';
import { dictList } from '../lib/logic';
import { Del } from './Del';
import { sure } from './Sure';
import { Paper, type PaperHandle } from './Paper';
import { go } from './nav';
import { btn, cx, empty, head, lbl, note, panel, rowLink, stack, tbl, tblBox, tools } from '../ui';

const units = (n: number) => n + ' ед.';

/* ---------- marks: shown at once, sent together, one set after another ---------- */
const queue: { id: string; now: Marks; sent: Marks; busy: boolean } = { id: '', now: {}, sent: {}, busy: false };
async function send() {
  if (queue.busy) return; queue.busy = true;
  while (Object.keys(queue.now).length) { const m = queue.now; queue.sent = m; queue.now = {}; await act((t) => mark(t, queue.id, m)); queue.sent = {}; }
  queue.busy = false;
}

/** Rarer results: damaged, has to be looked at, stands in another place. */
function More({ inv, loc, pick }: { inv: string; loc?: string; pick: (m: Marks[string]) => void }) {
  const L = [...new Set([...dictList('locs'), ...places()])].filter((x) => x && x !== loc);
  return <select autoFocus className="col-span-4" aria-label={'Что не так с ' + inv} value="" onChange={(e) => { const v = e.target.value; pick(v === 'dmg' || v === 'look' ? { st: v } : { st: 'place', who: v.slice(2) }); }}>
    <option value="" disabled>Что не так?</option><option value="dmg">Повреждено</option><option value="look">Нужна проверка</option>{L.length > 0 && <optgroup label="В другом месте">{L.map((x) => <option key={x} value={'p:' + x}>{x}</option>)}</optgroup>}</select>;
}

/** Codes one after another without leaving the camera. A mistake is corrected right under the picture. */
function ScanAll({ c, put, onClose }: { c: Check; put: (m: Marks) => void; onClose: () => void }) {
  const [last, setLast] = useState<{ tone: Tone; t: string; k?: string; n: number; txt?: string } | null>(null), s = sums(c), now = useRef(c); now.current = c;
  const code = (text: string) => {
    const z = seen(now.current, text), n = Date.now();
    if (z.kind === 'new') { signal('ok'); put({ [z.k]: { st: 'ok' } }); setLast({ tone: 'ok', t: 'Найдено', k: z.k, n }); }
    else if (z.kind === 'again') { signal('again'); setLast({ tone: 'again', t: 'Уже отмечено', k: z.k, n }); }
    else { signal(z.again ? 'again' : 'bad'); setLast({ tone: z.again ? 'again' : 'bad', t: z.again ? 'Уже записано' : z.kind === 'alien' ? 'Не из этого списка' : 'Неизвестный QR-код', txt: z.txt, n }); if (!z.again) void act((t) => addExtra(t, c.id, z.txt, z.k)); }
  };
  const left = Object.entries(c.items).filter(([, i]) => !i.st).sort((a, b) => (a[1].inv < b[1].inv ? -1 : 1));
  return (
    <Drawer title={'Сканирование: ' + (s.all - s.left) + ' из ' + s.all} sub={scopeName(c.scope) + (s.bad ? ', расхождений ' + s.bad : '')} onClose={onClose}>
      <Scanner onCode={code}>
        {last && <div key={last.n} role="status" className={cx('rounded-xl border-2 px-4 py-3', last.tone === 'ok' ? 'border-ok bg-okbg' : last.tone === 'bad' ? 'border-bad bg-badbg' : 'border-wait bg-waitbg')}><p className="font-semibold">{last.t}</p>{last.txt && <p className="wrap-anywhere">{last.txt}. Записано в список найденного.</p>}
          {last.k && c.items[last.k] && <><p className={cx(note, 'mb-1')}>числится: {c.items[last.k].holder || 'склад'}{c.items[last.k].loc && ', ' + c.items[last.k].loc}</p><ul className="m-0 list-none rounded-lg bg-card p-0 px-3"><Row k={last.k} i={c.items[last.k]} edit put={put} /></ul></>}</div>}
      </Scanner>
      <details className="mx-auto mt-4 max-w-[520px]"><summary className="cursor-pointer font-medium">Ещё не найдено: {left.length}</summary><ul className="m-0 mt-2 grid list-none gap-1.5 p-0">{left.map(([k, i]) => <li key={k} className="flex flex-wrap gap-2"><Inv>{i.inv}</Inv><span className="min-w-0 flex-1">{i.name}<span className={cx(note, 'block')}>{[i.holder || 'склад', i.loc].filter(Boolean).join(', ')}</span></span></li>)}</ul></details>
      {left.length === 0 && <p className="mt-4 text-center font-medium text-ok">Проверено всё. Закройте окно и нажмите «Закончить».</p>}
    </Drawer>
  );
}

function Row({ k, i, edit, put }: { k: string; i: Item; edit: boolean; put: (m: Marks) => void }) {
  const [ask, setAsk] = useState<'' | 'who' | 'more'>(''), rare = i.st === 'place' || i.st === 'dmg' || i.st === 'look';
  const people = [...new Set([...Object.values(S.staff).map((p) => (p.gone ? '' : p.name || '')), ...Object.values(S.assets).map((a) => a.holder)])].filter((n) => n && nk(n) !== nk(i.holder)).sort((a, b) => a.localeCompare(b, 'ru'));
  const B = (on: boolean, tone: string, text: string, f: () => void) => <button type="button" aria-pressed={on} className={cx('justify-center px-3', on && tone)} onClick={f}>{text}</button>;
  return (
    <li className="grid gap-2 border-t border-t-rule py-3 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="flex min-w-0 items-start gap-2.5 max-sm:flex-col max-sm:gap-1"><button type="button" className="min-h-0! shrink-0 rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + i.inv} onClick={() => openMove(k)}><Inv>{i.inv}</Inv></button>
        <span className="min-w-0 wrap-anywhere">{i.name}{i.sn && <span className={cx(note, 'block')}>S/N {i.sn}</span>}{(i.st === 'other' || rare) && <span className="block text-xs font-medium text-wait">{resultOf(i)}</span>}</span></div>
      {edit ? <div className="grid grid-cols-4 gap-1.5 max-sm:gap-1 max-sm:[&_button]:px-1 max-sm:[&_button]:text-xs" role="group" aria-label={'Отметка ' + i.inv}>
        {B(i.st === 'ok', 'border-ok bg-okbg text-ok hover:bg-okbg', 'На месте', () => { setAsk(''); put({ [k]: i.st === 'ok' ? {} : { st: 'ok' } }); })}
        {B(i.st === 'no', 'border-bad bg-badbg text-bad hover:bg-badbg', 'Нет', () => { setAsk(''); put({ [k]: i.st === 'no' ? {} : { st: 'no' } }); })}
        {B(i.st === 'other' || ask === 'who', 'border-wait bg-waitbg text-wait hover:bg-waitbg', 'У другого', () => { if (i.st === 'other') { setAsk(''); put({ [k]: {} }); } else setAsk(ask === 'who' ? '' : 'who'); })}
        {B(rare || ask === 'more', 'border-wait bg-waitbg text-wait hover:bg-waitbg', 'Другое', () => { if (rare) { setAsk(''); put({ [k]: {} }); } else setAsk(ask === 'more' ? '' : 'more'); })}
        {ask === 'more' && !rare && <More inv={i.inv} loc={i.loc} pick={(m) => { setAsk(''); put({ [k]: m }); }} />}
        {ask === 'who' && i.st !== 'other' && <select autoFocus className="col-span-4" aria-label={'У кого нашли ' + i.inv} value="" onChange={(e) => { setAsk(''); put({ [k]: { st: 'other', who: e.target.value } }); }}>
          <option value="" disabled>У кого нашли?</option>{i.holder && <option value={STORE}>На складе</option>}{people.map((n) => <option key={n}>{n}</option>)}
        </select>}
      </div> : i.st !== 'other' && !rare && <span className="text-xs text-mute">{resultOf(i)}</span>}
    </li>
  );
}

function Fix({ c }: { c: Check }) {
  const bad = Object.entries(c.items).filter(([, i]) => i.st && i.st !== 'ok').sort((a, b) => (a[1].inv < b[1].inv ? -1 : 1));
  if (!bad.length) return null;
  return (
    <section className={cx(panel, 'mb-4')}>
      <h2>Расхождения</h2><p className={cx(note, 'mt-1')}>Реестр сам не меняется. Исправьте каждое расхождение, когда разберётесь с ним.</p>
      <ul className="m-0 mt-2 list-none p-0">{bad.map(([k, i]) => {
        const done = settled(k, i), store = i.who === STORE, spot = i.st === 'place';
        return (
          <li key={k} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-t-rule py-3 first:border-t-0">
            <span className="min-w-0 flex-1 basis-60 wrap-anywhere"><Inv>{i.inv}</Inv> {i.name}<span className={cx(note, 'block')}>числится: {i.holder || 'склад'}{i.loc && ', ' + i.loc}; {resultOf(i)}</span></span>
            {done ? <span className="flex items-center gap-1.5 text-xs font-medium text-ok"><Tick size={16} />{done}</span>
              : spot && can('stock') ? <button type="button" onClick={() => act((t) => settle(t, c, k), 'Место исправлено: ' + i.inv)}>Исправить место на: {i.who}</button>
              : i.st === 'other' && can('stock') ? <button type="button" onClick={() => sure({ title: store ? 'Вернуть на склад?' : 'Переписать на другого сотрудника?', rows: [['Оборудование', i.inv + ' ' + i.name], ['Сейчас', S.assets[k]?.holder || 'Склад'], ['Станет', i.who]], ok: store ? 'Вернуть на склад' : 'Переписать' }, () => act((t) => settle(t, c, k), 'Реестр исправлен, акт в карточке ' + i.inv))}>{store ? 'Вернуть на склад' : 'Переписать на: ' + i.who}</button>
                : S.assets[k] && <button type="button" onClick={() => openMove(k)}>Открыть карточку</button>}
          </li>
        );
      })}</ul>
    </section>
  );
}

export function StocktakeOne({ id }: { id: string }) {
  useStore();
  const [f, setF] = useState<'all' | 'left' | 'bad'>('all'), [cam, setCam] = useState(false), [q, setQ] = useState(''), [x, setX] = useState(''), [, redraw] = useState(0);
  const paper = useRef<PaperHandle>(null), c1 = S.checks[id], c0 = c1 && nowInv(c1);
  if (!S.ready) return <Loading />;
  if (!c0) return <div className={panel}><p className="mb-3">Такой инвентаризации нет.</p><a href="#inventar">Все инвентаризации</a></div>;
  // Marks on their way to the server are shown as if already saved.
  const c: Check = queue.id === id ? { ...c0, items: { ...c0.items } } : c0;
  if (queue.id === id) for (const [k, m] of Object.entries({ ...queue.sent, ...queue.now })) { const { st: _s, who: _w, ...i } = c.items[k]; c.items[k] = { ...i, ...m }; }
  const s = sums(c), open = c.status === 'open', edit = open && mayMark(), boss = open && can('stock'), waits = queue.id === id && queue.busy;
  const put = (m: Marks) => { if (queue.id !== id) { if (queue.busy) return; queue.id = id; } Object.assign(queue.now, m); redraw((n) => n + 1); send().then(() => redraw((n) => n + 1)); };
  const L = Object.entries(c.items).filter(([, i]) => (f === 'all' || (f === 'left' ? !i.st : !!i.st && i.st !== 'ok')) && match(q, i.inv, i.name, i.sn, i.holder, i.dept));
  const add = async (e: FormEvent) => { e.preventDefault(); if (x.trim() && (await act((t) => addExtra(t, id, x)))) setX(''); };
  const finish = () => sure({ title: 'Закончить инвентаризацию?', text: s.left ? 'Непроверенное попадёт в акт отдельной строкой. Отметки после этого изменить нельзя.' : 'Отметки после этого изменить нельзя. Откроется акт.', rows: [['На месте', units(s.ok)], ['Не найдено', units(s.no)], ['У другого', units(s.other)], ...(s.place + s.dmg + s.look ? [['Другие расхождения', units(s.place + s.dmg + s.look)] as [string, string]] : []), ...(s.left ? [['Не проверено', units(s.left)] as [string, string]] : [])], ok: 'Закончить и открыть акт' }, () => act((t) => finishCheck(t, id, 'done'), 'Инвентаризация закончена'));
  return (
    <>
      <a href="#inventar" className="mb-3 inline-flex min-h-9 items-center gap-1.5 no-underline"><ArrowLeft size={16} />Все инвентаризации</a>
      <div className={head}>
        <div><h1>Инвентаризация {c.no}</h1><p className={cx(note, 'mt-1')}>{scopeName(c.scope)}, {open ? 'начата ' + fd(c.from) : c.status === 'done' ? fd(c.from) + ' – ' + fd(c.to) : 'отменена ' + fd(c.to)}{c.name && ', ' + c.name}</p></div>
        <div className="flex flex-wrap items-center gap-2">{edit && <button type="button" className={btn.hot} onClick={() => setCam(true)}><ScanLine size={18} />Сканировать</button>}
        {boss && <><button type="button" disabled={waits || (s.left === s.all && !c.extra.length)} onClick={finish}>Закончить</button>
          <Menu label="Ещё"><Confirm ask="Отменить инвентаризацию?" text="Отметки останутся в истории, акта не будет." ok="Отменить инвентаризацию" onConfirm={() => act((t) => finishCheck(t, id, 'cancelled'), 'Инвентаризация отменена')}>Отменить инвентаризацию</Confirm></Menu></>}{!open && <Del col="checks" id={id} o={c} name={c.no} onDone={() => { location.hash = 'inventar'; }} />}</div>
      </div>
      {cam && edit && <ScanAll c={c} put={put} onClose={() => setCam(false)} />}
      <div className={cx(panel, 'mb-4')}><p className="mb-2 flex justify-between gap-4"><span className="font-medium">Проверено {s.all - s.left} из {s.all}</span><span className="text-mute">{s.bad ? 'расхождений: ' + s.bad : s.left ? 'осталось: ' + s.left : 'всё на месте'}</span></p>
        <Bar total={s.all} spent={s.ok} reserved={s.bad} label={'Проверено ' + (s.all - s.left) + ' из ' + s.all + ', расхождений ' + s.bad} /></div>
      {c.status === 'done' && <><Fix c={c} /><Paper ref={paper} doc={{ t: 'Акт инвентаризации', no: c.no }} title="Акт инвентаризации" html={checkDoc(c)} resetKey={id} onDownload={() => saveDoc('Акт инвентаризации', c.no, paper.current?.html() || checkDoc(c))} /></>}
      {c.status !== 'done' && <>
        <div className={tools}><Find value={q} onChange={setQ} hint="Номер, S/N, сотрудник" label="Поиск в инвентаризации" />
          <Chips label="Что показать" value={f} onPick={setF} list={[['all', 'Всё', s.all], ['left', 'Осталось', s.left, 'wait'], ['bad', 'Расхождения', s.bad, 'red']]} /></div>
        <div className="grid gap-3">
          {groups(L).map(([who, G]) => { const left = G.filter(([, i]) => !i.st); return (
            <section key={who || '-'} className={cx(panel, 'py-3! max-sm:py-3!')}>
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1"><h2 className="text-base">{who || 'Склад'}{G[0][1].dept && who && <span className={cx(note, 'block font-normal')}>{G[0][1].dept}</span>}</h2>
                {edit && left.length > 1 && <button type="button" className={btn.quiet} onClick={() => put(Object.fromEntries(left.map(([k]) => [k, { st: 'ok' as const }])))}><Tick size={16} />Всё на месте ({left.length})</button>}
                {!left.length && <span className="flex items-center gap-1.5 text-xs text-ok"><Tick size={16} />проверено</span>}</div>
              <ul className="m-0 list-none p-0">{G.map(([k, i]) => <Row key={k} k={k} i={i} edit={edit} put={put} />)}</ul>
            </section>); })}
          {!L.length && <p className={cx(panel, 'text-mute')}>{q ? 'По запросу «' + q + '» ничего не найдено.' : f === 'left' ? 'Проверено всё. Можно заканчивать.' : 'Расхождений нет.'}</p>}
          {(edit || c.extra.length > 0) && <section className={panel}><h2 className="text-base">Нашли то, чего нет в списке</h2>
            {c.extra.length > 0 && <ul className="m-0 mt-2 list-none p-0">{c.extra.map((e, n) => <li key={n} className="flex items-center justify-between gap-3 border-t border-t-rule py-1.5 first:border-t-0"><span className="wrap-anywhere">{e.txt}</span>{edit && <button type="button" className={btn.icon} aria-label={'Убрать: ' + e.txt} onClick={() => act((t) => dropExtra(t, id, n, e.txt))}><X size={16} /></button>}</li>)}</ul>}
            {edit && <form className="mt-2 flex gap-2 max-sm:flex-col" onSubmit={add}><input className="flex-1" value={x} onChange={(e) => setX(e.target.value)} placeholder="Что это, серийный номер, где стоит" aria-label="Найдено вне списка" /><button type="submit" disabled={!x.trim()}>Добавить</button></form>}</section>}
        </div>
      </>}
    </>
  );
}

export function Stocktake() {
  const [scope, setScope] = useState(ALL), [busy, setBusy] = useState(false);
  if (!S.ready) return <Loading />;
  const L = Object.values(S.checks).sort((a, b) => (a.no < b.no ? 1 : -1)), run = L.filter((c) => c.status === 'open'), n = inScope(scope).length;
  const start = async () => { setBusy(true); const id = await act((t) => startCheck(t, scope)); setBusy(false); if (id) go('i-' + id); };
  return (
    <>
      <div className={head}><h1>Инвентаризация</h1></div>
      {run.map((c) => { const s = sums(c); return (
        <section key={c.id} className={cx(panel, 'mb-4 flex flex-wrap items-center gap-x-6 gap-y-3')}>
          <div className="min-w-0 flex-1 basis-64"><p className="mb-2 font-medium">{scopeName(c.scope)}: проверено {s.all - s.left} из {s.all}</p><Bar total={s.all} spent={s.ok} reserved={s.bad} label={'Проверено ' + (s.all - s.left) + ' из ' + s.all} /><p className={cx(note, 'mt-2')}>{c.no}, начата {fd(c.from)}{c.name && ', ' + c.name}</p></div>
          <button type="button" className={btn.hot} onClick={() => go('i-' + c.id)}>{mayMark() ? 'Продолжить' : 'Открыть'}</button>
        </section>); })}
      {can('stock') && <section className={cx(panel, 'mb-4')}>
        <h2>Начать проверку</h2><p className={cx(note, 'mt-1 mb-3')}>Приложение составит список того, что должно быть на месте. Отмечайте единицы вручную или сканируйте QR-коды телефоном. В конце получите акт.</p>
        <div className="flex flex-wrap items-end gap-3"><label className="w-[280px] max-sm:w-full"><span className={lbl}>Что проверяем</span><select value={scope} onChange={(e) => setScope(e.target.value)}><option value={ALL}>Вся компания</option><option value={STORE}>Склад</option><optgroup label="Подразделение">{depts().map((d) => <option key={d}>{d}</option>)}</optgroup><optgroup label="Место или кабинет">{places().map((p) => <option key={p} value={AT + p}>{p}</option>)}</optgroup></select></label>
          <button type="button" className={cx(!run.length && btn.hot)} disabled={busy || !n} onClick={start}><ClipboardCheck size={18} />Начать ({units(n)})</button></div>
      </section>}
      {L.length > run.length ? <div className={tblBox}><table className={cx(tbl, stack)}><thead><tr><th>Номер</th><th>Что проверяли</th><th>Закончена</th><th>На месте</th><th>Расхождения</th><th>Провёл</th></tr></thead><tbody>
        {L.filter((c) => c.status !== 'open').map((c) => { const s = sums(c); return <tr key={c.id} className={rowLink} onClick={() => go('i-' + c.id)}><td data-l="Номер"><a href={'#i-' + c.id}>{c.no}</a></td><td data-l="Что проверяли">{scopeName(c.scope)}</td><td data-l="Закончена">{c.status === 'done' ? fd(c.to) : 'отменена'}</td><td data-l="На месте">{s.ok} из {s.all}</td><td data-l="Расхождения"><span className={s.bad ? 'font-medium text-bad' : ''}>{s.bad || 'нет'}{s.left > 0 && <span className="text-mute">, не проверено {s.left}</span>}</span></td><td data-l="Провёл">{c.name}</td></tr>; })}
      </tbody></table></div> : !run.length && !can('stock') && <div className={tblBox}><p className={empty}>Инвентаризаций ещё не было.</p></div>}
    </>
  );
}
