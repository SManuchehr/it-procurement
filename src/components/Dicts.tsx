// Reference lists: two-pane editor with search, rename, delete, bulk add and values found in data.
import { useRef, useState } from 'react';
import { S, saveDict, toast } from '../lib/store';
import { dictList } from '../lib/logic';
import { norm } from '../lib/util';
import { DICTS } from '../lib/model';
import { Confirm } from './bits';
import { btn, cx, empty, head, headText, note, panel } from '../ui';

/** How often each value occurs in assets, requests and staff. */
function dictUse() {
  const m = new Map<string, number>();
  const walk = (v: unknown): void => {
    if (v == null) return;
    if (typeof v === 'string') { const k = v.trim(); if (k) m.set(k, (m.get(k) || 0) + 1); }
    else if (typeof v === 'object') for (const x of Object.values(v as object)) walk(x);
  };
  walk(Object.values(S.assets).map((a) => [a.type, a.vendor, a.dept, a.pos, a.loc]));
  walk(Object.values(S.reqs).map((r) => r.d));
  walk(Object.values(S.staff).map((p) => p.pos));
  return m;
}
function Hl({ v, q }: { v: string; q: string }) {
  if (!q) return <>{v}</>;
  const i = norm(v).indexOf(norm(q));
  if (i < 0) return <>{v}</>;
  return <>{v.slice(0, i)}<mark className="rounded-[2px] bg-acc/30 text-inherit">{v.slice(i, i + q.length)}</mark>{v.slice(i + q.length)}</>;
}

const small = 'min-h-9 px-3 text-sm';
const dtab = 'w-full border-collapse [&_td]:border-b [&_td]:border-b-rule [&_td]:px-2 [&_td]:py-1.5 [&_tr:hover_td]:bg-soft '
  + '[&_th]:border-b [&_th]:border-b-rule [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-mute';

let savedK = 'types';

