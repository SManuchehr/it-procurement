// Every document the application can prepare from its data: one list for the "Documents" section, requests and purchases.
import { S } from './store';
import { assetTable, docFor, H, KV, moveDoc, SG } from './docs';
import { mvData, mvId, reqData } from './templates';
import { PDOC, pdocs, purDoc } from './buydocs';
import { d, forms, holds, isHeld, isOpen, org, personByName, reqPurs, rno, staffReqs } from './logic';
import { checkDoc, scopeName } from './stocktake';
import { can, scope } from './roles';
import { esc, fd, match, nk, today } from './util';
import { aName, hasAct, MOVEDOC, ST, type Asset, type Move, type Purchase, type Req } from './model';

export type DocKind = 'person' | 'req' | 'pur' | 'move' | 'check';
export interface DocItem {
  k: string; t: string; no: string; /** The user's own Word template, when there is one for it. */ tpl: string; html: () => string; data: () => object;
  kind: DocKind; /** Whom or what it is about. */ sub: string; date: string; /** Record its saved versions belong to. */ ref?: string; /** Mail it is usually sent to. */ to?: string; /** The person, for sheets without a number. */ who?: string;
}
const mailOf = (name?: string) => personByName(name)?.mail || '', supMail = (n?: string) => Object.values(S.sups).find((s) => s.name === n)?.mail || '';
const day = (s?: string) => (s || '').slice(0, 10), about = (...x: (string | undefined)[]) => x.filter(Boolean).join(', ');

export const purItems = (p: Purchase): DocItem[] => pdocs(p).map((k) => {
  const [t, c, tpl] = PDOC[k], sup = p.offers[p.pick >= 0 ? p.pick : p.rec]?.sup;
  return { k: k + p.id, t, no: c + '-' + p.no.replace(/^ЗК-/, ''), tpl, kind: 'pur', ref: p.id, sub: about(k === 'kp' ? '' : sup, p.emp), to: k === 'ord' ? supMail(sup) : '', date: day({ kp: p.created, dec: p.decided?.at, ord: p.order?.ddate, act: p.recv?.date }[k]),
    html: () => purDoc(p, k), data: () => { const r = S.reqs[p.req]; if (!r) return {}; const f = forms(r, p), n = Number(tpl.slice(1)); return reqData(f, n, d(f, n)); } };
});

export function reqItems(r: Req): DocItem[] {
  const f = forms(r), L: DocItem[] = [], has = f.assets!.length > 0, base = { kind: 'req' as const, ref: r.id, sub: about(r.emp, r.dept) };
  const item = (n: number): DocItem => { const x = d(f, n), s = ST[n - 1]; return { ...base, k: 's' + n, t: s.doc, no: s.code + '-' + rno(r), tpl: 's' + n, to: n === 10 ? r.empMail || mailOf(r.emp) : '', date: day(x.date || (n < 4 ? r.created : '')), html: () => docFor(f, n, x), data: () => reqData(f, n, x) }; };
  L.push(item(1)); if (r.lines.length) L.push(item(3));
  if (can('commerce')) for (const p of reqPurs(r).reverse()) L.push(...purItems(p).map((x) => (reqPurs(r).length > 1 ? { ...x, t: x.t + ', ' + p.no } : x)));
  if (has && d(f, 8).date) L.push(item(8)); if (r.prep || has) L.push(item(9)); if (r.issue || r.lines.some((l) => l.st === 'Готово к выдаче')) L.push(item(10)); if (has) L.push(item(11)); if (r.lines.some((l) => l.st === 'Возвращено')) L.push(item(12));
  // Stages of the former process that have their own data stay readable as they were filled in.
  if (r.old) { const o = { id: r.id, no: r.no, year: r.year, created: r.created, log: r.log, assets: f.assets, ...r.old }; for (const s of ST) if (r.old.d[s.n] && !L.some((x) => x.k === 's' + s.n) && s.n < 11) L.push({ ...base, k: 'old' + s.n, t: s.doc + ' (прежний процесс)', no: s.code + '-' + rno(r), tpl: 's' + s.n, date: day(d(o, s.n).date), html: () => docFor(o, s.n, d(o, s.n)), data: () => reqData(o, s.n, d(o, s.n)) }); }
  return L;
}

