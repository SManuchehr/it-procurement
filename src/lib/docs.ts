// Printable documents of every stage and movement, as HTML for the paper preview and Word.
import { priced, S, toast } from './store';
import { invAt } from './invno';
import { d, org, reqAssets, rno, total } from './logic';
import { cur, kpAnalyze, kpNum, kpPosTable } from './kp';
import { LOGO_B64, LOGO_IMG } from './logo';
import { esc, fd, money, safeName, today } from './util';
import { aName, hasAct, ISSUE, MOVEDOC, ST, type Asset, type Move, type OldReq, type StageData } from './model';

export const DOCCSS = "body{font-family:'Times New Roman',Times,serif;font-size:12pt;color:#000}p{margin:0 0 6pt}.org{font-size:10pt;margin-bottom:14pt}.lg{margin:0 0 5pt}h3{text-align:center;font-size:14pt;margin:10pt 0 2pt}.dn{text-align:center;margin:0 0 12pt}table{border-collapse:collapse;width:100%;margin:4pt 0 10pt}td,th{border:1px solid #000;padding:3pt 5pt;vertical-align:top;font-size:11pt;text-align:left}th{background:#eeeeee}table.kv td:first-child{width:38%}table.sg td{border:0;padding:16pt 4pt 0;font-size:11pt}table.sg td.ln{border-bottom:1px solid #000;width:32%}.r{text-align:right;white-space:nowrap}.b{font-weight:bold}.mk{font-weight:bold}";
/** The same rules scoped to .paper for the on-screen preview. */
export const PAPERCSS = DOCCSS.replace(/(^|\})([^{}]+)\{/g, (_m, b, sel: string) => b + sel.split(',').map((x) => '.paper ' + x.trim().replace(/^body/, '')).join(',') + '{');

