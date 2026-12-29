// One purchase: offers side by side, the finance decision, the order and receiving. Whoever acts next sees their form first.
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Download, FileText, Paperclip, Plus, QrCode, Send, Undo2, Upload, X } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { advice, approve, cancel, changeApproved, cheapest, compare, cost, lacks, needsAgain, order, openBudgets, overGuide, receive, refuse, room, saveOffers, submit, supHistory, WEIGHTS, withdraw, zeroBudget, type Score } from '../lib/buy';
import { forms } from '../lib/logic';
import { kpGrid, kpItems, kpOffer, kpTemplate, XLSXM } from '../lib/kp';
import { download } from '../lib/docs';
import { openFile, saveFile, type Photo } from '../lib/files';
import { can } from '../lib/roles';
import { CURS, left, rateFor, sum, sumC } from '../lib/money';
import type { Unit } from '../lib/ops';
import { COND, type Offer, type Purchase as Pur, type Supplier } from '../lib/model';
import { addDays, clone, fd, money, norm, today } from '../lib/util';
import { Bar, L, Loading, LogList, Menu, PurTag, Star, StarNote, Tabs, tag, Way } from './bits';
import { AddPhotos, PhotoRow } from './Photos';
import { Del, mayDelete } from './Del';
import { sure } from './Sure';
import { Combo } from './Combo';
import { openLabels } from './Labels';
import { DocView } from './ReqDocs';
import { purItems } from '../lib/doclist';
import { leave, mayLeave } from './nav';
import { btn, cx, empty, formGrid, lbl, note, panel, stack, tbl } from '../ui';

const STEPS = ['Предложения', 'Решение финансов', 'Заказ', 'Приёмка', 'Получено'], AT: Record<string, number> = { draft: 0, approval: 1, approved: 2, ordered: 3, received: 4 };
const blankOffer = (p: Pur): Offer => ({ sup: '', sum: 0, cur: S.org.cur, days: undefined, war: undefined, pay: '', valid: '', avail: '', note: '', items: p.lines.map((l) => ({ line: l.id, model: '', price: 0 })) });
const num = (v: string) => (v === '' ? undefined : Number(v));
const total = (o: Offer) => Math.round(o.items.reduce((s, i) => s + (Number(i.price) || 0), 0) * 100) / 100;

/** Terms of the supplier's card fill what is still empty. */
const known = (o: Offer, name: string): Offer => { const s: Supplier | undefined = Object.values(S.sups).find((z) => norm(z.name) === norm(name)); return { ...o, sup: name, supId: s?.id || '', pay: o.pay || s?.pay || '', days: o.days ?? s?.days, war: o.war ?? s?.war }; };

function OfferCard({ p, o, i, rec, on, set, onRec, onDel }: { p: Pur; o: Offer; i: number; rec: boolean; on: boolean; set: (o: Offer) => void; onRec?: () => void; onDel?: () => void }) {
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  return (
    <fieldset disabled={!on} className={cx('rounded-xl border bg-card p-4', rec ? 'border-acc' : 'border-rule')} aria-label={'Предложение ' + (i + 1)}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="flex-1 basis-52"><L t={'Поставщик ' + (i + 1)} req><Combo list="dl-sup" value={o.sup} disabled={!on} onChange={(v) => set(known(o, v))} /></L></div>
        <label className="w-24"><span className={lbl}>Валюта</span><select value={o.cur} onChange={(e) => set({ ...o, cur: e.target.value })}>{[...new Set([S.org.cur, ...CURS, o.cur])].map((c) => <option key={c}>{c}</option>)}</select></label>
        <span className="min-w-28 pb-2 text-right font-semibold tabular-nums">{sum(total(o), o.cur)}</span>
        {onDel && <button type="button" className={btn.icon} aria-label="Удалить предложение" onClick={onDel}><X size={16} /></button>}
      </div>
      <p className={lbl}>Модель, параметры и цена<Star /></p>
      {p.lines.map((l) => { const it = o.items.find((z) => z.line === l.id) || { line: l.id, model: '', price: 0 }, put = (x: object) => set({ ...o, items: [...o.items.filter((z) => z.line !== l.id), { ...it, ...x }] }); return (
        <div key={l.id} className="mb-2 grid grid-cols-[110px_1fr_130px] items-center gap-2 max-sm:grid-cols-[1fr_130px]"><span className="text-xs max-sm:col-span-2" title={l.spec}>{l.type}</span><input aria-label={l.type + ': модель и параметры'} placeholder="Модель и параметры" value={it.model} onChange={(e) => put({ model: e.target.value })} /><input aria-label={l.type + ': цена'} placeholder="Цена" type="number" step="any" min="0" value={it.price || ''} onChange={(e) => put({ price: Number(e.target.value) || 0 })} /></div>
      ); })}
      <div className="mt-3 grid grid-cols-4 gap-2 max-md:grid-cols-2">
        <L t="Гарантия, мес."><input type="number" min="0" value={o.war ?? ''} onChange={(e) => set({ ...o, war: num(e.target.value) })} /></L><L t="Поставка, дн."><input type="number" min="0" value={o.days ?? ''} onChange={(e) => set({ ...o, days: num(e.target.value) })} /></L>
        <L t="Оплата"><input value={o.pay || ''} onChange={(e) => set({ ...o, pay: e.target.value })} /></L><L t="Наличие"><input value={o.avail || ''} placeholder="в наличии / под заказ" onChange={(e) => set({ ...o, avail: e.target.value })} /></L>
        <L t="Действует до"><input value={o.valid || ''} placeholder="дд.мм.гггг" onChange={(e) => set({ ...o, valid: e.target.value })} /></L><div className="col-span-3 max-md:col-span-1"><L t="Примечание"><input value={o.note || ''} onChange={(e) => set({ ...o, note: e.target.value })} /></L></div>
      </div>
      {on && <div className="mt-3 flex flex-wrap items-center gap-2">
        {onRec && <button type="button" aria-pressed={rec} className={rec ? 'border-acc bg-sel text-accink hover:bg-sel' : undefined} onClick={onRec}>{rec && <Check size={16} />}{rec ? 'Рекомендуем' : 'Рекомендовать'}</button>}
        <button type="button" className={btn.quiet} disabled={busy} onClick={() => file.current?.click()}><Paperclip size={16} />{busy ? 'Загружается…' : o.fileName || 'Приложить файл'}</button>
        <input ref={file} type="file" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); const id = await saveFile(f, p.id); setBusy(false); if (id) set({ ...o, file: id, fileName: f.name }); }} />
      </div>}
    </fieldset>
  );
}

