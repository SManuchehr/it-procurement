// Settings of inventory numbers: the format, categories and the address inside QR codes.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { S, saveSetting, toast } from '../lib/store';
import { can } from '../lib/roles';
import { dictList } from '../lib/logic';
import { clone, norm } from '../lib/util';
import { nextSeq, numCfg, numErr, numText, oldNumbers, site, siteErr, type NumCfg } from '../lib/invno';
import { renumberAll } from '../lib/backup';
import { sure } from './Sure';
import { openLabels } from './Labels';
import { leave } from './nav';
import { acts, btn, cx, lbl, note, panel } from '../ui';

/** Units numbered before the present format: all of them at once, each keeps its sequence number. */
function OldNumbers() {
  const [run, setRun] = useState(''), [bad, setBad] = useState<string[]>([]), [fin, setFin] = useState<string[]>([]), [all, setAll] = useState(false), L = oldNumbers(); if (!L.length && !fin.length) return null;
  const go = async () => {
    const ids = L.map((x) => x.a.id);
    await sure({ title: 'Сменить номера у всех единиц?', text: 'Прежние номера останутся в истории карточек, поиск и старые этикетки по ним работают. Вернуть прежние номера нельзя. Сначала скачайте резервную копию.', rows: [['Единиц', L.length], ['Например', L[0].a.inv + ' → ' + L[0].to]], ok: 'Сменить номера' }, async () => {
      setBad([]); setRun('Готовим'); try { const b = await renumberAll((n, m) => setRun(Math.round((n / m) * 100) + '%')); setBad(b); if (!b.length) toast('Номера обновлены: ' + ids.length, 6000); setFin(ids.map((i) => S.assets[i]?.inv).filter(Boolean)); } catch (e: any) { setBad([e.message]); } finally { setRun(''); } return true;
    });
  };
  return (
    <section className={panel} aria-busy={!!run}>
      <h2>Номера прежнего формата</h2>
      {L.length > 0 ? <><p className="mt-1 max-w-[75ch]">Единиц: {L.length}. Порядковый номер у каждой останется своим, изменится только вид. Прежние акты покажут номер, который был на дату акта.</p>
        <ul className="m-0 mt-3 grid list-none gap-x-6 gap-y-1 p-0 tabular-nums sm:grid-cols-2">{(all ? L : L.slice(0, 6)).map(({ a, to }) => <li key={a.id}><span className="text-mute">{a.inv} → </span>{to}<span className={cx(note, 'block')}>{a.type || a.name}</span></li>)}</ul>
        {L.length > 6 && <button type="button" className={cx(btn.link, 'mt-2')} onClick={() => setAll(!all)}>{all ? 'Свернуть' : 'Показать все'}</button>}
        <div className="mt-3"><button type="button" className={btn.hot} disabled={!!run} onClick={go}>{run ? 'Меняем номера: ' + run : 'Сменить номера: ' + L.length}</button></div></> : <p className="mt-1">Готово: все номера в нынешнем формате.</p>}
      {bad.length > 0 && <p className="mt-3 text-bad" role="alert">Не выполнено: {bad.join('; ')}. Нажмите ещё раз, сделанное не повторится.</p>}
      {!L.length && fin.length > 0 && <button type="button" className="mt-3" onClick={() => openLabels(fin)}>Напечатать этикетки: {fin.length}</button>}
    </section>
  );
}

