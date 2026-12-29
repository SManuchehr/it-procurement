// References with their own forms: grades, suppliers, currency rates.
import { useState } from 'react';
import { Pencil, Plus, X } from 'lucide-react';
import { act, S } from '../lib/store';
import { addRate, saveSupplier, supHistory } from '../lib/buy';
import { dictList } from '../lib/logic';
import { cpuName, grades0, suggest, type Grade, type GradeItem } from '../lib/grades';
import { need } from '../lib/db';
import { can } from '../lib/roles';
import { CURS, rateFor, sum } from '../lib/money';
import type { Supplier } from '../lib/model';
import { clone, fd, match, money, norm, today, uid } from '../lib/util';
import { dropGrade } from '../lib/trash';
import { askDelete, Del, mayDelete } from './Del';
import { Drawer, Find, L, Star, tag, typed } from './bits';
import { Combo } from './Combo';
import { acts, btn, cx, empty, formGrid, note, panel, rowLink, stack, tbl, tblBox } from '../ui';

const saveGrades = (f: (L: Grade[]) => Grade[], msg: string) => act(async (t) => { const x = (await t.get('settings', 'grades')) || { list: [] }, list = f(x.list || []); t.put('settings', 'grades', { ...x, list }); t.note('Грейды', msg); }, msg);
const split = (v: string) => v.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
/** What the last unit of this type cost: a hint for the guide price. */
const lastCost = (type: string) => Object.values(S.assets).filter((a) => a.type === type && Number(a.cost)).sort((a, b) => ((a.acc || '') < (b.acc || '') ? 1 : -1))[0];