function Compare({ p, L: list, pick, onPick }: { p: Pur; L: Score[]; pick?: number; onPick?: (i: number) => void }) {
  if (!list.length) return null; const c = cheapest(list), r = p.pick >= 0 ? p.pick : -1;
  return (
    <div className="overflow-x-auto rounded-xl border border-rule bg-card"><table className={cx(tbl, stack)}>
      <thead><tr><th>Поставщик</th><th className="text-right!">Сумма</th><th className="text-right!">В {S.org.cur}</th><th>Гарантия, поставка</th><th>Оплата, наличие</th><th className="text-right!">Балл</th>{onPick && <th />}</tr></thead>
      <tbody>{list.map((s) => { const h = supHistory(s.o.sup); return (
        <tr key={s.i} className={s.i === (pick ?? r) ? '[&>td]:bg-sel' : undefined}>
          <td data-l="Поставщик"><span><span className="font-medium">{s.o.sup || 'Без названия'}</span> {s.i === p.rec && <span className={tag.plain}>рекомендует NavTech</span>} {s === c && list.length > 1 && <span className={tag.ok}>дешевле всех</span>}{h.n > 0 && <span className={cx(note, 'block')}>закупок раньше: {h.n}{h.timed > 0 && ', в срок ' + h.on + ' из ' + h.timed}</span>}{s.flags.map((f) => <span key={f} className="block text-xs text-wait">{f}</span>)}{s.o.file && <button type="button" className={cx(btn.link, 'text-xs')} onClick={() => openFile(s.o.file!).catch((e) => toast('Файл не открылся: ' + e.message))}>{s.o.fileName}</button>}</span></td>
          <td className="text-right whitespace-nowrap tabular-nums" data-l="Сумма">{sum(s.o.sum || total(s.o), s.o.cur)}</td><td className="text-right whitespace-nowrap tabular-nums" data-l={'В ' + S.org.cur}>{s.base === null ? '—' : money(s.base)}</td>
          <td data-l="Гарантия, поставка">{[s.o.war && s.o.war + ' мес.', s.o.days && s.o.days + ' дн.'].filter(Boolean).join(', ') || '—'}</td><td data-l="Оплата, наличие">{[s.o.pay, s.o.avail].filter(Boolean).join(', ') || '—'}</td>
          <td className="text-right font-semibold tabular-nums" data-l="Балл" title={WEIGHTS.map(([k, n, w]) => n + ': ' + s.parts[k] + ' из ' + w).join('\n')}>{s.total}</td>
          {onPick && <td data-l=""><button type="button" aria-pressed={pick === s.i} className={pick === s.i ? 'border-acc bg-sel text-accink' : undefined} onClick={() => onPick(s.i)}>{pick === s.i ? 'Выбран' : 'Выбрать'}</button></td>}
        </tr>
      ); })}</tbody>
    </table></div>
  );
}
const Guide = ({ p, i }: { p: Pur; i: number }) => { const g = overGuide(p, p.offers[i]); return g.length ? <p className="rounded-lg bg-waitbg px-4 py-2.5">Выше ориентира грейда: {g.map((x) => x.type.toLowerCase() + ' ' + sum(x.price, x.cur) + ' вместо ' + sum(x.guide, x.cur) + ' (+' + x.pc + '%)').join('; ')}.{p.overWhy && <> <b>Обоснование:</b> {p.overWhy}</>}</p> : null; };

