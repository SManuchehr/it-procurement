// HR fills in an offer once. The set of the grade, the notes, the staff list and the request are done by the application.
import { useMemo, useState } from 'react';
import { Plus, UserPlus, X } from 'lucide-react';
import { act, S } from '../lib/store';
import { hireReq, rno, vacancy, type HireForm as F } from '../lib/ops';
import { knownHead, personByName } from '../lib/logic';
import { suggest } from '../lib/grades';
import { planFor } from '../lib/notes';
import { HrFile } from './HrFile';
import { SheetHelp } from './SheetHelp';
import type { Line, Req } from '../lib/model';
import { can } from '../lib/roles';
import { fd } from '../lib/util';
import { L, Star, StarNote } from './bits';
import { Combo } from './Combo';
import { sure } from './Sure';
import { go, leave } from './nav';
import { btn, cx, formGrid, note, panel } from '../ui';

export const HireButton = () => (can('hire') && S.ready ? <button type="button" className={can('req.create') ? 'ml-auto' : btn.hot} onClick={() => go('z-hire')}><UserPlus size={18} />Новый сотрудник</button> : null);

/** Positions with what the notes changed. */
export const Kit = ({ L: rows, onDrop }: { L: Line[]; onDrop?: (l: Line, i: number) => void }) => (
  <ul className="m-0 grid list-none divide-y divide-rule p-0">{rows.map((l, i) => <li key={l.id + i} className="flex items-start gap-3 py-2 first:pt-0 last:pb-0"><span className="flex-1"><span className="font-medium">{l.type}</span>{l.spec && <span className={cx(note, 'block')}>{l.spec}</span>}{l.note && <span className="block text-xs font-medium text-accink">По примечанию: {l.note}</span>}</span>{onDrop && <button type="button" className={btn.icon} aria-label={'Убрать ' + l.type} onClick={() => onDrop(l, i)}><X size={16} /></button>}</li>)}</ul>
);

