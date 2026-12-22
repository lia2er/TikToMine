// Ready-made actions for the rule editor, and how each becomes Minecraft commands.
// Shared by the bridge (src/config.js) and the dashboard (live preview), so both always agree.
//
// Each action compiles to ONE rule entry: a command string, a group (array of commands),
// or { wait: seconds }. With "randomOne", the rule picks one entry, so e.g. "spawn 3 zombies"
// stays together as one choice.
//
// Syntax targets current Java Edition (1.21.5 and newer). Use a "command" action for anything else.

export const MOBS = [
  'zombie', 'skeleton', 'creeper', 'spider', 'cave_spider', 'enderman', 'witch', 'slime', 'phantom',
  'blaze', 'ghast', 'piglin', 'piglin_brute', 'hoglin', 'zoglin', 'vindicator', 'evoker', 'pillager',
  'ravager', 'vex', 'husk', 'stray', 'drowned', 'wither_skeleton', 'silverfish', 'endermite', 'breeze',
  'bogged', 'warden', 'wither', 'ender_dragon', 'iron_golem', 'snow_golem', 'wolf', 'cat', 'pig', 'cow',
  'sheep', 'chicken', 'horse', 'llama', 'goat', 'fox', 'panda', 'parrot', 'bee', 'axolotl', 'frog',
  'allay', 'villager', 'armadillo', 'camel', 'sniffer', 'happy_ghast',
];

export const ITEMS = [
  'diamond', 'emerald', 'gold_ingot', 'iron_ingot', 'netherite_ingot', 'golden_apple', 'enchanted_golden_apple',
  'cooked_beef', 'bread', 'cake', 'totem_of_undying', 'ender_pearl', 'arrow', 'tnt', 'oak_log', 'cobblestone',
  'diamond_sword', 'diamond_pickaxe', 'netherite_sword', 'bow', 'shield', 'elytra', 'firework_rocket',
  'experience_bottle', 'water_bucket', 'lava_bucket', 'cobweb', 'dirt',
];

export const EFFECTS = [
  'speed', 'slowness', 'haste', 'mining_fatigue', 'strength', 'instant_health', 'instant_damage', 'jump_boost',
  'nausea', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'blindness',
  'night_vision', 'hunger', 'weakness', 'poison', 'wither', 'health_boost', 'absorption', 'saturation',
  'glowing', 'levitation', 'slow_falling', 'darkness', 'wind_charged', 'weaving', 'oozing', 'infested',
];

export const SOUNDS = [
  'entity.player.levelup', 'entity.experience_orb.pickup', 'block.note_block.pling', 'entity.ender_dragon.growl',
  'entity.wither.spawn', 'entity.generic.explode', 'entity.lightning_bolt.thunder', 'ui.toast.challenge_complete',
  'entity.villager.yes', 'entity.cat.ambient', 'entity.goat.screaming.ambient', 'block.bell.use',
];

export const COLORS = ['white', 'yellow', 'gold', 'red', 'dark_red', 'green', 'dark_green', 'aqua', 'dark_aqua',
  'blue', 'dark_blue', 'light_purple', 'dark_purple', 'gray', 'dark_gray', 'black'];