function Draft({ p }: { p: Pur }) {
  const [x, setX] = useState(() => ({ offers: p.offers.length ? clone(p.offers) : [blankOffer(p)], rec: p.rec, recWhy: p.recWhy, overWhy: p.overWhy })), [rev, setRev] = useState(p.rev || 0), [busy, setBusy] = useState(false), up = useRef<HTMLInputElement>(null);
  const set = (v: Partial<typeof x>) => { leave.dirty = true; setX({ ...x, ...v }); }, live: Pur = { ...p, ...x, offers: x.offers.map((o) => ({ ...o, sum: total(o) })) }, r = S.reqs[p.req], ready = live.offers.filter((o) => o.sup && o.sum > 0), list = compare(live, r).filter((s) => s.o.sup && s.o.sum > 0), miss = lacks(live, r), c = cheapest(list), rec = list.find((s) => s.i === x.rec);
  useEffect(() => { if ((p.rev || 0) !== rev && !leave.dirty) { setX({ offers: p.offers.length ? clone(p.offers) : [blankOffer(p)], rec: p.rec, recWhy: p.recWhy, overWhy: p.overWhy }); setRev(p.rev || 0); } }, [p.rev]);
  const save = async (send: boolean) => {
    const best = rec?.o; if (send) { await sure({ title: 'Отправить закупку финансам?', text: 'Пока идёт решение, предложения изменить нельзя. Отозвать закупку можно в любой момент.', rows: [['Закупка', p.no], ['Рекомендуем', best?.sup], ['Сумма', best && sum(total(best), best.cur)], ['Предложений', ready.length]], ok: 'Отправить финансам' }, () => store(true)); } else await store(false);
  };
  const store = async (send: boolean) => {
    setBusy(true); const keep = x.offers.map((o, i) => ({ o, i })).filter(({ o }) => o.sup.trim() || total(o)), at = keep.findIndex((k) => k.i === x.rec);
    let k = await act((t) => saveOffers(t, p.id, { offers: clone(keep.map((z) => z.o)), rec: at, recWhy: x.recWhy, overWhy: x.overWhy }, rev), send ? undefined : 'Сохранено'); if (k !== undefined) { leave.dirty = false; setRev(rev + 1); setX({ ...x, offers: keep.length ? keep.map((z) => ({ ...z.o, sum: total(z.o) })) : [blankOffer(p)], rec: at }); if (send) k = await act((t) => submit(t, p.id), 'Отправлено в финансовый отдел'); }
    setBusy(false); return k;
  };
  const upload = async (fs: File[]) => {
    const offers = x.offers.filter((o) => o.sup || total(o)), warn: string[] = []; let n = 0;
    for (const f of fs) try {
      const k = kpOffer(await kpGrid(f), f.name), its = kpItems(k), left_ = p.lines.slice(); if (k.warn) warn.push(f.name + ': ' + k.warn);
      const items: Offer['items'] = []; for (const i of its) for (let q = 0; q < i.q; q++) { const at = left_.findIndex((l) => norm(l.type) === norm(i.n) || norm(i.n).includes(norm(l.type))); if (at < 0) { warn.push(f.name + ': нет в закупке «' + i.n + '»'); break; } items.push({ line: left_.splice(at, 1)[0].id, model: i.m, price: i.p }); }
      if (!its.length && p.lines.length === 1) items.push({ line: p.lines[0].id, model: '', price: Number(k.sum) });
      const id = await saveFile(f, p.id), o: Offer = known({ ...blankOffer(p), sup: '', items, days: Number(k.days) || undefined, war: Number(k.war) || undefined, pay: k.pay, valid: k.valid, note: k.note, file: id || '', fileName: f.name }, k.sup), same = offers.findIndex((z) => norm(z.sup) === norm(o.sup)); if (same >= 0) offers[same] = o; else offers.push(o); n++;
    } catch (e: any) { warn.push(f.name + ': ' + (e.message || e)); }
    if (n) set({ offers }); toast(((n ? 'Загружено предложений: ' + n + '. Проверьте валюту. ' : '') + warn.join('; ')).trim(), warn.length ? 10000 : 5000);
  };
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => r && download('Шаблон_КП_' + p.no + '.xlsx', kpTemplate(forms(r, p)), XLSXM)}><Download size={16} />Шаблон КП для поставщиков</button>
        <button type="button" onClick={() => up.current?.click()}><Upload size={16} />Загрузить заполненные КП</button><input ref={up} type="file" hidden multiple accept=".xlsx,.docx,.csv" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; upload(f); }} />
      </div>
      {x.offers.map((o, i) => <OfferCard key={i} p={p} o={o} i={i} on rec={x.rec === i} set={(v) => set({ offers: x.offers.map((z, j) => (j === i ? v : z)) })} onRec={() => set({ rec: x.rec === i ? -1 : i })} onDel={() => set({ offers: x.offers.filter((_, j) => j !== i), rec: x.rec === i ? -1 : x.rec > i ? x.rec - 1 : x.rec })} />)}
      <button type="button" className={cx(btn.quiet, 'justify-self-start')} onClick={() => set({ offers: [...x.offers, blankOffer(p)] })}><Plus size={16} />Ещё предложение</button>
      {ready.length > 0 && <section className="grid gap-3">
        <h2>Сравнение</h2><Compare p={live} L={list} />
        {list[0] && <p className="max-w-[80ch]">{advice(list)} {x.rec !== list[0].i && <button type="button" className={btn.link} onClick={() => set({ rec: list[0].i })}>Рекомендовать «{list[0].o.sup}»</button>}</p>}
        {rec && c && c.i !== x.rec && <L t="Почему не самое дешёвое" req><input value={x.recWhy} onChange={(e) => set({ recWhy: e.target.value })} /></L>}
        {rec && overGuide(live, live.offers[x.rec]).length > 0 && <><Guide p={{ ...live, overWhy: '' }} i={x.rec} /><L t="Почему дороже ориентира грейда" req><input value={x.overWhy} onChange={(e) => set({ overWhy: e.target.value })} /></L></>}
      </section>}
      <div className="sticky bottom-0 z-2 flex flex-wrap items-center gap-2 border-t border-t-rule bg-bg py-3">
        <button type="button" className={btn.hot} disabled={busy || !!miss} onClick={() => save(true)}><Send size={16} />Отправить финансам</button><button type="button" disabled={busy} onClick={() => save(false)}>Сохранить</button>
        <span className="flex-1 basis-52 text-xs text-mute">{miss || (ready.length < 3 ? 'Предложений: ' + ready.length + '. Обычно сравнивают три.' : '')}</span>
      </div>
    </div>
  );
}

