// Sums are kept in hundredths as whole numbers; rates come from the "rates" list, never from the code.
import { S } from './store';
import { money } from './util';
import type { Budget } from './model';

export const CURS = ['TJS', 'USD', 'EUR', 'RUB', 'CNY', 'UZS'];
export const cents = (x: unknown) => Math.round((Number(x) || 0) * 100);
export const fromC = (n?: number) => (n || 0) / 100;
export const sumC = (n: number | undefined, cur?: string) => money(fromC(n)) + (cur ? ' ' + cur : '');
export const sum = (n: unknown, cur?: string) => money(n) + (cur ? ' ' + cur : '');
export const left = (b: Budget) => b.total - b.spent - b.reserved;

/** Latest known rate: how much of "to" one unit of "from" costs. */
export function rateFor(from: string, to: string, L = Object.values(S.rates)): { rate: number; date: string } | null {
  if (!from || !to) return null;
  if (from === to) return { rate: 1, date: '' };
  const x = L.filter((r) => (r.from === from && r.to === to) || (r.from === to && r.to === from)).sort((a, b) => (a.date === b.date ? ((a.at || '') < (b.at || '') ? 1 : -1) : a.date < b.date ? 1 : -1))[0];
  return x ? { rate: x.from === from ? x.rate : 1 / x.rate, date: x.date } : null;
}
export const convert = (n: number, from: string, to: string, L?: Parameters<typeof rateFor>[2]) => { const r = rateFor(from, to, L); return r ? n * r.rate : null; };
