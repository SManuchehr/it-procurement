// Side panel of one asset: movements (return, transfer, repair, write-off) with the act, the editable card, history.
import { useRef, useState, useSyncExternalStore } from 'react';
import { QrCode } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { knownDept, personByName } from '../lib/logic';
import { BROKEN, CHECKED, delAsset, editAsset, move, NEXT, renumber, signed } from '../lib/ops';
import { can as may } from '../lib/roles';
import { CURS } from '../lib/money';
import { moveDoc } from '../lib/docs';
import { mvId } from '../lib/templates';
import { fd, today } from '../lib/util';
import { aName, COND, FREE, hasAct, ISSUE, MOVEDOC, MOVES, OUT, TECH_STATES, type Asset, type Move } from '../lib/model';
import { AssetTag, Confirm, Drawer, Inv, Star, Tabs, typed } from './bits';
import { PhotoRow } from './Photos';
import { Pics } from './Pics';
import { openLabels } from './Labels';
import { sure } from './Sure';
import { saveAct } from './Handover';
import { Combo } from './Combo';
import { Paper, type PaperHandle } from './Paper';
import { acts, btn, cx, formGrid, lbl, note, panel } from '../ui';

let cur: { id: string; hist?: number; act?: string } | null = null;
const subs = new Set<() => void>();
const emitDlg = () => { for (const f of subs) f(); };
export function openMove(id: string, hist?: number, act?: string) { cur = { id, hist, act }; emitDlg(); }
export function closeMove() { cur = null; emitDlg(); }
const useDlg = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);

/** Movements that make sense for the current status and are allowed for the role. */
export const movesOf = (a: Asset) => (a.res ? [] : a.chk ? [CHECKED, BROKEN, MOVES[2], MOVES[4]] : NEXT[a.status] || []).filter((m) => may('stock') || (may('repair') && [CHECKED, BROKEN, MOVES[2], MOVES[3]].includes(m)));
export const NAME: Record<string, string> = { [ISSUE]: 'Выдать сотруднику', [MOVES[0]]: 'Вернуть на склад', [MOVES[1]]: 'Передать сотруднику', [MOVES[2]]: 'В ремонт', [MOVES[3]]: 'Принять из ремонта', [MOVES[4]]: 'Списать', [CHECKED]: 'Проверено, исправно', [BROKEN]: 'Признать неисправным' };
const blankMove = (a: Asset, act?: string) => ({ a: act || movesOf(a)[0] || MOVES[0], d: today(), state: TECH_STATES[0], emp: '', pos: '', dept: '', why: '', com: '' });
const cardOf = (a: Asset) => ({ type: a.type || a.name || '', vendor: a.vendor || '', model: a.model || '', cond: a.cond || 'Новый', params: a.params || '', sn: a.sn || '', war: a.war || '', cost: String(a.cost ?? ''), cur: a.cur || S.org.cur, loc: a.loc || '' });

export function MoveDialog() {
  const dlg = useDlg(), a = dlg && S.assets[dlg.id];
  if (!a) return null;
  return (
    <Drawer wide key={a.id} onClose={closeMove} title={<span className="flex flex-wrap items-center gap-2.5"><Inv>{a.inv}</Inv>{aName(a)}<AssetTag a={a} /></span>}
      sub={[a.holder && 'У сотрудника: ' + a.holder + (a.dept ? ', ' + a.dept : ''), a.sn && 'S/N ' + a.sn, !a.holder && a.loc && 'место: ' + a.loc, a.war && 'гарантия до ' + fd(a.war)].filter(Boolean).join(' · ')}>
      <Body key={dlg!.hist ?? ''} a={a} hist={dlg!.hist} first={dlg!.act} />
    </Drawer>
  );
}

