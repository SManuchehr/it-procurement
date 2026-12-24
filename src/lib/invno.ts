// Inventory numbers: their format and categories, the link inside a QR code, finding a unit by what was scanned.
// A number always ends with "-<year>-<sequence>": the sequence is one for all categories, firestore.rules check it against the counter.
import { S } from './store';
import { norm } from './util';
import { OFF, type Asset, type Move } from './model';

export interface Cat { code: string; name: string; types: string[] }
export interface NumCfg { /** Put the category into the number. */ cat: boolean; digits: number; /** Code for types that are in no category. */ other: string; cats: Cat[] }

export const NUM0: NumCfg = {
  cat: true, digits: 4, other: 'IT',
  cats: [
    { code: 'NB', name: 'Ноутбуки', types: ['Ноутбук'] }, { code: 'PC', name: 'Компьютеры', types: ['Системный блок', 'Моноблок'] }, { code: 'MON', name: 'Мониторы', types: ['Монитор'] },
    { code: 'PRN', name: 'Печать', types: ['МФУ', 'Принтер'] }, { code: 'NET', name: 'Сетевое оборудование', types: ['Сетевое оборудование'] }, { code: 'TEL', name: 'Телефоны и планшеты', types: ['Телефон', 'Планшет'] },
    { code: 'UPS', name: 'ИБП', types: ['ИБП'] }, { code: 'ACC', name: 'Аксессуары', types: ['Гарнитура', 'Клавиатура', 'Мышь', 'Клавиатура и мышь', 'Док-станция', 'Кронштейн', 'Стилус'] },
  ],
};
export const numCfg = (): NumCfg => ({ ...NUM0, ...(S.org.num || {}) });
export const catOf = (type?: string, c = numCfg()): Cat => c.cats.find((x) => x.types.some((t) => norm(t) === norm(type || ''))) || { code: c.other, name: 'IT-оборудование', types: [] };
export const numText = (type: string, year: number, n: number, c = numCfg(), prefix = S.org.prefix || 'IT') => [prefix, c.cat ? catOf(type, c).code : '', year, String(n).padStart(c.digits, '0')].filter(Boolean).join('-');
/** Year and sequence of a number; numbers given by hand may have none. */
export function seqOf(inv?: string): { year: number; n: number } | null { const m = /-(\d{4})-(\d{1,9})$/.exec(inv || ''); return m ? { year: Number(m[1]), n: Number(m[2]) } : null; }

/** The highest sequence of a year among present and former numbers. */
export const topSeq = (y: number) => Object.values(S.assets).flatMap((a) => [a.inv, ...(a.old || []).map((o) => o.inv)]).map(seqOf).reduce((m, x) => (x?.year === y ? Math.max(m, x.n) : m), 0);
/** Only to show in the settings: the counter has the last word. */
export const nextSeq = () => topSeq(new Date().getFullYear()) + 1;

/** Units whose number is not in the present format, with the number they would get. The year and the sequence stay, so nothing new is taken from the counter. */
export function oldNumbers(): { a: Asset; to: string }[] {
  const A = Object.values(S.assets), used = new Set(A.flatMap((a) => [a.inv, ...(a.old || []).map((o) => o.inv)]).map((x) => x.toUpperCase()));
  return A.filter((a) => a.status !== OFF && !a.sample).flatMap((a) => { const q = seqOf(a.inv), to = q ? numText(a.type || a.name || '', q.year, q.n) : a.inv; if (to === a.inv || used.has(to)) return []; used.add(to); return [{ a, to }]; }).sort((x, y) => (x.a.inv < y.a.inv ? -1 : 1));
}
export const RENUM = 'Смена инвентарного номера';
/** The number a unit had when the movement was made: an act signed then must not change afterwards. */
export function invAt(a: Asset, m: Move): string {
  const H = a.hist || [], at = H.indexOf(m), i = at >= 0 ? at : H.findIndex((h) => h.a === m.a && h.d === m.d && (h.no || '') === (m.no || ''));
  return (i >= 0 && H.slice(i + 1).find((h) => h.a === RENUM)?.txt?.split(' → ')[0]) || a.inv;
}

const CODE = /^[A-Z0-9]{1,6}$/;
export const INVRE = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
/** What is wrong with the settings; empty when all is well. */
export function numErr(c: NumCfg, prefix: string): string {
  if (!/^[A-Z0-9]{1,8}$/.test(prefix)) return 'Префикс: от 1 до 8 латинских заглавных букв или цифр';
  if (!Number.isInteger(c.digits) || c.digits < 3 || c.digits > 8) return 'Цифр в номере должно быть от 3 до 8';
  const codes = [c.other, ...c.cats.map((x) => x.code)], bad = codes.find((x) => !CODE.test(x)); if (bad !== undefined) return 'Код «' + bad + '»: от 1 до 6 латинских заглавных букв или цифр';
  const twice = codes.find((x, i) => codes.indexOf(x) !== i); if (twice) return 'Код «' + twice + '» указан дважды';
  const t = c.cats.flatMap((x) => x.types.map(norm)), tt = c.cats.flatMap((x) => x.types).find((x) => t.filter((z) => z === norm(x)).length > 1); if (tt) return 'Тип «' + tt + '» стоит в двух категориях';
  return '';
}

/** Address the labels lead to. Fixed in the settings so that labels printed on any computer are the same. */
export const site = () => { const s = (S.org.site || (typeof location === 'undefined' ? '' : location.origin + location.pathname)).trim().replace(/[#?].*$/, '').replace(/index\.html$/, ''); return s.endsWith('/') ? s : s + '/'; };
export const siteErr = (s: string) => (!s || /^https:\/\/[^\s#?]+$/i.test(s) ? '' : 'Адрес должен начинаться с https://');
export const assetUrl = (inv: string) => site() + '#a-' + encodeURIComponent(inv);

/** Number inside a scanned link, or the text itself when it was typed. The link is only read, never opened. */
export function codeOf(text: string): string {
  const t = text.trim(), m = /(?:#a-|\/assets\/)([^/?#&\s]+)/i.exec(t);
  try { return (m ? decodeURIComponent(m[1]) : t).trim(); } catch { return t; }
}
/** By the present number, a former one, or the serial number. */
export function findUnit(text: string): Asset | undefined {
  const k = codeOf(text).toUpperCase(), A = Object.values(S.assets); if (!k) return undefined;
  return A.find((a) => a.inv.toUpperCase() === k) || A.find((a) => a.old?.some((o) => o.inv.toUpperCase() === k)) || (k.length > 3 ? A.find((a) => a.sn && norm(a.sn) === norm(k)) : undefined);
}