function Decide({ p }: { p: Pur }) {
  const y = new Date().getFullYear(), B = openBudgets(), noYear = !B.some((b) => b.year === y), [pick, setPick] = useState(p.rec), [bid, setB] = useState((B.find((b) => b.year === y && b.status === 'Утверждён') || B.find((b) => b.year === y))?.id || ''), [cat, setCat] = useState(''), [rate, setRate] = useState(''), [why, setWhy] = useState(''), [busy, setBusy] = useState(false);
  const b = S.buds[bid] || (noYear ? zeroBudget() : undefined), o = p.offers[pick], r = S.reqs[p.req], list = compare(p, r), c = cheapest(list), me = list.find((s) => s.i === pick), q = b && o ? cost(o, b, Number(rate) || undefined) : null, cats = Object.keys(b?.cats || {}), free = b ? room(b, cat) : 0, known_ = b && o ? rateFor(o.cur, b.cur) : null;
  const needWhy = pick !== p.rec || (c && me && c.i !== pick && !p.recWhy), short_ = !!q && q.sumB > free, over = q ? q.sumB - Math.max(0, free) : 0, stop = !b ? 'Выберите бюджет' : !o ? 'Выберите предложение' : cats.length && !cat ? 'Выберите категорию бюджета' : !q ? 'Укажите курс ' + o.cur + ' → ' + b.cur : needWhy && !why.trim() ? 'Напишите причину выбора' : '';
  const no = (to: 'draft' | 'rejected') => sure({ title: to === 'draft' ? 'Вернуть закупку на доработку?' : 'Отклонить закупку?', text: to === 'draft' ? 'NavTech исправит предложения и отправит закупку снова.' : 'Закупка закроется, позиции вернутся в заявку для нового подбора.', rows: [['Закупка', p.no], ['Для кого', p.emp + ', ' + p.dept]], why: to === 'draft' ? 'Что доработать' : 'Причина отказа', ok: to === 'draft' ? 'Вернуть на доработку' : 'Отклонить закупку', bad: to === 'rejected' }, (w) => act((t) => refuse(t, p.id, to, w), 'Решение сохранено'));
  return (
    <div className="grid gap-4">
      <Compare p={p} L={list} pick={pick} onPick={setPick} />
      {p.recWhy && <p><b>Почему рекомендует NavTech:</b> {p.recWhy}</p>}<Guide p={p} i={pick} />
      <section className={panel}>
        <h2 className="mb-3">Решение финансового отдела</h2>
        <div className={formGrid}>
          <L t="Бюджет" req><select value={bid} onChange={(e) => { setB(e.target.value); setCat(''); }}>{(noYear || !bid) && <option value="">{noYear ? 'Бюджета на ' + y + ' год нет, записать в минус' : 'Выберите'}</option>}{B.map((z) => <option key={z.id} value={z.id}>{z.name}, {z.year}, {z.cur}{z.status === 'Проект' ? ' (не утверждён)' : ''}</option>)}</select></L>
          {cats.length > 0 && <L t="Категория" req><select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Выберите</option>{cats.map((k) => <option key={k}>{k}</option>)}</select></L>}
          {b && o && o.cur !== b.cur && <L t={'Курс: 1 ' + o.cur + ' в ' + b.cur + (known_ ? ', из справочника на ' + fd(known_.date) : '')} req={!known_}><input type="number" step="any" min="0" placeholder={known_ ? String(Math.round(known_.rate * 1e6) / 1e6) : 'нет в справочнике'} value={rate} onChange={(e) => setRate(e.target.value)} /></L>}
          <L t={needWhy ? 'Причина выбора' : 'Комментарий'} wide req={!!needWhy}><input value={why} onChange={(e) => setWhy(e.target.value)} /></L>
        </div>
        {b && q && <div className="mt-4 rounded-lg bg-soft px-4 py-3"><p>Закупка возьмёт из бюджета <b className="tabular-nums">{sumC(q.sumB, b.cur)}</b>. Свободно{cat && ' в категории'}: <b className={cx('tabular-nums', short_ && 'text-bad')}>{sumC(free, b.cur)}</b>, после утверждения {short_ ? 'будет' : 'останется'} <b className={cx('tabular-nums', short_ && 'text-bad')}>{sumC(free - q.sumB, b.cur)}</b>.</p>{short_ && <p className="mt-1.5 font-medium text-bad">{b.total ? 'Денег не хватает' : 'Сумма бюджета не задана'}: закупка уйдёт в минус на {sumC(over, b.cur)}. Утвердить можно, перерасход останется в истории бюджета.</p>}<div className="mt-2.5"><Bar total={b.total} spent={b.spent} reserved={b.reserved + q.sumB} label={'Бюджет ' + sumC(b.total, b.cur) + ': потрачено ' + sumC(b.spent) + ', в резерве ' + sumC(b.reserved)} /></div></div>}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-t-rule pt-4">
          <button type="button" className={btn.hot} disabled={busy || !!stop} onClick={async () => { setBusy(true); await sure({ title: 'Утвердить закупку ' + p.no + '?', text: short_ ? 'Закупка сверх бюджета: остаток станет отрицательным.' : 'Сумма сразу зарезервируется в бюджете.', bad: short_, rows: [['Поставщик', o!.sup], ['Сумма', sum(o!.sum, o!.cur)], ['Из бюджета', sumC(q!.sumB, b!.cur) + ', ' + b!.name + (cat ? ', ' + cat : '')], [short_ ? 'Остаток станет' : 'Останется', sumC(free - q!.sumB, b!.cur)], ['Для кого', p.emp + ', ' + p.dept]], ok: short_ ? 'Утвердить сверх бюджета' : 'Утвердить закупку' }, () => act((t) => approve(t, p.id, { pick, budget: bid, cat, rate: Number(rate) || undefined, why }), 'Утверждено. Сумма зарезервирована в бюджете')); setBusy(false); }}><Check size={16} />Утвердить закупку</button>
          <button type="button" onClick={() => no('draft')}><Undo2 size={16} />На доработку</button><button type="button" className={btn.warn} onClick={() => no('rejected')}>Отклонить</button><span className="flex-1 basis-52 text-xs text-mute">{stop}</span>
        </div>
      </section>
    </div>
  );
}

