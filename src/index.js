#!/usr/bin/env node
// tiktok-mc-bridge: TikTok LIVE -> Minecraft (RCON)

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import {
  loadConfig, normalizeConfig, normalizeRule, listProfiles, profileFile, validateProfileName, isDefaultProfile, DEFAULT_PROFILE,
} from './config.js';
import { RconClient } from './rcon.js';
import { Engine, describe } from './engine.js';
import { TikTokSource } from './tiktok.js';
import { startDashboard } from './dashboard.js';
import { GIFTS } from './gifts.js';
import { Textures } from './textures.js';
import { GiftImages, giftSlug } from './giftimages.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Where config.yml lives by default. Inside an AppImage the app folder is read-only, so use the
// folder the .AppImage file is in (portable, like on Windows), or ~/.config if that isn't writable.
function defaultConfigPath() {
  if (!process.env.APPIMAGE) return path.join(ROOT, 'config.yml');
  const beside = path.dirname(process.env.APPIMAGE);
  try {
    fs.accessSync(beside, fs.constants.W_OK);
    return path.join(beside, 'config.yml');
  } catch {
    const base = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');
    return path.join(base, 'tiktok-mc-bridge', 'config.yml');
  }
}

// Started by double-click (no terminal): open the dashboard in the browser and keep a log file.
const INTERACTIVE = Boolean(process.stdout.isTTY);

function openInBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  try {
    // An AppImage sets library paths for its own files; don't pass them to the browser.
    const env = { ...process.env };
    for (const k of ['LD_LIBRARY_PATH', 'LD_PRELOAD', 'NODE_OPTIONS']) delete env[k];
    spawn(cmd, [url], { detached: true, stdio: 'ignore', env }).on('error', () => {}).unref();
  } catch { /* no browser opener available */ }
}

function notifyDesktop(title, body) {
  if (INTERACTIVE || process.platform !== 'linux') return;
  try { spawn('notify-send', [title, body], { stdio: 'ignore' }).on('error', () => {}).unref(); } catch { /* ignore */ }
}

