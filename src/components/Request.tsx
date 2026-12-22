// One request: stage stepper, the stage form (left) and its document on an A4 sheet (right).
import { useEffect, useMemo, useRef, useState } from 'react';
import { S, del, put, toast } from '../lib/store';
import { check, d, finish, prefill, reqAssets, rno } from '../lib/logic';
import { docFor, saveDoc, download } from '../lib/docs';
import { fillTpl, reqData } from '../lib/templates';
import { kpAnalyze, kpGrid, kpOffer, kpPosTable, kpTemplate, XLSXM } from '../lib/kp';
import { clone, fd, money, nk, norm } from '../lib/util';
import { aName, LISTS, ST, type ColSpec, type FieldSpec, type Req, type StageData } from '../lib/model';
import { AssetTag, Confirm, ReqTag, Smp, tag } from './bits';
import { Combo } from './Combo';
import { Paper, type PaperHandle } from './Paper';
import { openMove } from './MoveDialog';
import { go, leave } from './nav';
import { acts, btn, cx, empty, emptyText, formGrid, lbl, muted, note, panel, titleRow, work } from '../ui';

/** Editable table rows: positions, offers. */
const rowsTbl = 'w-full border-collapse [&_td]:p-0.5 [&_td:last-child]:w-10 [&_th]:px-1 [&_th]:pt-0 [&_th]:pb-1 [&_th]:text-left [&_th]:text-2xs [&_th]:font-semibold [&_th]:text-mute';
const cell = 'min-h-10 px-2 py-1.5 text-base';
const ck = 'flex min-h-10 cursor-pointer items-center gap-2.5 text-base', box = 'size-5 min-h-0 flex-none accent-acc';
/** Offers analysis; styles its tables from here because the per-position one comes as HTML (kpPosTable, class r = number). */
const kpBox = 'col-span-full rounded-lg border-[1.5px] border-rule bg-soft px-3.5 py-3 [&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm '
  + '[&_th]:border-b-[1.5px] [&_th]:border-b-ink [&_th]:px-1.5 [&_th]:py-1 [&_th]:text-left [&_th]:text-2xs [&_th]:font-semibold [&_th]:text-mute '
  + '[&_td]:border-b [&_td]:border-b-rule [&_td]:px-1.5 [&_td]:py-[5px] [&_td]:align-top [&_.r]:text-right [&_.r]:whitespace-nowrap [&_.r]:tabular-nums';
const stepLook = (sel: boolean, cur: boolean, done: boolean) =>
  sel ? (cur ? btn.hot : 'border-ink bg-ink text-bg')
    : cx(done ? 'bg-soft' : 'bg-transparent', cur ? 'border-acc text-accink' : done ? 'border-ink text-ink' : 'border-rule text-ink');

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
                  <td key={c[0]}>
                    {c[2] === 'select'
                      ? <select className={cx(cell, 'min-w-[9em]')} aria-label={c[1]} disabled={dis} value={c[3].includes(rw[c[0]]) ? rw[c[0]] : c[3][0]} onChange={(e) => set(i, c[0], e.target.value)}>{(c[3] as string[]).map((z) => <option key={z}>{z}</option>)}</select>
                      : c[2] === 'text' && c[3]
                        ? <Combo className={cx(cell, 'min-w-[9em]')} list={c[3]} aria-label={c[1]} disabled={dis} value={rw[c[0]] ?? ''} onChange={(v) => set(i, c[0], v)} />
                        : <input className={cx(cell, c[2] === 'num' ? 'w-[7.5em] min-w-[6.5em]' : 'min-w-[9em]')} aria-label={c[1]} disabled={dis} value={rw[c[0]] ?? ''} onChange={(e) => set(i, c[0], e.target.value)} {...(c[2] === 'num' ? { type: 'number', step: 'any', min: 0 } : {})} />}
                  </td>
                ))}
                <td>{!dis && <button type="button" className="min-h-10 w-10 justify-center border-transparent bg-transparent p-0 text-2xl text-mute" aria-label="Удалить строку" onClick={() => onChange(rows.filter((_, j) => j !== i))}>×</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!dis && <button type="button" className={cx(btn.ghost, 'mt-1.5 min-h-10')} onClick={() => onChange([...rows, {}])}>+ Строка</button>}
    </fieldset>
  );
}

