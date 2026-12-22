// Settings: access list (admins), organisation details, Word templates, backup and sample data.
import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { S, del, done, put, putTpl, delTpl, saveDict, toast } from '../lib/store';
import { download } from '../lib/docs';
import { loadSample } from '../lib/sample';
import { b64ToBuf, bufToB64, compile, DOCX, starterDocx, tplErr, TPLDOCS, TPLKEYS } from '../lib/templates';
import { clone, fd, safeName, today } from '../lib/util';
import { VERSION } from '../version';
import { DICT0, IROLES, ORG0, type Org } from '../lib/model';
import { Confirm, tag } from './bits';
import { canEdit, isAdmin, leave, mayLeave } from './nav';
import { acts, btn, cx, fileBtn, head, lbl, note, panel, stack, tbl, tblBox, toolField, tools } from '../ui';

const ORGF: [keyof Org, string][] = [['name', 'Организация'], ['city', 'Город'], ['dir', 'Руководитель (утверждает закупки, председатель комиссии)'], ['it', 'Ответственный IT-отдела'], ['proc', 'Специалист по закупкам'], ['acc', 'Бухгалтер'], ['hr', 'Специалист HR'], ['fin', 'Финансовый отдел'], ['prefix', 'Префикс инвентарного номера'], ['cur', 'Валюта']];