function OrderForm({ p, onClose }: { p: Pur; onClose?: () => void }) {
  const o = p.offers[p.pick], [x, setX] = useState(() => ({ dtype: p.order?.dtype || 'Заказ', dno: p.order?.dno || p.no.replace('ЗК', 'ЗП'), ddate: p.order?.ddate || today(), eta: p.order?.eta || addDays(today(), o?.days || 10), pay: p.order?.pay || o?.pay || '' })), S1 = (k: keyof typeof x) => ({ value: x[k], onChange: (e: any) => { leave.dirty = true; setX({ ...x, [k]: e.target.value }); } });
  return (
    <form className={cx(panel, formGrid)} onSubmit={async (e) => { e.preventDefault(); const first = p.status === 'approved'; if ((await sure({ title: first ? 'Оформить заказ поставщику?' : 'Сохранить данные заказа?', rows: [['Закупка', p.no], ['Поставщик', o?.sup], ['Сумма', sum(p.order?.sum || p.sum, p.cur)], [x.dtype, '№ ' + x.dno + ' от ' + fd(x.ddate)], ['Поставка', fd(x.eta)]], ok: first ? 'Оформить заказ' : 'Сохранить' }, () => act((t) => order(t, p.id, x), first ? 'Заказ оформлен' : 'Данные заказа сохранены'))) !== undefined) { leave.dirty = false; onClose?.(); } }}>
      <h2 className="col-span-full">Заказ поставщику «{o?.sup}»</h2>
      <L t="Документ"><select {...S1('dtype')}>{['Договор', 'Счёт', 'Заказ'].map((z) => <option key={z}>{z}</option>)}</select></L><div><L t="Номер" req><input required {...S1('dno')} /></L><p className={cx(note, 'mt-1')}>Присвоен автоматически. Если у поставщика свой номер договора или счёта, впишите его.</p></div><L t="Дата документа"><input type="date" {...S1('ddate')} /></L><L t="Ожидаемая поставка"><input type="date" {...S1('eta')} /></L><L t="Условия оплаты" wide><input {...S1('pay')} /></L>
      <StarNote />
      <div className="col-span-full flex gap-2"><button type="submit" className={btn.hot}>{p.status === 'approved' ? 'Оформить заказ' : 'Сохранить'}</button>{onClose && <button type="button" onClick={onClose}>Отмена</button>}</div>
    </form>
  );
}

