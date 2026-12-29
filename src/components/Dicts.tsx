// Reference lists: two-pane editor with search, rename, delete, bulk add and values found in data.
import { useRef, useState } from 'react';
import { ArrowDownAZ, Pencil, Plus, Trash2 } from 'lucide-react';
import { changeDict, S, toast } from '../lib/store';
import { dictList } from '../lib/logic';
import { norm } from '../lib/util';
import { DICTS } from '../lib/model';
import { dropWord } from '../lib/trash';
import { askDelete, mayDelete } from './Del';
import { can } from '../lib/roles';
import { Grades, Rates, Suppliers } from './Refs';
import { btn, cx, empty, head, note, panel } from '../ui';

/** How often each value occurs in assets, requests and staff. */
function dictUse() {
  const m = new Map<string, number>();
  const walk = (v: unknown): void => {
    if (v == null) return;
    if (typeof v === 'string') { const k = v.trim(); if (k) m.set(k, (m.get(k) || 0) + 1); }
    else if (typeof v === 'object') for (const x of Object.values(v as object)) walk(x);
  };
  walk(Object.values(S.assets).map((a) => [a.type, a.vendor, a.dept, a.pos, a.loc]));
  walk(Object.values(S.reqs).map((r) => [r.dept, r.pos, r.dir, r.extra, r.lines.map((l) => l.type)]));
  walk(Object.values(S.staff).map((p) => [p.pos, p.dept, p.dir]));
  return m;
}
function Hl({ v, q }: { v: string; q: string }) {
  if (!q) return <>{v}</>;
  const i = norm(v).indexOf(norm(q));
  if (i < 0) return <>{v}</>;
  return <>{v.slice(0, i)}<mark className="rounded-[2px] bg-waitbg text-inherit">{v.slice(i, i + q.length)}</mark>{v.slice(i + q.length)}</>;
}

const dtab = 'w-full border-collapse [&_td]:border-t [&_td]:border-t-rule [&_td]:px-2 [&_td]:py-1 [&_tr:hover_td]:bg-soft '
  + '[&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-mute';

const OWN: [string, string, () => number, () => boolean][] = [['grades', 'Грейды', () => S.grades.length, () => true], ['suppliers', 'Поставщики', () => Object.keys(S.sups).length, () => can('commerce')], ['rates', 'Курсы валют', () => Object.keys(S.rates).length, () => can('commerce')]];
let savedK = 'grades';

