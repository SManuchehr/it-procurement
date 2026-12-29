// Copy of the whole database in one file, loading it back, moving records of version 3 and going back to them.
import { listDocs, pricesInside, rawReqs, readDoc, runNow, S } from './store';
import { need, type Col, type Doc, type T } from './db';
import { grades0 } from './grades';
import { upgradeAll } from './migrate';
import { clone } from './util';
import { oldNumbers, seqOf } from './invno';
import { renumber } from './ops';

const strip = (m: Record<string, any>) => Object.fromEntries(Object.entries(m).map(([k, { legacy: _l, ...v }]) => [k, v]));
/** Everything in the state. Before the move the file has the old records exactly as they are. */
export const backup = () => ({
  app: 'it-procurement', v: 4, at: new Date().toISOString(), old: S.legacy, org: S.org, dict: S.dict, grades: S.grades, posGrade: S.posGrade,
  reqs: S.legacy ? strip(rawReqs.requests) : S.reqs, assets: S.legacy ? strip(rawReqs.assets) : S.assets, staff: S.staff, tpl: S.tpl,
  purs: S.purs, buds: S.buds, ledger: S.ledger, sups: S.sups, rates: S.rates, journal: S.journal, rights: S.rights, checks: S.checks, repairs: S.repairs, trash: S.trash,
});

/** The state plus what is not kept in it: the whole journal, versions of documents, offer files, originals of version 3. */
export async function fullBackup() {
  const map = async (c: string) => Object.fromEntries((await listDocs(c)).map(({ ts: _ts, ...x }) => [x.id, x])), [journal, docs, archive, files, inv] = await Promise.all(['journal', 'docs', 'archive', 'files', 'inv'].map(map));
  for (const f of Object.values<any>(files)) f.body = (await Promise.all(Array.from({ length: f.parts }, (_, i) => readDoc(`files/${f.id}/parts/${i}`)))).map((p) => p?.b || '');
  return { ...backup(), journal, docs, archive, files, inv };
}

type Step = (t: T) => Promise<void>;
/** Many small transactions: each record is moved completely or not at all, and the work can be started again. */
async function each(L: [string, Step][], tick: (n: number, all: number) => void) {
  const bad: string[] = []; let n = 0;
  for (let i = 0; i < L.length; i += 6) { await Promise.all(L.slice(i, i + 6).map(async ([name, f]) => { try { await runNow(f); } catch (e: any) { bad.push(name + ': ' + (e.code || e.message)); } tick(++n, L.length); })); }
  return bad;
}
const top = (L: any[], y: number, f: (x: any) => number) => L.filter((x) => x.year === y || seqOf(x.inv)?.year === y).reduce((m, x) => Math.max(m, f(x) || 0), 0);
const counters = (reqs: any[], assets: any[], purs: any[] = [], ledger: any[] = []): [string, Step][] => {
  const out: [string, number][] = [];
  for (const y of new Set([new Date().getFullYear(), ...reqs.map((r) => r.year), ...assets.map((a) => seqOf(a.inv)?.year || 0)])) {
    out.push(['bud-' + y, ledger.reduce((m, o) => { const n = /^БО-(\d+)-(\d+)$/.exec(o.no || ''); return n && Number(n[1]) === y ? Math.max(m, Number(n[2])) : m; }, 0)], ['req-' + y, top(reqs, y, (r) => r.no)], ['inv-' + y, top(assets, y, (a) => seqOf(a.inv)?.n || 0)], ['pur-' + y, top(purs, y, (p) => parseInt(String(p.no).split('-').pop()!))]);
  }
  return out.filter(([, n]) => n > 0).map(([k, n]) => [k, async (t) => { const c = await t.get('counters', k); if (!c || c.n < n) t.put('counters', k, { n: c ? Math.min(n, c.n + 200) : n }); }]);
};

export const planMove = () => upgradeAll(clone(rawReqs.requests), clone(rawReqs.assets));
/** Move records of version 3 to the new form. The original of each one stays in "archive". */
export async function moveAll(tick: (n: number, all: number) => void) {
  const u = planMove(), L: [string, Step][] = [];
  const one = (col: 'assets' | 'requests', id: string, next: Doc) => L.push([col + '/' + id, async (t) => {
    const was = await t.get(col, id); if (!was?.legacy) return;
    const { legacy: _l, ...o } = was; if (!(await t.get('archive', col + '~' + id))) t.put('archive', col + '~' + id, { col, key: id, json: JSON.stringify(o) });
    t.put(col, id, next); if (col === 'assets') t.note('Перевод данных', next.inv);
  }]);
  for (const [id, a] of Object.entries(u.assets)) if (rawReqs.assets[id].legacy) one('assets', id, a);
  for (const id of Object.keys(S.staff)) L.push(['staff/' + id, async (t) => { const p = await t.get('staff', id); if (p) t.put('staff', id, p); }]);
  L.push(...counters(Object.values(u.reqs), Object.values(u.assets)));
  if (!S.grades.length) L.push(['grades', async (t) => { t.put('settings', 'grades', { list: grades0() }); }]);
  // Requests go last: while one is left the application still offers to continue.
  let bad = await each(L, tick); if (bad.length) return bad; L.length = 0;
  for (const [id, r] of Object.entries(u.reqs)) if (rawReqs.requests[id].legacy) one('requests', id, r);
  bad = await each(L, tick); if (!bad.length) await runNow(async (t) => { t.put('settings', 'state', { v: 4, at: new Date().toISOString() }); t.note('Перевод данных', 'Данные переведены в формат версии 4'); });
  return bad;
}
/** Take the prices out of the cards. In groups, each with one line in the journal; can be started again. */
export async function movePrices(tick: (n: number, all: number) => void) {
  const ids = pricesInside(), L: [string, Step][] = [];
  for (let i = 0; i < ids.length; i += 20) { const part = ids.slice(i, i + 20); L.push(['Цены ' + (i + 1) + '–' + (i + part.length), async (t) => { for (const id of part) { const a = await t.get('assets', id); if (a) t.put('assets', id, a); } t.note('Перенос цен', 'Карточек: ' + part.length); }]); }
  return each(L, tick);
}
/** Give every unit a number in the present format. In small groups; what is done is not repeated when started again. */
export async function renumberAll(tick: (n: number, all: number) => void) {
  const N = oldNumbers(), L: [string, Step][] = [];
  for (let i = 0; i < N.length; i += 5) { const part = N.slice(i, i + 5); L.push([part[0].a.inv + ' – ' + part[part.length - 1].a.inv, async (t) => { for (const { a, to } of part) await renumber(t, a.id, to, 'Единый формат номеров'); }]); }
  return each(L, tick);
}
/** Put the originals back for version 3.2. Work done after the move stays in the database but version 3.2 does not see it. */
export async function moveBack(originals: Doc[], tick: (n: number, all: number) => void) {
  return each(originals.map((x) => [x.col + '/' + x.key, async (t) => {
    const now = await t.get(x.col as Col, x.key), rev = (now?.rev || 0) + 1, at = new Date().toISOString();
    t.putRaw(x.col + '/' + x.key, x.col === 'assets' ? { json: x.json, res: '', rev, op: t.op, by: t.me.email, at } : { json: x.json, creator: now?.creator ?? '', rev, by: t.me.email, at }); t.note('Откат данных', x.col + '/' + x.key);
  }]), tick);
}

