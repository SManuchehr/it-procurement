// Section "Documents": every document ready to print or send, one by one or many at once.
import { useState } from 'react';
import { Download, FileText, Printer, Send, X } from 'lucide-react';
import { S, toast } from '../lib/store';
import { allDocs, findDocs, type DocItem, type DocKind } from '../lib/doclist';
import { printDoc } from '../lib/docs';
import { BREAK, bundle, ownTpl, pdfFile, save, tplFile, wordFile } from '../lib/send';
import { fd } from '../lib/util';
import { Chips, Drawer, Find, Loading, tag } from './bits';
import { DocView } from './ReqDocs';
import { openSend } from './SendDialog';
import { btn, cx, empty, head, note, rowLink, stack, tbl, tblBox, tools } from '../ui';

type F = DocKind | 'all';
const KINDS: [F, string][] = [['all', 'Все'], ['person', 'По сотрудникам'], ['move', 'Акты движения'], ['req', 'Заявки'], ['pur', 'Закупки'], ['check', 'Инвентаризация']];
const STEP = 50;
let saved: { f: F; q: string } = { f: 'all', q: '' };

export function Documents() {
  const [v, setV] = useState(saved), [on, setOn] = useState<Set<string>>(new Set()), [open, setOpen] = useState<string | null>(null), [lim, setLim] = useState(STEP), [busy, setBusy] = useState('');
  if (!S.ready) return <Loading />;
  const upd = (x: Partial<typeof v>) => { saved = { ...v, ...x }; setV(saved); setLim(STEP); };
  const all = allDocs(), L = findDocs(all, v.f, v.q), sel = all.filter((x) => on.has(x.k)), std = sel.filter((x) => !ownTpl(x)), own = sel.filter(ownTpl), cur = all.find((x) => x.k === open);
  const flip = (k: string) => { const s = new Set(on); if (!s.delete(k)) s.add(k); setOn(s); }, whole = L.length > 0 && L.every((x) => on.has(x.k));
  const pick = () => { const s = new Set(on); for (const x of L) if (whole) s.delete(x.k); else s.add(x.k); setOn(s); };
  const htmls = () => std.map((x) => x.html()), skipped = () => { if (own.length) toast('На своём шаблоне Word: ' + own.length + '. Эти документы скачайте кнопкой «Word» и печатайте из него', 8000); };
  const run = async (what: string, f: () => Promise<void>) => { setBusy(what); try { await f(); } catch (e: any) { toast(/^Шаблон/.test(e?.message) ? e.message : 'Файл не получился: проверьте интернет и повторите', 8000); } finally { setBusy(''); } };
  const pdf = () => run('pdf', async () => { save([await pdfFile(htmls(), bundle(std))]); skipped(); });
  const word = () => run('word', async () => { save([...(std.length ? [wordFile(htmls(), bundle(std))] : []), ...own.map(tplFile)]); });
  const send = () => { const to = [...new Set(sel.map((x) => x.to))]; openSend({ title: sel.length === 1 ? title(sel[0]) + (sel[0].who ? ', ' + sel[0].who : '') : 'документы (' + sel.length + ' шт.)', to: to.length === 1 ? to[0] : '', files: async () => [...(std.length ? [await pdfFile(htmls(), bundle(std))] : []), ...own.map(tplFile)] }); };

  return (
    <>
      <div className={head}><div><h1>Документы</h1><p className={cx(note, 'mt-1')}>Заполняются сами из заявок, закупок и реестра. Отметьте нужные, чтобы распечатать или отправить сразу все.</p></div></div>
      <div className={tools}>
        <Find value={v.q} onChange={(q) => upd({ q })} hint="Сотрудник, номер, название" label="Поиск документа" />
        <Chips label="Вид документа" value={v.f} onPick={(f) => upd({ f })} list={KINDS.map(([k, l]) => [k, l, findDocs(all, k, v.q).length] as [F, string, number]).filter(([k, , n]) => n > 0 || k === 'all' || k === v.f)} />
      </div>
      {!all.length ? <p className={empty}>Документы появятся сами, когда будут заявки, закупки или выданное оборудование.</p> : <>
        <div className={cx('mb-3 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2', sel.length ? 'sticky top-2 z-4 border-acc bg-sel max-lg:top-16' : 'border-rule bg-card')}>
          <label className="mr-auto flex min-h-9 cursor-pointer items-center gap-2.5"><input type="checkbox" className="m-0 size-4" checked={whole} disabled={!L.length} onChange={pick} />{sel.length ? <b className="font-medium tabular-nums">Отмечено: {sel.length}</b> : <span>Отметить все ({L.length})</span>}</label>
          {sel.length > 0 && <>
            <button type="button" disabled={!std.length} onClick={() => { printDoc(htmls().join(BREAK)); skipped(); }}><Printer size={16} />Печать</button>
            <button type="button" disabled={!std.length || !!busy} onClick={pdf}><FileText size={16} />{busy === 'pdf' ? 'Готовлю…' : 'PDF'}</button>
            <button type="button" disabled={!!busy} onClick={word}><Download size={16} />Word</button>
            <button type="button" className={btn.hot} onClick={send}><Send size={16} />Отправить</button>
            <button type="button" className={btn.icon} aria-label="Снять отметки" title="Снять отметки" onClick={() => setOn(new Set())}><X size={18} /></button>
          </>}
        </div>
        {!L.length ? <p className={empty}>Ничего не найдено.</p> : <div className={tblBox}>
          <table className={cx(tbl, stack)}>
            <thead><tr><th className="w-10"><span className="sr-only">Отметить</span></th><th>Документ</th><th>О ком и о чём</th><th>Дата</th></tr></thead>
            <tbody>{L.slice(0, lim).map((x) => (
              <tr key={x.k} className={cx(rowLink, on.has(x.k) && 'bg-sel hover:bg-sel', 'max-sm:relative max-sm:pl-12!')} onClick={() => setOpen(x.k)}>
                <td className="max-sm:absolute max-sm:top-1 max-sm:left-1 max-sm:before:hidden" onClick={(e) => e.stopPropagation()}><label className="grid cursor-pointer place-items-center max-sm:size-11 sm:-m-2.5 sm:size-10"><input type="checkbox" className="m-0 size-4" aria-label={'Отметить: ' + title(x)} checked={on.has(x.k)} onChange={() => flip(x.k)} /></label></td>
                <td className="max-sm:block! max-sm:text-left! max-sm:before:hidden"><button type="button" className="h-auto min-h-0 justify-start rounded-sm border-0 bg-transparent p-0 text-left font-medium hover:bg-transparent hover:underline" onClick={(e) => { e.stopPropagation(); setOpen(x.k); }}>{x.t}</button>{x.no && <span className={cx(note, 'block')}>№ {x.no}{ownTpl(x) && <> <span className={tag.ok}>свой шаблон</span></>}</span>}</td>
                <td className="max-sm:block! max-sm:text-left! max-sm:before:hidden">{x.sub}</td>
                <td className="whitespace-nowrap tabular-nums max-sm:block! max-sm:text-left! max-sm:text-xs max-sm:text-mute max-sm:before:hidden">{x.kind === 'person' ? 'на сегодня' : fd(x.date) || '—'}</td>
              </tr>))}</tbody>
          </table>
        </div>}
        {L.length > lim && <button type="button" className="mt-3" onClick={() => setLim(lim + 100)}>Показать ещё ({L.length - lim})</button>}
      </>}
      {cur && <Drawer wide title={title(cur)} sub={cur.sub} onClose={() => setOpen(null)}><DocView key={cur.k} items={[{ ...cur, k: cur.kind === 'req' ? cur.k.slice(cur.ref!.length + 1) : cur.k }]} refId={cur.ref} /></Drawer>}
    </>
  );
}
const title = (x: DocItem) => x.t + (x.no ? ' № ' + x.no : '');
