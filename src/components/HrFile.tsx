// The file of HR on the screen: what was read, what went to NavTech by itself and what needs a person.
import { useState } from 'react';
import { ArrowRight, Download, FileSpreadsheet, Send } from 'lucide-react';
import { act, S, toast } from '../lib/store';
import { allow, brief as line, canWatch, forget, HF, hrTemplate, MANY, pickFile, readOnce, sendNew, setAuto } from '../lib/hrfile';
import { checkRows, sendRow, type Checked } from '../lib/hrrows';
import { download } from '../lib/docs';
import { XLSXM } from '../lib/kp';
import type { HireForm } from '../lib/ops';
import { rno } from '../lib/ops';
import { planFor } from '../lib/notes';
import { fd } from '../lib/util';
import { Confirm, Menu, ReqTag, tag } from './bits';
import { sure } from './Sure';
import { btn, cx, fileBtn, note, panel, stack, tbl } from '../ui';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dead = (c: Checked) => !!c.req && ['Отклонена', 'Отозвана'].includes(c.req.status);

export function HrFile({ brief, onForm }: { brief?: boolean; onForm?: (f: Partial<HireForm>) => void }) {
  const [all, setAll] = useState(false), [busy, setBusy] = useState(false);
  const C = HF.name && S.ready ? checkRows(HF.rows) : [], fresh = C.filter((c) => c.st === 'new'), odd = C.filter((c) => c.st !== 'new' && c.st !== 'sent'), sent = C.filter((c) => c.st === 'sent'), wait = busy || HF.busy;
  const state = HF.err ? <span className="text-bad">{HF.err[0].toUpperCase() + HF.err.slice(1)}.</span> : !HF.perm ? 'Браузер просит подтвердить чтение файла.' : HF.live ? <>Проверен в {HF.at ? hhmm(HF.at) : '…'}. {HF.auto ? 'Новые строки отправляются сами.' : 'Автоматическая отправка выключена.'}</> : 'Прочитан один раз: после изменений выберите файл снова.';
  const go = HF.live && !HF.perm && <button type="button" className={btn.hot} onClick={allow}>Разрешить чтение</button>;
  if (brief && !HF.name) return null;
  if (brief) return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2"><h2>Файл HR</h2><a href="#z-hire" className="inline-flex items-center gap-1">Открыть<ArrowRight size={14} /></a></div>
      <p className="mt-2">{HF.name}<span className={cx(note, 'block')}>{state}</span></p>{go && <div className="mt-2">{go}</div>}{fresh.length > 0 && <p className="mt-2">Готово к отправке: {fresh.length}.</p>}{odd.length > 0 && <p className="mt-1 text-wait">Нужно ваше внимание: {odd.length}.</p>}
    </section>
  );
  const sendAll = async () => {
    const watch = HF.live && !HF.auto; setBusy(true);
    await sure({ title: 'Отправить заявки в NavTech: ' + fresh.length + '?', text: watch ? 'Дальше новые строки этого файла будут отправляться сами, пока у вас открыто приложение.' : undefined, rows: [['Сотрудники', <>{fresh.slice(0, 12).map((c) => <span key={c.r.row} className="block">{line(c)}</span>)}{fresh.length > 12 && <span className="block">и ещё {fresh.length - 12}</span>}</>]], ok: 'Отправить' }, async () => { const n = await sendNew(); if (n && watch) await setAuto(true); return n || undefined; });
    setBusy(false);
  };
  const one = async (c: Checked) => {
    const upd = c.st === 'diff', p = planFor(c.f.grade, c.f.note); setBusy(true);
    await sure({ title: upd ? 'Обновить заявку по файлу?' : 'Отправить заявку в NavTech?', text: c.why ? c.why + '.' : undefined, rows: [['Сотрудник', c.f.emp], ['Должность', c.f.pos], ['Подразделение', c.f.dept], ['Выход', fd(c.f.due)], ['Грейд', c.f.grade], ['Комплект', <>{p.lines.map((l, i) => <span key={i} className="block">{l.type}{l.note && ': ' + l.note}</span>)}</>], ['Прочтёт NavTech', p.rest.join('; ')]], ok: upd ? 'Обновить заявку' : 'Отправить' }, async () => { const r = await sendRow(c, act, dead(c)); if (r) toast('Заявка ' + rno(r) + (upd ? ' обновлена' : ' отправлена в NavTech')); return r; });
    setBusy(false);
  };
  const L = [...odd, ...fresh, ...(all ? sent : [])];
  return (
    <section className={panel} aria-busy={wait}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 basis-64"><h2>Из файла Excel</h2>{HF.name ? <p className="mt-1">{HF.name}<span className={cx(note, 'block')}>{state}</span></p> : <p className="mt-1 max-w-[62ch] text-mute">Выберите файл, в котором работаете. {canWatch() ? 'Приложение запомнит его и после каждого сохранения само заберёт новые строки.' : 'Этот браузер читает файл один раз; чтобы новые строки забирались сами, откройте приложение в Chrome или Edge.'}</p>}</div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn.quiet} onClick={() => download('Новые_сотрудники.xlsx', hrTemplate(), XLSXM)}><Download size={16} />Скачать шаблон</button>
          {go || (!HF.name || HF.err ? (canWatch() ? <button type="button" className={btn.hot} onClick={pickFile}><FileSpreadsheet size={16} />Выбрать файл</button> : null) : null)}
          {!canWatch() && <label className={fileBtn}><FileSpreadsheet size={16} />{HF.name ? 'Выбрать снова' : 'Выбрать файл'}<input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readOnce(f); }} /></label>}
          {HF.name && <Menu label="Действия с файлом">{canWatch() && <button type="button" onClick={pickFile}>Выбрать другой файл</button>}<Confirm ask="Отключить файл?" text="Созданные заявки останутся, новые строки читаться не будут." ok="Отключить" bad={false} onConfirm={forget}>Отключить файл</Confirm></Menu>}
        </div>
      </div>
      {HF.live && !HF.err && HF.perm && <label className="mt-3 flex w-fit cursor-pointer items-center gap-2"><input type="checkbox" className="m-0 size-4" checked={HF.auto} disabled={wait || (!HF.auto && fresh.length > 0)} onChange={(e) => setAuto(e.target.checked)} />Отправлять новые строки автоматически</label>}
      {fresh.length > 0 && !HF.err && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-soft px-4 py-3"><span className="flex-1 basis-52">{HF.auto && fresh.length > MANY ? 'Новых строк сразу ' + fresh.length + ': проверьте, тот ли это файл.' : 'Готово к отправке: ' + fresh.length + '.'}{HF.live && !HF.auto && ' После первой отправки новые строки будут уходить сами.'}</span><button type="button" className={btn.hot} disabled={wait} onClick={sendAll}><Send size={16} />{wait ? 'Отправляется…' : 'Отправить все (' + fresh.length + ')'}</button></div>}
      {L.length > 0 && <div className="mt-3 overflow-x-auto"><table className={cx(tbl, stack)}><thead><tr><th>Сотрудник</th><th>Выход</th><th>Грейд</th><th>Состояние</th><th /></tr></thead><tbody>{L.map((c) => (
        <tr key={c.r.row}><td data-l="Сотрудник"><span><span className="font-medium">{c.r.emp || 'Строка ' + c.r.row}</span><span className={cx(note, 'block')}>{[c.r.pos, c.r.dept, c.r.order && 'приказ № ' + c.r.order].filter(Boolean).join(' · ')}</span></span></td>
          <td data-l="Выход" className="whitespace-nowrap">{fd(c.r.due) || c.r.dueRaw || '—'}</td><td data-l="Грейд">{c.f.grade || c.r.grade || '—'}</td>
          <td data-l="Состояние"><span>{c.req && <><a href={'#z-' + c.req.id}>{rno(c.req)}</a> <ReqTag r={c.req} /></>}{c.st === 'new' && <span className={tag.ok}>Готово</span>}{c.st === 'bad' && <span className={tag.red}>Исправьте в файле</span>}{c.st === 'ask' && <span className={tag.wait}>Решите сами</span>}{c.why && <span className={cx(note, 'mt-0.5 block')}>{c.why}{c.st === 'bad' && ', строка ' + c.r.row}</span>}</span></td>
          <td className="text-right"><span className="flex flex-wrap justify-end gap-1.5">{(c.st === 'ask' || dead(c)) && <button type="button" disabled={wait} onClick={() => one(c)}>{dead(c) ? 'Отправить снова' : 'Отправить'}</button>}{c.st === 'diff' && <button type="button" disabled={wait} onClick={() => one(c)}>Обновить заявку</button>}{(c.st === 'bad' || c.st === 'ask') && onForm && <button type="button" className={btn.quiet} onClick={() => onForm({ ...c.f, pos: c.addPos ? '' : c.f.pos, dept: c.addDept ? '' : c.f.dept })}>В форму</button>}</span></td></tr>))}</tbody></table></div>}
      {sent.length > 0 && <button type="button" className={cx(btn.link, 'mt-3')} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Скрыть отправленные' : 'Уже отправлено: ' + sent.length}</button>}
      {HF.name && !HF.err && HF.perm && !C.length && <p className="mt-3 text-mute">В файле пока нет заполненных строк.</p>}
    </section>
  );
}
