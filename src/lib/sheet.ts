// The register as an Excel file to fill in, and the way back: what every row would change, before anything is written.
import { act, S } from './store';
import { can } from './roles';
import { dictList } from './logic';
import { addUnits, checkSn, FILL, fillAssets, type Filled, type FillKey } from './ops';
import { CURS } from './money';
import { COND, OFF, type Asset } from './model';
import { fd, isoDate, norm } from './util';
import { tableXlsx, type Col } from './xlsx';

type Key = FillKey | 'inv' | 'holder';
const COLS: [Key, RegExp, Col][] = [
  ['inv', /^инв/, ['Инв. номер', 20, 'look']], ['holder', /^(пользователь|сотрудник|фио)/, ['Пользователь', 30, 'look']], ['type', /^(тип|наименование)/, ['Тип', 18, 'fill']], ['vendor', /^(производитель|бренд)/, ['Производитель', 16, 'fill']], ['model', /^модель/, ['Модель', 30, 'fill']],
  ['sn', /^(сер(ийный|\.)|s\/?n|с\/н)/, ['Серийный номер', 24, 'fill']], ['loc', /^(место|кабинет)/, ['Место', 22, 'fill']], ['params', /^(параметры|характеристики)/, ['Параметры', 40, 'fill']], ['cond', /^состояние/, ['Состояние', 12, 'fill']],
  ['acc', /^(принято|дата (приобр|учет|покуп|постан))/, ['Принято на учёт', 16, 'fillDate']], ['war', /^гарантия/, ['Гарантия до', 14, 'fillDate']], ['cost', /^(стоимость|цена)/, ['Стоимость', 14, 'fillSum']], ['cur', /^валюта/, ['Валюта', 10, 'fill']],
];
const PRICE = ['cost', 'cur'], cols = () => COLS.filter(([k]) => !PRICE.includes(k) || can('commerce'));
export const sheetXlsx = (L: Asset[]): Blob => { const C = cols(); return tableXlsx('Реестр', C.map((c) => c[2]), L.filter((a) => a.status !== OFF && !a.sample).map((a) => C.map(([k]) => String(a[k] ?? '')))); };

export interface SheetRow { row: number; c: Partial<Record<Key, string>> }
/** Find the headings wherever they are; other columns are left alone. */
export function sheetRows(g: string[][]): SheetRow[] {
  const N = (c: string) => norm(c).replace(/[:*]+\s*$/, ''), at = g.findIndex((r) => r.some((c) => COLS[0][1].test(N(c))) && r.filter((c) => COLS.some(([, re]) => re.test(N(c)))).length > 1);
  if (at < 0) throw new Error('в файле нет заголовка «Инв. номер» на первом листе');
  const ix = cols().map(([k, re]) => [k, g[at].findIndex((c) => re.test(N(c)))] as const).filter(([, i]) => i >= 0);
  return g.slice(at + 1).map((r, i) => ({ row: at + i + 2, c: Object.fromEntries(ix.map(([k, j]) => [k, String(r[j] ?? '').replace(/\s+/g, ' ').trim()])) })).filter((r) => Object.values(r.c).some(Boolean));
}

const money = (x: string) => { let t = x.replace(/\s/g, ''); t = t.includes(',') && t.includes('.') ? t.replace(/,/g, '') : t.replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? String(Math.round(+t * 100) / 100) : ''; };
const day = (x: string) => { const d = isoDate(x), n = new Date(d + 'T00:00:00Z'); return d && !isNaN(+n) && n.toISOString().slice(0, 10) === d ? d : ''; };
/** Excel turns a long number into 1.23E+14 and the rest of it is lost. */
const BROKEN = /^\d([.,]\d+)?e\+\d+$/i;

