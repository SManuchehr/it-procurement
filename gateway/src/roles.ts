// What an account of the application becomes after a look into Active Directory. Pure decisions, no network: the same for sign-in and for synchronisation.
import type { AdUser } from './ad.ts';
import type { Config } from './config.ts';

/** Record roles/{mail}. off: access is closed by AD, was: the role to give back. pin: the role was chosen by a person and groups do not change it. */
export interface Acc { role: string; dept: string; name: string; by?: string; at?: string; pin?: boolean; off?: string; was?: string; ad?: { guid: string; login: string; title: string; empId: string; manager: string; dept: string; groups: string[]; last?: string } }
export const BASE = ['admin', 'sysadmin', 'head', 'editor', 'it', 'store', 'fin', 'buyer', 'emp', 'viewer', 'hr'];
export type Rights = Map<string, string[]>;
/** Roles that hand out access themselves. */
export const strong = (r: string, R: Rights) => r === 'admin' || (R.has(r) ? R.get(r)!.includes('access') : r === 'sysadmin');
const NO: Record<string, string> = { disabled: 'учётная запись AD отключена', locked: 'учётная запись AD заблокирована', expired: 'срок учётной записи AD истёк' };
export const offText = (u: AdUser | undefined, groups: string[]) => (!u ? 'нет в Active Directory' : u.off ? NO[u.off] : !groups.length ? 'не входит в разрешённые группы AD' : '');

export interface Next { acc?: Acc; refuse?: string; note?: string }
/** was: the record there is now; groups: in the order of the settings. */
export function next(was: Acc | undefined, u: AdUser | undefined, groups: string[], c: Config, R: Rights): Next {
  if (was?.role === 'admin') return { refuse: 'суперадминистратор входит только через Google или почту' };
  if (was?.ad && u && was.ad.guid !== u.guid) return { refuse: 'эта почта уже связана с другой учётной записью AD' };
  // Being locked is a matter of minutes: it stops a sign-in, but it does not take the role away.
  const gone = offText(u?.off === 'locked' ? { ...u, off: '' } : u, groups);
  if (gone) return was?.ad ? { acc: { ...was, role: '', was: was.role || was.was || '', off: gone } } : { refuse: gone };
  const role = c.map.find((m) => m.group === groups[0])!.role;
  if (was && !was.ad && strong(was.role, R) && !strong(role, R)) return { refuse: 'у этой почты уже есть роль администратора, а группа AD её не даёт' };
  // A role given by hand before AD stays, and so does one chosen by hand later.
  const pin = was ? (was.ad ? !!was.pin : !!was.role) : false, back = was?.role || was?.was || '';
  if (pin && !was!.role && strong(back, R)) return { refuse: 'роль администратора после отключения возвращает суперадминистратор', note: 'роль администратора после отключения возвращает суперадминистратор' };
  const acc: Acc = { role: pin ? back : role, name: u!.name || was?.name || '', dept: u!.dept || was?.dept || '', ad: { guid: u!.guid, login: u!.login, title: u!.title, empId: u!.empId, manager: u!.manager, dept: u!.dept, groups, ...(was?.ad?.last ? { last: was.ad.last } : {}) } };
  // The department decides what a head sees, so one set by hand with the role is not replaced.
  if (pin) { acc.pin = true; if (was!.dept) acc.dept = was!.dept; }
  return { acc };
}
const flat = (a?: Acc) => { if (!a) return ''; const { by, at, ad, ...x } = a, { last, ...z } = ad || ({} as any); return JSON.stringify([x.role, x.dept, x.name, !!x.pin, x.off || '', x.was || '', Object.entries(z).sort()]); };
export const same = (a?: Acc, b?: Acc) => flat(a) === flat(b);
