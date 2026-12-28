// Connecting the Google table of HR: the script is given out ready, with the address of the base inside.
import { useState, type ReactNode } from 'react';
import { Copy } from 'lucide-react';
import { hasDb } from '../lib/store';
import { copyText, manifestText, scriptText } from './script';
import { btn, cx, note, panel } from '../ui';

const manifest = () => manifestText(['spreadsheets.currentonly', 'script.external_request', 'script.scriptapp', 'script.container.ui']);

export function SheetHelp() {
  const [open, setOpen] = useState(false), step = (t: ReactNode) => <li className="pl-1">{t}</li>;
  return (
    <section className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex-1 basis-64"><h2>Из Google Таблицы</h2><p className="mt-1 max-w-[62ch] text-mute">Подключается один раз. Дальше каждая заполненная строка сама становится заявкой и сразу идёт в работу, без проверки в NavTech, даже когда таблица и приложение закрыты. Проверку проходят только строки с непонятным примечанием или грейдом не по должности. Номер и состояние заявки видны прямо в таблице.</p></div><button type="button" className={open ? undefined : btn.hot} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Свернуть' : 'Как подключить'}</button></div>
      {open && <div className="mt-4 border-t border-t-rule pt-4">
        {!hasDb() && <p className="mb-3 rounded-lg bg-waitbg px-4 py-2.5">Здесь данные примера. Подключайте таблицу с опубликованного сайта, под учётной записью HR.</p>}
        <ol className="m-0 grid max-w-[72ch] list-decimal gap-3 pl-5">
          {step(<>Откройте таблицу под той же почтой Google, с которой входите сюда. Подойдёт новая пустая или ваша со столбцами ФИО, Должность, Подразделение и Дата выхода. Меню «Расширения» → «Apps Script».</>)}
          {step(<>Сотрите всё в файле «Код.gs» и вставьте скрипт.<span className="mt-1.5 block"><button type="button" onClick={() => copyText(() => scriptText('hr-sheets.txt'), 'Скрипт скопирован')}><Copy size={16} />Скопировать скрипт</button></span></>)}
          {step(<>Слева «Настройки проекта» → включите «Показывать файл манифеста appsscript.json». Вернитесь в редактор, откройте этот файл и замените его содержимое.<span className="mt-1.5 block"><button type="button" onClick={() => copyText(manifest, 'Манифест скопирован')}><Copy size={16} />Скопировать манифест</button></span></>)}
          {step(<>Сохраните оба файла, закройте редактор и обновите страницу таблицы. Появится меню «NavTech»: выберите «Подключить таблицу» и разрешите доступ, отметив все галочки. Google предупредит, что приложение не проверено: это ваш собственный скрипт, «Дополнительные настройки» → «Перейти».</>)}
          {step(<>При первом подключении таблица покажет номер для администратора. Он добавляет его в Firebase: Authentication → Sign-in method → Google → Safelist client IDs. После этого ещё раз «Подключить таблицу».</>)}
        </ol>
        <p className={cx(note, 'mt-4 max-w-[72ch]')}>Заявки уходят от имени того, кто подключил таблицу. Все, кто может её редактировать, смогут создавать заявки от его имени: давайте доступ на изменение только HR.</p>
      </div>}
    </section>
  );
}
