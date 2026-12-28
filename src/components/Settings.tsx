// Settings: access list (admins), organisation details, Word templates, backup and sample data.
import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { delTpl, S, saveSetting, saveTpl, toast } from '../lib/store';
import { download } from '../lib/docs';
import { b64ToBuf, bufToB64, compile, DOCX, starterDocx, tplErr, TPLDOCS, TPLKEYS } from '../lib/templates';
import { clone, fd, safeName, today } from '../lib/util';
import { VERSION } from '../version';
import type { Org } from '../lib/model';
import { can } from '../lib/roles';
import { CURS } from '../lib/money';
import { Confirm, tag } from './bits';
import { Access, Copies, Journal, Rights, startTab } from './Admin';
import { ActiveDirectory } from './ActiveDirectory';
import { TelegramSettings } from './Telegram';
import { Numbers } from './Numbers';
import { leave, mayLeave } from './nav';
import { acts, btn, cx, fileBtn, head, lbl, note, panel, stack, tbl, tblBox } from '../ui';

const ORGF: [keyof Org, string][] = [['name', 'Организация'], ['city', 'Город'], ['dir', 'Руководитель (утверждает закупки, председатель комиссии)'], ['it', 'Ответственный IT-отдела'], ['proc', 'Специалист по закупкам'], ['acc', 'Бухгалтер'], ['hr', 'Специалист HR'], ['fin', 'Финансовый отдел'], ['cur', 'Основная валюта (сравнение цен, отчёты)']];

function uploadTpl(id: string, f: File) {
  if (!/\.docx$/i.test(f.name)) { toast('Нужен файл .docx (Word 2007 и новее)'); return; }
  if (f.size > 180000) { toast('Файл больше 180 КБ — уменьшите или удалите картинки'); return; }
  f.arrayBuffer().then((buf) => {
    try { compile(new Uint8Array(buf)); } catch (err) { toast('В шаблоне ошибка: ' + tplErr(err)); return; }
    saveTpl({ id, name: f.name, size: f.size, at: today(), b64: bufToB64(buf) }, 'Шаблон «' + f.name + '» загружен');
  }).catch(() => toast('Не удалось прочитать файл'));
}

type Tab = 'org' | 'num' | 'acc' | 'ad' | 'rights' | 'tg' | 'tpl' | 'copy' | 'log';
const TABS: [Tab, string, () => boolean][] = [['org', 'Организация', () => true], ['num', 'Номера и QR', () => can('settings')], ['acc', 'Доступ', () => can('access')], ['rights', 'Роли и права', () => true], ['ad', 'Active Directory / LDAP', () => can('access')], ['tg', 'Telegram', () => true], ['tpl', 'Шаблоны документов', () => true], ['copy', 'Резервная копия', () => can('access')], ['log', 'Журнал', () => can('journal')]];
let savedTab: Tab = 'org';

export function Settings() {
  const adm = can('settings'), list = TABS.filter(([, , f]) => f());
  if (startTab.k) { savedTab = startTab.k as Tab; startTab.k = ''; }
  const [tab, setTabRaw] = useState<Tab>(list.some(([k]) => k === savedTab) ? savedTab : 'org');
  const setTab = (k: Tab) => { if (!mayLeave()) return; savedTab = k; setTabRaw(k); setO(clone(S.org)); };
  useEffect(() => () => { leave.dirty = false; }, []);
  const [o, setO] = useState<Org>(() => clone(S.org));
  useEffect(() => { setO(clone(S.org)); }, [S.org]);

  return (
    <>
      <div className={head}><h1>Настройки</h1><span className={note}>{VERSION}</span></div>
      <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
      <nav className="flex gap-1 max-lg:flex-wrap lg:sticky lg:top-4 lg:flex-col" aria-label="Разделы настроек">{list.map(([k, l]) => <button key={k} type="button" aria-current={k === tab ? 'page' : undefined} className={cx('justify-start border-transparent px-3 text-left', k === tab ? 'bg-sel text-accink hover:bg-sel' : 'bg-transparent font-normal hover:bg-rule/50')} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <div className="max-w-[980px]">
      {!adm && (tab === 'org' || tab === 'tpl') && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">Менять эти настройки может только администратор.</p>}
      {tab === 'acc' ? <Access /> : tab === 'num' ? <Numbers /> : tab === 'rights' ? <Rights /> : tab === 'ad' ? <ActiveDirectory /> : tab === 'tg' ? <TelegramSettings /> : tab === 'copy' ? <Copies /> : tab === 'log' ? <Journal /> : null}
      {tab === 'org' && <form className={panel} onSubmit={async (e) => { e.preventDefault(); const v = Object.assign(clone(S.org), Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'string' ? x.trim() : x]))); if ((await saveSetting('org', v, 'Настройки сохранены')) !== undefined) leave.dirty = false; }}>
        <h2>Организация</h2>
        <p className={cx(note, 'mt-1 mb-4')}>Эти данные подставляются в шапку и подписи всех документов.</p>
        <fieldset disabled={!adm}>
        <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3.5 max-sm:grid-cols-1">{ORGF.map(([k, l]) => <label key={k}><span className={lbl}>{l}</span>{k === 'cur' ? <select value={o.cur} onChange={(e) => { leave.dirty = true; setO({ ...o, cur: e.target.value }); }}>{[...new Set([o.cur, ...CURS])].map((c) => <option key={c}>{c}</option>)}</select> : <input value={String(o[k] ?? '')} onChange={(e) => { leave.dirty = true; setO({ ...o, [k]: e.target.value }); }} />}</label>)}</div>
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
                          {adm && <Confirm className={btn.warn} ask="Удалить свой шаблон?" text="Документ будет создаваться по стандартному шаблону." ok="Удалить шаблон" onConfirm={() => delTpl(z.id, 'Шаблон удалён, будет использоваться стандартный')}>Удалить</Confirm>}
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

      </div>
      </div>
    </>
  );
}
