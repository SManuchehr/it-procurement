// Documents of a request or purchase, filled in from the data. Every downloaded text is kept with its date and version.
import { useEffect, useRef, useState } from 'react';
import { act, listDocs, S } from '../lib/store';
import { saveDoc } from '../lib/docs';
import { reqItems, type DocItem } from '../lib/doclist';
import { fillTpl } from '../lib/templates';
import { can, scope, writer } from '../lib/roles';
import { LOGO_B64 } from '../lib/logo';
import type { Req } from '../lib/model';
import { uid } from '../lib/util';
import { Paper, type PaperHandle } from './Paper';
import { tag } from './bits';
import { btn, cx, note, panel } from '../ui';

interface Ver { id: string; key: string; title: string; ver: number; name: string; at: string; html: string }
const LOGO = '{{logo}}';

export function DocView({ items, refId }: { items: DocItem[]; /** Record the versions belong to; without it they are not kept. */ refId?: string }) {
  const [k, setK] = useState(items[0]?.k), it = items.find((x) => x.k === k) || items[0], paper = useRef<PaperHandle>(null), [V, setV] = useState<Ver[]>([]), [old, setOld] = useState<Ver | null>(null);
  const load = () => { if (refId && can('commerce')) listDocs('docs', 'ref', refId).then((L) => setV(L as Ver[])).catch(() => {}); };
  useEffect(load, [refId]);
  if (!it) return <p className="text-mute">Документы появятся, когда будут данные для них.</p>;
  const mine = V.filter((v) => v.key === it.k).sort((a, b) => b.ver - a.ver || (a.at < b.at ? 1 : -1)), html = old ? old.html.split(LOGO).join(LOGO_B64) : it.html(), own = !old && !!S.tpl[it.tpl];
  const keep = async () => {
    const body = (paper.current?.html() || html).split(LOGO_B64).join(LOGO);
    if (!refId || own || old || scope() === 'own' || !writer() || body.length > 600000 || mine[0]?.html === body) return;
    if ((await act(async (t) => { t.put('docs', uid(), { ref: refId, key: it.k, title: it.t, ver: (mine[0]?.ver || 0) + 1, name: t.me.name, html: body }); })) !== undefined) load();
  };
  const dl = async () => {
    if (own && (await fillTpl(it.tpl, it.t + ' ' + it.no, it.data()))) return;
    saveDoc(it.t, it.no, paper.current?.html() || html); await keep();
  };
  const side = items.length > 1 || mine.length > 0;
  return (
    <div className={cx('grid items-start gap-4', side && 'lg:grid-cols-[250px_minmax(0,1fr)]')}>
      {side && <nav className={cx(panel, 'grid gap-0.5 p-2!')} aria-label="Документы">
        {items.length > 1 && items.map((x) => <button key={x.k} type="button" aria-current={x.k === it.k ? 'page' : undefined} className={cx('h-auto justify-start border-transparent px-3 py-2 text-left leading-tight', x.k === it.k ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal')} onClick={() => { setOld(null); setK(x.k); }}>{x.t}</button>)}
        {mine.length > 0 && <div className={cx('px-3 pt-2.5 pb-1.5', items.length > 1 && 'mt-2 border-t border-t-rule')}><span className={note}>Сохранённые версии</span>{mine.map((v) => <button key={v.id} type="button" className={cx(btn.link, 'mt-1 block text-left text-xs')} aria-pressed={old?.id === v.id} onClick={() => setOld(old?.id === v.id ? null : v)}>№ {v.ver} от {new Date(v.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}, {v.name}</button>)}</div>}
      </nav>}
      <div className="min-w-0">{old && <p className="mb-2 rounded-lg bg-waitbg px-3 py-2">Показана версия № {old.ver}. <button type="button" className={btn.link} onClick={() => setOld(null)}>Вернуться к текущим данным</button></p>}
        <Paper ref={paper} resetKey={it.k + (old?.id || '')} html={html} doc={old ? { ...it, tpl: '' } : it} onOut={keep} onDownload={dl} title={<>{items.length > 1 && it.t + ' '}{own && <span className={tag.ok}>свой шаблон</span>}</>} /></div>
    </div>
  );
}
export const ReqDocs = ({ r }: { r: Req }) => <DocView items={reqItems(r)} refId={r.id} />;
