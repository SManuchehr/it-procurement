// One request: stage stepper, the stage form with a pinned action bar, and its document on an A4 sheet beside it (or behind a tab).
import { useEffect, useMemo, useRef, useState } from 'react';
import { S, del, done, put, toast } from '../lib/store';
import { ArrowLeft, ArrowRight, Check, Download, Link, Minus, PackageCheck, Plus, RotateCcw, Trash2, Undo2, Upload, X } from 'lucide-react';
import { addLog, check, closeReq, d, finish, freeAssets, isLate, knownDept, knownHead, nextNo, personByName, prefill, reqAssets, rno, suits, takeStock, undoStock } from '../lib/logic';
import { docFor, saveDoc, download } from '../lib/docs';
import { fillTpl, reqData } from '../lib/templates';
import { kpAnalyze, kpGrid, kpOffer, kpPosTable, kpTemplate, XLSXM } from '../lib/kp';
import { clone, fd, money, nk, norm, today } from '../lib/util';
import { aName, LISTS, ST, type ColSpec, type FieldSpec, type Req, type StageData } from '../lib/model';
import { AssetTag, Choice, Confirm, Inv, Loading, Menu, ReqTag, Smp, Tabs, tag } from './bits';
import { dueText } from './Board';
import { Combo } from './Combo';
import { Paper, type PaperHandle } from './Paper';
import { openMove } from './MoveDialog';
import { canEdit, go, leave, mayLeave } from './nav';
import { btn, cx, empty, formGrid, lbl, note, panel } from '../ui';

/** Editable table rows: positions, offers, accepted units. */
const rowsTbl = 'w-full border-collapse max-sm:block max-sm:[&_thead]:hidden max-sm:[&_tbody]:grid max-sm:[&_tbody]:gap-3 max-sm:[&_tr]:grid max-sm:[&_tr]:grid-cols-2 max-sm:[&_tr]:gap-x-2 max-sm:[&_tr]:rounded-lg max-sm:[&_tr]:border max-sm:[&_tr]:border-rule max-sm:[&_tr]:p-2.5 max-sm:[&_tbody_td]:before:mb-0.5 max-sm:[&_tbody_td]:before:block max-sm:[&_tbody_td]:before:text-2xs max-sm:[&_tbody_td]:before:text-mute max-sm:[&_tbody_td]:before:content-[attr(data-l)] max-sm:[&_td:last-child]:col-span-2 max-sm:[&_td:last-child]:w-full! max-sm:[&_td:last-child]:text-right [&_td]:p-0.5 [&_td:last-child]:w-10 [&_th]:px-1 [&_th]:pt-0 [&_th]:pb-1 [&_th]:text-left [&_th]:text-2xs [&_th]:font-medium [&_th]:text-mute';
const cell = 'px-2';
const ck = 'flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 leading-tight pointer-coarse:min-h-11', box = 'm-0 size-4 flex-none';
/** Offers analysis; styles its tables from here because the per-position one comes as HTML (kpPosTable, class r = number). */
const kpBox = 'col-span-full rounded-lg bg-soft px-4 py-3.5 [&_table]:my-2.5 [&_table]:w-full [&_table]:border-collapse '
  + '[&_th]:border-b [&_th]:border-b-field [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_th]:text-2xs [&_th]:font-medium [&_th]:text-mute '
  + '[&_td]:border-b [&_td]:border-b-rule [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_.r]:text-right [&_.r]:whitespace-nowrap [&_.r]:tabular-nums';
/** Stages whose tables need the full width: the document goes behind a tab. */
const WIDE = [3, 4, 7];

const OFFER_COLS = ST[3].f[0][3] as ColSpec[];
const selectOpts = (f: FieldSpec, x: StageData): string[] => f[3] || ['', ...(x.offers || []).map((z: StageData) => z.sup).filter(Boolean)];

