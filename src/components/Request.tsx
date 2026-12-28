// One request from the need to the hand-over: the next step on top, then positions with their own status, purchases, workplace, documents and history.
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Link, PackageCheck, Pencil, Plus, RotateCcw, ShoppingCart, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { acceptReq, confirmExc, decideReq, delReq, fresh, issue, linesFor, newLine, reserve, savePrep, signed, unreserve } from '../lib/ops';
import { createPurchase } from '../lib/buy';
import { autoPick, candidates, isLate, isOpen, PHASE, phase, reqAssets, reqPurs, rno, WAY } from '../lib/logic';
import { can, scope } from '../lib/roles';
import { planFor } from '../lib/notes';
import { suggest } from '../lib/grades';
import { sum } from '../lib/money';
import { aName, CHECKLIST, OUT, type Asset, type Line, type Req, type StageData } from '../lib/model';
import { days, daysTo, fd, today } from '../lib/util';
import { AssetTag, Confirm, Inv, L, LineTag, Loading, LogList, Menu, NowTag, PurTag, ReqTag, Smp, Star, Tabs, tag, Way } from './bits';
import { sure } from './Sure';
import { Combo } from './Combo';
import { TgPerson } from './Telegram';
import { ReqDocs } from './ReqDocs';
import { ReqForm } from './ReqForm';
import { Hire, HireForm, Kit } from './HireForm';
import { openMove } from './MoveDialog';
import { go, leave, mayLeave } from './nav';
import { btn, cx, empty, formGrid, lbl, note, panel } from '../ui';

export const dueText = (r: Req) => { const n = daysTo(r.due); return n === null || !isOpen(r) ? '' : n < 0 ? 'просрочено на ' + days(n) : n === 0 ? 'сегодня' : 'через ' + days(n); };
const ck = 'flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 leading-tight pointer-coarse:min-h-11';
const KV = ({ rows }: { rows: [string, React.ReactNode][] }) => <dl className="m-0 grid grid-cols-[minmax(110px,auto)_1fr] gap-x-5 gap-y-1.5 [&_dd]:m-0 [&_dd]:wrap-anywhere [&_dt]:text-mute">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

const who = (r: Req): [string, string][] => [['Заявка', rno(r)], ['Сотрудник', [r.emp, r.dept].filter(Boolean).join(', ')]];
const sendBack = (r: Req) => sure({ title: 'Вернуть заявку на доработку?', text: 'Автор заявки увидит, что нужно исправить.', rows: who(r), why: 'Что доработать', ok: 'Вернуть на доработку' }, (w) => act((t) => decideReq(t, r.id, 'На доработке', w), 'Заявка возвращена'));
const reject = (r: Req) => sure({ title: 'Отклонить заявку?', text: 'Работа по заявке прекратится. Позже её можно вернуть на проверку.', rows: who(r), why: 'Причина отказа', ok: 'Отклонить заявку', bad: true }, (w) => act((t) => decideReq(t, r.id, 'Отклонена', w), 'Заявка отклонена'));

