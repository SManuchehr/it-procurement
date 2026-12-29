// Figures of the overview page, counted from the register. Pure functions: the page only draws them.
import { isHeld } from './logic';
import { convert } from './money';
import { addMonths, today } from './util';
import { BAD, FIX, FREE, ISSUE, OFF, OUT, RES, USE, type Asset } from './model';

/** Where a unit is now: with people, free, reserved, needs hands (repair, broken, not checked after return). */
export type Place = 'use' | 'free' | 'res' | 'fix';
export const PLACES: [Place, string][] = [['use', 'У сотрудников'], ['free', 'Свободно'], ['res', 'В резерве'], ['fix', 'Ремонт и проверка']];
export const place = (a: Asset): Place | '' => (a.status === OFF ? '' : a.chk || a.status === FIX || a.status === BAD ? 'fix' : a.status === FREE ? 'free' : a.status === RES ? 'res' : 'use');

export interface Fleet { n: number; by: Record<Place, number>; types: { type: string; n: number; by: Record<Place, number> }[] }
const zero = (): Record<Place, number> => ({ use: 0, free: 0, res: 0, fix: 0 });
export function fleet(A: Asset[]): Fleet {
  const m = new Map<string, Record<Place, number>>(), by = zero(); let n = 0;
  for (const a of A) { const p = place(a), k = (a.type || a.name || '').trim() || '—'; if (!p) continue; if (!m.has(k)) m.set(k, zero()); m.get(k)![p]++; by[p]++; n++; }
  const types = [...m].map(([type, v]) => ({ type, by: v, n: v.use + v.free + v.res + v.fix })).sort((a, b) => b.n - a.n || a.type.localeCompare(b.type, 'ru'));
  return { n, by, types };
}

/** Months in a row, the present one last: units registered, handed out, taken back. */
export interface Month { m: string; in: number; out: number; back: number }
export function flow(A: Asset[], months = 12, now = today()): Month[] {
  const L: Month[] = Array.from({ length: months }, (_, i) => ({ m: addMonths(now.slice(0, 7) + '-01', i - months + 1).slice(0, 7), in: 0, out: 0, back: 0 })), at = new Map(L.map((x) => [x.m, x]));
  for (const a of A) for (const h of a.hist || []) {
    const x = at.get((h.d || '').slice(0, 7)); if (!x) continue;
    if (h.a === 'Постановка на учёт') x.in++; else if (h.a === ISSUE || h.a === 'Закрепление') x.out++; else if (h.a === 'Возврат на склад') x.back++;
  }
  return L;
}

/** Units with people by department, the largest first; those without a department go last under ''. */
export function byDept(A: Asset[]): [string, number][] {
  const m = new Map<string, number>(); for (const a of A) if (a.status === OUT || a.status === USE) { const k = (a.dept || '').trim(); m.set(k, (m.get(k) || 0) + 1); }
  return [...m].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || b[1] - a[1]);
}

/** Cost of everything on the books in one currency; blank counts the units without a price or a rate. */
export function worth(A: Asset[], cur: string): { sum: number; blank: number } {
  let sum = 0, blank = 0; for (const a of A) if (a.status !== OFF) { const n = Number(a.cost) || 0, v = n ? convert(n, a.cur || cur, cur) : null; if (v === null) blank++; else sum += v; }
  return { sum, blank };
}
export const holders = (A: Asset[]) => new Set(A.filter(isHeld).map((a) => a.holder)).size;

/** Top of the scale: a round number not below the largest value, dividing evenly into steps. */
export function scale(max: number): number[] {
  if (max <= 0) return [0, 1]; const raw = max / 4, p = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 5, 10].map((x) => x * p).find((x) => x >= raw)!);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}
