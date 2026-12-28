// Settings for administrators: who may do what, copy of the database, moving old records, the common journal.
import { useState } from 'react';
import { Check, Download, Pencil, Plus, Upload } from 'lucide-react';
import { act, listDocs, pricesInside, S, toast, type Access as Acc } from '../lib/store';
import { fullBackup, loadCopy, moveAll, moveBack, movePrices, planMove, readCopy } from '../lib/backup';
import { need } from '../lib/db';
import { ACT_NAME, baseDef, can, flip, GROUPS, isBase, role, roleCan, roleDef, roleName, roles, scopeOf, type Act, type RoleDef } from '../lib/roles';
import { dictList } from '../lib/logic';
import { download } from '../lib/docs';
import { match, today, uid } from '../lib/util';
import { Confirm, Drawer, Find, L, StarNote, tag, typed } from './bits';
import { sure } from './Sure';
import { Combo } from './Combo';
import { sample } from './Board';
import { btn, cx, empty, fileBtn, note, panel, stack, tbl, tblBox, tools } from '../ui';

/* ---------- access ---------- */
const NEW: Acc = { email: '', role: 'head', dept: '', name: '' };
/** Such roles hand out access themselves, so only the superadministrator gives them. */
const strong = (r: string) => roleCan(r, 'access');
export function Access() {
  const me = S.me, [f, setF] = useState<Acc>(NEW), [edit, setEdit] = useState(false), boss = role() === 'admin';
  const list = Object.entries(roles()).filter(([k]) => boss || !strong(k)), A = S.acc || [], byDept = scopeOf(f.role) === 'dept';
  const save = async () => {
    const email = f.email.trim().toLowerCase();
    const x = await sure({ title: edit ? 'Изменить доступ?' : 'Дать доступ?', rows: [['Почта', email], ['Роль', roleName(f.role)], ['Подразделение', byDept ? f.dept : '']], ok: edit ? 'Изменить доступ' : 'Дать доступ' }, () => act(async (t) => {
      need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Введите почту'); need(email !== me?.email, 'Свою роль изменить нельзя: можно потерять доступ'); need(!byDept || f.dept?.trim(), 'Укажите подразделение: эта роль видит только его');
      const was = await t.get('roles', email) as Acc | undefined;
      // The link with AD stays; a role chosen here is no longer changed by groups.
      t.put('roles', email, { role: f.role, dept: byDept || was?.ad ? (f.dept || '').trim() : '', name: f.name?.trim() || '', ...(was?.ad ? { ad: was.ad, pin: true } : {}) }); t.note('Доступ', email + ': ' + roleName(f.role));
    }, edit ? 'Доступ изменён' : 'Доступ выдан: ' + email + '. Отправьте человеку ссылку на сайт'));
    if (x !== undefined) { setF(NEW); setEdit(false); }
  };
  return (
    <div className="grid gap-4">
      <form className={panel} onSubmit={(e) => { e.preventDefault(); save(); }}>
        <h2>{edit ? 'Изменить доступ' : 'Дать доступ'}</h2>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3.5 max-sm:grid-cols-1">
          <L t="Почта" req><input type="email" required value={f.email} disabled={edit} onChange={(e) => setF({ ...f, email: e.target.value })} /></L><L t="Имя (для журнала)"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></L>
          <L t="Роль" req><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{list.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></L>
          {byDept && <L t="Подразделение" req><Combo required list="dl-depts" value={f.dept || ''} onChange={(dept) => setF({ ...f, dept })} /></L>}

        </div>
        <p className={cx(note, 'mt-2')}>{roleName(f.role)}{roleDef(f.role).note && ': ' + roleDef(f.role).note}.{byDept && !dictList('depts').includes(f.dept || '') && f.dept ? ' Такого подразделения пока нет в данных: проверьте написание.' : ''}{scopeOf(f.role) === 'own' && ' Почта должна совпадать с почтой в карточке сотрудника.'}</p>
        <div className="mt-4 flex gap-2"><button type="submit" className={btn.hot}>{edit ? 'Сохранить' : 'Дать доступ'}</button>{edit && <button type="button" onClick={() => { setF(NEW); setEdit(false); }}>Отмена</button>}</div>
      </form>
      <div className={tblBox}><table className={cx(tbl, stack)}><thead><tr><th>Кто</th><th>Роль</th><th /></tr></thead><tbody>
        {S.acc === null ? <tr><td colSpan={3}>{me ? 'Загрузка…' : 'В локальном режиме входа нет, поэтому и список доступа пуст.'}</td></tr> : A.map((a) => { const own = a.email === me?.email, may = !own && (boss || !strong(a.role)); return (
          <tr key={a.email}><td data-l="Кто"><span>{a.name || a.email}{own && ' (вы)'}{a.name && <span className={cx(note, 'block')}>{a.email}</span>}</span></td><td data-l="Роль"><span>{a.off ? <span className={tag.red}>Доступ закрыт: {a.off}</span> : roles()[a.role] || 'Роль удалена: доступа нет'}{a.dept && <span className={cx(note, 'block')}>{a.dept}</span>}{a.ad && <span className={cx(note, 'block')}>AD: {a.ad.login}{a.off ? '' : a.pin ? ', роль выбрана вручную' : a.ad.groups?.length ? ', группа ' + a.ad.groups[0] : ''}</span>}</span></td>
            <td data-l="">{may && <span className="flex gap-1.5"><button type="button" onClick={() => { setF({ ...NEW, ...a, role: a.role || a.was || NEW.role }); setEdit(true); scrollTo(0, 0); }}>Изменить</button>{a.ad && a.pin && !a.off && <button type="button" title="Роль снова будет зависеть от группы AD, со следующей синхронизации" onClick={() => act(async (t) => { const w = await t.get('roles', a.email) as Acc; const { pin: _p, email: _e, ...x } = w; t.put('roles', a.email, x); t.note('Доступ', a.email + ': роль снова по группам AD'); }, 'Роль обновится при следующей синхронизации')}>По группам AD</button>}<Confirm className={btn.warn} ask="Убрать доступ?" text={a.email + (a.ad ? ' потеряет доступ, но сможет войти снова, пока состоит в разрешённой группе AD. Чтобы закрыть доступ совсем, уберите человека из группы.' : ' больше не сможет войти в систему.')} ok="Убрать доступ" onConfirm={() => act(async (t) => { t.del('roles', a.email); t.note('Доступ', a.email + ': доступ убран'); }, 'Доступ убран')}>Убрать</Confirm></span>}</td></tr>); })}
      </tbody></table></div>
    </div>
  );
}
/* ---------- roles and rights ---------- */
const holders = (r: string) => (S.acc || []).filter((a) => a.role === r).length;
const names = (L: Act[]) => L.map((a) => ACT_NAME.find(([k]) => k === a)![1].toLowerCase()).join(', ');
function RoleForm({ id, onClose }: { id?: string; onClose: () => void }) {
  const own = !id || !isBase(id), changed = !!id && !own && !!S.rights[id], was = id ? roleDef(id) : null;
  const [f, setF] = useState<RoleDef>(() => ({ name: was?.name || '', note: was?.note || '', acts: was ? ACT_NAME.map(([k]) => k).filter((k) => was.acts.includes(k)) : ['all'] })), [from, setFrom] = useState('');
  const add = f.acts.filter((a) => !was?.acts.includes(a)), cut = was ? was.acts.filter((a) => !f.acts.includes(a)) : [], n = id ? holders(id) : 0;
  const done = (r: unknown) => { if (r !== undefined) { typed.on = false; onClose(); } };
  const save = async () => done(await sure({ title: id ? 'Изменить права роли?' : 'Создать роль?', text: n ? 'Новые права сразу начнут действовать для людей с этой ролью: ' + n + '.' : undefined, rows: [['Роль', f.name.trim()], [id ? 'Добавится' : 'Права', names(add)], ['Уберётся', names(cut)]], bad: cut.length > 0, ok: id ? 'Изменить права' : 'Создать роль' }, () => act(async (t) => {
    const name = f.name.trim(), key = id || 'r' + uid(); need(name, 'Введите название роли'); need(f.acts.length, 'Отметьте хотя бы одно право');
    need(!Object.entries(roles()).some(([k, v]) => k !== id && v.toLowerCase() === name.toLowerCase()), 'Роль с таким названием уже есть'); need(!id || add.length || cut.length || name !== was!.name || f.note.trim() !== was!.note, 'Ничего не изменилось');
    await t.get('rights', key); t.put('rights', key, { name, note: f.note.trim(), acts: f.acts });
    t.note('Роли и права', name + (id ? '' : ': создана') + (id && name !== was!.name ? ', прежнее название ' + was!.name : '') + (add.length ? '. Добавлено: ' + names(add) : '') + (cut.length ? '. Убрано: ' + names(cut) : ''));
  }, id ? 'Права изменены' : 'Роль создана. Назначьте её людям в разделе «Доступ»')));
  const drop = async () => done(await sure({ title: own ? 'Удалить роль?' : 'Вернуть исходные права?', text: own ? 'Роль исчезнет из списка. Записи людей и история не изменятся.' : 'Название и права станут такими, какими были до изменений.', rows: [['Роль', was!.name]], bad: true, ok: own ? 'Удалить роль' : 'Вернуть исходные' }, () => act(async (t) => {
    need(!own || !holders(id!), 'Эта роль есть у людей: ' + holders(id!) + '. Сначала дайте им другую'); t.del('rights', id!); t.note('Роли и права', was!.name + (own ? ': роль удалена' : ': возвращены исходные права'));
  }, own ? 'Роль удалена' : 'Исходные права возвращены')));
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <L t="Название роли" req><input required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></L>
      <L t="Чем занимается"><input maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></L>
      {!id && <L t="Взять права за основу"><select value={from} onChange={(e) => { setFrom(e.target.value); if (e.target.value) setF({ ...f, acts: ACT_NAME.map(([k]) => k).filter((k) => roleCan(e.target.value, k)) }); }}><option value="">Не брать</option>{Object.entries(roles()).filter(([k]) => k !== 'admin').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></L>}
      {GROUPS.map(([g, A]) => <fieldset key={g} className="m-0"><legend>{g}</legend><div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-2">{A.map(([a, t]) => <label key={a} className="flex min-h-9 items-center gap-2"><input type="checkbox" className="m-0 size-4 shrink-0" checked={f.acts.includes(a)} onChange={() => setF({ ...f, acts: flip(f.acts, a) })} />{t}</label>)}</div></fieldset>)}
      <p className={note}>Связанные права включаются и выключаются вместе: например, без «Все подразделения» нельзя работать со складом. {!f.acts.includes('all') && !f.acts.includes('dept') && 'Сейчас роль видит только своё оборудование и заявки на свою почту.'}</p>
      <StarNote />
      <div className="flex flex-wrap gap-2"><button type="submit" className={btn.hot}>{id ? 'Изменить права' : 'Создать роль'}</button><button type="button" onClick={onClose}>Отмена</button>{id && (own || changed) && <button type="button" className={cx(btn.warn, 'ml-auto')} onClick={drop}>{own ? 'Удалить роль' : 'Вернуть исходные права'}</button>}</div>
    </form>
  );
}
export function Rights() {
  const boss = role() === 'admin', R = Object.entries(roles()), [side, setSide] = useState<string | null>(null);
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p className={cx(note, 'max-w-[62ch] flex-1 basis-72')}>{boss ? 'Измените права любой роли или добавьте свою. Права суперадминистратора полные и не меняются, чтобы никто не потерял доступ.' : 'Роли и права меняет суперадминистратор.'} Права проверяет сервер, а не только экран.</p>{boss && <button type="button" className={btn.hot} onClick={() => setSide('')}><Plus size={18} />Новая роль</button>}</div>
      <div className={tblBox}><table className={cx(tbl, stack)}><thead><tr><th>Роль</th><th>Людей</th><th /></tr></thead><tbody>{R.map(([k, v]) => <tr key={k}><td data-l="Роль"><span><span className="font-medium">{v}</span> {!isBase(k) ? <span className={tag.plain}>своя</span> : k !== 'admin' && S.rights[k] && <span className={tag.wait}>изменена</span>}<span className={cx(note, 'block')}>{roleDef(k).note}</span></span></td><td className="tabular-nums" data-l="Людей">{S.acc ? holders(k) : '—'}</td><td className="text-right" data-l="">{boss && k !== 'admin' && <button type="button" onClick={() => setSide(k)}><Pencil size={16} />Права</button>}</td></tr>)}</tbody></table></div>
      <h3 className="mt-5 mb-2">Все права в одной таблице</h3>
      <div className={tblBox}><table className={cx(tbl, '[&_td]:px-2 [&_th]:px-2')}><thead><tr><th>Действие</th>{R.map(([k, v]) => <th key={k} className="text-center!">{v}</th>)}</tr></thead><tbody>{ACT_NAME.map(([a, t]) => <tr key={a}><td>{t}</td>{R.map(([k, v]) => { const on = roleCan(k, a), odd = isBase(k) && k !== 'admin' && on !== baseDef(k).acts.includes(a); return <td key={k} className={cx('text-center', odd && 'bg-waitbg')} title={odd ? 'Изменено' : undefined}>{on ? <Check size={16} className="inline text-ok" aria-label={v + ': да'} /> : <span className="sr-only">нет</span>}</td>; })}</tr>)}</tbody></table></div>
      {side !== null && <Drawer title={side ? roleName(side) : 'Новая роль'} onClose={() => setSide(null)}><RoleForm key={side} id={side || undefined} onClose={() => { typed.on = false; setSide(null); }} /></Drawer>}
    </section>
  );
}

/* ---------- journal ---------- */
export function Journal() {
  const [q, setQ] = useState(''), J = Object.values(S.journal).sort((a, b) => (a.at < b.at ? 1 : -1)).filter((j) => match(q, j.act, j.txt, j.name, j.by));
  return <section><div className="mb-3 flex flex-wrap items-center gap-3"><Find value={q} onChange={setQ} hint="Номер, операция, человек" label="Поиск в журнале" /><span className={note}>Последние 400 операций. Исправить или удалить запись не может никто; полный журнал есть в резервной копии.</span></div>
    <div className={tblBox}>{!J.length ? <p className={empty}>{q ? 'Ничего не найдено.' : 'Операций пока не было.'}</p> : <table className={cx(tbl, stack)}><thead><tr><th>Когда</th><th>Операция</th><th>Что</th><th>Кто</th></tr></thead><tbody>{J.slice(0, 400).map((j) => <tr key={j.id}><td className="whitespace-nowrap tabular-nums" data-l="Когда">{new Date(j.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</td><td data-l="Операция">{j.act}</td><td className="wrap-anywhere" data-l="Что">{j.txt}</td><td data-l="Кто"><span>{j.name}<span className={cx(note, 'block')}>{j.by}</span></span></td></tr>)}</tbody></table>}</div></section>;
}

/* ---------- copy, moving old records, going back ---------- */
const file = async () => { const b = await fullBackup(); download('IT-закупки_копия_' + today() + '.json', JSON.stringify(b), 'application/json'); };
/** Shown on every page to the administrator until old records are moved. */
export const LegacyBar = () => (S.legacy && S.ready ? <p className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-waitbg px-4 py-2.5"><span className="flex-1 basis-60">Данные ещё в формате прежней версии: их можно смотреть, но не менять. {can('restore') ? 'Переведите их один раз.' : 'Перевод запускает суперадминистратор.'}</span>{can('restore') && <a href="#nastroiki" onClick={() => { startTab.k = 'copy'; }}>Перейти к переводу</a>}</p> : null);
export const startTab = { k: '' };

export function Copies() {
  const [run, setRun] = useState(''), [has, setHas] = useState(false), [bad, setBad] = useState<string[]>([]), [copy, setCopy] = useState<(ReturnType<typeof readCopy> & { name: string }) | null>(null), [plan] = useState(() => (S.legacy ? planMove() : null)), boss = can('restore'), inside = pricesInside().length;
  const job = async (name: string, f: (tick: (n: number, all: number) => void) => Promise<string[]>) => {
    setBad([]); setRun(name + '…');
    try { const b = await f((n, all) => setRun(name + ': ' + n + ' из ' + all)); setBad(b); toast(b.length ? name + ': ошибок ' + b.length + '. Повторите, уже сделанное не повторится' : name + ': готово', 8000); return !b.length; } catch (e: any) { setBad([e.code || e.message]); return false; } finally { setRun(''); }
  };
  const save = async () => { setRun('Собираю копию…'); try { await file(); setHas(true); } catch (e: any) { toast('Копия не создана: ' + (e.code || e.message), 8000); } finally { setRun(''); } };
  return (
    <div className="grid gap-4">
      {run && <p className="rounded-lg bg-sel px-4 py-2.5" role="status">{run}. Не закрывайте страницу.</p>}
      {bad.length > 0 && <div className="rounded-lg bg-badbg px-4 py-2.5"><b>Не выполнено: {bad.length}</b><ul className="m-0 mt-1 pl-5">{bad.slice(0, 12).map((b) => <li key={b}>{b}</li>)}</ul></div>}
      {S.legacy && boss && plan && <section className={panel}>
        <h2>Перевод данных в новый формат</h2>
        <p className="mt-2">Записи прежней версии получат новые статусы, позиции и резервы. Ничего не удаляется: исходники каждой записи сохраняются в архиве базы, история и документы остаются как были.</p>
        <p className="mt-2">Заявок: {Object.keys(plan.reqs).length}, оборудования: {Object.keys(plan.assets).length}, сотрудников: {Object.keys(S.staff).length}.</p>
        {plan.notes.length > 0 && <details className="mt-2"><summary className="cursor-pointer font-medium">На что обратить внимание: {plan.notes.length}</summary><ul className="mt-1 pl-5">{plan.notes.map((n, i) => <li key={i}>{n}</li>)}</ul></details>}
        <ol className="mt-3 mb-0 grid list-none gap-2 p-0"><li className="flex flex-wrap items-center gap-3"><button type="button" className={has ? undefined : btn.hot} disabled={!!run} onClick={save}><Download size={16} />1. Скачать копию</button>{has && <span className="text-ok">копия скачана</span>}</li><li><Confirm className={has ? btn.hot : undefined} disabled={!has || !!run} ask="Перевести данные в новый вид?" text="Прежние записи останутся в архиве, их можно вернуть." ok="Перевести данные" bad={false} onConfirm={() => { job('Перевод данных', moveAll); }}>2. Перевести данные</Confirm></li></ol>
      </section>}
      {boss && inside > 0 && <section className={panel}>
        <h2>Перенос цен</h2>
        <p className="mt-2 max-w-[75ch]">Цены {inside} единиц лежат внутри карточек, поэтому их можно прочитать в обход экрана. Перенос уберёт их в отдельный раздел базы, открытый только тем, кто видит закупки. На экранах ничего не изменится.</p>
        <button type="button" className={cx(btn.hot, 'mt-3')} disabled={!!run} onClick={() => void job('Перенос цен', movePrices)}>Перенести цены</button>
      </section>}
      <section className={panel}>
        <h2>Резервная копия</h2>
        <p className={cx(note, 'mt-1')}>Вся база одним файлом: заявки, склад, закупки, бюджет, журналы, файлы предложений и документы. В файле личные данные: храните его в надёжном месте.</p>
        <div className={cx(tools, 'mt-3')}>
          <button type="button" className={S.legacy ? undefined : btn.hot} disabled={!!run} onClick={save}><Download size={16} />Скачать копию</button>
          {boss && !S.legacy && <label className={fileBtn}><Upload size={16} />Загрузить копию<input type="file" accept=".json,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { setCopy({ ...readCopy(await f.text()), name: f.name }); } catch { setCopy(null); toast('Файл не похож на копию этого приложения'); } }} /></label>}
          {!S.me && !Object.keys(S.reqs).length && <button type="button" className={btn.quiet} onClick={sample}>Загрузить пример</button>}
        </div>
        {copy && <div className="rounded-lg bg-waitbg px-4 py-3"><p className="font-medium">{copy.name}</p>
          <ul className="my-2 grid gap-0.5 pl-5">{copy.rows.filter(([, n]) => n).map(([l, n, same]) => <li key={l}>{l}: {n}{same ? (['Закупки', 'Бюджеты', 'Операции бюджета'].includes(l) ? ', уже есть и не изменятся: ' : ', из них заменят нынешние записи: ') + same : ''}</li>)}</ul>
          <p className="mb-2">Закупки, бюджет и журналы только дополняются недостающим. Перед загрузкой скачайте копию нынешних данных.</p>
          <div className="flex gap-2"><Confirm className={btn.hot} disabled={!!run} ask="Загрузить копию в базу?" text="Текущие данные заменятся старыми из копии: выдачи и правки после её создания пропадут, удалённое вернётся. Нужно только для восстановления после сбоя." ok="Загрузить" onConfirm={() => { job('Загрузка копии', (t) => loadCopy(copy.j, t)).then((x) => { if (x) setCopy(null); }); }}>Загрузить в базу</Confirm><button type="button" onClick={() => setCopy(null)}>Отмена</button></div></div>}
      </section>
      {boss && !S.legacy && <details className={panel}><summary className="cursor-pointer font-medium">Откат на версию 3.2</summary>
        <p className="mt-3 max-w-[75ch]">Возвращает исходные записи заявок и оборудования из архива. Нужен, только если после перевода обнаружилась серьёзная ошибка. Сделанное в новой версии останется в базе, но версия 3.2 этого не увидит. После отката нужно вернуть прежние правила и прежнюю сборку сайта: порядок описан в docs/backup.md.</p>
        <Confirm className={cx(btn.warn, 'mt-3')} disabled={!!run} ask="Вернуть прежние записи?" text="Заявки и оборудование вернутся к виду до перевода. Изменения, сделанные после него, пропадут." ok="Вернуть прежние" onConfirm={() => void job('Откат данных', async (t) => { const A = [...(await listDocs('archive', 'col', 'assets')), ...(await listDocs('archive', 'col', 'requests'))]; if (!A.length) throw new Error('В архиве нет исходных записей'); return moveBack(A, t); })}>Вернуть прежние записи</Confirm></details>}
    </div>
  );
}
