// Filling in serial numbers and places while walking round with a phone: label, serial number, place, next unit.
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { act, S } from '../lib/store';
import { fillAssets, snOwner, type Filled } from '../lib/ops';
import { findUnit, INVRE, codeOf } from '../lib/invno';
import { aName, OFF, type Asset } from '../lib/model';
import { match } from '../lib/util';
import { Find, Inv } from './bits';
import { Scanner, signal } from './Scanner';
import { Combo } from './Combo';
import { btn, cx, lbl, note, panel } from '../ui';

const NONE = 'б/н';
/** Our label rather than a barcode of the manufacturer. */
const isLabel = (t: string) => /#a-|\/assets\//i.test(t) || (/^NT-/i.test(codeOf(t)) && INVRE.test(codeOf(t).toUpperCase()));
/** What a maker prints: links are of no use, "S/N:" in front is not part of the number. */
const serialOf = (t: string) => { const x = t.replace(/^\s*(s\/?n|serial( ?(no|number))?)\s*[:#]\s*/i, '').trim(); return /^[\x21-\x7e]{4,40}$/.test(x) && !/:\/\//.test(x) ? x : ''; };
export const blank = () => Object.values(S.assets).filter((a) => a.status !== OFF && !a.sample && (!a.sn || !a.loc));
/** The place chosen last is offered for the next unit: a room is usually done at once. */
let lastPlace = '';

export function Fill() {
  const [id, setId] = useState(''), [sn, setSn] = useState(''), [loc, setLoc] = useState(''), [seen, setSeen] = useState<string[]>([]), [miss, setMiss] = useState(''), [busy, setBusy] = useState(false), [q, setQ] = useState(''), [list, setList] = useState(false);
  const a = S.assets[id], L = blank(), noSn = L.filter((x) => !x.sn).length, noLoc = L.filter((x) => !x.loc).length;
  const open = (x: Asset) => { setId(x.id); setSn(x.sn || ''); setLoc(lastPlace || x.loc || ''); setSeen([]); setMiss(''); setList(false); window.scrollTo(0, 0); };
  const label = (t: string) => { const x = findUnit(t); if (x && x.status !== OFF) { signal('ok'); open(x); } else { signal('bad'); setMiss(x ? x.inv + ' списано' : 'Не найдено: ' + t.trim().slice(0, 80)); } };
  const barcode = (t: string) => {
    if (isLabel(t)) { const x = findUnit(t); if (x && x.id !== id) { if (sn.trim() !== (a.sn || '')) { signal('bad'); setMiss('Сначала сохраните ' + a.inv + ' или нажмите «Другая единица»'); } else label(t); } return; }
    const x = serialOf(t); if (!x || seen.includes(x)) return; signal('ok');
    // One sticker may give several codes at once.
    setSeen((L) => (L.includes(x) ? L : [...L, x].slice(-6))); setSn((s) => s || x);
  };
  const v: Filled['v'] = {}, was: Filled['was'] = {}; if (a) { if (sn.trim() && sn.trim() !== (a.sn || '')) { v.sn = sn.trim(); was.sn = a.sn || ''; } if (loc.trim() && loc.trim() !== (a.loc || '')) { v.loc = loc.trim(); was.loc = a.loc || ''; } }
  const twin = v.sn ? snOwner(v.sn, id) : undefined, any = Object.keys(v).length > 0;
  const save = async () => { setBusy(true); const r = await act((t) => fillAssets(t, [{ id, v, was }]), a.inv + ': сохранено'); setBusy(false); if (r !== undefined) { if (v.loc) lastPlace = v.loc; setId(''); } };
  const aim = !!a && !a.sn && !seen.length && sn !== NONE;
  const shown = L.filter((x) => match(q, x.inv, x.name, x.holder, x.dept, x.loc)).sort((x, y) => (x.holder || 'яяя').localeCompare(y.holder || 'яяя', 'ru') || x.inv.localeCompare(y.inv));
  return (
    <div className="mx-auto grid w-full max-w-[520px] gap-3">
      <p className={note} role="status">{L.length ? 'Осталось заполнить: S/N у ' + noSn + ', место у ' + noLoc + '.' : Object.keys(S.assets).length ? 'Серийные номера и места указаны у всего оборудования.' : 'В реестре пока пусто.'}</p>
      {a && <div><Inv>{a.inv}</Inv><h2 className="mt-1.5 wrap-anywhere">{aName(a)}</h2><p className={note}>{[a.holder || 'на складе', a.dept].filter(Boolean).join(', ')}</p></div>}
      {/* The camera comes first until something is read, then the form takes its place. */}
      {a && <form className={cx(panel, 'grid gap-3', aim && 'order-2')} onSubmit={(e) => { e.preventDefault(); if (any && !twin && !busy) save(); }}>
          <div><label><span className={lbl}>Серийный номер</span><input className="w-full" value={sn} onChange={(e) => setSn(e.target.value)} placeholder="Наведите камеру на штрихкод или введите" autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={!!twin} /></label>
            {twin && <p className="mt-1 text-xs text-bad" role="alert">Этот номер уже у {twin.inv}, {aName(twin)}.</p>}
            <div className="mt-2 flex flex-wrap gap-2">{seen.filter((x) => x !== sn).map((x) => <button key={x} type="button" className="font-normal wrap-anywhere" onClick={() => setSn(x)}>{x}</button>)}{!sn && <button type="button" className={btn.quiet} onClick={() => setSn(NONE)}>Номера нет</button>}</div>
            {seen.length > 1 && <p className={cx(note, 'mt-1')}>Прочитано несколько кодов. Сверьте с надписью S/N на наклейке.</p>}</div>
          <label><span className={lbl}>Место{a.loc && loc.trim() !== a.loc && <span className="font-normal"> (сейчас: {a.loc})</span>}</span><Combo list="dl-locs" value={loc} onChange={setLoc} /></label>
          <div className="flex flex-wrap gap-2"><button type="submit" className={btn.hot} disabled={busy || !any || !!twin}>Сохранить</button><button type="button" onClick={() => setId('')}><ArrowLeft size={16} />Другая единица</button></div>
      </form>}
      <div className={cx(aim && 'order-1')}><Scanner key={a ? 'sn' : 'qr'} serial={!!a} onCode={a ? barcode : label}>{miss && <p className="rounded-lg bg-badbg px-4 py-2.5 wrap-anywhere" role="alert">{miss}</p>}</Scanner></div>
      {!a && L.length > 0 && <section className={panel}>
        <button type="button" className={btn.link} aria-expanded={list} onClick={() => setList(!list)}>{list ? 'Скрыть список' : 'Выбрать из списка без этикетки'}</button>
        {list && <div className="mt-3 grid gap-2"><Find value={q} onChange={setQ} hint="Сотрудник, номер, модель" label="Поиск по списку" />
          <ul className="m-0 grid list-none p-0">{shown.map((x) => <li key={x.id} className="border-t border-t-rule first:border-t-0"><button type="button" className="h-auto min-h-11 w-full justify-start border-0 bg-transparent px-1 py-2 text-left font-normal whitespace-normal" onClick={() => open(x)}><span className="min-w-0 wrap-anywhere">{aName(x)}<span className={cx(note, 'block')}>{[x.inv, x.holder || 'на складе', !x.sn && 'нет S/N', !x.loc && 'нет места'].filter(Boolean).join(' · ')}</span></span></button></li>)}</ul>
          {!shown.length && <p className="text-mute">Ничего не найдено.</p>}</div>}
      </section>}
    </div>
  );
}
