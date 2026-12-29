// Hand equipment out from stock to a person, or take back everything they have: several units, one act.
import { useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { act as run, S, toast } from '../lib/store';
import { freeAssets, holds, knownDept } from '../lib/logic';
import { move } from '../lib/ops';
import { moveDoc, saveDoc } from '../lib/docs';
import { moveItem } from '../lib/doclist';
import { fillTpl, mvData, mvId } from '../lib/templates';
import { fd, match, today } from '../lib/util';
import { aName, ISSUE, MOVEDOC, MOVES, TECH_STATES, type Asset, type Move } from '../lib/model';
import { Inv, Star, typed } from './bits';
import { sure } from './Sure';
import { Paper, type PaperHandle } from './Paper';
import { acts, btn, cx, formGrid, lbl, note, panel } from '../ui';

/** Download the act of a movement: the user's template when there is one, else the sheet as shown. */
export async function saveAct(a: Asset, m: Move, html?: string) {
  const t = MOVEDOC[m.a] || 'Акт', id = mvId(m.a);
  if (S.tpl[id] && (await fillTpl(id, t + ' ' + (m.no || a.inv), mvData(a, m)))) return;
  saveDoc(t, m.no || a.inv, html || moveDoc(a, m));
}
export function Handover({ person, back, why = '', onBack }: { person: { name: string; pos?: string }; back: boolean; why?: string; onBack: () => void }) {
  const list = back ? holds(person.name) : freeAssets();
  const [ids, setIds] = useState<string[]>(() => (back ? list.map((a) => a.id) : []));
  const [q, setQ] = useState('');
  const [f, setF] = useState({ d: today(), state: TECH_STATES[0], why, dept: knownDept(person.name) });
  const [act, setAct] = useState<{ a: Asset; m: Move } | null>(null), [busy, setBusy] = useState(false);
  const paper = useRef<PaperHandle>(null);
  const backBtn = <button type="button" className={cx(btn.quiet, 'mb-3 -ml-2 px-2')} onClick={onBack}><ArrowLeft size={16} />{person.name}</button>;

  if (act) return <>{backBtn}<Paper ref={paper} html={moveDoc(act.a, act.m)} doc={moveItem(act.a, act.m)} onDownload={() => saveAct(act.a, act.m, paper.current?.html())} title={MOVEDOC[act.m.a]} /></>;

  const L = list.filter((a) => ids.includes(a.id)), rows = list.filter((a) => match(q, a.inv, aName(a), a.params, a.sn));
  const submit = async () => {
    if (!L.length) { toast('Отметьте оборудование'); return; }
    const m: Move = back ? { a: MOVES[0], d: f.d, state: f.state, why: f.why.trim(), txt: f.why.trim() } : { a: ISSUE, d: f.d, state: f.state, why: f.why.trim(), emp: person.name, pos: person.pos || '', dept: f.dept.trim(), txt: person.name };
    setBusy(true); const a = await sure({ title: back ? 'Принять оборудование на склад?' : 'Выдать оборудование сотруднику?', rows: [['Сотрудник', person.name], ['Оборудование', <>{L.map((z) => <span key={z.id} className="block">{z.inv} {aName(z)}</span>)}</>], ['Дата', fd(f.d)], ['Состояние', f.state]], ok: back ? 'Принять' : 'Выдать' }, () => run((t) => move(t, L.map((z) => z.id), m), back ? 'Принято на склад: ' + L.length + '. Осталось проверить' : 'Выдано: ' + L.length)); setBusy(false);
    if (a) { typed.on = false; setAct({ a, m: a.hist[a.hist.length - 1] }); }
  };
  return (
    <>
      {backBtn}
      <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h3 className="col-span-full">{back ? 'Принять оборудование на склад' : 'Выдать со склада'}</h3>
        {!list.length ? <p className="col-span-full text-mute">{back ? 'За сотрудником ничего не числится.' : 'Свободного проверенного оборудования на складе нет. Создайте заявку: NavTech подберёт или купит технику.'}</p> : <>
          {list.length > 6 && <input type="search" className="col-span-full" placeholder="Номер, модель, S/N" aria-label="Поиск на складе" value={q} onChange={(e) => setQ(e.target.value)} />}
          <fieldset className="col-span-full grid max-h-[40vh] gap-1.5 overflow-y-auto">
            <legend>{back ? 'Что возвращают' : 'Что выдать'}<Star /></legend>
            {rows.map((a) => (
              <label key={a.id} className={cx('flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2', ids.includes(a.id) ? 'border-acc bg-sel' : 'border-field')}>
                <input type="checkbox" className="m-0 size-4 flex-none" checked={ids.includes(a.id)} onChange={(e) => setIds(e.target.checked ? [...ids, a.id] : ids.filter((i) => i !== a.id))} />
                <Inv>{a.inv}</Inv><span className="flex-1">{aName(a)}<span className={cx(note, 'block')}>{[a.params, a.sn && 'S/N ' + a.sn].filter(Boolean).join(' · ')}</span></span>
              </label>
            ))}
            {!rows.length && <p className="text-mute">Ничего не найдено.</p>}
          </fieldset>
          <label><span className={lbl}>Дата<Star /></span><input type="date" required value={f.d} onChange={(e) => setF({ ...f, d: e.target.value })} /></label>
          <label><span className={lbl}>Техническое состояние</span><select value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>{TECH_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
          {!back && <label><span className={lbl}>Подразделение</span><input value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })} /></label>}
          <label className={back ? 'col-span-full' : undefined}><span className={lbl}>{back ? 'Причина' : 'Основание'}</span><input value={f.why} placeholder={back ? 'Увольнение, замена' : 'Новый сотрудник, замена'} onChange={(e) => setF({ ...f, why: e.target.value })} /></label>
          <div className={acts}><button type="submit" className={btn.hot} disabled={!L.length || busy}>{(back ? 'Принять' : 'Выдать') + (L.length ? ' (' + L.length + ')' : '') + ' и открыть акт'}</button></div>
        </>}
      </form>
    </>
  );
}
