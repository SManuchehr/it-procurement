// Settings: access list (admins), organisation details, Word templates, backup and sample data.
import { useEffect, useState } from 'react';
import { S, del, put, putTpl, delTpl, saveDict, toast } from '../lib/store';
import { download } from '../lib/docs';
import { loadSample } from '../lib/sample';
import { b64ToBuf, bufToB64, compile, DOCX, starterDocx, tplErr, TPLDOCS, TPLKEYS } from '../lib/templates';
import { clone, fd, safeName, today } from '../lib/util';
import { DICT0, IROLES, ORG0, type Org } from '../lib/model';
import { Confirm } from './bits';

const ORGF: [keyof Org, string][] = [['name', 'Организация'], ['city', 'Город'], ['dir', 'Руководитель (утверждает закупки, председатель комиссии)'], ['it', 'Ответственный IT-отдела'], ['proc', 'Специалист по закупкам'], ['acc', 'Бухгалтер'], ['hr', 'Специалист HR'], ['fin', 'Финансовый отдел'], ['prefix', 'Префикс инвентарного номера'], ['cur', 'Валюта']];

function Access() {
  const me = S.me, [em, setEm] = useState(''), [role, setRole] = useState('editor');
  if (!me || me.role !== 'admin') return null;
  const L = S.acc || [];
  const grant = () => {
    const e = em.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { toast('Введите почту'); return; }
    me.setRole(e, role).then(() => { toast('Доступ выдан: ' + e); setEm(''); }).catch((x: any) => toast('Не сохранено: ' + (x.code || x.message)));
  };
  return (
    <section className="panel" style={{ marginTop: 16 }}>
      <h2>Доступ к системе</h2>
      <p className="note">Кто может входить через Google или по почте. Администратор: всё, включая настройки и доступ. Редактор: заявки, реестр, сотрудники, справочники. Наблюдатель: только просмотр. Администраторы проверки RAID тоже входят как администраторы.</p>
      <div className="tools">
        <input type="email" placeholder="почта@gmail.com" aria-label="Почта" value={em} onChange={(e) => setEm(e.target.value)} />
        <select aria-label="Роль" value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(IROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button type="button" onClick={grant}>Дать доступ</button>
      </div>
      <table className="list">
        <thead><tr><th>Почта</th><th>Роль</th><th /></tr></thead>
        <tbody>
          {S.acc === null ? <tr><td colSpan={3}>Загрузка…</td></tr> : L.length ? L.map((a) => (
            <tr key={a.email}>
              <td>{a.email}{a.email === me.email ? ' (вы)' : ''}</td>
              <td>{IROLES[a.role] || a.role}</td>
              <td>{a.email !== me.email && <Confirm className="warn" style={{ minHeight: 34 }} ask="Точно убрать?" onConfirm={() => me.delRole(a.email).then(() => toast('Доступ убран')).catch((x: any) => toast(x.code || x.message))}>Убрать доступ</Confirm>}</td>
            </tr>
          )) : <tr><td colSpan={3}>Пока никого. Добавьте почту выше.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

function uploadTpl(id: string, f: File) {
  if (!/\.docx$/i.test(f.name)) { toast('Нужен файл .docx (Word 2007 и новее)'); return; }
  if (f.size > 180000) { toast('Файл больше 180 КБ — уменьшите или удалите картинки'); return; }
  f.arrayBuffer().then((buf) => {
    try { compile(new Uint8Array(buf)); } catch (err) { toast('В шаблоне ошибка: ' + tplErr(err)); return; }
    putTpl(id, { id, name: f.name, size: f.size, at: today(), b64: bufToB64(buf) });
    toast('Шаблон «' + f.name + '» загружен');
  }).catch(() => toast('Не удалось прочитать файл'));
}

function importBackup(f: File) {
  f.text().then((tx) => {
    const j = JSON.parse(tx);
    if (!j || typeof j !== 'object') throw 0;
    if (j.org) put('settings', 'org', Object.assign(clone(ORG0), j.org));
    for (const r of Object.values<any>(j.reqs || {})) if (r && r.id) put('requests', r.id, r);
    for (const a of Object.values<any>(j.assets || {})) if (a && a.id) put('assets', a.id, a);
    for (const p of Object.values<any>(j.staff || {})) if (p && p.id) put('staff', p.id, p);
    for (const t of Object.values<any>(j.tpl || {})) if (t && t.id && t.b64) putTpl(t.id, t);
    if (j.dict) { S.dict = Object.assign(clone(DICT0), j.dict); saveDict(); }
    toast('Копия загружена');
  }).catch(() => toast('Файл не похож на копию этого приложения'));
}

export function Settings() {
  const [o, setO] = useState<Org>(() => clone(S.org));
  useEffect(() => { setO(clone(S.org)); }, [S.org]);
  const smp = Object.values(S.reqs).some((r) => r.sample) || Object.values(S.assets).some((a) => a.sample);

  return (
    <>
      <h1>Настройки</h1>
      <Access />
      <p className="note" style={{ marginTop: 16 }}>Эти данные подставляются в шапку и подписи всех документов.</p>
      <form className="panel" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); const v = Object.assign(clone(S.org), Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x]))); put('settings', 'org', v); toast('Настройки сохранены'); }}>
        <div className="setg">{ORGF.map(([k, l]) => <label key={k} className="fl"><span>{l}</span><input value={String(o[k] ?? '')} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>)}</div>
        <div className="acts" style={{ marginTop: 16 }}><button type="submit">Сохранить настройки</button></div>
      </form>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Шаблоны документов</h2>
        <p className="note">Свой бланк в Word (.docx) для любого документа. Скачайте образец, оформите его в Word как нужно (логотип, реквизиты, текст), сохраняя метки в фигурных скобках, например {'{Сотрудник}'}, и загрузите обратно. При «Скачать Word» приложение подставит в него данные. Без загруженного шаблона используется стандартный.</p>
        <div className="scroll" style={{ marginTop: 12 }}>
          <table className="list stack">
            <thead><tr><th>Документ</th><th>Шаблон</th><th /></tr></thead>
            <tbody>
              {TPLDOCS.map((z) => {
                const t = S.tpl[z.id];
                return (
                  <tr key={z.id}>
                    <td data-l="Документ">{z.n ? z.n + '. ' : ''}{z.t}</td>
                    <td data-l="Шаблон">{t ? <><span className="tag ok">{t.name}</span> <small className="note">{fd(t.at)}</small></> : <span className="note">стандартный</span>}</td>
                    <td data-l="">
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button type="button" className="ghost" onClick={() => download('Шаблон_' + safeName(z.t) + '.docx', starterDocx(z.id), DOCX)}>Образец</button>
                        <label className="btn" style={{ cursor: 'pointer' }}>Загрузить .docx<input type="file" accept={'.docx,' + DOCX} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) uploadTpl(z.id, f); }} /></label>
                        {t && <>
                          <button type="button" className="ghost" onClick={() => download(t.name, new Blob([b64ToBuf(t.b64)], { type: DOCX }), DOCX)}>Скачать</button>
                          <Confirm className="warn" ask="Точно удалить?" onConfirm={() => { delTpl(z.id); toast('Шаблон удалён, будет использоваться стандартный'); }}>Удалить</Confirm>
                        </>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <details style={{ marginTop: 12 }}>
          <summary><b>Все метки для шаблонов</b></summary>
          <div className="scroll"><table className="list" style={{ marginTop: 8 }}><tbody>{TPLKEYS.map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td>{v}</td></tr>)}</tbody></table></div>
          <p className="note">Метку пишите целиком одним куском текста, например {'{Инв_номер}'}. Если Word разбил метку форматированием, сотрите и наберите её заново.</p>
        </details>
      </section>

      <section className="panel" style={{ marginTop: 16 }}>
        <h2>Резервная копия</h2>
        <p className="note">Все заявки, реестр и настройки одним файлом JSON. Его же можно загрузить обратно.</p>
        <div className="tools" style={{ marginTop: 12 }}>
          <button type="button" className="ghost" onClick={() => download('IT-закупки_копия_' + today() + '.json', JSON.stringify({ org: S.org, reqs: S.reqs, assets: S.assets, staff: S.staff, tpl: S.tpl, dict: S.dict }, null, 1), 'application/json')}>Скачать копию</button>
          <label className="btn ghost" style={{ background: 'transparent', color: 'var(--ink)' }}>Загрузить копию<input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importBackup(f); }} /></label>
          {smp
            ? <Confirm className="warn" ask="Точно удалить примеры?" onConfirm={() => { for (const r of Object.values(S.reqs)) if (r.sample) del('requests', r.id); for (const a of Object.values(S.assets)) if (a.sample) del('assets', a.id); toast('Примеры удалены'); }}>Удалить примеры</Confirm>
            : <button type="button" className="ghost" onClick={() => { loadSample(); toast('Пример загружен: 4 заявки на разных этапах'); }}>Загрузить пример</button>}
        </div>
      </section>
    </>
  );
}