export function Dicts() {
  const [dk, setDk] = useState(DICTS.some((z) => z[0] === savedK) ? savedK : 'types');
  const [dq, setDq] = useState('');
  const [edit, setEdit] = useState(-1);
  const [ren, setRen] = useState('');
  const [nv, setNv] = useState('');
  const [bulk, setBulk] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const lab = DICTS.find((z) => z[0] === dk)![1], L = S.dict[dk] || [];
  const extra = dictList(dk).filter((v) => !L.includes(v));
  const use = dictUse();
  const rows = L.map((v, i) => ({ v, i })).filter((o) => !dq || norm(o.v).includes(norm(dq)));

  const add = (vals: string[]) => {
    const list = L.slice(); let n = 0;
    for (const raw of vals) { const v = String(raw).trim(); if (!v || list.some((x) => norm(x) === norm(v))) continue; list.push(v); n++; }
    if (n) { S.dict[dk] = list; saveDict(); }
    return n;
  };
  const pick = (k: string) => { savedK = k; setDk(k); setDq(''); setEdit(-1); };
  const rename = (i: number) => {
    const v = ren.trim(); if (!v) return;
    if (L.some((x, j) => j !== i && norm(x) === norm(v))) { toast('Такое значение уже есть'); return; }
    const list = L.slice(); list[i] = v; S.dict[dk] = list; setEdit(-1); saveDict(); toast('Сохранено');
  };

  return (
    <>
      <div className={head}><div className={headText}><h1>Справочники</h1><p className={note}>Значения отсюда появляются в выпадающих списках форм. Сотрудники ведутся во вкладке «Сотрудники».</p></div></div>
      <div className="grid grid-cols-[250px_1fr] items-start gap-5 max-md:grid-cols-1">
        <nav className="sticky top-3 flex flex-col flex-wrap gap-1 max-md:static max-md:flex-row max-md:overflow-x-auto" aria-label="Справочники">
          {DICTS.map(([k, l]) => <button key={k} type="button" aria-current={k === dk} className={cx('justify-between border-transparent text-left max-md:flex-none', k === dk ? 'font-bold' : 'bg-transparent font-medium text-ink hover:bg-soft')} onClick={() => pick(k)}><span>{l}</span><span className="text-xs tabular-nums opacity-75">{(S.dict[k] || []).length}</span></button>)}
        </nav>
        <section className={panel}>
          <h2>{lab} <small className={note}>{L.length}</small></h2>
          <form className="mb-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = nv.trim(); if (!v) return; if (!add([v])) { toast('Уже есть в списке'); return; } toast('«' + v + '» добавлено'); setNv(''); newRef.current?.focus(); }}>
            <input ref={newRef} className="w-auto flex-1" value={nv} onChange={(e) => setNv(e.target.value)} placeholder="Новое значение и Enter" aria-label={'Добавить: ' + lab} autoComplete="off" />
            <button type="submit" className="flex-none">Добавить</button>
          </form>
          <details className="mb-3.5">
            <summary className="cursor-pointer py-1 text-sm font-semibold text-accink">Добавить списком (по одному в строке)</summary>
            <textarea className="my-2 min-h-[110px]" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'Например:\nDell\nHP\nLenovo'} />
            <button type="button" onClick={() => { const n = add(bulk.split(/\r?\n|;/)); toast(n ? 'Добавлено: ' + n : 'Новых значений нет'); if (n) setBulk(''); }}>Добавить все строки</button>
          </details>
          {extra.length > 0 && (
            <div className="mb-3.5 rounded-lg border-[1.5px] border-dashed border-rule px-3 py-2.5">
              <b>Встречаются в данных, но нет в справочнике: {extra.length}</b>{' '}
              <button type="button" className={cx(btn.ghost, 'ml-2 min-h-8.5')} onClick={() => toast('Добавлено: ' + add(extra))}>Добавить все</button>
              <div className="mt-2 flex flex-wrap gap-1.5">{extra.map((v) => <span key={v} className="inline-flex items-center gap-0.5 rounded-full bg-soft py-0.5 pr-0.5 pl-3 text-sm">{v}<button type="button" className="min-h-7.5 rounded-full border-0 bg-transparent px-2.5 text-xs text-accink" aria-label={'Добавить ' + v} onClick={() => { add([v]); toast('Добавлено'); }}>+ добавить</button></span>)}</div>
            </div>
          )}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input type="search" className="w-auto flex-[1_1_220px]" placeholder="Поиск в справочнике" value={dq} onChange={(e) => { setDq(e.target.value); setEdit(-1); }} aria-label="Поиск" />
            <button type="button" className={btn.ghost} onClick={() => { S.dict[dk] = L.slice().sort((a, b) => a.localeCompare(b, 'ru')); setEdit(-1); saveDict(); toast('Отсортировано'); }}>Сортировать А–Я</button>
          </div>
          {!L.length ? <p className={empty}>Пока пусто. Добавьте первое значение выше.</p> : !rows.length ? <p className={empty}>Ничего не найдено</p> : (
            <table className={dtab}>
              <thead><tr><th>№</th><th>Значение</th><th>Использование</th><th /></tr></thead>
              <tbody>
                {rows.map(({ v, i }) => edit === i ? (
                  <tr key={i}>
                    <td className="w-10 text-mute tabular-nums">{i + 1}</td>
                    <td colSpan={3}>
                      <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); rename(i); }}>
                        <input autoFocus className="min-h-9 px-2 py-[5px]" value={ren} onChange={(e) => setRen(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setEdit(-1); }} onFocus={(e) => e.target.select()} aria-label="Новое название" />
                        <button type="submit">Сохранить</button>
                        <button type="button" className={btn.ghost} onClick={() => setEdit(-1)}>Отмена</button>
                      </form>
                    </td>
                  </tr>
                ) : (
                  <tr key={i}>
                    <td className="w-10 text-mute tabular-nums">{i + 1}</td>
                    <td><Hl v={v} q={dq} /></td>
                    <td className="w-[150px] text-xs whitespace-nowrap text-mute max-md:hidden">{use.get(v) ? 'в данных: ' + use.get(v) : <span className="opacity-60">не используется</span>}</td>
                    <td className="w-[1%] text-right whitespace-nowrap">
                      <button type="button" className={cx(btn.ghost, small)} onClick={() => { setEdit(i); setRen(v); }}>Изменить</button>{' '}
                      <Confirm className={cx(btn.warn, small)} aria-label={'Удалить ' + v} ask="Точно?" onConfirm={() => { const list = L.slice(); list.splice(i, 1); S.dict[dk] = list; setEdit(-1); saveDict(); toast('«' + v + '» удалено из справочника'); }}>Удалить</Confirm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
