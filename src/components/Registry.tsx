// Asset register: status filters with counters, search, CSV export; a row opens the card with movements.
import { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { addAssets } from '../lib/ops';
import { keptFor } from '../lib/logic';
import { can } from '../lib/roles';
import { CURS } from '../lib/money';
import { download } from '../lib/docs';
import { addMonths, csvCell, days, daysTo, fd, match, today } from '../lib/util';
import { BAD, COND, FIX, FREE, OFF, OUT, RES, USE, type Asset } from '../lib/model';
import { AssetTag, Chips, Drawer, Find, Inv, Loading, Smp, Star, StarNote, typed, warSoon } from './bits';
import { sure } from './Sure';
import { Combo } from './Combo';
import { openMove } from './MoveDialog';
import { actions, acts, btn, cx, empty, formGrid, head, lbl, note, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'reg' | 'free' | 'res' | 'use' | 'chk' | 'fix' | 'bad' | 'war' | 'off';
const fits = (a: Asset, f: F) => ({ reg: a.status !== OFF, free: a.status === FREE && !a.chk, res: a.status === RES, use: a.status === OUT || a.status === USE, chk: !!a.chk, fix: a.status === FIX, bad: a.status === BAD, war: warSoon(a), off: a.status === OFF })[f];
const LABEL: [F, string, ('wait' | 'red')?][] = [['reg', 'На учёте'], ['free', 'Свободно'], ['res', 'Резерв'], ['use', 'У сотрудников'], ['chk', 'Проверить', 'wait'], ['fix', 'В ремонте', 'wait'], ['bad', 'Неисправно', 'red'], ['war', 'Гарантия до 90 дней', 'wait'], ['off', 'Списано']];
let saved: { q: string; f: F } = { q: '', f: 'reg' };

/** What is on screen goes to the file: filter and search apply. */
function exportCsv(list: Asset[]) {
  const A = list.slice().sort((a, b) => (a.inv < b.inv ? -1 : 1));
  const lines = [['Инв. номер', 'Тип', 'Производитель', 'Модель', 'Параметры', 'Серийный номер', 'Состояние', 'Статус', 'Пользователь', 'Должность', 'Подразделение', 'Принято на учёт', 'Гарантия до', 'Заявка', 'Стоимость', 'Валюта', 'Место хранения'].map(csvCell).join(';')]
    .concat(A.map((a) => [a.inv, a.type || a.name, a.vendor, a.model, a.params, a.sn, a.cond, a.status, a.holder, a.pos, a.dept, fd(a.acc), fd(a.war), a.reqNo, can('commerce') ? a.cost : '', a.cur || S.org.cur, a.loc].map(csvCell).join(';')));
  download('Реестр_IT-активов_' + today() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
  toast('Выгружено единиц: ' + A.length);
}

const BLANK = { type: '', vendor: '', model: '', params: '', cond: 'Новый', cost: '', cur: S.org.cur, acc: today(), war: '', loc: 'Склад IT', sn: '' };
/** Equipment bought before the system or without a request. One serial number per line, one unit per number. */
function AddForm({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ ...BLANK, cur: S.org.cur }), [busy, setBusy] = useState(false), set = (k: keyof typeof BLANK) => (v: string) => setF({ ...f, [k]: v });
  const I = (k: keyof typeof BLANK) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k)(e.target.value) });
  const sns = f.sn.split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean), n = Math.max(1, sns.length);
  const submit = async () => {
    const { sn: _sn, ...v } = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.trim()])) as typeof BLANK;
    setBusy(true); const L = await sure({ title: 'Поставить на учёт?', text: 'Инвентарные номера присвоятся автоматически.', rows: [['Оборудование', [v.type, v.vendor, v.model].filter(Boolean).join(' ')], ['Единиц', n], ['Серийные номера', sns.join(', ')], ['Место', v.loc]], ok: 'Поставить на учёт' }, () => act((t) => addAssets(t, v, sns), (x) => 'Добавлено: ' + x[0] + (x.length > 1 ? ' – ' + x[x.length - 1] : ''))); setBusy(false);
    if (L) onClose();
  };
  return (
    <form className={formGrid} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <p className="col-span-full">Для оборудования, которое уже есть в компании. Закупка новой техники идёт через заявку и попадает в реестр сама.</p>
      <label><span className={lbl}>Тип оборудования<Star /></span><Combo required list="dl-types" value={f.type} onChange={set('type')} /></label>
      <label><span className={lbl}>Производитель</span><Combo list="dl-vendors" value={f.vendor} onChange={set('vendor')} /></label>
      <label><span className={lbl}>Модель</span><input {...I('model')} /></label>
      <label><span className={lbl}>Состояние</span><select value={f.cond} onChange={(e) => set('cond')(e.target.value)}>{COND.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="col-span-full"><span className={lbl}>Параметры</span><input {...I('params')} placeholder="CPU Ultra 7 256V/16GB/1TB/FHD+/16″" /></label>
      <label className="col-span-full"><span className={lbl}>Серийные номера, каждый с новой строки</span><textarea rows={4} value={f.sn} onChange={(e) => set('sn')(e.target.value)} /></label>
      <label><span className={lbl}>Принято на учёт<Star /></span><input type="date" required {...I('acc')} /></label>
      <div><label><span className={lbl}>Гарантия до</span><input type="date" {...I('war')} /></label><span className="mt-1 flex gap-3">{[12, 24, 36].map((m) => <button key={m} type="button" className={cx(btn.link, 'text-xs')} onClick={() => set('war')(addMonths(f.acc, m))}>{m} мес.</button>)}</span></div>
      <label><span className={lbl}>Стоимость за единицу</span><span className="flex gap-2"><input type="number" step="any" min="0" {...I('cost')} /><select aria-label="Валюта" className="w-24 flex-none" value={f.cur} onChange={(e) => set('cur')(e.target.value)}>{[...new Set([S.org.cur, ...CURS])].map((c) => <option key={c}>{c}</option>)}</select></span></label>
      <label><span className={lbl}>Место хранения</span><Combo list="dl-locs" value={f.loc} onChange={set('loc')} /></label>
      <StarNote />
      <div className={acts}><button type="submit" className={btn.hot} disabled={busy}>{n > 1 ? 'Добавить единиц: ' + n : 'Добавить'}</button><button type="button" onClick={onClose}>Отмена</button></div>
    </form>
  );
}

