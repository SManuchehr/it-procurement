// What the sticker of a manufacturer says: serial number, maker, model. Works on the barcodes and the text read from a photo.
import { norm } from './util';
import { INVRE, codeOf } from './invno';
import type { Asset } from './model';

/** Our label rather than a barcode of the manufacturer. */
export const isLabel = (t: string) => /#a-|\/assets\//i.test(t) || (/^NT-/i.test(codeOf(t)) && INVRE.test(codeOf(t).toUpperCase()));
/** What a maker prints: links are of no use, "S/N:" in front is not part of the number. */
export const serialOf = (t: string) => { const x = t.replace(/^\s*(s\/?n|serial( ?(no|number))?)\s*[:#]\s*/i, '').trim(); return /^[\x21-\x7e]{4,40}$/.test(x) && !/:\/\//.test(x) ? x : ''; };

export interface Sticker { /** The likely serial number first. */ sns: string[]; /** The first one was read as text, so 0 and O may be mixed up. */ guess?: boolean; type?: string; vendor?: string; model?: string; params?: string }
type Known = Pick<Asset, 'type' | 'vendor' | 'model' | 'params'>;

const flat = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Letters a camera mistakes for digits: only to compare a printed number with a barcode. */
const alike = (s: string) => flat(s).replace(/[OQD]/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2');
const KIND: [string, RegExp][] = [
  ['Док-станция', /\b(dock(ing)?|dock station)\b/i], ['Монитор', /\b(monitor|lcd display|display monitor)\b/i], ['Ноутбук', /\b(notebook|laptop|thinkpad|macbook|elitebook|probook|zbook|latitude|vivobook|zenbook|matebook)\b/i],
  ['МФУ', /\b(multifunction|mfp|all-in-one printer|i-sensys mf\w*)\b/i], ['Принтер', /\b(printer|laserjet)\b/i], ['Планшет', /\b(ipad|tablet)\b/i], ['Телефон', /\b(iphone|smartphone)\b/i],
  ['Гарнитура', /\b(headset|headphones)\b/i], ['Клавиатура', /\bkeyboard\b/i], ['Мышь', /\bmouse\b/i], ['ИБП', /\b(ups|uninterruptible)\b/i], ['Сетевое оборудование', /\b(router|access point|network switch)\b/i],
];
const ALIAS: [RegExp, string][] = [[/hewlett.?packard/i, 'HP'], [/\b(thinkpad|thinkvision|thinkcentre)\b/i, 'Lenovo'], [/\b(macbook|ipad|iphone|cupertino)\b/i, 'Apple'], [/\b(elitebook|probook|zbook|laserjet)\b/i, 'HP'], [/\blatitude\b/i, 'Dell'], [/i-sensys/i, 'Canon']];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function readSticker(text: string, codes: string[], known: Known[], vendors: string[]): Sticker {
  const out: Sticker = { sns: [] }, lines = text.split(/\n+/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), all = lines.join('\n');
  const sns = [...new Set(codes.filter((c) => !isLabel(c)).map(serialOf).filter(Boolean))];
  const said = /(?:\bS\s?[/\\|]\s?N\b|\bSN\b|\bserial\s*(?:no\.?|number|num\.?|#)?)\s*[).:;#=-]*\s*([A-Z0-9][A-Z0-9-]{4,24})\b/i.exec(all)?.[1], printed = said && /\d/.test(said) ? said.toUpperCase() : '';
  // A barcode is exact, the text is not: it tells which of several barcodes is the serial number. When none is, the one that is has not been read.
  if (sns.length) { const hit = printed && sns.find((x) => alike(x) === alike(printed) || alike(x).endsWith(alike(printed))); out.sns = hit ? [hit, ...sns.filter((x) => x !== hit)] : printed ? [printed, ...sns] : sns; if (!hit && printed) out.guess = true; }
  else if (printed) { out.sns = [printed]; out.guess = true; }
  if (!all) return out;

  // The same model is often in the register already: its card is more reliable than the text.
  const f = flat(all), same = known.filter((a) => { const m = flat(a.model || ''); return m.length >= 5 && /\d/.test(m) && f.includes(m); }).sort((a, b) => flat(b.model).length - flat(a.model).length)[0];
  if (same) {
    Object.assign(out, { type: same.type, vendor: same.vendor, model: same.model });
    const P = new Set(known.filter((a) => a.model === same.model && a.vendor === same.vendor).map((a) => a.params || '')); if (P.size === 1 && same.params) out.params = same.params;
    return out;
  }
  out.vendor = [...new Set(vendors)].filter((v) => v.trim().length > 1).map((v) => [v, all.search(new RegExp('(^|[^a-zа-я0-9])' + esc(v.trim()) + '($|[^a-zа-я0-9])', 'i'))] as const).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])[0]?.[0] || ALIAS.find(([re]) => re.test(all))?.[1];
  const m = /(?:^|\n|\s)(?:regulatory )?(?:model(?: ?(?:name|no\.?|number))?|product(?: name)?|m\/n|модель)\s*[.:#]+\s*([^\n]{2,60})/i.exec(all)?.[1];
  if (m) {
    const x = m.split(/\s+(?:s\/?n|serial|p\/?n|rating|input|product|made|mfg|date|rev)\b/i)[0].replace(/[|,;:\s]+$/, '').trim(), v = out.vendor;
    const y = v && norm(x).startsWith(norm(v) + ' ') ? x.slice(v.length).trim() : x; if (/[a-z0-9]{2}/i.test(y)) out.model = y;
  }
  out.type = KIND.find(([, re]) => re.test(all))?.[0];
  for (const k of ['vendor', 'model', 'type'] as const) if (!out[k]) delete out[k];
  return out;
}
