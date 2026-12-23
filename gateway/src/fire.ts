// Firebase: the tokens people sign in with, the access list and the journal of sign-ins.
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Acc, Rights } from './roles.ts';

export interface Log { kind: 'login' | 'role' | 'sync' | 'config'; ok: boolean; login?: string; mail?: string; why?: string; ip?: string; by?: string; txt?: string }
const BY = 'active-directory';
export class Fire {
  readonly auth: Auth; readonly db: Firestore;
  constructor(projectId: string) {
    const emu = !!process.env.FIRESTORE_EMULATOR_HOST, app = initializeApp(emu ? { projectId } : { projectId, credential: applicationDefault() }, 'gw' + Math.random());
    this.auth = getAuth(app); this.db = getFirestore(app); this.db.settings({ ignoreUndefinedProperties: true });
  }
  async rights(): Promise<Rights> { return new Map((await this.db.collection('rights').get()).docs.map((d) => [d.id, (d.get('acts') as string[]) || []])); }
  async accounts(): Promise<Map<string, Acc>> { return new Map((await this.db.collection('roles').get()).docs.map((d) => [d.id, d.data() as Acc])); }
  /** Change one record on fresh data: the administrator may be changing it in the application at the same moment. */
  async change<X>(mail: string, f: (was: Acc | undefined) => { acc?: Acc; out: X }): Promise<X> {
    const ref = this.db.doc('roles/' + mail);
    return this.db.runTransaction(async (t) => { const s = await t.get(ref), r = f(s.exists ? (s.data() as Acc) : undefined); if (r.acc) t.set(ref, { ...r.acc, by: BY, at: new Date().toISOString() }); return r.out; });
  }
  async log(x: Log) { try { await this.db.collection('adlog').add({ ...x, ts: FieldValue.serverTimestamp() }); } catch (e: any) { console.error('журнал не записан:', e.message); } }
  async prune(days: number) { const s = await this.db.collection('adlog').where('ts', '<', new Date(Date.now() - days * 864e5)).limit(400).get(); if (s.empty) return; const b = this.db.batch(); s.docs.forEach((d) => b.delete(d.ref)); await b.commit(); }
  /** A pass into the application for this mail. */
  async token(mail: string, name: string): Promise<{ uid: string; token: string }> {
    let u = await this.auth.getUserByEmail(mail).catch((e) => { if (e.code === 'auth/user-not-found') return null; throw e; });
    // Someone else could have registered this mail with their own password. It was never confirmed, so it never gave access: start afresh.
    if (u && !u.emailVerified) { await this.auth.deleteUser(u.uid); u = null; }
    if (u?.disabled) throw new Error('учётная запись Firebase отключена');
    u ??= await this.auth.createUser({ email: mail, emailVerified: true, displayName: name });
    return { uid: u.uid, token: await this.auth.createCustomToken(u.uid, { ad: true }) };
  }
  async revoke(mail: string) { const u = await this.auth.getUserByEmail(mail).catch(() => null); if (u) await this.auth.revokeRefreshTokens(u.uid); }
  /** Units that are still with this person. */
  async holds(mail: string): Promise<number> { return (await this.db.collection('assets').where('hmail', '==', mail).count().get()).data().count; }
}
