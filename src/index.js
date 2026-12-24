#!/usr/bin/env node
// tiktok-mc-bridge: TikTok LIVE -> Minecraft (RCON)

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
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
import { tr, setLanguage, getLanguage, resolveLanguage } from './messages.js';
import { normalizeLanguage, LANGUAGES } from '../public/i18n.js';
import { Textures } from './textures.js';
import { GiftImages, giftSlug } from './giftimages.js';
import { GiftCatalog, mergeGifts } from './giftcatalog.js';
import { settingsView, applySettings, parsePlayerList } from './settings.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version; } catch { return '?'; } })();
/** The built-in profile is "Default" in files and shown in the user's language. */
const shownProfile = (name) => (isDefaultProfile(name) ? tr('profile.default') : name);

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

/* ── Another copy already running ──────────────────────────────────────────────
   Started by double-click, the bridge has no window, so an older copy can easily still be
   running. If it holds the dashboard port, the browser would keep showing the old copy and
   both would send every gift to Minecraft. So the newest copy asks the old one to quit and
   takes over; if the port belongs to some other program, it stops with a clear message. */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function portFree(host, port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.once('listening', () => probe.close(() => resolve(true)));
    probe.listen(port, host);
  });
}

/** Talks to whatever answers on the dashboard port (plain http, never through a proxy). */
function askLocal(host, port, method, pathName) {
  const target = ['0.0.0.0', '::', ''].includes(String(host)) ? '127.0.0.1' : host;
  return new Promise((resolve) => {
    const req = http.request({ host: target, port, method, path: pathName, timeout: 2000, headers: { 'content-type': 'application/json' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
      res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(body) }); } catch { resolve({ status: res.statusCode }); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end(method === 'POST' ? '{}' : undefined);
  });
}

async function takeOverDashboardPort({ host, port }) {
  if (await portFree(host, port)) return;
  const other = await askLocal(host, port, 'GET', '/api/state');
  const isBridge = other?.status === 200 && other.json && 'rcon' in other.json && 'queue' in other.json;
  if (isBridge) {
    print('warn', tr('start.replacing', { version: other.json.version || tr('start.olderVersion'), port }));
    await askLocal(host, port, 'POST', '/api/quit');
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      if (await portFree(host, port)) { print('ok', tr('start.replaced')); return; }
    }
  }
  const msg = isBridge ? tr('start.oldWontQuit', { port }) : tr('dash.portBusy', { port });
  print('error', msg);
  notifyDesktop(tr('start.failedTitle'), msg);
  process.exit(1);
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
    else if (a === '--lang' || a === '-l') args.lang = normalizeLanguage(argv[++i]) || undefined;
    else if (a === '--no-dashboard') args.dashboard = false;
    else if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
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
/** Language from --lang, else config.yml's "language", else the computer's language. */
function pickLanguage(configFile) {
  if (args.lang) return args.lang;
  let setting;
  try { setting = YAML.parse(fs.readFileSync(configFile, 'utf8'))?.language; } catch { /* no or broken config yet */ }
  return resolveLanguage(setting);
}
setLanguage(pickLanguage(args.config));

if (args.help) {
  console.log(tr('cli.help'));
  process.exit(0);
}
if (args.version) {
  console.log(`tiktok-mc-bridge ${VERSION}`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(args.config), { recursive: true });
if (!INTERACTIVE) {
  logFile = path.join(path.dirname(args.config), 'tiktok-mc-bridge.log');
  try { if (fs.statSync(logFile).size > 5 * 1024 * 1024) fs.renameSync(logFile, `${logFile}.old`); } catch { /* no log yet */ }
}

let firstRun = false;
if (!fs.existsSync(args.config)) {
  // A new config in the user's language (comments, rule names, chat texts).
  const uk = path.join(ROOT, 'config.example.uk.yml');
  const example = getLanguage() === 'uk' && fs.existsSync(uk) ? uk : path.join(ROOT, 'config.example.yml');
  fs.copyFileSync(example, args.config);
  firstRun = true;
}

let config;
try {
  config = loadConfig(args.config, { profile: args.profile });
} catch (err) {
  print('error', tr('config.error', { error: err.message }));
  notifyDesktop(tr('config.errorTitle'), err.message);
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
// Your region's full gift list arrives when the bridge connects: keep it for the gift picker
// (also when you are not live) and fetch the gifts' pictures for the picker and previews.
const giftCatalog = new GiftCatalog(path.join(CACHE, 'gifts', 'catalog.json'));
tiktok.on('catalog', (list) => {
  try {
    if (giftCatalog.save(list)) engine.log('info', tr('gifts.catalogSaved', { n: list.length }));
  } catch (err) { engine.log('warn', tr('gifts.catalogFailed', { error: err.message })); }
  forward('gifts', {});
  giftImages.fetchMany(list, { onDone: (n) => { if (n) { engine.log('info', tr('gifts.picturesSaved', { n })); forward('gifts', {}); } } });
});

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

rcon.on('connected', () => { engine.log('info', tr('rcon.connected', { addr: `${config.rcon.host}:${config.rcon.port}` })); forward('status', state()); });
rcon.on('disconnected', (err) => { engine.log('warn', tr('rcon.disconnected', { error: err.message })); forward('status', state()); });
rcon.on('error', (err) => engine.log('error', err.message));

tiktok.on('event', (e) => engine.handle(e));
tiktok.on('warn', (m) => engine.log('warn', m));
let prevTikTokState = '';
let lastTikTokError = '';
tiktok.on('status', () => {
  const st = tiktok.state;
  if (st !== prevTikTokState) {
    if (st === 'connected') {
      engine.log('info', tr('tt.connected', { user: config.tiktok.username }));
      lastTikTokError = '';
    } else if (st === 'connecting' && prevTikTokState !== 'waiting') {
      engine.log('info', tr('tt.connecting', { user: config.tiktok.username }));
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
    version: VERSION,
    // Shown as a setup guide in the dashboard until the basics are filled in.
    setup: { tiktok: !config.tiktok.username, rcon: !config.rcon.password, player: config.player === 'YourMinecraftName' },
    profile: config.profile,
    profileFile: config.profileFile,
    language: getLanguage(),
    languageSetting: args.lang ? args.lang : (config.language || 'auto'),
  };
}

function summarize(r) {
  const bits = [];
  if (r.on === 'gift') bits.push(r.giftLabels.length ? r.giftLabels.join(', ') : tr('sum.anyGift'));
  if (r.on === 'gift' && r.minDiamonds) bits.push(tr('sum.minCoins', { n: r.minDiamonds }));
  if (r.on === 'comment') bits.push(r.matchMode === 'any' ? tr('sum.anyComment') : `${r.matchMode}: ${r.match.join(', ')}`);
  if (r.on === 'like') bits.push(r.every ? tr('sum.everyLikes', { n: r.every }) + (r.perUser ? tr('sum.perViewer') : '') : tr('sum.everyLikeEvent'));
  if (r.repeat > 1) bits.push(`×${r.repeat}`);
  if (r.cooldown) bits.push(tr('sum.cooldown', { n: r.cooldown }));
  if (r.userCooldown) bits.push(tr('sum.userCooldown', { n: r.userCooldown }));
  if (r.oncePerUser) bits.push(tr('sum.once'));
  bits.push(tr('sum.commands', { n: r.commands.length }));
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
  if (!r) throw new Error(tr('rules.noSuch'));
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
/** The gifts for the picker: live list, else the one saved from your last stream, else built-in. */
function giftList() {
  const res = mergeGifts({ builtin: GIFTS, saved: giftCatalog.load(), live: tiktok.giftCatalog(), seen: [...tiktok.seenGifts.values()] });
  const pictures = new Set(giftImages.list());
  for (const g of res.gifts) g.picture = pictures.has(giftSlug(g.name));
  return res;
}
const allGifts = () => giftList().gifts;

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

const profileHeader = (name) => tr('profile.header', { name });

/** Saves the editor's rules into the active profile, keeping everything else (and its comments). */
function saveRules(rules) {
  if (!Array.isArray(rules)) throw new Error(tr('rules.notList'));
  normalizeConfig({ rules }); // throws a readable error if a rule is invalid
  const file = config.profileFile;
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : profileHeader(config.profile);
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw new Error(tr('config.yamlFixFirst', { file: path.basename(file), error: doc.errors[0].message }));
  if (fs.existsSync(file)) writeOwnFile(`${file}.bak`, text);
  if (!doc.contents) doc.contents = doc.createNode({});
  doc.set('rules', doc.createNode(rules));
  writeOwnFile(file, doc.toString({ lineWidth: 0 }));
  engine.log('info', tr('rules.saved', { n: rules.length, profile: shownProfile(config.profile), backup: `${path.basename(file)}.bak` }));
  return reload();
}

/** Sets (or with undefined removes) a top-level key in config.yml, keeping its comments. */
function setConfigKey(key, value) {
  const text = fs.readFileSync(args.config, 'utf8');
  const doc = YAML.parseDocument(text);
  if (doc.errors.length) throw new Error(tr('config.yamlFixFirst', { file: 'config.yml', error: doc.errors[0].message }));
  if (value === undefined) doc.delete(key);
  else if (doc.has(key)) doc.set(key, value);
  else if (YAML.isMap(doc.contents)) doc.contents.items.unshift(doc.createPair(key, value)); // new keys go on top, where people look
  else doc.set(key, value);
  writeOwnFile(args.config, doc.toString({ lineWidth: 0 }));
}

/* ── Settings tab ── */
function getSettings() {
  const base = normalizeConfig(YAML.parse(fs.readFileSync(args.config, 'utf8')) || {});
  const view = settingsView(base);
  // A profile can override some shared settings; say so in the Settings tab.
  const overridden = config.profileOverrides || [];
  return { ...view, configFile: args.config, profile: config.profile, overridden, offline: args.offline };
}

function saveSettings(patch) {
  const { text, changed, restart } = applySettings(fs.readFileSync(args.config, 'utf8'), patch);
  if (!changed.length) return { ok: true, changed };
  fs.copyFileSync(args.config, `${args.config}.bak`);
  writeOwnFile(args.config, text);
  engine.log('info', tr('settings.saved', { list: changed.join(', ') }));
  const res = reload();
  if (!res.ok) return res;
  if (changed.includes('tiktok.username') && !args.offline) app.reconnectTikTok();
  return { ok: true, changed, restart };
}

/** Tries RCON settings without saving them: log in, run "list", report players online. */
async function testRcon({ host, port, password }) {
  const saved = normalizeConfig(YAML.parse(fs.readFileSync(args.config, 'utf8')) || {}).rcon;
  const opts = { host: String(host || saved.host).trim(), port: Number(port || saved.port), password: password || saved.password };
  if (!opts.password) return { ok: false, error: tr('rcon.noPassword') };
  const probe = new RconClient({ ...config.rcon, ...opts });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(tr('rcon.timeout'))), 7000);
      probe.once('connected', () => { clearTimeout(timer); resolve(); });
      probe.once('error', (err) => { clearTimeout(timer); reject(err); });
      probe.start();
    });
    const reply = await probe.command('list');
    return { ok: true, reply, players: parsePlayerList(reply) };
  } catch (err) {
    return { ok: false, error: probe.lastError || err.message };
  } finally {
    probe.stop();
  }
}

function findProfile(name) {
  const p = listProfiles(args.config).find((x) => x.name.toLowerCase() === String(name ?? '').trim().toLowerCase());
  if (!p) throw new Error(tr('profile.noSuch', { name }));
  return p;
}

/** Changes the language (en/uk/auto), remembers it in config.yml, and tells every open page. */
function setUiLanguage(value) {
  const v = String(value || '').toLowerCase();
  const lang = v === 'auto' ? 'auto' : normalizeLanguage(v);
  if (!lang) throw new Error(tr('config.language'));
  args.lang = undefined; // a --lang given at startup no longer applies
  setConfigKey('language', lang);
  setLanguage(resolveLanguage(lang));
  engine.log('info', tr('language.set'));
  forward('status', state());
  forward('language', { language: getLanguage(), setting: lang });
  return { ok: true, language: getLanguage(), setting: lang };
}

const profiles = {
  list: () => ({ active: config.profile, profiles: listProfiles(args.config).map(({ name, rules, broken }) => ({ name, rules, broken: !!broken })) }),

  switchTo(name) {
    const p = findProfile(name);
    args.profile = undefined; // a --profile given at startup no longer applies
    setConfigKey('profile', isDefaultProfile(p.name) ? undefined : p.name);
    const res = reload();
    if (res.ok) engine.log('info', tr('profile.switched', { name: shownProfile(config.profile), n: config.rules.length }));
    return res;
  },

  create(name, copyFrom) {
    const n = validateProfileName(name);
    if (isDefaultProfile(n)) throw new Error(tr('profile.reserved'));
    if (listProfiles(args.config).some((x) => x.name.toLowerCase() === n.toLowerCase())) throw new Error(tr('profile.exists', { name: n }));
    let rules = [];
    if (copyFrom) {
      const src = findProfile(copyFrom);
      rules = (YAML.parse(fs.readFileSync(src.file, 'utf8')) || {}).rules || [];
    }
    writeOwnFile(profileFile(args.config, n), profileHeader(n) + YAML.stringify({ rules }, { lineWidth: 0 }));
    engine.log('info', copyFrom ? tr('profile.copied', { name: n, from: shownProfile(copyFrom) }) : tr('profile.created', { name: n }));
    return profiles.list();
  },

  rename(from, to) {
    const src = findProfile(from);
    if (isDefaultProfile(src.name)) throw new Error(tr('profile.cantRename'));
    const n = validateProfileName(to);
    if (isDefaultProfile(n)) throw new Error(tr('profile.reserved'));
    const clash = listProfiles(args.config).find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (clash && clash.name !== src.name) throw new Error(tr('profile.exists', { name: n }));
    const wasActive = config.profile === src.name;
    lastSelfWrite = Date.now();
    fs.renameSync(src.file, profileFile(args.config, n));
    if (fs.existsSync(`${src.file}.bak`)) fs.renameSync(`${src.file}.bak`, `${profileFile(args.config, n)}.bak`);
    if (wasActive) {
      if (args.profile) args.profile = n;
      setConfigKey('profile', n);
      reload();
    }
    engine.log('info', tr('profile.renamed', { from: src.name, to: n }));
    return profiles.list();
  },

  remove(name) {
    const src = findProfile(name);
    if (isDefaultProfile(src.name)) throw new Error(tr('profile.cantDelete'));
    if (config.profile === src.name) profiles.switchTo(DEFAULT_PROFILE);
    lastSelfWrite = Date.now();
    fs.renameSync(src.file, `${src.file}.deleted`); // kept on disk in case it was a mistake
    engine.log('warn', tr('profile.deleted', { name: src.name, file: `${path.basename(src.file)}.deleted` }));
    return profiles.list();
  },
};

function reload() {
  try {
    if (!args.lang) setLanguage(resolveLanguage(YAML.parse(fs.readFileSync(args.config, 'utf8'))?.language));
    const next = loadConfig(args.config, { profile: args.profile });
    config = next;
    engine.setConfig(next);
    rcon.configure(next.rcon);
    if (!args.offline) tiktok.configure(next.tiktok);
    textures.setJar(next.textures?.jar || '');
    for (const w of next.warnings) engine.log('warn', w);
    watchConfigFiles();
    engine.log('info', tr('profile.loaded', { name: shownProfile(next.profile), n: next.rules.length }));
    forward('status', state());
    forward('rules', { profile: next.profile });
    return { ok: true, rules: next.rules.length, profile: next.profile };
  } catch (err) {
    engine.log('error', tr('config.notReloaded', { error: err.message }));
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
function previewData(lang) {
  const language = normalizeLanguage(lang) || getLanguage();
  return {
    language,
    names: textures.names(language),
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
  giftList,
  profiles,
  setLanguage: setUiLanguage,
  languages: () => LANGUAGES,
  getSettings,
  saveSettings,
  testRcon,
  language: () => getLanguage(),
  previewData,
  textures,
  giftImage,
  saveGiftImage: (name, buf) => { const ext = giftImages.save(name, buf); engine.log('info', tr('pic.uploaded', { name })); return { ok: true, ext, slug: giftSlug(name) }; },
  removeGiftImage: (name) => { giftImages.remove(name); return { ok: true }; },
  reload,
  reconnectTikTok: () => { if (!args.offline) { tiktok.stop(); tiktok.start(); } },
  quit: () => shutdown(),
};

print('ok', tr('start.started', { version: VERSION }));
print('info', tr('start.language'));
print('info', tr('start.config', { file: args.config }));
print('info', tr('start.profile', { name: shownProfile(config.profile), n: config.rules.length }));
for (const w of config.warnings) print('warn', w);
if (logFile) print('info', tr('start.logFile', { file: logFile }));
if (firstRun) {
  engine.log('warn', tr('start.firstRun', { file: args.config }));
  engine.log('warn', tr('start.firstRunHelp'));
}
if (args.dashboard && config.dashboard.enabled) await takeOverDashboardPort(config.dashboard);
rcon.start();
if (args.offline) engine.log('warn', tr('start.offline'));
else tiktok.start();
if (args.dashboard && config.dashboard.enabled) {
  dash = startDashboard(config.dashboard, app);
  dash.server.on('listening', () => {
    const shown = config.dashboard.host === '0.0.0.0' ? 'localhost' : config.dashboard.host;
    const url = `http://${shown}:${config.dashboard.port}`;
    print('ok', tr('start.dashboard', { url }));
    if (!INTERACTIVE || process.argv.includes('--open')) openInBrowser(url);
  });
}

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  print('info', tr('start.shutdown'));
  tiktok.stop();
  rcon.stop();
  dash?.close();
  for (const f of watched) fs.unwatchFile(f, onFileChange);
  setTimeout(() => process.exit(0), 200);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
