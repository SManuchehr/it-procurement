// Deleting, the common trash, restoring and deleting for good. Only the superadministrator does any of it, and firestore.rules
// check the same: a record leaves its collection only when an exact copy of it arrives in "trash" in the same transaction.
import { S } from './store';
import { decode, need, type Col, type Doc, type T } from './db';
import { MODS, modOf, nameOf } from './audit';
import { checkSn, holdsReq, lone, PICS, rno } from './ops';
import { holds, isOpen, staffReqs } from './logic';
import { dropPhoto } from './photo';
import { clone, fd, nk, norm, today, uid } from './util';
import { DICT0, DICTS, FREE, OFF, type Asset, type Budget, type Pic, type Purchase, type Req, type Trashed } from './model';
import type { Grade } from './grades';

/** Whole records, and parts of a record that people delete one by one. */
type Whole = 'requests' | 'assets' | 'staff' | 'suppliers' | 'rates' | 'purchases' | 'budgets' | 'checks' | 'repairs' | 'rights' | 'roles' | 'tpl';
type Part = 'word' | 'grade' | 'pic';
export const WHAT: Record<Whole | Part, string> = { requests: 'Заявка', assets: 'Оборудование', staff: 'Сотрудник', suppliers: 'Поставщик', rates: 'Курс валюты', purchases: 'Закупка', budgets: 'Бюджет', checks: 'Инвентаризация', repairs: 'Заявка на ремонт', rights: 'Роль', roles: 'Доступ', tpl: 'Шаблон документа', word: 'Значение справочника', grade: 'Грейд', pic: 'Фото состояния' };
const PATH = (c: string) => (c === 'tpl' ? 'settings/org/templates' : c) as Col;
const isPart = (c: string) => c === 'word' || c === 'grade' || c === 'pic';
export const trashMod = (x: Pick<Trashed, 'col'>) => (x.col === 'word' || x.col === 'grade' ? 'dicts' : x.col === 'pic' ? 'assets' : modOf(PATH(x.col), ''));
export const modName = (x: Pick<Trashed, 'col'>) => MODS[trashMod(x)] || '';
export const inTrash = (x: Trashed) => !x.purged;
const DEAD = ['cancelled', 'rejected'];

/** Why the record cannot be deleted now; empty when it can. */
export function stopDelete(col: Whole, id: string, o: any): string {
  switch (col) {
    case 'requests': return (o as Req).lines?.some(holdsReq) ? 'У заявки есть оборудование или действующая закупка: снимите резерв, примите технику на склад или отмените закупку' : '';
    case 'assets': return o.res ? 'Оборудование зарезервировано за заявкой: сначала снимите резерв' : ![FREE, OFF].includes(o.status) ? 'Оборудование сейчас «' + o.status + '»: сначала верните его на склад или спишите' : '';
    case 'staff': { const n = o.gone ? 0 : holds(o.name).length, R = o.name ? staffReqs(o).filter(isOpen) : []; return n ? 'За сотрудником числится оборудование: ' + n + ' ед. Сначала примите его на склад' : R.length ? 'Сначала закройте заявки сотрудника: ' + R.map(rno).join(', ') : ''; }
    case 'suppliers': { const p = Object.values(S.purs).find((z) => !DEAD.includes(z.status) && z.status !== 'received' && z.offers.some((f) => norm(f.sup) === norm(o.name))); return p ? 'Поставщик участвует в закупке ' + p.no + ': дождитесь её завершения или нажмите «Больше не работаем»' : ''; }
    case 'purchases': return DEAD.includes(o.status) ? '' : o.status === 'received' ? 'Закупка получена и оплачена из бюджета: её история должна сохраниться' : 'Закупка ещё действует: сначала отмените её, чтобы вернуть резерв в бюджет';
    case 'budgets': { const n = Object.values(S.purs).filter((p) => p.budget === id).length; return o.reserved || o.spent || n ? 'По бюджету есть резерв или расходы: удалить его нельзя. Поставьте статус «Закрыт»' : ''; }
    case 'checks': return o.status === 'open' ? 'Инвентаризация идёт: сначала закончите или отмените её' : '';
    case 'repairs': return o.status === 'new' ? 'Заявка на ремонт открыта: сначала закройте её' : '';
    case 'rights': { const n = (S.acc || []).filter((a) => a.role === id).length; return n && !BUILT.includes(id) ? 'Эта роль есть у людей: ' + n + '. Сначала дайте им другую' : ''; }
    case 'roles': return id === S.me?.email ? 'Свой доступ удалить нельзя' : '';
    default: return '';
  }
}
const BUILT = ['admin', 'sysadmin', 'head', 'editor', 'it', 'hr', 'store', 'buyer', 'fin', 'emp', 'viewer'];
/** Records with a trace in money, acts or stocktaking stay in the trash for good. firestore.rules look for the same marks. */
export function keepWhy(col: string, raw: Doc): string {
  const j = String(raw?.json || '');
  if (col === 'purchases') return 'закупка нужна для финансовой истории'; if (col === 'budgets') return 'операции этого бюджета остаются в журнале';
  if (col === 'assets') return /"emp":"[^"]/.test(j) ? 'оборудование выдавали сотрудникам, акты должны сохраниться' : /"pur":"[^"]/.test(j) ? 'оборудование куплено по закупке' : /"a":"Списание"/.test(j) ? 'есть акт списания' : '';
  if (col === 'requests') return /"asset":"[^"]/.test(j) ? 'по заявке выдавали оборудование' : '';
  return col === 'checks' && raw?.status === 'done' ? 'есть акт инвентаризации' : '';
}

