// Small helpers shared by data logic, documents and UI.

export const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const pad = (n: number | string) => String(n).padStart(2, '0');

export const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};

/** ISO date (yyyy-mm-dd) to dd.mm.yyyy */
export const fd = (s?: string | null) => {
  if (!s) return '';
  const p = String(s).split('-');
  return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : String(s);
};

export const addDays = (s: string | undefined, n: number | string | undefined) => {
  const [y, m, d] = (s || today()).split('-').map(Number);
  const t = new Date(y, m - 1, d + Number(n || 0));
  return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
};

export const addMonths = (s: string | undefined, n: number | string | undefined) => {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1 + Number(n || 0), d);
  return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
};

/** Days from today to the date; negative when it has passed, null without a date. */
export const daysTo = (s?: string | null): number | null => {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d).getTime() - t.getTime()) / 864e5);
};

export const money = (n: unknown) => (Number(n) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 });

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o));

/** "Иванов Иван Иванович" -> "Иванов И.И." */
export const short = (s?: string) => {
  const p = String(s || '').trim().split(/\s+/);
  return p.length > 1 ? p[0] + ' ' + p.slice(1).map((x) => x[0] + '.').join('') : p[0] || '—';
};

/** Lowercase, Tajik letters folded to Russian, ё -> е, spaces collapsed. */
export const norm = (x: unknown) =>
  String(x || '')
    .toLowerCase()
    .replace(/ғ/g, 'г')
    .replace(/ҳ/g, 'х')
    .replace(/ҷ/g, 'дж')
    .replace(/ӯ/g, 'у')
    .replace(/ӣ/g, 'и')
    .replace(/қ/g, 'к')
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();

/** Every word of the query occurs somewhere in the fields. */
export const match = (q: string, ...fields: unknown[]) => { const t = norm(fields.filter(Boolean).join(' ')); return norm(q).split(' ').every((w) => t.includes(w)); };

/** 1 день, 2 дня, 5 дней */
export const days = (n: number) => { const a = Math.abs(n) % 100, b = a % 10; return Math.abs(n) + ' ' + (a > 10 && a < 20 ? 'дней' : b === 1 ? 'день' : b > 1 && b < 5 ? 'дня' : 'дней'); };

/** Surname + first name key for matching people. */
export const nk = (x: unknown) => norm(x).split(' ').slice(0, 2).join(' ');

export const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '_');

export const csvCell = (v: unknown) => '"' + String(v ?? '').replace(/"/g, '""') + '"';

/** Date in any common form (ISO, Excel serial, dd.mm.yyyy) to ISO. */
export function isoDate(v: unknown): string {
  const t = String(v || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return t.slice(0, 10);
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5).toISOString().slice(0, 10);
  m = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2,4})/);
  if (m) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return '';
}
