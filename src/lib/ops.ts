// Operations on requests, stock and staff. Each one is a single transaction (see db.ts): it checks the fresh data and changes everything together.
import { S } from './store';
import { need, type T } from './db';
import { addMonths, fd, nk, norm, today, uid } from './util';
import { aName, BAD, FIX, FREE, ISSUE, MOVES, OFF, OUT, RES, USE, type Asset, type Line, type Move, type Person, type Purchase, type Repair, type Req, type StageData } from './model';
import { fit, gradeOf } from './grades';
import { INVRE, numText, RENUM, seqOf, topSeq } from './invno';
import { roleCan } from './roles';
import { dropPhoto, MAXPHOTO, putPhoto, unitRef, type Photo } from './photo';

export const rno = (r: { year: number; no: number }) => r.year + '-' + String(r.no).padStart(3, '0');
/** Every action on a request says what it did. Whoever acts takes the request over, so HR no longer corrects it from the table. */
export const say = (t: T, o: { log?: unknown[]; auto?: boolean }, txt: string) => { delete o.auto; (o.log = o.log || []).push([t.now, txt, t.me.name || undefined].filter((x) => x !== undefined)); };
export const step = (t: T, l: Line, st: Line['st'], txt: string) => { l.st = st; (l.hist = l.hist || []).push([t.now, txt, t.me.name] as Line['hist'][0]); };
/** Someone who left may have a namesake at work: that one comes first. */
export const personByName = (name?: string) => { const k = nk(name), L = k ? Object.values(S.staff).filter((p) => p.name && nk(p.name) === k) : []; return L.find((p) => !p.gone) || L[0]; };
const year = () => new Date().getFullYear();
const getReq = async (t: T, id: string) => t.must<Req>('requests', id, 'Заявка');
const getAsset = async (t: T, id: string) => t.must<Asset>('assets', id, 'Оборудование');
const isWork = (r: Req) => need(r.status === 'В работе', 'Заявка ' + rno(r) + ' не в работе (' + r.status.toLowerCase() + ')');

/* ---------- request: need of the head, check by NavTech ---------- */
export type ReqForm = Pick<Req, 'emp' | 'pos' | 'dept' | 'dir' | 'head' | 'empMail' | 'kind' | 'due' | 'why' | 'extra' | 'need'>;
const FORM: (keyof ReqForm)[] = ['emp', 'pos', 'dept', 'dir', 'head', 'empMail', 'kind', 'due', 'why', 'extra', 'need'];
const checkForm = (f: ReqForm) => { need(f.emp?.trim(), 'Укажите сотрудника'); need(f.dept?.trim(), 'Укажите подразделение'); need(f.need?.length, 'Отметьте, что требуется'); need(f.why?.trim(), 'Напишите обоснование'); };