/** The same, together with what other records say about it. */
export function stopPurge(x: Trashed): string {
  const own = keepWhy(x.col, x.doc || {}); if (own) return own; const P: Purchase[] = [...Object.values(S.purs), ...Object.values(S.trash).filter((z) => z.col === 'purchases' && z.doc).map((z) => decode('purchases', z.key, z.doc) as Purchase)];
  if (x.col === 'requests') { const p = P.find((z) => z.req === x.key); return p ? 'по заявке была закупка ' + p.no : ''; }
  if (x.col === 'suppliers') { const n = norm(decode('suppliers', x.key, x.doc).name), p = P.find((z) => z.offers?.some((f) => norm(f.sup) === n)); return p ? 'поставщик указан в закупке ' + p.no : ''; }
  return '';
}

const put = (t: T, x: Omit<Trashed, 'id' | 'at' | 'by' | 'who' | 'op'>) => { t.put('trash', x.col + '~' + x.key, { ...x, who: t.me.name, op: t.op }); t.note('Удаление', WHAT[x.col as Whole] + ': ' + x.name, x.key, { kind: 'delete', why: x.why, mod: trashMod(x) }); };
const because = (why: string) => { need(why.trim(), 'Напишите причину удаления'); return why.trim().slice(0, 500); };
/** Move a whole record to the trash. */
export async function toTrash(t: T, col: Whole, id: string, why: string) {
  const w = because(why), path = PATH(col), o = await t.must<any>(path, id, WHAT[col]), raw = (await t.stored(path, id))!, stop = stopDelete(col, id, o); need(!stop, stop);
  const price = col === 'assets' ? await t.stored('prices', id) : undefined;
  // The inventory number is never given out again, even when the card is gone for good.
  if (col === 'assets' && !(await t.get('inv', o.inv))) t.put('inv', o.inv, { asset: id, inv: o.inv });
  const links = col === 'purchases' ? ['Заявка ' + o.reqNo] : col === 'assets' ? [o.reqNo && 'Заявка ' + o.reqNo, o.pur && S.purs[o.pur] && 'Закупка ' + S.purs[o.pur].no].filter(Boolean) : col === 'requests' ? Object.values(S.purs).filter((p) => p.req === id).map((p) => 'Закупка ' + p.no) : [];
  put(t, { col, key: id, what: WHAT[col], name: col === 'tpl' ? o.name : nameOf(path, id, o), why: w, doc: raw, ...(price ? { price } : {}), ...(links.length ? { links } : {}), ...(keepWhy(col, raw) ? { keep: keepWhy(col, raw) } : {}) });
  t.del(path, id);
}
/** One value of a reference list. */
export async function dropWord(t: T, k: string, v: string, why: string) {
  const w = because(why), x = (await t.get('settings', 'dicts')) || clone(DICT0), L: string[] = x[k] || (DICT0[k] || []).slice(), i = L.indexOf(v); need(i >= 0, 'Значения уже нет в справочнике');
  x[k] = L.filter((z) => z !== v); t.put('settings', 'dicts', x); put(t, { col: 'word', key: uid(), what: WHAT.word, name: (DICTS.find(([z]) => z === k)?.[1] || k) + ': ' + v, why: w, doc: { k, v, i } });
}
export async function dropGrade(t: T, id: string, why: string) {
  const w = because(why), x = (await t.get('settings', 'grades')) || { list: [] }, i = (x.list as Grade[]).findIndex((g) => g.id === id); need(i >= 0, 'Грейда уже нет');
  const g = x.list[i], pos = Object.entries<string>(x.pos || {}).filter(([, z]) => z === id).map(([p]) => p);
  x.list.splice(i, 1); x.pos = Object.fromEntries(Object.entries(x.pos || {}).filter(([, z]) => z !== id)); t.put('settings', 'grades', x);
  put(t, { col: 'grade', key: uid(), what: WHAT.grade, name: g.id + ' ' + g.name, why: w, doc: { g, i, pos } });
}
/** The picture itself stays in the database until it is deleted for good. */
export async function dropPic(t: T, id: string, pic: string, why: string) {
  const w = because(why), a = await t.must<Asset>('assets', id, 'Оборудование'), p = a.pics?.find((z) => z.id === pic); need(p, 'Это фото уже удалено');
  a.pics = a.pics!.filter((z) => z.id !== pic); a.hist = [...(a.hist || []), { d: today(), a: PICS, txt: 'удалено одно фото', by: t.me.name }]; t.put('assets', id, a);
  put(t, { col: 'pic', key: pic + '-' + id, what: WHAT.pic, name: a.inv + ', снято ' + fd(p!.d), why: w, doc: { asset: id, pic: p } });
}

