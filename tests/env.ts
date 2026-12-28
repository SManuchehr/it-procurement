// Shared by the tests: a Firestore emulator with the real firestore.rules and one signed-in user per role.
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, getDocs, setLogLevel, type Firestore } from 'firebase/firestore';
import { fireDb } from '../src/lib/firebase';
import { runOp, type T } from '../src/lib/db';
import { fill, fillSetting, PARTS, S } from '../src/lib/store';
import { grades0 } from '../src/lib/grades';
import type { Account } from '../src/lib/store';

export const USERS: Record<string, Account> = Object.fromEntries(([['admin'], ['sysadmin'], ['head', 'Продажи'], ['head2', 'Склад', 'head'], ['editor'], ['editor2', '', 'editor'], ['it'], ['store'], ['buyer'], ['fin'], ['fin2', '', 'fin'], ['emp'], ['viewer'], ['hr'], ['hr2', '', 'hr']] as [string, string?, string?][])
  .map(([k, dept = '', role = k]) => [k, { email: k + '@test.tj', name: k, role, dept }]));
/** Set by `firebase emulators:exec`; by hand when the usual port is taken. */
export const EMU = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8787';
export let env: RulesTestEnvironment;
const open = new Map<string, Firestore>();
export const fs = (u: string): Firestore => { if (!open.has(u)) open.set(u, make(u)); return open.get(u)!; };
const make = (u: string) => env.authenticatedContext(u, { email: USERS[u]?.email || u, email_verified: true }).firestore() as unknown as Firestore;

export async function start(project: string) {
  setLogLevel('silent');
  env = await initializeTestEnvironment({ projectId: project, firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: EMU.split(':')[0], port: Number(EMU.split(':')[1]) } });
}
export async function reset() {
  await env.clearFirestore();
  await raw(async (set) => { for (const u of Object.values(USERS)) await set('roles/' + u.email, { role: u.role, dept: u.dept }); });
  S.grades = grades0(); S.org.cur = 'TJS'; S.org.prefix = 'NT'; await pull();
}
export const raw = (f: (set: (p: string, v: any) => Promise<void>) => Promise<void>) => env.withSecurityRulesDisabled(async (c) => { const db = c.firestore(); await f((p, v) => db.doc(p).set(v)); });
/** Load the state the way listeners do, past the rules: tests look at the result, not at the screen. */
export async function pull() {
  await env.withSecurityRulesDisabled(async (c) => { const db = c.firestore() as unknown as Firestore; for (const col of [...PARTS.map(([c]) => c), 'prices']) { const s = await getDocs(collection(db, col)); fill(col, s.docs.map((d) => [d.id, d.data()])); } });
  fillSetting('x', undefined);
}
/** One operation as this user, then the fresh state. */
export async function as<R>(u: string, f: (t: T) => Promise<R>): Promise<R> { try { return await runOp(fireDb(fs(u), () => USERS[u]), f); } finally { await pull(); } }
export const denied = async (p: Promise<unknown>) => { let e: any; try { await p; } catch (x) { e = x; } if (!e) throw new Error('должно быть запрещено, но прошло'); if (!/permission-denied|PERMISSION_DENIED/i.test(String(e.code) + e.message)) throw e; };
