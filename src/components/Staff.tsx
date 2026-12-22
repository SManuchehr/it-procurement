// Staff list: who has equipment (matched to requests by name), manual edit, paste from Excel.
import { useState } from 'react';
import { S, del, put, toast } from '../lib/store';
import { newReq, reqAssets, rno, stageShort, staffReqs } from '../lib/logic';
import { fd, pad, today, uid } from '../lib/util';
import { aName, type Person } from '../lib/model';
import { Confirm, Figs, tag } from './bits';
import { Combo } from './Combo';
import { go } from './nav';
import { acts, btn, cx, empty, emptyText, formGrid, head, headText, lbl, note, panel, stack, tbl, toolField, tools, work } from '../ui';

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
  const [edit, setEdit] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [paste, setPaste] = useState('');
  const L = Object.values(S.staff).sort((a, b) => (Number(a.n) || 9999) - (Number(b.n) || 9999)), q = q0.toLowerCase();
  const rows = L.filter((p) => !q || [p.n, p.name, p.pos, p.posTj].join(' ').toLowerCase().includes(q));
  const eq = L.filter((p) => p.name && staffReqs(p).length).length, noname = L.filter((p) => !p.name).length, without = L.length - eq - noname;

  const startEdit = (id: string | null) => {
    setEdit(id);
    const e = (id && S.staff[id]) || {};
    setForm({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, (e as any)[k] || ''])) });
    if (id) setTimeout(() => document.getElementById('s_name')?.focus(), 0);
  };
  const submit = () => {
    const o = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, String(v).trim()])) as Partial<Person>;
    if (!o.name && !o.pos) { toast('Укажите ФИО или должность'); return; }
    if (edit && S.staff[edit] && 's' + o.n !== edit) del('staff', edit);
    savePerson(o); startEdit(null); toast('Сохранено');
  };
  const load = () => {
    let n = 0;
    for (const c of parseTsv(paste)) {
      if (c.length < 4 || !/^\d+$/.test(c[0])) continue;
      const five = c.length >= 5;
      savePerson({ n: c[0], pos: c[1], posTj: five ? c[2] : '', name: five ? c[3] : c[2], hired: toIso(five ? c[4] : c[3]) }); n++;
    }
    toast(n ? 'Загружено строк: ' + n : 'Не нашёл строк: первый столбец должен быть номером');
  };
  const createReq = (p: Person) => {
    const r = newReq({ date: today(), due: '', dept: '', head: '', emp: p.name, pos: p.pos, kind: 'Новый сотрудник', need: [], why: p.hired ? 'Принят(а) на работу ' + fd(p.hired) : '' }, 'Создана из списка сотрудников');
    put('requests', r.id, r); go('z-' + r.id);
  };
  const F = (k: keyof typeof EMPTY) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <>
      <div className={head}>
        <div className={headText}><h1>Сотрудники</h1><p className={note}>Штатное расписание. Оборудование подтягивается из заявок по фамилии и имени; таджикские буквы (ғ, ҳ, ҷ, ӯ, ӣ, қ) сравниваются с русскими.</p></div>
        <Figs list={[[L.length, 'в штатном расписании'], [eq, 'с заявкой на оборудование'], [without, 'без оборудования', without > 0], [noname, 'строк без ФИО']]} />
      </div>
      <section className={panel}>
        <div className={tools}><input type="search" className={toolField} placeholder="Поиск: ФИО, должность, №" value={q0} onChange={(e) => { savedQ = e.target.value; setQ(e.target.value); }} aria-label="Поиск сотрудников" /></div>
        {!L.length ? <div className={empty}><p className={emptyText}>Список пуст. Вставьте строки из Excel ниже или добавьте сотрудника вручную.</p></div> : (
          <div className="overflow-x-auto">
            <table className={cx(tbl, stack)}>
              <thead><tr><th>№</th><th>Должность</th><th>Ф.И.О.</th><th>Дата приёма</th><th>Оборудование</th><th /></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const R = staffReqs(p);
                  return (
                    <tr key={p.id}>
                      <td className="whitespace-nowrap" data-l="№">{p.n}</td>
                      <td data-l="Должность">{p.pos}{p.posTj && <><br /><small className={note}>{p.posTj}</small></>}</td>
                      <td data-l="Ф.И.О.">{p.name || <span className={tag.red}>ФИО не указано</span>}</td>
                      <td className="whitespace-nowrap" data-l="Дата приёма">{fd(p.hired)}</td>
                      <td data-l="Оборудование">
                        {R.length ? R.map((r) => (
                          <div key={r.id}>
                            <a href={'#z-' + r.id}>№ {rno(r)}</a> — {r.status === 'В работе' ? 'этап ' + r.stage + '. ' + stageShort(r) : r.status}
                            {reqAssets(r).map((a) => <span key={a.id}><br /><small><b>{a.inv}</b> {aName(a)} <span className={a.status === 'Выдан' ? tag.ok : tag.plain}>{a.status}</span></small></span>)}
                          </div>
                        )) : p.name ? <span className={note}>нет</span> : null}
                      </td>
                      <td data-l="">
                        <span className="flex flex-wrap gap-1.5">
                          {p.name && !R.length && <button type="button" className={btn.hot} onClick={() => createReq(p)}>Создать заявку</button>}
                          <button type="button" className={btn.ghost} onClick={() => startEdit(p.id)}>Изменить</button>
                        </span>
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6}>Ничего не найдено</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div className={cx(work, 'mt-4')}>
        <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <h2 className="col-span-full">{edit ? 'Изменить сотрудника' : 'Добавить сотрудника'}</h2>
          <label><span className={lbl}>№ по штату</span><input inputMode="numeric" {...F('n')} /></label>
          <label><span className={lbl}>Дата приёма</span><input type="date" {...F('hired')} /></label>
          <label className="col-span-full"><span className={lbl}>Ф.И.О.</span><input id="s_name" {...F('name')} /></label>
          <label><span className={lbl}>Должность</span><Combo list="dl-pos" value={form.pos} onChange={(v) => setForm({ ...form, pos: v })} /></label>
          <label><span className={lbl}>Вазифа (тоҷикӣ)</span><input {...F('posTj')} /></label>
          <div className={cx(acts, 'mt-1.5')}>
            <button type="submit">{edit ? 'Сохранить' : 'Добавить'}</button>
            {edit && <>
              <button type="button" className={btn.ghost} onClick={() => startEdit(null)}>Отмена</button>
              <Confirm className={btn.warn} ask="Точно удалить?" onConfirm={() => { del('staff', edit); startEdit(null); toast('Удалено из списка'); }}>Удалить из списка</Confirm>
            </>}
          </div>
        </form>
        <section className={panel}>
          <h2>Вставить из Excel</h2>
          <p className={note}>Выделите в штатном расписании строки со столбцами №, Должность, Вазифа, Ф.И.О., Дата приёма, скопируйте и вставьте сюда. Строки с тем же № обновятся.</p>
          <textarea rows={7} aria-label="Строки из Excel" className="mt-2.5" value={paste} onChange={(e) => setPaste(e.target.value)} />
          <div className="mt-1.5 flex flex-wrap gap-2.5 pt-2.5"><button type="button" onClick={load}>Загрузить строки</button></div>
        </section>
      </div>
    </>
  );
}