export function Numbers() {
  const adm = can('settings'), [c, setC] = useState<NumCfg>(() => clone(numCfg())), [prefix, setPrefix] = useState(S.org.prefix || 'NT'), [url, setUrl] = useState(S.org.site || ''), [busy, setBusy] = useState(false);
  const upd = (x: Partial<NumCfg>) => { leave.dirty = true; setC({ ...c, ...x }); }, cat = (i: number, x: Partial<NumCfg['cats'][0]>) => upd({ cats: c.cats.map((z, k) => (k === i ? { ...z, ...x } : z)) });
  const err = numErr(c, prefix) || siteErr(url.trim()), free = dictList('types').filter((t) => !c.cats.some((x) => x.types.some((z) => norm(z) === norm(t)))), up = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const save = async () => { if (err) { toast(err, 6000); return; } setBusy(true); if ((await saveSetting('org', { ...clone(S.org), prefix, num: c, site: url.trim() }, 'Настройки сохранены')) !== undefined) leave.dirty = false; setBusy(false); };
  return (
    <div className="grid gap-4">{adm && <OldNumbers />}
    <form className={panel} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>Инвентарные номера</h2><p className={cx(note, 'mt-1 mb-4')}>Действует для нового оборудования. Уже выданные номера сами не меняются.</p>
      <fieldset disabled={!adm} className="grid gap-5">
        <p className="rounded-lg bg-soft px-4 py-3">Номер следующего ноутбука: <b className="font-semibold tabular-nums">{err ? '—' : numText('Ноутбук', new Date().getFullYear(), nextSeq(), c, prefix)}</b><span className={cx(note, 'block')}>Порядковый номер сквозной для всех категорий и продолжает уже выданные.</span></p>
        <div className="flex flex-wrap items-end gap-4"><label><span className={lbl}>Префикс</span><input className="w-28" value={prefix} maxLength={8} onChange={(e) => { leave.dirty = true; setPrefix(up(e.target.value)); }} /></label>
          <label><span className={lbl}>Цифр в номере</span><input type="number" className="w-28" min={3} max={8} value={c.digits || ''} onChange={(e) => upd({ digits: Number(e.target.value) })} /></label>
          <label className="flex min-h-9 items-center gap-2"><input type="checkbox" className="m-0 size-4 flex-none" checked={c.cat} onChange={(e) => upd({ cat: e.target.checked })} />Категория в номере</label></div>
        <div><h3 className="mb-2">Категории</h3>
          <ul className="m-0 grid list-none gap-3 p-0">{c.cats.map((x, i) => <li key={i} className="grid gap-2 border-t border-t-rule pt-3 sm:grid-cols-[90px_190px_minmax(0,1fr)_auto] sm:items-start">
            <input aria-label="Код категории" value={x.code} maxLength={6} onChange={(e) => cat(i, { code: up(e.target.value) })} /><input aria-label="Название категории" value={x.name} onChange={(e) => cat(i, { name: e.target.value })} />
            <span className="flex flex-wrap gap-1.5">{x.types.map((t) => <span key={t} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-soft pl-2.5">{t}<button type="button" className={cx(btn.icon, 'size-8 min-h-0!')} aria-label={'Убрать ' + t} onClick={() => cat(i, { types: x.types.filter((z) => z !== t) })}><X size={14} /></button></span>)}
              {free.length > 0 && adm && <select className="w-auto" aria-label={'Добавить тип в ' + x.name} value="" onChange={(e) => cat(i, { types: [...x.types, e.target.value] })}><option value="" disabled>Добавить тип</option>{free.map((t) => <option key={t}>{t}</option>)}</select>}</span>
            <button type="button" className={btn.icon} aria-label={'Удалить категорию ' + x.name} onClick={() => upd({ cats: c.cats.filter((_, k) => k !== i) })}><X size={18} /></button></li>)}</ul>
          <div className="mt-3 flex flex-wrap items-end gap-4 border-t border-t-rule pt-3"><button type="button" onClick={() => upd({ cats: [...c.cats, { code: '', name: '', types: [] }] })}><Plus size={16} />Категория</button><label><span className={lbl}>Код для остальных типов</span><input className="w-28" value={c.other} maxLength={6} onChange={(e) => upd({ other: up(e.target.value) })} /></label></div></div>
        <label><span className={lbl}>Адрес приложения в QR-кодах</span><input value={url} placeholder={site()} onChange={(e) => { leave.dirty = true; setUrl(e.target.value); }} /><span className={cx(note, 'mt-1 block')}>Решите до массовой печати: этикетки, напечатанные с прежним адресом, обычная камера телефона откроет по прежнему адресу. Сканер внутри приложения читает любые.</span></label>
        {err && <p className="text-bad" role="alert">{err}</p>}
        <div className={acts}><button type="submit" className={btn.hot} disabled={busy || !!err}>Сохранить</button></div>
      </fieldset>
    </form></div>
  );
}