export async function createReq(t: T, f: ReqForm): Promise<Req> {
  checkForm(f); need(!personByName(f.emp)?.gone, f.emp + ': сотрудник уволен');
  const y = year(), no = await t.next('req-' + y, Object.values(S.reqs).filter((r) => r.year === y).reduce((m, r) => Math.max(m, r.no || 0), 0));
  const r: Req = { ...f, empMail: (f.empMail || '').toLowerCase(), id: uid(), v: 2, no, year: y, created: today(), status: 'На проверке', creator: t.me.email, author: t.me.name, exc: '', lines: [], log: [] };
  say(t, r, 'Заявка создана'); t.put('requests', r.id, r); t.note('Заявка', 'Создана заявка ' + rno(r) + ': ' + r.emp, r.id);
  return r;
}
export async function editReq(t: T, id: string, f: ReqForm) {
  checkForm(f);
  const r = await getReq(t, id), again = r.status === 'На доработке';
  need(!['Закрыта', 'Отклонена', 'Отозвана'].includes(r.status), 'Заявка завершена, менять её нельзя');
  need(!r.lines.some((l) => l.st === 'Выдано') || nk(r.emp) === nk(f.emp), 'Оборудование уже выдано: сменить сотрудника в заявке нельзя');
  for (const k of FORM) if (f[k] !== undefined) (r as any)[k] = f[k];
  // The set of an offer follows a corrected need; the positions that stay keep what the notes changed.
  if (r.hire) r.hire.lines = [...r.hire.lines.filter((l) => r.need.includes(l.type)), ...linesFor(r.need.filter((n) => !r.hire!.lines.some((l) => l.type === n)), r.grade)];
  r.empMail = (r.empMail || '').toLowerCase();
  if (again) r.status = 'На проверке';
  say(t, r, again ? 'Доработана и отправлена на проверку' : 'Данные заявки изменены'); t.put('requests', id, r); t.note('Заявка', 'Изменена заявка ' + rno(r), id);
}
export interface HireForm { emp: string; pos: string; dept: string; dir: string; head: string; empMail: string; due: string; grade: string; gradeWhy: string; note: string; order?: string; orderDate?: string }
/** A vacant row of the staff list that the new person takes. */
export const vacancy = (pos: string, dept: string) => Object.values(S.staff).find((p) => !p.name && p.pos && norm(p.pos) === norm(pos) && norm(p.dept) === norm(dept));
/** NavTech has not started on it: HR may still change the offer. */
export const fresh = (r: Req) => ['На проверке', 'На доработке'].includes(r.status) || (r.status === 'В работе' && !!r.auto && r.lines.every((l) => l.st === 'Проверка'));
/** HR fills in an offer; the person goes to the staff list and the request for equipment is made at the same moment. */
export async function hireReq(t: T, f: HireForm, plan: { lines: Line[]; rest: string[] }, best?: string, id?: string, key?: string, auto = false): Promise<Req> {
  need(f.emp.trim().split(/\s+/).length > 1, 'Укажите фамилию и имя'); need(f.pos.trim(), 'Выберите должность'); need(f.dept.trim(), 'Выберите отдел'); need(f.due, 'Укажите дату выхода'); need(f.grade, 'Выберите грейд'); need(plan.lines.length, 'В комплекте нет ни одной позиции');
  need(!best || best === f.grade || f.gradeWhy.trim(), 'Грейд отличается от рекомендованного: напишите причину');
  const open = Object.values(S.reqs).find((r) => r.id !== id && r.hire && nk(r.emp) === nk(f.emp) && ['На проверке', 'На доработке', 'В работе'].includes(r.status)); need(!open, 'На этого сотрудника уже есть заявка ' + (open && rno(open)));
  const y = year(), was = id ? await getReq(t, id) : null; need(!was || fresh(was), 'Заявку уже приняли в работу: изменения вносит NavTech');
  // A row of the HR file always gives the same id: two open windows cannot send it twice.
  if (!was && key) need(!(await t.get('requests', key)), 'Заявка по этой строке уже создана');
  const no = was?.no ?? await t.next('req-' + y, Object.values(S.reqs).filter((r) => r.year === y).reduce((m, r) => Math.max(m, r.no || 0), 0));
  const emp = f.emp.trim().replace(/\s+/g, ' '), mail = f.empMail.trim().toLowerCase(), r: Req = { ...(was || { id: key || uid(), v: 2, no, year: y, created: today(), creator: t.me.email, author: t.me.name, exc: '', lines: [], log: [] }), src: 'hr', status: 'На проверке', note: '',
    emp, pos: f.pos, dept: f.dept, dir: f.dir, head: f.head, empMail: mail, kind: 'Новый сотрудник', due: f.due, extra: f.note.trim(), why: 'Новый сотрудник: ' + f.pos + ', ' + f.dept + '. Выход ' + fd(f.due) + (f.order?.trim() ? '. Приказ № ' + f.order.trim() + (f.orderDate ? ' от ' + fd(f.orderDate) : '') : ''), need: [...new Set(plan.lines.map((l) => l.type))], grade: f.grade, gradeWhy: best && best !== f.grade ? f.gradeWhy.trim() : '', hire: { note: f.note.trim(), lines: plan.lines, rest: plan.rest, order: f.order?.trim() || '', orderDate: f.orderDate || '' } } as Req;
  // A corrected offer corrects the same row of the staff list; a new one takes a vacant row or adds one.
  const mine = was?.hire?.staff ? await t.get<Person>('staff', was.hire.staff) : undefined, ours = mine && nk(mine.name) === nk(was!.emp) ? mine : undefined, same = Object.values(S.staff).filter((p) => p.id !== ours?.id && nk(p.name) === nk(emp)), twin = same.find((p) => !p.gone), before = twin ? undefined : same[0];
  need(!(ours && twin), 'Такой сотрудник уже есть: ' + twin?.name);
  if (!twin) {
    // Someone who worked here before comes back to the same row.
    const v = ours ? undefined : before || vacancy(f.pos, f.dept), row = v && await t.get<Person>('staff', v.id), { leave: _l, gone: _g, ...base } = ours || (row && (before || !row.name) ? row : {} as Person), key = base.id || 's' + uid();
    t.put('staff', key, { ...base, id: key, name: emp, pos: f.pos, dept: f.dept, dir: f.dir || base.dir || '', mail, hired: f.due }); r.hire!.staff = key; if (!ours) t.note('Сотрудники', emp + ': новый сотрудник, выход ' + fd(f.due));
  }
  // From the table there is nothing left to check, unless the notes were not understood or the grade is not the one of the position. What NavTech sent back, NavTech looks at again.
  const go = auto && !plan.rest.length && (!best || best === f.grade) && was?.status !== 'На доработке';
  r.lines = go ? plan.lines.map((l) => ({ ...l, st: 'Проверка' as const, hist: [[t.now, 'Позиция добавлена', t.me.name] as Line['hist'][0]] })) : []; if (go) r.status = 'В работе';
  say(t, r, (was ? 'Данные от HR изменены' : 'Заявка создана автоматически из данных HR, грейд ' + f.grade) + (go ? (was?.status === 'В работе' ? '' : ', принята в работу без проверки') : '')); if (go) r.auto = true; t.put('requests', r.id, r); t.note('Заявка', (was ? 'Изменена заявка ' : 'Создана из данных HR заявка ') + rno(r) + ': ' + emp, r.id);
  return r;
}
export async function decideReq(t: T, id: string, to: 'На доработке' | 'Отклонена' | 'Отозвана' | 'На проверке', why = '') {
  const r = await getReq(t, id);
  if (to !== 'На проверке') { need(to === 'Отозвана' || why.trim(), 'Напишите причину'); need(['На проверке', 'На доработке', 'В работе'].includes(r.status), 'Заявка уже ' + r.status.toLowerCase()); }
  else need(r.status === 'Отклонена' || r.status === 'Отозвана', 'Заявка уже ' + r.status.toLowerCase());
  need(!r.lines.some((l) => l.asset || l.pur), 'По заявке есть резерв или закупка: сначала снимите резерв и отмените закупку');
  r.status = to; r.note = why.trim();
  if (to !== 'На проверке') { r.lines = []; r.exc = ''; }
  say(t, r, { 'На доработке': 'Возвращена на доработку', 'Отклонена': 'Отклонена', 'Отозвана': 'Отозвана автором', 'На проверке': 'Снова открыта' }[to] + (why.trim() ? ': ' + why.trim() : ''));
  t.put('requests', id, r); t.note('Заявка', rno(r) + ': ' + to.toLowerCase(), id);
}