function Access() {
  const me = S.me, [em, setEm] = useState(''), [role, setRole] = useState('editor');
  if (!me || me.role !== 'admin') return null;
  const L = S.acc || [];
  const grant = () => {
    const e = em.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { toast('Введите почту'); return; }
    if (e === me.email) { toast('Свою роль изменить нельзя: можно потерять доступ'); return; }
    me.setRole(e, role).then(() => { toast('Доступ выдан: ' + e + '. Отправьте человеку ссылку на сайт', 6000); setEm(''); }).catch((x: any) => toast('Не сохранено: ' + (x.code || x.message)));
  };
  return (
    <section className={panel}>
      <h2>Доступ к системе</h2>
      <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 [&_dd]:m-0 [&_dd]:text-mute [&_dt]:font-medium"><dt>Администратор</dt><dd>всё, включая настройки и доступ</dd><dt>Редактор</dt><dd>заявки, реестр, сотрудники, справочники</dd><dt>Наблюдатель</dt><dd>только просмотр</dd></dl>
      <div className={tools}>
        <input type="email" className={toolField} placeholder="почта@gmail.com" aria-label="Почта" value={em} onChange={(e) => setEm(e.target.value)} />
        <select className={toolField} aria-label="Роль" value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(IROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button type="button" className={btn.hot} onClick={grant}>Дать доступ</button>
      </div>
      <div className={tblBox}><table className={tbl}>
        <thead><tr><th>Почта</th><th>Роль</th><th /></tr></thead>
        <tbody>
          {S.acc === null ? <tr><td colSpan={3}>Загрузка…</td></tr> : L.length ? L.map((a) => (
            <tr key={a.email}>
              <td>{a.email}{a.email === me.email ? ' (вы)' : ''}</td>
              <td>{a.email === me.email ? IROLES[a.role] || a.role : <select aria-label={'Роль: ' + a.email} className="w-auto" value={a.role} onChange={(e) => me.setRole(a.email, e.target.value).then(() => toast('Роль изменена')).catch((x: any) => toast('Не сохранено: ' + (x.code || x.message)))}>{Object.entries(IROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</td>
              <td>{a.email !== me.email && <Confirm className={btn.warn} ask="Точно убрать?" onConfirm={() => me.delRole(a.email).then(() => toast('Доступ убран')).catch((x: any) => toast(x.code || x.message))}>Убрать доступ</Confirm>}</td>
            </tr>
          )) : <tr><td colSpan={3}>Пока никого. Добавьте почту выше.</td></tr>}
        </tbody>
      </table></div>
    </section>
  );
}

function uploadTpl(id: string, f: File) {
  if (!/\.docx$/i.test(f.name)) { toast('Нужен файл .docx (Word 2007 и новее)'); return; }
  if (f.size > 180000) { toast('Файл больше 180 КБ — уменьшите или удалите картинки'); return; }
  f.arrayBuffer().then((buf) => {
    try { compile(new Uint8Array(buf)); } catch (err) { toast('В шаблоне ошибка: ' + tplErr(err)); return; }
    done(putTpl(id, { id, name: f.name, size: f.size, at: today(), b64: bufToB64(buf) }), 'Шаблон «' + f.name + '» загружен');
  }).catch(() => toast('Не удалось прочитать файл'));
}

type Copy = { j: any; name: string; rows: [string, number, number][] };
/** Look into the file first: loading a copy replaces records that people may have changed since. */
const readBackup = (f: File): Promise<Copy> => f.text().then((tx) => {
  const j = JSON.parse(tx);
  if (!j || typeof j !== 'object' || !(j.reqs || j.assets || j.staff)) throw 0;
  const row = (l: string, a: any, now: object): [string, number, number] => { const k = Object.keys(a || {}); return [l, k.length, k.filter((x) => x in now).length]; };
  return { j, name: f.name, rows: [row('Заявки', j.reqs, S.reqs), row('Оборудование', j.assets, S.assets), row('Сотрудники', j.staff, S.staff), row('Шаблоны', j.tpl, S.tpl)] };
});

function importBackup(j: any) {
  const p: Promise<boolean>[] = [];
  if (j.org) p.push(put('settings', 'org', Object.assign(clone(ORG0), j.org)));
  for (const r of Object.values<any>(j.reqs || {})) if (r && r.id) p.push(put('requests', r.id, r));
  for (const a of Object.values<any>(j.assets || {})) if (a && a.id) p.push(put('assets', a.id, a));
  for (const s of Object.values<any>(j.staff || {})) if (s && s.id) p.push(put('staff', s.id, s));
  for (const t of Object.values<any>(j.tpl || {})) if (t && t.id && t.b64) p.push(putTpl(t.id, t));
  if (j.dict) { S.dict = Object.assign(clone(DICT0), j.dict); p.push(saveDict()); }
  done(p, 'Копия загружена');
}

type Tab = 'org' | 'acc' | 'tpl' | 'copy';
const TABS: [Tab, string][] = [['org', 'Организация'], ['acc', 'Доступ'], ['tpl', 'Шаблоны документов'], ['copy', 'Резервная копия']];
let savedTab: Tab = 'org';

export function Settings() {
  const adm = isAdmin(), list = TABS.filter(([k]) => k !== 'acc' || S.me?.role === 'admin');
  const [tab, setTabRaw] = useState<Tab>(list.some(([k]) => k === savedTab) ? savedTab : 'org');
  const setTab = (k: Tab) => { if (!mayLeave()) return; savedTab = k; setTabRaw(k); setO(clone(S.org)); };
  const [copy, setCopy] = useState<Copy | null>(null);
  useEffect(() => () => { leave.dirty = false; }, []);
  const [o, setO] = useState<Org>(() => clone(S.org));
  useEffect(() => { setO(clone(S.org)); }, [S.org]);
  const smp = Object.values(S.reqs).some((r) => r.sample) || Object.values(S.assets).some((a) => a.sample);

  return (
    <>
      <div className={head}><h1>Настройки</h1><span className={note}>{VERSION}</span></div>
      <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
      <nav className="flex gap-1 max-lg:flex-wrap lg:sticky lg:top-4 lg:flex-col" aria-label="Разделы настроек">{list.map(([k, l]) => <button key={k} type="button" aria-current={k === tab ? 'page' : undefined} className={cx('justify-start border-transparent px-3 text-left', k === tab ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal hover:bg-rule/50')} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <div className="max-w-[980px]">
      {!adm && tab !== 'copy' && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">Менять эти настройки может только администратор.</p>}
      {tab === 'acc' && <Access />}
      {tab === 'org' && <form className={panel} onSubmit={(e) => { e.preventDefault(); const v = Object.assign(clone(S.org), Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x]))); leave.dirty = false; done(put('settings', 'org', v), 'Настройки сохранены'); }}>
        <h2>Организация</h2>
        <p className={cx(note, 'mt-1 mb-4')}>Эти данные подставляются в шапку и подписи всех документов.</p>
        <fieldset disabled={!adm}>
        <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3.5 max-sm:grid-cols-1">{ORGF.map(([k, l]) => <label key={k}><span className={lbl}>{l}</span><input value={String(o[k] ?? '')} onChange={(e) => { leave.dirty = true; setO({ ...o, [k]: e.target.value }); }} /></label>)}</div>
        <div className={cx(acts, 'mt-5')}><button type="submit" className={btn.hot}>Сохранить настройки</button></div>
        </fieldset>
      </form>}

      {tab === 'tpl' && <section className={panel}>
        <h2>Шаблоны документов</h2>
        <ol className="mt-2 mb-0 grid max-w-[70ch] gap-1 pl-5"><li>Скачайте образец нужного документа.</li><li>Оформите его в Word: логотип, реквизиты, текст. Метки в фигурных скобках, например {'{Сотрудник}'}, не удаляйте.</li><li>Загрузите файл обратно. «Скачать Word» будет подставлять данные в ваш бланк.</li></ol>
        <div className={cx(tblBox, 'mt-4')}>
          <table className={cx(tbl, stack)}>
            <thead><tr><th>Документ</th><th>Шаблон</th><th /></tr></thead>
            <tbody>
              {TPLDOCS.map((z) => {
                const t = S.tpl[z.id];
                return (
                  <tr key={z.id}>
                    <td data-l="Документ">{z.n ? z.n + '. ' : ''}{z.t}</td>
                    <td data-l="Шаблон">{t ? <><span className={tag.ok}>{t.name}</span> <span className={note}>{fd(t.at)}</span></> : <span className={note}>стандартный</span>}</td>
                    <td data-l="">
                      <span className="flex flex-wrap gap-1.5">
                        <button type="button" className={btn.quiet} onClick={() => download('Шаблон_' + safeName(z.t) + '.docx', starterDocx(z.id), DOCX)}>Образец</button>
                        {adm && <label className={fileBtn}><Upload size={16} />Загрузить .docx<input type="file" accept={'.docx,' + DOCX} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadTpl(z.id, f); }} /></label>}
                        {t && <>
                          <button type="button" onClick={() => download(t.name, new Blob([b64ToBuf(t.b64)], { type: DOCX }), DOCX)}>Скачать</button>
                          {adm && <Confirm className={btn.warn} ask="Точно удалить?" onConfirm={() => { done(delTpl(z.id), 'Шаблон удалён, будет использоваться стандартный'); }}>Удалить</Confirm>}
                        </>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer font-medium">Все метки для шаблонов</summary>
          <div className="overflow-x-auto"><table className={cx(tbl, 'mt-2')}><tbody>{TPLKEYS.map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td>{v}</td></tr>)}</tbody></table></div>
          <p className={note}>Метку пишите целиком одним куском текста, например {'{Инв_номер}'}. Если Word разбил метку форматированием, сотрите и наберите её заново.</p>
        </details>
      </section>}

      {tab === 'copy' && <section className={panel}>
        <h2>Резервная копия</h2>
        <p className={note}>Все заявки, реестр, сотрудники и настройки одним файлом. Его можно загрузить обратно. В файле личные данные: храните его в надёжном месте.</p>
        <div className={cx(tools, 'mt-3')}>
          <button type="button" className={btn.hot} onClick={() => download('IT-закупки_копия_' + today() + '.json', JSON.stringify({ org: S.org, reqs: S.reqs, assets: S.assets, staff: S.staff, tpl: S.tpl, dict: S.dict }, null, 1), 'application/json')}><Download size={16} />Скачать копию</button>
          {adm && <label className={fileBtn}><Upload size={16} />Загрузить копию<input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) readBackup(f).then(setCopy).catch(() => { setCopy(null); toast('Файл не похож на копию этого приложения'); }); }} /></label>}
          {!canEdit() ? null : smp
            ? <Confirm className={btn.warn} ask="Точно удалить примеры?" onConfirm={() => { for (const r of Object.values(S.reqs)) if (r.sample) del('requests', r.id); for (const a of Object.values(S.assets)) if (a.sample) del('assets', a.id); toast('Примеры удалены'); }}>Удалить примеры</Confirm>
            : <Confirm className={btn.quiet} ask={S.me ? 'Примеры увидят все. Загрузить?' : 'Точно загрузить?'} onConfirm={() => { loadSample(); toast('Пример загружен: 4 заявки на разных этапах'); }}>Загрузить пример</Confirm>}
        </div>
        {copy && <div className="rounded-lg bg-waitbg px-4 py-3">
          <p className="font-medium">{copy.name}</p>
          <ul className="my-2 grid gap-0.5 pl-5">{copy.rows.filter(([, n]) => n).map(([l, n, same]) => <li key={l}>{l}: {n}{same ? ', из них заменят нынешние записи: ' + same : ''}</li>)}{copy.j.org && <li>реквизиты организации будут заменены</li>}{copy.j.dict && <li>справочники будут заменены</li>}</ul>
          <div className="flex gap-2"><Confirm className={btn.hot} ask="Точно загрузить?" onConfirm={() => { importBackup(copy.j); setCopy(null); }}>Загрузить в базу</Confirm><button type="button" onClick={() => setCopy(null)}>Отмена</button></div>
        </div>}
      </section>}
      </div>
      </div>
    </>
  );
}