/** Field definitions drive the editor form. type: text | number | select | bool | textarea */
export const ACTION_TYPES = {
  spawn: {
    label: 'Spawn mob',
    fields: [
      { key: 'mob', label: 'Mob', type: 'text', list: 'mobs', default: 'zombie' },
      { key: 'amount', label: 'How many', type: 'number', min: 1, max: 50, default: 1 },
      { key: 'nameTag', label: 'Name it after the viewer', type: 'bool', default: true },
      { key: 'distance', label: 'Distance from you (blocks)', type: 'number', min: 0, max: 30, default: 3 },
      { key: 'nbt', label: 'Extra NBT (advanced, optional)', type: 'text', default: '', placeholder: 'e.g. IsBaby:1b' },
    ],
  },
  give: {
    label: 'Give item',
    fields: [
      { key: 'item', label: 'Item', type: 'text', list: 'items', default: 'diamond' },
      { key: 'amount', label: 'How many', type: 'number', min: 1, max: 6400, default: 1 },
    ],
  },
  effect: {
    label: 'Potion effect',
    fields: [
      { key: 'effect', label: 'Effect', type: 'text', list: 'effects', default: 'speed' },
      { key: 'seconds', label: 'Seconds', type: 'number', min: 1, max: 100000, default: 30 },
      { key: 'level', label: 'Level', type: 'number', min: 1, max: 255, default: 1 },
    ],
  },
  tnt: {
    label: 'Drop TNT',
    fields: [
      { key: 'amount', label: 'How many', type: 'number', min: 1, max: 20, default: 1 },
      { key: 'fuse', label: 'Fuse (seconds)', type: 'number', min: 0, max: 30, default: 3 },
      { key: 'height', label: 'Height above you', type: 'number', min: 0, max: 50, default: 4 },
    ],
  },
  lightning: {
    label: 'Lightning strike',
    fields: [
      { key: 'amount', label: 'How many', type: 'number', min: 1, max: 20, default: 1 },
      { key: 'distance', label: 'Distance from you (blocks, 0 = on you)', type: 'number', min: 0, max: 30, default: 4 },
    ],
  },
  message: {
    label: 'Message / title',
    fields: [
      { key: 'style', label: 'Show as', type: 'select', options: { chat: 'Chat message (everyone)', title: 'Big title', subtitle: 'Title + subtitle', actionbar: 'Action bar' }, default: 'chat' },
      { key: 'text', label: 'Text', type: 'text', default: '{nickname} sent {giftName}!' },
      { key: 'subtext', label: 'Subtitle', type: 'text', default: '', showIf: { style: 'subtitle' } },
      { key: 'color', label: 'Color', type: 'select', options: Object.fromEntries(COLORS.map((c) => [c, c.replace('_', ' ')])), default: 'gold' },
    ],
  },
  sound: {
    label: 'Play sound',
    fields: [
      { key: 'sound', label: 'Sound', type: 'text', list: 'sounds', default: 'entity.player.levelup' },
      { key: 'volume', label: 'Volume', type: 'number', min: 0.1, max: 10, step: 0.1, default: 1 },
      { key: 'pitch', label: 'Pitch (0.5 to 2)', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 },
    ],
  },
  weather: {
    label: 'Weather',
    fields: [
      { key: 'weather', label: 'Weather', type: 'select', options: { clear: 'Clear', rain: 'Rain', thunder: 'Thunderstorm' }, default: 'thunder' },
      { key: 'seconds', label: 'Seconds', type: 'number', min: 1, max: 100000, default: 120 },
    ],
  },
  time: {
    label: 'Time of day',
    fields: [
      { key: 'time', label: 'Set time to', type: 'select', options: { day: 'Day', noon: 'Noon', night: 'Night', midnight: 'Midnight' }, default: 'night' },
    ],
  },
  wait: {
    label: 'Wait',
    fields: [{ key: 'seconds', label: 'Seconds', type: 'number', min: 0.1, max: 600, step: 0.1, default: 2 }],
  },
  command: {
    label: 'Custom command(s)',
    fields: [{ key: 'command', label: 'Minecraft commands, one per line (no /)', type: 'textarea', default: 'say Hello {nickname}!' }],
  },
};

const num = (v, def, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, n));
};

/** Resource ids like "zombie" or "minecraft:zombie"; anything odd falls back to the default. */
function id(v, def) {
  const s = String(v ?? '').trim().toLowerCase().replace(/\s+/g, '_');
  if (!/^[a-z0-9_.-]+(:[a-z0-9_./-]+)?$/.test(s)) return `minecraft:${def}`;
  return s.includes(':') ? s : `minecraft:${s}`;
}

