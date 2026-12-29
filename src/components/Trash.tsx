// The common trash of all sections. Only the superadministrator gets here; the server checks the same.
import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { act, S } from '../lib/store';
import { diff } from '../lib/audit';
import { inTrash, lookInto, modName, purge, restore, stopPurge, stopRestore } from '../lib/trash';
import type { Trashed } from '../lib/model';
import { match } from '../lib/util';
import { Drawer, Find, Loading, tag, Tabs } from './bits';
import { sure } from './Sure';
import { Facts, Pick, when } from './Audit';
import { acts, btn, cx, empty, head, note, rowLink, stack, tbl, tblBox, tools } from '../ui';

function One({ x, onClose }: { x: Trashed; onClose: () => void }) {
  const stop = stopRestore(x), keep = x.purged ? '' : stopPurge(x), rows: [string, string][] = [['Запись', x.name], ['Раздел', modName(x)]], fields = x.doc ? Object.entries(diff(null, lookInto(x)).a) : [];
  const back = async () => { if ((await sure({ title: 'Восстановить запись?', text: 'Она вернётся в свой раздел со всеми данными и связями.', rows, ok: 'Восстановить' }, () => act(async (t) => { await restore(t, x.id); return true; }, 'Восстановлено: ' + x.name))) === true) onClose(); };
  const gone = async () => { if ((await sure({ title: 'Удалить окончательно?', text: 'Содержимое записи исчезнет, вернуть его будет нельзя. Останется отметка: что, кто, когда и почему удалил.', rows, why: 'Причина окончательного удаления', bad: true, ok: 'Удалить окончательно' }, (why) => act(async (t) => { await purge(t, x.id, why); return true; }, 'Удалено окончательно'))) === true) onClose(); };
  return (
    <div className="grid gap-5">
      <Facts rows={[['Раздел', modName(x)], ['Тип', x.what], ['ID записи', x.key], ['Удалено', when(x.at)], ['Кто удалил', [x.who, x.by && '(' + x.by + ')'].filter(Boolean).join(' ')], ['Причина', x.why], ['Связи', x.links?.join(', ')], ['Удалено окончательно', x.purged && when(x.purged)], ['Кто', x.purgedBy], ['Почему окончательно', x.purgeWhy]]} />
      {fields.length > 0 && <section><h3 className="mb-2">Что было в записи</h3><Facts rows={fields} /></section>}
      {!x.purged && <div>
        {stop && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">Восстановить пока нельзя. {stop}.</p>}
        {keep && <p className={cx(note, 'mb-3')}>Окончательно удалить нельзя: {keep}.</p>}
        <div className={acts}><button type="button" className={btn.hot} disabled={!!stop} onClick={back}><RotateCcw size={16} />Восстановить</button>{!keep && <button type="button" className={cx(btn.warn, 'ml-auto')} onClick={gone}><Trash2 size={16} />Удалить окончательно</button>}</div>
      </div>}
    </div>
  );
}
const F0 = { q: '', mod: '', what: '', who: '', from: '', to: '' };
export function Trash() {
  const [tab, setTab] = useState<'in' | 'gone'>('in'), [f, setF] = useState(F0), [open, setOpen] = useState(''), all = Object.values(S.trash).filter((x) => inTrash(x) === (tab === 'in')), set = (x: Partial<typeof f>) => setF({ ...f, ...x }), uniq = (g: (x: Trashed) => string) => [...new Set(all.map(g))].sort((a, b) => a.localeCompare(b, 'ru'));
  const L = all.filter((x) => (!f.mod || modName(x) === f.mod) && (!f.what || x.what === f.what) && (!f.who || x.who === f.who) && (!f.from || x.at.slice(0, 10) >= f.from) && (!f.to || x.at.slice(0, 10) <= f.to) && match(f.q, x.name, x.what, x.why, x.who, x.key)).sort((a, b) => (a.at < b.at ? 1 : -1)), one = S.trash[open];
  return (
    <>
      <div className={head}><h1>Корзина</h1><span className={note}>Сама не очищается: записи лежат здесь, пока вы их не восстановите или не удалите окончательно.</span></div>
      <Tabs label="Корзина" value={tab} onPick={(k) => { setTab(k); setF(F0); }} list={[['in', 'В корзине'], ['gone', 'Удалено окончательно']]} />
      {!S.ready ? <Loading /> : <>
        {all.length > 0 && <div className={tools}><Find value={f.q} onChange={(q) => set({ q })} hint="Название, причина, ID" label="Поиск в корзине" /><Pick label="Раздел" value={f.mod} onPick={(mod) => set({ mod })} list={uniq(modName)} /><Pick label="Тип" value={f.what} onPick={(what) => set({ what })} list={uniq((x) => x.what)} /><Pick label="Кто удалил" value={f.who} onPick={(who) => set({ who })} list={uniq((x) => x.who)} /><Days f={f} set={set} /></div>}
        <div className={tblBox}>{!L.length ? <p className={empty}>{all.length ? 'Ничего не найдено.' : tab === 'in' ? 'Корзина пуста.' : 'Окончательно ничего не удаляли.'}</p> : <table className={cx(tbl, stack)}><thead><tr><th>Запись</th><th>Раздел</th><th>Удалено</th><th>Кто</th><th>Причина</th></tr></thead><tbody>{L.map((x) => <tr key={x.id} className={rowLink} onClick={() => setOpen(x.id)}><td data-l="Запись"><span><button type="button" className="min-h-0! border-0 bg-transparent p-0 text-left wrap-anywhere hover:underline">{x.name}</button><span className={cx(note, 'block')}>{x.what}{!x.purged && stopPurge(x) && <span className={cx(tag.dim, 'ml-2')}>хранится всегда</span>}</span></span></td><td data-l="Раздел">{modName(x)}</td><td className="whitespace-nowrap tabular-nums" data-l="Удалено">{when(x.at)}</td><td data-l="Кто">{x.who}</td><td className="wrap-anywhere" data-l="Причина">{x.why}</td></tr>)}</tbody></table>}</div>
      </>}
      {one && <Drawer mid title={one.name} sub={one.what} onClose={() => setOpen('')}><One key={one.id} x={one} onClose={() => setOpen('')} /></Drawer>}
    </>
  );
}
/** From one day to another. */
export const Days = ({ f, set }: { f: { from: string; to: string }; set: (x: { from?: string; to?: string }) => void }) => <span className="flex items-center gap-1.5"><input type="date" className="w-auto" aria-label="С даты" title="С даты" value={f.from} onChange={(e) => set({ from: e.target.value })} />–<input type="date" className="w-auto" aria-label="По дату" title="По дату" value={f.to} onChange={(e) => set({ to: e.target.value })} /></span>;
