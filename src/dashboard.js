// Small local web dashboard: live log, status, event simulator and command console.
// Only listens on 127.0.0.1 by default. POST endpoints require a JSON body and a matching
// Origin so a random website open in your browser cannot send commands to your server.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

export function startDashboard({ host, port }, app) {
  const clients = new Set();
  const history = [];

  const broadcast = (kind, data) => {
    const line = `event: ${kind}\ndata: ${JSON.stringify(data)}\n\n`;
    if (kind !== 'status') {
      history.push(line);
      if (history.length > 300) history.shift();
    }
    for (const res of clients) res.write(line);
  };

  const readJson = (req) => new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 64 * 1024) { reject(new Error('Body too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(body ? JSON.parse(body) : {}); } catch { reject(new Error('Invalid JSON')); }
    });
  });

  const send = (res, code, obj) => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    // Block DNS-rebinding: only answer to the names this dashboard is actually reached by.
    const hostName = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase();
    const allowedHosts = ['localhost', '127.0.0.1', '::1', String(host).toLowerCase(), ...(app.config().dashboard.allowedHosts || [])];
    if (host !== '0.0.0.0' && !allowedHosts.includes(hostName)) return send(res, 403, { error: 'Forbidden host' });
    try {
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return fs.createReadStream(path.join(PUBLIC, 'index.html')).pipe(res);
      }
      if (req.method === 'GET' && url.pathname === '/actions.js') {
        res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
        return fs.createReadStream(path.join(PUBLIC, 'actions.js')).pipe(res);
      }
      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, app.state());
      if (req.method === 'GET' && url.pathname === '/api/rules') return send(res, 200, { rules: app.readRawRules() });
      if (req.method === 'GET' && url.pathname === '/api/gifts') return send(res, 200, { gifts: app.allGifts() });
      if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(': hello\n\n');
        for (const line of history) res.write(line);
        clients.add(res);
        const ping = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => { clients.delete(res); clearInterval(ping); });
        return undefined;
      }

      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        const ct = req.headers['content-type'] || '';
        const origin = req.headers.origin;
        if (!ct.startsWith('application/json') || (origin && new URL(origin).host !== req.headers.host)) {
          return send(res, 403, { error: 'Forbidden' });
        }
        const body = await readJson(req);
        switch (url.pathname) {
          case '/api/simulate': return send(res, 200, { fired: app.simulate(body) });
          case '/api/command': {
            const cmd = String(body.cmd || '').trim();
            if (!cmd) return send(res, 400, { error: 'Empty command' });
            app.engine.enqueue(cmd, 'console');
            return send(res, 200, { ok: true });
          }
          case '/api/test-rule': return send(res, 200, { fired: app.testRule(Number(body.index)) });
          case '/api/test-rule-def':
            try { return send(res, 200, { fired: app.testRuleDef(body.rule) }); } catch (e) { return send(res, 400, { error: e.message }); }
          case '/api/rules':
            try { return send(res, 200, app.saveRules(body.rules)); } catch (e) { return send(res, 400, { error: e.message }); }
          case '/api/pause': app.engine.setPaused(!!body.paused); return send(res, 200, { ok: true });
          case '/api/clear': return send(res, 200, { cleared: app.engine.clearQueue() });
          case '/api/reset': app.engine.resetState(); return send(res, 200, { ok: true });
          case '/api/reload': return send(res, 200, app.reload());
          case '/api/reconnect': app.reconnectTikTok(); return send(res, 200, { ok: true });
          case '/api/quit': send(res, 200, { ok: true }); setTimeout(() => app.quit(), 100); return undefined;
          default: break;
        }
      }
      send(res, 404, { error: 'Not found' });
    } catch (err) {
      send(res, 500, { error: err.message });
    }
  });

  server.on('error', (err) => {
    app.engine.log('error', err.code === 'EADDRINUSE'
      ? `Dashboard port ${port} is already in use. Change dashboard.port in config.yml.`
      : `Dashboard: ${err.message}`);
  });
  server.listen(port, host);
  return { server, broadcast, close: () => { for (const c of clients) c.end(); server.close(); } };
}
