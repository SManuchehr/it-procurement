// Business rules of the process: numbering, prefill, checks, finishing stages, movements.
import { S } from './store';
import { addDays, addMonths, daysTo, nk, norm, today, uid } from './util';
import { aName, ISSUE, SPEC, ST, type Asset, type Move, type Req, type StageData } from './model';

export const org = () => S.org;
export const rno = (r: Req) => r.year + '-' + String(r.no).padStart(3, '0');
export const reqAssets = (r: Req) => Object.values(S.assets).filter((a) => a.req === r.id || r.stock?.includes(a.id)).sort((a, b) => (a.inv < b.inv ? -1 : 1));
/** Saved data of stage n (empty object when not filled yet). */
export const d = (r: Req, n: number): StageData => (r.d && r.d[n]) || {};
export const total = (rows?: StageData[]) => (rows || []).reduce((s, x) => s + (Number(x.qty) || 1) * (Number(x.price) || 0), 0);
export function picked(r: Req) { const o = d(r, 4); return (o.offers || []).find((x: StageData) => x.sup && x.sup === o.pick) || null; }
export function nextNo() { const y = new Date().getFullYear(); return Object.values(S.reqs).filter((r) => r.year === y).reduce((m, r) => Math.max(m, r.no || 0), 0) + 1; }
export function nextInv(list?: Asset[]) {
  const y = new Date().getFullYear(), p = (org().prefix || 'IT') + '-' + y + '-';
  let m = 0;
  for (const a of Object.values(S.assets).concat(list || [])) if (a.inv && a.inv.startsWith(p)) m = Math.max(m, parseInt(a.inv.slice(p.length)) || 0);
  return p + String(m + 1).padStart(4, '0');
}
export const isLate = (r: Req) => { const due = d(r, 1).due; return r.status === 'В работе' && !!due && (daysTo(due) as number) < 0; };
export const stageShort = (r: Req) => ST[Math.min(r.stage, 12) - 1].s;

export const who = () => S.me?.name || S.me?.email || undefined;
export function addLog(r: Req, txt: string) { const w = who(); r.log = r.log || []; r.log.push(w ? [Date.now(), txt, w] : [Date.now(), txt]); }
/** Full days since the request last moved. */
export const idleDays = (r: Req) => { const L = r.log || [], t = L.length ? L[L.length - 1][0] : 0; return t ? Math.floor((Date.now() - t) / 864e5) : 0; };

/* ---------- people and what they hold ---------- */
const IN_USE = ['Выдан', 'В ремонте'];
/** Equipment a person has now, by the holder in the register. */
export const holds = (name?: string) => { const k = nk(name); return k ? Object.values(S.assets).filter((a) => IN_USE.includes(a.status) && nk(a.holder) === k).sort((a, b) => (a.inv < b.inv ? -1 : 1)) : []; };
export const personByName = (name?: string) => { const k = nk(name); return k ? Object.values(S.staff).find((p) => p.name && nk(p.name) === k) : undefined; };
/** The request in work an asset in stock is kept for. */
export const keptFor = (a: Asset) => (a.status === 'На складе' ? Object.values(S.reqs).find((r) => r.status === 'В работе' && (a.req === r.id || r.stock?.includes(a.id))) : undefined);
export const freeAssets = () => Object.values(S.assets).filter((a) => a.status === 'На складе' && !keptFor(a)).sort((a, b) => (a.inv < b.inv ? -1 : 1));
const lastReq = (f: (x: StageData) => boolean) => Object.values(S.reqs).filter((r) => f(d(r, 1))).sort((a, b) => b.year - a.year || b.no - a.no)[0];
/** Department and its head as they were given last time. */
export const knownDept = (name?: string): string => personByName(name)?.dept || holds(name).find((a) => a.dept)?.dept || (nk(name) && d(lastReq((x) => nk(x.emp) === nk(name) && x.dept) || ({} as Req), 1).dept) || '';
export const knownHead = (dept?: string): string => (dept && d(lastReq((x) => x.dept === dept && x.head) || ({} as Req), 1).head) || '';