export const moveItem = (a: Asset, m: Move): DocItem => ({ k: 'm-' + a.id + '-' + (m.no || m.a + m.d), t: MOVEDOC[m.a] || m.a, no: m.no || a.inv, tpl: mvId(m.a), kind: 'move', sub: about(m.emp || m.from?.holder, a.inv + ' ' + aName(a) + (m.with && m.with.length > 1 ? ' и ещё ' + (m.with.length - 1) : '')), to: mailOf(m.emp || m.from?.holder), date: day(m.d), html: () => moveDoc(a, m), data: () => mvData(a, m) });

/* ---------- by employee ---------- */
const who = (name: string) => { const p = personByName(name), a = holds(name)[0]; return { pos: p?.pos || a?.pos || '', dept: p?.dept || a?.dept || '' }; };
/** What a person holds today, on one sheet for the signature. */
export function holdDoc(name: string): string {
  const w = who(name);
  return H('Ведомость закреплённого оборудования', '', today()) + KV([['Сотрудник', name], ['Должность', w.pos], ['Подразделение', w.dept]]) + assetTable(holds(name), false)
    + '<p>Сотрудник подтверждает, что перечисленное оборудование находится у него, обязуется бережно его использовать и вернуть при увольнении или замене.</p>' + SG([['Сотрудник', name], ['IT-отдел', org().it]]);
}
export function leaveDoc(name: string, last: string): string {
  const w = who(name), L = holds(name), R = staffReqs({ name }).filter(isOpen);
  return H('Обходной лист', '', today()) + KV([['Сотрудник', name], ['Должность', w.pos], ['Подразделение', w.dept], ['Последний рабочий день', fd(last)]])
    + (L.length ? '<p>Необходимо сдать оборудование:</p>' + assetTable(L, false) : '<p>IT-оборудование за сотрудником не числится.</p>') + (R.length ? `<p>Открытые заявки: ${esc(R.map(rno).join(', '))}.</p>` : '')
    + SG([['Сотрудник', name], ['IT-отдел', org().it], ['Бухгалтерия', org().acc], ['HR', org().hr]]);
}
function personItems(): DocItem[] {
  const base = { no: '', tpl: '', kind: 'person' as const, date: today(), data: () => ({}) }, names = new Map<string, string>();
  for (const a of Object.values(S.assets)) if (isHeld(a) && !names.has(nk(a.holder))) names.set(nk(a.holder), a.holder);
  const L: DocItem[] = [...names].map(([k, n]) => ({ ...base, k: 'h-' + k, t: 'Ведомость закреплённого оборудования', who: n, sub: about(n, who(n).dept), to: mailOf(n), html: () => holdDoc(n) }));
  for (const p of Object.values(S.staff)) if (p.name && p.leave && !p.gone) L.push({ ...base, k: 'l-' + p.id, t: 'Обходной лист', who: p.name, sub: about(p.name, p.dept), to: p.mail, html: () => leaveDoc(p.name!, p.leave!) });
  return L.sort((a, b) => a.sub.localeCompare(b.sub, 'ru', { numeric: true }));
}

/** All documents this account may see; the newest first, sheets by employee on top. */
export function allDocs(): DocItem[] {
  const L: DocItem[] = [], add = (X: DocItem[], own = '') => L.push(...X.map((x) => (own ? { ...x, k: own + '-' + x.k } : x)));
  for (const r of Object.values(S.reqs)) add(reqItems(r).filter((x) => x.kind === 'req'), r.id);
  if (can('commerce')) for (const p of Object.values(S.purs)) add(purItems(p));
  // One act covers several units: it is listed once.
  const seen = new Set<string>(), me = scope() === 'own' ? nk(S.me?.name) : '';
  for (const a of Object.values(S.assets)) (a.hist || []).forEach((m) => {
    if (!hasAct(m) || (scope() === 'own' && ![m.emp, m.from?.holder].some((n) => nk(n) === me))) return;
    const k = m.no ? m.a + m.no : ''; if (k && seen.has(k)) return; seen.add(k); add([moveItem(a, m)]);
  });
  for (const c of Object.values(S.checks)) if (c.status === 'done') add([{ k: 'c-' + c.id, t: 'Акт инвентаризации', no: c.no, tpl: '', kind: 'check', sub: scopeName(c.scope), date: day(c.to), html: () => checkDoc(c), data: () => ({}) }]);
  return [...personItems(), ...L.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))];
}
export const findDocs = (L: DocItem[], kind: DocKind | 'all', q: string) => L.filter((x) => (kind === 'all' || x.kind === kind) && match(q, x.t, x.no, x.sub, fd(x.date)));
