// The work of the gateway: signing in, synchronisation, checks for the administrator.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { Ad, AdError, explain } from './ad.ts';
import { Bad, change, changed, shown, type Config, type Vault } from './config.ts';
import { Fire } from './fire.ts';
import { BASE, next, offText, same, strong } from './roles.ts';

/** Wrong tries within a quarter of an hour. The limit for a person is below the usual lockout threshold of a domain, so nobody can lock a colleague from here. */
export class Limit {
  private m = new Map<string, { n: number; at: number }>(); private max: number; private ms: number;
  constructor(max: number, ms = 15 * 60000) { this.max = max; this.ms = ms; }
  private get(k: string) { const x = this.m.get(k); if (x && Date.now() - x.at > this.ms) { this.m.delete(k); return undefined; } return x; }
  full(k: string) { return (this.get(k)?.n || 0) >= this.max; }
  /** Counts a try before the answer is known, so that many at once do not slip through. True when this one filled the limit. */
  hit(k: string) { const x = this.get(k) || { n: 0, at: Date.now() }; x.n++; if (this.m.size > 20000) this.m.clear(); this.m.set(k, x); return x.n === this.max; }
  /** Takes back one counted try: it turned out right. */
  back(k: string) { const x = this.get(k); if (x && --x.n <= 0) this.m.delete(k); }
  clear(k: string) { this.m.delete(k); }
}
export class Refuse extends Error { status: number; constructor(status: number, m: string) { super(m); this.status = status; } }
const WRONG = 'Не удалось войти. Проверьте логин и пароль. Если не получается, обратитесь к администратору', LATE = 'Слишком много попыток. Подождите 15 минут', NOAD = 'Вход по корпоративному логину сейчас недоступен. Попробуйте позже или обратитесь к администратору';

export interface SyncResult { at: string; ok: boolean; by: string; found: number; linked: number; changed: number; closed: number; txt: string; warn: string[]; hold?: string[] }
interface State { sess: Record<string, number>; last?: SyncResult; errors: { at: string; txt: string }[] }

export class Gate {
  cfg: Config; private vault: Vault; private fire: Fire; private file: string; private st: State = { sess: {}, errors: [] };
  private ip = new Limit(20); private who = new Limit(5); private busy = false;
  constructor(vault: Vault, fire: Fire, stateFile: string) {
    this.vault = vault; this.fire = fire; this.file = stateFile; this.cfg = vault.load();
    if (existsSync(stateFile)) try { this.st = { ...this.st, ...JSON.parse(readFileSync(stateFile, 'utf8')) }; } catch { /* starts with an empty state */ }
  }
  private keep() { writeFileSync(this.file + '.new', JSON.stringify(this.st), { mode: 0o600 }); renameSync(this.file + '.new', this.file); }
  private trouble(e: any) { const x = e instanceof AdError ? e.message + (e.detail ? ' (' + e.detail + ')' : '') : String(e?.message || e), last = this.st.errors[0]; if (last?.txt === x) last.at = new Date().toISOString(); else this.st.errors = [{ at: new Date().toISOString(), txt: x }, ...this.st.errors].slice(0, 20); this.keep(); return x; }

