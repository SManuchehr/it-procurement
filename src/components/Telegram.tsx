// Telegram: connecting oneself, a link for the person who gets the equipment, and setting up the bot.
import { useEffect, useState, type ReactNode } from 'react';
import { Copy, Send } from 'lucide-react';
import { act, hasDb, readDoc, S, toast } from '../lib/store';
import { can } from '../lib/roles';
import { disconnect, linkOf, mailKey, makeCode, newCode, personKey, SILENT } from '../lib/tg';
import { qr } from '../lib/label';
import type { Req } from '../lib/model';
import { Confirm, tag } from './bits';
import { copyText, manifestText, scriptText } from './script';
import { btn, cx, note, panel } from '../ui';

const fdt = (t: number) => new Date(t).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

/** The window is opened at once, while the click still counts for the browser; the bot reads the code minutes later. */
function join() {
  const code = newCode(); window.open(linkOf(S.tg.state!.bot, code), '_blank', 'noopener');
  act((t) => makeCode(t, code, mailKey(S.me!.email)), 'Нажмите «Старт» в Telegram. Ответ бота придёт в течение 5 минут');
}
/** In the side menu until the person has connected. */
export function TgJoin({ className }: { className: string }) {
  if (!S.me || !S.tg.state || S.tg.mine !== null) return null;
  return <button type="button" className={className} onClick={join}><Send size={18} />Подключить Telegram</button>;
}

function Code({ url }: { url: string }) {
  const M = qr(url, true), n = M.length + 8;
  return <svg viewBox={`0 0 ${n} ${n}`} className="block w-44 rounded-lg" role="img" aria-label="QR-код ссылки на бота" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path fill="#000" d={M.flatMap((R, y) => R.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')} /></svg>;
}
/** The employee rarely has access here, so the link is handed over by whoever deals with the request. */
export function TgPerson({ r }: { r: Req }) {
  const key = personKey(r, Object.values(S.staff)), [on, setOn] = useState<boolean | null>(null), [url, setUrl] = useState('');
  const may = !!S.tg.state && ['req.create', 'hire', 'req.process', 'issue'].some((a) => can(a as 'issue'));
  useEffect(() => { let live = true; setOn(null); setUrl(''); if (may) readDoc('tg/' + key).then((x) => live && setOn(!!x), () => {}); return () => { live = false; }; }, [key, may]);
  if (!may || on === null) return null;
  const make = async () => { const c = newCode(); if ((await act((t) => makeCode(t, c, key))) !== undefined) setUrl(linkOf(S.tg.state!.bot, c)); };
  return (
    <section className={panel}>
      <h3 className="mb-1.5">Уведомление получателю</h3>
      {on ? <p className="text-mute">Telegram подключён: бот сам напишет, когда оборудование будет готово.</p>
        : !url ? <><p className="mb-3 text-mute">Получатель ещё не подключён к Telegram. Дайте ему личную ссылку, и бот напишет, когда оборудование будет готово.</p><button type="button" onClick={make}><Send size={16} />Ссылка для получателя</button></>
          : <><p className="mb-3 text-mute">Пусть {r.emp} откроет ссылку и нажмёт «Старт». Она действует 7 дней и один раз.</p><Code url={url} /><button type="button" className="mt-3" onClick={() => copyText(() => url, 'Ссылка скопирована: отправьте её получателю')}><Copy size={16} />Скопировать ссылку</button></>}
    </section>
  );
}

export function TelegramSettings() {
  const s = S.tg.state, m = S.tg.mine, late = !!s && Date.now() - s.run > SILENT, adm = can('access'), step = (t: ReactNode) => <li className="pl-1">{t}</li>;
  return (
    <div className="grid gap-4">
      {(S.me || !adm) && <section className={panel}>
        <h2>Мои уведомления</h2>
        {!s ? <p className="mt-1 text-mute">Бот ещё не запущен{adm ? ': ниже описано, как это сделать.' : '. Это делает администратор.'}</p>
          : !S.me ? null
            : m ? <><p className="mt-1 mb-3 text-mute">Подключено {fdt(m.since)}. Бот @{s.bot} пишет, когда заявка или закупка ждёт вашего действия.</p><Confirm ask="Отключить уведомления?" text="Подключить их снова можно здесь же." ok="Отключить" bad={false} onConfirm={() => act((t) => disconnect(t, mailKey(S.me!.email)), 'Уведомления отключены')}>Отключить</Confirm></>
              : <><p className="mt-1 mb-3 text-mute">Бот @{s.bot} напишет, когда заявка или закупка будет ждать вашего действия.</p><button type="button" className={btn.hot} onClick={join}><Send size={16} />Подключить Telegram</button></>}
      </section>}
      {adm && <section className={panel}>
        <div className="flex flex-wrap items-center gap-3"><h2>Бот</h2>{s && <span className={s.err || late ? tag.red : tag.ok}>{s.err ? 'ошибка' : late ? 'не отвечает' : 'работает'}</span>}</div>
        {s && <p className="mt-1 text-mute">@{s.bot}, последняя отметка {fdt(s.run)}.{s.err && ' ' + s.err}</p>}
        {!hasDb() && <p className="mt-3 rounded-lg bg-waitbg px-4 py-2.5">Здесь данные примера. Подключайте бота с опубликованного сайта.</p>}
        <details className="mt-3" open={!s}>
          <summary className="cursor-pointer font-medium">Как запустить</summary>
          <ol className="mt-3 mb-0 grid max-w-[72ch] list-decimal gap-3 pl-5">
            {step(<>В Telegram откройте @BotFather, отправьте /newbot и задайте имя. Он пришлёт токен. Никому его не показывайте: с ним можно писать от имени бота.</>)}
            {step(<>Под своей почтой Google, у которой здесь роль администратора, откройте script.google.com → «Новый проект». Не давайте доступ к проекту другим людям.</>)}
            {step(<>Сотрите всё в файле «Код.gs» и вставьте скрипт.<span className="mt-1.5 block"><button type="button" onClick={() => copyText(() => scriptText('tg-bot.txt'), 'Скрипт скопирован')}><Copy size={16} />Скопировать скрипт</button></span></>)}
            {step(<>«Настройки проекта» → включите «Показывать файл манифеста appsscript.json». Вернитесь в редактор, откройте этот файл и замените его содержимое.<span className="mt-1.5 block"><button type="button" onClick={() => copyText(() => manifestText(['script.external_request', 'script.scriptapp']), 'Манифест скопирован')}><Copy size={16} />Скопировать манифест</button></span></>)}
            {step(<>«Настройки проекта» → «Свойства скрипта» → добавьте свойство TOKEN и вставьте токен.</>)}
            {step(<>В редакторе выберите функцию navtechBotStart и нажмите «Выполнить». Разрешите доступ, отметив все галочки.</>)}
            {step(<>В первый раз скрипт покажет номер. Добавьте его в Firebase: Authentication → Sign-in method → Google → Safelist client IDs. Затем ещё раз «Выполнить».</>)}
          </ol>
        </details>
        <p className={cx(note, 'mt-4 max-w-[72ch]')}>Бот проверяет изменения каждые 5 минут. В сообщениях только номер, действие и ссылка: без имён, цен и серийных номеров. Суперадминистратору сообщения приходят, если с нужной ролью больше никто не подключён.</p>
      </section>}
    </div>
  );
}
