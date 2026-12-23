// HTTP side: who may ask, from which page, and how much.
import { createServer as plain, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as secure, type Server } from 'node:https';
import { readFileSync } from 'node:fs';
import { Bad } from './config.ts';
import { Refuse, type Gate } from './gate.ts';

export interface Net { origins: string[]; cert?: string; key?: string; proxy?: boolean; /** Shortest time of a refusal, ms. */ wait?: number }
const body = (q: IncomingMessage) => new Promise<any>((ok, no) => {
  if (!/^application\/json\b/i.test(q.headers['content-type'] || '')) return no(new Refuse(415, 'Нужен JSON'));
  let n = 0; const L: Buffer[] = [];
  q.on('data', (c: Buffer) => { n += c.length; if (n > 100000) { no(new Refuse(413, 'Слишком большой запрос')); q.destroy(); } else L.push(c); });
  q.on('end', () => { try { const o = JSON.parse(Buffer.concat(L).toString('utf8') || '{}'); if (!o || typeof o !== 'object') throw 0; ok(o); } catch { no(new Refuse(400, 'Ошибка в запросе')); } }); q.on('error', no);
});

export function serve(g: Gate, net: Net) {
  const on = async (q: IncomingMessage, s: ServerResponse) => {
    const o = q.headers.origin || '', known = net.origins.includes(o), t0 = Date.now(), path = (q.url || '').split('?')[0];
    const send = (code: number, x: unknown) => { if (s.headersSent) return; s.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); s.end(JSON.stringify(x)); };
    s.setHeader('Cache-Control', 'no-store'); s.setHeader('X-Content-Type-Options', 'nosniff'); s.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'"); s.setHeader('Vary', 'Origin'); s.setHeader('Strict-Transport-Security', 'max-age=31536000');
    if (known) { s.setHeader('Access-Control-Allow-Origin', o); s.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); s.setHeader('Access-Control-Allow-Methods', 'GET, POST'); s.setHeader('Access-Control-Allow-Private-Network', 'true'); s.setHeader('Access-Control-Max-Age', '600'); }
    try {
      if (path === '/health' && q.method === 'GET') return send(200, { ok: true });
      if (!known) return send(403, { error: 'Запрос не с сайта приложения' });
      if (q.method === 'OPTIONS') { s.writeHead(204); s.end(); return; }
      const ip = (net.proxy && String(q.headers['x-forwarded-for'] || '').split(',').pop()!.trim()) || (q.socket.remoteAddress || '').replace(/^::ffff:/, '');
      if (path === '/login' && q.method === 'POST') {
        const x = await body(q);
        // The same time for any refusal: it must not tell whether such a login exists.
        try { return send(200, await g.login(String(x.login ?? ''), String(x.password ?? ''), ip)); } catch (e) { await new Promise((r) => setTimeout(r, Math.max(0, (net.wait ?? 1000) - (Date.now() - t0)))); throw e; }
      }
      if (path.startsWith('/admin/')) {
        const p = await g.person((q.headers.authorization || '').replace(/^Bearer /, '')); if (!p.access) throw new Refuse(403, 'Недостаточно прав');
        const boss = () => { if (!p.boss) throw new Refuse(403, 'Подключение к AD настраивает только суперадминистратор'); };
        if (path === '/admin/state' && q.method === 'GET') return send(200, g.state());
        if (q.method === 'POST') {
          const x = await body(q);
          if (path === '/admin/config') { boss(); return send(200, await g.save(x, p.mail, ip)); }
          if (path === '/admin/test') { boss(); return send(200, await g.test(x.cfg)); }
          if (path === '/admin/user') return send(200, await g.look(String(x.login ?? '').slice(0, 128)));
          if (path === '/admin/sync') return send(200, await g.sync(p.mail, x.force === true));
        }
      }
      send(404, { error: 'Нет такого адреса' });
    } catch (e: any) {
      if (e instanceof Refuse) return send(e.status, { error: e.message }); if (e instanceof Bad) return send(400, { error: e.message });
      console.error(path + ':', e?.message || e); send(500, { error: 'Ошибка шлюза. Подробности в журнале службы' });
    }
  };
  const pair = () => ({ cert: readFileSync(net.cert!), key: readFileSync(net.key!) });
  const s = net.cert && net.key ? secure({ ...pair(), minVersion: 'TLSv1.2' }, on) : plain(on);
  s.requestTimeout = 30000; s.headersTimeout = 10000; s.maxConnections = 500;
  // A renewed certificate is picked up without a restart.
  if (net.cert && net.key) setInterval(() => { try { (s as Server).setSecureContext(pair()); } catch (e: any) { console.error('сертификат шлюза:', e.message); } }, 36e5).unref();
  return s;
}