/* ---------- serial numbers ---------- */
const NO_SN = /^(б\/?н|нет|[-—]+)?$/i;
/** Asset that already has this serial number. */
export const snOwner = (sn: string, except?: (a: Asset) => boolean) => (NO_SN.test(sn.trim()) ? undefined : Object.values(S.assets).find((a) => norm(a.sn) === norm(sn) && !except?.(a)));
export const snTwice = (L: string[]) => { const seen = new Set<string>(); return L.find((s) => { if (NO_SN.test(s.trim())) return false; const k = norm(s); if (seen.has(k)) return true; seen.add(k); return false; }); };

export function newReq(first?: StageData, note = 'Создана'): Req {
  return { id: uid(), no: nextNo(), year: new Date().getFullYear(), created: today(), stage: 1, status: 'В работе', d: first ? { 1: first } : {}, done: {}, log: [[Date.now(), note, who()]] };
}

/** What such a unit cost last time. The built-in prices are in soums, so they are no use with another currency. */
function lastPrice(type: string): string {
  const a = Object.values(S.assets).filter((z) => !z.sample && z.type === type && Number(z.cost)).sort((x, y) => ((x.acc || '') < (y.acc || '') ? 1 : -1))[0];
  return a ? String(a.cost) : org().cur === 'сум' && SPEC[type] ? String(SPEC[type][1]) : '';
}

export function prefill(r: Req, n: number): StageData {
  const o = org(), t = today(), a = d(r, 1);
  switch (n) {
    case 1: return { date: t, kind: 'Новый сотрудник', need: [] };
    case 2: return { mg: a.head, fn: o.fin, date: t };
    case 3: return { items: (a.need || []).map((x: string) => ({ name: x, spec: (SPEC[x] || [''])[0], qty: '1', price: lastPrice(x) })), soft: 'Windows 11 Pro, офисный пакет, антивирус, корпоративный мессенджер, VPN-клиент', author: o.it, date: t };
    case 4: return { offers: [{}, {}, {}], author: o.proc, date: t };
    case 5: { const p = picked(r); return { sup: p ? p.sup : '', sum: p ? p.sum : '', budget: '', boss: o.dir, date: t }; }
    case 6: { const p = picked(r); return { dtype: 'Договор', sum: d(r, 5).sum || '', ddate: t, pay: 'Предоплата 30%, остаток после поставки', eta: addDays(t, p ? p.days : 10), author: o.proc }; }
    case 7: {
      const u: StageData[] = [];
      for (const it of d(r, 3).items || []) for (let i = 0; i < Math.max(1, Number(it.qty) || 1); i++) u.push({ type: it.name, vendor: '', model: '', params: it.spec, sn: '', cond: 'Новый', cost: it.price });
      return { date: t, units: u, it: o.it, acc: o.acc };
    }
    case 8: return { date: t, mol: o.it, loc: 'Склад IT' };
    case 9: return { host: '', login: '', chk: [], eng: o.it, date: t };
    case 10: return { date: t, giver: o.it, emp: a.emp, pos: a.pos, dept: a.dept };
    default: return {};
  }
}

