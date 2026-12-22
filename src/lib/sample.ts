// Training example: four requests at different stages. Marked sample, kept out of reports.
import { S, emit, put } from './store';
import { d, finish, nextNo, prefill, total } from './logic';
import { addDays, today, uid } from './util';
import { SPEC, ST, type Req, type StageData } from './model';

export function loadSample() {
  const y = new Date().getFullYear(), t = today(), base = nextNo();
  const people = [
    { emp: 'Каримова Нигора', pos: 'Бухгалтер', dept: 'Бухгалтерия', head: 'Рахимов Ш.', kind: 'Новый сотрудник', need: ['Ноутбук', 'Монитор', 'Клавиатура и мышь'], why: 'Выход нового сотрудника по штатному расписанию', to: 2 },
    { emp: 'Юсупов Тимур', pos: 'Менеджер по продажам', dept: 'Отдел продаж', head: 'Алиев Б.', kind: 'Замена устаревшего', need: ['Ноутбук', 'Гарнитура'], why: 'Текущему ноутбуку 6 лет, не тянет CRM и видеозвонки', to: 4 },
    { emp: 'Ахмедов Рустам', pos: 'Системный инженер', dept: 'IT-отдел', head: 'Назаров Д.', kind: 'Новый сотрудник', need: ['Ноутбук', 'Монитор', 'Док-станция'], why: 'Расширение штата дежурной смены ЦОД', to: 9 },
    { emp: 'Ли Анна', pos: 'Финансовый аналитик', dept: 'Финансовый отдел', head: 'Ким В.', kind: 'Расширение функций', need: ['Ноутбук', 'Монитор'], why: 'Работа с большими моделями в Excel и BI', to: 11, back: 700 },
  ];
  const sups = ['ООО «ТехноМаркет»', 'ООО «Компьютер Сервис»', 'ООО «Офис Системс»'];
  let sn = 48120;
  people.forEach((p, i) => {
    const start = addDays(t, -(p.back || 4 + i * 9));
    const r: Req = { id: uid(), no: base + i, year: y, created: start, stage: 1, status: 'В работе', d: {}, done: {}, log: [], sample: true };
    S.reqs[r.id] = r;
    r.d[1] = Object.assign(prefill(r, 1), { date: start, due: addDays(start, p.back ? 20 : 21), dept: p.dept, head: p.head, emp: p.emp, pos: p.pos, kind: p.kind, need: p.need, why: p.why });
    for (let n = 1; n < p.to; n++) {
      const x: StageData = n === 1 ? r.d[1] : prefill(r, n);
      const dt = addDays(start, Math.round(n * (p.back ? 1.5 : 1.2))); x.date = dt;
      if (n === 2) Object.assign(x, { mgD: 'Согласовано', fn: 'Турсунов А.', fnD: 'Согласовано', budget: 'Офисная техника, ' + y });
      if (n === 3) for (const i of x.items) i.price = String(SPEC[i.name][1]);
      if (n === 4) { const tot = total(d(r, 3).items); x.offers = sups.map((s, k) => ({ sup: s, sum: String(Math.round(tot * [1, 0.96, 1.05][k])), days: String([7, 12, 5][k]), war: String([12, 24, 12][k]), note: ['', 'Склад в городе', 'Без НДС'][k] })); x.pick = sups[1]; x.reason = 'Минимальная цена и гарантия 24 месяца'; }
      if (n === 5) { x.dec = 'Согласовано'; x.boss = x.boss || 'Директор'; }
      if (n === 6) { x.dno = 'П-' + (140 + i) + '/' + y; x.ddate = dt; }
      if (n === 7) { x.waybill = 'УПД № ' + (3300 + i * 7); x.accOk = true; x.units = x.units.map((u: StageData) => Object.assign(u, { sn: 'SN' + sn++ + 'K' })); }
      if (n === 9) { x.host = 'WS-' + p.emp.split(' ')[0].toUpperCase().slice(0, 6); x.login = p.emp.split(' ')[0].toLowerCase(); x.chk = (ST[8].f[2][3] as string[]).slice(0, 8); }
      if (n === 10) x.ok = true;
      for (const a of finish(r, n, x)) S.assets[a.id] = a;
    }
  });
  for (const r of Object.values(S.reqs)) if (r.sample) put('requests', r.id, r);
  for (const a of Object.values(S.assets)) if (a.sample) put('assets', a.id, a);
  emit();
}