export function HireForm({ r, start, onDone }: { r?: Req; start?: Partial<F>; onDone?: () => void }) {
  const [f, setF] = useState<F>(() => ({ emp: r?.emp || '', pos: r?.pos || '', dept: r?.dept || '', dir: r?.dir || '', head: r?.head || '', empMail: r?.empMail || '', due: r?.due || '', grade: r?.grade || '', gradeWhy: r?.gradeWhy || '', note: r?.hire?.note || '', order: r?.hire?.order || '', orderDate: r?.hire?.orderDate || '', ...start }));
  // Picked by hand once, the grade no longer follows the position. Dropped types stay dropped while the notes are being typed.
  const [own, setOwn] = useState(!!r || !!start?.grade), [off, setOff] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const best = useMemo(() => suggest({ pos: f.pos, dept: f.dept, dir: f.dir, extra: f.note }), [f.pos, f.dept, f.dir, f.note, S.grades]), grade = own ? f.grade : best?.g.id || f.grade, g = S.grades.find((z) => z.id === grade);
  const plan = useMemo(() => planFor(grade, f.note), [grade, f.note, S.grades]), lines = plan.lines.filter((l) => !off.includes(l.type)), odd = !!best && !!grade && best.g.id !== grade;
  const set = (x: Partial<F>) => { leave.dirty = true; setF({ ...f, ...x }); }, there = personByName(f.emp), free = !there && f.pos && f.dept ? vacancy(f.pos, f.dept) : undefined;
  const submit = async () => {
    setBusy(true);
    const x = await sure({ title: r ? 'Сохранить и отправить заявку?' : 'Оформить сотрудника и создать заявку?', text: 'Заявка на технику создастся сама и сразу попадёт в NavTech.', rows: [['Сотрудник', f.emp], ['Должность', f.pos], ['Отдел', f.dept], ['Выход', fd(f.due)], ['Грейд', g ? g.id + ' ' + g.name : ''], ['Комплект', <>{lines.map((l, i) => <span key={i} className="block">{l.type}{l.note && ': ' + l.note}</span>)}</>], ['Прочтёт NavTech', plan.rest.join('; ')]], ok: r ? 'Сохранить и отправить' : 'Оформить и создать заявку' },
      () => act((t) => hireReq(t, { ...f, grade }, { lines, rest: plan.rest }, best?.g.id, r?.id), (z) => 'Заявка ' + rno(z) + (r ? ' обновлена' : ' создана и отправлена в NavTech')));
    setBusy(false); if (x === undefined) return; leave.dirty = false; if (r) onDone?.(); else go('z-' + x.id);
  };
  return (
    <form className={cx(panel, formGrid)} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="col-span-full"><L t="ФИО" req><input required value={f.emp} onChange={(e) => set({ emp: e.target.value })} /></L>{there?.gone && !r ? <p className={cx(note, 'mt-1')}>Работал здесь раньше: вернётся в список сотрудников.</p> : there && !r && <p className={cx(note, 'mt-1')}>Уже есть в списке сотрудников: {[there.pos, there.dept].filter(Boolean).join(', ')}. Вторая запись не появится, заявка будет на этого человека.</p>}{free && !r && <p className={cx(note, 'mt-1')}>Займёт свободную строку штатного списка{free.n && ' № ' + free.n}.</p>}</div>
      <L t="Отдел" req><Combo strict add required list="dl-depts" placeholder="Выберите из списка" value={f.dept} onChange={(v) => set({ dept: v, head: knownHead(v) || f.head })} /></L>
      <div><L t="Должность" req><Combo strict add required list="dl-pos" placeholder="Выберите из списка" value={f.pos} onChange={(v) => set({ pos: v })} /></L>{can('dicts') && <p className={cx(note, 'mt-1')}>Нет в списке? Напечатайте название и нажмите «Добавить».</p>}</div>
      <L t="Дата выхода на работу" req><input type="date" required value={f.due} onChange={(e) => set({ due: e.target.value })} /></L><L t="Направление"><Combo list="dl-dirs" value={f.dir} onChange={(v) => set({ dir: v })} /></L>
      <L t="Приказ №"><input value={f.order} onChange={(e) => set({ order: e.target.value })} /></L><L t="Дата приказа"><input type="date" value={f.orderDate} onChange={(e) => set({ orderDate: e.target.value })} /></L>
      <L t="Руководитель"><Combo list="dl-emps" value={f.head} onChange={(v) => set({ head: v })} /></L><L t="Почта сотрудника"><input type="email" value={f.empMail} onChange={(e) => set({ empMail: e.target.value })} /></L>
      <div className="col-span-full"><span className="mb-1 block text-xs font-medium text-mute">Грейд оборудования<Star /></span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Грейд оборудования">{S.grades.map((z) => <button key={z.id} type="button" title={z.note} aria-pressed={z.id === grade} className={cx('px-3', z.id === grade && 'border-acc bg-sel text-accink hover:bg-sel')} onClick={() => { setOwn(true); setOff([]); set({ grade: z.id }); }}>{z.id} {z.name}</button>)}</div>
        <p className={cx(note, 'mt-1')}>{!S.grades.length ? 'Грейды ещё не заведены: «Справочники → Грейды».' : best ? <>По должности и отделу подходит <b>{best.g.id} {best.g.name}</b>.</> : g ? g.note : 'Выберите грейд: для этой должности он не определён.'}</p></div>
      {odd && <L t={'Почему не ' + best!.g.id + ' (исключение утверждает администратор)'} wide req><input required value={f.gradeWhy} onChange={(e) => set({ gradeWhy: e.target.value })} /></L>}
      <div className="col-span-full"><L t="Особые примечания"><textarea rows={3} value={f.note} placeholder="Например: монитор 27 не подходит, заменить на 32. Без гарнитуры. ОЗУ 32 ГБ" onChange={(e) => set({ note: e.target.value })} /></L><p className={cx(note, 'mt-1')}>Пишите обычными словами: состав ниже изменится сразу.</p></div>
      {g && <section className="col-span-full rounded-lg bg-soft px-4 py-3" aria-live="polite">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3>Что получит сотрудник</h3>{off.length > 0 && <button type="button" className={cx(btn.quiet, 'min-h-8 px-2')} onClick={() => setOff([])}><Plus size={16} />Вернуть убранное</button>}</div>
        {lines.length ? <Kit L={lines} onDrop={(l) => { leave.dirty = true; setOff([...off, l.type]); }} /> : <p className="text-mute">Комплект пуст.</p>}
        {plan.done.some((x) => x.endsWith('не нужно')) && <p className="mt-2 text-xs font-medium text-accink">Убрано по примечанию: {plan.done.filter((x) => x.endsWith('не нужно')).map((x) => x.split(':')[0].toLowerCase()).join(', ')}.</p>}
        {plan.rest.length > 0 && <p className="mt-2 text-xs text-wait">Не изменило состав, NavTech прочтёт и учтёт: {plan.rest.join('; ')}.</p>}
      </section>}
      <StarNote />
      <div className="col-span-full mt-1 flex flex-wrap items-center gap-2 border-t border-t-rule pt-4"><button type="submit" className={btn.hot} disabled={busy || !grade || !lines.length}><UserPlus size={16} />{busy ? 'Сохраняется…' : r ? 'Сохранить и отправить' : 'Оформить и создать заявку'}</button><button type="button" onClick={() => { leave.dirty = false; if (r) onDone?.(); else if (onDone) onDone(); else go('obzor'); }}>Отмена</button></div>
    </form>
  );
}

/** New employees: from the file of HR, or by hand. */
export function Hire() {
  const [x, setX] = useState<{ k: number; start?: Partial<F> } | null>(null), open = (start?: Partial<F>) => { setX({ k: Date.now(), start }); setTimeout(() => document.getElementById('hand')?.scrollIntoView({ block: 'start' }), 50); };
  return <div className="grid max-w-[980px] gap-4"><SheetHelp /><HrFile onForm={open} />{x ? <section id="hand" className="scroll-mt-16"><h2 className="mb-2">Заполнить вручную</h2><HireForm key={x.k} start={x.start} onDone={() => { leave.dirty = false; setX(null); }} /></section> : <button type="button" className="justify-self-start" onClick={() => open()}><UserPlus size={16} />Заполнить вручную</button>}</div>;
}
