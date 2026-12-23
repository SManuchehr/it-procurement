// Filling the register from Excel: take the file, fill it in, see what will change, confirm.
import { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { S, toast } from '../lib/store';
import { can } from '../lib/roles';
import { FILL, type FillKey } from '../lib/ops';
import { applySheet, checkSheet, newPlaces, sheetRows, sheetXlsx, type Plan, type SheetRow } from '../lib/sheet';
import { aName, OFF, type Asset } from '../lib/model';
import { kpGrid, XLSXM } from '../lib/kp';
import { download } from '../lib/docs';
import { fd, today } from '../lib/util';
import { tag, typed } from './bits';
import { sure } from './Sure';
import { openLabels } from './Labels';
import { btn, cx, fileBtn, note, stack, tbl } from '../ui';

const show = (k: FillKey, x?: string) => (k === 'acc' || k === 'war' ? fd(x) : x);
export function SheetForm({ shown, onClose }: { shown: Asset[]; onClose: () => void }) {
  const [file, setFile] = useState<{ name: string; rows: SheetRow[] } | null>(null), [err, setErr] = useState(''), [done, setDone] = useState(new Set<number>()), [fresh, setFresh] = useState(false), [busy, setBusy] = useState(''), [all, setAll] = useState(false);
  const list = shown.filter((a) => a.status !== OFF && !a.sample), P = file && S.ready ? checkSheet(file.rows, done) : [], of = (st: Plan['st']) => P.filter((p) => p.st === st), fill = of('fill'), add = of('new'), bad = of('bad'), same = of('same'), go = [...fill, ...(fresh ? add : [])];
  const over = fill.filter((p) => p.over.length).length, places = newPlaces(go), L = [...bad, ...fill, ...add], view = all ? L : L.slice(0, 60);
  const read = async (f: File) => { setErr(''); setDone(new Set()); setFresh(false); setAll(false); try { setFile({ name: f.name, rows: sheetRows(await kpGrid(f)) }); } catch (e: any) { setFile(null); setErr('Файл не прочитан: ' + (e?.message || e) + '.'); } };
  const save = async () => {
    const r = await sure({ title: 'Записать данные из файла?', text: 'Пустые ячейки ничего не стирают. Пользователи и статусы не меняются.', rows: [['Обновить карточек', fill.length || ''], ['Из них с заменой прежних данных', over || ''], ['Поставить на учёт новых', fresh ? add.length : ''], ['Новые места', places.join(', ')], ['Строк с ошибками, не войдут', bad.length || '']].filter(([, x]) => x !== '') as [string, string | number][], ok: 'Записать' },
      async () => { const x = await applySheet(go, done, (n) => setBusy('Записано ' + n + ' из ' + go.length)); setBusy(''); setDone(new Set(done)); return x; });
    if (!r) return;
    if (!r.ok) { setErr('Записано ' + r.n + ' из ' + go.length + '. Остальное показано ниже, попробуйте ещё раз.'); return; }
    typed.on = false; toast('Готово, записано: ' + r.n, 6000); if (!bad.length) { onClose(); if (r.inv.length) openLabels(r.inv); }
  };
  return (
    <div className="grid gap-5">
      <section><h3>1. Скачайте файл и заполните</h3>
        <p className="mt-1 max-w-[68ch] text-mute">В нём оборудование, которое сейчас показано в таблице. Пустые ячейки выделены жёлтым. Новую технику можно дописать внизу, без инвентарного номера.</p>
        <button type="button" className="mt-3" disabled={!list.length} onClick={() => download('Реестр_для_заполнения_' + today() + '.xlsx', sheetXlsx(list), XLSXM)}><Download size={16} />Скачать, единиц: {list.length}</button></section>
      <section><h3>2. Загрузите заполненный</h3>
        <p className="mt-1 text-mute">{file ? file.name : 'Сначала покажем, что изменится. Без подтверждения ничего не записывается.'}</p>
        <label className={cx(fileBtn, 'mt-3')}><FileSpreadsheet size={16} />{file ? 'Выбрать снова' : 'Выбрать файл'}<input type="file" accept=".xlsx,.csv" className="sr-only" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f); }} /></label>
        {err && <p className="mt-3 rounded-lg bg-badbg px-4 py-2.5" role="alert">{err}</p>}</section>
      {file && <section aria-busy={!!busy}>
        <p role="status">{busy || [['Обновится', fill.length], ['новых', add.length], ['с ошибками', bad.length], ['без изменений', same.length]].filter(([, n], i) => n || !i).map(([t, n]) => t + ': ' + n).join(', ') + '.'}</p>
        {places.length > 0 && <p className="mt-2 text-wait">Этих мест нет в справочнике, проверьте написание: {places.join(', ')}.</p>}
        {add.length > 0 && <label className="mt-3 flex w-fit cursor-pointer items-center gap-2"><input type="checkbox" className="m-0 size-4" checked={fresh} disabled={!!busy} onChange={(e) => setFresh(e.target.checked)} />Поставить на учёт новые единицы: {add.length}</label>}
        {go.length > 0 && <button type="button" className={cx(btn.hot, 'mt-3')} disabled={!!busy} onClick={save}>Записать: {go.length}</button>}
        {L.length > 0 && <div className="mt-4 overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Строка</th><th>Оборудование</th><th>Что изменится</th></tr></thead><tbody>{view.map((p) => (
          <tr key={p.row}><td data-l="Строка">{p.row}</td>
            <td data-l="Оборудование"><span>{p.a ? <><span className="font-medium whitespace-nowrap">{p.a.inv}</span><span className={cx(note, 'block')}>{[aName(p.a), p.a.holder].filter(Boolean).join(', ')}</span></> : p.st === 'new' ? <><span className={tag.sel}>Новое</span><span className={cx(note, 'mt-0.5 block')}>{aName(p.v as Partial<Asset>)}</span></> : '—'}</span></td>
            <td data-l="Что изменится">{p.st === 'bad' ? <span><span className={tag.red}>Исправьте в файле</span><span className={cx(note, 'mt-0.5 block wrap-anywhere')}>{p.why}</span></span> : <span className="block">{(Object.keys(p.v) as FillKey[]).map((k) => <span key={k} className="block wrap-anywhere"><span className="text-mute">{FILL[k]}: </span>{p.was[k] && <><s className="text-mute">{show(k, p.was[k])}</s> → </>}{show(k, p.v[k])}</span>)}</span>}</td></tr>))}</tbody></table></div>}
        {L.length > view.length && <button type="button" className={cx(btn.link, 'mt-3')} onClick={() => setAll(true)}>Показать все строки: {L.length}</button>}
      </section>}
      {!can('commerce') && <p className={note}>Стоимость в файл не входит: у вашей роли нет к ней доступа.</p>}
    </div>
  );
}