function Receive({ p }: { p: Pur }) {
  const o = p.offers[p.pick], b = S.buds[p.budget], k = (p.order?.sum || p.sum) / (p.sum || 1);
  const [x, setX] = useState({ date: today(), waybill: '', loc: S.dict.locs[0] || 'Склад IT', mol: S.org.it, note: '', rate: '' }), [photos, setPhotos] = useState<Photo[]>([]), [U, setU] = useState<Unit[]>(() => p.lines.map((l) => { const it = o.items.find((i) => i.line === l.id); return { line: l.id, type: l.type, vendor: '', model: it?.model || '', params: l.spec, sn: '', cond: 'Новый', cost: Math.round((it?.price || 0) * k * 100) / 100 }; }));
  const set = (i: number, v: Partial<Unit>) => { leave.dirty = true; setU(U.map((u, j) => (j === i ? { ...u, ...v } : u))); }, s = U.reduce((z, u) => z + (Number(u.cost) || 0), 0), foreign = b && p.cur !== b.cur, fact = Math.round(s * (foreign ? Number(x.rate) || p.rate : 1) * 100), over = fact > p.sumB;
  return (
    <form className={panel} onSubmit={async (e) => { e.preventDefault(); if ((await sure({ title: 'Принять и поставить на учёт?', text: photos.length ? undefined : 'Фото не приложены.', rows: [['Закупка', p.no], ['Накладная', x.waybill + ' от ' + fd(x.date)], ['Оборудование', <>{U.map((u) => <span key={u.line} className="block">{u.type} {u.model}, S/N {u.sn}</span>)}</>], ['Сумма', sum(s, p.cur)], ['Фото', photos.length]], ok: 'Принять' }, () => act((t) => receive(t, p.id, { ...x, rate: Number(x.rate) || undefined, units: U, photos }), 'Принято: техника в реестре и в резерве заявки'))) !== undefined) leave.dirty = false; }}>
      <h2>Приёмка</h2><p className={cx(note, 'mt-1 mb-4')}>Инвентарные номера присвоятся сами. Оборудование сразу закрепится за заявкой {p.reqNo}.</p>
      <div className={formGrid}><L t="Дата" req><input type="date" required value={x.date} onChange={(e) => setX({ ...x, date: e.target.value })} /></L><L t="Накладная №" req><input required value={x.waybill} onChange={(e) => setX({ ...x, waybill: e.target.value })} /></L><L t="Место хранения"><Combo list="dl-locs" value={x.loc} onChange={(v) => setX({ ...x, loc: v })} /></L><L t="Материально ответственный"><Combo list="dl-emps" value={x.mol} onChange={(v) => setX({ ...x, mol: v })} /></L></div>
      <div className="mt-4 grid gap-3">{U.map((u, i) => (
        <fieldset key={u.line} className="grid grid-cols-6 gap-2 rounded-lg border border-rule p-3 max-md:grid-cols-2"><legend className="px-1">{i + 1}. {u.type}</legend>
          <L t="Производитель"><Combo list="dl-vendors" value={u.vendor} onChange={(v) => set(i, { vendor: v })} /></L><div className="col-span-2"><L t="Модель"><input value={u.model} onChange={(e) => set(i, { model: e.target.value })} /></L></div><L t="Серийный номер" req><input required value={u.sn} placeholder="или б/н" onChange={(e) => set(i, { sn: e.target.value })} /></L><L t="Состояние"><select value={u.cond} onChange={(e) => set(i, { cond: e.target.value })}>{COND.map((c) => <option key={c}>{c}</option>)}</select></L><L t={'Стоимость, ' + p.cur} req><input type="number" required step="any" min="0" value={u.cost || ''} onChange={(e) => set(i, { cost: Number(e.target.value) || 0 })} /></L><div className="col-span-6 max-md:col-span-2"><L t="Параметры"><input value={u.params} onChange={(e) => set(i, { params: e.target.value })} /></L></div>
        </fieldset>
      ))}</div>
      <div className={cx(formGrid, 'mt-4')}>{foreign && <L t={'Курс оплаты: 1 ' + p.cur + ' в ' + b.cur}><input type="number" step="any" min="0" placeholder={String(p.rate)} value={x.rate} onChange={(e) => setX({ ...x, rate: e.target.value })} /></L>}<L t="Замечания"><input value={x.note} onChange={(e) => setX({ ...x, note: e.target.value })} /></L></div>
      <AddPhotos list={photos} set={(f) => { leave.dirty = true; setPhotos(f); }} />
      <p className={cx('mt-4 rounded-lg px-4 py-2.5', over ? 'bg-badbg' : 'bg-soft')}>Фактически {sum(s, p.cur)}{foreign && ' = ' + sumC(fact, b?.cur)}, утверждено {sumC(p.sumB, b?.cur)}. {over ? 'Сумма выше утверждённой: отправьте закупку на повторное утверждение («Изменились условия»).' : fact < p.sumB ? 'Разница ' + sumC(p.sumB - fact, b?.cur) + ' вернётся в бюджет.' : ''}</p>
      <div className="mt-4"><StarNote /></div>
      <button type="submit" className={cx(btn.hot, 'mt-2')} disabled={over}><Check size={16} />Принять и поставить на учёт</button>
    </form>
  );
}
function Change({ p, onClose }: { p: Pur; onClose: () => void }) {
  const [o, setO] = useState<Offer>(() => { const z = clone(p.offers[p.pick]); return z; }), [why, setWhy] = useState(''), again = needsAgain(p, { ...o, sum: total(o) });
  return (
    <section className={cx(panel, 'grid gap-3')}><h2>Изменились условия</h2><OfferCard p={p} o={o} i={p.pick} on rec={false} set={setO} /><L t="Что изменилось и почему" req><input value={why} onChange={(e) => setWhy(e.target.value)} /></L>
      <p className={cx('rounded-lg px-4 py-2.5', again ? 'bg-waitbg' : 'bg-soft')}>{again ? 'Нужно новое решение финансов: ' + again + '. Резерв в бюджете снимется до утверждения.' : 'Новое утверждение не нужно: сумма не выше утверждённой.'}</p>
      <div className="flex gap-2"><button type="button" className={btn.hot} onClick={async () => { if (!why.trim()) { toast('Напишите, что изменилось и почему'); return; } const x = await sure({ title: again ? 'Отправить на повторное утверждение?' : 'Сохранить новые условия?', text: again ? 'Резерв в бюджете снимется до нового решения финансов.' : undefined, rows: [['Закупка', p.no], ['Поставщик', o.sup], ['Было', sum(p.order?.sum || p.sum, p.cur)], ['Стало', sum(total(o), o.cur)]], ok: again ? 'Отправить финансам' : 'Сохранить' }, () => act((t) => changeApproved(t, p.id, clone(o), why), (w) => (w ? 'Отправлено на повторное утверждение' : 'Сохранено'))); if (x !== undefined) onClose(); }}>{again ? 'Отправить финансам' : 'Сохранить'}</button><button type="button" onClick={onClose}>Отмена</button></div>
    </section>
  );
}