export const newLine = (x: Partial<Line>): Line => ({ id: uid(), type: '', spec: '', st: 'Проверка', hist: [], ...x });
/** Positions for the grade: what the head asked for, described by the grade; the grade's extras only when asked. */
export function linesFor(needs: string[], gradeId?: string): Line[] {
  const g = gradeOf(gradeId), out: Line[] = [];
  for (const n of needs) {
    const i = g?.items.find((z) => norm(n).split(' / ').some((p) => norm(z.type).startsWith(p) || p.startsWith(norm(z.type))));
    out.push(newLine({ type: i?.type || n.split(' / ')[0], spec: i?.spec || '', min: i?.min || {}, price: i?.price, cur: i?.cur }));
  }
  return out;
}
/** NavTech accepts the need: grade and positions are fixed, work starts. */
export async function acceptReq(t: T, id: string, x: { grade: string; suggested?: string; why?: string; lines: Line[] }) {
  const r = await getReq(t, id);
  need(r.status === 'На проверке' || r.status === 'В работе', 'Заявку уже обработали: ' + r.status.toLowerCase());
  need(x.lines.length && x.lines.every((l) => l.type.trim()), 'Добавьте хотя бы одну позицию');
  const odd = !!x.suggested && x.suggested !== x.grade;
  need(!odd || x.why?.trim(), 'Грейд отличается от рекомендованного: напишите причину');
  // Positions already reserved or being bought are kept as they are now, whatever the form had.
  const busy = r.lines.filter((l) => l.st !== 'Проверка'), ids = new Set(busy.map((l) => l.id));
  r.lines = [...busy, ...x.lines.filter((l) => !ids.has(l.id)).map((l) => ({ ...l, st: 'Проверка' as const, asset: undefined, pur: undefined, hist: l.hist?.length ? l.hist : [[t.now, 'Позиция добавлена', t.me.name] as Line['hist'][0]] }))];
  const admin = roleCan(t.me.role, 'exc'), first = r.status === 'На проверке';
  r.gradeWhy = x.why?.trim() || '';
  if (r.grade !== x.grade || first) { r.exc = odd ? (admin ? 'ok' : 'wait') : ''; r.excWhy = odd ? r.gradeWhy : ''; }
  r.grade = x.grade; r.status = 'В работе'; r.note = '';
  say(t, r, (first ? 'Принята в работу' : 'Состав изменён') + (x.grade ? ', грейд ' + x.grade : '') + (r.exc === 'wait' ? ' (исключение, ждёт администратора)' : ''));
  t.put('requests', id, r); t.note('Заявка', rno(r) + (first ? ' принята в работу' : ': изменён состав'), id);
}
export async function confirmExc(t: T, id: string) {
  const r = await getReq(t, id); need(r.exc === 'wait', 'Исключение уже рассмотрено'); r.exc = 'ok';
  say(t, r, 'Исключение из грейда утверждено'); t.put('requests', id, r); t.note('Заявка', rno(r) + ': исключение из грейда утверждено', id);
}
export const notWaiting = (r: Req) => need(r.exc !== 'wait', 'Сначала администратор должен утвердить исключение из грейда');

