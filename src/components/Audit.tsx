// The audit log: who did what and when, with the values before and after. Nobody can change it, so there are no buttons for that.
import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { olderJournal, S, toast } from '../lib/store';
import { KINDS, modsOf, MODS, type Change } from '../lib/audit';
import { roles } from '../lib/roles';
import type { Journal } from '../lib/model';
import { match } from '../lib/util';
import { Drawer, Find, Loading, tag } from './bits';
import { Days } from './Trash';
import { btn, cx, empty, head, note, rowLink, stack, tbl, tblBox, tools } from '../ui';

export const when = (at: string, sec?: boolean) => (at ? new Date(at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: sec ? 'medium' : 'short' }) : '');
/** The time set by the server; lines loaded from a copy keep the time written at that moment. */
const timeOf = (j: Journal): string => j.ts?.toDate?.().toISOString() || j.at;
const day = (iso: string) => { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

export const Facts = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="m-0 grid grid-cols-[220px_1fr] max-sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-4 gap-y-1.5 rounded-xl border border-rule bg-card px-4 py-3 [&_dd]:m-0 [&_dd]:wrap-anywhere [&_dt]:text-mute">{rows.filter(([, v]) => v || v === 0).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
/** One filter of a list; the first line switches it off. */
export const Pick = ({ label, value, onPick, list }: { label: string; value: string; onPick: (v: string) => void; list: (string | [string, string])[] }) => <select className="w-auto max-w-[220px]" aria-label={label} value={value} onChange={(e) => onPick(e.target.value)}><option value="">{label}: все</option>{list.map((z) => { const [k, l] = Array.isArray(z) ? z : [z, z]; return <option key={k} value={k}>{l}</option>; })}</select>;

function Values({ c }: { c: Change }) {
  const K = [...new Set([...Object.keys(c.b), ...Object.keys(c.a)])];
  return (
    <section><h3 className="mb-2 wrap-anywhere">{c.n}</h3><p className={cx(note, 'mb-2')}>{MODS[c.c] || c.c} · ID {c.k}</p>
      {!K.length ? <p className="text-mute">Изменились только служебные отметки.</p> : <div className={tblBox}><table className={cx(tbl, stack)}><thead><tr><th>Поле</th><th>Было</th><th>Стало</th></tr></thead><tbody>{K.map((k) => <tr key={k}><td data-l="Поле">{k}</td><td className="wrap-anywhere text-mute" data-l="Было">{c.b[k] ?? '—'}</td><td className="wrap-anywhere" data-l="Стало">{c.a[k] ?? '—'}</td></tr>)}</tbody></table></div>}
    </section>
  );
}
const Result = ({ j }: { j: Journal }) => (j.res === 'err' ? <span className={tag.red}>Ошибка</span> : <span className={tag.ok}>Успешно</span>);
function One({ j }: { j: Journal }) {
  const ref = j.ref && (S.reqs[j.ref] ? <a href={'#z-' + j.ref}>Открыть заявку</a> : S.purs[j.ref] ? <a href={'#p-' + j.ref}>Открыть закупку</a> : null);
  return (
    <div className="grid gap-5">
      <Facts rows={[['Время', when(timeOf(j), true)], ['Пользователь', j.name], ['ID пользователя', j.by], ['Роль', j.role && (roles()[j.role] || j.role)], ['Раздел', modsOf(j).map((m) => MODS[m]).join(', ')], ['Тип операции', j.kind && KINDS[j.kind]], ['Операция', j.act], ['Что', j.txt], ['Причина', j.why], ['Результат', <Result j={j} />], ['Ошибка', j.err], ['ID операции', j.id], ['Запись', ref]]} />
      {j.ch?.map((c) => <Values key={c.c + c.k} c={c} />)}
      {!j.ch && <p className={note}>Операция записана до версии 4.12: значений «было» и «стало» в ней нет.</p>}
    </div>
  );
}
type Sort = 'at' | 'name' | 'act';
export function Audit() {
  const [f, setF] = useState({ q: '', mod: '', kind: '', who: '', res: '', from: '', to: '' }), [sort, setSort] = useState<{ k: Sort; up: boolean }>({ k: 'at', up: false }), [old, setOld] = useState<Journal[]>([]), [end, setEnd] = useState(false), [busy, setBusy] = useState(false), [show, setShow] = useState(200), [open, setOpen] = useState('');
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setShow(200); }, by = new Map([...old, ...Object.values(S.journal)].map((j) => [j.id, j])), all = [...by.values()], first = all.reduce((m, j) => (!m || j.at < m ? j.at : m), ''), one = by.get(open);
  const L = all.filter((j) => { const d = f.from || f.to ? day(timeOf(j)) : ''; return (!f.mod || modsOf(j).includes(f.mod)) && (!f.kind || j.kind === f.kind) && (!f.who || j.by === f.who) && (!f.res || (j.res || 'ok') === f.res) && (!f.from || d >= f.from) && (!f.to || d <= f.to) && match(f.q, j.act, j.txt, j.name, j.by, j.why, j.id, j.ref, j.ch?.map((c) => c.n + ' ' + c.k).join(' ')); })
    .sort((a, b) => { const x = sort.k === 'at' ? timeOf(a) : a[sort.k] || '', y = sort.k === 'at' ? timeOf(b) : b[sort.k] || ''; return (x < y ? -1 : x > y ? 1 : a.at < b.at ? 1 : -1) * (sort.up ? 1 : -1); });
  const more = async () => { setBusy(true); try { const x = await olderJournal(first) as Journal[]; setOld((o) => [...o, ...x]); if (x.length < 400) setEnd(true); } catch (e: any) { toast('Не удалось загрузить: ' + (e.code || e.message)); } finally { setBusy(false); } };
  const Th = ({ k, children }: { k: Sort; children: string }) => <th aria-sort={sort.k === k ? (sort.up ? 'ascending' : 'descending') : undefined}><button type="button" className="min-h-0! gap-1 border-0 bg-transparent p-0 text-xs font-medium text-mute hover:text-ink" onClick={() => setSort({ k, up: sort.k === k ? !sort.up : k !== 'at' })}>{children}{sort.k === k && (sort.up ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button></th>;
  return (
    <>
      <div className={head}><h1>Журнал действий</h1><span className={note}>Исправить или удалить запись не может никто, даже суперадминистратор.</span></div>
      {!S.ready ? <Loading /> : <>
        <div className={tools}><Find value={f.q} onChange={(q) => set({ q })} hint="Номер, ID, операция, человек" label="Поиск в журнале" />
          <Pick label="Раздел" value={f.mod} onPick={(mod) => set({ mod })} list={Object.entries(MODS)} /><Pick label="Операция" value={f.kind} onPick={(kind) => set({ kind })} list={Object.entries(KINDS)} /><Pick label="Кто" value={f.who} onPick={(who) => set({ who })} list={[...new Map(all.map((j) => [j.by, j.name || j.by]))].sort((a, b) => a[1].localeCompare(b[1], 'ru'))} /><Pick label="Результат" value={f.res} onPick={(res) => set({ res })} list={[['ok', 'Успешно'], ['err', 'Ошибка']]} /><Days f={f} set={set} /></div>
        <div className={tblBox}>{!L.length ? <p className={empty}>{all.length ? 'Ничего не найдено.' : 'Операций пока не было.'}</p> : <table className={cx(tbl, stack)}><thead><tr><Th k="at">Время</Th><Th k="name">Кто</Th><th>Раздел</th><Th k="act">Операция</Th><th>Результат</th></tr></thead><tbody>{L.slice(0, show).map((j) => <tr key={j.id} className={rowLink} onClick={() => setOpen(j.id)}><td className="whitespace-nowrap tabular-nums" data-l="Время">{when(timeOf(j), true)}</td><td data-l="Кто"><span>{j.name || j.by}{j.role && <span className={cx(note, 'block')}>{roles()[j.role] || j.role}</span>}</span></td><td data-l="Раздел">{modsOf(j).map((m) => MODS[m]).join(', ')}</td><td className="wrap-anywhere" data-l="Операция"><span><button type="button" className="min-h-0! border-0 bg-transparent p-0 text-left hover:underline">{j.act}</button><span className={cx(note, 'block')}>{j.txt}{j.why && !j.txt.includes(j.why) && '. Причина: ' + j.why}</span></span></td><td data-l="Результат"><Result j={j} /></td></tr>)}</tbody></table>}</div>
        <div className="mt-3 flex flex-wrap items-center gap-3">{L.length > show && <button type="button" onClick={() => setShow(show + 200)}>Показать ещё</button>}{!end && all.length >= 400 && <button type="button" className={btn.quiet} disabled={busy} onClick={more}>{busy ? 'Загрузка…' : 'Загрузить более ранние'}</button>}{first && <span className={note}>Найдено: {L.length}. {end || all.length < 400 ? 'Загружен весь журнал' : 'Загружено с ' + when(first)}.</span>}</div>
      </>}
      {one && <Drawer mid title={one.act} sub={when(timeOf(one), true)} onClose={() => setOpen('')}><One j={one} /></Drawer>}
    </>
  );
}