export type Plan = { row: number; st: 'fill' | 'new' | 'same' | 'bad'; why: string; a?: Asset; v: Partial<Record<FillKey, string>>; was: Partial<Record<FillKey, string>>; over: FillKey[] };
/** Empty cells never erase anything. */
export function checkSheet(rows: SheetRow[], done = new Set<number>()): Plan[] {
  const by = new Map<string, Asset>(), A = Object.values(S.assets), seen = new Map<string, number>(), sns = new Map<string, number>();
  for (const a of A) for (const o of a.old || []) by.set(norm(o.inv), a); for (const a of A) by.set(norm(a.inv), a);
  const named = (list: string, x: string) => dictList(list).find((d) => norm(d) === norm(x)) || x;
  return rows.filter((r) => !done.has(r.row)).map(({ row, c }) => {
    const a = c.inv ? by.get(norm(c.inv)) : undefined, P: Plan = { row, st: 'bad', why: '', a, v: {}, was: {}, over: [] }, bad = (why: string): Plan => ({ ...P, why });
    if (c.inv && !a) return bad('Номера ' + c.inv + ' нет в реестре');
    if (a) { const was = seen.get(a.id); if (was) return bad(a.inv + ' уже есть в строке ' + was); seen.set(a.id, row); }
    for (const k of Object.keys(FILL) as FillKey[]) {
      const x = c[k]; if (!x) continue; const now = String(a?.[k] ?? ''); if (x === now) continue; let v = x;
      if (k === 'acc' || k === 'war') { v = day(x); if (!v) return bad('Непонятная дата: ' + x); if (k === 'acc' && now && v !== now) return bad('Дата учёта уже указана (' + fd(now) + ') и из файла не меняется'); }
      if (k === 'cost') { v = money(x); if (!v) return bad('Непонятная стоимость: ' + x); if (now && Number(now) === Number(v)) continue; }
      if (k === 'cur') { v = x.toUpperCase(); if (![...CURS, S.org.cur].includes(v)) return bad('Неизвестная валюта: ' + x); if (!c.cost && !a?.cost) continue; }
      if (k === 'cond') { v = COND.find((z) => norm(z) === norm(x)) || (/^б\s?\/?\s?у$/.test(norm(x)) ? COND[1] : ''); if (!v) return bad('Состояние: ' + COND.join(' или ')); }
      if (k === 'sn' && BROKEN.test(x)) return bad('Excel испортил серийный номер (' + x + '). Сделайте ячейку текстовой и введите его заново');
      if (k === 'type') v = named('types', x); if (k === 'vendor') v = named('vendors', x); if (k === 'loc') v = named('locs', x);
      if (v === now) continue;
      P.v[k] = v; P.was[k] = now; if (now) P.over.push(k);
    }
    if (P.v.cost && !P.v.cur && !a?.cur) { P.v.cur = S.org.cur; P.was.cur = ''; }
    if (P.v.sn) { const k = norm(P.v.sn), was = /^б\/?н$/.test(k) ? 0 : sns.get(k); if (was) return bad('Серийный номер ' + P.v.sn + ' уже есть в строке ' + was); sns.set(k, row); try { checkSn([P.v.sn], a?.id); } catch (e: any) { return bad(e.message); } }
    if (!a) return P.v.type ? { ...P, st: 'new' } : bad('Укажите инв. номер, а для новой единицы тип');
    if (!Object.keys(P.v).length) return { ...P, st: 'same' };
    return a.status === OFF ? bad(a.inv + ': оборудование списано') : { ...P, st: 'fill' };
  });
}
/** Places that are not in the reference list yet: often a slip of the hand. */
export const newPlaces = (L: Plan[]) => { const D = dictList('locs').map(norm); return [...new Set(L.map((p) => p.v.loc || '').filter((x) => x && !D.includes(norm(x))))]; };

const GROUP = 20;
/** In groups; stops at the first refusal. Rows already written drop out of the plan by themselves, new units are remembered in "done". */
export async function applySheet(L: Plan[], done: Set<number>, tick: (n: number) => void): Promise<{ n: number; inv: string[]; ok: boolean }> {
  const out = { n: 0, inv: [] as string[], ok: true };
  for (const st of ['fill', 'new'] as const) {
    const M = L.filter((p) => p.st === st);
    for (let i = 0; i < M.length; i += GROUP) {
      const part = M.slice(i, i + GROUP), r = st === 'fill' ? await act(async (t) => { await fillAssets(t, part.map((p): Filled => ({ id: p.a!.id, v: p.v, was: p.was })), 'Данные из Excel'); return [] as string[]; }) : await act((t) => addUnits(t, part.map((p) => ({ acc: new Date().toLocaleDateString('sv-SE'), ...p.v })), 'Из файла Excel'));
      if (r === undefined) return { ...out, ok: false };
      if (st === 'new') { part.forEach((p) => done.add(p.row)); out.inv.push(...r); }
      out.n += part.length; tick(out.n);
    }
  }
  return out;
}
