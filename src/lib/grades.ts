// Equipment grades: which level suits a position, and whether a unit from stock meets it.
import { S } from './store';
import { norm, uid } from './util';
import type { Asset, Person } from './model';

/** Minimum figures that can be compared with the text of the parameters; 0 means "any". */
export interface Min { ram?: number; ssd?: number; cpu?: number; inch?: number }
export interface GradeItem { id: string; type: string; spec: string; min: Min; alt?: string; price?: number; cur?: string; life?: number; extra?: boolean }
export interface Grade { id: string; name: string; note?: string; pos: string[]; dept: string[]; dir: string[]; needs: string[]; items: GradeItem[] }

const gi = (type: string, spec: string, min: Min = {}, extra = false): GradeItem => ({ id: uid(), type, spec, min, life: extra ? 36 : 48, ...(extra ? { extra: true } : {}) });
/** A starting point to be edited: prices are left empty on purpose, they are taken from recent purchases. */
export const grades0 = (): Grade[] => [
  { id: 'G1', name: 'Базовый', note: 'Работа в браузере и с документами', pos: [], dept: [], dir: [], needs: [], items: [gi('Ноутбук', 'Core i3 / Ryzen 3, 8 ГБ ОЗУ, SSD 256 ГБ, 14–15,6″', { cpu: 3, ram: 8, ssd: 256 }), gi('Клавиатура и мышь', 'Комплект, русская раскладка', {}, true)] },
  { id: 'G2', name: 'Офисный', note: 'Офисные программы, CRM, видеозвонки', pos: [], dept: [], dir: [], needs: [], items: [gi('Ноутбук', 'Core i5 / Core Ultra 5 / Ryzen 5, 16 ГБ ОЗУ, SSD 512 ГБ, 14–15,6″ IPS', { cpu: 5, ram: 16, ssd: 512 }), gi('Монитор', '24″ IPS, Full HD', { inch: 23.5 }), gi('Клавиатура и мышь', 'Комплект, русская раскладка', {}, true), gi('Гарнитура', 'USB, шумоподавление', {}, true)] },
  { id: 'G3', name: 'Специалист', note: 'Аналитика, бухгалтерия, инженерная поддержка', pos: [], dept: [], dir: [], needs: [], items: [gi('Ноутбук', 'Core i7 / Core Ultra 7 / Ryzen 7, 16 ГБ ОЗУ, SSD 512 ГБ, 14–16″ IPS', { cpu: 7, ram: 16, ssd: 512 }), gi('Монитор', '27″ IPS, QHD', { inch: 26.5 }), gi('Док-станция', 'USB-C, 2 монитора, Ethernet, PD 90 Вт', {}, true), gi('Клавиатура и мышь', 'Комплект, русская раскладка', {}, true)] },
  { id: 'G4', name: 'Разработка и проектирование', note: 'Сборка, виртуальные машины, графика', pos: [], dept: [], dir: [], needs: [], items: [gi('Ноутбук', 'Core i7 / Core Ultra 7 / Ryzen 7, 32 ГБ ОЗУ, SSD 1 ТБ, 16″', { cpu: 7, ram: 32, ssd: 1000 }), gi('Монитор', '27″ IPS, QHD', { inch: 26.5 }), gi('Док-станция', 'USB-C, 2 монитора, Ethernet, PD 100 Вт', {}, true), gi('Клавиатура и мышь', 'Комплект, русская раскладка', {}, true)] },
  { id: 'G5', name: 'Руководство и особые задачи', note: 'Мобильность, ИИ и большие данные', pos: [], dept: [], dir: [], needs: [], items: [gi('Ноутбук', 'Core i9 / Core Ultra 9 / Ryzen 9, 32 ГБ ОЗУ, SSD 1 ТБ, OLED', { cpu: 9, ram: 32, ssd: 1000 }), gi('Монитор', '27″ IPS, 4K', { inch: 26.5 }), gi('Док-станция', 'Thunderbolt, 2 монитора, PD 100 Вт', {}, true)] },
];
/** What a processor class means in shops: the same digit in every family. */
export const cpuName = (n: number) => (n === 3 ? 'Core i3 / Core 3 / Ryzen 3' : `Core i${n} / Core Ultra ${n} / Ryzen ${n}`);
export const gradeOf = (id?: string) => S.grades.find((g) => g.id === id);