/* ---------- reservation ---------- */
export async function reserve(t: T, id: string, picks: { line: string; asset: string; why?: string }[]) {
  need(picks.length, 'Выберите оборудование');
  const r = await getReq(t, id); isWork(r); notWaiting(r);
  for (const p of picks) {
    const l = r.lines.find((z) => z.id === p.line); need(l, 'Позиции больше нет в заявке'); need(l!.st === 'Проверка', l!.type + ': позиция уже закрыта (' + l!.st.toLowerCase() + ')');
    const a = await getAsset(t, p.asset);
    need(a.status === FREE && !a.res, a.inv + ' уже занято: ' + a.status.toLowerCase() + '. Выберите другую единицу');
    need(!a.chk, a.inv + ' вернули на склад, но ещё не проверили');
    const f = fit(l!, a); need(f.type, a.inv + ' — другой тип оборудования'); need(!f.low.length || p.why?.trim(), a.inv + ' ниже требований (' + f.low.join(', ') + '): напишите причину');
    Object.assign(a, { status: RES, res: id, req: id, reqNo: rno(r), since: today() });
    a.hist.push({ d: today(), a: 'Резерв', txt: 'для ' + r.emp + ', заявка ' + rno(r), by: t.me.name }); t.put('assets', a.id, a);
    Object.assign(l!, { asset: a.id, inv: a.inv, name: aName(a), why: p.why?.trim() || undefined }); step(t, l!, RES as Line['st'], 'Зарезервировано со склада: ' + a.inv);
    say(t, r, l!.type + ': зарезервировано ' + a.inv); t.note('Резерв', a.inv + ' для заявки ' + rno(r), id);
  }
  t.put('requests', id, r);
}
export async function unreserve(t: T, id: string, line: string) {
  const r = await getReq(t, id), l = r.lines.find((z) => z.id === line);
  need(l && ['Зарезервировано', 'Готово к выдаче'].includes(l.st) && l.asset, 'Резерв уже снят');
  const a = await getAsset(t, l!.asset!);
  need(a.res === id, 'Единица больше не числится за этой заявкой');
  Object.assign(a, { status: FREE, res: '', req: '', reqNo: '', since: today() });
  a.hist.push({ d: today(), a: 'Резерв снят', txt: 'заявка ' + rno(r), by: t.me.name }); t.put('assets', a.id, a);
  for (const k of ['asset', 'inv', 'name', 'why', 'pur'] as const) delete l![k];
  step(t, l!, 'Проверка', 'Резерв снят: ' + a.inv); say(t, r, l!.type + ': резерв снят, ' + a.inv); t.put('requests', id, r); t.note('Резерв снят', a.inv + ', заявка ' + rno(r), id);
}

/* ---------- workplace and hand-over ---------- */
export async function savePrep(t: T, id: string, x: StageData, ready: boolean) {
  const r = await getReq(t, id); isWork(r);
  r.prep = { ...x, date: x.date || today() };
  if (ready) { const L = r.lines.filter((l) => l.st === RES); need(L.length, 'Нет зарезервированного оборудования'); for (const l of L) step(t, l, 'Готово к выдаче', 'Подготовлено'); say(t, r, 'Рабочее место подготовлено: ' + L.map((l) => l.inv).join(', ')); }
  t.put('requests', id, r); t.note('Подготовка', rno(r) + (ready ? ': готово к выдаче' : ': чек-лист сохранён'), id);
}
export async function issue(t: T, id: string, x: { date: string; giver: string; signed: boolean }) {
  const r = await getReq(t, id); isWork(r);
  const L = r.lines.filter((l) => l.st === 'Готово к выдаче'); need(L.length, 'Нет оборудования, готового к выдаче'); need(x.date, 'Укажите дату');
  for (const l of L) {
    const a = await getAsset(t, l.asset!); need(a.res === id, (l.inv || '') + ' больше не числится за заявкой');
    Object.assign(a, { status: x.signed ? USE : OUT, res: '', holder: r.emp, hmail: r.empMail || '', pos: r.pos, dept: r.dept, since: x.date });
    a.hist.push({ d: x.date, a: ISSUE, txt: r.emp + ', акт АПП-' + rno(r), by: t.me.name }); t.put('assets', a.id, a);
    step(t, l, 'Выдано', 'Выдано: ' + r.emp);
  }
  r.issue = { date: x.date, giver: x.giver, emp: r.emp, pos: r.pos, dept: r.dept, ok: x.signed };
  if (r.lines.every((l) => l.st === 'Выдано' || l.st === 'Возвращено')) r.status = 'В эксплуатации';
  say(t, r, 'Выдано сотруднику: ' + L.map((l) => l.inv).join(', ')); t.put('requests', id, r); t.note('Выдача', L.map((l) => l.inv).join(', ') + ' → ' + r.emp, id);
}
/** The employee has signed the act. */
export async function signed(t: T, ids: string[]) {
  for (const i of ids) { const a = await getAsset(t, i); need(a.status === OUT, a.inv + ': ' + a.status.toLowerCase()); a.status = USE; a.hist.push({ d: today(), a: 'Акт подписан', txt: a.holder, by: t.me.name }); t.put('assets', i, a); t.note('Акт подписан', a.inv + ', ' + a.holder); }
}

