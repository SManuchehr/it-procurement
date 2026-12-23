// Settings: connection to Active Directory. Everything here goes through the gateway; the password of the service account is sent to it once and never comes back.
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, RefreshCw, Trash2, Upload } from 'lucide-react';
import { gateUrl, useAdConf, setAdConf, type AdCfg, type AdLog, type AdState, type AdSync } from '../lib/ad';
import { adAsk, adLogs, authMsg } from '../lib/firebase';
import { act, S, toast } from '../lib/store';
import { need } from '../lib/db';
import { role, roleName, roles } from '../lib/roles';
import { match } from '../lib/util';
import { Find, L, tag } from './bits';
import { sure } from './Sure';
import { leave } from './nav';
import { btn, cx, empty, fileBtn, note, panel, stack, tbl, tblBox } from '../ui';

const when = (s: string) => (s ? new Date(s).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '');
const say = (e: any) => (e?.code ? authMsg(e) : e?.message || String(e));
const KIND: Record<AdLog['kind'], string> = { login: 'Вход', role: 'Роль', sync: 'Синхронизация', config: 'Настройки' };
const ATTR: [keyof AdCfg['attrs'], string][] = [['login', 'Логин'], ['mail', 'Почта'], ['name', 'ФИО'], ['dept', 'Подразделение'], ['title', 'Должность'], ['empId', 'Табельный номер']];
/** The gateway writes roles by their short names. */
const named = (j: AdLog) => (j.kind === 'role' || j.kind === 'config' ? (j.txt || '').replace(/^[a-z]\w*(?= →)|(?<=→ )[a-z]\w*/g, (k) => (k in roles() ? roleName(k) : k)) : j.txt || '');
type Test = { ok: boolean; text: string; detail?: string; warn?: string[] };
type Look = { ok: boolean; text: string; role?: string; groups?: string[]; user?: Record<'login' | 'name' | 'mail' | 'dept' | 'title' | 'empId' | 'manager', string> };

const Result = ({ x }: { x: Test }) => <div role="status" className={cx('rounded-lg px-4 py-2.5', x.ok ? 'bg-okbg' : 'bg-badbg')}><b>{x.text}</b>{x.detail && <span className={cx(note, 'mt-0.5 block wrap-anywhere')}>{x.detail}</span>}{!!x.warn?.length && <ul className="m-0 mt-1 pl-5">{x.warn.map((w) => <li key={w}>{w}</li>)}</ul>}</div>;

export function ActiveDirectory() {
  const conf = useAdConf(), boss = role() === 'admin', [url, setUrl] = useState(conf.url), [st, setSt] = useState<AdState | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState('');
  const load = async (u: string) => { if (!gateUrl(u)) { setErr(u ? 'Адрес должен начинаться с https://' : ''); setSt(null); return; } setBusy('gate'); setErr(''); try { setSt(await adAsk<AdState>('/admin/state', undefined, u)); } catch (e) { setSt(null); setErr(say(e)); } finally { setBusy(''); } };
  useEffect(() => { setUrl(conf.url); if (S.me) load(conf.url); }, [conf.url]);
  if (!S.me) return <p className={empty}>В локальном режиме входа нет, поэтому и подключать нечего.</p>;
  return (
    <div className="grid gap-4">
      <section className={panel}>
        <div className="flex flex-wrap items-center gap-3"><h2>Active Directory</h2>{conf.on ? <span className={tag.ok}>включено</span> : <span className={tag.dim}>выключено</span>}</div>
        <p className={cx(note, 'mt-1 max-w-[70ch]')}>Сотрудники входят с логином и паролем от компьютера, роль зависит от группы AD. Пароль проверяет шлюз внутри сети компании, приложение его не хранит. Записи доступа без привязки к AD остаются для аварийного входа.</p>
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); load(url); }}>
          <div className="min-w-60 flex-1"><L t="Адрес шлюза" req><input type="url" required disabled={!boss} placeholder="https://itp-gateway.company.local:8443" value={url} onChange={(e) => setUrl(e.target.value)} /></L></div>
          <button type="submit" disabled={!!busy}>{busy === 'gate' ? 'Проверяю…' : 'Проверить связь'}</button>
        </form>
        {err && <p className="mt-3 mb-0 rounded-lg bg-badbg px-4 py-2.5" role="alert">{err}</p>}
        {!conf.url && !st && <p className={cx(note, 'mt-3 mb-0')}>Сначала установите шлюз на сервер: инструкция в папке проекта, файл docs/active-directory.md.</p>}
      </section>
      {st && <Sync st={st} setSt={setSt} />}
      {st && <Person />}
      {st && boss && <Form st={st} url={url} saved={(x) => setSt(x)} />}
      <Log />
    </div>
  );
}