function parseArgs(argv) {
  const args = { config: defaultConfigPath(), offline: false, dashboard: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--config' || a === '-c') args.config = path.resolve(argv[++i]);
    else if (a === '--offline') args.offline = true;
    else if (a === '--profile' || a === '-p') args.profile = argv[++i];
    else if (a === '--no-dashboard') args.dashboard = false;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const color = { info: '\x1b[36m', warn: '\x1b[33m', error: '\x1b[31m', ok: '\x1b[32m', dim: '\x1b[90m', reset: '\x1b[0m' };
const ts = () => new Date().toLocaleTimeString();
let logFile = null;
const print = (level, msg) => {
  console.log(`${color.dim}${ts()}${color.reset} ${color[level] || ''}${msg}${color.reset}`);
  if (logFile) {
    try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${level.toUpperCase()} ${msg}\n`); } catch { logFile = null; }
  }
};

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Usage: tiktok-mc-bridge [options]   (npm start -- [options] from source)
  -c, --config <file>  config file (default: config.yml next to the app, or
                       next to the .AppImage file)
  -p, --profile <name> start with this rule profile (default: the one picked in the dashboard)
  --offline            do not connect to TikTok (test rules with the dashboard simulator)
  --no-dashboard       do not start the web dashboard`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(args.config), { recursive: true });
if (!INTERACTIVE) {
  logFile = path.join(path.dirname(args.config), 'tiktok-mc-bridge.log');
  try { if (fs.statSync(logFile).size > 5 * 1024 * 1024) fs.renameSync(logFile, `${logFile}.old`); } catch { /* no log yet */ }
}

let firstRun = false;
if (!fs.existsSync(args.config)) {
  fs.copyFileSync(path.join(ROOT, 'config.example.yml'), args.config);
  firstRun = true;
}

let config;
try {
  config = loadConfig(args.config, { profile: args.profile });
} catch (err) {
  print('error', `Config error: ${err.message}`);
  notifyDesktop('TikTok → Minecraft: config error', err.message);
  process.exit(1);
}

const CACHE = path.join(path.dirname(args.config), 'cache');
const textures = new Textures({ cacheDir: path.join(CACHE, 'minecraft'), jar: config.textures?.jar });
const rcon = new RconClient(config.rcon);
const engine = new Engine(config, rcon);
const tiktok = new TikTokSource(config.tiktok);
let dash = null;
const giftImages = new GiftImages(path.join(CACHE, 'gifts'), (level, msg) => engine.log(level, msg));
tiktok.on('giftImage', ({ name, url }) => giftImages.fetchIfMissing(name, url));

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
    configFile: args.config,
    profile: config.profile,
    profileFile: config.profileFile,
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
  return testRuleObject(r);
}

/** Tests a rule straight from the editor, before it is saved. */
function testRuleDef(raw) {
  return testRuleObject(normalizeRule(raw, 0));
}

function testRuleObject(r) {
  const sample = { type: r.on, user: { id: 'sim-test', uniqueId: 'test_viewer', nickname: 'Test Viewer' }, simulated: true };
  if (r.on === 'gift') {
    const label = r.giftLabels?.[0];
    const name = label && !/^\d+$/.test(label) ? label : 'Rose';
    const known = allGifts().find((g) => g.name.toLowerCase() === name.toLowerCase());
    const diamonds = Math.min(Math.max(known?.diamonds ?? 1, r.minDiamonds), r.maxDiamonds);
    sample.gift = { id: label ?? '0', name: known?.name ?? name, diamonds, count: 1 };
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

/** Gift names for the editor: built-in list + this stream's gift catalog + gifts seen so far. */
function allGifts() {
  const byName = new Map();
  for (const g of [...GIFTS, ...tiktok.giftCatalog(), ...tiktok.seenGifts.values()]) {
    if (g?.name) byName.set(g.name.toLowerCase(), { name: g.name, diamonds: Number(g.diamonds) || 0 });
  }
  return [...byName.values()].sort((a, b) => a.diamonds - b.diamonds || a.name.localeCompare(b.name));
}

function readRawRules() {
  const file = config.profileFile;
  if (!fs.existsSync(file)) return [];
  const raw = YAML.parse(fs.readFileSync(file, 'utf8')) || {};
  return Array.isArray(raw.rules) ? raw.rules : [];
}

let lastSelfWrite = 0;
function writeOwnFile(file, text) {
  lastSelfWrite = Date.now();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const profileHeader = (name) => `# Rule profile "${name}" for tiktok-mc-bridge.\n`
  + '# Switch profiles in the dashboard. Shared settings (TikTok, RCON, ...) are in config.yml;\n'
  + '# you can also put player:, rcon: or queue: here to override them for this profile only.\n';

/** Saves the editor's rules into the active profile, keeping everything else (and its comments). */
function saveRules(rules) {
  if (!Array.isArray(rules)) throw new Error('rules must be a list');
  normalizeConfig({ rules }); // throws a readable error if a rule is invalid
  const file = config.profileFile;
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : profileHeader(config.profile);
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw new Error(`${path.basename(file)} has a YAML error, fix it first: ${doc.errors[0].message}`);
  if (fs.existsSync(file)) writeOwnFile(`${file}.bak`, text);
  if (!doc.contents) doc.contents = doc.createNode({});
  doc.set('rules', doc.createNode(rules));
  writeOwnFile(file, doc.toString({ lineWidth: 0 }));
  engine.log('info', `Saved ${rules.length} rule(s) to profile "${config.profile}" (previous version: ${path.basename(file)}.bak)`);
  return reload();
}

/** Sets (or with undefined removes) a top-level key in config.yml, keeping its comments. */
function setConfigKey(key, value) {
  const text = fs.readFileSync(args.config, 'utf8');
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw new Error(`config.yml has a YAML error, fix it first: ${doc.errors[0].message}`);
  if (value === undefined) doc.delete(key); else doc.set(key, value);
  writeOwnFile(args.config, doc.toString({ lineWidth: 0 }));
}

function findProfile(name) {
  const p = listProfiles(args.config).find((x) => x.name.toLowerCase() === String(name ?? '').trim().toLowerCase());
  if (!p) throw new Error(`No profile called "${name}"`);
  return p;
}

const profiles = {
  list: () => ({ active: config.profile, profiles: listProfiles(args.config).map(({ name, rules, broken }) => ({ name, rules, broken: !!broken })) }),

  switchTo(name) {
    const p = findProfile(name);
    args.profile = undefined; // a --profile given at startup no longer applies
    setConfigKey('profile', isDefaultProfile(p.name) ? undefined : p.name);
    const res = reload();
    if (res.ok) engine.log('info', `Switched to profile "${config.profile}" (${config.rules.length} rules)`);
    return res;
  },

  create(name, copyFrom) {
    const n = validateProfileName(name);
    if (isDefaultProfile(n)) throw new Error('"Default" is the built-in profile; pick another name');
    if (listProfiles(args.config).some((x) => x.name.toLowerCase() === n.toLowerCase())) throw new Error(`A profile called "${n}" already exists`);
    let rules = [];
    if (copyFrom) {
      const src = findProfile(copyFrom);
      rules = (YAML.parse(fs.readFileSync(src.file, 'utf8')) || {}).rules || [];
    }
    writeOwnFile(profileFile(args.config, n), profileHeader(n) + YAML.stringify({ rules }, { lineWidth: 0 }));
    engine.log('info', copyFrom ? `Created profile "${n}" as a copy of "${copyFrom}"` : `Created empty profile "${n}"`);
    return profiles.list();
  },

  rename(from, to) {
    const src = findProfile(from);
    if (isDefaultProfile(src.name)) throw new Error('The Default profile can\'t be renamed');
    const n = validateProfileName(to);
    if (isDefaultProfile(n)) throw new Error('"Default" is the built-in profile; pick another name');
    const clash = listProfiles(args.config).find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (clash && clash.name !== src.name) throw new Error(`A profile called "${n}" already exists`);
    const wasActive = config.profile === src.name;
    lastSelfWrite = Date.now();
    fs.renameSync(src.file, profileFile(args.config, n));
    if (fs.existsSync(`${src.file}.bak`)) fs.renameSync(`${src.file}.bak`, `${profileFile(args.config, n)}.bak`);
    if (wasActive) {
      if (args.profile) args.profile = n;
      setConfigKey('profile', n);
      reload();
    }
    engine.log('info', `Renamed profile "${src.name}" to "${n}"`);
    return profiles.list();
  },

  remove(name) {
    const src = findProfile(name);
    if (isDefaultProfile(src.name)) throw new Error('The Default profile can\'t be deleted');
    if (config.profile === src.name) profiles.switchTo(DEFAULT_PROFILE);
    lastSelfWrite = Date.now();
    fs.renameSync(src.file, `${src.file}.deleted`); // kept on disk in case it was a mistake
    engine.log('warn', `Deleted profile "${src.name}" (kept as ${path.basename(src.file)}.deleted)`);
    return profiles.list();
  },
};

function reload() {
  try {
    const next = loadConfig(args.config, { profile: args.profile });
    config = next;
    engine.setConfig(next);
    rcon.configure(next.rcon);
    if (!args.offline) tiktok.configure(next.tiktok);
    for (const w of next.warnings) engine.log('warn', w);
    watchConfigFiles();
    engine.log('info', `Loaded profile "${next.profile}": ${next.rules.length} rule(s)`);
    forward('status', state());
    forward('rules', { profile: next.profile });
    return { ok: true, rules: next.rules.length, profile: next.profile };
  } catch (err) {
    engine.log('error', `Config not reloaded: ${err.message}`);
    return { ok: false, error: err.message };
  }
}

// Reload automatically when config.yml or the active profile's file is saved in an editor.
let reloadTimer;
const watched = new Set();
function onFileChange() {
  if (Date.now() - lastSelfWrite < 2500) return; // our own save, already reloaded
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(reload, 300);
}
function watchConfigFiles() {
  const want = new Set([args.config, config.profileFile]);
  for (const f of watched) if (!want.has(f)) { fs.unwatchFile(f, onFileChange); watched.delete(f); }
  for (const f of want) if (!watched.has(f)) { fs.watchFile(f, { interval: 1000 }, onFileChange); watched.add(f); }
}
watchConfigFiles();

/** Everything the preview needs: the active profile's rules, gift values, which pictures exist. */
function previewData() {
  return {
    profile: config.profile,
    rules: readRawRules(),
    gifts: allGifts(),
    giftImages: giftImages.list(),
    textures: textures.status(),
  };
}

/** A gift's saved picture; if it's missing but TikTok told us where it is, fetch it for next time. */
function giftImage(name) {
  const found = giftImages.find(name);
  if (!found) giftImages.fetchIfMissing(name, tiktok.giftImageUrl(name));
  return found;
}

const app = {
  engine,
  config: () => config,
  state,
  simulate,
  testRule,
  testRuleDef,
  readRawRules,
  saveRules,
  allGifts,
  profiles,
  previewData,
  textures,
  giftImage,
  saveGiftImage: (name, buf) => { const ext = giftImages.save(name, buf); engine.log('info', `Saved your picture for the "${name}" gift`); return { ok: true, ext, slug: giftSlug(name) }; },
  removeGiftImage: (name) => { giftImages.remove(name); return { ok: true }; },
  reload,
  reconnectTikTok: () => { if (!args.offline) { tiktok.stop(); tiktok.start(); } },
  quit: () => shutdown(),
};

print('ok', 'tiktok-mc-bridge started');
print('info', `Config: ${args.config}`);
print('info', `Profile: ${config.profile} (${config.rules.length} rules)`);
for (const w of config.warnings) print('warn', w);
if (logFile) print('info', `Log file: ${logFile}`);
if (firstRun) {
  engine.log('warn', `First run: created ${args.config}`);
  engine.log('warn', 'Open it, set your TikTok name, the RCON password and your Minecraft name, and save. It reloads by itself.');
}
rcon.start();
if (args.offline) engine.log('warn', 'Offline mode: not connecting to TikTok. Use the dashboard simulator.');
else tiktok.start();
if (args.dashboard && config.dashboard.enabled) {
  dash = startDashboard(config.dashboard, app);
  dash.server.on('listening', () => {
    const shown = config.dashboard.host === '0.0.0.0' ? 'localhost' : config.dashboard.host;
    const url = `http://${shown}:${config.dashboard.port}`;
    print('ok', `Dashboard: ${url}`);
    if (!INTERACTIVE || process.argv.includes('--open')) openInBrowser(url);
  });
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  print('info', 'Shutting down…');
  tiktok.stop();
  rcon.stop();
  dash?.close();
  for (const f of watched) fs.unwatchFile(f, onFileChange);
  setTimeout(() => process.exit(0), 200);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