/** Why the record cannot come back now; empty when it can. */
export function stopRestore(x: Trashed): string {
  if (x.purged) return 'Запись удалена окончательно'; const o: any = isPart(x.col) ? x.doc : decode(PATH(x.col), x.key, x.doc);
  const here = ({ requests: S.reqs, assets: S.assets, staff: S.staff, suppliers: S.sups, rates: S.rates, purchases: S.purs, budgets: S.buds, checks: S.checks, repairs: S.repairs, rights: S.rights, tpl: S.tpl } as Record<string, object>)[x.col];
  if (here && x.key in here) return x.col === 'tpl' ? 'У документа уже есть другой шаблон: сначала удалите его' : 'Такая запись уже есть: её создали снова или вернули из резервной копии';
  switch (x.col) {
    case 'requests': { const r = Object.values(S.reqs).find((z) => rno(z) === rno(o)), h = o.hire && isOpen(o) && Object.values(S.reqs).find((z) => z.hire && isOpen(z) && nk(z.emp) === nk(o.emp)); return r ? 'Номер ' + rno(o) + ' уже занят другой заявкой' : h ? 'На сотрудника уже есть открытая заявка ' + rno(h) : ''; }
    case 'assets': { const a = Object.values(S.assets).find((z) => z.inv === o.inv); if (a) return 'Инвентарный номер ' + o.inv + ' уже занят'; try { if (o.sn) checkSn([o.sn], x.key); } catch (e: any) { return e.message; } return ''; }
    case 'staff': { const p = o.name && Object.values(S.staff).find((z) => z.name && !z.gone && nk(z.name) === nk(o.name)); return p ? 'Такой сотрудник уже есть в списке: ' + p.name : ''; }
    case 'suppliers': return Object.values(S.sups).some((z) => norm(z.name) === norm(o.name)) ? 'Поставщик с таким названием уже есть' : '';
    case 'purchases': return Object.values(S.purs).some((z) => z.no === (o as Purchase).no) ? 'Номер ' + o.no + ' уже занят другой закупкой' : !S.reqs[o.req] ? 'Нет заявки ' + o.reqNo + ', к которой относится закупка' + (S.trash['requests~' + o.req] && !S.trash['requests~' + o.req].purged ? ': сначала восстановите её' : '') : '';
    case 'budgets': return Object.values(S.buds).some((z) => z.year === (o as Budget).year && norm(z.name) === norm(o.name)) ? 'Бюджет с таким названием на ' + o.year + ' год уже есть' : '';
    case 'rights': return Object.values(S.rights).some((z) => norm(z.name) === norm(o.name)) ? 'Роль с таким названием уже есть' : '';
    case 'roles': return (S.acc || []).some((z) => z.email === x.key) ? 'Доступ для этой почты уже выдан заново' : o.role && !BUILT.includes(o.role) && !S.rights[o.role] ? 'Роли, которая была у человека, больше нет: сначала восстановите её' : '';
    case 'word': return (S.dict[o.k] || []).some((z) => norm(z) === norm(o.v)) ? 'Такое значение уже есть в справочнике' : '';
    case 'grade': return S.grades.some((g) => g.id === o.g.id) ? 'Грейд ' + o.g.id + ' уже есть' : '';
    case 'pic': return !S.assets[o.asset] ? 'Нет карточки, к которой относится фото: сначала восстановите оборудование' : '';
    default: return '';
  }
}
export async function restore(t: T, id: string) {
  const x = await t.must<Trashed>('trash', id, 'Корзина'), stop = stopRestore(x); need(!stop, stop); const d = x.doc;
  if (x.col === 'word') { const s = (await t.get('settings', 'dicts')) || clone(DICT0), L = (s[d.k] || []).slice(); L.splice(d.i, 0, d.v); s[d.k] = L; t.put('settings', 'dicts', s); }
  else if (x.col === 'grade') { const s = (await t.get('settings', 'grades')) || { list: [] }; s.list.splice(d.i, 0, d.g); s.pos = { ...Object.fromEntries((d.pos as string[]).map((p) => [p, d.g.id])), ...(s.pos || {}) }; t.put('settings', 'grades', s); }
  else if (x.col === 'pic') { const a = await t.must<Asset>('assets', d.asset, 'Оборудование'); a.pics = [...(a.pics || []), d.pic as Pic].sort((p, q) => (p.d < q.d ? -1 : 1)); a.hist = [...(a.hist || []), { d: today(), a: PICS, txt: 'фото восстановлено из корзины', by: t.me.name }]; t.put('assets', d.asset, a); }
  else {
    const path = PATH(x.col), o: any = decode(path, x.key, d); need(!(await t.get(path, x.key)), 'Такая запись уже есть');
    if (x.col === 'assets') { if (x.price) Object.assign(o, { cost: x.price.cost, cur: x.price.cur }); o.hist = [...(o.hist || []), { d: today(), a: 'Восстановление', txt: 'из корзины, удаляли ' + fd(x.at.slice(0, 10)), by: t.me.name }]; }
    if (x.col === 'requests') o.log = [...(o.log || []), [t.now, 'Восстановлена из корзины', t.me.name]];
    if (x.col === 'purchases') o.log = [...(o.log || []), { t: t.now, x: 'Восстановлена из корзины', w: t.me.name }];
    // Who made the record and when is kept beside, because "by" is always the person who writes it now.
    if (x.col === 'rates') o.made = { by: d.by, at: d.at };
    if (['purchases', 'budgets', 'checks', 'repairs'].includes(x.col)) o.restored = true;
    t.put(path, x.key, o);
  }
  t.del('trash', id); t.note('Восстановление', x.what + ': ' + x.name, x.key, { kind: 'restore', mod: trashMod(x) });
}
/** The content goes, a note of what it was, who deleted it and why stays for good. */
export async function purge(t: T, id: string, why: string) {
  need(why.trim(), 'Напишите причину'); const x = await t.must<Trashed>('trash', id, 'Корзина'); need(!x.purged, 'Запись уже удалена окончательно'); const keep = stopPurge(x); need(!keep, 'Окончательно удалить нельзя: ' + keep);
  const pics: string[] = x.col === 'pic' ? [x.doc.pic.id] : x.col === 'assets' ? (decode('assets', x.key, x.doc).pics || []).map((p: Pic) => p.id) : [];
  // A picture may be shared by units added together, some of which may lie in the trash too.
  for (const p of pics) if (lone(p, x.col === 'assets' ? x.key : '') && !Object.values(S.trash).some((z) => z.id !== id && !z.purged && JSON.stringify(z.doc).includes(p))) dropPhoto(t, p);
  const { doc: _d, price: _p, links: _l, ...rest } = x; t.put('trash', id, { ...rest, purged: new Date(t.now).toISOString(), purgedBy: t.me.name, purgeWhy: why.trim().slice(0, 500), op: t.op });
  t.note('Окончательное удаление', x.what + ': ' + x.name, x.key, { kind: 'purge', why: why.trim(), mod: trashMod(x) });
}
/** What is inside a deleted record, for looking at it. */
export const lookInto = (x: Trashed): Doc => (x.col === 'word' ? { name: x.doc.v } : x.col === 'grade' ? { ...x.doc.g, positions: x.doc.pos } : x.col === 'pic' ? x.doc.pic : { ...decode(PATH(x.col), x.key, x.doc), ...(x.price ? { price: x.price.cost, cur: x.price.cur } : {}) });