function Sync({ st, setSt }: { st: AdState; setSt: (x: AdState) => void }) {
  const [busy, setBusy] = useState(false), x = st.last;
  const run = async (force = false) => { setBusy(true); try { const last = await adAsk<AdSync>('/admin/sync', { force }); setSt({ ...(await adAsk<AdState>('/admin/state')), last }); toast(last.ok ? 'Синхронизация выполнена' : 'Синхронизация не выполнена', 5000); } catch (e) { toast(say(e), 8000); } finally { setBusy(false); } };
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2>Синхронизация</h2><button type="button" disabled={busy || !st.cfg.on} onClick={() => run()}><RefreshCw size={16} />{busy ? 'Идёт…' : 'Синхронизировать пользователей'}</button></div>
      {!x ? <p className={cx(note, 'mt-2 mb-0')}>Ещё не запускалась. После включения идёт сама каждые {st.cfg.syncMin} мин.</p> : <>
        <p className="mt-2 mb-0 flex flex-wrap items-center gap-2"><span className={x.ok ? tag.ok : tag.red}>{x.ok ? 'успешно' : 'ошибка'}</span><span>{x.txt}</span></p>
        <p className={cx(note, 'mt-1 mb-0')}>{when(x.at)}, {x.by}. В AD найдено: {x.found}, с доступом к приложению: {x.linked}.</p>
        {x.warn.length > 0 && <ul className="mt-2 mb-0 pl-5">{x.warn.map((w) => <li key={w}>{w}</li>)}</ul>}
        {!!x.hold?.length && <div className="mt-3 rounded-lg bg-waitbg px-4 py-2.5"><p className="m-0 wrap-anywhere">Потеряют доступ: {x.hold.join(', ')}</p><button type="button" className={cx(btn.warn, 'mt-2')} disabled={busy} onClick={() => sure({ title: 'Закрыть доступ этим людям?', text: 'Так бывает, когда в AD действительно убрали много людей. Если это ошибка в AD или в фильтре, сначала исправьте её.', rows: [['Людей', x.hold!.length]], ok: 'Закрыть доступ', bad: true }, async () => { await run(true); return true; })}>Подтвердить отключение</button></div>}
      </>}
      {st.errors.length > 0 && <details className="mt-3"><summary className="cursor-pointer font-medium">Ошибки интеграции: {st.errors.length}</summary><ul className="mt-1 mb-0 pl-5">{st.errors.map((e) => <li key={e.at + e.txt} className="wrap-anywhere"><span className="text-mute tabular-nums">{when(e.at)}</span> {e.txt}</li>)}</ul></details>}
    </section>
  );
}

function Person() {
  const [q, setQ] = useState(''), [x, setX] = useState<Look | null>(null), [busy, setBusy] = useState(false);
  return (
    <section className={panel}>
      <h2>Проверить учётную запись</h2>
      <p className={cx(note, 'mt-1')}>Покажет, сможет ли человек войти и с какой ролью. Пароль не нужен.</p>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setX(null); try { setX(await adAsk<Look>('/admin/user', { login: q.trim() })); } catch (z) { setX({ ok: false, text: say(z) }); } finally { setBusy(false); } }}>
        <div className="min-w-52 flex-1"><L t="Логин"><input required autoComplete="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} /></L></div><button type="submit" disabled={busy}>{busy ? 'Проверяю…' : 'Проверить'}</button>
      </form>
      {x && <div className="mt-3 grid gap-3"><Result x={x} />{x.user && <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">{([['ФИО', x.user.name], ['Почта', x.user.mail], ['Подразделение', x.user.dept], ['Должность', x.user.title], ['Табельный номер', x.user.empId], ['Руководитель', x.user.manager], ['Группы', x.groups?.join(', ')], ['Роль', x.role && roleName(x.role)]] as [string, string?][]).filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-mute">{k}</dt><dd className="m-0 wrap-anywhere">{v}</dd></div>)}</dl>}</div>}
    </section>
  );
}

