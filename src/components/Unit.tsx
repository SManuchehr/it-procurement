// What opens after scanning: the section with the camera and the page of one unit, made for a phone.
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ClipboardCheck, MapPin, QrCode, ScanLine, Wrench } from 'lucide-react';
import { act, S } from '../lib/store';
import { can, scope } from '../lib/roles';
import { Del, mayDelete } from './Del';
import { askRepair, BROKEN, CHECKED, closeRepair, faultsOf, PICS, setPlace } from '../lib/ops';
import { catOf, findUnit } from '../lib/invno';
import { mark, mayMark, scopeName } from '../lib/stocktake';
import { aName, FIX, MOVES, OFF, type Move } from '../lib/model';
import { sum } from '../lib/money';
import { fd } from '../lib/util';
import { AssetTag, Inv, Loading } from './bits';
import { Pics } from './Pics';
import { movesOf, NAME, openMove } from './MoveDialog';
import { openLabels } from './Labels';
import { Scanner, signal } from './Scanner';
import { Combo } from './Combo';
import { Fill } from './Fill';
import { go } from './nav';
import { btn, cx, head, note, panel } from '../ui';

let filling = false;
export function Scan() {
  const [fill, setFill] = useState(filling), [miss, setMiss] = useState('');
  if (!S.ready) return <Loading />;
  const code = (t: string) => { const a = findUnit(t); signal(a ? 'ok' : 'bad'); if (a) go('a-' + encodeURIComponent(a.inv)); else setMiss(t.trim().slice(0, 80)); };
  return (
    <>
      <div className={head}><h1>Сканировать QR</h1>{can('all') && !fill && mayMark() && <a href="#inventar" className="inline-flex min-h-9 items-center gap-1.5"><ClipboardCheck size={16} />Инвентаризация</a>}</div>
      {can('stock') && <div className="mx-auto mb-4 flex w-full max-w-[520px] gap-2" role="group" aria-label="Режим">{[['Открыть карточку', false], ['Заполнить данные', true]].map(([t, on]) => <button key={String(t)} type="button" aria-pressed={fill === on} className={cx('flex-1 justify-center', fill === on && 'border-acc bg-sel text-accink')} onClick={() => { filling = !!on; setFill(!!on); setMiss(''); }}>{t}</button>)}</div>}
      {fill && can('stock') ? <Fill /> : <Scanner onCode={code}>{miss && <p className="rounded-lg bg-badbg px-4 py-2.5 wrap-anywhere" role="alert"><b className="font-medium">Не найдено: {miss}</b><span className="block text-xs">{scope() === 'all' ? 'Такого номера нет в реестре.' : 'Такого номера нет или у вас нет к нему доступа.'}</span></p>}</Scanner>}
    </>
  );
}

