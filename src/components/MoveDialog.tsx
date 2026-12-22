// Movement dialog: return, transfer, repair, write-off of one asset with its act; also edits the asset card.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { S, put, toast } from '../lib/store';
import { applyMove } from '../lib/logic';
import { moveDoc, saveDoc } from '../lib/docs';
import { fillTpl, mvData, mvId } from '../lib/templates';
import { clone, fd, today } from '../lib/util';
import { aName, COND, MOVEDOC, MOVES, TECH_STATES, type Asset, type Move } from '../lib/model';
import { Combo } from './Combo';
import { Paper, type PaperHandle } from './Paper';

let cur: { id: string; hist?: number } | null = null;
const subs = new Set<() => void>();
const emitDlg = () => { for (const f of subs) f(); };
export function openMove(id: string, hist?: number) { cur = { id, hist }; emitDlg(); }
export function closeMove() { cur = null; emitDlg(); }
const useDlg = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => cur);

const blankMove = () => ({ a: MOVES[0], d: today(), state: TECH_STATES[0], emp: '', pos: '', dept: '', why: '', com: '' });
const cardOf = (a: Asset) => ({ type: a.type || a.name || '', vendor: a.vendor || '', model: a.model || '', cond: a.cond || 'Новый', params: a.params || '', sn: a.sn || '', war: a.war || '' });

export function MoveDialog() {
  const dlg = useDlg();
  useEffect(() => {
    if (!dlg) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMove(); };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [!!dlg]);
  const a = dlg && S.assets[dlg.id];
  return (
    <div id="dlg" className={a ? 'on' : ''} role="dialog" aria-modal="true" aria-labelledby="dlgt" onClick={(e) => { if ((e.target as HTMLElement).id === 'dlg') closeMove(); }}>
      {a && <Body key={a.id + '/' + (dlg!.hist ?? '')} a={a} hist={dlg!.hist} />}
    </div>
  );
}

