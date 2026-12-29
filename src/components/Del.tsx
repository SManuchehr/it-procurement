// The one way to delete anything: a button only the superadministrator sees, a reason, and the trash.
import type { ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { act } from '../lib/store';
import type { T } from '../lib/db';
import { can } from '../lib/roles';
import { stopDelete, toTrash, WHAT } from '../lib/trash';
import { sure } from './Sure';
import { btn, cx } from '../ui';

const KEEP = 'Запись уйдёт в корзину вместе со всеми данными и связями. Оттуда её можно вернуть.';
export const mayDelete = () => can('req.delete');
/** Ask for the reason and run any deletion. True when it was done. */
export async function askDelete(x: { title: string; name: string; text?: string; stop?: string; run: (t: T, why: string) => Promise<unknown>; done?: string }) {
  if (x.stop) { await sure({ title: 'Удалить нельзя', text: x.stop + '.', rows: [['Запись', x.name]], ok: 'Понятно', info: true }, async () => true); return false; }
  return (await sure({ title: x.title, text: x.text || KEEP, rows: [['Запись', x.name]], why: 'Причина удаления', bad: true, ok: 'Удалить в корзину' }, (why) => act(async (t) => { await x.run(t, why); return true; }, x.done || 'Перенесено в корзину'))) === true;
}
type Whole = Parameters<typeof toTrash>[1];
export function Del({ col, id, o, name, text, children, icon, onDone, className }: { col: Whole; id: string; /** The record as it is now, to see at once why it cannot be deleted. */ o: any; name: string; text?: string; children?: ReactNode; icon?: boolean; onDone?: () => void; className?: string }) {
  if (!mayDelete()) return null;
  const go = async (e: { stopPropagation(): void }) => { e.stopPropagation(); if (await askDelete({ title: WHAT[col] + ': удалить?', name, text, stop: stopDelete(col, id, o), run: (t, why) => toTrash(t, col, id, why) })) onDone?.(); };
  return <button type="button" className={cx(icon ? 'min-h-9 min-w-9 border-transparent bg-transparent px-2 text-mute hover:bg-badbg hover:text-bad' : className ?? btn.warn)} aria-label={'Удалить: ' + name} title="Удалить в корзину" onClick={go}><Trash2 size={16} />{!icon && (children || 'Удалить')}</button>;
}
