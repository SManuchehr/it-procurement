// Photos of the condition of one unit: the latest ones at once, the former ones on demand, each with its date and author.
import { useState } from 'react';
import { Camera } from 'lucide-react';
import { act } from '../lib/store';
import { can } from '../lib/roles';
import { addPics, dropPic, MAXPICS } from '../lib/ops';
import { OFF, type Asset, type Pic } from '../lib/model';
import type { Photo } from '../lib/files';
import { fd } from '../lib/util';
import { AddPhotos, PhotoRow } from './Photos';
import { typed } from './bits';
import { sure } from './Sure';
import { btn, cx, lbl, note, panel } from '../ui';

const mayShoot = () => can('stock') || can('prep') || can('repair');

export function Pics({ a, className }: { a: Asset; className?: string }) {
  const [on, setOn] = useState(false), [L, setL] = useState<Photo[]>([]), [txt, setTxt] = useState(''), [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  const P = a.pics || [], ed = mayShoot() && a.status !== OFF; if (!can('all') || (!P.length && !ed)) return null;
  // Taken together: the same day, person and comment.
  const G: Pic[][] = []; for (const p of P.slice().reverse()) { const g = G[G.length - 1], z = g?.[0]; if (z && z.d === p.d && z.by === p.by && z.txt === p.txt) g.push(p); else G.push([p]); }
  const close = () => { setOn(false); setL([]); setTxt(''); typed.on = false; };
  const save = async () => { setBusy(true); const r = await act(async (t) => { await addPics(t, a.id, L, txt); return true; }, 'Фото сохранены'); setBusy(false); if (r) close(); };
  const drop = (p: Pic) => sure({ title: 'Удалить фото?', text: 'Вернуть его будет нельзя. В истории останется отметка об удалении.', bad: true, rows: [['Оборудование', a.inv], ['Снято', [fd(p.d), p.by].filter(Boolean).join(', ')]], ok: 'Удалить' }, () => act(async (t) => { await dropPic(t, a.id, p.id); return true; }, 'Фото удалено'));
  return (
    <section className={cx(panel, className)}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-base">Фото состояния</h2>{ed && !on && P.length < MAXPICS && <button type="button" onClick={() => setOn(true)}><Camera size={16} />Добавить фото</button>}</div>
      {on && <form className="mt-3 grid gap-3 border-b border-b-rule pb-4" onSubmit={(e) => { e.preventDefault(); if (L.length && !busy) save(); }}>
        <AddPhotos small list={L} set={(f) => { typed.on = true; setL(f); }} />
        <label><span className={lbl}>Комментарий</span><input className="w-full" maxLength={200} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Царапина на крышке, после возврата" /></label>
        <div className="flex flex-wrap gap-2"><button type="submit" className={btn.hot} disabled={busy || !L.length}>Сохранить фото</button><button type="button" disabled={busy} onClick={close}>Отмена</button></div>
      </form>}
      {!P.length && !on && <p className="mt-2 text-mute">Фото пока нет.</p>}
      {(all ? G : G.slice(0, 1)).map((g) => <PhotoRow key={g[0].id} ids={g.map((p) => p.id)} alt="Фото состояния" title={<span className={cx(note, 'font-normal wrap-anywhere')}>{[fd(g[0].d), g[0].by, g[0].txt].filter(Boolean).join(' · ')}</span>} onDrop={ed ? (id) => drop(g.find((p) => p.id === id)!) : undefined} />)}
      {G.length > 1 && <button type="button" className={cx(btn.link, 'mt-3')} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Скрыть прежние' : 'Показать прежние (' + (P.length - G[0].length) + ')'}</button>}
    </section>
  );
}
