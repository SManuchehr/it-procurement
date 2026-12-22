// Staff list: who has equipment (matched to requests by name); add, edit and paste from Excel open in a side panel.
import { useState } from 'react';
import { ClipboardPaste, Plus, Search as Loupe } from 'lucide-react';
import { S, del, put, toast } from '../lib/store';
import { newReq, reqAssets, rno, stageShort, staffReqs } from '../lib/logic';
import { fd, norm, pad, today, uid } from '../lib/util';
import { aName, type Person } from '../lib/model';
import { AssetTag, Chips, Confirm, Drawer, Inv, tag } from './bits';
import { Combo } from './Combo';
import { openMove } from './MoveDialog';
import { canEdit, go } from './nav';
import { actions, acts, btn, cx, empty, formGrid, head, lbl, note, rowLink, stack, tbl, tblBox, toolField } from '../ui';

type F = 'all' | 'with' | 'without' | 'noname';
let savedF: F = 'all', personN = 0;
/** Open the list filtered to one person (used by the quick search). */
export function showPerson(name: string) { savedQ = name; savedF = 'all'; personN++; }
export const personKey = () => personN;
let savedQ = '';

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
function savePerson(o: Partial<Person>) {
  const id = o.n ? 's' + String(o.n).replace(/[^0-9A-Za-z]/g, '') : o.id || 's' + uid();
  put('staff', id, Object.assign({}, S.staff[id] || {}, o, { id }));
}
const EMPTY = { n: '', hired: '', name: '', pos: '', posTj: '' };