function Body({ a, hist }: { a: Asset; hist?: number }) {
  const [m, setM] = useState(blankMove);
  const [card, setCard] = useState(() => cardOf(a));
  const [shown, setShown] = useState<number | undefined>(hist);
  const paper = useRef<PaperHandle>(null), closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeBtn.current?.focus(); }, []);

  const preview: Move = (() => { const mv: Move = { ...m }; applyMove(clone(a), mv); return mv; })();
  const doc: Move = shown !== undefined && a.hist[shown] ? a.hist[shown] : preview;
  const transfer = m.a === 'Передача другому сотруднику';
  const setF = (k: string, v: string) => { setM({ ...m, [k]: v }); setShown(undefined); };
  const H = (a.hist || []).slice().reverse();

  const submit = () => {
    const v = Object.fromEntries(Object.entries(m).map(([k, x]) => [k, String(x).trim()])) as unknown as Move;
    if (v.a === 'Передача другому сотруднику' && !v.emp) { toast('Укажите нового пользователя'); return; }
    if (a.status === 'Списан') { toast('Оборудование уже списано'); return; }
    v.txt = v.a === 'Передача другому сотруднику' ? v.emp : v.why || '';
    applyMove(a, v); put('assets', a.id, a); toast(v.a + ' оформлено');
    openMove(a.id, a.hist.length - 1);
  };
  const saveCard = () => {
    const v = Object.fromEntries(Object.entries(card).map(([k, x]) => [k, String(x).trim()]));
    if (!v.type) { toast('Укажите тип оборудования'); return; }
    Object.assign(a, v); a.name = aName(a); put('assets', a.id, a); toast('Карточка сохранена');
  };
  const dl = async () => {
    const t = MOVEDOC[doc.a] || 'Акт', id = mvId(doc.a);
    if (S.tpl[id] && (await fillTpl(id, t + ' ' + (doc.no || a.inv), mvData(a, doc)))) return;
    saveDoc(t, doc.no || a.inv, paper.current?.html() || moveDoc(a, doc));
  };

  return (
    <div className="box">
      <div className="dhead">
        <div><h2 id="dlgt">{a.inv}: {aName(a)}</h2><p className="note">S/N {a.sn} — {a.status}{a.holder ? ', ' + a.holder : ''}</p></div>
        <button type="button" className="ghost" ref={closeBtn} onClick={closeMove}>Закрыть</button>
      </div>
      <div className="work">
        <div style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          <form className="panel form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <label className="fl wide"><span>Действие</span><select value={m.a} onChange={(e) => setF('a', e.target.value)}>{MOVES.map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="fl"><span>Дата</span><input type="date" value={m.d} onChange={(e) => setF('d', e.target.value)} /></label>
            <label className="fl"><span>Техническое состояние</span><select value={m.state} onChange={(e) => setF('state', e.target.value)}>{TECH_STATES.map((x) => <option key={x}>{x}</option>)}</select></label>
            {transfer && <>
              <label className="fl"><span>Новый пользователь</span><Combo list="dl-emps" value={m.emp} onChange={(v) => setF('emp', v)} /></label>
              <label className="fl"><span>Должность</span><Combo list="dl-pos" value={m.pos} onChange={(v) => setF('pos', v)} /></label>
              <label className="fl wide"><span>Подразделение</span><Combo list="dl-depts" value={m.dept} onChange={(v) => setF('dept', v)} /></label>
            </>}
            <label className="fl wide"><span>Причина</span><input value={m.why} placeholder="Увольнение, замена, поломка…" onChange={(e) => setF('why', e.target.value)} /></label>
            <label className="fl wide"><span>{m.a === 'Списание' ? 'Члены комиссии (через запятую)' : 'Присутствовали (через запятую)'}</span><input value={m.com} onChange={(e) => setF('com', e.target.value)} /></label>
            <div className="acts"><button type="submit" className="hot">Оформить и сформировать акт</button></div>
            <div className="wide hist"><b>История</b>
              <ul>{H.map((h, i) => (
                <li key={i}>{fd(h.d)} — {h.a}{h.txt ? ': ' + h.txt : ''}{MOVEDOC[h.a] && <> <button type="button" className="linkbtn" onClick={() => setShown(H.length - 1 - i)}>акт</button></>}</li>
              ))}</ul>
            </div>
          </form>
          <form className="panel form" onSubmit={(e) => { e.preventDefault(); saveCard(); }}>
            <h2 className="wide">Карточка оборудования</h2>
            <label className="fl"><span>Тип оборудования</span><Combo list="dl-types" value={card.type} onChange={(v) => setCard({ ...card, type: v })} /></label>
            <label className="fl"><span>Производитель</span><Combo list="dl-vendors" value={card.vendor} onChange={(v) => setCard({ ...card, vendor: v })} /></label>
            <label className="fl"><span>Модель</span><input value={card.model} onChange={(e) => setCard({ ...card, model: e.target.value })} /></label>
            <label className="fl"><span>Состояние</span><select value={card.cond} onChange={(e) => setCard({ ...card, cond: e.target.value })}>{COND.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label className="fl wide"><span>Параметры</span><input value={card.params} placeholder="CPU Ultra 7 256V/16GB/1TB/FHD+/16″" onChange={(e) => setCard({ ...card, params: e.target.value })} /></label>
            <label className="fl"><span>Серийный номер</span><input value={card.sn} onChange={(e) => setCard({ ...card, sn: e.target.value })} /></label>
            <label className="fl"><span>Гарантия до</span><input type="date" value={card.war} onChange={(e) => setCard({ ...card, war: e.target.value })} /></label>
            <div className="acts"><button type="submit">Сохранить карточку</button></div>
          </form>
        </div>
        <Paper ref={paper} resetKey={shown ?? 'preview'} html={moveDoc(a, doc)} onDownload={dl} title={MOVEDOC[doc.a] || doc.a} />
      </div>
    </div>
  );
}
