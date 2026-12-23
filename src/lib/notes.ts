// Notes to an offer in plain words ("монитор 27 заменить на 32, без гарнитуры") applied to the set of the grade.
// The form shows the result while typing, and what was not understood goes to NavTech as text: nothing is lost.
import { S } from './store';
import { newLine } from './ops';
import { gradeOf, parseSpec } from './grades';
import type { Line } from './model';

export interface Plan { lines: Line[]; done: string[]; rest: string[] }

const STEMS: [RegExp, string][] = [
  [/ноутбук[а-я]*|ноут(?![а-я])|лэптоп[а-я]*/g, 'Ноутбук'], [/системн[а-я]* блок[а-я]*|системник[а-я]*|стационарн[а-я]* компьютер[а-я]*/g, 'Системный блок'], [/моноблок[а-я]*/g, 'Моноблок'],
  [/монитор[а-я]*|экран[а-я]*/g, 'Монитор'], [/док[- ]?станци[а-я]*/g, 'Док-станция'], [/гарнитур[а-я]*|наушник[а-я]*/g, 'Гарнитура'], [/клавиатур[а-я]*|мыш[а-я]*/g, 'Клавиатура и мышь'],
  [/телефон[а-я]*|смартфон[а-я]*/g, 'Телефон'], [/принтер[а-я]*/g, 'Принтер'], [/мфу/g, 'МФУ'],
];
const PC = ['Ноутбук', 'Системный блок', 'Моноблок'];
const NOT = /не нуж[а-я]*|не надо|не требу[а-я]*|убрать|уберите|исключить|не выдавать/, BAD = /не подход[а-я]*|не устра[а-я]*|маловат[а-я]*|мал(?![а-я])/, WANT = /нуж[а-я]*|добав[а-я]*|дополнит[а-я]*|плюс|требу[а-я]*|выда[а-я]*|необходим[а-я]*|еще|втор[а-я]*|замен[а-я]*|вместо/;
const low = (t: string) => t.toLowerCase().replace(/ё/g, 'е').replace(/[«»]/g, '').replace(/\s+/g, ' ').trim();

