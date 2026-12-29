// Hash routing: a section name, #z-<request id> #p-<purchase id>, #i-<stocktaking id> or #a-<inventory number>. Unsaved changes hold every way out.
import { useSyncExternalStore } from 'react';
import { toast } from '../lib/store';
import { can, scope } from '../lib/roles';

export const VIEWS = ['obzor', 'doska', 'zakupki', 'budget', 'reestr', 'skan', 'inventar', 'shtat', 'otchety', 'dokumenty', 'spravochnik', 'nastroiki', 'operacii', 'zhurnal', 'korzina'] as const;
/** Sections a role works with; the data itself is limited by the rules on the server. */
export const sees = (v: string) => ({ zakupki: can('commerce'), budget: can('commerce'), operacii: can('commerce'), zhurnal: can('journal'), korzina: can('req.delete'), reestr: scope() !== 'own', inventar: can('all'), shtat: scope() !== 'own', otchety: can('export'), spravochnik: can('all'), nastroiki: can('all') } as Record<string, boolean>)[v] ?? true;
export const go = (h: string) => { location.hash = h; };

/** Set while a form has unsaved changes; leaving asks for a second click. */
export const leave = { dirty: false, warned: false };
/** True when it is fine to leave now; otherwise warns and lets the next try through. */
export function mayLeave() {
  if (leave.dirty && !leave.warned) {
    leave.warned = true; setTimeout(() => { leave.warned = false; }, 6000);
    toast('Есть несохранённые изменения. Нажмите ещё раз, чтобы уйти без сохранения', 6000);
    return false;
  }
  leave.warned = false; leave.dirty = false;
  return true;
}

let at = location.hash.slice(1);
const subs = new Set<() => void>();
addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (h === at) return;
  // The browser's own Back button gets here without asking: put the address back and warn.
  if (!mayLeave()) { history.pushState(null, '', '#' + at); return; }
  at = h; for (const f of subs) f();
});
export const useHash = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => at);