/* ---------- stock movements ---------- */
export type MoveForm = Omit<Move, 'no' | 'from' | 'with' | 'by'>;
export const CHECKED = 'Проверка на складе', BROKEN = 'Признано неисправным';
/** What can be done with a unit in each status. */
export const NEXT: Record<string, string[]> = { [FREE]: [ISSUE, MOVES[2], BROKEN, MOVES[4]], [RES]: [], [OUT]: [MOVES[0], MOVES[1], MOVES[2], MOVES[4]], [USE]: [MOVES[0], MOVES[1], MOVES[2], MOVES[4]], [FIX]: [MOVES[3], MOVES[0], BROKEN, MOVES[4]], [BAD]: [MOVES[2], CHECKED, MOVES[4]], [OFF]: [] };

/** One movement of one or several units under one act; requests whose equipment is all back are closed. */
export async function move(t: T, ids: string[], m: MoveForm) {
  need(ids.length, 'Отметьте оборудование'); need(m.d, 'Укажите дату');
  const to = m.a === ISSUE || m.a === MOVES[1]; need(!to || m.emp?.trim(), 'Укажите, кому передаётся оборудование');
  need(m.a !== MOVES[4] || m.why?.trim(), 'Укажите причину списания'); need(!to || !personByName(m.emp)?.gone, m.emp + ': сотрудник уволен');
  const L: Asset[] = []; for (const i of ids) L.push(await getAsset(t, i));
  const no = L[0].inv + '/' + ((L[0].hist || []).length + 1), R = new Map<string, Req>();
  for (const a of L) {
    need(!a.res, a.inv + ' зарезервировано по заявке ' + (a.reqNo || '') + ': выдавайте по ней или снимите резерв');
    need((a.chk ? [CHECKED, BROKEN, MOVES[2], MOVES[4]] : NEXT[a.status] || []).includes(m.a), a.inv + ': операция невозможна, сейчас «' + a.status + '»' + (a.chk ? ', ждёт проверки' : ''));
    const v: Move = { ...m, no, by: t.me.name, from: { holder: a.holder, pos: a.pos, dept: a.dept, status: a.status }, ...(L.length > 1 ? { with: ids } : {}) };
    const back = () => Object.assign(a, { holder: '', hmail: '', pos: '', dept: '' });
    if (m.a === MOVES[0]) { back(); a.status = FREE; a.chk = true; }
    else if (to) { Object.assign(a, { status: OUT, holder: m.emp, hmail: mailOf(m.emp), pos: m.pos || '', dept: m.dept || '' }); if (m.a === ISSUE) { a.req = ''; a.reqNo = ''; } }
    else if (m.a === MOVES[2]) { a.status = FIX; a.chk = false; }
    else if (m.a === MOVES[3]) a.status = a.holder ? USE : FREE;
    else if (m.a === CHECKED) { a.status = FREE; a.chk = false; if (m.state) a.cond = 'Used'; }
    else if (m.a === BROKEN) { a.status = BAD; a.chk = false; }
    else if (m.a === MOVES[4]) { back(); a.status = OFF; a.chk = false; }
    if (m.a === MOVES[2] || m.a === MOVES[4]) for (const x of faultsOf(a.id)) { const f = x.status === 'new' && (await t.get<Repair>('repairs', x.id)); if (f && f.status === 'new') t.put('repairs', f.id, { ...f, status: 'done', res: m.a === MOVES[2] ? 'Передано в ремонт' : 'Списано', done: m.d }); }
    a.since = m.d; a.hist = [...(a.hist || []), v];
    if ([MOVES[0], MOVES[1], MOVES[4]].includes(m.a) && a.req) {
      const r = R.get(a.req) || (await t.get<Req>('requests', a.req)); if (r && r.v === 2) { R.set(a.req, r); const l = r.lines.find((z) => z.asset === a.id && z.st === 'Выдано'); if (l) step(t, l, 'Возвращено', m.a + ': ' + a.inv); }
      a.req = ''; a.reqNo = '';
    }
    t.put('assets', a.id, a); t.note(m.a, a.inv + (m.emp ? ' → ' + m.emp : '') + (m.why ? ' (' + m.why + ')' : ''));
  }
  for (const r of R.values()) {
    if (r.status === 'В эксплуатации' && r.lines.every((l) => l.st === 'Возвращено')) { r.status = 'Закрыта'; say(t, r, 'Закрыта: у сотрудника больше нет оборудования по заявке'); }
    t.put('requests', r.id, r);
  }
  return L[0];
}
const mailOf = (name?: string) => (personByName(name)?.mail || '').toLowerCase();