function GradeForm({ g, onClose }: { g?: Grade; onClose: () => void }) {
  const [f, setF] = useState(() => ({ id: g?.id || '', name: g?.name || '', note: g?.note || '', pos: (g?.pos || []).join(', '), dept: (g?.dept || []).join(', '), dir: (g?.dir || []).join(', '), needs: (g?.needs || []).join(', ') })), [I, setI] = useState<GradeItem[]>(() => clone(g?.items || []));
  const T = (k: keyof typeof f, ph = '') => ({ value: f[k], placeholder: ph, onChange: (e: any) => setF({ ...f, [k]: e.target.value }) }), set = (i: number, x: Partial<GradeItem>) => setI(I.map((z, j) => (j === i ? { ...z, ...x } : z))), num = (v: string) => (v === '' ? undefined : Number(v));
  const save = async () => {
    const n: Grade = { id: f.id.trim(), name: f.name.trim(), note: f.note.trim(), pos: split(f.pos), dept: split(f.dept), dir: split(f.dir), needs: split(f.needs), items: I.filter((i) => i.type.trim()) };
    const x = await saveGrades((L_) => { need(n.id, 'Укажите код грейда'); need(g || !L_.some((z) => z.id === n.id), 'Грейд ' + n.id + ' уже есть'); return g ? L_.map((z) => (z.id === g.id ? n : z)) : [...L_, n].sort((a, b) => a.id.localeCompare(b.id, 'ru', { numeric: true })); }, 'Грейд ' + n.id + ' сохранён');
    if (x !== undefined) { typed.on = false; onClose(); }
  };
  return (
    <form className={formGrid} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <L t="Код" req><input required {...T('id', 'G6')} disabled={!!g} /></L><L t="Название" req><input required {...T('name')} /></L><L t="Для каких задач" wide><input {...T('note')} /></L>
      <p className={cx(note, 'col-span-full')}>Кому подходит: через запятую. Должны совпасть все заполненные строки; чем их больше, тем выше приоритет грейда.</p>
      <L t="Должности"><textarea rows={2} {...T('pos', 'бухгалтер, экономист')} /></L><L t="Подразделения"><textarea rows={2} {...T('dept')} /></L><L t="Направления"><textarea rows={2} {...T('dir')} /></L><L t="Особые требования"><textarea rows={2} {...T('needs', '3D, видеомонтаж')} /></L>
      <div className="col-span-full grid gap-3">{I.map((i, k) => { const h = lastCost(i.type); return (
        <fieldset key={i.id} className="rounded-lg border border-rule bg-card p-3"><legend className="px-1">{i.type || 'Позиция ' + (k + 1)}</legend>
          <div className="grid grid-cols-[190px_1fr_auto] gap-2 max-sm:grid-cols-1"><Combo list="dl-types" aria-label="Тип" placeholder="Тип" value={i.type} onChange={(v) => set(k, { type: v })} /><input aria-label="Рекомендуемые характеристики" placeholder="Рекомендуемые характеристики" value={i.spec} onChange={(e) => set(k, { spec: e.target.value })} /><button type="button" className={btn.icon} aria-label="Убрать позицию" onClick={() => setI(I.filter((_, j) => j !== k))}><X size={16} /></button></div>
          <div className="mt-2 grid grid-cols-4 gap-2 max-sm:grid-cols-2"><L t="Мин. ОЗУ, ГБ"><input type="number" min="0" value={i.min.ram ?? ''} onChange={(e) => set(k, { min: { ...i.min, ram: num(e.target.value) } })} /></L><L t="Мин. SSD, ГБ"><input type="number" min="0" value={i.min.ssd ?? ''} onChange={(e) => set(k, { min: { ...i.min, ssd: num(e.target.value) } })} /></L><div className="col-span-2 grid"><L t="Мин. процессор"><select value={i.min.cpu || ''} onChange={(e) => set(k, { min: { ...i.min, cpu: num(e.target.value) } })}><option value="">любой</option>{[3, 5, 7, 9].map((n) => <option key={n} value={n}>{cpuName(n)}</option>)}</select></L></div><L t="Мин. экран, ″"><input type="number" min="0" step="any" value={i.min.inch ?? ''} onChange={(e) => set(k, { min: { ...i.min, inch: num(e.target.value) } })} /></L>
            <L t="Ориентир цены"><input type="number" min="0" step="any" value={i.price ?? ''} onChange={(e) => set(k, { price: num(e.target.value), cur: i.cur || S.org.cur })} /></L><L t="Валюта"><select value={i.cur || S.org.cur} onChange={(e) => set(k, { cur: e.target.value })}>{[...new Set([S.org.cur, ...CURS])].map((c) => <option key={c}>{c}</option>)}</select></L><L t="Срок службы, мес."><input type="number" min="0" value={i.life ?? ''} onChange={(e) => set(k, { life: num(e.target.value) })} /></L><label className="flex items-end gap-2 pb-2"><input type="checkbox" className="m-0 size-4" checked={!!i.extra} onChange={(e) => set(k, { extra: e.target.checked })} />Периферия</label></div>
          <div className="mt-2"><L t="Допустимые замены"><input value={i.alt || ''} onChange={(e) => set(k, { alt: e.target.value })} /></L></div>{h && !i.price && <p className={cx(note, 'mt-2')}>Последняя единица: {sum(h.cost, h.cur || S.org.cur)} ({fd(h.acc)}). <button type="button" className={btn.link} onClick={() => set(k, { price: Number(h.cost), cur: h.cur || S.org.cur })}>Взять как ориентир</button></p>}
        </fieldset>); })}
        <button type="button" className={cx(btn.quiet, 'justify-self-start')} onClick={() => setI([...I, { id: uid(), type: '', spec: '', min: {} }])}><Plus size={16} />Позиция</button></div>
      <div className={acts}><button type="submit" className={btn.hot}>Сохранить грейд</button><button type="button" onClick={onClose}>Отмена</button>{g && mayDelete() && <button type="button" className={cx(btn.warn, 'ml-auto')} onClick={async () => { if (await askDelete({ title: 'Удалить грейд?', name: g.id + ' ' + g.name, text: 'В прежних заявках его код останется. Из корзины грейд можно вернуть.', run: (t, why) => dropGrade(t, g.id, why) })) { typed.on = false; onClose(); } }}>Удалить</button>}</div>
    </form>
  );
}
/** One grade for each position: offers, requests and the Excel template of HR take it from here. */
function PosGrades() {
  const ed = can('grades'), [q, setQ] = useState(''), [open, setOpen] = useState(false), P = dictList('positions').sort((a, b) => a.localeCompare(b, 'ru')), none = P.filter((p) => !suggest({ pos: p })), L = P.filter((p) => match(q, p));
  const bind = (p: string, id: string) => act(async (t) => { const x = (await t.get('settings', 'grades')) || { list: S.grades }, pos = { ...(x.pos || {}) }; if (id) pos[norm(p)] = id; else delete pos[norm(p)]; t.put('settings', 'grades', { ...x, pos }); t.note('Грейды', p + ': ' + (id || 'без привязки')); }, p + ': ' + (id ? 'грейд ' + id : 'привязка снята'));
  return (
    <section className={cx(panel, 'mb-3')}>
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2>Грейд по должности</h2><p className={cx(note, 'mt-0.5')}>{!P.length ? 'Должностей в справочнике ещё нет.' : none.length ? <span className="text-wait">Без грейда должностей: {none.length} из {P.length}. В файле HR его придётся вписывать вручную.</span> : 'Все должности привязаны: ' + P.length + '.'}</p></div>{P.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Свернуть' : ed ? 'Привязать' : 'Показать'}</button>}</div>
      {open && <div className="mt-3">{P.length > 8 && <div className="mb-2"><Find value={q} onChange={setQ} hint="Должность" label="Поиск должности" /></div>}
        <ul className="m-0 grid list-none divide-y divide-rule p-0">{L.map((p) => { const own = S.posGrade[norm(p)] || '', by = own ? null : suggest({ pos: p }); return <li key={p} className="grid grid-cols-[1fr_minmax(150px,280px)] items-center gap-3 py-2 max-sm:grid-cols-1"><span>{p}</span><select aria-label={'Грейд: ' + p} disabled={!ed} value={own} onChange={(e) => bind(p, e.target.value)}><option value="">{by ? by.g.id + ' по правилам грейда' : 'не выбран'}</option>{S.grades.map((g) => <option key={g.id} value={g.id}>{g.id} {g.name}</option>)}</select></li>; })}</ul></div>}
    </section>
  );
}
export function Grades() {
  const [side, setSide] = useState<Grade | 'new' | null>(null), ed = can('grades');
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className={cx(note, 'max-w-[70ch] flex-1 basis-60')}>Грейд подсказывает, какая техника нужна по должности и задачам. Ориентир цены ничего не запрещает: выше него NavTech пишет обоснование, решают финансы.</p>{ed && <button type="button" className={btn.hot} onClick={() => setSide('new')}><Plus size={16} />Новый грейд</button>}</div>
      {!S.grades.length ? <div className={tblBox}><div className={empty}><p>Грейдов ещё нет.</p>{ed && <button type="button" onClick={() => saveGrades((x) => (x.length ? x : grades0()), 'Базовые грейды G1–G5 созданы')}>Создать базовые G1–G5</button>}</div></div> : <><PosGrades /><div className="grid gap-3">{S.grades.map((g) => (
        <article key={g.id} className={panel}><div className="flex items-start justify-between gap-3"><div><h2>{g.id} {g.name}</h2><p className={cx(note, 'mt-0.5')}>{g.note}</p></div>{ed && <button type="button" className={btn.icon} aria-label={'Изменить ' + g.id} onClick={() => setSide(g)}><Pencil size={16} /></button>}</div>
          <p className="mt-2 text-xs">{[...g.pos, ...g.dir, ...g.dept, ...g.needs].length ? <><span className="text-mute">Кому: </span>{[...g.pos, ...g.dir, ...g.dept, ...g.needs].join(', ')}</> : <span className="text-wait">Не указано, кому подходит: система не сможет его предложить</span>}</p>
          <ul className="m-0 mt-3 grid list-none gap-1.5 p-0">{g.items.map((i) => <li key={i.id} className="flex flex-wrap justify-between gap-x-4"><span><span className={i.extra ? 'text-mute' : 'font-medium'}>{i.type}</span> <span className="text-mute">{i.spec}{i.alt && '; замена: ' + i.alt}</span></span><span className="text-xs text-mute tabular-nums">{[i.price && 'до ' + sum(i.price, i.cur || S.org.cur), i.life && i.life + ' мес.'].filter(Boolean).join(' · ')}</span></li>)}</ul></article>))}</div></>}
      {side && <Drawer mid title={side === 'new' ? 'Новый грейд' : side.id + ' ' + side.name} onClose={() => setSide(null)}><GradeForm g={side === 'new' ? undefined : side} onClose={() => { typed.on = false; setSide(null); }} /></Drawer>}
    </section>
  );
}