/** Grade and positions: the first check, and later changes of positions not yet closed. */
function Setup({ r, onClose }: { r: Req; onClose?: () => void }) {
  const first = r.status === 'На проверке', best = useMemo(() => suggest(r), [r, S.grades]);
  const [grade, setG] = useState(r.grade || best?.g.id || ''), [why, setWhy] = useState(r.gradeWhy || ''), [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Line[]>(() => (first ? r.hire?.lines || linesFor(r.need, r.grade || best?.g.id) : r.lines.filter((l) => l.st === 'Проверка')));
  const set = (i: number, x: Partial<Line>) => { leave.dirty = true; setRows(rows.map((l, j) => (j === i ? { ...l, ...x } : l))); };
  const pick = (id: string) => { leave.dirty = true; setG(id); setRows(r.hire && first ? planFor(id, r.hire.note).lines : linesFor(first ? r.need : rows.map((l) => l.type), id)); };
  const odd = !!best && !!grade && grade !== best.g.id, g = S.grades.find((z) => z.id === grade), extra = (g?.items || []).filter((i) => !rows.some((l) => l.type === i.type));
  const save = async () => {
    if (rows.some((l) => !l.type.trim())) { toast('Укажите тип оборудования в каждой позиции'); return; }
    if (odd && !why.trim()) { toast('Напишите, почему выбран другой грейд'); return; }
    setBusy(true); const x = await sure({ title: first ? 'Принять заявку в работу?' : 'Сохранить новый состав?', text: odd ? 'Грейд отличается от рекомендованного: исключение утвердит администратор.' : undefined, rows: [...who(r), ['Грейд', g ? g.id + ' ' + g.name : ''], ['Позиции', rows.map((l) => l.type).join(', ')]], ok: first ? 'Принять в работу' : 'Сохранить состав' }, () => act((t) => acceptReq(t, r.id, { grade, suggested: best?.g.id, why, lines: rows }), first ? 'Заявка принята в работу' : 'Состав сохранён')); setBusy(false); if (x !== undefined) { leave.dirty = false; onClose?.(); } };
  return (
    <section className={panel}>
      <h2>{first ? 'Проверка заявки' : 'Изменить состав'}</h2>
      <p className={cx(note, 'mt-1 mb-4')}>{best ? <>Рекомендован грейд <b>{best.g.id} {best.g.name}</b> ({best.why}).</> : r.hire ? <>Грейд {r.grade} указал HR. Проверьте состав и примите заявку.</> : S.grades.length ? 'Грейд по должности и подразделению не определён: выберите сами. Правила задаются в «Справочники → Грейды».' : 'Грейды ещё не заведены: «Справочники → Грейды».'}</p>
      {first && r.hire && <div className="mb-4 rounded-lg bg-soft px-4 py-3"><p><b>Заявка от HR{r.grade && ', грейд ' + r.grade}.</b> {r.hire.note ? <>Примечание: «{r.hire.note}»</> : 'Особых примечаний нет.'}</p>{rows.some((l) => l.note) && <p className="mt-1">Уже учтено: {rows.filter((l) => l.note).map((l) => l.type.toLowerCase() + ' (' + l.note + ')').join(', ')}.</p>}{r.hire.rest.length > 0 && <p className="mt-1 text-wait">Учтите сами: {r.hire.rest.join('; ')}.</p>}</div>}
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Грейд">{S.grades.map((z) => <button key={z.id} type="button" title={z.note} aria-pressed={z.id === grade} className={cx('px-3', z.id === grade && 'border-acc bg-sel text-accink hover:bg-sel')} onClick={() => pick(z.id)}>{z.id} {z.name}</button>)}</div>
      {odd && <div className="mb-4"><L t={'Почему не ' + best!.g.id + ' (исключение утверждает администратор)'} wide req><input value={why} onChange={(e) => { leave.dirty = true; setWhy(e.target.value); }} /></L></div>}
      <p className={lbl}>Тип оборудования<Star /> и требования к нему</p>
      <div className="grid gap-2">
        {rows.map((l, i) => (
          <div key={l.id} className="grid grid-cols-[190px_1fr_auto] items-start gap-2 max-sm:grid-cols-[1fr_auto]">
            <Combo list="dl-types" aria-label="Тип" value={l.type} onChange={(v) => set(i, { type: v })} />
            <input aria-label="Требования" className="max-sm:order-3 max-sm:col-span-2" placeholder="Требования" value={l.spec} onChange={(e) => set(i, { spec: e.target.value })} />
            <button type="button" className={btn.icon} aria-label={'Убрать ' + l.type} onClick={() => { leave.dirty = true; setRows(rows.filter((_, j) => j !== i)); }}><X size={16} /></button>
          </div>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5"><button type="button" className={btn.quiet} onClick={() => setRows([...rows, newLine({})])}><Plus size={16} />Позиция</button>{extra.map((i) => <button key={i.id} type="button" className={btn.quiet} onClick={() => setRows([...rows, ...linesFor([i.type], grade)])}><Plus size={16} />{i.type}</button>)}</div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-t-rule pt-4">
        <button type="button" className={btn.hot} disabled={busy || !rows.length} onClick={save}><Check size={16} />{first ? 'Принять в работу' : 'Сохранить состав'}</button>
        {first ? <><button type="button" onClick={() => sendBack(r)}><Undo2 size={16} />Вернуть на доработку</button><button type="button" className={btn.warn} onClick={() => reject(r)}>Отклонить</button></> : <button type="button" onClick={() => { leave.dirty = false; onClose?.(); }}>Отмена</button>}
      </div>
    </section>
  );
}

/** Units in stock for one position. */
function Pick({ r, l, onClose }: { r: Req; l: Line; onClose: () => void }) {
  const C = candidates(l);
  const take = async (a: Asset, low: string[]) => { if ((await sure({ title: low.length ? 'Взять технику ниже требований?' : 'Зарезервировать со склада?', text: low.length ? 'Ниже требований: ' + low.join(', ') + '.' : undefined, rows: [['Оборудование', a.inv + ' ' + aName(a)], ...who(r)], why: low.length ? 'Почему эта техника подходит' : undefined, ok: 'Зарезервировать' }, (why) => act((t) => reserve(t, r.id, [{ line: l.id, asset: a.id, why }]), 'Зарезервировано'))) !== undefined) onClose(); };
  if (!C.length) return <p className="mt-2 text-mute">Свободного оборудования этого типа нет. <button type="button" className={btn.link} onClick={onClose}>Закрыть</button></p>;
  return (
    <div className="mt-2 grid gap-1.5 rounded-lg bg-soft p-3">
      {C.slice(0, 12).map(({ a, f }) => (
        <div key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-rule bg-card px-3 py-2">
          <Inv>{a.inv}</Inv><span className="flex-1 basis-52">{aName(a)}<span className={cx(note, 'block')}>{[a.params, a.sn && 'S/N ' + a.sn, a.cond, a.loc].filter(Boolean).join(' · ')}</span></span>
          {f.low.length ? <span className={tag.red}>ниже: {f.low.join(', ')}</span> : f.ask.length ? <span className={tag.wait}>в карточке нет: {f.ask.join(', ')}</span> : <span className={tag.ok}>подходит</span>}
          <button type="button" className={f.low.length ? undefined : btn.hot} onClick={() => take(a, f.low)}>{f.low.length ? 'Всё равно взять' : 'Взять'}</button>
        </div>
      ))}
      <button type="button" className="justify-self-start" onClick={onClose}>Закрыть</button>
    </div>
  );
}

function Lines({ r }: { r: Req }) {
  const work = r.status === 'В работе', res = work && can('reserve') && r.exc !== 'wait', buys = work && can('buy') && r.exc !== 'wait', open = r.lines.filter((l) => l.st === 'Проверка');
  const [pick, setPick] = useState(''), [hist, setHist] = useState(''), [setup, setSetup] = useState(false), auto = res ? autoPick(r) : [], got = new Set(auto.map((x) => x.line)), lack = open.filter((l) => !got.has(l.id));
  if (setup) return <Setup r={r} onClose={() => setSetup(false)} />;
  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2>Оборудование{r.grade && <span className={cx(tag.plain, 'ml-2 align-middle')}>грейд {r.grade}</span>}</h2>{work && can('req.process') && <button type="button" className={btn.quiet} onClick={() => setSetup(true)}><Pencil size={16} />Изменить состав</button>}</div>
      {(res || buys) && open.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-soft px-3 py-2.5">
          <span className="flex-1 basis-52">{auto.length ? 'На складе есть подходящее: ' + auto.length + ' из ' + open.length + '.' : 'На складе нет подходящего оборудования.'}{lack.length > 0 && ' Купить: ' + lack.map((l) => l.type.toLowerCase()).join(', ') + '.'}</span>
          {auto.length > 0 && <button type="button" className={btn.hot} onClick={() => sure({ title: 'Зарезервировать подходящее со склада?', rows: [...who(r), ['Оборудование', <>{auto.map((x) => { const a = S.assets[x.asset]; return <span key={x.line} className="block">{a.inv} {aName(a)}</span>; })}</>]], ok: 'Зарезервировать' }, () => act((t) => reserve(t, r.id, auto), 'Зарезервировано: ' + auto.length))}><Sparkles size={16} />Зарезервировать подходящее ({auto.length})</button>}
          {buys && lack.length > 0 && <button type="button" className={auto.length ? undefined : btn.hot} onClick={async () => { const p = await sure({ title: 'Создать закупку?', text: 'Номер закупки присвоится автоматически.', rows: [...who(r), ['Купить', lack.map((l) => l.type).join(', ')]], ok: 'Создать закупку' }, () => act((t) => createPurchase(t, r.id, lack.map((l) => l.id)), (z) => 'Закупка ' + z.no + ' создана: добавьте предложения')); if (p) go('p-' + p.id); }}><ShoppingCart size={16} />Купить недостающее ({lack.length})</button>}
        </div>
      )}
      {!r.lines.length && r.hire && isOpen(r) ? <><p className="mb-3 text-mute">Состав по грейду {r.grade} и примечаниям HR. Подбор начнётся, когда NavTech примет заявку.</p><Kit L={r.hire.lines} /></> : !r.lines.length ? <p className="text-mute">Позиции появятся, когда NavTech примет заявку. Требуется: {r.need.join(', ') || 'не указано'}.</p> : (
        <ul className="m-0 grid list-none divide-y divide-rule p-0">
          {r.lines.map((l) => {
            const p = l.pur ? S.purs[l.pur] : undefined, a = l.asset ? S.assets[l.asset] : undefined;
            return (
              <li key={l.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="flex-1 basis-60"><span className="font-medium">{l.name || l.type}</span>{l.spec && <span className={cx(note, 'block')}>{l.spec}</span>}{l.note && <span className="block text-xs text-accink">Примечание HR: {l.note}</span>}{l.why && <span className={cx(note, 'block')}>Причина отклонения: {l.why}</span>}</span>
                  {l.inv && (a ? <button type="button" className="min-h-0! border-0 bg-transparent p-0" aria-label={'Открыть карточку ' + l.inv} onClick={() => openMove(l.asset!)}><Inv>{l.inv}</Inv></button> : <Inv>{l.inv}</Inv>)}
                  {l.pur && !l.inv && (p ? <a href={'#p-' + l.pur}>{p.no}</a> : null)}
                  <LineTag st={l.st} />
                  {res && l.st === 'Проверка' && <button type="button" onClick={() => setPick(pick === l.id ? '' : l.id)}>Со склада</button>}
                  {res && (l.st === 'Зарезервировано' || l.st === 'Готово к выдаче') && <Confirm ask="Снять резерв?" text={l.inv + ' вернётся в свободные, позицию нужно будет подобрать заново.'} ok="Снять резерв" bad={false} className={btn.quiet} onConfirm={() => act((t) => unreserve(t, r.id, l.id), 'Резерв снят')}>Снять резерв</Confirm>}
                  {l.hist?.length > 0 && <button type="button" className={btn.link} aria-expanded={hist === l.id} onClick={() => setHist(hist === l.id ? '' : l.id)}>история</button>}
                </div>
                {pick === l.id && <Pick r={r} l={l} onClose={() => setPick('')} />}
                {hist === l.id && <div className="mt-2 rounded-lg bg-soft p-3"><LogList L={l.hist} /></div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Prep({ r }: { r: Req }) {
  const [x, setX] = useState<StageData>(() => ({ host: '', login: '', chk: [], eng: S.me?.name || S.org.it, note: '', ...(r.prep || {}) })), n = r.lines.filter((l) => l.st === 'Зарезервировано').length, set = (v: StageData) => { leave.dirty = true; setX({ ...x, ...v }); };
  const run = (ready: boolean) => act((t) => savePrep(t, r.id, x, ready), ready ? 'Готово к выдаче' : 'Чек-лист сохранён'), left = CHECKLIST.filter((c) => !(x.chk || []).includes(c));
  const save = async (ready: boolean) => { if ((ready ? await sure({ title: 'Рабочее место готово к выдаче?', text: left.length ? 'Не отмечено в чек-листе: ' + left.join(', ') + '.' : undefined, rows: [...who(r), ['Оборудование', r.lines.filter((l) => l.st === 'Зарезервировано').map((l) => l.inv).join(', ')], ['Исполнитель', x.eng]], ok: 'Готово к выдаче' }, () => run(true)) : await run(false)) !== undefined) leave.dirty = false; };
  return (
    <section className={panel}>
      <h2>Подготовка рабочего места</h2>
      <div className={cx(formGrid, 'mt-3')}>
        <L t="Имя компьютера"><input value={x.host} onChange={(e) => set({ host: e.target.value })} /></L><L t="Учётная запись"><input value={x.login} onChange={(e) => set({ login: e.target.value })} /></L>
        <fieldset className="col-span-full flex flex-wrap gap-1.5"><legend>Выполнено</legend>{CHECKLIST.map((c) => { const on = (x.chk || []).includes(c); return <label key={c} className={cx(ck, on ? 'border-acc bg-sel' : 'border-field')}><input type="checkbox" className="m-0 size-4 flex-none" checked={on} onChange={() => set({ chk: on ? x.chk.filter((z: string) => z !== c) : [...(x.chk || []), c] })} />{c}</label>; })}</fieldset>
        <L t="Исполнитель"><input value={x.eng} onChange={(e) => set({ eng: e.target.value })} /></L><L t="Примечание"><input value={x.note || ''} onChange={(e) => set({ note: e.target.value })} /></L>
        <div className="col-span-full flex flex-wrap items-center gap-2"><button type="button" className={btn.hot} onClick={() => save(true)}><Check size={16} />Готово к выдаче ({n})</button><button type="button" onClick={() => save(false)}>Сохранить чек-лист</button></div>
      </div>
    </section>
  );
}
function Issue({ r }: { r: Req }) {
  const [x, setX] = useState({ date: today(), giver: S.me?.name || S.org.it, signed: true }), n = r.lines.filter((l) => l.st === 'Готово к выдаче').length, rest = r.lines.filter((l) => !['Готово к выдаче', 'Выдано', 'Возвращено'].includes(l.st)).length;
  return (
    <section className={panel}>
      <h2>Выдача: {r.emp}</h2>
      {rest > 0 && <p className={cx(note, 'mt-1')}>Ещё не готово позиций: {rest}. Можно выдать готовое сейчас, остальное позже по этой же заявке.</p>}
      <div className={cx(formGrid, 'mt-3')}>
        <L t="Дата выдачи" req><input type="date" required value={x.date} onChange={(e) => setX({ ...x, date: e.target.value })} /></L><L t="Передал"><input value={x.giver} onChange={(e) => setX({ ...x, giver: e.target.value })} /></L>
        <label className={cx(ck, 'col-span-full', x.signed ? 'border-acc bg-sel' : 'border-field')}><input type="checkbox" className="m-0 size-4 flex-none" checked={x.signed} onChange={(e) => setX({ ...x, signed: e.target.checked })} />Сотрудник проверил комплектность и подписал акт</label>
        <button type="button" className={cx(btn.hot, 'justify-self-start')} onClick={() => { if (!x.date) { toast('Укажите дату выдачи'); return; } sure({ title: 'Выдать оборудование сотруднику?', text: x.signed ? undefined : 'Акт ещё не подписан: его нужно будет отметить отдельно.', rows: [...who(r), ['Оборудование', <>{r.lines.filter((l) => l.st === 'Готово к выдаче').map((l) => <span key={l.id} className="block">{l.inv} {l.name || l.type}</span>)}</>], ['Дата', fd(x.date)], ['Передал', x.giver]], ok: 'Выдать' }, () => act((t) => issue(t, r.id, x), 'Выдано. Акт — во вкладке «Документы»')); }}><PackageCheck size={16} />Выдать ({n})</button>
      </div>
    </section>
  );
}

export function Request({ id }: { id: string }) {
  const r = S.reqs[id], [tab, setTab] = useState<'main' | 'docs' | 'log'>('main'), [edit, setEdit] = useState(false);
  useEffect(() => () => { leave.dirty = false; }, []);
  const back = <a className="mb-2 inline-flex items-center gap-1.5 no-underline hover:underline" href="#doska" onClick={(e) => { if (!mayLeave()) e.preventDefault(); }}><ArrowLeft size={16} />Все заявки</a>;
  if (id === 'new') return <>{back}<h1 className="mb-4">Новая заявка</h1>{can('req.create') ? <div className="max-w-[820px]"><ReqForm /></div> : <p className="text-mute">Создавать заявки может руководитель подразделения или NavTech.</p>}</>;
  if (id === 'hire') return <>{back}<h1 className="mb-4">Новые сотрудники</h1>{!can('hire') ? <p className="text-mute">Оформлять новых сотрудников может HR.</p> : S.ready ? <Hire /> : <Loading />}</>;
  if (!r) return <>{back}{S.ready ? <div className={panel}><p className={empty}>Такой заявки нет или у вас нет к ней доступа.</p></div> : <Loading />}</>;
  const ph = phase(r), at = WAY.findIndex((w) => w.k.includes(ph)), P = can('commerce') ? reqPurs(r) : [], proc = can('req.process'), own = (can('req.create') || can('hire')) && !proc && (scope() === 'dept' ? r.dept === S.me?.dept : r.creator === S.me?.email);
  const canEdit = isOpen(r) && (proc || (own && r.status !== 'В работе')), busy = r.lines.some((l) => l.asset || l.pur), unsigned = reqAssets(r).filter((a) => a.status === OUT && a.req === r.id), dead = ['Отклонена', 'Отозвана'].includes(r.status);
  return (
    <>
      {back}
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1>{r.emp}</h1><ReqTag r={r} /></div>
          <p className="mt-1 text-mute">№ {rno(r)}{[r.pos, r.dept].filter(Boolean).map((z) => ' · ' + z).join('')}{r.due && <> · нужно к {fd(r.due)}{dueText(r) && <span className={isLate(r) ? 'font-medium text-bad' : undefined}> ({dueText(r)})</span>}</>}{r.eta && ph === 'delivery' && <> · поставка {fd(r.eta)}</>}<Smp on={r.sample} /></p>
        </div>
        <Menu label="Другие действия">
          <button type="button" onClick={() => { const t = 'Заявка № ' + rno(r) + ', ' + r.emp + '. ' + PHASE[ph][0] + (PHASE[ph][1] ? '. Действует: ' + PHASE[ph][1] : '') + '\n' + location.href; navigator.clipboard.writeText(t).then(() => toast('Скопировано: отправьте ответственному в мессенджер')).catch(() => toast('Буфер обмена недоступен')); }}><Link size={16} />Скопировать напоминание со ссылкой</button>
          {canEdit && <button type="button" onClick={() => { setTab('main'); setEdit(true); }}><Pencil size={16} />Изменить данные заявки</button>}
          {proc && r.status === 'В работе' && !busy && <><button type="button" onClick={() => sendBack(r)}><Undo2 size={16} />Вернуть на доработку</button><button type="button" onClick={() => reject(r)}><X size={16} />Отклонить</button></>}
          {own && fresh(r) && <Confirm ask={'Отозвать заявку ' + rno(r) + '?'} text="NavTech прекратит работу по ней." ok="Отозвать заявку" onConfirm={() => act((t) => decideReq(t, id, 'Отозвана'), 'Заявка отозвана')}><X size={16} />Отозвать заявку</Confirm>}
          {proc && dead && <button type="button" onClick={() => sure({ title: 'Вернуть заявку в работу?', text: 'Она снова попадёт на проверку.', rows: who(r), ok: 'Вернуть в работу' }, () => act((t) => decideReq(t, id, 'На проверке'), 'Заявка снова на проверке'))}><RotateCcw size={16} />Вернуть в работу</button>}
          {can('req.delete') && !r.lines.some((l) => l.pur || (l.asset && l.st !== 'Возвращено')) && <Confirm className="text-bad" ask={'Удалить заявку ' + rno(r) + '?'} text="Заявка и её история удалятся без возможности вернуть." ok="Удалить заявку" onConfirm={async () => { if ((await act((t) => delReq(t, id), 'Заявка удалена')) !== undefined) go('doska'); }}><Trash2 size={16} />Удалить заявку</Confirm>}
        </Menu>
      </div>
      {!dead && <Way label="Путь заявки" list={WAY.map((w) => w.t)} at={at} end={ph === 'use' || ph === 'end'} />}
      {r.note && (dead || ph === 'back') && <p className={cx('mb-4 rounded-lg px-4 py-2.5', dead ? 'bg-badbg' : 'bg-waitbg')}>{dead ? 'Причина: ' : 'Что доработать: '}{r.note}</p>}
      {isOpen(r) && <p className="mb-4 flex flex-wrap items-center gap-x-2"><span className="font-medium">Сейчас:</span><NowTag r={r} /><span className="text-mute">Действует: {PHASE[ph][1]}</span></p>}
      {r.exc === 'wait' && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-waitbg px-4 py-2.5"><span className="flex-1 basis-60">Грейд {r.grade} вместо рекомендованного: {r.excWhy}. Резерв и закупка откроются после утверждения.</span>{can('exc') && <button type="button" className={btn.hot} onClick={() => sure({ title: 'Утвердить исключение из грейда?', rows: [...who(r), ['Грейд', r.grade], ['Причина', r.excWhy]], ok: 'Утвердить исключение' }, () => act((t) => confirmExc(t, id), 'Исключение утверждено'))}>Утвердить исключение</button>}</div>}
      <Tabs label="Заявка" value={tab} onPick={(k) => { if (mayLeave()) setTab(k); }} list={[['main', 'Заявка'], ['docs', 'Документы'], ['log', 'История']]} />
      {tab === 'docs' ? <ReqDocs r={r} /> : tab === 'log' ? <section className={panel}><LogList L={r.log} /></section> : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid gap-4">
            {(edit || (own && r.status === 'На доработке')) && canEdit ? (r.hire && r.status !== 'В работе' && can('hire') ? <HireForm r={r} onDone={() => setEdit(false)} /> : <ReqForm r={r} onDone={() => setEdit(false)} />) : r.status === 'На проверке' && proc ? <Setup r={r} /> : <Lines r={r} />}
            {r.status === 'В работе' && can('issue') && r.lines.some((l) => l.st === 'Готово к выдаче') && <Issue r={r} />}
            {r.status === 'В работе' && can('prep') && r.lines.some((l) => l.st === 'Зарезервировано') && <Prep r={r} />}
            {unsigned.length > 0 && can('stock') && <p className="flex flex-wrap items-center gap-3 rounded-lg bg-waitbg px-4 py-2.5"><span className="flex-1">Акт ещё не подписан: {unsigned.map((a) => a.inv).join(', ')}</span><button type="button" onClick={() => sure({ title: 'Акт подписан сотрудником?', rows: [...who(r), ['Оборудование', unsigned.map((a) => a.inv).join(', ')]], ok: 'Акт подписан' }, () => act((t) => signed(t, unsigned.map((a) => a.id)), 'Отмечено'))}>Акт подписан</button></p>}
          </div>
          <div className="grid gap-4">
            {P.length > 0 && <section className={panel}><h3 className="mb-2">Закупки</h3><ul className="m-0 grid list-none gap-2 p-0">{P.map((p) => { const o = p.offers[p.pick >= 0 ? p.pick : p.rec]; return <li key={p.id}><a className="font-medium" href={'#p-' + p.id}>{p.no}</a> <PurTag st={p.status} />{o && <span className={cx(note, 'block')}>{o.sup}, {sum(o.sum, o.cur)}</span>}</li>; })}</ul></section>}
            {isOpen(r) && <TgPerson r={r} />}
            <section className={panel}><h3 className="mb-2.5">Потребность</h3><KV rows={[['Требуется', r.need.join(', ')], ['Основание', r.kind], ['Обоснование', r.why], ['Требования', r.extra], ['Направление', r.dir], ['Руководитель', r.head], ['Создана', fd(r.created) + (r.author ? ', ' + r.author : '')], ['Подготовка', r.prep?.host && [r.prep.host, r.prep.login].filter(Boolean).join(', ')]]} /></section>
            {r.lines.some((l) => l.st === 'Выдано') && <section className={panel}><h3 className="mb-2">У сотрудника</h3><ul className="m-0 grid list-none gap-1.5 p-0">{reqAssets(r).filter((a) => a.req === r.id).map((a) => <li key={a.id} className="flex flex-wrap items-center gap-2"><Inv>{a.inv}</Inv><AssetTag a={a} /></li>)}</ul></section>}
          </div>
        </div>
      )}
    </>
  );
}
