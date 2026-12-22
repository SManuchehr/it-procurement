// Business rules of the process: numbering, prefill, checks, finishing stages, movements.
import { S } from './store';
import { addDays, addMonths, daysTo, nk, today, uid } from './util';
import { aName, SPEC, ST, type Asset, type Move, type Req, type StageData } from './model';

export const org = () => S.org;
export const rno = (r: Req) => r.year + '-' + String(r.no).padStart(3, '0');
export const reqAssets = (r: Req) => Object.values(S.assets).filter((a) => a.req === r.id).sort((a, b) => (a.inv < b.inv ? -1 : 1));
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

export function newReq(first?: StageData, note = 'Создана'): Req {
  return { id: uid(), no: nextNo(), year: new Date().getFullYear(), created: today(), stage: 1, status: 'В работе', d: first ? { 1: first } : {}, done: {}, log: [[Date.now(), note]] };
}

export function prefill(r: Req, n: number): StageData {
  const o = org(), t = today(), a = d(r, 1);
  switch (n) {
    case 1: return { date: t, kind: 'Новый сотрудник', need: [] };
    case 2: return { mg: a.head, fn: o.fin, date: t };
    case 3: return { items: (a.need || []).map((x: string) => ({ name: x, spec: (SPEC[x] || [''])[0], qty: '1', price: String((SPEC[x] || [0, 0])[1]) })), soft: 'Windows 11 Pro, офисный пакет, антивирус, корпоративный мессенджер, VPN-клиент', author: o.it, date: t };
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
export function check(_r: Req, n: number, x: StageData): string {
  if (n === 1 && (!x.emp || !x.dept)) return 'Укажите сотрудника и подразделение';
  if (n === 1 && !(x.need || []).length) return 'Отметьте, что требуется';
  if (n === 2 && [x.mgD, x.fnD].some((v) => v !== 'Согласовано')) return 'Нужны два решения «Согласовано»: руководителя и финансов';
  if (n === 3 && !(x.items || []).length) return 'Добавьте хотя бы одну позицию';
  if (n === 4 && !x.pick) return 'Выберите поставщика';
  if (n === 5 && x.dec !== 'Согласовано') return 'Закупка ещё не утверждена';
  if (n === 6 && !x.dno) return 'Укажите номер договора или счёта';
  if (n === 7 && !(x.units || []).length) return 'Добавьте принятые единицы';
  if (n === 7 && (x.units || []).some((u: StageData) => !u.sn)) return 'Заполните серийные номера';
  if (n === 7 && !x.accOk) return 'Бухгалтерия должна проверить документы';
  if (n === 10 && !x.ok) return 'Сотрудник должен подтвердить комплектность';
  return '';
}

/** Apply a finished stage to the request; returns assets that were created or changed. */
export function finish(r: Req, n: number, x: StageData): Asset[] {
  const ch: Asset[] = [];
  r.d[n] = x; r.done = r.done || {}; r.done[n] = x.date || today();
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
    a.status = 'Выдан'; a.holder = x.emp; a.pos = x.pos; a.dept = x.dept; a.since = x.date;
    a.hist.push({ d: x.date, a: 'Выдача сотруднику', txt: x.emp + ', акт АПП-' + rno(r) }); ch.push(a);
  }
  if (n === 12) r.status = 'Закрыта'; else { r.stage = n + 1; if (n >= 10) r.status = 'В эксплуатации'; }
  r.log = r.log || []; r.log.push([Date.now(), 'Завершён этап ' + n + ': ' + ST[n - 1].t]);
  return ch;
}

export function applyMove(a: Asset, mv: Move) {
  mv.from = { holder: a.holder, pos: a.pos, dept: a.dept, status: a.status }; mv.no = a.inv + '/' + ((a.hist || []).length + 1);
  if (mv.a === 'Возврат на склад') { a.status = 'На складе'; a.holder = ''; a.pos = ''; a.dept = ''; }
  if (mv.a === 'Передача другому сотруднику') { a.status = 'Выдан'; a.holder = mv.emp || ''; a.pos = mv.pos || ''; a.dept = mv.dept || ''; }
  if (mv.a === 'Передача в ремонт') a.status = 'В ремонте';
  if (mv.a === 'Возврат из ремонта') a.status = a.holder ? 'Выдан' : 'На складе';
  if (mv.a === 'Списание') { a.status = 'Списан'; a.holder = ''; a.pos = ''; a.dept = ''; }
  a.since = mv.d; a.hist = a.hist || []; a.hist.push(mv);
}

/** Values of a reference list, plus values found in the data where useful. */
export function dictList(k: string) {
  const L = (S.dict[k] || []).slice();
  if (k === 'positions') for (const p of Object.values(S.staff)) if (p.pos && !L.includes(p.pos)) L.push(p.pos);
  if (k === 'depts') for (const r of Object.values(S.reqs)) { const v = d(r, 1).dept; if (v && !L.includes(v)) L.push(v); }
  return L;
}
export const staffReqs = (p: { name?: string }) => { const k = nk(p.name); if (!k) return []; return Object.values(S.reqs).filter((r) => nk(d(r, 1).emp) === k); };
