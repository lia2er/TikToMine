import fs from 'node:fs';
import nodePath from 'node:path';
import YAML from 'yaml';
import { compileAction } from '../public/actions.js';
import { tr } from './messages.js';
import { normalizeLanguage } from '../public/i18n.js';

export const EVENT_TYPES = ['gift', 'comment', 'like', 'follow', 'share', 'join', 'subscribe', 'connected'];

const DEFAULTS = {
  tiktok: {
    username: '',
    apiKey: '',
    reconnectSeconds: 30,
    streakMode: 'live',
  },
  rcon: {
    host: '127.0.0.1',
    port: 25575,
    password: '',
  },
  player: '@p',
  queue: {
    commandsPerSecond: 20,
    maxQueue: 1000,
    maxRepeat: 100,
  },
  dashboard: {
    enabled: true,
    host: '127.0.0.1',
    port: 8787,
  },
  language: 'auto', // auto (follow the computer), en or uk
  textures: {
    jar: '', // Minecraft client .jar to take preview pictures from; empty = find it automatically
  },
  rules: [],
};

function merge(base, over) {
  if (over === undefined || over === null) return structuredClone(base);
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = k in base ? merge(base[k], v) : v;
  return out;
}

const toList = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/** Validates and normalizes one rule. Throws with a readable message on error. */
export function normalizeRule(raw, index) {
  const where = `${tr('rule.where', { i: index })}${raw?.name ? ` ("${raw.name}")` : ''}`;
  if (!raw || typeof raw !== 'object') throw new Error(tr('rule.notMapping', { where }));
  const on = String(raw.on || '').toLowerCase();
  if (!EVENT_TYPES.includes(on)) {
    throw new Error(tr('rule.badOn', { where, list: EVENT_TYPES.join(', '), got: raw.on ?? '' }));
  }
  // "actions" (from the dashboard editor) are turned into commands; hand-written "commands" follow them.
  const actions = toList(raw.actions);
  const compiled = actions.map((a, i) => {
    try {
      return compileAction(a);
    } catch (e) {
      throw new Error(tr('rule.badAction', { where, i: i + 1, error: e.code ? tr(e.code, e.vars) : e.message }));
    }
  });
  const commands = [...compiled, ...toList(raw.commands)];
  if (commands.length === 0) throw new Error(tr('rule.noActions', { where }));
  for (const c of toList(raw.commands)) {
    const ok = typeof c === 'string'
      || (Array.isArray(c) && c.every((x) => typeof x === 'string' || (x && typeof x.wait === 'number')))
      || (c && typeof c === 'object' && typeof c.wait === 'number');
    if (!ok) throw new Error(tr('rule.badCommand', { where }));
  }

  const rule = {
    name: raw.name || `${on} rule #${index + 1}`,
    on,
    enabled: raw.enabled !== false,
    commands,
    randomOne: !!raw.randomOne,
    repeat: Math.max(1, Number(raw.repeat ?? 1) | 0),
    cooldown: Math.max(0, Number(raw.cooldown ?? 0)),
    userCooldown: Math.max(0, Number(raw.userCooldown ?? 0)),
    oncePerUser: raw.oncePerUser ?? (on === 'follow' || on === 'join'),
    stop: !!raw.stop,
  };

  if (on === 'gift') {
    rule.giftLabels = toList(raw.gift ?? raw.gifts).map((g) => String(g).trim());
    rule.gifts = rule.giftLabels.map((g) => g.toLowerCase());
    rule.minDiamonds = Number(raw.minDiamonds ?? 0);
    rule.maxDiamonds = raw.maxDiamonds === undefined ? Infinity : Number(raw.maxDiamonds);
    rule.perGift = raw.perGift !== false;
  }
  if (on === 'comment') {
    rule.matchMode = String(raw.matchMode || 'command').toLowerCase();
    if (!['command', 'exact', 'contains', 'regex', 'any'].includes(rule.matchMode)) {
      throw new Error(tr('rule.badMatchMode', { where }));
    }
    rule.match = toList(raw.match).map(String);
    if (rule.match.length === 0) rule.matchMode = 'any';
    if (rule.matchMode === 'regex') {
      try {
        rule.regexes = rule.match.map((m) => new RegExp(m, 'i'));
      } catch (e) {
        throw new Error(tr('rule.badRegex', { where, error: e.message }));
      }
    }
  }
  if (on === 'like') {
    rule.every = raw.every === undefined ? 0 : Math.max(1, Number(raw.every) | 0);
    rule.perUser = !!raw.perUser;
  }
  if (rule.oncePerUser && on === 'like') rule.oncePerUser = false;
  return rule;
}