/** Why the stage cannot be finished yet ('' when it can). */
export function check(r: Req, n: number, x: StageData): string {
  if (n === 1 && (!x.emp || !x.dept)) return 'Укажите сотрудника и подразделение';
  if (n === 1 && !(x.need || []).length) return 'Отметьте, что требуется';
  if (n === 2 && [x.mgD, x.fnD].some((v) => v !== 'Согласовано')) return 'Нужны два решения «Согласовано»: руководителя и финансов';
  if (n === 3 && !(x.items || []).length) return 'Добавьте хотя бы одну позицию';
  if (n === 4 && !x.pick) return 'Выберите поставщика';
  if (n === 5 && x.dec !== 'Согласовано') return 'Закупка ещё не утверждена';
  if (n === 6 && !x.dno) return 'Укажите номер договора или счёта';
  if (n === 7 && !(x.units || []).length) return 'Добавьте принятые единицы';
  if (n === 7 && (x.units || []).some((u: StageData) => !u.sn)) return 'Заполните серийные номера (если номера нет, напишите «б/н»)';
  if (n === 7) {
    const L = (x.units || []).map((u: StageData) => String(u.sn)), two = snTwice(L);
    if (two) return 'Серийный номер ' + two + ' указан дважды';
    for (const s of L) { const o = snOwner(s, (a) => a.req === r.id); if (o) return 'Серийный номер ' + s + ' уже есть в реестре: ' + o.inv; }
  }
  if (n === 7 && !x.accOk) return 'Бухгалтерия должна проверить документы';
  if (n === 10 && !x.ok) return 'Сотрудник должен подтвердить комплектность';
  return '';
}

/** Apply a finished stage to the request; returns assets that were created or changed. */
export function finish(r: Req, n: number, x: StageData): Asset[] {
  const ch: Asset[] = [];
  r.d[n] = x; r.done = r.done || {}; r.done[n] = x.date || today();
  // A stage gone through again: later stages must not keep the old supplier, sum or units.
  if (n === 3 && r.d[7] && !reqAssets(r).length && !(r.d[7].units || []).some((u: StageData) => u.sn)) delete r.d[7];
  if (n === 4 && r.d[5]) { const p = picked(r); if (p && (r.d[5].sup !== p.sup || String(r.d[5].sum) !== String(p.sum))) Object.assign(r.d[5], { sup: p.sup, sum: p.sum, dec: '' }); }
  if (n === 5 && r.d[6]) r.d[6].sum = x.sum;
  if (n === 8 && !reqAssets(r).length) {
    const war = Number((picked(r) || {}).war) || 12, acc = d(r, 7).date || today();
    for (const u of (d(r, 7).units || []).filter((u: StageData) => u.state !== 'Дефект')) {
      const a: Asset = {
        id: uid(), inv: nextInv(ch), type: u.type || u.name || '', vendor: u.vendor || '', model: u.model || '', params: u.params || '', cond: u.cond || 'Новый',
        sn: u.sn, cost: u.cost, req: r.id, reqNo: rno(r), acc, war: addMonths(acc, war), status: 'На складе', holder: '', pos: '', dept: '',
        loc: x.loc, mol: x.mol, since: x.date, hist: [{ d: x.date, a: 'Постановка на учёт', txt: 'Ведомость ВУ-' + rno(r) }],
      };
      a.name = aName(a); if (r.sample) a.sample = true; ch.push(a);
    }
  }
  if (n === 10) for (const a of reqAssets(r)) {
    if (a.status !== 'На складе') continue; // written off, in repair or already with someone
    a.status = 'Выдан'; a.holder = x.emp; a.pos = x.pos; a.dept = x.dept; a.since = x.date;
    a.hist.push({ d: x.date, a: 'Выдача сотруднику', txt: x.emp + ', акт АПП-' + rno(r) }); ch.push(a);
  }
  if (n === 12) r.status = 'Закрыта'; else { r.stage = n + 1; if (n >= 10) r.status = 'В эксплуатации'; }
  addLog(r, 'Завершён этап ' + n + ': ' + ST[n - 1].t);
  return ch;
}

export function applyMove(a: Asset, mv: Move) {
  mv.from = { holder: a.holder, pos: a.pos, dept: a.dept, status: a.status }; mv.no = mv.no || a.inv + '/' + ((a.hist || []).length + 1);
  const w = who(); if (w) mv.by = w;
  if (mv.a === 'Возврат на склад') { a.status = 'На складе'; a.holder = ''; a.pos = ''; a.dept = ''; }
  if (mv.a === 'Передача другому сотруднику' || mv.a === ISSUE) { a.status = 'Выдан'; a.holder = mv.emp || ''; a.pos = mv.pos || ''; a.dept = mv.dept || ''; }
  if (mv.a === 'Передача в ремонт') a.status = 'В ремонте';
  if (mv.a === 'Возврат из ремонта') a.status = a.holder ? 'Выдан' : 'На складе';
  if (mv.a === 'Списание') { a.status = 'Списан'; a.holder = ''; a.pos = ''; a.dept = ''; }
  a.since = mv.d; a.hist = a.hist || []; a.hist.push(mv);
}