/** Form values as they are saved: trimmed text, empty rows dropped, selects resolved to an option. */
export function clean(n: number, x: StageData): StageData {
  const out: StageData = {};
  for (const f of ST[n - 1].f) {
    const [k, , t = 'text', o0] = f;
    if (t === 'check') out[k] = !!x[k];
    else if (t === 'checks') out[k] = (o0 as string[]).filter((z) => (x[k] || []).includes(z));
    else if (t === 'rows') {
      const cols = o0 as ColSpec[];
      out[k] = (x[k] || [])
        .filter((rw: StageData) => cols.some((c) => c[2] !== 'select' && String(rw[c[0]] ?? '').trim()))
        .map((rw: StageData) => Object.fromEntries(cols.map((c) => {
          const v = String(rw[c[0]] ?? '').trim();
          return [c[0], c[2] === 'select' ? (c[3].includes(v) ? v : c[3][0]) : v];
        })));
    } else if (t !== 'select') out[k] = String(x[k] ?? '').trim();
  }
  for (const f of ST[n - 1].f) if (f[2] === 'select') { const o = selectOpts(f, out), v = String(x[f[0]] ?? ''); out[f[0]] = o.includes(v) ? v : o[0]; }
  return out;
}

function RowsField({ f, rows, dis, onChange }: { f: FieldSpec; rows: StageData[]; dis: boolean; onChange: (rows: StageData[]) => void }) {
  const cols = (f[3] as ColSpec[]).filter((c) => c[2] !== 'hidden');
  const set = (i: number, k: string, v: string) => onChange(rows.map((rw, j) => (j === i ? { ...rw, [k]: v } : rw)));
  return (
    <fieldset className="col-span-full">
      <legend>{f[1]}</legend>
      <div className="overflow-x-auto">
        <table className={rowsTbl}>
          <thead><tr>{cols.map((c) => <th key={c[0]}>{c[1]}</th>)}<th /></tr></thead>
          <tbody>
            {rows.map((rw, i) => (
              <tr key={i}>
                {cols.map((c) => (
                  <td key={c[0]} data-l={c[1]}>
                    {c[2] === 'select'
                      ? <select className={cx(cell, 'min-w-[9em] max-sm:min-w-0')} aria-label={c[1]} disabled={dis} value={c[3].includes(rw[c[0]]) ? rw[c[0]] : c[3][0]} onChange={(e) => set(i, c[0], e.target.value)}>{(c[3] as string[]).map((z) => <option key={z}>{z}</option>)}</select>
                      : c[2] === 'text' && c[3]
                        ? <Combo className={cx(cell, 'min-w-[9em] max-sm:min-w-0')} list={c[3]} aria-label={c[1]} disabled={dis} value={rw[c[0]] ?? ''} onChange={(v) => set(i, c[0], v)} />
                        : <input className={cx(cell, c[2] === 'num' ? 'w-[7.5em] min-w-[6.5em] max-sm:w-full max-sm:min-w-0' : 'min-w-[9em] max-sm:min-w-0')} aria-label={c[1]} disabled={dis} value={rw[c[0]] ?? ''} onChange={(e) => set(i, c[0], e.target.value)} {...(c[2] === 'num' ? { type: 'number', step: 'any', min: 0 } : {})} />}
                  </td>
                ))}
                <td>{!dis && <button type="button" className={btn.icon} aria-label={'Удалить строку ' + (i + 1)} onClick={() => onChange(rows.filter((_, j) => j !== i))}><X size={16} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!dis && <button type="button" className={cx(btn.quiet, 'mt-1')} onClick={() => onChange([...rows, {}])}><Plus size={16} />Добавить строку</button>}
    </fieldset>
  );
}

function Field({ f, x, dis, set }: { f: FieldSpec; x: StageData; dis: boolean; set: (k: string, v: any) => void }) {
  const [k, l, t = 'text', o0] = f, v = x[k], id = 'f_' + k;
  if (t === 'check') return <label className={cx(ck, 'col-span-full', v ? 'border-acc bg-sel' : 'border-field')}><input type="checkbox" className={box} id={id} checked={!!v} disabled={dis} onChange={(e) => set(k, e.target.checked)} />{l}</label>;
  if (t === 'checks') return (
    <fieldset className="col-span-full flex flex-wrap gap-1.5"><legend>{l}</legend>
      {(o0 as string[]).map((z) => <label key={z} className={cx(ck, (v || []).includes(z) ? 'border-acc bg-sel' : 'border-field')}><input type="checkbox" className={box} checked={(v || []).includes(z)} disabled={dis} onChange={(e) => set(k, e.target.checked ? [...(v || []), z] : (v || []).filter((y: string) => y !== z))} />{z}</label>)}
    </fieldset>
  );
  if (t === 'rows') return <RowsField f={f} rows={v || []} dis={dis} onChange={(rows) => set(k, rows)} />;
  if (t === 'select' && o0) {
    const o = (o0 as string[]).filter(Boolean), opt = (o0 as string[]).includes('');
    return <div className={o.join('').length > 40 ? 'col-span-full' : undefined}><span className={lbl}>{l}</span><Choice label={l} list={o} disabled={dis} value={v || (opt ? '' : o[0])} onPick={(z) => set(k, opt && z === v ? '' : z)} /></div>;
  }
  let inp;
  if (t === 'select') { const o = selectOpts(f, x); inp = <select id={id} disabled={dis} value={o.includes(v || '') ? v || '' : o[0]} onChange={(e) => set(k, e.target.value)}>{o.map((z) => <option key={z} value={z}>{z || 'Не выбран'}</option>)}</select>; }
  else if (t === 'area') inp = <textarea id={id} rows={3} disabled={dis} value={v ?? ''} onChange={(e) => set(k, e.target.value)} />;
  else if (t === 'text' && LISTS[k]) inp = <Combo list={LISTS[k]} id={id} disabled={dis} value={v ?? ''} onChange={(val) => set(k, val)} />;
  else inp = <input id={id} disabled={dis} value={v ?? ''} onChange={(e) => set(k, e.target.value)} type={t === 'num' ? 'number' : t === 'date' ? 'date' : 'text'} {...(t === 'num' ? { step: 'any', min: 0, inputMode: 'decimal' as const } : {})} />;
  return <label className={t === 'area' ? 'col-span-full' : undefined}><span className={lbl}>{l}</span>{inp}</label>;
}

function KpBox({ r, x, locked, setX }: { r: Req; x: StageData; locked: boolean; setX: (x: StageData) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const A = useMemo(() => kpAnalyze(r, x.offers), [r, x.offers]);
  const upload = async (fs: File[]) => {
    let n = 0; const list: StageData[] = clean(4, x).offers, warn: string[] = [];
    for (const f of fs) {
      try {
        const o = kpOffer(await kpGrid(f), f.name);
        if (o.warn) warn.push(f.name + ': ' + o.warn); delete o.warn;
        const i = list.findIndex((z) => norm(z.sup) === norm(o.sup));
        if (i >= 0) list[i] = o; else list.push(o); n++;
      } catch (err: any) { warn.push(f.name + ': ' + (err.message || err)); }
    }
    if (n) setX({ ...x, offers: list });
    toast(((n ? 'Загружено КП: ' + n + '. ' : '') + warn.join('; ')).trim(), warn.length ? 10000 : 3200);
  };
  return (
    <div className={kpBox}>
      <h3>Сравнение предложений</h3>
      {!locked && (
        <>
          <p className={cx(note, 'mt-1 mb-3 max-w-[75ch]')}>Отправьте шаблон поставщикам: позиции из ТЗ уже вписаны. Заполненные файлы загрузите сюда, можно несколько сразу. Таблица заполнится сама, ниже появятся сравнение и рекомендация.</p>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => download('Шаблон_КП_ТЗ-' + rno(r) + '.xlsx', kpTemplate(r), XLSXM)}><Download size={16} />Скачать шаблон КП</button>
            <button type="button" onClick={() => file.current?.click()}><Upload size={16} />Загрузить заполненные КП</button>
            <input type="file" ref={file} multiple accept=".xlsx,.docx,.csv" hidden onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; upload(fs); }} />
          </div>
        </>
      )}
      <div>
        {!A.L.length ? <p className={note}>Сравнение появится, когда будет хотя бы одно предложение с суммой.</p> : (
          <>
            <table>
              <thead><tr><th>Место</th><th>Поставщик</th><th className="r">Сумма</th><th className="r">Срок, дн.</th><th className="r">Гарантия, мес.</th><th className="r">Балл</th><th>Замечания</th></tr></thead>
              <tbody>
                {A.L.map((o, k) => (
                  <tr key={o.sup + k} className={o === A.best ? '[&>td]:bg-okbg [&>td]:font-semibold' : undefined}>
                    <td>{k + 1}</td><td>{o.sup}{o.file && <><br /><small className={note}>{o.file}</small></>}</td>
                    <td className="r">{money(o.sum)}</td><td className="r">{o.days || '—'}</td><td className="r">{o.war || '—'}</td><td className="r">{o.score}</td>
                    <td><span className="text-xs font-normal text-wait">{o.flags.join(', ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div dangerouslySetInnerHTML={{ __html: kpPosTable(r, A) }} />
            <p className="my-3 max-w-[75ch]">{A.text}</p>
            {x.pick === A.best!.sup ? <p className="flex items-center gap-1.5 font-medium text-ok"><Check size={16} />Рекомендованный поставщик выбран</p>
              : !locked && <button type="button" className={btn.hot} onClick={() => { setX({ ...x, pick: A.best!.sup, reason: A.text }); toast('Выбран «' + A.best!.sup + '», обоснование вписано'); }}>Выбрать «{A.best!.sup}» и вписать обоснование</button>}
          </>
        )}
      </div>
    </div>
  );
}

/** Suitable equipment is already in stock: take it and skip the purchase. */
function StockBox({ need, onTake }: { need: string[]; onTake: (ids: string[]) => void }) {
  const L = freeAssets().filter((a) => need.some((n) => suits(n, a)));
  const [ids, setIds] = useState<string[]>([]);
  if (!L.length) return null;
  const got = L.filter((a) => ids.includes(a.id)), lack = need.filter((n) => !got.some((a) => suits(n, a)));
  return (
    <details className="mb-4 rounded-xl border border-ok/40 bg-okbg px-4 py-3">
      <summary className="cursor-pointer font-medium text-ok">На складе есть подходящее оборудование: {L.length}. Можно выдать без закупки</summary>
      <div className="mt-3 grid gap-1.5">
        {L.map((a) => (
          <label key={a.id} className={cx(ck, 'bg-card', ids.includes(a.id) ? 'border-acc' : 'border-field')}><input type="checkbox" className={box} checked={ids.includes(a.id)} onChange={(e) => setIds(e.target.checked ? [...ids, a.id] : ids.filter((i) => i !== a.id))} /><Inv>{a.inv}</Inv><span className="flex-1">{aName(a)}<span className={cx(note, 'block')}>{[a.params, a.sn && 'S/N ' + a.sn, a.cond].filter(Boolean).join(' · ')}</span></span></label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" className={btn.hot} disabled={!got.length} onClick={() => onTake(got.map((a) => a.id))}><PackageCheck size={16} />Взять со склада</button>
        <span className="flex-1 basis-52 text-xs">{!got.length ? 'Отметьте, что выдать. Согласование и закупка (этапы до 8) будут пропущены.' : lack.length ? 'Не закрыто: ' + lack.join(', ') + '. На остальное понадобится отдельная заявка.' : 'Всё нужное есть. Заявка сразу перейдёт к подготовке.'}</span>
      </div>
    </details>
  );
}

export function Request({ id }: { id: string }) {
  const r = S.reqs[id] || (S.draft?.id === id ? S.draft : undefined);
  const [sel, setSel] = useState(() => (r ? Math.min(r.stage, 12) : 1));
  const [x, setXRaw] = useState<StageData>({});
  const [dirty, setDirtyRaw] = useState(false);
  const [ver, setVer] = useState(0); // bump to reload the form from saved data
  const [doc, setDoc] = useState(false); // document tab, where the two panes do not fit side by side
  const [tried, setTried] = useState(false);
  const paper = useRef<PaperHandle>(null), saveRef = useRef<() => void>(() => {});
  const setDirty = (v: boolean) => { leave.dirty = v; setDirtyRaw(v); };
  const setX = (v: StageData) => { setXRaw(v); setDirty(true); };
  const loaded = !!r;

  useEffect(() => { if (r) setSel(Math.min(r.stage, 12)); }, [id, loaded]);
  useEffect(() => { if (!r) return; const has = r.d && r.d[sel]; setXRaw(has ? clone(r.d[sel]) : prefill(r, sel)); setDirty(false); setTried(false); }, [id, sel, loaded, ver]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') { e.preventDefault(); saveRef.current(); } };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); leave.dirty = false; };
  }, []);

  const backLink = <a className="mb-2 inline-flex items-center gap-1.5 no-underline hover:underline" href="#doska" onClick={(e) => { if (!mayLeave()) e.preventDefault(); }}><ArrowLeft size={16} />Все заявки</a>;
  if (!r) return <>{backLink}{S.ready ? <div className={panel}><p className={empty}>Такой заявки нет. Возможно, её удалили или новая заявка не была сохранена.</p></div> : <Loading />}</>;

  const s = ST[sel - 1], a = d(r, 1), open = r.status === 'В работе' || r.status === 'В эксплуатации';
  const has = !!(r.d && r.d[sel]), skipped = !!r.skip?.includes(sel), locked = sel > r.stage || !open || skipped;
  const isNew = S.draft === r;
  const curX = locked ? (has ? r.d[sel] : prefill(r, sel)) : clean(sel, x);
  const html = docFor(r, sel, curX);
  const L = reqAssets(r);

  const set = (k: string, v: any) => {
    const n: StageData = { ...x, [k]: v };
    const takes = (z: string) => s.f.some((f) => f[0] === z) && !n[z];
    if (k === 'emp') { const p = personByName(v); if (p && takes('pos')) n.pos = p.pos || ''; if (nk(v).includes(' ') && takes('dept')) n.dept = knownDept(v); }
    if ((k === 'emp' || k === 'dept') && takes('head')) n.head = knownHead(n.dept);
    setX(n);
  };
  const toStep = (n: number) => { if (n !== sel && mayLeave()) setSel(n); };
  /** Save the request; a new one gets its number here, so abandoned ones leave no gaps. */
  const store = () => { if (S.draft === r) { r.no = nextNo(); S.draft = null; } setDirty(false); return put('requests', r.id, r); };
  const save = () => { r.d = r.d || {}; r.d[sel] = clean(sel, x); if (r.done?.[sel] && dirty) addLog(r, 'Исправлены данные этапа ' + sel); done(store(), 'Сохранено'); };
  const moved = (msg: string, p: Promise<boolean>[]) => { done(p, msg); setSel(Math.min(r.stage, 12)); setVer(ver + 1); setDoc(false); window.scrollTo(0, 0); };
  const fin = () => {
    const v = clean(sel, x), err = check(r, sel, v);
    if (err) { setTried(true); return; }
    const ch = finish(r, sel, v);
    const p = ch.map((z) => put('assets', z.id, z));
    if (sel === 11 && allBack) closeReq(r, 'Закрыта: оборудование возвращено');
    moved(r.status === 'Закрыта' ? 'Заявка закрыта' : 'Этап ' + sel + ' завершён', [...p, store()]);
  };
  const reject = () => { r.d[sel] = clean(sel, x); r.status = 'Отклонена'; addLog(r, 'Отклонена на этапе ' + sel + (r.d[sel].note ? ': ' + r.d[sel].note : '')); moved('Заявка отклонена', [store()]); };
  /** Decisions are dropped when the request goes back or is opened again: they have to be made anew. */
  const undecide = (n: number) => { const v = r.d[n]; if (v) for (const k of ['mgD', 'fnD', 'dec']) if (v[k]) v[k] = ''; };
  const back = () => { r.d[sel] = clean(sel, x); const why = r.d[sel].note; undecide(sel); r.stage = sel - 1; if (r.done) delete r.done[sel - 1]; addLog(r, 'Возвращена на этап ' + r.stage + (why ? ': ' + why : '')); moved('Заявка возвращена на этап ' + r.stage, [store()]); };
  const reopen = () => { if (r.status === 'Отклонена') undecide(r.stage); r.status = r.stage > 10 ? 'В эксплуатации' : 'В работе'; if (r.stage === 12) { r.stage = 11; for (const n of [11, 12]) delete r.done[n]; } addLog(r, 'Снова открыта'); moved('Заявка снова открыта', [store()]); };
  const take = (ids: string[]) => {
    const v = clean(sel, x), err = sel === 1 ? check(r, 1, v) : '';
    if (err) { setTried(true); toast(err); return; }
    r.d[sel] = v; if (sel === 1) { r.done = r.done || {}; r.done[1] = v.date || today(); r.stage = 2; }
    takeStock(r, ids); moved('Оборудование закреплено за заявкой', [store()]);
  };
  const dl = async () => {
    const tid = 's' + sel, no = s.code + '-' + rno(r);
    if (S.tpl[tid] && (await fillTpl(tid, s.doc + ' ' + no, reqData(r, sel, curX)))) { if (paper.current?.edited()) toast('Скачан ваш шаблон; правки на листе в него не попадают'); return; }
    saveDoc(s.doc, no, paper.current?.html() || html);
  };

  const ed = canEdit(), dis = locked || !ed, cur = sel === r.stage && open, wide = WIDE.includes(sel);
  const mine = nk(d(r, 10).emp || a.emp), allBack = L.length > 0 && !L.some((z) => ['Выдан', 'В ремонте'].includes(z.status) && nk(z.holder) === mine);
  const says = (v: string) => cur && (sel === 2 ? [curX.mgD, curX.fnD] : sel === 5 ? [curX.dec] : []).includes(v), no = says('Отклонено'), redo = !no && says('На доработку');
  const need: string[] = sel === 1 ? curX.need || [] : a.need || [];
  const missing = cur && ed ? check(r, sel, curX) : '';
  saveRef.current = () => { if (!dis) save(); };

  return (
    <>
      {backLink}
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1>{a.emp || 'Новая заявка'}</h1><ReqTag r={r} /></div>
          <p className="mt-1 text-mute">{isNew ? 'Номер появится после сохранения' : '№ ' + rno(r)}{[a.pos, a.dept].filter(Boolean).map((z: string) => ' · ' + z).join('')}{a.due && <> · нужно к {fd(a.due)}{dueText(r) && <span className={isLate(r) ? 'font-medium text-bad' : undefined}> ({dueText(r)})</span>}</>}<Smp on={r.sample} /></p>
        </div>
        {ed && !isNew && (
          <Menu label="Другие действия">
            <button type="button" onClick={() => { const t = 'Заявка № ' + rno(r) + (a.emp ? ', ' + a.emp : '') + (open ? '. Этап ' + r.stage + ': ' + ST[r.stage - 1].t.toLowerCase() + '. Ответственные: ' + ST[r.stage - 1].who.toLowerCase() : '') + '\n' + location.href; navigator.clipboard.writeText(t).then(() => toast('Скопировано: отправьте ответственному в мессенджер')).catch(() => toast('Буфер обмена недоступен')); }}><Link size={16} />Скопировать напоминание со ссылкой</button>
            {!open && <button type="button" onClick={reopen}><RotateCcw size={16} />Вернуть в работу</button>}
            {r.stock && r.status === 'В работе' && <button type="button" onClick={() => { undoStock(r); moved('Оборудование снова свободно', [store()]); }}><Undo2 size={16} />Не брать со склада, вернуть к закупке</button>}
            {cur && sel > 1 && sel <= 8 && <button type="button" onClick={back}><Undo2 size={16} />Вернуть на этап {sel - 1}</button>}
            <Confirm className="text-bad" ask="Точно удалить? Оборудование останется в реестре" onConfirm={() => { leave.dirty = false; done(del('requests', r.id), 'Заявка удалена'); go('doska'); }}><Trash2 size={16} />Удалить заявку</Confirm>
          </Menu>
        )}
      </div>
      <div className="mb-4 grid grid-cols-12 rounded-xl border border-rule bg-card p-1.5 max-xl:grid-cols-6 max-xl:gap-y-1" role="tablist" aria-label="Этапы заявки">
        {ST.map((z) => {
          const on = z.n === sel, now = z.n === r.stage && open, done = !!r.done?.[z.n], skip = !!r.skip?.includes(z.n);
          return (
            <button key={z.n} type="button" role="tab" aria-selected={on} aria-label={z.n + '. ' + z.t + (skip ? ', не понадобился' : done ? ', завершён' : now ? ', текущий' : '')} title={z.t} onClick={() => toStep(z.n)}
              className={cx('min-h-14 flex-col gap-1 rounded-lg border-transparent px-0.5 py-1.5 max-sm:min-h-11', on ? 'bg-sel hover:bg-sel' : 'bg-transparent')}>
              <span className={cx('grid size-6 place-items-center rounded-full border text-2xs font-semibold tabular-nums', done ? 'border-ok bg-okbg text-ok' : now ? 'border-acc bg-acc text-white' : 'border-field text-mute')}>{done ? <Check size={14} strokeWidth={2.5} /> : skip ? <Minus size={14} /> : z.n}</span>
              <span className={cx('w-full truncate text-center text-2xs leading-tight tracking-[-0.015em] max-sm:hidden', on ? 'text-accink' : now ? 'text-ink' : 'font-normal text-mute')}>{z.s}</span>
            </button>
          );
        })}
      </div>
      {!open && <p className={cx('mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-2.5', r.status === 'Отклонена' ? 'bg-badbg' : 'bg-soft')}><span>{r.status === 'Отклонена' ? 'Заявка отклонена.' : 'Заявка закрыта.'} Данные доступны только для просмотра.</span>{ed && <button type="button" onClick={reopen}><RotateCcw size={16} />Вернуть в работу</button>}</p>}
      {cur && ed && sel <= 6 && need.length > 0 && <StockBox need={need} onTake={take} />}
      {skipped ? <div className={panel}><h2>{s.n}. {s.t}</h2><p className="mt-2 text-mute">Этап не понадобился: оборудование выдаётся со склада, без закупки.</p></div> : <>
      <div className={wide ? undefined : 'xl:hidden'}><Tabs label="Данные или документ" value={doc ? 'doc' : 'data'} onPick={(k) => setDoc(k === 'doc')} list={[['data', 'Данные'], ['doc', 'Документ']]} /></div>
      <div className={cx('grid items-start gap-4', !wide && 'xl:grid-cols-2')}>
        <div className={cx('grid gap-4', doc && (wide ? 'hidden' : 'max-xl:hidden'))}>
          <section className={cx(panel, 'pb-0! max-sm:pb-0!')}>
            <h2>{s.n}. {s.t}</h2>
            <p className={cx(note, 'mt-1 mb-4')}>{sel > r.stage ? 'Этап откроется после завершения этапа ' + r.stage + '. ' : ''}{r.done?.[sel] ? 'Завершён ' + fd(r.done[sel]) + '. ' : ''}Ответственные: {s.who}</p>
            <form id="sform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <div className={cx(formGrid, 'pb-5')}>
                {sel === 4 && <KpBox r={r} x={locked ? curX : x} locked={dis} setX={setX} />}
                {s.f.map((f) => <Field key={f[0]} f={f} x={locked ? curX : x} dis={dis} set={set} />)}
                {sel === 8 && <p className={cx(note, 'col-span-full')}>{L.length ? 'Инвентарные номера присвоены, оборудование в реестре:' : 'При завершении этапа каждая исправная единица из акта приёмки получит инвентарный номер и попадёт в реестр активов.'}</p>}
                {sel === 12 && !allBack && L.length > 0 && <p className="col-span-full rounded-lg bg-waitbg px-3 py-2">За сотрудником ещё числится оборудование. Оформите возврат в карточке: заявка закроется сама.</p>}
                {sel >= 8 && L.length > 0 && (
                  <div className="col-span-full divide-y divide-rule rounded-lg border border-rule">
                    {L.map((z) => (
                      <div key={z.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                        <Inv>{z.inv}</Inv><span className="flex-1 basis-40"><span className="font-medium">{aName(z)}</span> <span className={cx(note, 'block')}>S/N {z.sn}</span></span>
                        <AssetTag a={z} /><button type="button" onClick={() => openMove(z.id)}>Открыть</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {!dis && (
                <div className="sticky bottom-0 z-2 -mx-5 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-t-rule bg-card px-5 py-3 max-sm:-mx-4 max-sm:px-4">
                  {no ? <Confirm className={btn.hot} ask="Точно отклонить?" onConfirm={reject}>Отклонить заявку</Confirm> : redo ? <button type="button" className={btn.hot} onClick={back}><Undo2 size={16} />Вернуть на доработку</button>
                    : cur && <button type="button" className={btn.hot} onClick={fin} aria-describedby="todo">{sel === 11 ? (allBack ? 'Закрыть заявку' : 'Перейти к возврату') : sel === 12 ? 'Закрыть заявку' : 'Завершить этап'}<ArrowRight size={16} /></button>}
                  <button type="submit" className={cur ? undefined : btn.hot} title="Ctrl+S">Сохранить</button>
                  <span id="todo" role={tried ? 'alert' : undefined} className={cx('flex-1 basis-44 text-xs', tried && missing ? 'font-medium text-bad' : 'text-mute')}>{no ? 'Причину можно указать в комментарии: она останется в истории' : redo ? 'Заявка вернётся на этап ' + (sel - 1) + '. Что доработать, напишите в комментарии' : missing ? 'Чтобы завершить: ' + missing[0].toLowerCase() + missing.slice(1) : dirty ? 'Есть несохранённые изменения' : ''}</span>
                </div>
              )}
              {dis && <div className="pb-1" />}
            </form>
          </section>
          {(r.log || []).length > 0 && (
            <details className={cx(panel, 'py-3!')}>
              <summary className="cursor-pointer font-medium">История заявки</summary>
              <ul className="mt-2.5 mb-1 grid list-none gap-1.5 p-0">{r.log.slice().reverse().map(([t, m, by], i) => <li key={i} className="flex gap-3"><span className="w-32 shrink-0 text-mute tabular-nums">{new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</span><span>{m}{by && <span className={cx(note, 'block')}>{by}</span>}</span></li>)}</ul>
            </details>
          )}
        </div>
        <div className={cx('xl:sticky xl:top-4', !doc && (wide ? 'hidden' : 'max-xl:hidden'))}>
          <Paper ref={paper} fit={!wide} resetKey={id + '/' + sel} html={html} own={!!S.tpl['s' + sel]} onDownload={dl} title={<>{s.doc}{S.tpl['s' + sel] && <> <span className={tag.ok}>свой шаблон</span></>}</>} />
        </div>
      </div>
      </>}
    </>
  );
}
