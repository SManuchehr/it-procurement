// Asset register: status filters with counters, search, CSV export; a row opens the card with movements.
import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Download, FileSpreadsheet, Plus, QrCode, SlidersHorizontal, X } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { addAssets, snOwner } from '../lib/ops';
import type { Photo } from '../lib/files';
import type { Sticker } from '../lib/sticker';
import { keptFor } from '../lib/logic';
import { can } from '../lib/roles';
import { CURS } from '../lib/money';
import { download } from '../lib/docs';
import { choices, NONE, NOPICKS, picked, sorted, type By, type Picks, type Sort, type SortKey } from '../lib/register';
import { addMonths, csvCell, days, daysTo, fd, match, today } from '../lib/util';
import { BAD, COND, FIX, FREE, OFF, OUT, RES, USE, type Asset } from '../lib/model';
import { AssetTag, Chips, Drawer, Find, Inv, Loading, Smp, Star, StarNote, typed, warSoon } from './bits';
import { SheetForm } from './SheetForm';
import { StickerBox } from './StickerBox';
import { AddPhotos } from './Photos';
import { sure } from './Sure';
import { Combo } from './Combo';
import { openMove } from './MoveDialog';
import { go } from './nav';
import { openLabels } from './Labels';
import { actions, acts, btn, cx, empty, formGrid, head, lbl, note, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'reg' | 'free' | 'res' | 'use' | 'chk' | 'fix' | 'bad' | 'war' | 'off';
const fits = (a: Asset, f: F) => ({ reg: a.status !== OFF, free: a.status === FREE && !a.chk, res: a.status === RES, use: a.status === OUT || a.status === USE, chk: !!a.chk, fix: a.status === FIX, bad: a.status === BAD, war: warSoon(a), off: a.status === OFF })[f];
const LABEL: [F, string, ('wait' | 'red')?][] = [['reg', 'На учёте'], ['free', 'Свободно'], ['res', 'Резерв'], ['use', 'У сотрудников'], ['chk', 'Проверить', 'wait'], ['fix', 'В ремонте', 'wait'], ['bad', 'Неисправно', 'red'], ['war', 'Гарантия до 90 дней', 'wait'], ['off', 'Списано']];
const FILTER: [By, string, string][] = [['type', 'Тип', ''], ['vendor', 'Производитель', 'Не указан'], ['dept', 'Подразделение', 'Без подразделения'], ['holder', 'Пользователь', 'Без пользователя']];
const ORDER: [SortKey, string][] = [['inv', 'Инв. номер'], ['type', 'Тип'], ['vendor', 'Производитель'], ['model', 'Модель'], ['sn', 'Серийный номер'], ['cond', 'Состояние'], ['holder', 'Пользователь'], ['dept', 'Подразделение'], ['status', 'Статус'], ['acc', 'Принято на учёт'], ['war', 'Гарантия до'], ['cost', 'Стоимость']];
/** Units ticked for printing labels. They stay ticked while filters and the search change. */
let ticked: ReadonlySet<string> = new Set();
let saved: { q: string; f: F; p: Picks; s: Sort } = { q: '', f: 'reg', p: NOPICKS, s: { k: 'inv', down: true } };
/** Opens the register with this filter and nothing else set. */
export const showRegistry = (f: F, p: Partial<Picks> = {}) => { saved = { q: '', f, p: { ...NOPICKS, ...p }, s: saved.s }; go('reestr'); };

/** What is on screen goes to the file: filters, search and order apply. */
function exportCsv(A: Asset[]) {
  const lines = [['Инв. номер', 'Тип', 'Производитель', 'Модель', 'Параметры', 'Серийный номер', 'Состояние', 'Статус', 'Пользователь', 'Должность', 'Подразделение', 'Принято на учёт', 'Гарантия до', 'Заявка', 'Стоимость', 'Валюта', 'Место хранения'].map(csvCell).join(';')]
    .concat(A.map((a) => [a.inv, a.type || a.name, a.vendor, a.model, a.params, a.sn, a.cond, a.status, a.holder, a.pos, a.dept, fd(a.acc), fd(a.war), a.reqNo, can('commerce') ? a.cost : '', a.cur || S.org.cur, a.loc].map(csvCell).join(';')));
  download('Реестр_IT-активов_' + today() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
  toast('Выгружено единиц: ' + A.length);
}

const BLANK = { type: '', vendor: '', model: '', params: '', cond: 'Новый', cost: '', cur: S.org.cur, acc: today(), war: '', loc: 'Склад IT', sn: '' };
/** Equipment bought before the system or without a request. One serial number per line, one unit per number. */
function AddForm({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ ...BLANK, cur: S.org.cur }), [busy, setBusy] = useState(false), [photos, setPhotos] = useState<Photo[]>([]), [codes, setCodes] = useState<string[]>([]), now = useRef(f), set = (k: keyof typeof BLANK) => (v: string) => setF({ ...f, [k]: v }); now.current = f;
  const I = (k: keyof typeof BLANK) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k)(e.target.value) });
  const sns = f.sn.split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean), n = Math.max(1, sns.length);
  const twins = sns.map((x) => [x, snOwner(x)] as const).filter(([, a]) => a);
  // What was typed by hand stays. The first code goes to the serial numbers, the others are offered: a sticker has several.
  const found = (x: Sticker) => {
    const v = { ...now.current }, got: string[] = [];
    for (const [k, l] of [['type', 'тип'], ['vendor', 'производитель'], ['model', 'модель'], ['params', 'параметры']] as const) if (x[k] && !v[k].trim()) { v[k] = x[k]!; got.push(l); }
    if (x.sns[0] && !v.sn.trim()) { v.sn = x.sns[0]; got.push('серийный номер'); }
    now.current = v; setF(v); if (x.sns.length) setCodes((L) => [...new Set([...L, ...x.sns])].slice(-8)); if (got.length) typed.on = true; return got;
  };
  const toggle = (c: string) => set('sn')((sns.includes(c) ? sns.filter((x) => x !== c) : [...sns, c]).join('\n'));
  const submit = async () => {
    const { sn: _sn, ...v } = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim()])) as typeof BLANK;
    setBusy(true); const L = await sure({ title: 'Поставить на учёт?', text: 'Инвентарные номера присвоятся автоматически.', rows: [['Оборудование', [v.type, v.vendor, v.model].filter(Boolean).join(' ')], ['Единиц', n], ['Серийные номера', sns.join(', ')], ['Место', v.loc], ['Фото', photos.length || '']], ok: 'Поставить на учёт' }, () => act((t) => addAssets(t, v, sns, photos), (x) => 'Добавлено: ' + x[0] + (x.length > 1 ? ' – ' + x[x.length - 1] : ''))); setBusy(false);
    if (L) { onClose(); openLabels(L); }
  };
  return (<>
    <p className="mb-4">Для оборудования, которое уже есть в компании. Закупка новой техники идёт через заявку и попадает в реестр сама.</p>
    <StickerBox onFound={found} />
    <form className={formGrid} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label><span className={lbl}>Тип оборудования<Star /></span><Combo required list="dl-types" value={f.type} onChange={set('type')} /></label>
      <label><span className={lbl}>Производитель</span><Combo list="dl-vendors" value={f.vendor} onChange={set('vendor')} /></label>
      <label><span className={lbl}>Модель</span><input {...I('model')} /></label>
      <label><span className={lbl}>Состояние</span><select value={f.cond} onChange={(e) => set('cond')(e.target.value)}>{COND.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="col-span-full"><span className={lbl}>Параметры</span><input {...I('params')} placeholder="CPU Ultra 7 256V/16GB/1TB/FHD+/16″" /></label>
      <div className="col-span-full"><label><span className={lbl}>Серийные номера, каждый с новой строки</span><textarea className="w-full" rows={3} value={f.sn} onChange={(e) => set('sn')(e.target.value)} /></label>
        {twins.map(([x, a]) => <p key={x} className="mt-1 text-xs text-bad" role="alert">{x} уже в реестре: {a!.inv}</p>)}
        {codes.some((c) => !sns.includes(c)) && <div className="mt-2"><p className={note}>Коды с наклейки. Сверьте с надписью S/N и нажмите нужный, чтобы добавить или убрать.</p><div className="mt-1.5 flex flex-wrap gap-2">{codes.map((c) => <button key={c} type="button" aria-pressed={sns.includes(c)} className={cx('font-normal wrap-anywhere', sns.includes(c) && 'border-acc bg-sel text-accink')} onClick={() => toggle(c)}>{c}</button>)}</div></div>}</div>
      <label><span className={lbl}>Принято на учёт<Star /></span><input type="date" required {...I('acc')} /></label>
      <div><label><span className={lbl}>Гарантия до</span><input type="date" {...I('war')} /></label><span className="mt-1 flex gap-3">{[12, 24, 36].map((m) => <button key={m} type="button" className={cx(btn.link, 'text-xs')} onClick={() => set('war')(addMonths(f.acc, m))}>{m} мес.</button>)}</span></div>
      <label><span className={lbl}>Стоимость за единицу</span><span className="flex gap-2"><input type="number" step="any" min="0" {...I('cost')} /><select aria-label="Валюта" className="w-24 flex-none" value={f.cur} onChange={(e) => set('cur')(e.target.value)}>{[...new Set([S.org.cur, ...CURS])].map((c) => <option key={c}>{c}</option>)}</select></span></label>
      <label><span className={lbl}>Место хранения</span><Combo list="dl-locs" value={f.loc} onChange={set('loc')} /></label>
      <div className="col-span-full"><AddPhotos small title="Фото состояния" list={photos} set={(x) => { typed.on = true; setPhotos(x); }} />{n > 1 && photos.length > 0 && <p className={cx(note, 'mt-1')}>Фото попадут в карточку каждой из {n} единиц.</p>}</div>
      <StarNote />
      <div className={acts}><button type="submit" className={btn.hot} disabled={busy || twins.length > 0}>{n > 1 ? 'Добавить единиц: ' + n : 'Добавить'}</button><button type="button" onClick={onClose}>Отмена</button></div>
    </form></>
  );
}

