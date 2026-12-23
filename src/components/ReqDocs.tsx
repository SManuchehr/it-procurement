// Documents of a request or purchase, filled in from the data. Every downloaded text is kept with its date and version.
import { useEffect, useRef, useState } from 'react';
import { act, listDocs, S } from '../lib/store';
import { docFor, saveDoc } from '../lib/docs';
import { fillTpl, reqData } from '../lib/templates';
import { PDOC, pdocs, purDoc, type PDoc } from '../lib/buydocs';
import { d, forms, reqPurs, rno } from '../lib/logic';
import { can, scope, writer } from '../lib/roles';
import { LOGO_B64 } from '../lib/logo';
import { ST, type Purchase, type Req } from '../lib/model';
import { uid } from '../lib/util';
import { Paper, type PaperHandle } from './Paper';
import { tag } from './bits';
import { btn, cx, note, panel } from '../ui';

interface Item { k: string; t: string; no: string; tpl: string; html: () => string; data: () => object }
interface Ver { id: string; key: string; title: string; ver: number; name: string; at: string; html: string }
const LOGO = '{{logo}}';

export function DocView({ items, refId }: { items: Item[]; refId: string }) {
  const [k, setK] = useState(items[0]?.k), it = items.find((x) => x.k === k) || items[0], paper = useRef<PaperHandle>(null), [V, setV] = useState<Ver[]>([]), [old, setOld] = useState<Ver | null>(null);
  const keep = scope() !== 'own';
  const load = () => { if (can('commerce')) listDocs('docs', 'ref', refId).then((L) => setV(L as Ver[])).catch(() => {}); };
  useEffect(load, [refId]);
  if (!it) return <p className="text-mute">Документы появятся, когда будут данные для них.</p>;
  const mine = V.filter((v) => v.key === it.k).sort((a, b) => b.ver - a.ver || (a.at < b.at ? 1 : -1)), html = old ? old.html.split(LOGO).join(LOGO_B64) : it.html();
  const dl = async () => {
    if (!old && S.tpl[it.tpl] && (await fillTpl(it.tpl, it.t + ' ' + it.no, it.data()))) return;
    const text = paper.current?.html() || html; saveDoc(it.t, it.no, text);
    const body = text.split(LOGO_B64).join(LOGO);
    if (old || !keep || !writer() || body.length > 600000 || mine[0]?.html === body) return;
    if ((await act(async (t) => { t.put('docs', uid(), { ref: refId, key: it.k, title: it.t, ver: (mine[0]?.ver || 0) + 1, name: t.me.name, html: body }); })) !== undefined) load();
  };
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[250px_minmax(0,1fr)]">
      <nav className={cx(panel, 'grid gap-0.5 p-2!')} aria-label="Документы">
        {items.map((x) => <button key={x.k} type="button" aria-current={x.k === it.k ? 'page' : undefined} className={cx('h-auto justify-start border-transparent px-3 py-2 text-left leading-tight', x.k === it.k ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal')} onClick={() => { setOld(null); setK(x.k); }}>{x.t}</button>)}
        {mine.length > 0 && <div className="mt-2 border-t border-t-rule px-3 pt-2.5 pb-1.5"><span className={note}>Скачанные версии</span>{mine.map((v) => <button key={v.id} type="button" className={cx(btn.link, 'mt-1 block text-left text-xs')} aria-pressed={old?.id === v.id} onClick={() => setOld(old?.id === v.id ? null : v)}>№ {v.ver} от {new Date(v.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}, {v.name}</button>)}</div>}
      </nav>
      <div>{old && <p className="mb-2 rounded-lg bg-waitbg px-3 py-2">Показана версия № {old.ver}. <button type="button" className={btn.link} onClick={() => setOld(null)}>Вернуться к текущим данным</button></p>}
        <Paper ref={paper} resetKey={it.k + (old?.id || '')} html={html} own={!old && !!S.tpl[it.tpl]} onDownload={dl} title={<>{it.t}{!old && S.tpl[it.tpl] && <> <span className={tag.ok}>свой шаблон</span></>}</>} /></div>
    </div>
  );
}

export const purItems = (p: Purchase): Item[] => pdocs(p).map((k: PDoc) => ({ k: k + p.id, t: PDOC[k][0], no: PDOC[k][1] + '-' + p.no.replace(/^ЗК-/, ''), tpl: PDOC[k][2], html: () => purDoc(p, k), data: () => { const r = S.reqs[p.req]; if (!r) return {}; const f = forms(r, p), n = Number(PDOC[k][2].slice(1)); return reqData(f, n, d(f, n)); } }));

export function ReqDocs({ r }: { r: Req }) {
  const f = forms(r), item = (n: number): Item => { const x = d(f, n), s = ST[n - 1]; return { k: 's' + n, t: s.doc, no: s.code + '-' + rno(r), tpl: 's' + n, html: () => docFor(f, n, x), data: () => reqData(f, n, x) }; };
  const L: Item[] = [item(1)], has = f.assets!.length > 0;
  if (r.lines.length) L.push(item(3));
  if (can('commerce')) for (const p of reqPurs(r).reverse()) L.push(...purItems(p).map((x) => (reqPurs(r).length > 1 ? { ...x, t: x.t + ', ' + p.no } : x)));
  if (has && d(f, 8).date) L.push(item(8)); if (r.prep || has) L.push(item(9)); if (r.issue || r.lines.some((l) => l.st === 'Готово к выдаче')) L.push(item(10)); if (has) L.push(item(11)); if (r.lines.some((l) => l.st === 'Возвращено')) L.push(item(12));
  // Stages of the former process that have their own data stay readable as they were filled in.
  if (r.old) { const o = { id: r.id, no: r.no, year: r.year, created: r.created, log: r.log, assets: f.assets, ...r.old }; for (const s of ST) if (r.old.d[s.n] && !L.some((x) => x.k === 's' + s.n) && s.n < 11) L.push({ k: 'old' + s.n, t: s.doc + ' (прежний процесс)', no: s.code + '-' + rno(r), tpl: 's' + s.n, html: () => docFor(o, s.n, d(o, s.n)), data: () => reqData(o, s.n, d(o, s.n)) }); }
  return <DocView items={L} refId={r.id} />;
}