export const H = (title: string, no: string, date?: string) => `<p class="lg">${LOGO_IMG}</p><p class="org"><b>${esc(org().name)}</b>${org().city ? '<br>' + esc(org().city) : ''}</p><h3>${esc(title)}</h3><p class="dn">${no ? '№ ' + esc(no) + ' ' : ''}от ${date ? fd(date) : '«___» ____________ 20__ г.'}</p>`;
export const KV = (rows: ([string, unknown] | null | false)[]) => `<table class="kv">${rows.filter((x): x is [string, unknown] => !!x).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v) || '&nbsp;'}</td></tr>`).join('')}</table>`;
export const SG = (list: [string, string | undefined][]) => `<table class="sg">${list.map(([role, name]) => `<tr><td>${esc(role)}</td><td class="ln"></td><td>${name ? '/ ' + esc(name) + ' /' : '/ ________________ /'}</td></tr>`).join('')}</table>`;
export const P = (t?: string) => (t ? `<p>${esc(t)}</p>` : '');

export function assetTable(list: Partial<Asset>[], withCost: boolean, in_?: string) {
  const inv = list.some((a) => a.inv), mod = list.some((a) => a.model);
  type C = [string, (a: Partial<Asset>, i: number) => string | number, string?];
  const cols: C[] = ([['№', (_a, i) => i + 1]] as C[])
    .concat(inv ? [['Инв. номер', (a) => esc(a.inv || '—')]] : [])
    .concat([['Тип оборудования', (a) => esc(a.type || a.name)], ['Производитель', (a) => esc(a.vendor)]])
    .concat(mod ? [['Модель', (a) => esc(a.model)]] : [])
    .concat([['Параметры', (a) => esc(a.params)], ['Серийный номер', (a) => esc(a.sn)], ['Состояние', (a) => esc(a.cond)]])
    .concat(withCost ? [['Стоимость', (a) => money(a.cost), 'r']] : []);
  return `<table><tr>${cols.map((c) => `<th${c[2] ? ' class="r"' : ''}>${c[0]}</th>`).join('')}</tr>${list.map((a, i) => `<tr>${cols.map((c) => `<td${c[2] ? ' class="r"' : ''}>${c[1](a, i)}</td>`).join('')}</tr>`).join('')}${withCost ? `<tr><td colspan="${cols.length - 1}" class="b">Итого</td><td class="r b">${money(list.reduce((s, a) => s + (Number(a.cost) || 0), 0))}${in_ ? ' ' + esc(in_) : list[0]?.cur ? ' ' + esc(list[0].cur) : cur()}</td></tr>` : ''}</table>`;
}

/** Document of stage n for request r with form values x. */
export function docFor(r: OldReq, n: number, x: StageData): string {
  const no = ST[n - 1].code + '-' + rno(r), a = d(r, 1), title = ST[n - 1].doc;
  switch (n) {
    case 1: return H(title, no, x.date) + KV([['Подразделение', x.dept], ['Руководитель (инициатор)', x.head], ['Сотрудник', x.emp], ['Должность', x.pos], ['Основание', x.kind], ['Требуется', (x.need || []).join(', ')], ['Нужно к дате', fd(x.due)]]) + (x.why ? `<p><b>Обоснование.</b> ${esc(x.why)}</p>` : '') + SG([['Руководитель подразделения', x.head]]);
    case 2: return H(title, no, x.date) + `<p>Заявка № ЗЯ-${esc(rno(r))} от ${fd(a.date)} на обеспечение оборудованием сотрудника ${esc(a.emp)} (${esc([a.pos, a.dept].filter(Boolean).join(', '))}).</p><table><tr><th>Согласующий</th><th>ФИО</th><th>Решение</th><th>Подпись</th></tr><tr><td>Руководитель подразделения</td><td>${esc(x.mg)}</td><td>${esc(x.mgD)}</td><td></td></tr><tr><td>Финансовый отдел</td><td>${esc(x.fn)}</td><td>${esc(x.fnD)}</td><td></td></tr></table>` + P(x.note);
    case 3: { const it: StageData[] = x.items || []; return H(title, no, x.date) + `<p>Для сотрудника ${esc(a.emp)} (${esc([a.pos, a.dept].filter(Boolean).join(', '))}), заявка № ЗЯ-${esc(rno(r))}.</p><table><tr><th>№</th><th>Наименование</th><th>Требования</th><th class="r">Кол.</th><th class="r">Цена</th><th class="r">Сумма</th></tr>${it.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.name)}</td><td>${esc(i.spec)}</td><td class="r">${esc(i.qty || 1)}</td><td class="r">${money(i.price)}</td><td class="r">${money((Number(i.qty) || 1) * (Number(i.price) || 0))}</td></tr>`).join('')}<tr><td colspan="5" class="b">Ориентировочно итого</td><td class="r b">${money(total(it))}${cur()}</td></tr></table>${x.soft ? `<p><b>Программное обеспечение:</b> ${esc(x.soft)}</p>` : ''}<p>Гарантия производителя не менее 12 месяцев. Оборудование новое, в заводской упаковке.</p>` + SG([['Составил (IT-отдел)', x.author]]); }
    case 4: {
      const A = kpAnalyze(r, x.offers), sc = Object.fromEntries(A.L.map((o) => [o.sup, o])), of: StageData[] = (x.offers || []).filter((o: StageData) => o.sup), min = Math.min(...of.map((o) => kpNum(o.sum) || Infinity));
      return H(title, no, x.date) + `<p>По техническому заданию № ТЗ-${esc(rno(r))} получены предложения:</p><table><tr><th>Поставщик</th><th class="r">Сумма</th><th class="r">Срок, дн.</th><th class="r">Гарантия, мес.</th><th>Оплата</th><th class="r">Балл</th><th>Примечание</th></tr>${of.map((o) => `<tr><td>${o.sup === x.pick ? '<span class="mk">✔ </span>' : ''}${esc(o.sup)}</td><td class="r${kpNum(o.sum) === min ? ' b' : ''}">${money(kpNum(o.sum))}</td><td class="r">${esc(o.days)}</td><td class="r">${esc(o.war)}</td><td>${esc(o.pay)}</td><td class="r">${sc[o.sup] ? sc[o.sup].score : ''}</td><td>${esc([o.note, ...(sc[o.sup] ? sc[o.sup].flags : [])].filter(Boolean).join('; '))}</td></tr>`).join('')}</table>${kpPosTable(r, A)}<p>Критерии оценки: цена — 60 баллов, срок поставки — 20, гарантия — 20.</p><p><b>Предлагается поставщик:</b> ${esc(x.pick) || 'не выбран'}.</p>` + P(x.reason) + SG([['Подготовил (закупки)', x.author]]);
    }
    case 5: return H(title, no, x.date) + `<p>На основании заявки № ЗЯ-${esc(rno(r))}, технического задания № ТЗ-${esc(rno(r))} и сравнения предложений № КП-${esc(rno(r))}:</p><p><b>${x.dec === 'Согласовано' ? 'Утвердить' : x.dec === 'Отклонено' ? 'Отказать в' : 'Рассмотреть'}</b> закупку IT-оборудования у поставщика <b>${esc(x.sup)}</b> на сумму <b>${money(x.sum)}${cur()}</b> за счёт: ${esc(x.budget) || '—'}.</p>` + P(x.note) + `<p>Решение: ${esc(x.dec) || '—'}</p>` + SG([['Утверждаю', x.boss]]);
    case 6: { const it: StageData[] = d(r, 3).items || []; return H(title, no, x.ddate) + KV([['Поставщик', d(r, 5).sup], ['Основание', (x.dtype || '') + ' № ' + (x.dno || '') + ' от ' + fd(x.ddate)], ['Сумма', money(x.sum) + ' ' + org().cur], ['Условия оплаты', x.pay], ['Ожидаемая поставка', fd(x.eta)], ['Получатель', org().name]]) + `<table><tr><th>№</th><th>Наименование</th><th>Характеристики</th><th class="r">Кол.</th></tr>${it.map((i, k) => `<tr><td>${k + 1}</td><td>${esc(i.name)}</td><td>${esc(i.spec)}</td><td class="r">${esc(i.qty || 1)}</td></tr>`).join('')}</table>` + SG([['Оформил', x.author], ['Руководитель', org().dir]]); }
    case 7: { const u: StageData[] = x.units || []; return H(title, no, x.date) + `<p>Комиссия приняла оборудование от поставщика ${esc(d(r, 5).sup)} по документу ${esc(x.waybill) || '—'} (${esc(d(r, 6).dtype || 'договор')} № ${esc(d(r, 6).dno)}).</p>` + assetTable(u, true) + `<p>Комплектность, модели и серийные номера проверены. ${x.accOk ? 'Документы поставки проверены бухгалтерией.' : 'Документы поставки на проверке.'}</p>` + P(x.note) + SG([['Принял (IT-отдел)', x.it], ['Бухгалтер', x.acc]]); }
    case 8: { const L = reqAssets(r); const list = L.length ? L : (d(r, 7).units || []).filter((u: StageData) => u.state !== 'Дефект').map((u: StageData) => Object.assign({}, u, { inv: 'присваивается' })); return H(title, no, x.date) + `<p>Поставлено на учёт оборудование по акту приёмки № АП-${esc(rno(r))}. Место хранения: ${esc(x.loc) || '—'}.</p>` + assetTable(list, true) + SG([['Материально ответственный', x.mol], ['Бухгалтер', org().acc]]); }
    case 9: { const all: string[] = ST[8].f[2][3]; return H(title, no, x.date) + KV([['Оборудование', reqAssets(r).map((z) => z.inv + ' ' + aName(z)).join('; ')], ['Имя компьютера', x.host], ['Учётная запись', x.login], ['Для сотрудника', a.emp]]) + `<table><tr><th>Операция</th><th>Отметка</th></tr>${all.map((c) => `<tr><td>${esc(c)}</td><td>${(x.chk || []).includes(c) ? '✔ выполнено' : '—'}</td></tr>`).join('')}</table>` + P(x.note) + SG([['Исполнитель', x.eng]]); }
    case 10: { const L = reqAssets(r); return H(title, no, x.date) + `<p>${esc(org().name)} в лице ${esc(x.giver) || 'представителя IT-отдела'} передаёт, а сотрудник ${esc(x.emp)} (${esc([x.pos, x.dept].filter(Boolean).join(', '))}) принимает во временное пользование для выполнения служебных обязанностей следующее оборудование:</p>` + assetTable(L, false) + `<p>${x.ok ? 'Сотрудник проверил комплектность и работоспособность, претензий не имеет.' : 'Комплектность проверяется при получении.'} Сотрудник обязуется бережно использовать оборудование и вернуть его при увольнении или замене.</p>` + SG([['Передал', x.giver], ['Принял', x.emp]]); }
    case 11: { const L = reqAssets(r); return H(title, no, today()) + L.map((z) => `<p class="b">${esc(z.inv)} — ${esc(aName(z))}</p>` + KV([['Тип оборудования', z.type || z.name], ['Производитель', z.vendor], z.model ? ['Модель', z.model] : null, ['Параметры', z.params], ['Серийный номер', z.sn], ['Состояние', z.cond], ['Принято на учёт', fd(z.acc)], ['Гарантия до', fd(z.war)], ['Статус', z.status], ['Пользователь', z.holder ? z.holder + (z.dept ? ', ' + z.dept : '') : '—']]) + `<table><tr><th>Дата</th><th>Событие</th><th>Детали</th></tr>${(z.hist || []).map((h) => `<tr><td>${fd(h.d)}</td><td>${esc(h.a)}</td><td>${esc(h.txt || h.why || '')}</td></tr>`).join('')}</table>`).join('') + P(x.note); }
    case 12: {
      const L = reqAssets(r), mv: [Asset, Move][] = [];
      for (const z of L) for (const h of z.hist || []) if (hasAct(h) && !mv.some(([, q]) => q.no === h.no && q.with)) mv.push([z, h]);
      return mv.length ? mv.map(([z, h]) => moveDoc(z, h)).join('<p style="page-break-before:always;margin:0;font-size:1pt">&nbsp;</p>') : H(title, '—', x.date) + '<p>Возвратов и списаний пока не было. Оформить их можно в карточке оборудования.</p>';
    }
  }
  return '';
}

