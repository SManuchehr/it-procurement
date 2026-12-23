// Start of the service. Everything comes from the environment, see deploy/itp-gateway.env.
import { join } from 'node:path';
import { Vault } from './config.ts';
import { Fire } from './fire.ts';
import { Gate } from './gate.ts';
import { serve } from './server.ts';

const E = process.env, must = (k: string) => { const v = E[k]; if (!v) { console.error('Не задано ' + k); process.exit(1); } return v; };
const dir = must('ITP_DATA'), port = Number(E.ITP_PORT || 8443), tls = E.ITP_TLS_CERT && E.ITP_TLS_KEY;
if (!tls && E.ITP_BEHIND_PROXY !== '1') { console.error('Нет сертификата шлюза: задайте ITP_TLS_CERT и ITP_TLS_KEY. Без шифрования пароли не принимаются'); process.exit(1); }
if (!E.FIRESTORE_EMULATOR_HOST) must('GOOGLE_APPLICATION_CREDENTIALS');
const g = new Gate(new Vault(join(dir, 'config.json'), must('ITP_KEY_FILE')), new Fire(must('ITP_PROJECT')), join(dir, 'state.json'));
// Without its own certificate the gateway listens only to a proxy on the same machine.
serve(g, { origins: must('ITP_ORIGINS').split(',').map((x) => x.trim()), cert: tls ? E.ITP_TLS_CERT : undefined, key: tls ? E.ITP_TLS_KEY : undefined, proxy: E.ITP_BEHIND_PROXY === '1' })
  .listen(port, tls ? E.ITP_HOST || '0.0.0.0' : '127.0.0.1', () => console.log('Шлюз AD слушает порт ' + port + '. Интеграция ' + (g.cfg.on ? 'включена' : 'выключена')));
let last = Date.now();
setInterval(async () => {
  try { if (g.cfg.on && Date.now() - last >= g.cfg.syncMin * 60000) { last = Date.now(); const r = await g.sync('по расписанию'); console.log('синхронизация:', r.txt); } } catch (e: any) { console.error('синхронизация:', e.message); }
}, 60000);
setInterval(() => g.sweep().catch((e) => console.error('сессии:', e.message)), 15 * 60000);
process.on('unhandledRejection', (e: any) => console.error('ошибка:', e?.message || e));