function SupForm({ s, onClose }: { s?: Supplier; onClose: () => void }) {
  const ed = can('suppliers'), [f, setF] = useState(() => ({ name: s?.name || '', contact: s?.contact || '', phone: s?.phone || '', mail: s?.mail || '', inn: s?.inn || '', cats: (s?.cats || []).join(', '), pay: s?.pay || '', days: String(s?.days ?? ''), war: String(s?.war ?? ''), note: s?.note || '' })), h = supHistory(s?.name || '');
  const T = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  const put = async (off?: boolean) => { const o: Supplier = { ...(s || {}), id: s?.id || uid(), ...f, name: f.name.trim(), cats: split(f.cats), days: Number(f.days) || undefined, war: Number(f.war) || undefined, off: off ?? s?.off ?? false }; if ((await act((t) => saveSupplier(t, JSON.parse(JSON.stringify(o))), 'Поставщик сохранён')) !== undefined) { typed.on = false; onClose(); } };
  return (
    <div className="grid gap-5"><form onSubmit={(e) => { e.preventDefault(); put(); }}><fieldset disabled={!ed} className={formGrid}>
      <L t="Название" wide req><input required {...T('name')} /></L><L t="Контактное лицо"><input {...T('contact')} /></L><L t="Телефон"><input {...T('phone')} /></L><L t="Почта"><input type="email" {...T('mail')} /></L><L t="ИНН"><input {...T('inn')} /></L><L t="Что поставляет (через запятую)" wide><input {...T('cats')} /></L>
      <L t="Условия оплаты" wide><input {...T('pay')} /></L><L t="Обычный срок поставки, дн."><input type="number" min="0" {...T('days')} /></L><L t="Обычная гарантия, мес."><input type="number" min="0" {...T('war')} /></L><L t="Примечание" wide><textarea rows={2} {...T('note')} /></L>
      {ed && <div className={acts}><button type="submit" className={btn.hot}>Сохранить</button><button type="button" onClick={onClose}>Отмена</button>{s && <button type="button" className={cx(btn.quiet, 'ml-auto')} onClick={() => put(!s.off)}>{s.off ? 'Вернуть в список' : 'Больше не работаем'}</button>}{s && <Del col="suppliers" id={s.id} o={s} name={s.name} onDone={() => { typed.on = false; onClose(); }} />}</div>}
    </fieldset></form>
      {s && <section><h3 className="mb-2">История закупок</h3>{!h.n ? <p className="text-mute">Завершённых закупок ещё не было.</p> : <><p className="mb-2">Закупок: {h.n}{h.timed > 0 && ', в срок: ' + h.on + ' из ' + h.timed}{h.days > 0 && ', в среднем ' + h.days + ' дн.'}</p><table className={tbl}><thead><tr><th>Дата</th><th>Закупка</th><th>Что</th><th className="text-right!">Цена</th></tr></thead><tbody>{h.prices.slice(0, 30).map((p, i) => <tr key={i}><td>{fd(p.date)}</td><td><a href={'#p-' + p.id}>{p.no}</a></td><td>{p.what}</td><td className="text-right whitespace-nowrap tabular-nums">{sum(p.price, p.cur)}</td></tr>)}</tbody></table></>}</section>}
    </div>
  );
}
export function Suppliers() {
  const [q, setQ] = useState(''), [side, setSide] = useState<Supplier | 'new' | null>(null), all = Object.values(S.sups).sort((a, b) => Number(!!a.off) - Number(!!b.off) || a.name.localeCompare(b.name, 'ru')), rows = all.filter((s) => match(q, s.name, s.contact, s.cats.join(' ')));
  const loose = (S.dict.suppliers || []).filter((n) => !all.some((s) => s.name === n));
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><Find value={q} onChange={setQ} hint="Название, контакт, категория" label="Поиск поставщиков" />{can('suppliers') && <button type="button" className={btn.hot} onClick={() => setSide('new')}><Plus size={16} />Поставщик</button>}</div>
      {loose.length > 0 && can('suppliers') && <p className="mb-3 flex flex-wrap items-center gap-3 rounded-lg bg-soft px-4 py-2.5"><span className="flex-1">В прежнем справочнике есть ещё: {loose.join(', ')}</span><button type="button" onClick={async () => { for (const n of loose) if ((await act((t) => saveSupplier(t, { id: uid(), name: n, cats: [] }))) === undefined) break; }}>Перенести ({loose.length})</button></p>}
      <div className={tblBox}>{!all.length ? <p className={empty}>Поставщиков пока нет. Их можно добавить здесь или прямо в предложении.</p> : <table className={cx(tbl, stack)}><thead><tr><th>Поставщик</th><th>Контакт</th><th>Категории</th><th>Условия</th><th>Закупки</th></tr></thead><tbody>{rows.map((s) => { const h = supHistory(s.name); return <tr key={s.id} className={rowLink} onClick={() => setSide(s)}><td data-l="Поставщик"><button type="button" className="min-h-0! border-0 bg-transparent p-0 text-left hover:underline">{s.name}</button>{s.off && <span className={cx(tag.dim, 'ml-2')}>не работаем</span>}</td><td data-l="Контакт">{[s.contact, s.phone].filter(Boolean).join(', ')}</td><td data-l="Категории">{s.cats.join(', ')}</td><td data-l="Условия">{[s.pay, s.days && s.days + ' дн.', s.war && 'гарантия ' + s.war + ' мес.'].filter(Boolean).join(', ')}</td><td className="tabular-nums" data-l="Закупки">{h.n || ''}</td></tr>; })}{!rows.length && <tr><td colSpan={5} className="text-mute">Ничего не найдено.</td></tr>}</tbody></table>}</div>
      {side && <Drawer mid title={side === 'new' ? 'Новый поставщик' : side.name} onClose={() => setSide(null)}><SupForm s={side === 'new' ? undefined : side} onClose={() => { typed.on = false; setSide(null); }} /></Drawer>}
    </section>
  );
}

