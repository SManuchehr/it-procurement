// Hash routing: #doska, #reestr, #shtat, #otchety, #spravochnik, #nastroiki, #z-<request id>.
import { useSyncExternalStore } from 'react';
import { S, toast } from '../lib/store';

export const VIEWS = ['doska', 'reestr', 'shtat', 'otchety', 'spravochnik', 'nastroiki'] as const;
export const go = (h: string) => { location.hash = h; };
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
export const useHash = () => useSyncExternalStore(sub, () => location.hash.slice(1));

/** Set while a form has unsaved changes; leaving asks for a second click. */
export const leave = { dirty: false, warned: false };
/** True when it is fine to leave now; otherwise warns and lets the next try through. */
export function mayLeave() {
  if (leave.dirty && !leave.warned) {
    leave.warned = true; setTimeout(() => { leave.warned = false; }, 6000);
    toast('Есть несохранённые изменения. Нажмите ещё раз, чтобы уйти без сохранения', 6000);
    return false;
  }
  leave.warned = false;
  return true;
}
/** Viewers only look; everyone else (and local mode without accounts) can edit. */
export const canEdit = () => !S.me || S.me.role !== 'viewer';
export const isAdmin = () => !S.me || S.me.role === 'admin';