export function Staff() {
  const [q0, setQ] = useState(savedQ);
  const [f, setFRaw] = useState<F>(savedF);
  const [panel, setPanel] = useState<'form' | 'paste' | null>(null);
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [paste, setPaste] = useState('');
  const L = Object.values(S.staff).sort((a, b) => (Number(a.n) || 9999) - (Number(b.n) || 9999)), q = norm(q0), ed = canEdit();
  const setF = (v: F) => { savedF = v; setFRaw(v); };
  const kind = (p: Person): F => (!p.name ? 'noname' : staffReqs(p).length ? 'with' : 'without');
  const cnt = (k: F) => L.filter((p) => kind(p) === k).length;
  const rows = L.filter((p) => (f === 'all' || kind(p) === f) && (!q || norm([p.n, p.name, p.pos, p.posTj].join(' ')).includes(q)));

  const startEdit = (id: string | null) => {
    setEdit(id);
    const e = (id && S.staff[id]) || {};
    setForm({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (e as any)[k] || ''])) });
    setPanel('form');
    setTimeout(() => document.getElementById('s_name')?.focus(), 30);
  };
  const submit = () => {
    const o = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v).trim()])) as Partial<Person>;
    if (!o.name && !o.pos) { toast('Укажите ФИО или должность'); return; }
    if (edit && S.staff[edit] && 's' + o.n !== edit) del('staff', edit);
    savePerson(o); setPanel(null); toast('Сохранено');
  };
  const load = () => {
    let n = 0;
    for (const c of parseTsv(paste)) {
      if (c.length < 4 || !/^\d+$/.test(c[0])) continue;
      const five = c.length >= 5;
      savePerson({ n: c[0], pos: c[1], posTj: five ? c[2] : '', name: five ? c[3] : c[2], hired: toIso(five ? c[4] : c[3]) }); n++;
    }
    toast(n ? 'Загружено строк: ' + n : 'Не нашёл строк: первый столбец должен быть номером');
    if (n) { setPaste(''); setPanel(null); }
  };
  const createReq = (p: Person) => {
    const r = newReq({ date: today(), due: '', dept: '', head: '', emp: p.name, pos: p.pos, kind: 'Новый сотрудник', need: [], why: p.hired ? 'Принят(а) на работу ' + fd(p.hired) : '' }, 'Создана из списка сотрудников');
    put('requests', r.id, r); go('z-' + r.id);
  };
  const F = (k: keyof typeof EMPTY) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <>
      <div className={head}>
        <h1>Сотрудники</h1>
        <div className={actions}>
          {L.length > 0 && <label className={cx('relative', toolField)}><Loupe size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-mute" /><input type="search" className="pl-9" placeholder="ФИО, должность, №" value={q0} onChange={(e) => { savedQ = e.target.value; setQ(e.target.value); }} aria-label="Поиск сотрудников" /></label>}
          {ed && <>
          <button type="button" onClick={() => setPanel('paste')}><ClipboardPaste size={16} />Вставить из Excel</button>
          <button type="button" className={btn.hot} onClick={() => startEdit(null)}><Plus size={18} />Добавить сотрудника</button>
          </>}
        </div>
      </div>
      {!L.length ? <div className={tblBox}><p className={empty}>Список пуст. Вставьте строки штатного расписания из Excel или добавьте сотрудника вручную.</p></div> : (
        <>
          <div className="mb-3">
            <Chips label="Фильтр сотрудников" value={f} onPick={setF} list={[['all', 'Все', L.length], ['without', 'Без оборудования', cnt('without'), 'wait'], ['with', 'С заявкой', cnt('with')], ['noname', 'Без ФИО', cnt('noname')]]} />
          </div>
          <div className={tblBox}>
            <table className={cx(tbl, stack)}>
              <thead><tr><th>№</th><th>Ф.И.О.</th><th>Должность</th><th>Дата приёма</th><th>Оборудование</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const R = staffReqs(p);
                  return (
                    <tr key={p.id} className={ed ? rowLink : undefined} onClick={(e) => { if (ed && !(e.target as HTMLElement).closest('a,button')) startEdit(p.id); }}>
                      <td className="w-12 text-mute tabular-nums" data-l="№">{p.n}</td>
                      <td data-l="Ф.И.О.">{ed ? <button type="button" className="min-h-0! justify-start rounded-sm border-0 bg-transparent p-0 text-left hover:bg-transparent hover:underline" title="Изменить" onClick={() => startEdit(p.id)}>{p.name || <span className={tag.wait}>ФИО не указано</span>}</button> : p.name}</td>
                      <td data-l="Должность"><span>{p.pos}{p.posTj && <span className={cx(note, 'block')}>{p.posTj}</span>}</span></td>
                      <td className="whitespace-nowrap" data-l="Дата приёма">{fd(p.hired)}</td>
                      <td data-l="Оборудование">
                        {R.length ? <span className="grid gap-2 max-sm:justify-items-end">{R.map((r) => {
                          const A = reqAssets(r);
                          return (
                            <span key={r.id} className="grid gap-1 max-sm:justify-items-end">
                              {A.map((a) => <span key={a.id} className="flex flex-wrap items-center gap-1.5"><button type="button" className="min-h-0! rounded-[5px] border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + a.inv} onClick={() => openMove(a.id)}><Inv>{a.inv}</Inv></button>{aName(a)} <AssetTag a={a} /></span>)}
                              <span className={note}>заявка <a href={'#z-' + r.id}>{rno(r)}</a>, {r.status === 'В работе' ? 'этап ' + r.stage + ': ' + stageShort(r).toLowerCase() : r.status.toLowerCase()}</span>
                            </span>
                          );
                        })}</span> : p.name ? (ed ? <button type="button" className={cx(btn.quiet, '-my-1.5 -ml-2 min-h-8 px-2')} onClick={() => createReq(p)}><Plus size={16} />Создать заявку</button> : <span className="text-mute">нет</span>) : null}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={5} className="text-mute">{q ? 'По запросу «' + q0 + '» ничего не найдено.' : 'В этом разделе никого нет.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {panel === 'form' && (
        <Drawer title={edit ? 'Изменить сотрудника' : 'Новый сотрудник'} onClose={() => setPanel(null)}>
          <form className={formGrid} onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <label className="col-span-full"><span className={lbl}>Ф.И.О.</span><input id="s_name" {...F('name')} /></label>
            <label><span className={lbl}>Должность</span><Combo list="dl-pos" value={form.pos} onChange={(v) => setForm({ ...form, pos: v })} /></label>
            <label><span className={lbl}>Вазифа (тоҷикӣ)</span><input {...F('posTj')} /></label>
            <label><span className={lbl}>№ по штату</span><input inputMode="numeric" {...F('n')} /></label>
            <label><span className={lbl}>Дата приёма</span><input type="date" {...F('hired')} /></label>
            <div className={acts}>
              <button type="submit" className={btn.hot}>{edit ? 'Сохранить' : 'Добавить'}</button>
              <button type="button" onClick={() => setPanel(null)}>Отмена</button>
              {edit && <Confirm className={cx(btn.warn, 'ml-auto')} ask="Точно удалить?" onConfirm={() => { del('staff', edit); setPanel(null); toast('Удалено из списка'); }}>Удалить из списка</Confirm>}
            </div>
            <p className={cx(note, 'col-span-full')}>Оборудование находится по фамилии и имени из заявок. Таджикские буквы (ғ, ҳ, ҷ, ӯ, ӣ, қ) сравниваются с русскими.</p>
          </form>
        </Drawer>
      )}
      {panel === 'paste' && (
        <Drawer title="Вставить из Excel" onClose={() => setPanel(null)}>
          <p className="mb-3">Скопируйте из штатного расписания строки со столбцами №, Должность, Вазифа, Ф.И.О., Дата приёма и вставьте сюда. Строки с тем же № обновятся.</p>
          <textarea rows={12} aria-label="Строки из Excel" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="mt-3 flex gap-2"><button type="button" className={btn.hot} disabled={!paste.trim()} onClick={load}>Загрузить строки</button><button type="button" onClick={() => setPanel(null)}>Отмена</button></div>
        </Drawer>
      )}
    </>
  );
}