/** Correcting the number: rare, for administrators, the reason stays in the history. */
function NumberForm({ a }: { a: Asset }) {
  const [on, setOn] = useState(false), [v, setV] = useState(''), [why, setWhy] = useState('');
  if (!on) return <button type="button" className={cx(btn.quiet, 'justify-self-start')} onClick={() => setOn(true)}>Сменить инвентарный номер</button>;
  const save = async () => { const r = await sure({ title: 'Сменить инвентарный номер?', text: 'Прежний номер останется в истории и больше никому не достанется. Старая этикетка продолжит открывать эту карточку, но её лучше заменить.', rows: [['Сейчас', a.inv], ['Станет', v.trim().toUpperCase() || 'следующий по формату'], ['Причина', why]], ok: 'Сменить номер' }, () => act((t) => renumber(t, a.id, v, why), (x) => 'Новый номер: ' + x)); if (r) { typed.on = false; setOn(false); openLabels([r]); } };
  return (
    <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label><span className={lbl}>Новый номер</span><input value={v} placeholder="Пусто: следующий по формату" onChange={(e) => setV(e.target.value)} /></label>
      <label><span className={lbl}>Причина<Star /></span><input required value={why} onChange={(e) => setWhy(e.target.value)} /></label>
      <div className={acts}><button type="submit" className={btn.hot}>Сменить номер</button><button type="button" onClick={() => setOn(false)}>Отмена</button></div>
    </form>
  );
}