const NO_SN = /^(б\/?н|нет|[-—]+)?$/i;
/** Asset that already has this serial number. */
export const snOwner = (sn: string, except?: string) => (NO_SN.test(String(sn).trim()) ? undefined : Object.values(S.assets).find((a) => a.id !== except && norm(a.sn) === norm(sn)));
export function checkSn(L: string[], except?: string) {
  const seen = new Set<string>();
  for (const s of L) { if (NO_SN.test(String(s).trim())) continue; const k = norm(s), o = snOwner(s, except); need(!seen.has(k), 'Серийный номер ' + s + ' указан дважды'); need(!o, 'Серийный номер ' + s + ' уже есть в реестре: ' + o?.inv); seen.add(k); }
}
/** Numbers for new units, one per type in the list. The counter only grows, so a number is never given twice, not even after deletion. */
export async function newInv(t: T, types: string[]): Promise<string[]> {
  const y = year(), from = await t.next('inv-' + y, topSeq(y), types.length);
  return types.map((x, i) => numText(x, y, from + i));
}
/** Another number for a unit: typed by an administrator or, when empty, the next one by the format. The former number stays taken and its label still works. */
export async function renumber(t: T, id: string, to: string, why: string): Promise<string> {
  need(roleCan(t.me.role, 'settings'), 'Менять инвентарный номер может только администратор'); need(why.trim(), 'Укажите причину');
  const a = await getAsset(t, id); let inv = to.trim().toUpperCase();
  if (inv) {
    need(INVRE.test(inv), 'Номер: от 3 до 40 латинских букв, цифр и дефисов'); need(inv !== a.inv, 'Это и есть нынешний номер');
    const own = Object.values(S.assets).find((x) => x.inv.toUpperCase() === inv || x.old?.some((o) => o.inv.toUpperCase() === inv)); need(!own, 'Номер ' + inv + ' уже использован: ' + own?.inv);
    // The end of the number is what the counter hands out: a number from its future would be given out twice.
    const q = seqOf(inv); if (q) { const c = await t.get('counters', 'inv-' + q.year); need(q.n <= (c?.n || 0), 'Номер ' + inv + ' будет выдан автоматически. Возьмите другой или оставьте поле пустым'); }
    need(!(await t.get('inv', inv)), 'Номер ' + inv + ' уже использовался, повторно его занять нельзя');
  } else inv = (await newInv(t, [a.type || a.name || '']))[0];
  const was = a.inv, d = today(); a.inv = inv; a.old = [...(a.old || []), { inv: was, d, by: t.me.name }];
  a.hist = [...(a.hist || []), { d, a: RENUM, txt: was + ' → ' + inv, why: why.trim(), by: t.me.name }];
  t.put('assets', id, a); for (const n of [inv, was]) if (!(await t.get('inv', n))) t.put('inv', n, { asset: id, inv: n });
  t.note('Смена номера', was + ' → ' + inv + ' (' + why.trim() + ')'); return inv;
}
/** Where the unit stands. Not a movement: the holder stays the same and no act is needed. */
export async function setPlace(t: T, id: string, loc: string, why = '') {
  const a = await getAsset(t, id), to = loc.trim(), was = a.loc || ''; need(to, 'Укажите место'); need(to !== was, 'Это место уже указано'); need(a.status !== OFF, 'Оборудование списано');
  a.loc = to; a.hist = [...(a.hist || []), { d: today(), a: 'Смена места', txt: (was || 'не указано') + ' → ' + to, ...(why ? { why } : {}), by: t.me.name }];
  t.put('assets', id, a); t.note('Смена места', a.inv + ': ' + (was || 'не указано') + ' → ' + to);
}