interface Hit { type: string; at: number; end: number }
function typesIn(c: string): Hit[] {
  const all = STEMS.slice(); for (const t of S.dict.types || []) if (!STEMS.some(([, n]) => n === t) && t.length > 4 && !/другое/i.test(t)) all.push([new RegExp(low(t).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').slice(0, Math.max(4, t.length - 1)) + '[а-я]*', 'g'), t]);
  const L = all.flatMap(([re, type]) => [...c.matchAll(re)].map((m) => ({ type, at: m.index!, end: m.index! + m[0].length }))).sort((a, b) => a.at - b.at);
  return L.filter((h, i) => !i || h.at >= L[i - 1].end);
}

interface Want { inch?: number; ram?: number; ssd?: number; cpu?: number }
/** What a piece of text asks of this type of equipment. Figures named as unsuitable ("вместо 27", "27 не подходит") are left out. */
function wants(text: string, type: string): Want {
  const t = text.replace(/вместо\s+(?:[а-я-]+\s+){0,2}\d+(?:[.,]\d+)?/g, ' ').replace(/(\d),(\d)/g, '$1.$2'), w: Want = {};
  const no = Math.max(t.search(NOT), t.search(BAD)), after = (re: RegExp) => { const L = [...t.matchAll(re)].filter((m) => !no || no < 0 || m.index! > no); return L.length ? Number(L[L.length - 1][1]) : 0; };
  if (type === 'Монитор') { const n = after(/(\d{2}(?:\.\d)?)(?!\d)(?!\s*(?:шт|гц|гб|тб|мес|%|0))/g); if (n >= 17 && n <= 57) w.inch = n; return w; }
  if (!PC.includes(type)) return w;
  const gb = after(/(\d{1,3})\s*(?:гб|gb)(?!\s*(?:ssd|диск|накоп))/g), ram = after(/(?:озу|ram|памят[а-я]*|оператив[а-я]*)\D{0,12}(\d{1,3})(?!\d)/g); if (ram >= 4 && ram <= 128) w.ram = ram; else if (gb >= 4 && gb <= 128) w.ram = gb;
  const tb = after(/(\d(?:\.\d)?)\s*(?:тб|tb)/g), ssd = after(/(\d{3,4})\s*(?:гб|gb)/g); if (tb) w.ssd = tb * 1000; else if (ssd >= 200) w.ssd = ssd;
  const cpu = after(/(?:\bi|core i?|ryzen|ultra)\s?([3579])(?!\d)/g); if (cpu) w.cpu = cpu;
  const inch = after(/(\d{2}(?:\.\d)?)\s*-?(?:″|"|''|дюйм)/g); if (inch >= 11 && inch <= 34) w.inch = inch;
  return w;
}
const size = (n: number) => (n >= 1000 ? n / 1000 + ' ТБ' : n + ' ГБ');
/** Put the figures into the position; returns what changed, in words. */
function set(l: Line, w: Want): string[] {
  const was = parseSpec(l.spec), out: string[] = [], min = { ...(l.min || {}) }; let s = l.spec;
  const put = (re: RegExp, v: string) => { s = re.test(s) ? s.replace(re, v) : [v, s].filter(Boolean).join(', '); };
  if (w.inch && w.inch !== was.inch) { put(/\d{2}(?:,\d)?(?:–\d{2}(?:,\d)?)?″/, String(w.inch).replace('.', ',') + '″'); min.inch = w.inch - 0.5; out.push('экран ' + w.inch + '″' + (was.inch ? ' вместо ' + was.inch + '″' : '')); }
  if (w.ram && w.ram !== was.ram) { put(/\d+ ГБ ОЗУ/, w.ram + ' ГБ ОЗУ'); min.ram = w.ram; out.push('ОЗУ ' + w.ram + ' ГБ' + (was.ram ? ' вместо ' + was.ram + ' ГБ' : '')); }
  if (w.ssd && w.ssd !== was.ssd) { put(/SSD \d+ (?:ГБ|ТБ)/, 'SSD ' + size(w.ssd)); min.ssd = w.ssd; out.push('SSD ' + size(w.ssd) + (was.ssd ? ' вместо ' + size(was.ssd) : '')); }
  if (w.cpu && w.cpu !== was.cpu) { s = /Core i\d/.test(s) ? s.replace(/(Core i|Ultra |Ryzen )\d/g, '$1' + w.cpu) : ['Core i' + w.cpu + ' / Ryzen ' + w.cpu, s].filter(Boolean).join(', '); min.cpu = w.cpu; out.push('процессор класса ' + w.cpu + (was.cpu ? ' вместо ' + was.cpu : '')); }
  if (out.length) { l.spec = s; l.min = min; /* the guide price was for another configuration */ delete l.price; delete l.cur; l.note = [l.note, out.join(', ')].filter(Boolean).join(', '); }
  return out;
}

const fromGrade = (type: string, id?: string): Line => { const i = gradeOf(id)?.items.find((z) => z.type === type) || S.grades.flatMap((g) => g.items).find((z) => z.type === type); return newLine({ type, spec: i?.spec || '', min: i?.min || {}, price: i?.price, cur: i?.cur }); };

/** The whole set of the grade with the notes taken into account. */
export function planFor(gradeId: string | undefined, note: string): Plan {
  const L: (Line & { off?: boolean })[] = (gradeOf(gradeId)?.items || []).map((i) => newLine({ type: i.type, spec: i.spec, min: i.min, price: i.price, cur: i.cur })), done: string[] = [], rest: { c: string; type: string }[] = [];
  const have = (t: string) => L.filter((l) => l.type === t && !l.off), say = (t: string, x: string) => done.push(t + ': ' + x), mark = (t: string, x: string) => { const l = newLineOf(t); l.note = x; L.push(l); return l; }, newLineOf = (t: string) => fromGrade(t, gradeId);
  const clauses = low(note).replace(/ (без |но |а также |также )/g, '; $1').split(/[;\n!?]|\.(?!\d)|,(?!\d)/).map((c) => c.trim()).filter(Boolean);
  let ctx = '';
  for (const c of clauses) {
    const H = typesIn(c), kinds = [...new Set(H.map((h) => h.type))]; let hit = false;
    const solved = (t: string) => { hit = true; for (let i = rest.length - 1; i >= 0; i--) if (rest[i].type === t) rest.splice(i, 1); };
    // One type of equipment instead of another.
    const inst = c.search(/вместо/), chg = c.search(/замен|поменя/);
    if (kinds.length === 2 && (inst >= 0 || chg >= 0)) {
      const from = inst >= 0 ? H.find((h) => h.at > inst)?.type : H[0].type, to = kinds.find((k) => k !== from);
      const l = from && have(from)[0];
      if (l && to) { const n = newLineOf(to); n.note = 'вместо: ' + from!.toLowerCase(); set(n, wants(c, to)); L[L.indexOf(l)] = n; say(to, 'вместо «' + from + '»'); solved(to); ctx = to; continue; }
    }
    // Not needed at all; "27 не нужен, нужен 32" is brought back by the figure that follows.
    const no = /^без /.test(c) ? 0 : c.search(NOT), figure = kinds.length === 1 && Object.keys(wants(c, kinds[0])).length > 0;
    if (no >= 0 && kinds.length && !figure) { for (const t of kinds) { const X = have(t); for (const l of X) l.off = true; if (X.length) { say(t, 'не нужно'); solved(t); } } ctx = kinds[kinds.length - 1]; if (!hit) hit = true; continue; }
    const pieces: [string, string][] = H.length > 1 && kinds.length > 1 ? H.map((h, i) => [h.type, c.slice(i ? h.at : 0, H[i + 1]?.at ?? c.length)]) : [[kinds[0] || '', c]];
    for (const [named, text] of pieces) {
      let t = named;
      if (!t) { const pc = L.find((l) => PC.includes(l.type) && !l.off)?.type || 'Ноутбук', w = wants(text, pc); t = w.ram || w.ssd || w.cpu ? (PC.includes(ctx) ? ctx : pc) : ctx || (/дюйм|″|"/.test(text) ? 'Монитор' : ''); if (!t) continue; }
      const w = wants(text.replace(/(^| )[2-4](?=(?:-?х)? (?:[а-я]+ )?монитор)/, ' '), t), many = t === 'Монитор' && /(^| )(два|двух|2|2-?х) (?:[а-я]+ )?монитор/.test(text) ? 2 : t === 'Монитор' && /(^| )(три|трех|3) (?:[а-я]+ )?монитор/.test(text) ? 3 : 0, more = /втор(ой|ого|ая|ую)|еще один|еще одну|дополнительн/.test(text) && !!named;
      if (!have(t).length) {
        const gone = L.filter((l) => l.type === t && l.off);
        if (gone.length && Object.keys(w).length) { gone.forEach((l) => { l.off = false; }); const i = done.lastIndexOf(t + ': не нужно'); if (i >= 0) done.splice(i, 1); }
        else if (named && !gone.length && !BAD.test(text) && (WANT.test(text) || text.split(' ').length <= 5)) { mark(t, 'по примечанию'); say(t, 'добавлено'); solved(t); }
      } else if (more) { const l = mark(t, 'дополнительно'); set(l, w); say(t, 'ещё одна единица' + (w.inch ? ', ' + w.inch + '″' : '')); solved(t); ctx = t; continue; }
      if (have(t).length) {
        const X = have(t).map((l) => set(l, w)).filter((x) => x.length); if (X.length) { say(t, X[0].join(', ')); solved(t); } else if (Object.values(w).length) solved(t);
        if (many > have(t).length) { while (many > have(t).length) { const b = have(t)[0], n = newLine({ type: b.type, spec: b.spec, min: b.min, price: b.price, cur: b.cur, note: [b.note, 'всего ' + many].filter(Boolean).join(', ') }); L.splice(L.indexOf(b) + 1, 0, n); } say(t, 'количество ' + many); solved(t); }
      }
      ctx = t;
    }
    // "Подходит по грейду 2" repeats the grade that is already chosen.
    const said = !kinds.length && c.match(/подход[а-я]*.*грейд[а-я]*\s*g?(\d)|грейд[а-я]*\s*g?(\d).*подход/);
    if (!hit && !(said && !/не подход/.test(c) && gradeId === 'G' + (said[1] || said[2]))) rest.push({ c, type: kinds[0] || '' });
  }
  return { lines: L.filter((l) => !l.off).map(({ off: _o, ...l }) => l), done, rest: rest.map((x) => x.c) };
}