export function Registry() {
  const [v, setV] = useState(saved);
  const upd = (x: typeof v) => { saved = x; setV(x); }, [add, setAdd] = useState(false), ed = can('stock');
  const A = Object.values(S.assets).sort((a, b) => (a.inv < b.inv ? 1 : -1));
  const rows = A.filter((a) => fits(a, v.f) && match(v.q, a.inv, a.name, a.type, a.vendor, a.model, a.params, a.sn, a.holder, a.dept, a.loc, a.status));
  return (
    <>
      <div className={head}>
        <h1>Реестр активов</h1>
        {S.ready && <div className={actions}>
          {A.length > 0 && <><Find value={v.q} onChange={(q) => upd({ ...v, q })} hint="Номер, модель, S/N, сотрудник" label="Поиск по реестру" />
          {can('export') && <button type="button" title="Выгрузить показанные строки" disabled={!rows.length} onClick={() => exportCsv(rows)}><Download size={16} />Excel (CSV)</button>}</>}
          {ed && <button type="button" className={btn.hot} onClick={() => setAdd(true)}><Plus size={18} />Добавить оборудование</button>}
        </div>}
      </div>
      {add && <Drawer title="Добавить оборудование" onClose={() => setAdd(false)}><AddForm onClose={() => { typed.on = false; setAdd(false); }} /></Drawer>}
      {!S.ready ? <Loading /> : !A.length ? <div className={tblBox}><p className={empty}>В реестре пока пусто. Добавьте технику, которая уже есть в компании. Новая появится здесь после приёмки по заявке.</p></div> : (
        <>
          <div className="mb-3">
            <Chips label="Фильтр оборудования" value={v.f} onPick={(f) => upd({ ...v, f })} list={LABEL.filter(([k]) => !['chk', 'bad', 'war', 'fix'].includes(k) || k === v.f || A.some((a) => fits(a, k))).map(([k, l, t]) => [k, l, A.filter((a) => fits(a, k)).length, t])} />
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack, '[&_td]:px-2 [&_td:first-child]:pl-3 [&_th]:px-2 [&_th:first-child]:pl-3')}>
              <thead><tr><th>Инв. номер</th><th>Тип</th><th className="sm:max-lg:hidden">Производитель</th><th>Модель</th><th className="sm:max-lg:hidden">Параметры</th><th>Серийный номер</th><th className="sm:max-lg:hidden">Состояние</th><th>Пользователь</th><th>Статус и гарантия</th></tr></thead>
              <tbody>
                {rows.map((a) => {
                  const w = daysTo(a.war), soon = warSoon(a), kept = keptFor(a), away = a.status === FIX ? -(daysTo(a.since) ?? 0) : 0;
                  return (
                    <tr key={a.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) openMove(a.id); }}>
                      <td className="whitespace-nowrap" data-l="Инв. номер"><span><button type="button" className="min-h-0! rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + a.inv} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv></button>
                        {a.reqNo && <span className={cx(note, 'mt-1 block whitespace-nowrap')}>заявка {a.req && S.reqs[a.req] ? <a href={'#z-' + a.req}>{a.reqNo}</a> : a.reqNo}<Smp on={a.sample} /></span>}</span></td>
                      <td className="font-medium" data-l="Тип">{a.type || a.name}</td>
                      <td className="sm:max-lg:hidden" data-l="Производитель">{a.vendor}</td>
                      <td data-l="Модель"><span>{!(a.model || '').toLowerCase().startsWith((a.vendor || '').toLowerCase()) && <span className="hidden sm:max-lg:inline">{a.vendor} </span>}{a.model}</span></td>
                      <td className="sm:max-lg:hidden" data-l="Параметры"><span className="line-clamp-2 min-w-[110px] text-xs wrap-anywhere" title={a.params}>{a.params}</span></td>
                      <td className="text-xs whitespace-nowrap max-sm:whitespace-normal" data-l="S/N">{a.sn}</td>
                      <td className="sm:max-lg:hidden" data-l="Состояние">{a.cond}</td>
                      <td data-l="Пользователь"><span>{a.holder || <span className="text-mute">{kept?.emp ? 'для: ' + kept.emp : 'нет'}</span>}{a.dept && <span className={cx(note, 'block')}>{a.dept}</span>}</span></td>
                      <td data-l="Статус"><span><AssetTag a={a} />{away > 0 && <span className={cx(note, 'mt-1 block')}>{days(away)}</span>}{a.war && a.status !== OFF && <span className={cx('mt-1 block text-xs lg:max-w-[100px]', soon ? 'font-medium text-wait' : 'text-mute')} title={'Гарантия до ' + fd(a.war)}>{w! < 0 ? 'гарантия истекла' : soon ? 'гарантия: ' + days(w!) : 'гарантия до\u00a0' + fd(a.war)}</span>}</span></td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={9} className="text-mute">{v.q ? 'По запросу «' + v.q + '» ничего не найдено.' : 'Такого оборудования нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
