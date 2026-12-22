import fs from 'node:fs';
import YAML from 'yaml';
import { compileAction } from '../public/actions.js';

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
  const where = `rules[${index}]${raw?.name ? ` ("${raw.name}")` : ''}`;
  if (!raw || typeof raw !== 'object') throw new Error(`${where} must be a mapping`);
  const on = String(raw.on || '').toLowerCase();
  if (!EVENT_TYPES.includes(on)) {
    throw new Error(`${where}: "on" must be one of ${EVENT_TYPES.join(', ')} (got "${raw.on ?? ''}")`);
  }
  // "actions" (from the dashboard editor) are turned into commands; hand-written "commands" follow them.
  const actions = toList(raw.actions);
  const compiled = actions.map((a, i) => {
    try {
      return compileAction(a);
    } catch (e) {
      throw new Error(`${where}: action ${i + 1}: ${e.message}`);
    }
  });
  const commands = [...compiled, ...toList(raw.commands)];
  if (commands.length === 0) throw new Error(`${where}: needs at least one action or entry under "commands"`);
  for (const c of toList(raw.commands)) {
    const ok = typeof c === 'string'
      || (Array.isArray(c) && c.every((x) => typeof x === 'string' || (x && typeof x.wait === 'number')))
      || (c && typeof c === 'object' && typeof c.wait === 'number');
    if (!ok) throw new Error(`${where}: each command must be a string, a list of strings, or {wait: seconds}`);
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
      throw new Error(`${where}: matchMode must be command, exact, contains, regex or any`);
    }
    rule.match = toList(raw.match).map(String);
    if (rule.match.length === 0) rule.matchMode = 'any';
    if (rule.matchMode === 'regex') {
      try {
        rule.regexes = rule.match.map((m) => new RegExp(m, 'i'));
      } catch (e) {
        throw new Error(`${where}: invalid regex: ${e.message}`);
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
    throw new Error('tiktok.streakMode must be "live" or "end"');
  }
  cfg.rules = toList(cfg.rules).map(normalizeRule);
  return cfg;
}

export function loadConfig(path) {
  const text = fs.readFileSync(path, 'utf8');
  let raw;
  try {
    raw = YAML.parse(text);
  } catch (e) {
    throw new Error(`${path} is not valid YAML: ${e.message}`);
  }
  return normalizeConfig(raw);
}