export function Rates() {
  const [f, setF] = useState({ from: S.org.cur === 'USD' ? 'EUR' : 'USD', to: S.org.cur, rate: '', date: today(), src: '' }), T = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  const R = Object.values(S.rates).sort((a, b) => (a.date === b.date ? ((a.at || '') < (b.at || '') ? 1 : -1) : a.date < b.date ? 1 : -1)), opts = [...new Set([S.org.cur, ...CURS])].map((c) => <option key={c}>{c}</option>), now = CURS.filter((c) => c !== S.org.cur).map((c) => [c, rateFor(c, S.org.cur)] as const).filter(([, r]) => r);
  return (
    <section className="grid gap-4">
      {(can('buy') || can('approve')) && <form className={panel} onSubmit={async (e) => { e.preventDefault(); if ((await act((t) => addRate(t, { ...f, rate: Number(f.rate) }), 'Курс добавлен')) !== undefined) setF({ ...f, rate: '' }); }}>
        <p className={cx(note, 'mb-3')}>Курс вносится вручную, например по данным Национального банка. Прежние курсы не меняются: в каждой закупке остаётся тот, по которому её утвердили.</p>
        <div className="flex flex-wrap items-end gap-2"><label className="w-24"><span className="mb-1 block text-xs font-medium text-mute">1 единица</span><select {...T('from')}>{opts}</select></label><label className="w-32"><span className="mb-1 block text-xs font-medium text-mute">стоит<Star /></span><input required type="number" min="0" step="any" {...T('rate')} /></label><label className="w-24"><span className="mb-1 block text-xs font-medium text-mute">в валюте</span><select {...T('to')}>{opts}</select></label><label className="w-40"><span className="mb-1 block text-xs font-medium text-mute">На дату<Star /></span><input required type="date" {...T('date')} /></label><label className="flex-1 basis-40"><span className="mb-1 block text-xs font-medium text-mute">Источник</span><input {...T('src')} /></label><button type="submit" className={btn.hot}>Добавить курс</button></div>
      </form>}
      {now.length > 0 && <p>Сейчас действуют: {now.map(([c, r]) => '1 ' + c + ' = ' + money(r!.rate) + ' ' + S.org.cur).join(', ')}</p>}
      <div className={tblBox}>{!R.length ? <p className={empty}>Курсов ещё нет. Они нужны, когда предложение в одной валюте, а бюджет в другой.</p> : <table className={cx(tbl, stack)}><thead><tr><th>Дата</th><th>Курс</th><th>Источник</th><th>Кто внёс</th>{mayDelete() && <th />}</tr></thead><tbody>{R.map((r) => <tr key={r.id}><td data-l="Дата">{fd(r.date)}</td><td className="tabular-nums" data-l="Курс">1 {r.from} = {r.rate} {r.to}</td><td data-l="Источник">{r.src}</td><td data-l="Кто внёс">{r.made?.by || r.by}</td>{mayDelete() && <td className="text-right" data-l=""><Del icon col="rates" id={r.id} o={r} name={'1 ' + r.from + ' = ' + r.rate + ' ' + r.to + ', ' + fd(r.date)} /></td>}</tr>)}</tbody></table>}</div>
    </section>
  );
}
