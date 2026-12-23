// What the head of a department fills in: who, what and why. The same form is used to correct a request.
import { useState } from 'react';
import { Send } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { createReq, editReq, type ReqForm as F } from '../lib/ops';
import { knownDept, knownHead, personByName } from '../lib/logic';
import { KINDS, NEEDS, type Person, type Req } from '../lib/model';
import { can, scope } from '../lib/roles';
import { fd, norm } from '../lib/util';
import { Choice, L, Star, StarNote } from './bits';
import { Combo } from './Combo';
import { sure } from './Sure';
import { go, leave } from './nav';
import { btn, cx, formGrid, note, panel } from '../ui';

const START = { person: null as Partial<Person> | null };
/** Open a new request, filled in for a person when they are known. */
export function newRequest(p?: Person) { START.person = p || null; go('z-new'); }

export const blank = (p?: Partial<Person> | null): F => {
  const own = scope() === 'dept', dept = own ? S.me?.dept || '' : p?.dept || '';
  return { emp: p?.name || '', pos: p?.pos || '', dept, dir: p?.dir || '', head: own ? S.me!.name : knownHead(dept), empMail: p?.mail || '', kind: KINDS[0], due: '', why: '', extra: '', need: [] };
};
export const formOf = (r: Req): F => ({ emp: r.emp, pos: r.pos, dept: r.dept, dir: r.dir || '', head: r.head, empMail: r.empMail || '', kind: r.kind, due: r.due, why: r.why, extra: r.extra || '', need: r.need });

export function ReqForm({ r, onDone }: { r?: Req; onDone?: () => void }) {
  const [f, setF] = useState<F>(() => { const p = START.person; START.person = null; return r ? formOf(r) : blank(p); }), [busy, setBusy] = useState(false), [more, setMore] = useState(!!(r?.dir || r?.extra || r?.empMail));
  const own = scope() === 'dept', set = (x: Partial<F>) => { leave.dirty = true; setF({ ...f, ...x }); };
  const needs = [...NEEDS, ...f.need.filter((n) => !NEEDS.includes(n)), ...S.dict.types.filter((t) => !NEEDS.some((n) => norm(n).includes(norm(t))) && !f.need.includes(t))];
  const who = (v: string) => { const p = personByName(v), dept = own ? f.dept : knownDept(v) || f.dept; set({ emp: v, ...(p ? { pos: p.pos || f.pos, dir: p.dir || f.dir, empMail: p.mail || f.empMail } : {}), dept, head: own ? f.head : knownHead(dept) || f.head }); };
  const submit = async () => {
    if (!f.need.length) { toast('Отметьте, что требуется'); return; }
    if (own && !f.dept) { toast('Вам не назначено подразделение: обратитесь к администратору'); return; }
    const again = r?.status === 'На доработке', q = { title: !r ? 'Отправить заявку в NavTech?' : again ? 'Отправить заявку на проверку?' : 'Сохранить изменения заявки?', ok: r && !again ? 'Сохранить' : 'Отправить', rows: [['Сотрудник', f.emp], ['Должность', f.pos], ['Подразделение', f.dept], ['Требуется', f.need.join(', ')], ['Нужно к', fd(f.due)]] as [string, string][] };
    setBusy(true);
    const x = await sure(q, () => act<unknown>((t) => (r ? editReq(t, r.id, f) : createReq(t, f)), r ? 'Сохранено' : (z) => 'Заявка ' + (z as Req).year + '-' + String((z as Req).no).padStart(3, '0') + ' отправлена в NavTech'));
    setBusy(false); if (x === undefined) return; leave.dirty = false; if (r) onDone?.(); else go('z-' + (x as Req).id);
  };
  return (
    <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div><L t="Сотрудник" req><Combo strict required list="dl-emps" value={f.emp} onChange={who} placeholder="Выберите из списка" /></L>
        <p className={cx(note, 'mt-1')}>{can('staff') ? <>Нет в списке? <a href="#shtat">Добавьте в «Сотрудники»</a></> : 'Нет в списке? Попросите NavTech добавить сотрудника.'}</p></div>
      <L t="Должность" req><Combo strict required list="dl-pos" placeholder="Выберите из списка" value={f.pos} onChange={(v) => set({ pos: v })} /></L>
      <L t="Подразделение" req>{own ? <input value={f.dept || 'не назначено: обратитесь к администратору'} disabled /> : <Combo required list="dl-depts" value={f.dept} onChange={(v) => set({ dept: v, head: knownHead(v) || f.head })} />}</L>
      <L t="Нужно к дате"><input type="date" value={f.due} onChange={(e) => set({ due: e.target.value })} /></L>
      <fieldset className="col-span-full flex flex-wrap gap-1.5"><legend>Что требуется<Star /></legend>
        {[...new Set(needs)].map((z) => { const on = f.need.includes(z); return <label key={z} className={cx('flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 leading-tight pointer-coarse:min-h-11', on ? 'border-acc bg-sel' : 'border-field')}><input type="checkbox" className="m-0 size-4 flex-none" checked={on} onChange={() => set({ need: on ? f.need.filter((n) => n !== z) : [...f.need, z] })} />{z}</label>; })}
      </fieldset>
      <L t="Обоснование" wide req><textarea required rows={3} value={f.why} placeholder="Зачем нужно оборудование и для каких задач" onChange={(e) => set({ why: e.target.value })} /></L>
      <div className="col-span-full"><span className="mb-1 block text-xs font-medium text-mute">Основание</span><Choice label="Основание" list={KINDS} value={f.kind} onPick={(kind) => set({ kind })} /></div>
      {more ? <>
        <L t="Направление"><Combo list="dl-dirs" value={f.dir || ''} onChange={(v) => set({ dir: v })} /></L>
        <L t="Особые требования к работе"><Combo list="dl-needs" value={f.extra || ''} onChange={(v) => set({ extra: v })} /></L>
        {!own && <L t="Руководитель подразделения"><Combo list="dl-emps" value={f.head} onChange={(v) => set({ head: v })} /></L>}
        <L t="Почта сотрудника (чтобы он видел свою заявку)"><input type="email" value={f.empMail || ''} onChange={(e) => set({ empMail: e.target.value })} /></L>
      </> : <button type="button" className={cx(btn.quiet, 'col-span-full -ml-2 justify-self-start px-2')} onClick={() => setMore(true)}>Направление, особые требования, почта</button>}
      <StarNote />
      <div className="col-span-full mt-1 flex flex-wrap items-center gap-2 border-t border-t-rule pt-4">
        <button type="submit" className={btn.hot} disabled={busy}><Send size={16} />{busy ? 'Сохраняется…' : r ? (r.status === 'На доработке' ? 'Отправить на проверку' : 'Сохранить') : 'Отправить заявку'}</button>
        <button type="button" onClick={() => { leave.dirty = false; if (r) onDone?.(); else history.length > 1 ? history.back() : go('doska'); }}>Отмена</button>
        {!r && <span className={cx(note, 'flex-1 basis-52')}>NavTech проверит заявку, подберёт технику по грейду и посмотрит склад.</span>}
      </div>
    </form>
  );
}