/* ---------- reports of faults ---------- */
export const faultsOf = (id: string) => Object.values(S.repairs).filter((x) => x.asset === id).sort((a, b) => (a.made < b.made ? 1 : -1));
export async function askRepair(t: T, id: string, txt: string) {
  need(txt.trim(), 'Опишите, что случилось'); const a = await getAsset(t, id); need(a.status !== OFF, 'Оборудование списано'); need(a.status !== FIX, 'Оборудование уже в ремонте');
  need(!faultsOf(id).some((x) => x.status === 'new'), 'По этому оборудованию заявка на ремонт уже есть');
  const r: Omit<Repair, 'id'> = { asset: id, inv: a.inv, name: aName(a), holder: a.holder || '', dept: a.dept || '', txt: txt.trim().slice(0, 500), status: 'new', who: t.me.name, mail: t.me.email, made: new Date().toISOString() };
  t.put('repairs', t.op, r);
}
export async function closeRepair(t: T, id: string, res: string) {
  const r = await t.must<Repair>('repairs', id, 'Заявка на ремонт'); need(r.status === 'new', 'Заявка уже закрыта'); need(res.trim(), 'Напишите, что сделано');
  t.put('repairs', id, { ...r, status: 'done', res: res.trim().slice(0, 500), done: today() }); t.note('Заявка на ремонт', r.inv + ': ' + res.trim());
}
/** Equipment that was bought before or outside a request: goes to the register at once. */
export const addAssets = (t: T, v: Partial<Asset>, sns: string[], photos: Photo[] = []) => addUnits(t, (sns.length ? sns : ['']).map((sn) => ({ ...v, sn })), undefined, photos);
/** Photos taken of several units at once are kept one time and shown in the card of each. */
export async function addUnits(t: T, L: Partial<Asset>[], from = 'Внесено вручную', photos: Photo[] = []): Promise<string[]> {
  need(photos.length <= MAXPHOTO, 'Не больше ' + MAXPHOTO + ' фото');
  for (const v of L) need(v.type?.trim(), 'Укажите тип оборудования');
  checkSn(L.map((v) => v.sn || '')); const inv = await newInv(t, L.map((v) => v.type!)), ids = L.map(() => uid()), pics = photos.map((p) => ({ id: putPhoto(t, p, unitRef(ids[0])), d: today(), by: t.me.name }));
  L.forEach((v, i) => {
    const a: Asset = { id: ids[i], inv: inv[i], type: '', vendor: '', model: '', params: '', cond: 'Новый', sn: '', ...v, ...(pics.length ? { pics } : {}), status: FREE, res: '', chk: false, holder: '', hmail: '', pos: '', dept: '', since: v.acc, hist: [{ d: v.acc || today(), a: 'Постановка на учёт', txt: from, by: t.me.name }] };
    a.name = aName(a); t.put('assets', a.id, a);
  });
  t.note('Постановка на учёт', inv.join(', ')); return inv;
}
export const PICS = 'Фото состояния', MAXPICS = 30;
/** How the unit looks now. Not a movement, so IT staff may do it too. */
export async function addPics(t: T, id: string, photos: Photo[], txt = '') {
  const a = await getAsset(t, id), c = txt.trim().slice(0, 200); need(photos.length, 'Добавьте фото'); need(photos.length <= MAXPHOTO, 'Не больше ' + MAXPHOTO + ' фото за один раз'); need(a.status !== OFF, 'Оборудование списано');
  need((a.pics || []).length + photos.length <= MAXPICS, 'У единицы может быть не больше ' + MAXPICS + ' фото: уберите ненужные');
  a.pics = [...(a.pics || []), ...photos.map((p) => ({ id: putPhoto(t, p, unitRef(id)), d: today(), by: t.me.name, ...(c ? { txt: c } : {}) }))];
  a.hist = [...(a.hist || []), { d: today(), a: PICS, txt: 'добавлено: ' + photos.length + (c ? '. ' + c : ''), by: t.me.name }];
  t.put('assets', id, a); t.note(PICS, a.inv + ': добавлено ' + photos.length + (c ? ' (' + c + ')' : ''));
}
/** The picture goes too, unless units added together with this one show it. */
const lone = (pic: string, id: string) => !Object.values(S.assets).some((x) => x.id !== id && x.pics?.some((p) => p.id === pic));
export async function dropPic(t: T, id: string, pic: string) {
  const a = await getAsset(t, id); need(a.pics?.some((p) => p.id === pic), 'Это фото уже удалено'); need(a.status !== OFF, 'Оборудование списано');
  a.pics = a.pics!.filter((p) => p.id !== pic); a.hist = [...(a.hist || []), { d: today(), a: PICS, txt: 'удалено одно фото', by: t.me.name }];
  if (lone(pic, id)) dropPhoto(t, pic); t.put('assets', id, a); t.note(PICS, a.inv + ': удалено фото');
}
/** Fields that are filled in for units already in the register, by phone or from a file. */
export const FILL = { type: 'тип', vendor: 'производитель', model: 'модель', params: 'параметры', sn: 'S/N', cond: 'состояние', acc: 'дата учёта', war: 'гарантия', cost: 'стоимость', cur: 'валюта', loc: 'место' } as const;
export type FillKey = keyof typeof FILL;
export interface Filled { id: string; v: Partial<Record<FillKey, string>>; was: Partial<Record<FillKey, string>> }
/** Up to 20 units at once. "was" is what the person saw: a card changed by someone else meanwhile is not overwritten. */
export async function fillAssets(t: T, L: Filled[], from = 'Заполнение данных') {
  const said: string[] = [];
  for (const { id, v, was } of L) {
    const a = await getAsset(t, id), K = Object.keys(v) as FillKey[]; need(K.length, a.inv + ': изменений нет'); need(a.status !== OFF, a.inv + ': оборудование списано');
    if ('cost' in v || 'cur' in v) { need(roleCan(t.me.role, 'commerce'), 'Стоимость вам недоступна'); const p = await t.get('prices', id); if (p) Object.assign(a, { cost: p.cost, cur: p.cur }); }
    for (const k of K) need(String(a[k] ?? '') === (was[k] ?? ''), a.inv + ': карточку только что изменили, проверьте ещё раз'); need(v.type === undefined || v.type.trim(), 'Укажите тип оборудования');
    if (v.sn) checkSn([v.sn], id);
    const over = K.filter((k) => was[k] && k !== 'loc').map((k) => FILL[k] + (k === 'cost' || k === 'cur' ? '' : ': ' + was[k] + ' → ' + v[k])), H: Move[] = [];
    if (v.loc !== undefined) H.push({ d: today(), a: 'Смена места', txt: (was.loc || 'не указано') + ' → ' + v.loc, by: t.me.name });
    if (over.length) H.push({ d: today(), a: 'Исправление данных', txt: over.join('; '), by: t.me.name });
    Object.assign(a, v); if (H.length) a.hist = [...(a.hist || []), ...H]; a.name = aName(a);
    t.put('assets', id, a); said.push(a.inv + ' (' + K.map((k) => FILL[k]).join(', ') + ')');
  }
  const N = L.map((x) => x.v.sn || '').filter((s) => !NO_SN.test(s)).map(norm); need(new Set(N).size === N.length, 'Один серийный номер указан дважды');
  t.note(from, said.join('; '));
}
export async function editAsset(t: T, id: string, v: Partial<Asset>) {
  need(v.type?.trim(), 'Укажите тип оборудования'); if (v.sn) checkSn([v.sn], id);
  const a = await getAsset(t, id); if (roleCan(t.me.role, 'commerce')) { const p = await t.get('prices', id); if (p) Object.assign(a, { cost: p.cost, cur: p.cur }); } else { v = { ...v }; delete v.cost; delete v.cur; }
  const was = ['type', 'vendor', 'model', 'params', 'cond', 'sn', 'war', 'cost', 'cur', 'loc', 'mol'].filter((k) => v[k as keyof Asset] !== undefined && String((a as any)[k] ?? '') !== String(v[k as keyof Asset] ?? ''));
  need(was.length, 'Изменений нет'); Object.assign(a, v); a.name = aName(a);
  t.put('assets', id, a); t.note('Карточка', a.inv + ': изменено (' + was.length + ')');
}
export async function delAsset(t: T, id: string) {
  const a = await getAsset(t, id); need(a.status === FREE && !a.res, 'Удалить можно только свободную единицу. Используйте списание');
  need(!(a.hist || []).some((h) => h.emp || h.a === ISSUE), 'Оборудование уже выдавалось: вместо удаления оформите списание'); const used = await t.get('inv', a.inv); t.del('assets', id); for (const p of a.pics || []) if (lone(p.id, id)) dropPhoto(t, p.id); if (!used) t.put('inv', a.inv, { asset: id, inv: a.inv }); t.note('Удаление', a.inv + ' ' + aName(a));
}
/** What keeps a request from being deleted. A cancelled purchase does not: after loading a copy its lines may still point at one. */
export const holdsReq = (l: Line) => (l.asset ? l.st !== 'Возвращено' : false) || (!!l.pur && S.purs[l.pur]?.status !== 'cancelled');
export async function delReq(t: T, id: string) {
  const r = await getReq(t, id);
  need(!r.lines.some(holdsReq), 'У заявки есть оборудование или закупка: удалять её нельзя, история должна сохраниться');
  t.del('requests', id); t.note('Удаление', 'Заявка ' + rno(r) + ', ' + r.emp);
}