/** One movement for several assets under one act. */
export function moveMany(L: Asset[], m: Omit<Move, 'no' | 'from'>): Asset[] {
  const no = L[0].inv + '/' + ((L[0].hist || []).length + 1), ids = L.map((a) => a.id);
  for (const a of L) applyMove(a, { ...m, no, ...(L.length > 1 ? { with: ids } : {}) });
  return L;
}

/** Close requests whose employee has given everything back. Returns the changed ones. */
export function closeReturned(L: Asset[]): Req[] {
  const out: Req[] = [];
  for (const r of Object.values(S.reqs)) {
    if (r.status !== 'В эксплуатации') continue;
    const A = reqAssets(r), k = nk(d(r, 10).emp || d(r, 1).emp);
    if (!A.some((a) => L.includes(a)) || A.some((a) => IN_USE.includes(a.status) && nk(a.holder) === k)) continue;
    closeReq(r, 'Закрыта: у сотрудника больше нет оборудования по заявке'); out.push(r);
  }
  return out;
}
export function closeReq(r: Req, why: string) { r.done = r.done || {}; for (const n of [11, 12]) r.done[n] = r.done[n] || today(); r.stage = 12; r.status = 'Закрыта'; addLog(r, why); }

/** Types in the register that satisfy an item of "what is needed". */
export const suits = (need: string, a: Asset) => { const t = norm(a.type || a.name); return norm(need).split(' / ').some((n) => t === n || t.startsWith(n)); };
/** Give stock equipment to the request: the purchase stages are not needed. */
export function takeStock(r: Req, ids: string[]) {
  r.stock = ids; r.skip = []; r.done = r.done || {};
  for (let n = r.stage; n <= 8; n++) if (!r.done[n]) r.skip.push(n);
  addLog(r, 'Оборудование взято со склада, закупка не нужна: ' + ids.map((i) => S.assets[i]?.inv).join(', '));
  r.stage = 9;
}
export function undoStock(r: Req) { r.stage = r.skip?.[0] || 2; delete r.stock; delete r.skip; if (r.done) delete r.done[9]; addLog(r, 'Возвращена к закупке: оборудование со склада освобождено'); }

/** Equipment that was bought before or outside a request: goes to the register at once. */
export function addAssets(v: Partial<Asset>, sns: string[]): Asset[] {
  const out: Asset[] = [];
  for (const sn of sns.length ? sns : ['']) {
    const a: Asset = { id: uid(), inv: nextInv(out), type: '', vendor: '', model: '', params: '', cond: 'Новый', ...v, sn, status: 'На складе', holder: '', pos: '', dept: '', since: v.acc, hist: [{ d: v.acc || today(), a: 'Постановка на учёт', txt: 'Внесено вручную', by: who() }] };
    a.name = aName(a); out.push(a);
  }
  return out;
}

/** Values of a reference list, plus values found in the data where useful. */
export function dictList(k: string) {
  const L = (S.dict[k] || []).slice();
  if (k === 'positions') for (const p of Object.values(S.staff)) if (p.pos && !L.includes(p.pos)) L.push(p.pos);
  if (k === 'depts') for (const p of Object.values(S.staff)) if (p.dept && !L.includes(p.dept)) L.push(p.dept);
  if (k === 'depts') for (const r of Object.values(S.reqs)) { const v = d(r, 1).dept; if (v && !L.includes(v)) L.push(v); }
  return L;
}
export const staffReqs = (p: { name?: string }) => { const k = nk(p.name); if (!k) return []; return Object.values(S.reqs).filter((r) => nk(d(r, 1).emp) === k); };
