// Staff: who has what (by the holder in the register). A row opens the person: equipment, handing out, return, details.
import { useState } from 'react';
import { ClipboardPaste, PackageCheck, Plus, Undo2 } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { savePerson } from '../lib/ops';
import { freeAssets, holds, isOpen, rno, staffReqs } from '../lib/logic';
import { personGrade } from '../lib/grades';
import { can, scope } from '../lib/roles';
import { fd, match, nk, pad, uid } from '../lib/util';
import { aName, OUT, USE, type Person } from '../lib/model';
import { AssetTag, Chips, Confirm, Drawer, Find, Inv, Loading, NowTag, Star, Tabs, tag, typed } from './bits';
import { newRequest } from './ReqForm';
import { Combo } from './Combo';
import { Handover } from './Handover';
import { openMove } from './MoveDialog';
import { actions, acts, btn, cx, empty, formGrid, head, lbl, note, panel as card, rowLink, stack, tbl, tblBox } from '../ui';

type F = 'all' | 'with' | 'order' | 'without' | 'noname';
let savedF: F = 'all', savedQ = '', personN = 0, opened: string | null = null;
/** Open one person (used by the quick search). */
export function showPerson(id: string) { savedQ = ''; savedF = 'all'; opened = id; personN++; }
export const personKey = () => personN;

function parseTsv(t: string) {
  const rows: string[][] = []; let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((x) => x.replace(/\s+/g, ' ').trim()));
}
const toIso = (x: string) => { const m = String(x || '').match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/); return m ? m[3] + '-' + pad(m[2]) + '-' + pad(m[1]) : /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : ''; };
const byNo = (n?: string) => (n ? Object.values(S.staff).find((p) => String(p.n || '') === n) : undefined);
const keyFor = (o: Partial<Person>) => { const own = 's' + String(o.n || '').replace(/[^0-9A-Za-z]/g, ''); return byNo(o.n)?.id || (o.n && !S.staff[own] ? own : 's' + uid()); };
/** A corrected name must not cut the person off from their equipment and open requests. */
const linksOf = (was: string) => ({ assets: holds(was).map((a) => a.id), reqs: staffReqs({ name: was }).filter((r) => isOpen(r) || r.status === 'В эксплуатации').map((r) => r.id) });
const EMPTY = { n: '', hired: '', name: '', pos: '', posTj: '', dept: '', dir: '', mail: '' };
const active = (p: Person) => staffReqs(p).filter(isOpen);
const kind = (p: Person): F => (!p.name ? 'noname' : holds(p.name).length ? 'with' : active(p).length ? 'order' : 'without');
const createReq = (p: Person) => newRequest(p);

