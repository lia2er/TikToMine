#!/usr/bin/env node
// tiktok-mc-bridge: TikTok LIVE -> Minecraft (RCON)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { RconClient } from './rcon.js';
import { Engine, describe } from './engine.js';
import { TikTokSource } from './tiktok.js';
import { startDashboard } from './dashboard.js';
import { GIFTS } from './gifts.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const args = { config: path.join(ROOT, 'config.yml'), offline: false, dashboard: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config' || a === '-c') args.config = path.resolve(argv[++i]);
    else if (a === '--offline') args.offline = true;
    else if (a === '--no-dashboard') args.dashboard = false;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const color = { info: '\x1b[36m', warn: '\x1b[33m', error: '\x1b[31m', ok: '\x1b[32m', dim: '\x1b[90m', reset: '\x1b[0m' };
const ts = () => new Date().toLocaleTimeString();
const print = (level, msg) => console.log(`${color.dim}${ts()}${color.reset} ${color[level] || ''}${msg}${color.reset}`);

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage: npm start [-- options]
  -c, --config <file>  config file (default: config.yml next to package.json)
  --offline            do not connect to TikTok (test rules with the dashboard simulator)
  --no-dashboard       do not start the web dashboard`);
  process.exit(0);
}

if (!fs.existsSync(args.config)) {
  const example = path.join(ROOT, 'config.example.yml');
  fs.copyFileSync(example, args.config);
  print('warn', `Created ${args.config} from the example.`);
  print('warn', 'Edit it (TikTok username, RCON password, your Minecraft name), then run this again.');
  process.exit(0);
}

let config;
try {
  config = loadConfig(args.config);
} catch (err) {
  print('error', `Config error: ${err.message}`);
  process.exit(1);
}

const rcon = new RconClient(config.rcon);
const engine = new Engine(config, rcon);
const tiktok = new TikTokSource(config.tiktok);
let dash = null;

const forward = (kind, data) => dash?.broadcast(kind, data);

engine.on('log', (e) => { print(e.level, e.msg); forward('log', e); });
engine.on('tiktok', (e) => {
  if (e.type !== 'like' && e.type !== 'join') print('dim', `[tiktok] ${describe(e)}`);
  forward('tiktok', { time: Date.now(), type: e.type, text: describe(e), simulated: !!e.simulated });
});
engine.on('command', (c) => {
  print(c.ok ? 'ok' : 'error', `  /${c.cmd}${c.reply ? `  →  ${c.reply.replace(/§./g, '')}` : ''}`);
  forward('command', c);
});

rcon.on('connected', () => { engine.log('info', `RCON connected to ${config.rcon.host}:${config.rcon.port}`); forward('status', state()); });
rcon.on('disconnected', (err) => { engine.log('warn', `RCON disconnected: ${err.message}`); forward('status', state()); });
rcon.on('error', (err) => engine.log('error', err.message));

tiktok.on('event', (e) => engine.handle(e));
tiktok.on('warn', (m) => engine.log('warn', m));
let prevTikTokState = '';
let lastTikTokError = '';
tiktok.on('status', () => {
  const st = tiktok.state;
  if (st !== prevTikTokState) {
    if (st === 'connected') {
      engine.log('info', `Connected to TikTok LIVE of @${config.tiktok.username}`);
      lastTikTokError = '';
    } else if (st === 'connecting' && prevTikTokState !== 'waiting') {
      engine.log('info', `Connecting to TikTok LIVE of @${config.tiktok.username}…`);
    } else if (st === 'waiting' && tiktok.lastError !== lastTikTokError) {
      // Same error on every retry (e.g. "not live right now") is only printed once.
      lastTikTokError = tiktok.lastError;
      engine.log('warn', tiktok.lastError);
    } else if (st === 'stopped' && tiktok.lastError) {
      engine.log('warn', tiktok.lastError);
    }
    prevTikTokState = st;
  }
  forward('status', state());
});

function state() {
  return {
    tiktok: { state: args.offline ? 'offline mode' : tiktok.state, error: tiktok.lastError, username: config.tiktok.username, viewers: tiktok.viewers },
    rcon: { connected: rcon.connected, error: rcon.lastError, host: config.rcon.host, port: config.rcon.port },
    player: config.player,
    stats: engine.stats,
    queue: engine.queue.length,
    paused: engine.paused,
    rules: config.rules.map((r, index) => ({ index, name: r.name, on: r.on, enabled: r.enabled, summary: summarize(r) })),
    gifts: GIFTS,
    configFile: args.config,
  };
}

function summarize(r) {
  const bits = [];
  if (r.on === 'gift') bits.push(r.giftLabels.length ? r.giftLabels.join(', ') : 'any gift');
  if (r.on === 'gift' && r.minDiamonds) bits.push(`≥${r.minDiamonds} coins`);
  if (r.on === 'comment') bits.push(r.matchMode === 'any' ? 'any comment' : `${r.matchMode}: ${r.match.join(', ')}`);
  if (r.on === 'like') bits.push(r.every ? `every ${r.every} likes${r.perUser ? ' per viewer' : ''}` : 'every like event');
  if (r.repeat > 1) bits.push(`×${r.repeat}`);
  if (r.cooldown) bits.push(`cooldown ${r.cooldown}s`);
  if (r.userCooldown) bits.push(`per-viewer cooldown ${r.userCooldown}s`);
  if (r.oncePerUser) bits.push('once per viewer');
  bits.push(`${r.commands.length} command${r.commands.length === 1 ? '' : 's'}`);
  return bits.join(' · ');
}

function simulate(body) {
  const type = String(body.type || 'gift');
  const uniqueId = String(body.user || 'test_viewer');
  const user = { id: `sim-${uniqueId}`, uniqueId, nickname: String(body.nickname || uniqueId) };
  const e = { type, user, simulated: true };
  if (type === 'gift') {
    const name = String(body.gift || 'Rose');
    const known = GIFTS.find((g) => g.name.toLowerCase() === name.toLowerCase());
    e.gift = {
      id: String(body.giftId || known?.id || '0'),
      name,
      diamonds: body.diamonds !== undefined && body.diamonds !== '' ? Number(body.diamonds) : (known?.diamonds ?? 1),
      count: Math.max(1, Number(body.count) || 1),
    };
  }
  if (type === 'comment') e.comment = String(body.comment || '');
  if (type === 'like') { e.likes = Math.max(1, Number(body.likes) || 1); e.totalLikes = engine.stats.likes + e.likes; }
  if (type === 'subscribe') e.subMonth = 1;
  return engine.handle(e);
}

function testRule(index) {
  const r = config.rules[index];
  if (!r) throw new Error('No such rule');
  const sample = { type: r.on, user: { id: 'sim-test', uniqueId: 'test_viewer', nickname: 'Test Viewer' }, simulated: true };
  if (r.on === 'gift') {
    const name = r.gifts[0] && !/^\d+$/.test(r.gifts[0]) ? r.gifts[0] : 'Rose';
    const known = GIFTS.find((g) => g.name.toLowerCase() === name);
    sample.gift = { id: known?.id ?? r.gifts[0] ?? '0', name: known?.name ?? name, diamonds: Math.max(known?.diamonds ?? 1, r.minDiamonds), count: 1 };
  }
  if (r.on === 'comment') {
    sample.comment = r.matchMode === 'any' || r.matchMode === 'regex' ? 'hello' : `${r.match[0]} test`;
    sample.args = r.matchMode === 'command' ? 'test' : sample.comment;
  }
  if (r.on === 'like') { sample.likes = r.every || 1; sample.totalLikes = sample.likes; }
  if (r.on === 'subscribe') sample.subMonth = 1;
  // Run this one rule directly, ignoring its trigger conditions, cooldowns and "once per viewer".
  engine.emit('tiktok', sample);
  engine._fire(r, sample, r.repeat);
  return [r.name];
}

function reload() {
  try {
    const next = loadConfig(args.config);
    config = next;
    engine.setConfig(next);
    rcon.configure(next.rcon);
    if (!args.offline) tiktok.configure(next.tiktok);
    engine.log('info', `Reloaded config: ${next.rules.length} rule(s)`);
    forward('status', state());
    return { ok: true, rules: next.rules.length };
  } catch (err) {
    engine.log('error', `Config not reloaded: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

// Reload automatically when config.yml is saved.
let reloadTimer;
fs.watchFile(args.config, { interval: 1000 }, () => {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reload, 300);
});

const app = {
  engine,
  config: () => config,
  state,
  simulate,
  testRule,
  reload,
  reconnectTikTok: () => { if (!args.offline) { tiktok.stop(); tiktok.start(); } },
};

print('ok', 'tiktok-mc-bridge started');
print('info', `Config: ${args.config} (${config.rules.length} rules)`);
rcon.start();
if (args.offline) engine.log('warn', 'Offline mode: not connecting to TikTok. Use the dashboard simulator.');
else tiktok.start();
if (args.dashboard && config.dashboard.enabled) {
  dash = startDashboard(config.dashboard, app);
  dash.server.on('listening', () => {
    const shown = config.dashboard.host === '0.0.0.0' ? 'localhost' : config.dashboard.host;
    print('ok', `Dashboard: http://${shown}:${config.dashboard.port}`);
  });
}

const shutdown = () => {
  print('info', 'Shutting down…');
  tiktok.stop();
  rcon.stop();
  dash?.close();
  fs.unwatchFile(args.config);
  setTimeout(() => process.exit(0), 200);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
