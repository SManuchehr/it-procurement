// Hash routing: #doska, #reestr, #shtat, #otchety, #spravochnik, #nastroiki, #z-<request id>. Unsaved changes hold every way out.
import { useSyncExternalStore } from 'react';
import { S, toast } from '../lib/store';

export const VIEWS = ['doska', 'reestr', 'shtat', 'otchety', 'spravochnik', 'nastroiki'] as const;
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

/** Viewers only look; everyone else (and local mode without accounts) can edit. */
export const canEdit = () => !S.me || S.me.role !== 'viewer';
export const isAdmin = () => !S.me || S.me.role === 'admin';