  async login(login: string, pw: string, ip: string): Promise<{ token: string }> {
    const c = this.cfg, t = login.trim().slice(0, 128);
    if (!c.on) throw new Refuse(503, 'Вход по корпоративному логину выключен');
    if (!t || !pw || pw.length > 256) throw new Refuse(401, WRONG);
    if (this.ip.full(ip)) throw new Refuse(429, LATE);
    if (this.ip.hit(ip)) await this.fire.log({ kind: 'login', ok: false, ip, why: 'слишком много попыток с этого адреса, пауза 15 минут' });
    const ad = new Ad(c), no = async (why: string, x: { login: string; mail?: string }, status = 401, say = WRONG) => { await this.fire.log({ kind: 'login', ok: false, ip, why, ...x }); return new Refuse(status, say); };
    try {
      const u = await ad.run((s) => s.byLogin(t));
      // People type passwords into the wrong field, so an unknown login is not written down in full.
      if (!u) throw await no('нет такого логина в AD', { login: t.slice(0, 2) + '***' });
      const id = { login: u.login, mail: u.mail };
      if (this.who.full(u.guid)) throw new Refuse(429, LATE);
      if (this.who.hit(u.guid)) await no('слишком много попыток для этого логина, пауза 15 минут', id);
      const p = await ad.check(u.dn, pw); if (!p.ok) throw await no(p.why, id);
      this.who.clear(u.guid); this.ip.back(ip);
      if (u.off) throw await no(offText(u, ['-']), id);
      if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(u.mail)) throw await no('в AD не заполнена почта', id, 403, 'В вашей учётной записи не указана почта. Обратитесь к администратору');
      const groups = await ad.run((s) => s.groupsOf(u)), R = await this.fire.rights();
      const r = await this.fire.change(u.mail, (was) => {
        const n = next(was, u, groups, c, R); if (n.acc?.ad && !n.acc.off) n.acc.ad.last = new Date().toISOString();
        return { acc: n.acc, out: { why: n.refuse || n.acc?.off || '', from: was?.role || '', to: n.acc?.role || '', fresh: !was } };
      });
      if (r.why) throw await no(r.why, id, 403, 'У вас нет доступа к этому приложению. Обратитесь к администратору');
      if (r.from !== r.to) await this.fire.log({ kind: 'role', ok: true, ...id, txt: (r.from || 'нет доступа') + ' → ' + r.to, why: 'группа AD: ' + groups[0] });
      const x = await this.fire.token(u.mail, u.name); this.st.sess[u.mail] = Date.now(); this.keep();
      await this.fire.log({ kind: 'login', ok: true, ip, ...id }); return { token: x.token };
    } catch (e: any) {
      if (e instanceof Refuse) throw e;
      const x = this.trouble(e); console.error('вход:', x); await this.fire.log({ kind: 'login', ok: false, ip, why: e instanceof AdError ? e.message : 'ошибка шлюза' });
      throw new Refuse(503, NOAD);
    }
  }

  /** force: a person has seen that many accounts will be closed and agreed. */
  async sync(by: string, force = false): Promise<SyncResult> {
    if (this.busy) throw new Refuse(409, 'Синхронизация уже идёт'); this.busy = true;
    const c = this.cfg, res: SyncResult = { at: new Date().toISOString(), ok: false, by, found: 0, linked: 0, changed: 0, closed: 0, txt: '', warn: [] };
    try {
      if (!c.on) throw new Bad('Интеграция выключена');
      const { users, groups, members } = await new Ad(c).run(async (s) => { const users = await s.all(), groups = await s.groups(), members = new Map<string, Set<string>>(); for (const [n, dn] of groups) members.set(n, await s.members(dn)); return { users, groups, members }; });
      res.found = users.length; if (!users.length) throw new Bad('Пользователи не найдены. Ничего не изменено: проверьте OU и фильтр');
      const lost = c.map.filter((m) => !groups.has(m.group)).map((m) => m.group); if (lost.length) res.warn.push('Нет таких групп в AD: ' + lost.join(', '));
      if (lost.length === c.map.length) throw new Bad('Ни одна группа не найдена в AD. Ничего не изменено');
      const by2 = new Map(users.map((u) => [u.guid, u])), R = await this.fire.rights(), A = [...(await this.fire.accounts())].filter(([, a]) => a.ad); res.linked = A.length;
      const plan = A.map(([mail, a]) => { const u = by2.get(a.ad!.guid), g = u ? c.map.filter((m) => members.get(m.group)?.has(u.dn.toLowerCase())).map((m) => m.group) : []; return { mail, u, g, a, n: next(a, u, g, c, R) }; })
        // A renamed group looks as if everybody had left it: these people wait until the settings are corrected.
        .filter((p) => !(p.n.acc?.off && p.u && !p.u.off && p.a.ad!.groups.some((g) => lost.includes(g))));
      const closing = plan.filter((p) => p.n.acc?.off && !p.a.off);
      if (!force && closing.length > 3 && closing.length > A.length / 4) { res.hold = closing.map((p) => p.mail); throw new Bad('Доступ потеряли бы сразу ' + closing.length + ' из ' + A.length + '. Ничего не изменено: проверьте AD и подтвердите вручную'); }
      for (const p of plan) {
        if (p.n.note) res.warn.push(p.mail + ': ' + p.n.note);
        if (p.u && p.u.mail && p.u.mail !== p.mail) res.warn.push(p.mail + ': почта в AD изменилась на ' + p.u.mail + '. Перенесите доступ вручную');
        if (!p.n.acc || same(p.a, p.n.acc)) continue;
        const r = await this.fire.change(p.mail, (was) => { const n = was?.ad ? next(was, p.u, p.g, c, R) : {}; return { acc: n.acc, out: n.acc ? { from: was!.role, to: n.acc.role, off: n.acc.off || '', wasOff: was!.off || '' } : null }; });
        if (!r) continue; res.changed++;
        if (r.off && !r.wasOff) { res.closed++; await this.fire.revoke(p.mail); delete this.st.sess[p.mail]; const n = await this.fire.holds(p.mail); if (n) res.warn.push(p.mail + ': доступ закрыт (' + r.off + '), а оборудования за человеком числится ' + n + ' ед.'); }
        if (r.from !== r.to) await this.fire.log({ kind: 'role', ok: true, mail: p.mail, login: p.a.ad!.login, by, txt: (r.from || 'нет доступа') + ' → ' + (r.to || 'доступ закрыт'), why: r.off || 'группа AD: ' + p.g[0] });
      }
      res.ok = true; res.txt = 'Обновлено записей: ' + res.changed + (res.closed ? ', закрыт доступ: ' + res.closed : '');
    } catch (e: any) { res.txt = this.trouble(e instanceof Bad ? e : explain(e)); if (e instanceof Bad) res.txt = e.message; }
    finally { this.busy = false; }
    this.st.last = res; this.keep();
    if (!res.ok || res.changed || by !== 'по расписанию') await this.fire.log({ kind: 'sync', ok: res.ok, by, txt: res.txt, ...(res.warn.length ? { why: res.warn.join('; ').slice(0, 1500) } : {}) });
    return res;
  }
  /** Ends sessions that have lasted their time. The application does it to the minute; this holds even for a changed page. */
  async sweep() {
    const end = Date.now() - this.cfg.sessH * 36e5; let n = 0;
    for (const [mail, t] of Object.entries(this.st.sess)) if (t < end) { await this.fire.revoke(mail); delete this.st.sess[mail]; n++; }
    if (n) this.keep(); await this.fire.prune(365);
  }

  /* ---------- for the administrator ---------- */
  async person(idToken: string): Promise<{ mail: string; boss: boolean; access: boolean }> {
    let mail = ''; try { const t = await this.fire.auth.verifyIdToken(idToken, true); if (t.email_verified) mail = (t.email || '').toLowerCase(); } catch { throw new Refuse(401, 'Войдите в приложение заново'); }
    const a = mail ? (await this.fire.db.doc('roles/' + mail).get()).data() : undefined, R = await this.fire.rights();
    return { mail, boss: a?.role === 'admin', access: !!a?.role && strong(a.role, R) };
  }
  state() { return { cfg: shown(this.cfg), last: this.st.last || null, errors: this.st.errors }; }
  private async draft(x: any) { return change(this.cfg, x, [...new Set([...BASE, ...(await this.fire.rights()).keys()])]); }
  async save(x: any, by: string, ip: string) {
    const c = await this.draft(x), d = changed(this.cfg, c); if (!d.length) return this.state();
    this.vault.save(c); this.cfg = c; await this.fire.log({ kind: 'config', ok: true, by, ip, txt: 'Изменено: ' + d.join('; ').slice(0, 1500) }); return this.state();
  }
  async test(x: any): Promise<{ ok: boolean; text: string; detail?: string; warn?: string[] }> {
    const c = x ? await this.draft(x) : this.cfg;
    try {
      const { n, noMail, lost } = await new Ad(c).run(async (s) => { const L = await s.all(), g = await s.groups(); return { n: L.length, noMail: L.filter((u) => !u.mail && !u.off).length, lost: c.map.filter((m) => !g.has(m.group)).map((m) => m.group) }; });
      if (!n) return { ok: false, text: 'Подключение есть, но пользователи не найдены. Проверьте OU и фильтр' };
      return { ok: true, text: 'Подключение успешно. Пользователей: ' + n, warn: [...(lost.length ? ['Нет таких групп в AD: ' + lost.join(', ')] : []), ...(noMail ? ['Без почты в AD: ' + noMail + '. Войти они не смогут'] : [])] };
    } catch (e: any) { const a = explain(e); return { ok: false, text: a.message, detail: a.detail }; }
  }
  /** What would happen if this person signed in now. No password is needed. */
  async look(login: string) {
    try {
      const x = await new Ad(this.cfg).run(async (s) => { const u = await s.byLogin(login); return u && { u, g: await s.groupsOf(u) }; }); if (!x) return { ok: false, text: 'Пользователь не найден в AD' };
      const { u, g } = x, was = u.mail ? ((await this.fire.db.doc('roles/' + u.mail).get()).data() as any) : undefined, n = u.off ? { refuse: offText(u, g) } : next(was, u, g, this.cfg, await this.fire.rights()), why = n.refuse || n.acc?.off || (u.mail ? '' : 'в AD не заполнена почта');
      return { ok: !why, text: why ? 'Войти не сможет: ' + why : 'Войти может', role: why ? '' : n.acc!.role, user: { login: u.login, name: u.name, mail: u.mail, dept: u.dept, title: u.title, empId: u.empId, manager: u.manager }, groups: g };
    } catch (e: any) { const a = explain(e); return { ok: false, text: a.message }; }
  }
}