function Body({ a, hist, first }: { a: Asset; hist?: number; first?: string }) {
  const ed = may('stock'), can = movesOf(a), [busy, setBusy] = useState(false);
  const [m, setM] = useState(() => blankMove(a, first));
  const [card, setCard] = useState(() => cardOf(a));
  const [shown, setShown] = useState<number | undefined>(hist ?? (can.length ? undefined : (a.hist || []).reduce<number | undefined>((z, h, i) => (hasAct(h) ? i : z), undefined)));
  const [tab, setTab] = useState<'move' | 'card' | 'hist'>(hist !== undefined || !can.length ? 'hist' : 'move');
  const paper = useRef<PaperHandle>(null);

  const preview: Move = { ...m, no: a.inv + '/' + ((a.hist || []).length + 1), from: { holder: a.holder, pos: a.pos, dept: a.dept, status: a.status } };
  const doc: Move = shown !== undefined && a.hist[shown] ? a.hist[shown] : preview;
  const transfer = m.a === MOVES[1] || m.a === ISSUE, kept = a.res ? S.reqs[a.res] : undefined;
  const setF = (k: string, v: string) => { setM({ ...m, [k]: v }); setShown(undefined); };
  const H = (a.hist || []).slice().reverse(), photos = may('commerce') && a.pur ? S.purs[a.pur]?.recv?.photos : undefined;

  const submit = async () => {
    const v = Object.fromEntries(Object.entries(m).map(([k, x]) => [k, String(x).trim()])) as unknown as Move;
    v.txt = transfer ? v.emp : v.why || ''; if (!transfer) { delete v.emp; delete v.pos; delete v.dept; }
    setBusy(true); const x = await sure({ title: (NAME[v.a] || v.a) + '?', text: v.a === 'Списание' ? 'После списания вернуть единицу в работу нельзя.' : undefined, bad: v.a === 'Списание', rows: [['Оборудование', a.inv + ' ' + aName(a)], ['Сейчас у', a.holder], ['Кому', transfer ? [v.emp, v.dept].filter(Boolean).join(', ') : ''], ['Дата', fd(v.d)], ['Причина', v.why]], ok: NAME[v.a] || v.a }, () => act((t) => move(t, [a.id], v), 'Готово: ' + (NAME[v.a] || v.a).toLowerCase())); setBusy(false);
    if (x) { typed.on = false; openMove(a.id, x.hist.length - 1); }
  };
  const saveCard = async () => {
    const v = Object.fromEntries(Object.entries(card).map(([k, x]) => [k, String(x).trim()]));
    setBusy(true); if ((await act((t) => editAsset(t, a.id, v), 'Карточка сохранена')) !== undefined) typed.on = false; setBusy(false);
  };
  const pick = (k: typeof tab) => { setTab(k); if (k === 'move') setShown(undefined); };
  const withDoc = (tab === 'move' && !!MOVEDOC[m.a]) || (tab === 'hist' && shown !== undefined && hasAct(a.hist[shown]));

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4"><Tabs label="Карточка актива" value={tab} onPick={pick} list={[...(can.length ? [['move', 'Движение'] as ['move', string]] : []), ['card', 'Карточка'], ['hist', 'История']]} /><button type="button" className="mb-4" onClick={() => openLabels([a.inv])}><QrCode size={16} />Этикетка с QR</button></div>
      {a.res && <p className="mb-4 rounded-lg bg-waitbg px-4 py-2.5">Зарезервировано по заявке {kept ? <><a href={'#z-' + kept.id} onClick={closeMove}>{a.reqNo}</a> ({kept.emp})</> : a.reqNo}. Выдача и снятие резерва — в заявке.</p>}
      {a.status === OUT && ed && <p className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-waitbg px-4 py-2.5"><span className="flex-1">Выдано, но акт ещё не отмечен подписанным.</span><button type="button" onClick={() => sure({ title: 'Акт подписан сотрудником?', rows: [['Оборудование', a.inv + ' ' + aName(a)], ['Сотрудник', a.holder]], ok: 'Акт подписан' }, () => act((t) => signed(t, [a.id]), 'Отмечено'))}>Акт подписан</button></p>}
      <div className={cx('grid items-start gap-4', withDoc ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]' : 'max-w-[680px]')}>
        {tab === 'move' && (
          <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="col-span-full"><span className={lbl}>Что происходит с оборудованием</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Действие">{can.map((x) => <button key={x} type="button" aria-pressed={m.a === x} className={cx('px-3', m.a === x && 'border-acc bg-sel text-accink hover:bg-sel')} onClick={() => setF('a', x)}>{NAME[x] || x}</button>)}</div>
            </div>
            {transfer && <>
              <label className="col-span-full"><span className={lbl}>Кому<Star /></span><Combo strict required placeholder="Выберите из списка" list="dl-emps" value={m.emp} onChange={(v) => { const p = personByName(v); setM({ ...m, emp: v, pos: p?.pos || m.pos, dept: (p && knownDept(v)) || m.dept }); setShown(undefined); }} /></label>
              <label><span className={lbl}>Должность</span><Combo list="dl-pos" value={m.pos} onChange={(v) => setF('pos', v)} /></label>
              <label><span className={lbl}>Подразделение</span><Combo list="dl-depts" value={m.dept} onChange={(v) => setF('dept', v)} /></label>
            </>}
            <label><span className={lbl}>Дата<Star /></span><input type="date" required value={m.d} onChange={(e) => setF('d', e.target.value)} /></label>
            <label><span className={lbl}>Техническое состояние</span><select value={m.state} onChange={(e) => setF('state', e.target.value)}>{TECH_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="col-span-full"><span className={lbl}>Причина{m.a === MOVES[4] && <Star />}</span><input required={m.a === MOVES[4]} value={m.why} placeholder={m.a === MOVES[4] ? 'Почему списываем: не подлежит ремонту, устарело' : 'Увольнение, замена, поломка'} onChange={(e) => setF('why', e.target.value)} /></label>
            <label className="col-span-full"><span className={lbl}>{m.a === 'Списание' ? 'Члены комиссии (через запятую)' : 'Присутствовали (через запятую)'}</span><input value={m.com} onChange={(e) => setF('com', e.target.value)} /></label>
            <div className={acts}><button type="submit" className={btn.hot} disabled={busy}>{MOVEDOC[m.a] ? 'Оформить и сформировать акт' : 'Сохранить'}</button></div>
          </form>
        )}
        {tab === 'card' && (<div className="grid gap-4">
          <form className={panel} onSubmit={(e) => { e.preventDefault(); saveCard(); }}>
            <fieldset disabled={!ed} className={formGrid}>
              <label><span className={lbl}>Тип оборудования<Star /></span><Combo required list="dl-types" value={card.type} onChange={(v) => setCard({ ...card, type: v })} /></label>
              <label><span className={lbl}>Производитель</span><Combo list="dl-vendors" value={card.vendor} onChange={(v) => setCard({ ...card, vendor: v })} /></label>
              <label><span className={lbl}>Модель</span><input value={card.model} onChange={(e) => setCard({ ...card, model: e.target.value })} /></label>
              <label><span className={lbl}>Состояние</span><select value={card.cond} onChange={(e) => setCard({ ...card, cond: e.target.value })}>{COND.map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="col-span-full"><span className={lbl}>Параметры</span><input value={card.params} placeholder="CPU Ultra 7 256V/16GB/1TB/FHD+/16″" onChange={(e) => setCard({ ...card, params: e.target.value })} /></label>
              <label><span className={lbl}>Серийный номер</span><input value={card.sn} onChange={(e) => setCard({ ...card, sn: e.target.value })} /></label>
              <label><span className={lbl}>Гарантия до</span><input type="date" value={card.war} onChange={(e) => setCard({ ...card, war: e.target.value })} /></label>
              {may('commerce') && <label><span className={lbl}>Стоимость</span><span className="flex gap-2"><input type="number" step="any" min="0" value={card.cost} onChange={(e) => setCard({ ...card, cost: e.target.value })} /><select aria-label="Валюта" className="w-24 flex-none" value={card.cur} onChange={(e) => setCard({ ...card, cur: e.target.value })}>{[...new Set([S.org.cur, ...CURS, card.cur])].map((c) => <option key={c}>{c}</option>)}</select></span></label>}
              <label><span className={lbl}>Место хранения</span><Combo list="dl-locs" value={card.loc} onChange={(v) => setCard({ ...card, loc: v })} /></label>
              {ed && <div className={acts}><button type="submit" className={btn.hot} disabled={busy}>Сохранить карточку</button>{a.status === FREE && !a.pur && may('req.delete') && <Confirm className={cx(btn.warn, 'ml-auto')} ask={'Удалить ' + a.inv + ' из реестра?'} text="Карточка удалится вместе с историей без возможности вернуть." ok="Удалить" onConfirm={async () => { if ((await act((t) => delAsset(t, a.id), a.inv + ' удалено из реестра')) !== undefined) closeMove(); }}>Внесено по ошибке: удалить</Confirm>}</div>}
            </fieldset>
          </form>
          <Pics a={a} />
          {may('settings') && <NumberForm a={a} />}
          {!!photos?.length && <section className={panel}><PhotoRow ids={photos} /></section>}
        </div>)}
        {tab === 'hist' && (
          <section className={panel}>
            {!H.length ? <p className="text-mute">Движений пока не было.</p> : <ul className="m-0 grid list-none gap-3 p-0">{H.map((h, i) => {
              const at = H.length - 1 - i;
              return <li key={i} className="flex gap-3"><span className="w-20 shrink-0 text-mute tabular-nums">{fd(h.d)}</span><span className="flex-1">{h.a}{(h.txt || h.why) && <span className={cx(note, 'block')}>{h.txt || h.why}</span>}{h.by && <span className={cx(note, 'block')}>оформил(а): {h.by}</span>}</span>{hasAct(h) && <button type="button" className={btn.link} aria-pressed={shown === at} onClick={() => setShown(at)}>{shown === at ? 'акт показан' : 'показать акт'}</button>}</li>;
            })}</ul>}
          </section>
        )}
        {withDoc && <Paper ref={paper} resetKey={(shown ?? 'preview') + m.a} html={moveDoc(a, doc)} own={!!S.tpl[mvId(doc.a)]} onDownload={() => saveAct(a, doc, paper.current?.html())} title={MOVEDOC[doc.a] || doc.a} />}
      </div>
    </>
  );
}
