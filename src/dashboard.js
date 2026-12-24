// Small local web dashboard: live log, status, event simulator and command console.
// Only listens on 127.0.0.1 by default. POST endpoints require a JSON body and a matching
// Origin so a random website open in your browser cannot send commands to your server.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tr } from './messages.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STATIC = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/overlay': { file: 'overlay.html', type: 'text/html; charset=utf-8' },
  '/actions.js': { file: 'actions.js', type: 'text/javascript; charset=utf-8' },
  '/preview.js': { file: 'preview.js', type: 'text/javascript; charset=utf-8' },
  '/i18n.js': { file: 'i18n.js', type: 'text/javascript; charset=utf-8' },
  '/mcnames.js': { file: 'mcnames.js', type: 'text/javascript; charset=utf-8' },
};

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

  const readJson = (req, limit = 64 * 1024) => new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > limit) { reject(new Error('Body too large')); req.destroy(); }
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
    if (host !== '0.0.0.0' && !allowedHosts.includes(hostName)) return send(res, 403, { error: tr('dash.forbidden') });
    try {
      const page = STATIC[url.pathname];
      if (req.method === 'GET' && page) {
        res.writeHead(200, { 'content-type': page.type, 'cache-control': 'no-store' });
        return fs.createReadStream(path.join(PUBLIC, page.file)).pipe(res);
      }
      // Minecraft pictures from the user's own game files: /tex/<item|mob|effect|block>/<name>.png
      const tex = /^\/tex\/(item|mob|effect|block)\/([a-z0-9_:]+)\.png$/.exec(url.pathname);
      if (req.method === 'GET' && tex) {
        const png = app.textures.get(tex[1], tex[2]);
        if (!png) return send(res, 404, { error: 'No texture' });
        res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=3600' });
        return res.end(png);
      }
      const gift = /^\/gift-image\/(.+)$/.exec(url.pathname);
      if (req.method === 'GET' && gift) {
        const found = app.giftImage(decodeURIComponent(gift[1]));
        if (!found) return send(res, 404, { error: 'No picture yet' });
        res.writeHead(200, { 'content-type': found.type, 'cache-control': 'no-cache' });
        return fs.createReadStream(found.file).pipe(res);
      }
      if (req.method === 'GET' && url.pathname === '/api/preview-data') return send(res, 200, app.previewData(url.searchParams.get('lang')));
      if (req.method === 'GET' && url.pathname === '/api/mc-names') return send(res, 200, app.textures.names(url.searchParams.get('lang') || app.language()));
      if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, app.state());
      if (req.method === 'GET' && url.pathname === '/api/profiles') return send(res, 200, app.profiles.list());
      if (req.method === 'GET' && url.pathname === '/api/rules') return send(res, 200, { rules: app.readRawRules() });
      if (req.method === 'GET' && url.pathname === '/api/settings') return send(res, 200, app.getSettings());
      if (req.method === 'GET' && url.pathname === '/api/gifts') return send(res, 200, app.giftList());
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
          return send(res, 403, { error: tr('dash.forbidden') });
        }
        const body = await readJson(req, url.pathname === '/api/gift-image' ? 4 * 1024 * 1024 : 64 * 1024);
        switch (url.pathname) {
          case '/api/simulate': return send(res, 200, { fired: app.simulate(body) });
          case '/api/command': {
            const cmd = String(body.cmd || '').trim();
            if (!cmd) return send(res, 400, { error: tr('dash.emptyCommand') });
            app.engine.enqueue(cmd, 'console');
            return send(res, 200, { ok: true });
          }
          case '/api/test-rule': return send(res, 200, { fired: app.testRule(Number(body.index)) });
          case '/api/test-rule-def':
            try { return send(res, 200, { fired: app.testRuleDef(body.rule) }); } catch (e) { return send(res, 400, { error: e.message }); }
          case '/api/gift-image': return send(res, 200, app.saveGiftImage(String(body.name || ''), Buffer.from(String(body.data || ''), 'base64')));
          case '/api/gift-image/delete': return send(res, 200, app.removeGiftImage(String(body.name || '')));
          case '/api/textures/download': return send(res, 200, await app.textures.download());
          case '/api/names/download': return send(res, 200, await app.textures.downloadNames(String(body.lang || app.language())));
          case '/api/language': return send(res, 200, app.setLanguage(body.language));
          case '/api/profiles/switch': return send(res, 200, app.profiles.switchTo(body.name));
          case '/api/profiles/create': return send(res, 200, app.profiles.create(body.name, body.copyFrom));
          case '/api/profiles/rename': return send(res, 200, app.profiles.rename(body.from, body.to));
          case '/api/profiles/delete': return send(res, 200, app.profiles.remove(body.name));
          case '/api/rules':
            try { return send(res, 200, app.saveRules(body.rules)); } catch (e) { return send(res, 400, { error: e.message }); }
          case '/api/pause': app.engine.setPaused(!!body.paused); return send(res, 200, { ok: true });
          case '/api/clear': return send(res, 200, { cleared: app.engine.clearQueue() });
          case '/api/reset': app.engine.resetState(); return send(res, 200, { ok: true });
          case '/api/reload': return send(res, 200, app.reload());
          case '/api/settings': return send(res, 200, app.saveSettings(body.values || {}));
          case '/api/settings/test-rcon': return send(res, 200, await app.testRcon(body));
          case '/api/reconnect': app.reconnectTikTok(); return send(res, 200, { ok: true });
          case '/api/quit': send(res, 200, { ok: true }); setTimeout(() => app.quit(), 100); return undefined;
          default: break;
        }
      }
      send(res, 404, { error: tr('dash.notFound') });
    } catch (err) {
      send(res, err.message === 'Body too large' ? 413 : 400, { error: err.message });
    }
  });

  server.on('error', (err) => {
    app.engine.log('error', err.code === 'EADDRINUSE'
      ? tr('dash.portInUse', { port })
      : tr('dash.error', { error: err.message }));
  });
  server.listen(port, host);
  return { server, broadcast, close: () => { for (const c of clients) c.end(); server.close(); } };
}
