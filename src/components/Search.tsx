// Quick search over requests, equipment and staff: Ctrl+K or the field in the side menu.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Search as Icon } from 'lucide-react';
import { S } from '../lib/store';
import { rno } from '../lib/logic';
import { can } from '../lib/roles';
import { offerOf } from './Purchases';
import { match } from '../lib/util';
import { aName, PST } from '../lib/model';
import { AssetTag, NowTag, PurTag } from './bits';
import { cx } from '../ui';
import { go, mayLeave } from './nav';
import { openMove } from './MoveDialog';
import { showPerson } from './Staff';

interface Hit { k: string; group: string; main: string; sub: ReactNode; run: () => void }

function find(raw: string): Hit[] {
  if (!raw.trim()) return [];
  const has = (...x: unknown[]) => match(raw, ...x);
  const R = Object.values(S.reqs).filter((r) => has(rno(r), r.emp, r.dept, r.pos)).slice(0, 6)
    .map((r) => ({ k: 'r' + r.id, group: 'Заявки', main: '№ ' + rno(r) + ' · ' + (r.emp || 'без сотрудника'), sub: <NowTag r={r} />, run: () => go('z-' + r.id) }));
  const A = Object.values(S.assets).filter((a) => has(a.inv, a.sn, aName(a), a.params, a.holder, a.dept)).slice(0, 6)
    .map((a) => ({ k: 'a' + a.id, group: 'Оборудование', main: a.inv + ' · ' + aName(a), sub: a.holder || <AssetTag a={a} />, run: () => openMove(a.id) }));
  const P = Object.values(S.staff).filter((p) => p.name && has(p.name, p.pos, p.posTj)).slice(0, 6)
    .map((p) => ({ k: 'p' + p.id, group: 'Сотрудники', main: p.name!, sub: p.gone ? 'уволен(а)' : p.pos || '', run: () => { showPerson(p.id); go('shtat'); } }));
  const Z = can('commerce') ? Object.values(S.purs).filter((p) => has(p.no, p.emp, offerOf(p)?.sup)).slice(0, 6).map((p) => ({ k: 'z' + p.id, group: 'Закупки', main: p.no + ' · ' + (offerOf(p)?.sup || p.emp), sub: <PurTag st={p.status} />, run: () => go('p-' + p.id) })) : [];
  return [...R, ...Z, ...A, ...P];
}

export function Search({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState(''), [i, setI] = useState(0), list = useRef<HTMLDivElement>(null), inp = useRef<HTMLInputElement>(null);
  const hits = find(q);
  useEffect(() => { const was = document.activeElement as HTMLElement | null; inp.current?.focus(); return () => was?.focus?.(); }, []);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [i]);
  const run = (h?: Hit) => { if (!h || (!h.k.startsWith('a') && !mayLeave())) return; onClose(); setTimeout(h.run, 0); };
  return (
    <div className="fixed inset-0 z-10 bg-[rgb(12_17_34/.5)] px-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Поиск" className="mx-auto max-w-[620px] overflow-hidden rounded-xl bg-card shadow-pop">
        <div className="flex items-center gap-2.5 border-b border-b-rule px-4 text-mute"><Icon size={18} />
          <input ref={inp} className="min-h-13 border-0 bg-transparent px-0 text-base outline-none!" value={q} placeholder="Номер, сотрудник, модель, S/N, поставщик" aria-label="Поиск по системе" role="combobox" aria-expanded={hits.length > 0} aria-controls="srch" aria-activedescendant={hits[i] ? 's-' + hits[i].k : undefined}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
              else if (e.key === 'Tab') e.preventDefault();
              else if (e.key === 'Enter') { e.preventDefault(); run(hits[i]); }
              else if (hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setI((i + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length); }
            }} />
        </div>
        <div id="srch" ref={list} role="listbox" className="max-h-[56vh] overflow-y-auto p-1.5">
          {!q.trim() ? <p className="px-3 py-4 text-mute">Введите часть номера, фамилии, модели или серийного номера.</p>
            : !hits.length ? <p className="px-3 py-4 text-mute">Ничего не найдено. Проверьте написание или введите меньше букв.</p>
              : hits.map((h, k) => (
                <div key={h.k}>
                  {h.group !== hits[k - 1]?.group && <div className="px-3 pt-2.5 pb-1 text-2xs font-medium text-mute">{h.group}</div>}
                  <div id={'s-' + h.k} role="option" aria-selected={k === i} onMouseMove={() => i !== k && setI(k)} onClick={() => run(h)} className={cx('flex cursor-pointer items-baseline justify-between gap-4 rounded-lg px-3 py-2', k === i && 'bg-sel')}>
                    <span className="truncate font-medium">{h.main}</span><span className="max-w-[45%] shrink-0 truncate text-xs text-mute">{h.sub}</span>
                  </div>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
}
