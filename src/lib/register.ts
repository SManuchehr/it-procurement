// Filters and order of the asset register.
import type { Asset } from './model';

export type By = 'type' | 'vendor' | 'dept' | 'holder';
export type Picks = Record<By, string>;
export const NOPICKS: Picks = { type: '', vendor: '', dept: '', holder: '' };
/** Stands for "the field is empty"; an empty pick means "any". */
export const NONE = '—';
const field = (a: Asset, k: By) => ((k === 'type' ? a.type || a.name : a[k]) || '').trim() || NONE;
export const picked = (a: Asset, p: Picks, skip?: By) => (Object.keys(p) as By[]).every((k) => k === skip || !p[k] || field(a, k) === p[k]);
/** Values of one filter with counts, among what the other filters leave. The chosen value stays even when nothing is left. */
export function choices(L: Asset[], p: Picks, k: By): [string, number][] {
  const m = new Map<string, number>(p[k] ? [[p[k], 0]] : []);
  for (const a of L) if (picked(a, p, k)) { const v = field(a, k); m.set(v, (m.get(v) || 0) + 1); }
  return [...m].sort((a, b) => (a[0] === NONE ? 1 : b[0] === NONE ? -1 : cmp(a[0], b[0])));
}

export type SortKey = 'inv' | 'type' | 'vendor' | 'model' | 'sn' | 'cond' | 'holder' | 'dept' | 'status' | 'acc' | 'war' | 'cost';
export interface Sort { k: SortKey; down: boolean }
const C = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' }), cmp = (a: string, b: string) => C.compare(a, b);
const val = (a: Asset, k: SortKey): string => String((k === 'type' ? a.type || a.name : a[k]) ?? '').trim();
/** Units without a value go last in both directions; equal ones follow the inventory number. */
export function sorted(L: Asset[], { k, down }: Sort): Asset[] {
  const d = down ? -1 : 1;
  return L.slice().sort((a, b) => {
    const x = val(a, k), y = val(b, k), no = (v: string) => !v || (k === 'cost' && !Number(v));
    if (no(x) || no(y)) return Number(no(x)) - Number(no(y)) || cmp(a.inv, b.inv);
    // Amounts in different currencies are not comparable: each currency goes on its own.
    const r = k === 'cost' ? cmp(a.cur || '', b.cur || '') || d * (Number(x) - Number(y)) : d * cmp(x, y);
    return r || cmp(a.inv, b.inv);
  });
}