function Form({ st, url, saved }: { st: AdState; url: string; saved: (x: AdState) => void }) {
  const [f, setRaw] = useState<AdCfg>(() => ({ ...st.cfg, bindPw: '' })), [res, setRes] = useState<Test | null>(null), [busy, setBusy] = useState(''), box = useRef<HTMLDivElement>(null);
  const set = (x: Partial<AdCfg>) => { leave.dirty = true; setRaw({ ...f, ...x }); }, R = Object.entries(roles()).filter(([k]) => k !== 'admin');
  const text = (k: 'host' | 'baseDn' | 'bindDn' | 'userBase' | 'userFilter' | 'groupBase' | 'groupFilter', t: string, hint = '', req = false) => <L t={t} req={req}><input required={req} placeholder={hint} spellCheck={false} autoComplete="off" value={f[k]} onChange={(e) => set({ [k]: e.target.value })} /></L>;
  const num = (k: 'port' | 'syncMin' | 'sessH' | 'idleMin', t: string, min: number, max: number) => <L t={t} req><input type="number" required min={min} max={max} value={f[k] || ''} onChange={(e) => set({ [k]: Number(e.target.value) })} /></L>;
  const tell = (x: Test) => { setRes(x); setTimeout(() => box.current?.scrollIntoView({ block: 'nearest' }), 0); };
  const test = async () => { setBusy('test'); try { tell(await adAsk<Test>('/admin/test', { cfg: f }, url)); } catch (e) { tell({ ok: false, text: say(e) }); } finally { setBusy(''); } };
  const save = async () => {
    setBusy('save');
    try {
      const turn = f.on !== st.cfg.on;
      if (f.on) { const t = await adAsk<Test>('/admin/test', { cfg: f }, url); if (!t.ok) { tell({ ...t, text: 'Не сохранено. ' + t.text }); return; } }
      if (turn && !(await sure({ title: f.on ? 'Включить вход через AD?' : 'Выключить вход через AD?', text: f.on ? 'На странице входа появится корпоративный логин. Первый вход сотрудника создаст ему доступ с ролью его группы.' : 'Корпоративный вход и синхронизация остановятся. Люди с почтой Google смогут входить через Google с теми же ролями.', ok: f.on ? 'Включить' : 'Выключить', bad: !f.on }, async () => true))) return;
      const x = await adAsk<AdState>('/admin/config', f, url), pub = { url: gateUrl(url), on: x.cfg.on, sessH: x.cfg.sessH, idleMin: x.cfg.idleMin };
      if ((await act(async (t) => { need(pub.url, 'Адрес шлюза должен начинаться с https://'); await t.get('public', 'login'); t.put('public', 'login', pub); t.note('Настройки', 'Active Directory: ' + (pub.on ? 'включено' : 'выключено')); }, 'Настройки AD сохранены')) === undefined) return;
      leave.dirty = false; setAdConf(pub); setRaw({ ...x.cfg, bindPw: '' }); saved(x); setRes(null);
    } catch (e) { tell({ ok: false, text: 'Не сохранено. ' + say(e) }); } finally { setBusy(''); }
  };
  const ca = (file?: File) => { if (!file) return; if (file.size > 60000) { toast('Это не похоже на сертификат: файл слишком большой'); return; } file.arrayBuffer().then((b) => {
    const t = new TextDecoder().decode(b); if (/PRIVATE KEY/.test(t)) { toast('В файле закрытый ключ. Нужен только сертификат центра сертификации', 8000); return; }
    // Windows exports a certificate either as text or as bytes.
    set({ ca: /BEGIN CERTIFICATE/.test(t) ? t : '-----BEGIN CERTIFICATE-----\n' + btoa(String.fromCharCode(...new Uint8Array(b))).replace(/(.{64})/g, '$1\n') + '\n-----END CERTIFICATE-----', caInfo: [] }); }).catch(() => toast('Не удалось прочитать файл')); };
  const move = (i: number, d: number) => { const m = f.map.slice(); [m[i], m[i + d]] = [m[i + d], m[i]]; set({ map: m }); };
  const grid = 'mt-3 grid grid-cols-2 items-end gap-x-4 gap-y-3.5 max-sm:grid-cols-1';
  return (
    <form className={panel} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>Подключение</h2>
      <label className="mt-3 flex min-h-9 items-center gap-2"><input type="checkbox" className="m-0 size-4" checked={f.on} onChange={(e) => set({ on: e.target.checked })} />Вход по корпоративному логину</label>
      <div className={grid}>
        {text('host', 'Контроллер домена', 'dc01.company.local', true)}{num('port', 'Порт LDAPS', 1, 65535)}
        {text('baseDn', 'Base DN', 'DC=company,DC=local', true)}{text('bindDn', 'Техническая учётная запись (Bind DN)', 'CN=svc-itp,OU=Service,DC=company,DC=local', true)}
        <L t="Пароль учётной записи" req={!f.hasPw}><input type="password" autoComplete="new-password" required={!f.hasPw} placeholder={f.hasPw ? 'сохранён, введите только новый' : ''} value={f.bindPw} onChange={(e) => set({ bindPw: e.target.value })} /></L>
        <div><span className="mb-1 block text-xs font-medium text-mute">Сертификат центра сертификации (CA)</span><label className={fileBtn}><Upload size={16} />{f.ca ? 'Заменить' : 'Загрузить'}<input type="file" className="sr-only" accept=".cer,.crt,.pem,.der" onChange={(e) => { ca(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
      </div>
      <p className={cx(note, 'mt-2 mb-0 wrap-anywhere')}>{!f.ca ? 'Без сертификата подойдёт только контроллер с сертификатом общедоступного центра.' : f.caInfo.length ? f.caInfo.map((c) => c.subject + (c.to ? ', действует до ' + c.to.split('-').reverse().join('.') : '')).join('; ') : 'Новый сертификат проверится вместе с подключением'}{f.ca ? '. ' : ' '}Соединение всегда шифруется, проверка сертификата не отключается.</p>
      <div className={grid}>{text('userBase', 'OU пользователей', 'пусто: весь домен')}{text('groupBase', 'OU групп', 'пусто: весь домен')}</div>
      <details className="mt-4"><summary className="cursor-pointer font-medium">Фильтры и атрибуты</summary><div className={grid}>{text('userFilter', 'Фильтр пользователей')}{text('groupFilter', 'Фильтр групп')}{ATTR.map(([k, t]) => <L key={k} t={t} req><input required spellCheck={false} value={f.attrs[k]} onChange={(e) => set({ attrs: { ...f.attrs, [k]: e.target.value } })} /></L>)}</div></details>

      <h3 className="mt-6 mb-1">Группы и роли</h3>
      <p className={note}>Если человек в нескольких группах, действует верхняя из них. Вложенные группы учитываются. Суперадминистратора через группу назначить нельзя.</p>
      <ul className="m-0 mt-2 grid list-none gap-2 p-0">{f.map.map((m, i) => { const put = (x: Partial<typeof m>) => set({ map: f.map.map((z, n) => (n === i ? { ...z, ...x } : z)) }); return (
        <li key={i} className="flex flex-wrap items-center gap-2"><input className="min-w-44 flex-1" required aria-label="Группа AD" spellCheck={false} value={m.group} onChange={(e) => put({ group: e.target.value })} /><select className="min-w-44 flex-1" aria-label="Роль" value={m.role} onChange={(e) => put({ role: e.target.value })}>{!R.some(([k]) => k === m.role) && <option value={m.role}>Роль удалена</option>}{R.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <span className="flex"><button type="button" className={btn.icon} aria-label="Выше" disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16} /></button><button type="button" className={btn.icon} aria-label="Ниже" disabled={i === f.map.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></button><button type="button" className={btn.icon} aria-label={'Убрать ' + m.group} onClick={() => set({ map: f.map.filter((_, n) => n !== i) })}><Trash2 size={16} /></button></span></li>); })}</ul>
      <button type="button" className="mt-2" onClick={() => set({ map: [...f.map, { group: '', role: 'emp' }] })}><Plus size={16} />Добавить группу</button>

      <h3 className="mt-6 mb-0">Синхронизация и сессии</h3>
      <div className="mt-3 grid grid-cols-3 items-end gap-x-4 gap-y-3.5 max-sm:grid-cols-1">{num('syncMin', 'Синхронизация, каждые минут', 5, 1440)}{num('sessH', 'Сессия не дольше, часов', 1, 24)}{num('idleMin', 'Выход без действий через, минут', 5, 480)}</div>
      <div ref={box} className="mt-4">{res && <Result x={res} />}</div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-t-rule pt-4"><button type="submit" className={btn.hot} disabled={!!busy}>{busy === 'save' ? 'Сохраняю…' : 'Сохранить'}</button><button type="button" disabled={!!busy} onClick={test}>{busy === 'test' ? 'Проверяю…' : 'Проверить подключение'}</button></div>
    </form>
  );
}

function Log() {
  const [L0, setL] = useState<AdLog[] | null>(null), [err, setErr] = useState(''), [q, setQ] = useState(''), [k, setK] = useState('');
  const load = () => adLogs().then((x) => { setL(x); setErr(''); }).catch((e) => setErr(say(e))); useEffect(() => { load(); }, []);
  const J = (L0 || []).filter((j) => (!k || (k === 'bad' ? !j.ok : j.kind === k)) && match(q, j.login || '', j.mail || '', j.why || '', j.ip || '', j.by || '', j.txt || ''));
  return (
    <section>
      <h2 className="mb-2">Журнал входов</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2"><Find value={q} onChange={setQ} hint="Логин, адрес, причина" label="Поиск в журнале AD" /><select aria-label="Событие" className="w-auto" value={k} onChange={(e) => setK(e.target.value)}><option value="">Все события</option><option value="bad">Только ошибки</option>{Object.entries(KIND).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select><button type="button" className={btn.icon} aria-label="Обновить журнал" onClick={load}><RefreshCw size={16} /></button></div>
      <div className={tblBox}>{err ? <p className={empty}>Журнал не загружен: {err}</p> : !J.length ? <p className={empty}>{!L0 ? 'Загрузка…' : L0.length ? 'Ничего не найдено.' : 'Записей пока нет.'}</p> : <table className={cx(tbl, stack)}><thead><tr><th>Когда</th><th>Событие</th><th>Кто</th><th>Подробности</th><th>IP-адрес</th></tr></thead><tbody>{J.map((j) => <tr key={j.id}><td className="whitespace-nowrap tabular-nums" data-l="Когда">{when(j.at)}</td><td data-l="Событие"><span className={j.ok ? tag.plain : tag.red}>{KIND[j.kind]}{j.ok ? '' : j.kind === 'login' ? ': отказ' : ': ошибка'}</span></td><td className="wrap-anywhere" data-l="Кто"><span>{j.login || j.by || ''}{j.mail && <span className={cx(note, 'block')}>{j.mail}</span>}</span></td><td className="wrap-anywhere" data-l="Подробности"><span>{named(j)}{j.txt && j.why && (j.kind === 'role' ? ', ' : '. ')}{j.why}{j.login && j.by && <span className={cx(note, 'block')}>{j.by}</span>}</span></td><td className="tabular-nums" data-l="IP-адрес">{j.ip}</td></tr>)}</tbody></table>}</div>
    </section>
  );
}