export function Dicts() {
  const [dk, setDk] = useState(savedK);
  const [dq, setDq] = useState('');
  const [edit, setEdit] = useState(-1);
  const [ren, setRen] = useState('');
  const [nv, setNv] = useState('');
  const [bulk, setBulk] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const own = OWN.find(([k]) => k === dk), lab = DICTS.find((z) => z[0] === dk)?.[1] || own![1], L = S.dict[dk] || [];
  const extra = dictList(dk).filter((v) => !L.includes(v));
  const use = dictUse();
  const rows = L.map((v, i) => ({ v, i })).filter((o) => !dq || norm(o.v).includes(norm(dq)));

  const fresh = (vals: string[]) => { const out: string[] = []; for (const raw of vals) { const v = String(raw).trim(); if (v && ![...L, ...out].some((x) => norm(x) === norm(v))) out.push(v); } return out; };
  const add = async (vals: string[], msg?: string) => {
    const n = fresh(vals); if (!n.length) { toast('Новых значений нет'); return false; }
    return (await changeDict(dk, (x) => x.concat(n.filter((v) => !x.some((z) => norm(z) === norm(v)))), msg || 'Добавлено: ' + n.length)) !== undefined;
  };
  const pick = (k: string) => { savedK = k; setDk(k); setDq(''); setEdit(-1); };
  const rename = (i: number) => {
    const v = ren.trim(); if (!v) return;
    if (L.some((x, j) => j !== i && norm(x) === norm(v))) { toast('Такое значение уже есть'); return; }
    const was = L[i]; changeDict(dk, (x) => x.map((z) => (z === was ? v : z)), 'Сохранено').then((x) => { if (x !== undefined) setEdit(-1); });
  };

  return (
    <>
      <div className={head}><div><h1>Справочники</h1><p className={cx(note, 'mt-1')}>Грейды, поставщики, курсы и значения для списков в формах.</p></div></div>
      <div className="grid grid-cols-[210px_minmax(0,900px)] items-start gap-5 max-lg:grid-cols-1">
        <nav className="sticky top-4 flex flex-col gap-1 max-lg:static max-lg:flex-row max-lg:flex-wrap" aria-label="Справочники">
          {OWN.filter(([, , , f]) => f()).map(([k, l, n]) => <button key={k} type="button" aria-current={k === dk ? 'page' : undefined} className={cx('justify-between border-transparent px-3 text-left', k === dk ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal hover:bg-rule/50')} onClick={() => pick(k)}><span>{l}</span><span className="text-xs tabular-nums opacity-75">{n()}</span></button>)}
          {DICTS.map(([k, l]) => <button key={k} type="button" aria-current={k === dk ? 'page' : undefined} className={cx('justify-between border-transparent px-3 text-left', k === dk ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal hover:bg-rule/50')} onClick={() => pick(k)}><span>{l}</span><span className="text-xs tabular-nums opacity-75">{(S.dict[k] || []).length}</span></button>)}
        </nav>
        {dk === 'grades' ? <Grades /> : dk === 'suppliers' ? <Suppliers /> : dk === 'rates' ? <Rates /> : <section className={panel}>
          <h2 className="mb-3">{lab}</h2>
          <fieldset disabled={!can('dicts')}>
          <form className="mb-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); const v = nv.trim(); if (!v) return; if (!fresh([v]).length) { toast('Уже есть в списке'); return; } if (await add([v], '«' + v + '» добавлено')) { setNv(''); newRef.current?.focus(); } }}>
            <input ref={newRef} className="w-auto flex-1" value={nv} onChange={(e) => setNv(e.target.value)} placeholder="Новое значение и Enter" aria-label={'Добавить: ' + lab} autoComplete="off" />
            <button type="submit" className={cx(btn.hot, 'flex-none')}><Plus size={16} />Добавить</button>
          </form>
          <details className="mb-3.5">
            <summary className="cursor-pointer py-1 text-sm font-semibold text-accink">Добавить списком (по одному в строке)</summary>
            <textarea className="my-2 min-h-[110px]" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Например:\nDell\nHP\nLenovo'} />
            <button type="button" onClick={async () => { if (await add(bulk.split(/\r?\n|;/))) setBulk(''); }}>Добавить все строки</button>
          </details>
          {extra.length > 0 && (
            <div className="mb-4 rounded-lg bg-soft px-4 py-3">
              <span className="font-medium">Есть в данных, но нет в справочнике: {extra.length}</span>{' '}
              <button type="button" className={cx(btn.link, 'ml-2')} onClick={() => add(extra)}>Добавить все</button>
              <div className="mt-2 flex flex-wrap gap-1.5">{extra.map((v) => <span key={v} className="inline-flex items-center rounded-full border border-rule bg-card pl-3">{v}<button type="button" className="size-8 min-h-8! rounded-full border-0 bg-transparent p-0 text-accink" aria-label={'Добавить ' + v} onClick={() => add([v])}><Plus size={16} /></button></span>)}</div>
            </div>
          )}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input type="search" className="w-auto flex-[1_1_220px]" placeholder="Поиск в справочнике" value={dq} onChange={(e) => { setDq(e.target.value); setEdit(-1); }} aria-label="Поиск" />
            <button type="button" className={btn.quiet} onClick={() => { setEdit(-1); changeDict(dk, (x) => x.slice().sort((a, b) => a.localeCompare(b, 'ru')), 'Отсортировано'); }}><ArrowDownAZ size={16} />Сортировать А–Я</button>
          </div>
          {!L.length ? <p className={empty}>Пока пусто. Добавьте первое значение выше.</p> : !rows.length ? <p className={empty}>Ничего не найдено</p> : (
            <table className={dtab}>
              <thead><tr><th>№</th><th>Значение</th><th>Использование</th><th /></tr></thead>
              <tbody>
                {rows.map(({ v, i }) => edit === i ? (
                  <tr key={i}>
                    <td className="w-10 text-mute tabular-nums">{i + 1}</td>
                    <td colSpan={3}>
                      <form className="flex gap-1.5 py-1" onSubmit={(e) => { e.preventDefault(); rename(i); }}>
                        <input autoFocus value={ren} onChange={(e) => setRen(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setEdit(-1); }} onFocus={(e) => e.target.select()} aria-label="Новое название" />
                        <button type="submit" className={btn.hot}>Сохранить</button>
                        <button type="button" onClick={() => setEdit(-1)}>Отмена</button>
                      </form>
                    </td>
                  </tr>
                ) : (
                  <tr key={i}>
                    <td className="w-10 text-mute tabular-nums">{i + 1}</td>
                    <td><Hl v={v} q={dq} /></td>
                    <td className="w-[150px] text-xs whitespace-nowrap text-mute max-md:hidden">{use.get(v) ? 'в данных: ' + use.get(v) : 'не используется'}</td>
                    <td className="w-[1%] text-right whitespace-nowrap">
                      <button type="button" className={btn.icon} aria-label={'Изменить ' + v} title="Изменить" onClick={() => { setEdit(i); setRen(v); }}><Pencil size={16} /></button>
                      {mayDelete() && <button type="button" className="min-h-9 min-w-9 border-transparent bg-transparent px-2 text-mute hover:bg-badbg hover:text-bad" title="Удалить в корзину" aria-label={'Удалить ' + v} onClick={() => { setEdit(-1); askDelete({ title: 'Удалить значение?', name: v, text: 'В заявках и карточках, где значение уже указано, оно останется. Из корзины его можно вернуть.', run: (t, why) => dropWord(t, dk, v, why) }); }}><Trash2 size={16} /></button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          </fieldset>
        </section>}
      </div>
    </>
  );
}