export function normalizeConfig(raw) {
  const cfg = merge(DEFAULTS, raw || {});
  // Backwards-friendly alias: "minecraft:" instead of "rcon:"
  if (raw?.minecraft) cfg.rcon = merge(DEFAULTS.rcon, raw.minecraft);
  cfg.tiktok.username = String(cfg.tiktok.username || '').replace(/^.*tiktok\.com\/@?/, '').replace(/^@/, '').replace(/\/.*$/, '').trim();
  // The example's placeholders count as "not set yet".
  if (cfg.tiktok.username === 'your_tiktok_name') cfg.tiktok.username = '';
  cfg.rcon.port = Number(cfg.rcon.port);
  cfg.rcon.password = String(cfg.rcon.password ?? '');
  if (cfg.rcon.password === 'change-me') cfg.rcon.password = '';
  if (!['live', 'end'].includes(cfg.tiktok.streakMode)) {
    throw new Error(tr('config.streakMode'));
  }
  const lang = String(cfg.language ?? 'auto').trim().toLowerCase();
  if (lang !== 'auto' && lang !== '' && !normalizeLanguage(lang)) {
    throw new Error(tr('config.language'));
  }
  cfg.rules = toList(cfg.rules).map(normalizeRule);
  return cfg;
}

function readYaml(file) {
  const text = fs.readFileSync(file, 'utf8');
  try {
    return YAML.parse(text) || {};
  } catch (e) {
    throw new Error(tr('config.notYaml', { file, error: e.message }));
  }
}

// ── Profiles ────────────────────────────────────────────────────────────────
// config.yml holds the shared settings and the "Default" profile's rules.
// Other profiles live in profiles/<name>.yml next to it. A profile file has its own
// rules: and may also override player:, rcon: or queue: (e.g. for a different server).

export const DEFAULT_PROFILE = 'Default';
const PROFILE_OVERRIDABLE = ['rules', 'player', 'rcon', 'minecraft', 'queue'];

export const isDefaultProfile = (name) => !name || String(name).trim().toLowerCase() === 'default';

export function validateProfileName(name) {
  const n = String(name ?? '').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,39}$/u.test(n)) {
    throw new Error(tr('profile.badName'));
  }
  return n;
}

export const profilesDir = (configPath) => nodePath.join(nodePath.dirname(configPath), 'profiles');

export function profileFile(configPath, name) {
  return isDefaultProfile(name) ? configPath : nodePath.join(profilesDir(configPath), `${validateProfileName(name)}.yml`);
}

/** All profiles: Default first, then the files in profiles/ in alphabetical order. */
export function listProfiles(configPath) {
  const out = [{ name: DEFAULT_PROFILE, file: configPath }];
  let files = [];
  try { files = fs.readdirSync(profilesDir(configPath)); } catch { /* no profiles yet */ }
  for (const f of files.filter((x) => x.endsWith('.yml')).sort((a, b) => a.localeCompare(b))) {
    const name = f.slice(0, -4);
    try { validateProfileName(name); } catch { continue; }
    if (!isDefaultProfile(name)) out.push({ name, file: nodePath.join(profilesDir(configPath), f) });
  }
  for (const p of out) {
    try {
      const raw = readYaml(p.file);
      p.rules = Array.isArray(raw.rules) ? raw.rules.length : 0;
    } catch { p.rules = null; p.broken = true; }
  }
  return out;
}

/**
 * Loads config.yml plus the active profile.
 * @param {string} path config.yml
 * @param {{profile?: string}} [opts] profile to use instead of the one named in config.yml
 */
export function loadConfig(path, opts = {}) {
  const base = readYaml(path);
  const warnings = [];
  let name = opts.profile ?? base.profile ?? DEFAULT_PROFILE;
  let merged = base;
  const overrides = [];
  if (!isDefaultProfile(name)) {
    let file;
    try {
      file = profileFile(path, name);
    } catch (e) {
      warnings.push(tr('profile.invalid', { name, error: e.message }));
    }
    if (file && !fs.existsSync(file)) {
      warnings.push(tr('profile.notFound', { name, file }));
      file = null;
    }
    if (file) {
      const prof = readYaml(file);
      merged = { ...base };
      for (const key of PROFILE_OVERRIDABLE) {
        if (prof[key] === undefined) continue;
        if (key !== 'rules') overrides.push(key === 'minecraft' ? 'rcon' : key);
        merged[key] = key === 'rules' || typeof prof[key] !== 'object' || prof[key] === null
          ? prof[key]
          : { ...(base[key] || {}), ...prof[key] };
      }
      if (prof.rules === undefined) merged.rules = [];
    } else {
      name = DEFAULT_PROFILE;
    }
  }
  if (isDefaultProfile(name)) name = DEFAULT_PROFILE;
  const cfg = normalizeConfig(merged);
  cfg.profile = name;
  cfg.profileFile = isDefaultProfile(name) ? path : profileFile(path, name);
  cfg.warnings = warnings;
  cfg.profileOverrides = overrides;
  return cfg;
}