/** Text the streamer typed, for inside "..." in a JSON text component. Placeholders stay as they are. */
function jsonText(v) {
  return String(v ?? '').replace(/[\r\n]+/g, ' ').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Puts N things around the player at the given distance, spread evenly in a circle. */
function around(i, n, distance) {
  if (!distance) return '~ ~ ~';
  const a = (2 * Math.PI * i) / Math.max(1, n) + (n === 1 ? Math.PI / 4 : 0);
  const r = (x) => Math.round(x * 10) / 10;
  return `~${r(Math.cos(a) * distance)} ~ ~${r(Math.sin(a) * distance)}`;
}

/** An error the bridge and the dashboard can show in the user's language (see i18n.js). */
function coded(code, message, vars) {
  const err = new Error(message);
  err.code = code;
  err.vars = vars;
  return err;
}

/** @returns {string | string[] | {wait:number}} */
export function compileAction(a) {
  const t = a?.type;
  const def = (key) => ACTION_TYPES[t]?.fields.find((f) => f.key === key)?.default;
  switch (t) {
    case 'spawn': {
      const n = num(a.amount, 1, 1, 50) | 0;
      const dist = num(a.distance, 3, 0, 30);
      const tags = [];
      if (a.nameTag !== false) tags.push('CustomName:"{nickname}"', 'CustomNameVisible:1b');
      const extra = String(a.nbt ?? '').trim().replace(/^\{|\}$/g, '').trim();
      if (extra) tags.push(extra);
      const nbt = tags.length ? ` {${tags.join(',')}}` : '';
      const mob = id(a.mob, 'zombie');
      const cmds = [];
      for (let i = 0; i < n; i++) cmds.push(`execute at {player} run summon ${mob} ${around(i, n, dist)}${nbt}`);
      return cmds.length === 1 ? cmds[0] : cmds;
    }
    case 'give':
      return `give {player} ${id(a.item, 'diamond')} ${num(a.amount, 1, 1, 6400) | 0}`;
    case 'effect':
      return `effect give {player} ${id(a.effect, 'speed')} ${num(a.seconds, 30, 1, 100000) | 0} ${(num(a.level, 1, 1, 255) | 0) - 1}`;
    case 'tnt': {
      const n = num(a.amount, 1, 1, 20) | 0;
      const fuse = Math.round(num(a.fuse, 3, 0, 30) * 20);
      const h = num(a.height, 4, 0, 50);
      const cmds = [];
      for (let i = 0; i < n; i++) {
        const pos = n === 1 ? `~ ~${h} ~` : around(i, n, 2).replace(' ~ ', ` ~${h} `);
        cmds.push(`execute at {player} run summon minecraft:tnt ${pos} {fuse:${fuse}}`);
      }
      return cmds.length === 1 ? cmds[0] : cmds;
    }
    case 'lightning': {
      const n = num(a.amount, 1, 1, 20) | 0;
      const dist = num(a.distance, 4, 0, 30);
      const cmds = [];
      for (let i = 0; i < n; i++) cmds.push(`execute at {player} run summon minecraft:lightning_bolt ${around(i, n, dist)}`);
      return cmds.length === 1 ? cmds[0] : cmds;
    }
    case 'message': {
      const color = COLORS.includes(a.color) ? a.color : 'gold';
      const text = `{"text":"${jsonText(a.text ?? def('text'))}","color":"${color}"}`;
      switch (a.style) {
        case 'title': return `title {player} title ${text}`;
        case 'subtitle': return [
          `title {player} subtitle {"text":"${jsonText(a.subtext)}","color":"white"}`,
          `title {player} title ${text}`,
        ];
        case 'actionbar': return `title {player} actionbar ${text}`;
        default: return `tellraw @a ${text}`;
      }
    }
    case 'sound':
      return `execute at {player} run playsound ${id(a.sound, 'entity.player.levelup')} master {player} ~ ~ ~ ${num(a.volume, 1, 0.1, 10)} ${num(a.pitch, 1, 0.5, 2)}`;
    case 'weather':
      return `weather ${['clear', 'rain', 'thunder'].includes(a.weather) ? a.weather : 'thunder'} ${num(a.seconds, 120, 1, 100000) | 0}`;
    case 'time':
      return `time set ${['day', 'noon', 'night', 'midnight'].includes(a.time) ? a.time : 'night'}`;
    case 'wait':
      return { wait: num(a.seconds, 2, 0.1, 600) };
    case 'command': {
      const lines = String(a.command ?? '').split(/\r?\n/).map((l) => l.trim().replace(/^\//, '')).filter(Boolean);
      if (lines.length === 0) throw coded('action.empty', 'A custom command action is empty');
      return lines.length === 1 ? lines[0] : lines;
    }
    default:
      throw coded('action.unknown', `Unknown action type "${t}"`, { type: t });
  }
}

/** Turns a rule's hand-written "commands:" into editor actions, so old rules open in the editor. */
export function commandsToActions(commands) {
  const list = commands === undefined || commands === null ? [] : Array.isArray(commands) ? commands : [commands];
  return list.map((c) => {
    if (c && typeof c === 'object' && !Array.isArray(c) && 'wait' in c) return { type: 'wait', seconds: c.wait };
    if (Array.isArray(c)) return { type: 'command', command: c.filter((x) => typeof x === 'string').join('\n') };
    return { type: 'command', command: String(c) };
  });
}

/** A new action with default settings; t (from i18n.js) translates the default texts. */
export function defaultAction(type, t) {
  const a = { type };
  for (const f of ACTION_TYPES[type].fields) {
    const key = `default.${type}.${f.key}`;
    a[f.key] = t?.has?.(key) ? t(key) : f.default;
  }
  return a;
}