const paren = (...x: (string | undefined)[]) => { const t = x.filter(Boolean).join(', '); return t ? ' (' + esc(t) + ')' : ''; };

/** Act for one movement of an asset (return, transfer, repair, write-off). */
export function moveDoc(a0: Asset, m: Move): string {
  const a = { ...priced(a0), inv: invAt(a0, m) };
  const f = m.from || {}, L = m.with ? m.with.map((i) => (i === a.id ? a : S.assets[i] && { ...S.assets[i], inv: invAt(S.assets[i], m) })).filter(Boolean) : [a];
  if (m.a === ISSUE) return H(MOVEDOC[ISSUE], m.no || a.inv, m.d) + `<p>${esc(org().name)} передаёт, а сотрудник ${esc(m.emp)}${paren(m.pos, m.dept)} принимает во временное пользование для выполнения служебных обязанностей следующее оборудование:</p>` + assetTable(L, false) + (m.state ? `<p><b>Техническое состояние:</b> ${esc(m.state)}</p>` : '') + (m.why ? `<p><b>Основание:</b> ${esc(m.why)}</p>` : '') + (m.com ? `<p><b>Присутствовали:</b> ${esc(m.com)}</p>` : '') + '<p>Сотрудник обязуется бережно использовать оборудование и вернуть его при увольнении или замене.</p>' + SG([['Передал (IT-отдел)', org().it], ['Принял', m.emp]]);
  let body = L.length > 1 ? `<p>Прежний пользователь: ${esc(f.holder) || 'склад'}${paren(f.pos, f.dept)}.</p>` + assetTable(L, false) : KV([['Инвентарный номер', a.inv], ['Тип оборудования', a.type || a.name], ['Производитель', a.vendor], a.model ? ['Модель', a.model] : null, ['Параметры', a.params], ['Серийный номер', a.sn], ['Состояние', a.cond], m.a === 'Списание' ? ['Балансовая стоимость', money(a.cost) + ' ' + (a.cur || org().cur)] : null, ['Принято на учёт', fd(a.acc)], ['Прежний пользователь', f.holder ? f.holder + (f.dept ? ', ' + f.dept : '') : 'склад']]);
  let sg: [string, string | undefined][];
  if (m.a === 'Передача другому сотруднику') { body += `<p>Оборудование передаётся сотруднику <b>${esc(m.emp)}</b>${paren(m.pos, m.dept)}.</p>`; sg = [['Сдал', f.holder || org().it], ['Принял', m.emp], ['IT-отдел', org().it]]; }
  else if (m.a === 'Возврат на склад') { body += '<p>Оборудование возвращено на склад IT-отдела.</p>'; sg = [['Сдал', f.holder], ['Принял (IT-отдел)', org().it]]; }
  else if (m.a === 'Передача в ремонт') { body += '<p>Оборудование передано в ремонт / сервисный центр.</p>'; sg = [['Передал (IT-отдел)', org().it], ['Принял (сервис)', '']]; }
  else if (m.a === 'Возврат из ремонта') { body += '<p>Оборудование принято из ремонта, работоспособность проверена.</p>'; sg = [['Сдал (сервис)', ''], ['Принял (IT-отдел)', org().it]]; }
  else if (m.a !== 'Списание') { body += `<p>${esc(m.a)}.</p>`; sg = [['IT-отдел', org().it]]; }
  else {
    body += '<p>Комиссия осмотрела оборудование и приняла решение о его списании с баланса и утилизации.</p>';
    sg = ([['Председатель комиссии', org().dir]] as [string, string][]).concat(String(m.com || '').split(/[,;\n]+/).filter((s) => s.trim()).map((s) => ['Член комиссии', s.trim()] as [string, string])).concat([['Бухгалтер', org().acc]]);
  }
  if (m.state) body += `<p><b>Техническое состояние:</b> ${esc(m.state)}</p>`;
  if (m.why) body += `<p><b>Причина:</b> ${esc(m.why)}</p>`;
  if (m.com && m.a !== 'Списание') body += `<p><b>Присутствовали:</b> ${esc(m.com)}</p>`;
  return H(MOVEDOC[m.a] || m.a, m.no || a.inv, m.d) + body + SG(sg);
}