/* ---------- receiving a purchase puts units straight into the reserve of the request ---------- */
export interface Unit { line: string; type: string; vendor: string; model: string; params: string; sn: string; cond: string; cost: number }
export async function unitsIn(t: T, p: Purchase, r: Req, units: Unit[], x: { date: string; loc: string; mol: string; war?: number; cur: string }): Promise<string[]> {
  checkSn(units.map((u) => u.sn)); const inv = await newInv(t, units.map((u) => u.type)), out: string[] = [];
  units.forEach((u, i) => {
    const l = r.lines.find((z) => z.id === u.line)!;
    const a: Asset = { id: uid(), inv: inv[i], type: u.type, vendor: u.vendor, model: u.model, params: u.params, cond: u.cond || 'Новый', sn: u.sn, cost: u.cost, cur: x.cur, req: r.id, reqNo: rno(r), pur: p.id, acc: x.date, war: x.war ? addMonths(x.date, x.war) : '', status: RES, res: r.id, chk: false, holder: '', hmail: '', pos: '', dept: '', loc: x.loc, mol: x.mol, since: x.date,
      hist: [{ d: x.date, a: 'Постановка на учёт', txt: 'Закупка ' + p.no + ', от ' + fd(x.date), by: t.me.name }, { d: x.date, a: 'Резерв', txt: 'для ' + r.emp + ', заявка ' + rno(r), by: t.me.name }] };
    a.name = aName(a); t.put('assets', a.id, a); out.push(a.id);
    Object.assign(l, { asset: a.id, inv: a.inv, name: a.name }); step(t, l, RES as Line['st'], 'Получено и поставлено на учёт: ' + a.inv);
  });
  return out;
}

/* ---------- staff ---------- */
export async function savePerson(t: T, id: string, v: Partial<Person>, rename?: { assets: string[]; reqs: string[] }) {
  const was = await t.get<Person>('staff', id), p = { ...(was || {}), ...v, id } as Person; p.mail = (p.mail || '').toLowerCase();
  if (rename) {
    need(roleCan(t.me.role, 'stock') || !rename.assets.length, 'За сотрудником числится оборудование: исправить ФИО или почту может NavTech');
    for (const i of rename.assets) { const a = await getAsset(t, i); a.holder = p.name!; a.hmail = p.mail; t.put('assets', i, a); }
    for (const i of rename.reqs) { const r = await getReq(t, i); r.emp = p.name!; r.empMail = p.mail; if (r.issue?.emp) r.issue.emp = p.name; t.put('requests', i, r); }
    t.note('Сотрудники', (was?.name || '') + ' → ' + p.name);
  }
  t.put('staff', id, p);
}