/** Best grade for the person: every criterion filled in for a grade has to match; more matches win. */
export function suggest(x: { pos?: string; dept?: string; dir?: string; extra?: string }): { g: Grade; why: string } | null {
  // A grade bound to the position decides at once.
  const own = x.pos ? gradeOf(S.posGrade[norm(x.pos)]) : undefined; if (own) return { g: own, why: 'привязан к должности «' + x.pos + '»' };
  const hit = (L: string[], v?: string) => L.find((z) => v && (norm(v) === norm(z) || norm(v).includes(norm(z))));
  let best: { g: Grade; why: string } | null = null, top = 0;
  for (const g of S.grades) {
    let n = 0; const why: string[] = [];
    let miss = false;
    for (const [L, v, w, l] of [[g.pos, x.pos, 4, 'должность'], [g.dir, x.dir, 3, 'направление'], [g.needs, x.extra, 3, 'требования'], [g.dept, x.dept, 2, 'подразделение']] as [string[], string, number, string][]) {
      if (!L?.length) continue;
      const h = hit(L, v); if (h) { n += w; why.push(l + ': ' + h); } else miss = true;
    }
    if (!miss && n > top) { top = n; best = { g, why: why.join(', ') }; }
  }
  return best;
}

export interface Spec { ram: number; ssd: number; cpu: number; inch: number }
/** Figures from free text such as "CPU Ultra 7 256V/16GB/1TB/FHD+/16″". */
export function parseSpec(t?: string): Spec {
  const s = norm(t).replace(/,(\d)/g, '.$1').replace(/тб/g, 'tb').replace(/гб/g, 'gb');
  const gb = [...s.matchAll(/(\d+(?:\.\d+)?)\s*(tb|gb)/g)].map((m) => ({ v: Number(m[1]) * (m[2] === 'tb' ? 1000 : 1), at: m.index! }));
  const small = gb.filter((z) => z.v <= 96), big = gb.filter((z) => z.v >= 120);
  const cpu = s.match(/\bi\s?([3579])\b|\bi([3579])-|ultra\s*x?([3579])\b|ryzen\s*(?:ai\s*)?([3579])\b|core\s*([3579])\b|\bu([3579])[- ]\d{3}/);
  const inch = s.match(/(\d{2}(?:\.\d+)?)\s*(?:″|"|''|дюйм|inch)/);
  return { ram: small[0]?.v || 0, ssd: big[0]?.v || 0, cpu: Number(cpu?.slice(1).find(Boolean)) || 0, inch: Number(inch?.[1]) || 0 };
}
/** Types that count as the same need: "МФУ / принтер" is met by either. */
export const suits = (need: string, a: Partial<Asset>) => { const t = norm(a.type || a.name); return norm(need).split(' / ').some((n) => t === n || t.startsWith(n)); };
const NAMES: [keyof Spec, string, string][] = [['ram', 'ОЗУ', ' ГБ'], ['ssd', 'SSD', ' ГБ'], ['cpu', 'класс процессора', ''], ['inch', 'экран', '″']];
/** ok: meets the minimum; low: what is below it; ask: what the card does not say. */
export function fit(it: { type: string; min?: Min }, a: Partial<Asset>): { type: boolean; ok: boolean; low: string[]; ask: string[] } {
  const low: string[] = [], ask: string[] = [], p = parseSpec([a.model, a.params].filter(Boolean).join(' '));
  for (const [k, l, u] of NAMES) {
    const m = it.min?.[k] || 0; if (!m) continue;
    // 512 and 500, 1000 and 1024 are the same size to a buyer.
    if (!p[k]) ask.push(l); else if (p[k] < m * (k === 'ssd' ? 0.9 : 1)) low.push(l + ' ' + p[k] + u + ' вместо ' + m + u);
  }
  const type = suits(it.type, a);
  return { type, ok: type && !low.length, low, ask };
}
export const personGrade = (p?: Person) => (p ? suggest({ pos: p.pos, dept: p.dept, dir: p.dir })?.g : undefined);