const SERVICE = [MOVES[2], MOVES[3], CHECKED, BROKEN, PICS];
const Facts = ({ L }: { L: [string, ReactNode][] }) => <dl className="m-0 grid gap-x-6 sm:grid-cols-2">{L.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-t border-t-rule py-2 sm:[&:nth-child(2)]:border-t-0 first:border-t-0"><dt className="shrink-0 text-mute">{k}</dt><dd className="m-0 text-right wrap-anywhere">{v}</dd></div>)}</dl>;
const Hist = ({ L }: { L: Move[] }) => <ul className="m-0 mt-2 grid list-none gap-2.5 p-0">{L.slice().reverse().map((h, i) => <li key={i} className="flex gap-3"><span className="w-20 shrink-0 text-mute tabular-nums">{fd(h.d)}</span><span className="min-w-0 wrap-anywhere">{h.a}{(h.txt || h.why) && <span className={cx(note, 'block')}>{[h.txt, h.why !== h.txt && h.why].filter(Boolean).join('. ')}</span>}{h.by && <span className={cx(note, 'block')}>{h.by}</span>}</span></li>)}</ul>;

export function Unit({ code }: { code: string }) {
  const [ask, setAsk] = useState<'' | 'fix' | 'place' | 'done'>(''), [txt, setTxt] = useState(''), [busy, setBusy] = useState(false);
  if (!S.ready) return <Loading />;
  const back = <a href="#skan" className="mb-3 inline-flex min-h-9 items-center gap-1.5 no-underline"><ScanLine size={16} />Сканировать следующее</a>, a = findUnit(code);
  if (!a) return <div className={panel}><h1 className="mb-2">Оборудование не найдено</h1><p className="mb-3">{scope() === 'all' ? 'Такого номера нет в реестре.' : 'Такого номера нет или у вас нет к нему доступа.'}</p><a href="#skan" className="inline-flex min-h-9 items-center gap-1.5"><ArrowLeft size={16} />Сканировать ещё раз</a></div>;
  const moves = movesOf(a), stock = can('stock'), open = faultsOf(a.id).find((x) => x.status === 'new'), checks = mayMark() ? Object.values(S.checks).filter((c) => c.status === 'open' && c.items[a.id]) : [], H = a.hist || [];
  const pick = (k: typeof ask) => { setAsk(ask === k ? '' : k); setTxt(k === 'place' ? a.loc || '' : ''); };
  const send = async (f: Parameters<typeof act>[0], msg: string) => { setBusy(true); const r = await act(f, msg); setBusy(false); if (r !== undefined) { setAsk(''); setTxt(''); } };
  return (
    <div className="mx-auto max-w-[860px]">
      {back}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3"><div><Inv>{a.inv}</Inv><h1 className="mt-2">{aName(a)}</h1><p className="mt-1.5 flex flex-wrap items-center gap-2"><AssetTag a={a} /><span>{a.holder ? a.holder + (a.dept ? ', ' + a.dept : '') : a.status === OFF ? '' : 'на складе'}</span></p></div>
        <button type="button" onClick={() => openLabels([a.inv])}><QrCode size={16} />Этикетка</button></div>
      {checks.map((c) => { const i = c.items[a.id]; return <p key={c.id} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-sel px-4 py-2.5"><span className="flex-1 basis-52">Идёт инвентаризация {c.no}: {scopeName(c.scope).toLowerCase()}</span>{i.st ? <a href={'#i-' + c.id}>Уже отмечено</a> : <button type="button" className={btn.hot} disabled={busy} onClick={() => send((t) => mark(t, c.id, { [a.id]: { st: 'ok' } }), 'Отмечено: на месте')}>На месте</button>}</p>; })}
      {open && <div className="mb-4 rounded-lg bg-waitbg px-4 py-2.5"><p><b className="font-medium">Просят отремонтировать:</b> {open.txt}</p><p className={cx(note, 'mt-0.5')}>{open.who}, {fd(open.made.slice(0, 10))}</p></div>}
      {(moves.length > 0 || stock || a.status !== OFF) && <section className={cx(panel, 'mb-4')}>
        <div className="flex flex-wrap gap-2 max-sm:grid max-sm:grid-cols-2 [&_button]:justify-center">
          {moves.map((m) => <button key={m} type="button" className={m === MOVES[4] ? btn.warn : undefined} onClick={() => openMove(a.id, undefined, m)}>{NAME[m] || m}</button>)}
          {stock && a.status !== OFF && <button type="button" aria-expanded={ask === 'place'} onClick={() => pick('place')}><MapPin size={16} />Сменить место</button>}
          {!open && a.status !== OFF && a.status !== FIX && <button type="button" aria-expanded={ask === 'fix'} onClick={() => pick('fix')}><Wrench size={16} />Заявка на ремонт</button>}
          {open && (stock || can('repair')) && <button type="button" aria-expanded={ask === 'done'} onClick={() => pick('done')}>Закрыть заявку</button>}
          <button type="button" className={btn.quiet} onClick={() => openMove(a.id)}>Полная карточка</button>
        </div>
        {ask && <form className="mt-4 flex flex-wrap items-end gap-2 border-t border-t-rule pt-4" onSubmit={(e) => { e.preventDefault(); if (ask === 'place') send((t) => setPlace(t, a.id, txt), 'Место изменено'); else if (ask === 'fix') send((t) => askRepair(t, a.id, txt), 'Заявка на ремонт отправлена'); else send((t) => closeRepair(t, open!.id, txt), 'Заявка закрыта'); }}>
          <label className="min-w-0 flex-1 basis-60"><span className="mb-1 block text-xs font-medium text-mute">{ask === 'place' ? 'Где стоит' : ask === 'fix' ? 'Что случилось' : 'Что сделано'}</span>{ask === 'place' ? <Combo required list="dl-locs" value={txt} onChange={setTxt} /> : <input required autoFocus maxLength={500} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={ask === 'fix' ? 'Не включается, треснул экран' : 'Почищен, заменён кабель'} />}</label>
          <button type="submit" className={btn.hot} disabled={busy}>{ask === 'fix' ? 'Отправить' : ask === 'done' ? 'Закрыть заявку' : 'Сохранить'}</button><button type="button" onClick={() => setAsk('')}>Отмена</button></form>}
      </section>}
      <section className={cx(panel, 'mb-4')}><Facts L={[['Инвентарный номер', a.inv], ['Категория', catOf(a.type || a.name).name], ['Наименование', a.type || a.name], ['Производитель', a.vendor], ['Модель', a.model], ['Серийный номер', a.sn], ['Характеристики', a.params], ['Состояние', a.cond], ['Дата приобретения', fd(a.acc)], ['Стоимость', can('commerce') && Number(a.cost) ? sum(a.cost, a.cur || S.org.cur) : ''], ['Гарантия до', fd(a.war)], ['Место', a.loc], ['Сотрудник', a.holder], ['Подразделение', a.dept], ['Прежние номера', (a.old || []).map((o) => o.inv).join(', ')]]} /></section>
      <Pics a={a} className="mb-4" />
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <section className={panel}><h2 className="text-base">Перемещения</h2>{H.some((h) => !SERVICE.includes(h.a)) ? <Hist L={H.filter((h) => !SERVICE.includes(h.a))} /> : <p className="mt-2 text-mute">Перемещений не было.</p>}</section>
        <section className={panel}><h2 className="text-base">Обслуживание</h2>{(() => { const L: Move[] = [...H.filter((h) => SERVICE.includes(h.a)), ...faultsOf(a.id).map((x) => ({ d: x.made.slice(0, 10), a: 'Заявка на ремонт', txt: x.txt + (x.res ? '. ' + x.res : ''), by: x.who }))].sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0)); return L.length ? <Hist L={L} /> : <p className="mt-2 text-mute">Ремонтов и проверок не было.</p>; })()}{mayDelete() && faultsOf(a.id).filter((x) => x.status !== 'new').map((x) => <p key={x.id} className="mt-2 flex items-center justify-between gap-2"><span className={cx(note, 'truncate')}>Заявка на ремонт {fd(x.made.slice(0, 10))}: {x.txt}</span><Del icon col="repairs" id={x.id} o={x} name={x.inv + ', ' + x.txt} /></p>)}</section>
      </div>
    </div>
  );
}