/** Look into a file before loading it. */
export function readCopy(text: string) {
  const j = JSON.parse(text); need(j && typeof j === 'object' && (j.reqs || j.assets || j.staff), 'Файл не похож на копию этого приложения');
  if (!(j.v >= 4) || j.old) { const mark = (m: any) => Object.fromEntries(Object.entries<any>(m || {}).map(([k, v]) => [k, { ...v, legacy: true }])); Object.assign(j, upgradeAll(mark(j.reqs), mark(j.assets))); }
  const row = (l: string, a: any, now: object): [string, number, number] => { const k = Object.keys(a || {}); return [l, k.length, k.filter((x) => x in now).length]; };
  return { j, rows: [row('Заявки', j.reqs, S.reqs), row('Оборудование', j.assets, S.assets), row('Сотрудники', j.staff, S.staff), row('Шаблоны', j.tpl, S.tpl), row('Поставщики', j.sups, S.sups), row('Закупки', j.purs, S.purs), row('Бюджеты', j.buds, S.buds), row('Операции бюджета', j.ledger, S.ledger)] };
}
/** Records of the copy replace the present ones. What was deleted after the copy was made lies in the trash and does not come back by itself. Money records are never rewritten: only missing ones are added. */
export async function loadCopy(j: any, tick: (n: number, all: number) => void) {
  const L: [string, Step][] = [], bin = (col: Col, id: string) => !!S.trash[(col === 'settings/org/templates' ? 'tpl' : col) + '~' + id], over = (col: Col, m: any) => { for (const [id, o] of Object.entries<any>(m || {})) if (!bin(col, id)) L.push([col + '/' + id, async (t) => { await t.get(col, id); t.put(col, id, clone(o)); if (col === 'assets') t.note('Из копии', o.inv); }]); };
  const add = (col: Col, m: any) => { for (const [id, o] of Object.entries<any>(m || {})) if (!bin(col, id)) L.push([col + '/' + id, async (t) => { if (await t.get(col, id)) return; const x = { ...clone(o), restored: true }; delete x.ts; t.put(col, id, x); }]); };
  over('assets', j.assets); over('requests', j.reqs); over('staff', j.staff); over('settings/org/templates', j.tpl); over('suppliers', j.sups); over('rights', j.rights);
  add('rates', j.rates); add('ledger', j.ledger); add('budgets', j.buds); add('purchases', j.purs); add('checks', j.checks); add('journal', j.journal); add('repairs', j.repairs); add('inv', j.inv);
  // What is in the trash of the copy comes back to the trash, unless the record itself is here.
  const here: Record<string, object> = { requests: S.reqs, assets: S.assets, staff: S.staff, suppliers: S.sups, purchases: S.purs, budgets: S.buds, checks: S.checks, repairs: S.repairs, rates: S.rates, rights: S.rights, tpl: S.tpl };
  add('trash', Object.fromEntries(Object.entries<any>(j.trash || {}).filter(([, x]) => !(x.key in (here[x.col] || {})))));
  add('docs', j.docs); add('archive', j.archive);
  for (const [id, { body, ...f }] of Object.entries<any>(j.files || {})) L.push(['files/' + id, async (t) => { if (await t.get('files', id)) return; t.put('files', id, f); (body as string[]).forEach((b, i) => t.put(`files/${id}/parts`, String(i), { b })); }]);
  for (const [id, v] of [['org', j.org], ['dicts', j.dict], ['grades', j.grades?.length ? { list: j.grades, pos: j.posGrade || {} } : null]] as [string, any][]) if (v) L.push(['settings/' + id, async (t) => { t.put('settings', id, clone(v)); }]);
  L.push(...counters(Object.values(j.reqs || {}), Object.values(j.assets || {}), Object.values(j.purs || {}), Object.values(j.ledger || {})));
  return each(L, tick);
}
