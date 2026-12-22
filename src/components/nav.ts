// Hash routing: #doska, #reestr, #shtat, #otchety, #spravochnik, #nastroiki, #z-<request id>.
import { useSyncExternalStore } from 'react';

export const VIEWS = ['doska', 'reestr', 'shtat', 'otchety', 'spravochnik', 'nastroiki'] as const;
export const go = (h: string) => { location.hash = h; };
const sub = (f: () => void) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); };
export const useHash = () => useSyncExternalStore(sub, () => location.hash.slice(1));

/** Set while a form has unsaved changes; leaving asks for a second click. */
export const leave = { dirty: false, warned: false };