export function Registry() {
  const [v, setV] = useState(saved), [tick, setTick] = useState(ticked), last = useRef('');
  const upd = (x: typeof v) => { saved = x; setV(x); }, [add, setAdd] = useState(false), [sheet, setSheet] = useState(false), [more, setMore] = useState(false), ed = can('stock');
  const A = Object.values(S.assets), found = A.filter((a) => match(v.q, a.inv, a.name, a.type, a.vendor, a.model, a.params, a.sn, a.holder, a.dept, a.loc, a.status));
  // Every counter shows what a click on it would leave.
  const left = found.filter((a) => picked(a, v.p)), rows = sorted(left.filter((a) => fits(a, v.f)), v.s), inTab = found.filter((a) => fits(a, v.f)), some = Object.values(v.p).filter(Boolean).length;
  const chosen = sorted(A.filter((a) => tick.has(a.id)), v.s), seen = rows.filter((a) => tick.has(a.id)).length, every = rows.length > 0 && seen === rows.length;
  const mark = (ids: string[], on: boolean) => { const x = new Set(tick); for (const i of ids) if (on) x.add(i); else x.delete(i); ticked = x; setTick(x); };
  // With Shift everything between the previous tick and this one follows it.
  const tickRow = (id: string, on: boolean, shift: boolean) => { const a = rows.findIndex((r) => r.id === last.current), b = rows.findIndex((r) => r.id === id); mark(shift && a >= 0 ? rows.slice(Math.min(a, b), Math.max(a, b) + 1).map((r) => r.id) : [id], on); last.current = id; };
  const Th = ({ k, t, c }: { k: SortKey; t: string; c?: string }) => { const on = v.s.k === k, Ico = v.s.down ? ArrowDown : ArrowUp; return <th className={c} aria-sort={on ? (v.s.down ? 'descending' : 'ascending') : 'none'}><button type="button" title={'Сортировать: ' + t} className={cx('min-h-0! justify-start gap-0.5 rounded-sm border-0 bg-transparent p-0 text-left text-xs leading-tight whitespace-normal font-medium hover:bg-transparent hover:text-ink hover:underline', on ? 'text-ink' : 'text-mute')} onClick={() => upd({ ...v, s: { k, down: on && !v.s.down } })}>{t}{on && <Ico size={12} className="-mr-1.5 shrink-0" />}</button></th>; };
  return (
    <>
      <div className={head}>
        <h1>Реестр активов</h1>
        {S.ready && <div className={actions}>
          {A.length > 0 && <><Find value={v.q} onChange={(q) => upd({ ...v, q })} hint="Номер, модель, S/N, сотрудник" label="Поиск по реестру" />
          <button type="button" title={chosen.length ? 'Этикетки с QR для отмеченных строк' : 'Этикетки с QR для показанных строк. Чтобы напечатать не все, отметьте нужные'} disabled={!chosen.length && !rows.length} onClick={() => openLabels((chosen.length ? chosen : rows).map((a) => a.inv))}><QrCode size={16} />Этикетки{chosen.length > 0 && ': ' + chosen.length}</button>
          {can('export') && <button type="button" title="Выгрузить показанные строки" disabled={!rows.length} onClick={() => exportCsv(rows)}><Download size={16} />Excel (CSV)</button>}</>}
          {ed && <button type="button" title="Заполнить реестр из файла Excel" onClick={() => setSheet(true)}><FileSpreadsheet size={16} />Загрузить из Excel</button>}
          {ed && <button type="button" className={btn.hot} onClick={() => setAdd(true)}><Plus size={18} />Добавить оборудование</button>}
        </div>}
      </div>
      {add && <Drawer title="Добавить оборудование" onClose={() => setAdd(false)}><AddForm onClose={() => { typed.on = false; setAdd(false); }} /></Drawer>}
      {sheet && <Drawer mid title="Загрузить из Excel" onClose={() => setSheet(false)}><SheetForm shown={rows} onClose={() => { typed.on = false; setSheet(false); }} /></Drawer>}
      {!S.ready ? <Loading /> : !A.length ? <div className={tblBox}><p className={empty}>В реестре пока пусто. Добавьте технику, которая уже есть в компании. Новая появится здесь после приёмки по заявке.</p></div> : (
        <>
          <div className="mb-3">
            <Chips label="Фильтр оборудования" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.filter(([k]) => !['chk', 'bad', 'war', 'fix'].includes(k) || k === v.f || A.some((a) => fits(a, k))).map(([k, l, t]) => [k, l, left.filter((a) => fits(a, k)).length, t])} />
          </div>
          <button type="button" className={cx('mb-3 w-full justify-center sm:hidden', some > 0 && 'border-acc bg-sel text-accink')} aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={16} />Фильтры и сортировка{some > 0 && ' (' + some + ')'}</button>
          <div className={cx('mb-3 flex flex-wrap items-end gap-2 max-sm:grid-cols-2', more ? 'max-sm:grid' : 'max-sm:hidden')} role="group" aria-label="Фильтры и сортировка">
            {FILTER.map(([k, l, none]) => <label key={k} className="min-w-0 sm:w-[160px]"><span className={lbl}>{l}</span><select className={cx('w-full', v.p[k] && 'border-acc bg-sel')} value={v.p[k]} onChange={(e) => upd({ ...v, p: { ...v.p, [k]: e.target.value } })}><option value="">Все</option>{choices(inTab, v.p, k).map(([x, n]) => <option key={x} value={x}>{x === NONE ? none || 'Не указан' : x} ({n})</option>)}</select></label>)}
            <div className="flex min-w-0 items-end gap-1 max-sm:col-span-2"><label className="min-w-0 flex-1 sm:w-[150px]"><span className={lbl}>Сортировка</span><select className="w-full" value={v.s.k} onChange={(e) => upd({ ...v, s: { k: e.target.value as SortKey, down: false } })}>{ORDER.filter(([k]) => k !== 'cost' || can('commerce')).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <button type="button" className="size-9 shrink-0 p-0 pointer-coarse:size-11" aria-label={v.s.down ? 'По убыванию. Сменить на возрастание' : 'По возрастанию. Сменить на убывание'} title={v.s.down ? 'По убыванию' : 'По возрастанию'} onClick={() => upd({ ...v, s: { ...v.s, down: !v.s.down } })}>{v.s.down ? <ArrowDown size={16} /> : <ArrowUp size={16} />}</button></div>
            {some > 0 && <button type="button" className={cx(btn.quiet, 'max-sm:col-span-2')} onClick={() => upd({ ...v, p: NOPICKS })}><X size={16} />Сбросить</button>}
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack, 'sm:[&_td]:px-1.5 sm:[&_td:first-child]:pl-3 sm:[&_th]:px-1.5 sm:[&_th:first-child]:pl-3')}>
              <thead><tr><th className="w-9 p-0!"><label className="flex cursor-pointer items-center justify-center p-2.5"><input type="checkbox" className="m-0 size-4 flex-none" aria-label="Отметить все показанные" title="Отметить все показанные" checked={every} disabled={!rows.length} ref={(el) => { if (el) el.indeterminate = seen > 0 && !every; }} onChange={() => mark(rows.map((a) => a.id), !every)} /></label></th>{Th({ k: 'inv', t: 'Инв. номер' })}{Th({ k: 'type', t: 'Тип' })}{Th({ k: 'vendor', t: 'Производитель', c: 'sm:max-lg:hidden' })}{Th({ k: 'model', t: 'Модель' })}<th className="sm:max-lg:hidden">Параметры</th>{Th({ k: 'sn', t: 'Серийный номер' })}{Th({ k: 'cond', t: 'Состояние', c: 'sm:max-lg:hidden' })}{Th({ k: 'holder', t: 'Пользователь' })}{Th({ k: 'status', t: 'Статус и гарантия' })}</tr></thead>
              <tbody>
                {rows.map((a) => {
                  const w = daysTo(a.war), soon = warSoon(a), kept = keptFor(a), away = a.status === FIX ? -(daysTo(a.since) ?? 0) : 0;
                  return (
                    <tr key={a.id} className={cx(rowLink, tick.has(a.id) && 'bg-sel hover:bg-sel')} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button,label')) openMove(a.id); }}>
                      <td className="sm:p-0!" data-l="Для печати"><label className="flex cursor-pointer items-center justify-center p-2.5 select-none max-sm:-my-2 max-sm:min-h-11 max-sm:min-w-11 max-sm:justify-end max-sm:p-0"><input type="checkbox" className="m-0 size-4 flex-none max-sm:size-5" aria-label={'Отметить ' + a.inv + ' для печати этикетки'} checked={tick.has(a.id)} onChange={(e) => tickRow(a.id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey)} /></label></td>
                      <td className="whitespace-nowrap" data-l="Инв. номер"><span><button type="button" className="min-h-0! rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + a.inv} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv></button>
                        {a.reqNo && <span className={cx(note, 'mt-1 block whitespace-nowrap')}>заявка {a.req && S.reqs[a.req] ? <a href={'#z-' + a.req}>{a.reqNo}</a> : a.reqNo}<Smp on={a.sample} /></span>}</span></td>
                      <td className="font-medium" data-l="Тип">{a.type || a.name}</td>
                      <td className="sm:max-lg:hidden" data-l="Производитель">{a.vendor}</td>
                      <td data-l="Модель"><span className="sm:block sm:min-w-[84px] wrap-anywhere">{!(a.model || '').toLowerCase().startsWith((a.vendor || '').toLowerCase()) && <span className="hidden sm:max-lg:inline">{a.vendor} </span>}{a.model}</span></td>
                      <td className="sm:max-lg:hidden" data-l="Параметры"><span className="line-clamp-2 min-w-[88px] text-xs wrap-anywhere" title={a.params}>{a.params}</span></td>
                      <td className="text-xs whitespace-nowrap max-sm:whitespace-normal" data-l="S/N">{a.sn}</td>
                      <td className="sm:max-lg:hidden" data-l="Состояние">{a.cond}</td>
                      <td data-l="Пользователь"><span>{a.holder || <span className="text-mute">{kept?.emp ? 'для: ' + kept.emp : 'нет'}</span>}{a.dept && <span className={cx(note, 'block')}>{a.dept}</span>}</span></td>
                      <td data-l="Статус"><span><AssetTag a={a} />{away > 0 && <span className={cx(note, 'mt-1 block')}>{days(away)}</span>}{a.war && a.status !== OFF && <span className={cx('mt-1 block text-xs lg:max-w-[100px]', soon ? 'font-medium text-wait' : 'text-mute')} title={'Гарантия до ' + fd(a.war)}>{w! < 0 ? 'гарантия истекла' : soon ? 'гарантия: ' + days(w!) : 'гарантия до\u00a0' + fd(a.war)}</span>}</span></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={10} className="text-mute">{v.q ? 'По запросу «' + v.q + '» ничего не найдено' + (some ? ' с этими фильтрами.' : '.') : some ? 'С этими фильтрами ничего нет.' : 'Такого оборудования нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
          {chosen.length > 0 && <div className="sticky bottom-0 z-2 flex flex-wrap items-center gap-2 border-t border-t-rule bg-bg py-3" role="region" aria-label="Отмеченные для печати">
            <span className="mr-2" role="status">Отмечено: <b className="tabular-nums">{chosen.length}</b>{chosen.length > seen && <span className={note}>, из них не показано: {chosen.length - seen}</span>}</span>
            <button type="button" className={btn.hot} onClick={() => openLabels(chosen.map((a) => a.inv))}><QrCode size={16} />Напечатать этикетки</button>
            {!every && rows.length > 0 && <button type="button" onClick={() => mark(rows.map((a) => a.id), true)}>Отметить все показанные: {rows.length}</button>}
            <button type="button" className={btn.quiet} onClick={() => mark([...tick], false)}><X size={16} />Снять отметки</button>
          </div>}
        </>
      )}
    </>
  );
}
