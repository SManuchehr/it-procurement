// Excel list of all equipment with the person it is assigned to: one unit per row, ready for filters.
import { tableXlsx, type Col } from './xlsx';
import { isHeld, personByName } from './logic';
import { OFF, type Asset } from './model';

const COLS: Col[] = [['№', 6, 'num'], ['Сотрудник', 34], ['Должность', 32], ['Подразделение', 30], ['Инв. номер', 14], ['Тип', 18], ['Производитель', 16], ['Модель', 30], ['Параметры', 44], ['Серийный номер', 22], ['Состояние', 12], ['Статус', 16], ['С какой даты', 14, 'date']];
export const NOBODY = 'Не закреплено';

/** Assigned units by name, then the ones nobody holds; written-off and sample units are left out. */
export function holdRows(all: Asset[]): string[][] {
  const C = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' });
  return all.filter((a) => !a.sample && a.status !== OFF).sort((a, b) => Number(isHeld(b)) - Number(isHeld(a)) || (isHeld(a) ? C.compare(a.holder, b.holder) : 0) || C.compare(a.inv, b.inv))
    .map((a, i) => {
      const h = isHeld(a), p = h ? personByName(a.holder) : undefined;
      return [String(i + 1), h ? a.holder : NOBODY, h ? a.pos || p?.pos || '' : '', h ? a.dept || p?.dept || '' : '', a.inv, a.type || a.name || '', a.vendor || '', a.model || '', a.params || '', a.sn || '', a.cond || '', a.status, h ? a.since || '' : ''];
    });
}

export const holdXlsx = (all: Asset[]) => tableXlsx('Оборудование', COLS, holdRows(all));
