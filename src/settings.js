// The settings the dashboard's Settings tab can change, and how they're written to config.yml.
// Only these keys can be changed from the browser. Passwords and keys are never sent back to
// the browser: it only learns whether one is set, and an empty field keeps the saved one.

import YAML from 'yaml';
import { normalizeConfig } from './config.js';
import { tr } from './messages.js';

const int = (min, max) => (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(tr('settings.badNumber', { min, max }));
  return n;
};
const text = (max = 300) => (v) => String(v ?? '').trim().slice(0, max);

export const SETTINGS = {
  'tiktok.username': { clean: (v) => {
    const s = String(v ?? '').trim().replace(/^.*tiktok\.com\/@?/i, '').replace(/^@/, '').replace(/[/?#].*$/, '');
    if (s && !/^[A-Za-z0-9._]{2,24}$/.test(s)) throw new Error(tr('settings.badUsername'));
    return s;
  } },
  'tiktok.apiKey': { secret: true, clean: text(200) },
  'tiktok.reconnectSeconds': { clean: int(5, 3600) },
  'tiktok.streakMode': { clean: (v) => { if (!['live', 'end'].includes(v)) throw new Error(tr('config.streakMode')); return v; } },
  'rcon.host': { clean: (v) => { const s = text(253)(v); if (!s || /\s/.test(s)) throw new Error(tr('settings.badHost')); return s; } },
  'rcon.port': { clean: int(1, 65535) },
  'rcon.password': { secret: true, clean: (v) => String(v ?? '') },
  player: { clean: (v) => { const s = text(40)(v); if (!s) throw new Error(tr('settings.badPlayer')); return s; } },
  'queue.commandsPerSecond': { clean: int(1, 200) },
  'queue.maxQueue': { clean: int(10, 100000) },
  'queue.maxRepeat': { clean: int(1, 1000) },
  'dashboard.port': { restart: true, clean: int(1024, 65535) },
  'textures.jar': { clean: text(1000) },
};

const get = (obj, key) => key.split('.').reduce((o, k) => o?.[k], obj);

/** What the Settings tab shows: current values, with secrets replaced by whether they're set. */
export function settingsView(cfg) {
  const values = {};
  const secretsSet = {};
  for (const [key, def] of Object.entries(SETTINGS)) {
    if (def.secret) { secretsSet[key] = Boolean(get(cfg, key)); values[key] = ''; } else values[key] = get(cfg, key) ?? '';
  }
  return { values, secretsSet };
}

/**
 * Applies changed settings to config.yml's text, keeping its comments and everything else.
 * Unknown keys are refused; an empty secret keeps the saved one. Returns the new text, the keys
 * that changed, and whether the change needs a restart. Throws (in the user's language) if a
 * value is invalid or the result wouldn't load.
 */
export function applySettings(yamlText, patch) {
  const doc = YAML.parseDocument(yamlText);
  if (doc.errors.length) throw new Error(tr('config.yamlFixFirst', { file: 'config.yml', error: doc.errors[0].message }));
  const before = normalizeConfig(doc.toJS() || {});
  // Old configs may call the RCON section "minecraft:".
  const section = (key) => (key.startsWith('rcon.') && doc.has('minecraft') && !doc.has('rcon') ? key.replace(/^rcon\./, 'minecraft.') : key);
  const changed = [];
  const edits = [];   // values already in the file: replaced in place, nothing else touched
  const missing = []; // keys not in the file yet: added with the YAML library
  let restart = false;
  for (const [key, raw] of Object.entries(patch || {})) {
    const def = SETTINGS[key];
    if (!def) throw new Error(tr('settings.unknown', { key }));
    if (def.secret && (raw === undefined || raw === null || raw === '')) continue;
    const value = def.clean(raw);
    if (value === get(before, key)) continue;
    const path = section(key).split('.');
    const node = doc.getIn(path, true);
    if (YAML.isScalar(node) && node.range) edits.push({ start: node.range[0], end: node.range[1], text: scalarText(yamlText.slice(node.range[0], node.range[1]), value) });
    else missing.push([path, value]);
    changed.push(key);
    if (def.restart) restart = true;
  }
  let out = yamlText;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (missing.length) {
    const next = YAML.parseDocument(out);
    for (const [path, value] of missing) next.setIn(path, value);
    out = next.toString({ lineWidth: 0 });
  }
  normalizeConfig(YAML.parse(out) || {}); // must still load
  return { text: out, changed, restart };
}

/** The new value written the way the old one was ("double", 'single' or plain). */
function scalarText(oldText, value) {
  if (typeof value !== 'string') return String(value);
  if (oldText.startsWith('"')) return JSON.stringify(value);
  if (oldText.startsWith("'")) return `'${value.replace(/'/g, "''")}'`;
  const plain = YAML.stringify(value).trimEnd();
  return plain.includes('\n') ? JSON.stringify(value) : plain;
}

/** Player names from the reply to Minecraft's "list" command. */
export function parsePlayerList(reply) {
  const m = String(reply || '').match(/online:\s*(.*)$/s);
  if (!m) return [];
  return m[1].split(',').map((s) => s.trim()).filter((s) => /^[A-Za-z0-9_]{2,16}$/.test(s));
}