function Field({ f, x, dis, set }: { f: FieldSpec; x: StageData; dis: boolean; set: (k: string, v: any) => void }) {
  const [k, l, t = 'text', o0] = f, v = x[k], id = 'f_' + k;
  if (t === 'check') return <label className={cx(ck, 'col-span-full')}><input type="checkbox" className={box} id={id} checked={!!v} disabled={dis} onChange={(e) => set(k, e.target.checked)} />{l}</label>;
  if (t === 'checks') return (
    <fieldset className="col-span-full grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-x-3 gap-y-0.5"><legend>{l}</legend>
      {(o0 as string[]).map((z) => <label key={z} className={ck}><input type="checkbox" className={box} checked={(v || []).includes(z)} disabled={dis} onChange={(e) => set(k, e.target.checked ? [...(v || []), z] : (v || []).filter((y: string) => y !== z))} />{z}</label>)}
    </fieldset>
  );
  if (t === 'rows') return <RowsField f={f} rows={v || []} dis={dis} onChange={(rows) => set(k, rows)} />;
  let inp;
  if (t === 'select') { const o = selectOpts(f, x); inp = <select id={id} disabled={dis} value={o.includes(v || '') ? v || '' : o[0]} onChange={(e) => set(k, e.target.value)}>{o.map((z) => <option key={z} value={z}>{z || '—'}</option>)}</select>; }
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
      <b>КП поставщиков: шаблон, загрузка и анализ</b>
      {!locked && (
        <>
          <div className="mt-1.5 mb-2.5 flex flex-wrap items-center gap-2">
            <button type="button" className={btn.ghost} onClick={() => download('Шаблон_КП_ТЗ-' + rno(r) + '.xlsx', kpTemplate(r), XLSXM)}>1. Скачать шаблон КП (Excel)</button>
            <button type="button" onClick={() => file.current?.click()}>2. Загрузить заполненные КП</button>
            <input type="file" ref={file} multiple accept=".xlsx,.docx,.csv" hidden onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; upload(fs); }} />
          </div>
          <p className={cx(muted, 'm-0')}>Отправьте шаблон поставщикам: позиции из ТЗ уже вписаны. Заполненные файлы загрузите сюда, можно несколько сразу. Таблица предложений заполнится сама, ниже появится сравнение и рекомендация.</p>
        </>
      )}
      <div>
        {!A.L.length ? <p className={note}>Сравнение появится, когда будет хотя бы одно предложение с суммой.</p> : (
          <>
            <table>
              <thead><tr><th>Место</th><th>Поставщик</th><th className="r">Сумма</th><th className="r">Срок, дн.</th><th className="r">Гарантия, мес.</th><th className="r">Балл</th><th>Замечания</th></tr></thead>
              <tbody>
                {A.L.map((o, k) => (
                  <tr key={o.sup + k} className={o === A.best ? '[&>td]:bg-ok/20 [&>td]:font-semibold' : undefined}>
                    <td>{k + 1}</td><td>{o.sup}{o.file && <><br /><small className={note}>{o.file}</small></>}</td>
                    <td className="r">{money(o.sum)}</td><td className="r">{o.days || '—'}</td><td className="r">{o.war || '—'}</td><td className="r">{o.score}</td>
                    <td><span className="text-xs font-normal text-accink">{o.flags.join(', ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div dangerouslySetInnerHTML={{ __html: kpPosTable(r, A) }} />
            <div className="my-2 border-l-4 border-l-ok bg-card px-2.5 py-1.5">{A.text}</div>
            {x.pick === A.best!.sup ? <p className={cx(muted, 'm-0')}>Рекомендованный поставщик выбран.</p>
              : !locked && <button type="button" className={btn.hot} onClick={() => { setX({ ...x, pick: A.best!.sup, reason: A.text }); toast('Выбран «' + A.best!.sup + '», обоснование вписано'); }}>Выбрать «{A.best!.sup}» и вписать обоснование</button>}
          </>
        )}
      </div>
    </div>
  );
}

export function Request({ id }: { id: string }) {
  const r = S.reqs[id];
  const [sel, setSel] = useState(() => (r ? Math.min(r.stage, 12) : 1));
  const [x, setXRaw] = useState<StageData>({});
  const [dirty, setDirtyRaw] = useState(false);
  const [ver, setVer] = useState(0); // bump to reload the form from saved data
  const paper = useRef<PaperHandle>(null);
  const setDirty = (v: boolean) => { leave.dirty = v; setDirtyRaw(v); };
  const setX = (v: StageData) => { setXRaw(v); setDirty(true); };
  const loaded = !!r;

  useEffect(() => { if (r) setSel(Math.min(r.stage, 12)); }, [id, loaded]);
  useEffect(() => { if (!r) return; const has = r.d && r.d[sel]; setXRaw(has ? clone(r.d[sel]) : prefill(r, sel)); setDirty(false); }, [id, sel, loaded, ver]);
  useEffect(() => () => { leave.dirty = false; }, []);

  if (!r) return <><a className="mb-2.5 inline-block font-medium" href="#doska">← Все заявки</a><div className={cx('rounded-[10px] bg-card', empty)}><p className={emptyText}>Заявка не найдена или ещё загружается.</p></div></>;

  const s = ST[sel - 1], a = d(r, 1), open = r.status === 'В работе' || r.status === 'В эксплуатации';
  const has = !!(r.d && r.d[sel]), locked = sel > r.stage || (!open && !has);
  const curX = locked ? (has ? r.d[sel] : prefill(r, sel)) : clean(sel, x);
  const html = docFor(r, sel, curX);
  const L = reqAssets(r);

  const set = (k: string, v: any) => {
    const n: StageData = { ...x, [k]: v };
    if (k === 'emp') { const p = Object.values(S.staff).find((q) => q.name && nk(q.name) === nk(v)); if (p && s.f.some((f) => f[0] === 'pos') && !n.pos) n.pos = p.pos || ''; }
    setX(n);
  };
  const toStep = (n: number) => {
    if (dirty && !leave.warned) { leave.warned = true; toast('Есть несохранённые изменения. Нажмите ещё раз, чтобы уйти без сохранения'); return; }
    leave.warned = false; setSel(n);
  };
  const save = () => { r.d = r.d || {}; r.d[sel] = clean(sel, x); setDirty(false); put('requests', r.id, r); toast('Сохранено'); };
  const fin = () => {
    const v = clean(sel, x), err = check(r, sel, v);
    if (err) { toast(err); return; }
    const ch = finish(r, sel, v); setDirty(false);
    for (const z of ch) put('assets', z.id, z);
    put('requests', r.id, r);
    toast(sel === 12 ? 'Заявка закрыта' : 'Этап ' + sel + ' завершён');
    setSel(Math.min(r.stage, 12)); setVer(ver + 1);
  };
  const reject = () => { r.d[sel] = clean(sel, x); r.status = 'Отклонена'; r.log = r.log || []; r.log.push([Date.now(), 'Отклонена на этапе ' + sel]); setDirty(false); put('requests', r.id, r); toast('Заявка отклонена'); setVer(ver + 1); };
  const back = () => { r.d[sel] = clean(sel, x); r.stage = sel - 1; if (r.done) delete r.done[sel - 1]; setDirty(false); put('requests', r.id, r); setSel(r.stage); setVer(ver + 1); };
  const dl = async () => {
    const tid = 's' + sel, no = s.code + '-' + rno(r);
    if (S.tpl[tid] && (await fillTpl(tid, s.doc + ' ' + no, reqData(r, sel, curX)))) { if (paper.current?.edited()) toast('Скачан ваш шаблон; правки на листе в него не попадают'); return; }
    saveDoc(s.doc, no, paper.current?.html() || html);
  };

  return (
    <>
      <a className="mb-2.5 inline-block font-medium" href="#doska">← Все заявки</a>
      <div className={titleRow}><h1>№ {rno(r)}: {a.emp || 'новая заявка'}</h1><span><ReqTag r={r} /><Smp on={r.sample} /></span></div>
      <p className={note}>{[a.pos, a.dept, a.kind].filter(Boolean).join(', ')}{a.due ? ' — нужно к ' + fd(a.due) : ''}</p>
      <div className="mt-4.5 mb-5 grid grid-cols-12 gap-1 max-2xl:grid-cols-6 max-xs:grid-cols-4" role="tablist">
        {ST.map((z) => (
          <button key={z.n} type="button" role="tab" aria-selected={z.n === sel} title={z.t} onClick={() => toStep(z.n)}
            className={cx('min-h-14 flex-col justify-center gap-0 rounded-md px-1 py-1.5 text-2xs leading-[1.15] font-medium', stepLook(z.n === sel, z.n === r.stage && open, !!r.done?.[z.n]))}>
            <b className="font-title text-xl leading-[normal] font-extrabold">{z.n}</b>{z.s}
          </button>
        ))}
      </div>
      <div className={work}>
        <section className={panel}>
          <div className={titleRow}><h2>{s.n}. {s.t}</h2></div>
          <p className="mt-0 mb-3.5 text-sm text-mute">Ответственные: {s.who}{r.done && r.done[sel] ? ' — этап завершён ' + fd(r.done[sel]) : ''}</p>
          {locked && sel > r.stage && <p className={note}>Этап откроется после завершения этапа {r.stage}.</p>}
          <form className={formGrid} id="sform" autoComplete="off" onSubmit={(e) => { e.preventDefault(); save(); }}>
            {sel === 4 && <KpBox r={r} x={locked ? curX : x} locked={locked} setX={setX} />}
            {s.f.map((f) => <Field key={f[0]} f={f} x={locked ? curX : x} dis={locked} set={set} />)}
            {sel === 8 && <div className={cx(note, 'col-span-full')}>{L.length ? 'Инвентарные номера присвоены, оборудование в реестре:' : 'При завершении этапа каждой исправной единице из акта приёмки будет присвоен инвентарный номер, и она попадёт в реестр активов.'}</div>}
            {sel >= 8 && L.length > 0 && (
              <div className="col-span-full grid gap-2">
                {L.map((z) => (
                  <div key={z.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-lg border border-rule px-3 py-2.5">
                    <span><b className="tabular-nums">{z.inv}</b> {aName(z)} <small className={note}>S/N {z.sn}</small></span>
                    <span><AssetTag a={z} /> <button type="button" className={btn.ghost} onClick={() => openMove(z.id)}>Движение</button></span>
                  </div>
                ))}
              </div>
            )}
            {!locked && (
              <div className={cx(acts, 'mt-1.5')}>
                <button type="submit" className={btn.ghost}>Сохранить</button>
                {sel === r.stage && open && <button type="button" className={btn.hot} onClick={fin}>{sel === 11 ? 'Перейти к возврату / списанию' : sel === 12 ? 'Закрыть заявку' : 'Завершить этап →'}</button>}
                {sel === r.stage && open && (sel === 2 || sel === 5) && <Confirm className={btn.warn} ask="Точно отклонить?" onConfirm={reject}>Отклонить заявку</Confirm>}
                {sel === r.stage && open && sel > 1 && sel <= 8 && <button type="button" className={btn.ghost} onClick={back}>← Вернуть на этап {sel - 1}</button>}
              </div>
            )}
          </form>
          <p className={note}>
            <Confirm className={btn.link} ask="Нажмите ещё раз, чтобы удалить заявку (оборудование в реестре останется)" onConfirm={() => { del('requests', r.id); go('doska'); toast('Заявка удалена'); }}>Удалить заявку</Confirm>
          </p>
        </section>
        <Paper ref={paper} resetKey={id + '/' + sel} html={html} onDownload={dl} title={<>{s.doc}{S.tpl['s' + sel] && <> <span className={tag.ok}>свой шаблон</span></>}</>} />
      </div>
    </>
  );
}