function PersonForm({ p, onClose }: { p?: Person; onClose: () => void }) {
  const [form, setForm] = useState({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (p as any)?.[k] || ''])) });
  const F = (k: keyof typeof EMPTY) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }) });
  const has = holds(p?.name).length, ed = can('staff'), [busy, setBusy] = useState(false);
  const submit = async () => {
    const o = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v).trim()])) as Partial<Person>;
    if (!o.name && !o.pos) { toast('Укажите ФИО или должность'); return; }
    const same = byNo(o.n);
    if (same && same.id !== p?.id) { toast('№ ' + o.n + ' уже занят: ' + (same.name || same.pos), 6000); return; }
    const twin = o.name && Object.values(S.staff).find((z) => z.id !== p?.id && z.name && nk(z.name) === nk(o.name));
    if (twin) { toast('Такой сотрудник уже есть: ' + twin.name + (twin.n ? ', № ' + twin.n : ''), 6000); return; }
    const fix = p?.name && o.name && (p.name !== o.name || (p.mail || '') !== (o.mail || '').toLowerCase()) ? linksOf(p.name) : undefined, n = fix ? fix.assets.length + fix.reqs.length : 0;
    setBusy(true); const x = await act((t) => savePerson(t, p?.id || keyFor(o), o, n ? fix : undefined), n ? 'Сохранено, исправлено и в связанных карточках: ' + n : 'Сохранено'); setBusy(false);
    if (x !== undefined) onClose();
  };
  return (
    <form className={cx(p && card, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <label className="col-span-full"><span className={lbl}>Ф.И.О. или должность<Star /></span><input autoFocus={!p} {...F('name')} /></label>
      <label><span className={lbl}>Должность</span><Combo list="dl-pos" value={form.pos} onChange={(v) => setForm({ ...form, pos: v })} /></label>
      <label><span className={lbl}>Подразделение</span><Combo list="dl-depts" value={form.dept} onChange={(v) => setForm({ ...form, dept: v })} /></label>
      <label><span className={lbl}>Направление</span><Combo list="dl-dirs" value={form.dir} onChange={(v) => setForm({ ...form, dir: v })} /></label>
      <label><span className={lbl}>Почта (для входа в систему)</span><input type="email" {...F('mail')} /></label>
      <label className="col-span-full"><span className={lbl}>Вазифа (тоҷикӣ)</span><input {...F('posTj')} /></label>
      <label><span className={lbl}>№ по штату</span><input inputMode="numeric" {...F('n')} /></label>
      <label><span className={lbl}>Дата приёма</span><input type="date" {...F('hired')} /></label>
      <div className={acts}>
        <button type="submit" className={btn.hot} disabled={busy}>{p ? 'Сохранить' : 'Добавить'}</button>
        <button type="button" onClick={onClose}>Отмена</button>
        {p && ed && <Confirm className={cx(btn.warn, 'ml-auto')} ask={'Удалить из списка: ' + (p.name || p.pos) + '?'} text={has ? 'За сотрудником числится оборудование: ' + has + ' ед. Сначала примите его на склад.' : 'Заявки и история оборудования останутся.'} ok="Удалить из списка" onConfirm={async () => { if ((await act(async (t) => { t.del('staff', p.id); t.note('Сотрудники', 'Удалён из списка: ' + (p.name || p.pos)); }, 'Удалено из списка')) !== undefined) onClose(); }}>Удалить из списка</Confirm>}
      </div>
    </form>
  );
}

function PersonCard({ p, start, onClose }: { p: Person; start?: 'issue'; onClose: () => void }) {
  const ed = can('staff'), hand = can('stock'), g = personGrade(p), [view, setView] = useState<'eq' | 'data' | 'issue' | 'back'>(p.name || !ed ? start || 'eq' : 'data');
  const A = holds(p.name), R = staffReqs(p).sort((a, b) => b.year - a.year || b.no - a.no);
  const past = Object.values(S.assets).filter((a) => !A.includes(a) && a.hist?.some((h) => nk(h.emp || h.from?.holder || '') === nk(p.name)));
  if (view === 'issue' || view === 'back') return <Handover person={{ name: p.name!, pos: p.pos }} back={view === 'back'} onBack={() => setView('eq')} />;
  return (
    <>
      {ed && p.name && <Tabs label="Сотрудник" value={view} onPick={(k) => setView(k)} list={[['eq', 'Оборудование'], ['data', 'Данные']]} />}
      {view === 'data' ? <PersonForm p={p} onClose={onClose} /> : (
        <div className="grid gap-4">
          <section className={card}>
            <h3 className="mb-3">Сейчас числится{A.length > 0 && ': ' + A.length}</h3>{g && <p className={cx(note, 'mb-3')}>Рекомендуемый грейд: {g.id} {g.name}</p>}
            {A.length ? <ul className="m-0 grid list-none gap-2 p-0">{A.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1"><Inv>{a.inv}</Inv><span className="flex-1 basis-40">{aName(a)}<span className={cx(note, 'block')}>S/N {a.sn || 'нет'}{a.since && ' · с ' + fd(a.since)}</span></span><AssetTag a={a} /><button type="button" className={btn.quiet} onClick={() => openMove(a.id)}>Открыть</button></li>)}</ul> : <p className="text-mute">Оборудования нет.</p>}
            {(hand || can('req.create')) && <div className={cx(acts, 'mt-4')}>
              {hand && <><button type="button" className={A.length ? undefined : btn.hot} onClick={() => setView('issue')}><PackageCheck size={16} />Выдать со склада</button>
              {A.length > 0 && <button type="button" onClick={() => setView('back')}><Undo2 size={16} />Принять на склад</button>}</>}
              {can('req.create') && <button type="button" onClick={() => createReq(p)}><Plus size={16} />Новая заявка</button>}
            </div>}
          </section>
          {R.length > 0 && <section className={card}><h3 className="mb-2">Заявки</h3><ul className="m-0 grid list-none gap-1.5 p-0">{R.map((r) => <li key={r.id}><a href={'#z-' + r.id}>{rno(r)}</a> <NowTag r={r} /></li>)}</ul></section>}
          {past.length > 0 && <section className={card}><h3 className="mb-2">Пользовался раньше</h3><ul className="m-0 grid list-none gap-1.5 p-0">{past.map((a) => <li key={a.id}><button type="button" className={btn.link} onClick={() => openMove(a.id)}>{a.inv}</button> <span className="text-mute">{aName(a)}</span></li>)}</ul></section>}
        </div>
      )}
    </>
  );
}

type Side = { id: string; issue?: boolean } | 'new' | 'paste' | null;

export function Staff() {
  const [q, setQ] = useState(savedQ);
  const [f, setFRaw] = useState<F>(savedF);
  const [side, setSide] = useState<Side>(() => { const id = opened; opened = null; return id ? { id } : null; });
  const [paste, setPaste] = useState('');
  const L = Object.values(S.staff).sort((a, b) => (Number(a.n) || 9999) - (Number(b.n) || 9999)), ed = can('staff'), hand = can('stock'), free = freeAssets().length, [busy, setBusy] = useState(false);
  const setF = (v: F) => { savedF = v; setFRaw(v); };
  const cnt = (k: F) => L.filter((p) => kind(p) === k).length;
  const rows = L.filter((p) => (f === 'all' || kind(p) === f) && match(q, p.n, p.name, p.pos, p.posTj, p.dept));
  const who = side && typeof side === 'object' ? S.staff[side.id] : undefined, close = () => { typed.on = false; setSide(null); };

  const load = async () => {
    const L: [string, Partial<Person>, ReturnType<typeof linksOf> | undefined][] = [];
    for (const c of parseTsv(paste)) {
      if (c.length < 4 || !/^\d+$/.test(c[0])) continue;
      const five = c.length >= 5, name = five ? c[3] : c[2], was = byNo(c[0]), o = { n: c[0], pos: c[1], posTj: five ? c[2] : '', name, hired: toIso(five ? c[4] : c[3]) };
      const fix = was?.name && name && nk(was.name) === nk(name) && was.name !== name ? linksOf(was.name) : undefined; L.push([keyFor(o), o, fix && fix.assets.length + fix.reqs.length ? fix : undefined]);
    }
    if (!L.length) { toast('Не нашёл строк: первый столбец должен быть номером'); return; }
    setBusy(true); let n = 0; for (const [id, o, fix] of L) { if ((await act((t) => savePerson(t, id, o, fix))) === undefined) break; n++; } setBusy(false);
    toast('Загружено строк: ' + n + ' из ' + L.length, 5000); if (n === L.length) { setPaste(''); close(); }
  };

  return (
    <>
      <div className={head}>
        <h1>Сотрудники</h1>
        <div className={actions}>
          {L.length > 0 && <Find value={q} onChange={(v) => { savedQ = v; setQ(v); }} hint="ФИО, должность, №" label="Поиск сотрудников" />}
          {ed && S.ready && <>
            <button type="button" onClick={() => setSide('paste')}><ClipboardPaste size={16} />Вставить из Excel</button>
            <button type="button" className={btn.hot} onClick={() => setSide('new')}><Plus size={18} />Добавить сотрудника</button>
          </>}
        </div>
      </div>
      {!S.ready ? <Loading /> : !L.length ? <div className={tblBox}><p className={empty}>{scope() === 'dept' ? 'В списке нет сотрудников вашего подразделения.' : 'Список пуст. Вставьте строки штатного расписания из Excel или добавьте сотрудника вручную.'}</p></div> : (
        <>
          <div className="mb-3">
            <Chips label="Фильтр сотрудников" value={f} onPick={setF} list={[['all', 'Все', L.length], ['without', 'Без оборудования', cnt('without'), 'wait'], ['order', 'Ждут по заявке', cnt('order')], ['with', 'С оборудованием', cnt('with')], ['noname', 'Без ФИО', cnt('noname')]]} />
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack)}>
              <thead><tr><th>№</th><th>Ф.И.О.</th><th>Должность</th><th>Дата приёма</th><th>Оборудование</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const A = holds(p.name), R = active(p);
                  return (
                    <tr key={p.id} className={rowLink} onClick={(e) => { if (!(e.target as HTMLElement).closest('a,button')) setSide({ id: p.id }); }}>
                      <td className="w-12 text-mute tabular-nums" data-l="№">{p.n}</td>
                      <td data-l="Ф.И.О."><button type="button" className="min-h-0! justify-start rounded-sm border-0 bg-transparent p-0 text-left hover:bg-transparent hover:underline" title="Открыть карточку" onClick={() => setSide({ id: p.id })}>{p.name || <span className={tag.wait}>ФИО не указано</span>}</button></td>
                      <td data-l="Должность"><span>{p.pos}{(p.dept || p.posTj) && <span className={cx(note, 'block')}>{[p.dept, p.posTj].filter(Boolean).join(' · ')}</span>}</span></td>
                      <td className="whitespace-nowrap" data-l="Дата приёма">{fd(p.hired)}</td>
                      <td data-l="Оборудование">
                        <span className="grid gap-1 max-sm:justify-items-end">
                          {A.map((a) => <span key={a.id} className="flex flex-wrap items-center gap-1.5"><button type="button" className="min-h-0! rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + a.inv} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv></button>{aName(a)} {![OUT, USE].includes(a.status) && <AssetTag a={a} />}</span>)}
                          {R.map((r) => <span key={r.id} className={note}>заявка <a href={'#z-' + r.id}>{rno(r)}</a> <NowTag r={r} /></span>)}
                          {!A.length && !R.length && p.name && (hand || can('req.create')
                            ? <span className="-my-1.5 -ml-2 flex flex-wrap max-sm:justify-end">{hand && free > 0 && <button type="button" className={cx(btn.quiet, 'min-h-8 px-2')} onClick={() => setSide({ id: p.id, issue: true })}><PackageCheck size={16} />Выдать со склада</button>}{can('req.create') && <button type="button" className={cx(btn.quiet, 'min-h-8 px-2')} onClick={() => createReq(p)}><Plus size={16} />Создать заявку</button>}</span>
                            : <span className="text-mute">нет</span>)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={5} className="text-mute">{q ? 'По запросу «' + q + '» ничего не найдено.' : 'В этом разделе никого нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {who && <Drawer key={who.id} mid title={who.name || 'ФИО не указано'} sub={[who.pos, who.dept, who.hired && 'принят(а) ' + fd(who.hired)].filter(Boolean).join(' · ')} onClose={close}><PersonCard p={who} start={(side as { issue?: boolean }).issue ? 'issue' : undefined} onClose={close} /></Drawer>}
      {side === 'new' && <Drawer title="Новый сотрудник" onClose={close}><PersonForm onClose={close} /></Drawer>}
      {side === 'paste' && (
        <Drawer title="Вставить из Excel" onClose={close}>
          <p className="mb-3">Скопируйте из штатного расписания строки со столбцами №, Должность, Вазифа, Ф.И.О., Дата приёма и вставьте сюда. Строки с тем же № обновятся.</p>
          <textarea rows={12} aria-label="Строки из Excel" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="mt-3 flex gap-2"><button type="button" className={btn.hot} disabled={!paste.trim() || busy} onClick={load}>Загрузить строки</button><button type="button" onClick={close}>Отмена</button></div>
        </Drawer>
      )}
    </>
  );
}