export function Purchase({ id }: { id: string }) {
  const p = S.purs[id], [tab, setTab] = useState<'main' | 'docs' | 'log'>('main'), [mode, setMode] = useState<'' | 'change' | 'order'>('');
  useEffect(() => () => { leave.dirty = false; }, []); useEffect(() => { setMode(''); }, [p?.status]);
  const back = <a className="mb-2 inline-flex items-center gap-1.5 no-underline hover:underline" href="#zakupki" onClick={(e) => { if (!mayLeave()) e.preventDefault(); }}><ArrowLeft size={16} />Все закупки</a>;
  if (!p) return <>{back}{S.ready ? <div className={panel}><p className={empty}>Такой закупки нет или у вас нет к ней доступа.</p></div> : <Loading />}</>;
  const buyer = can('buy'), o = p.offers[p.pick], b = S.buds[p.budget], live = p.status === 'approved' || p.status === 'ordered', dead = p.status === 'cancelled' || p.status === 'rejected';
  return (
    <>
      {back}
      <div className="mb-4 flex items-start justify-between gap-4"><div><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1>Закупка {p.no}</h1><PurTag st={p.status} /></div><p className="mt-1 text-mute">Заявка <a href={'#z-' + p.req}>{p.reqNo}</a> · {p.emp} · {p.dept} · {p.lines.map((l) => l.type.toLowerCase()).join(', ')}</p></div>
        {((buyer && (live || p.status === 'draft' || p.status === 'approval')) || mayDelete()) && <Menu label="Другие действия">{mayDelete() && <Del col="purchases" id={id} o={p} name={p.no + ', ' + p.emp} className="order-last text-bad" onDone={() => { location.hash = 'zakupki'; }}>Удалить закупку</Del>}{buyer && (live || p.status === 'draft' || p.status === 'approval') && <>
          {live && <button type="button" onClick={() => setMode('change')}><FileText size={16} />Изменились условия</button>}{p.status === 'ordered' && <button type="button" onClick={() => setMode('order')}><FileText size={16} />Изменить данные заказа</button>}
          {p.status === 'approval' && <button type="button" onClick={() => sure({ title: 'Отозвать закупку с утверждения?', text: 'Она вернётся к вам, предложения снова можно будет менять.', rows: [['Закупка', p.no]], ok: 'Отозвать' }, () => act((t) => withdraw(t, id), 'Отозвано'))}><Undo2 size={16} />Отозвать с утверждения</button>}{p.status !== 'approval' && <button type="button" className="text-bad" onClick={() => sure({ title: 'Отменить закупку?', text: live ? 'Резерв в бюджете снимется, позиции вернутся в заявку.' : 'Позиции вернутся в заявку.', rows: [['Закупка', p.no], ['Для кого', p.emp + ', ' + p.dept]], why: 'Почему закупка отменяется', ok: 'Отменить закупку', bad: true }, (w) => act((t) => cancel(t, id, w), 'Закупка отменена'))}><X size={16} />Отменить закупку</button>}</>}
        </Menu>}</div>
      {!dead && <Way label="Путь закупки" list={STEPS} at={AT[p.status]} end={p.status === 'received'} />}
      {!!p.recv?.assets?.some((i) => S.assets[i]) && <button type="button" className="mb-4" onClick={() => openLabels(p.recv!.assets!.map((i) => S.assets[i]?.inv).filter(Boolean))}><QrCode size={16} />Этикетки на полученное</button>}
      <Tabs label="Закупка" value={tab} onPick={(k) => { if (mayLeave()) setTab(k); }} list={[['main', 'Закупка'], ['docs', 'Документы'], ['log', 'История']]} />
      {tab === 'docs' ? <DocView items={purItems(p)} refId={p.id} /> : tab === 'log' ? <section className={panel}><LogList L={p.log.map((z) => [z.t, z.x, z.w])} /></section> : <div className="grid gap-4">
        {p.status === 'draft' && p.log.length > 1 && /доработку/.test(p.log[p.log.length - 1].x) && <p className="rounded-lg bg-waitbg px-4 py-2.5">{p.log[p.log.length - 1].x}</p>}
        {mode === 'change' && live ? <Change p={p} onClose={() => setMode('')} /> : mode === 'order' && live ? <OrderForm p={p} onClose={() => setMode('')} /> : p.status === 'draft' && buyer ? <Draft p={p} /> : p.status === 'approval' && can('approve') ? <Decide p={p} /> : p.status === 'approved' && buyer ? <OrderForm p={p} /> : p.status === 'ordered' && can('stock') ? <Receive p={p} /> : null}
        {live || p.status === 'received' ? <section className={panel}><h2 className="mb-2.5">Решение</h2><p>{o?.sup}, <b className="tabular-nums">{sum(p.sum, p.cur)}</b>{p.cur !== b?.cur && <> по курсу {p.rate} на {fd(p.rateOn)} = {sumC(p.sumB, b?.cur)}</>}. Бюджет: {b ? <a href="#budget">{b.name}, {b.year}</a> : '—'}{p.cat && ', ' + p.cat}.{b && ' Свободно сейчас: ' + sumC(left(b), b.cur) + '.'}</p><p className={cx(note, 'mt-1')}>Утвердил(а): {p.decided?.name}, {p.decided && new Date(p.decided.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}{p.decided?.why && '. ' + p.decided.why}</p>{p.order?.dno && <p className="mt-2">{p.order.dtype} № {p.order.dno} от {fd(p.order.ddate)}, поставка {fd(p.order.eta)}.</p>}{p.recv && <p className="mt-2">Принято {fd(p.recv.date)}, накладная {p.recv.waybill}: {sum(p.recv.sum, p.cur)}{p.cur !== b?.cur && ' = ' + sumC(p.fact, b?.cur)}.</p>}{!!p.recv?.photos?.length && <PhotoRow ids={p.recv.photos} />}</section> : null}
        {!(p.status === 'draft' && buyer) && !(p.status === 'approval' && can('approve')) && (p.offers.length ? <Compare p={p} L={compare(p, S.reqs[p.req])} /> : <p className="text-mute">Предложений пока нет.</p>)}
      </div>}
    </>
  );
}