const wordFile = (t: string, b: string) => `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${esc(t)}</title><style>@page{size:21cm 29.7cm;margin:2cm 1.5cm 2cm 2.5cm}${DOCCSS}</style></head><body>${b}</body></html>`;

export function download(name: string, data: BlobPart, mime: string) {
  try {
    const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }));
    const l = document.createElement('a'); l.href = u; l.download = name; document.body.append(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  } catch { toast('Скачивание недоступно, используйте «Копировать»'); }
}

/** Print straight from the browser, without going through Word. */
export function printDoc(html: string) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.append(f);
  const w = f.contentWindow!;
  w.document.open(); w.document.write(wordFile('', html)); w.document.close();
  w.addEventListener('afterprint', () => setTimeout(() => f.remove(), 500));
  // The logo has to be decoded first, otherwise it is missing on paper.
  Promise.all([...w.document.images].map((i) => i.decode().catch(() => {}))).then(() => setTimeout(() => { w.focus(); w.print(); }, 50));
}

export async function copyDoc(html: string) {
  const tmp = document.createElement('div'); tmp.innerHTML = html;
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([wordFile('', html.split('data:image/png;base64,' + LOGO_B64).join(new URL('logo.png', location.href.split('#')[0]).href))], { type: 'text/html' }), 'text/plain': new Blob([tmp.innerText], { type: 'text/plain' }) })]);
    toast('Скопировано, вставьте в Word');
  } catch {
    try { await navigator.clipboard.writeText(tmp.innerText); toast('Скопирован текст документа'); }
    catch { toast('Буфер обмена недоступен'); }
  }
}

/** An editable Word file. */
export function wordBlob(html: string): Blob {
  if (!window.htmlDocx) throw new Error('no html-docx');
  return window.htmlDocx.asBlob(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${DOCCSS}</style></head><body>${html}</body></html>`, { margins: { top: 1134, right: 850, bottom: 1134, left: 1417 } });
}

/** Save the document as an editable Word file (.docx; .doc as a fallback). */
export function saveDoc(t: string, no: string, html: string) {
  const base = safeName(t + ' ' + no);
  try {
    return download(base + '.docx', wordBlob(html), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  } catch { /* fall back to .doc */ }
  return download(base + '.doc', '\ufeff' + wordFile(t, html), 'application/msword');
}
