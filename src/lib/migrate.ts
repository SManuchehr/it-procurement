// Requests and equipment of version 3 in the new form. Pure: the same code shows old data before the move and does the move itself.
// Finished operations are not touched: log, movement history and all the old forms are carried over as they were.
import { nk, norm } from './util';
import { aName, FIX, FREE, OFF, OUT, RES, USE, type Asset, type Line, type LineSt, type OldReq, type Req, type ReqSt } from './model';

const AST: Record<string, string> = { 'На складе': FREE, 'Выдан': USE, 'В ремонте': FIX, 'Списан': OFF };
const like = (a: string, b: string) => { a = norm(a); b = norm(b); return !!a && !!b && a.split(' / ').some((x) => b.startsWith(x) || x.startsWith(b)); };

export function upgradeAll(R: Record<string, any>, A: Record<string, any>): { reqs: Record<string, Req>; assets: Record<string, Asset>; notes: string[] } {
  const assets: Record<string, Asset> = {}, reqs: Record<string, Req> = {}, notes: string[] = [];
  for (const [id, o] of Object.entries(A)) { const { legacy, ...a } = o; assets[id] = legacy ? { ...a, status: AST[a.status] || a.status, res: '', chk: false, hmail: '', rev: a.rev || 0, hist: a.hist || [] } : a; }
  for (const [id, o] of Object.entries(R)) {
    if (!o.legacy) { reqs[id] = o as Req; continue; }
    const r = o as OldReq & { rev?: number }, x = r.d?.[1] || {}, d10 = r.d?.[10] || {}, open = r.status === 'В работе';
    const L = Object.values(assets).filter((a) => a.req === id || r.stock?.includes(a.id)).sort((a, b) => (a.inv < b.inv ? -1 : 1)), lines: Line[] = [], mine = nk(d10.emp || x.emp);
    for (const a of L) {
      const has = [OUT, USE, FIX].includes(a.status) && nk(a.holder) === mine;
      const st: LineSt = has ? 'Выдано' : open && (a.res === id || (a.status === FREE && !a.res)) ? ((r.stage || 0) >= 10 ? 'Готово к выдаче' : 'Зарезервировано') : 'Возвращено';
      if (st === 'Зарезервировано' || st === 'Готово к выдаче') { a.status = RES; a.res = id; a.req = id; a.reqNo = a.reqNo || r.year + '-' + String(r.no).padStart(3, '0'); }
      lines.push({ id: 'l' + a.id, type: a.type || a.name || '', spec: a.params || '', st, asset: a.id, inv: a.inv, name: aName(a), hist: [] });
    }
    // What was asked for and has no unit yet.
    if (open) {
      const items: any[] = r.d?.[3]?.items?.length ? r.d[3].items : (x.need || []).map((n: string) => ({ name: n, spec: '', qty: 1 })), used = new Set<string>();
      let k = 0;
      for (const i of items) for (let q = 0; q < Math.max(1, Number(i.qty) || 1); q++) {
        const got = lines.find((l) => l.asset && !used.has(l.id) && like(i.name, l.type)); if (got) { used.add(got.id); continue; }
        lines.push({ id: 'n' + k++ + id, type: String(i.name || '').split(' / ')[0], spec: i.spec || '', st: 'Проверка', price: Number(i.price) || undefined, hist: [] });
      }
      if ((r.stage || 0) >= 4 && (r.stage || 0) <= 7 && lines.some((l) => l.st === 'Проверка')) notes.push('Заявка ' + r.year + '-' + String(r.no).padStart(3, '0') + ': закупка была на этапе ' + r.stage + '. Прежние предложения и решение остались во вкладке «Документы», закупку нужно завести заново, чтобы она прошла через бюджет');
    }
    const status: ReqSt = open ? (lines.some((l) => l.asset) || (r.stage || 0) > 2 ? 'В работе' : 'На проверке') : (r.status as ReqSt);
    if (status === 'На проверке') lines.length = 0;
    reqs[id] = {
      id, v: 2, rev: r.rev || 0, no: r.no, year: r.year, created: r.created, status, creator: '', author: x.head || '', emp: x.emp || '', pos: d10.pos || x.pos || '', dept: d10.dept || x.dept || '', dir: '', head: x.head || '', empMail: '',
      kind: x.kind || '', due: x.due || '', why: x.why || '', extra: '', need: x.need || [], grade: '', exc: '', lines, log: r.log || [],
      ...(r.d?.[9] ? { prep: r.d[9] } : {}), ...(r.d?.[10] ? { issue: r.d[10] } : {}), ...(r.sample ? { sample: true } : {}),
      old: { stage: r.stage, status: r.status, d: r.d || {}, done: r.done || {}, ...(r.skip ? { skip: r.skip } : {}), ...(r.stock ? { stock: r.stock } : {}) },
    };
  }
  return { reqs, assets, notes };
}
