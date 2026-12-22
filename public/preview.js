// Draws "gift → reward" preview cards from the rules, for the dashboard (PNG export) and the
// OBS overlay page. Minecraft pictures come from /tex/... (the user's own game files), gift
// pictures from /gift-image/... ; anything missing falls back to a drawn icon.

import { createT } from './i18n.js';

export const DEFAULT_OPTIONS = {
  width: 900,
  columns: 2,
  scale: 1,
  background: 'transparent', // transparent | dark
  title: '',
  showCoins: true,
  showNames: false,
  showMinor: false,          // also show messages and sounds
  cardOpacity: 0.85,
};

const toList = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const idOf = (s) => String(s || '').toLowerCase().trim().replace(/^minecraft:/, '').replace(/\s+/g, '_');
const pretty = (s) => idOf(s).split('_').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
// Language for the card text and Minecraft names, set by buildCards (which runs synchronously).
let T = createT('en');
let NAMES = null;
const nameOf = (kind, id) => NAMES?.[kind]?.[idOf(id)] || pretty(id);
const INSTANT = new Set(['instant_health', 'instant_damage', 'saturation']);
function effectReward(effect, level, seconds) {
  const id = idOf(effect);
  const name = T.has(`eff.${id}`) ? T(`eff.${id}`) : nameOf('effect', id);
  return { tex: `effect/${id}`, label: `${name}${level > 1 ? ' ' + roman(level) : ''}`, sub: INSTANT.has(id) || !seconds ? '' : T('card.seconds', { n: seconds }) };
}
const roman = (n) => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] || String(n);

export function giftSlug(name) {
  const s = String(name || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'gift';
}

const ACCENT = { gift: '#fe2c55', like: '#ff4d6d', comment: '#6fb3ff', follow: '#4fd1a5', share: '#2ec4d6', subscribe: '#f5b83d', join: '#9aa3b5' };

// ── Rules → cards ────────────────────────────────────────────────────────────────────────

/** Rewards a raw Minecraft command gives, recognised from its text. */
function fromCommand(cmd) {
  const c = String(cmd).replace(/^\//, '');
  let m;
  if ((m = /\bsummon\s+(?:minecraft:)?([a-z0-9_]+)/.exec(c))) {
    if (m[1] === 'lightning_bolt') return { draw: 'bolt', label: T('card.lightning') };
    if (m[1] === 'tnt') return { tex: 'item/tnt', label: nameOf('item', 'tnt') };
    return { tex: `mob/${m[1]}`, label: nameOf('mob', m[1]), letter: true };
  }
  if ((m = /^give\s+\S+\s+(?:minecraft:)?([a-z0-9_]+)(?:\[[^\]]*\])?(?:\s+(\d+))?/.exec(c))) return { tex: `item/${m[1]}`, label: nameOf('item', m[1]), count: Number(m[2] || 1) };
  if ((m = /^effect\s+give\s+\S+\s+(?:minecraft:)?([a-z0-9_]+)(?:\s+(\d+))?(?:\s+(\d+))?/.exec(c))) return effectReward(m[1], Number(m[3] || 0) + 1, m[2]);
  if ((m = /^weather\s+(clear|rain|thunder)/.exec(c))) return weatherIcon(m[1]);
  if ((m = /^time\s+set\s+(\w+)/.exec(c))) return timeIcon(m[1]);
  // Things viewers notice but that aren't really a reward: shown only when nothing else is.
  if (/^(tellraw|title|say|me|msg|tell|w)\b/.test(c) || /\brun\s+(tellraw|title|say)\b/.test(c)) return { draw: 'bubble', label: /title/.test(c) ? T('card.title') : T('card.shoutout'), minor: true };
  if (/\bplaysound\b/.test(c)) return { draw: 'note', label: T('card.sound'), minor: true };
  if (/\bparticle\s+(?:minecraft:)?([a-z0-9_]+)/.test(c)) return { draw: /heart/.test(c) ? 'heart' : 'star', label: T('card.particles'), minor: true };
  return null;
}

const weatherIcon = (w) => ({ draw: w === 'clear' ? 'sun' : w === 'thunder' ? 'storm' : 'cloud', label: T(w === 'clear' ? 'card.clear' : w === 'thunder' ? 'card.storm' : 'card.rain') });
const timeIcon = (t) => ({
  draw: /night|midnight|1[3-9]\d{3}|2[0-3]\d{3}/.test(t) ? 'moon' : 'sun',
  label: /night|midnight/.test(t) ? T('card.night') : /noon/.test(t) ? T('card.noon') : /day/.test(t) ? T('card.day') : T('card.time', { t }),
});

function rewardsOf(action) {
  const n = (v, d = 1) => Math.max(1, Number(v) || d);
  switch (action.type) {
    case 'spawn': return [{ tex: `mob/${idOf(action.mob)}`, label: nameOf('mob', action.mob), count: n(action.amount), letter: true }];
    case 'give': return [{ tex: `item/${idOf(action.item)}`, label: nameOf('item', action.item), count: n(action.amount) }];
    case 'effect': return [effectReward(action.effect, n(action.level), n(action.seconds, 30))];
    case 'tnt': return [{ tex: 'item/tnt', label: nameOf('item', 'tnt'), count: n(action.amount) }];
    case 'lightning': return [{ draw: 'bolt', label: T('card.lightning'), count: n(action.amount) }];
    case 'weather': return [weatherIcon(action.weather)];
    case 'time': return [timeIcon(action.time)];
    case 'message': return [{ draw: 'bubble', label: action.style === 'chat' ? T('card.shoutout') : T('card.title'), minor: true }];
    case 'sound': return [{ draw: 'note', label: T('card.sound'), minor: true }];
    case 'command': return String(action.command || '').split(/\r?\n/).map(fromCommand).filter(Boolean);
    default: return [];
  }
}

/** Raw rules (as in config.yml) → cards to draw. */
/**
 * @param {object} [opts] gifts (names and coin values), giftImages (saved picture names), showMinor,
 *   t (translator from i18n.js, default English), names (Minecraft names from /api/mc-names)
 */
export function buildCards(rules, { gifts = [], giftImages = [], showMinor = false, t, names } = {}) {
  T = t || createT('en');
  NAMES = names || null;
  const locale = T.lang === 'uk' ? 'uk-UA' : 'en-US';
  const coinsOf = (name) => gifts.find((g) => g.name.toLowerCase() === String(name).toLowerCase())?.diamonds;
  const haveImg = new Set(giftImages);
  const cards = [];
  for (const r of rules || []) {
    if (r.enabled === false || r.hideInPreview || r.on === 'connected') continue;
    const trigger = { kind: r.on, items: [] };
    switch (r.on) {
      case 'gift': {
        const names = toList(r.gift ?? r.gifts).map(String);
        const lo = Number(r.minDiamonds) || 0;
        const hi = r.maxDiamonds === undefined || r.maxDiamonds === null || r.maxDiamonds === '' ? null : Number(r.maxDiamonds);
        if (names.length) {
          trigger.items = names.slice(0, 3).map((g) => ({ gift: g, has: haveImg.has(giftSlug(g)), draw: 'gift' }));
          trigger.label = names.length > 3 ? `${names.slice(0, 3).join(' / ')} …` : names.join(' / ');
          const coins = names.map(coinsOf).filter((c) => c !== undefined);
          if (coins.length === names.length) trigger.coins = Math.min(...coins) === Math.max(...coins) ? `${coins[0]}` : `${Math.min(...coins)}–${Math.max(...coins)}`;
        } else if (lo || hi !== null) {
          trigger.items = [{ draw: 'coin' }];
          trigger.label = hi !== null ? T('card.coinsRange', { lo, hi }) : T('card.coinsMin', { n: lo });
          trigger.sub = T('card.anyGiftSub');
        } else {
          trigger.items = [{ draw: 'gift' }];
          trigger.label = T('card.anyGift');
        }
        break;
      }
      case 'like':
        trigger.items = [{ draw: 'heart' }];
        trigger.label = Number(r.every) > 0 ? T('card.likes', { count: Number(r.every), n: Number(r.every).toLocaleString(locale) }) : T('card.likesPlain');
        if (r.perUser) trigger.sub = T('card.perViewer');
        break;
      case 'comment': {
        const m = toList(r.match).map(String);
        trigger.items = [{ draw: 'bubble' }];
        trigger.label = (r.matchMode || 'command') === 'any' || !m.length ? T('card.anyComment') : m.slice(0, 2).join(' / ');
        trigger.sub = T('card.typeInChat');
        break;
      }
      case 'follow': trigger.items = [{ draw: 'follow' }]; trigger.label = T('card.follow'); break;
      case 'share': trigger.items = [{ draw: 'share' }]; trigger.label = T('card.share'); break;
      case 'subscribe': trigger.items = [{ draw: 'star' }]; trigger.label = T('card.subscribe'); break;
      case 'join': trigger.items = [{ draw: 'user' }]; trigger.label = T('card.join'); break;
      default: continue;
    }
    const actions = [...toList(r.actions), ...toList(r.commands).flatMap((c) => (typeof c === 'string' ? [{ type: 'command', command: c }] : Array.isArray(c) ? [{ type: 'command', command: c.join('\n') }] : []))];
    const random = !!r.randomOne;
    const repeat = Math.max(1, Number(r.repeat) || 1);
    const all = actions.flatMap((a) => rewardsOf(a));
    const major = all.filter((x) => !x.minor);
    // Messages and sounds only show when asked, or when the rule does nothing else.
    let rewards = showMinor || !major.length ? all : major;
    if (!random && repeat > 1) rewards = rewards.map((x) => (x.minor ? x : { ...x, count: (x.count || 1) * repeat }));
    if (!rewards.length) rewards = [{ draw: 'command', label: r.name || T('card.surprise') }];
    if (!showMinor && rewards.every((x) => x.minor) && rewards.length > 1) rewards = rewards.slice(0, 1);
    cards.push({ name: r.name || '', trigger, rewards, random });
  }
  return cards;
}

// ── Picture loading ──────────────────────────────────────────────────────────────────────

const imgCache = new Map();
function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    }));
  }
  return imgCache.get(url);
}

async function loadAll(cards, base) {
  const jobs = [];
  for (const c of cards) {
    for (const it of c.trigger.items) {
      // Ask for missing gift pictures too: the bridge then fetches them from TikTok if it can.
      if (it.gift) jobs.push(loadImage(`${base}/gift-image/${encodeURIComponent(it.gift)}?v=${it.has ? 1 : 0}`).then((img) => { it.img = img; }));
    }
    for (const r of c.rewards) if (r.tex) jobs.push(loadImage(`${base}/tex/${r.tex}.png`).then((img) => { r.img = img; }));
  }
  await Promise.all(jobs);
}

// ── Drawing ──────────────────────────────────────────────────────────────────────────────

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function poly(ctx, x, y, s, pts) {
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * s, y + py * s) : ctx.moveTo(x + px * s, y + py * s)));
  ctx.closePath();
}

/** Simple drawn icons in a size×size box. */
function drawIcon(ctx, kind, x, y, s, label = '') {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (kind) {
    case 'heart':
      ctx.fillStyle = '#ff3b5c';
      ctx.beginPath();
      ctx.moveTo(x + s / 2, y + s * 0.9);
      ctx.bezierCurveTo(x + s * 0.05, y + s * 0.6, x, y + s * 0.25, x + s * 0.25, y + s * 0.15);
      ctx.bezierCurveTo(x + s * 0.4, y + s * 0.08, x + s / 2, y + s * 0.2, x + s / 2, y + s * 0.3);
      ctx.bezierCurveTo(x + s / 2, y + s * 0.2, x + s * 0.6, y + s * 0.08, x + s * 0.75, y + s * 0.15);
      ctx.bezierCurveTo(x + s, y + s * 0.25, x + s * 0.95, y + s * 0.6, x + s / 2, y + s * 0.9);
      ctx.fill();
      break;
    case 'bolt':
      ctx.fillStyle = '#ffd23f';
      poly(ctx, x, y, s, [[0.58, 0.04], [0.18, 0.56], [0.45, 0.56], [0.36, 0.96], [0.82, 0.4], [0.55, 0.4], [0.68, 0.04]]);
      ctx.fill();
      break;
    case 'star': {
      ctx.fillStyle = '#f5b83d';
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.2 : 0.46;
        pts.push([0.5 + Math.cos(a) * r, 0.53 + Math.sin(a) * r]);
      }
      poly(ctx, x, y, s, pts);
      ctx.fill();
      break;
    }
    case 'coin':
      ctx.fillStyle = '#f5b83d';
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.44, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c98a12'; ctx.lineWidth = s * 0.06;
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.32, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#c98a12'; ctx.font = `800 ${s * 0.42}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('C', x + s / 2, y + s * 0.53);
      break;
    case 'gift':
      ctx.fillStyle = '#fe2c55';
      roundRect(ctx, x + s * 0.12, y + s * 0.4, s * 0.76, s * 0.52, s * 0.06); ctx.fill();
      ctx.fillStyle = '#ff6b86';
      roundRect(ctx, x + s * 0.06, y + s * 0.26, s * 0.88, s * 0.18, s * 0.05); ctx.fill();
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(x + s * 0.44, y + s * 0.26, s * 0.12, s * 0.66);
      ctx.beginPath(); ctx.ellipse(x + s * 0.36, y + s * 0.2, s * 0.13, s * 0.08, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + s * 0.64, y + s * 0.2, s * 0.13, s * 0.08, -0.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'bubble':
      ctx.fillStyle = '#6fb3ff';
      roundRect(ctx, x + s * 0.06, y + s * 0.12, s * 0.88, s * 0.6, s * 0.16); ctx.fill();
      poly(ctx, x, y, s, [[0.25, 0.68], [0.2, 0.92], [0.46, 0.7]]); ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (const cx of [0.3, 0.5, 0.7]) { ctx.beginPath(); ctx.arc(x + s * cx, y + s * 0.42, s * 0.06, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'user':
    case 'follow':
      ctx.fillStyle = kind === 'follow' ? '#4fd1a5' : '#9aa3b5';
      ctx.beginPath(); ctx.arc(x + s * 0.4, y + s * 0.32, s * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + s * 0.4, y + s * 0.86, s * 0.32, s * 0.28, 0, Math.PI, 0); ctx.fill();
      if (kind === 'follow') {
        ctx.strokeStyle = '#4fd1a5'; ctx.lineWidth = s * 0.1;
        ctx.beginPath(); ctx.moveTo(x + s * 0.82, y + s * 0.2); ctx.lineTo(x + s * 0.82, y + s * 0.5); ctx.moveTo(x + s * 0.67, y + s * 0.35); ctx.lineTo(x + s * 0.97, y + s * 0.35); ctx.stroke();
      }
      break;
    case 'share':
      ctx.fillStyle = '#2ec4d6';
      poly(ctx, x, y, s, [[0.55, 0.12], [0.95, 0.45], [0.55, 0.78], [0.55, 0.58], [0.1, 0.62], [0.22, 0.32], [0.55, 0.32]]);
      ctx.fill();
      break;
    case 'sun':
      ctx.fillStyle = '#ffcc33'; ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = s * 0.07;
      ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s * 0.22, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath(); ctx.moveTo(x + s / 2 + Math.cos(a) * s * 0.32, y + s / 2 + Math.sin(a) * s * 0.32);
        ctx.lineTo(x + s / 2 + Math.cos(a) * s * 0.45, y + s / 2 + Math.sin(a) * s * 0.45); ctx.stroke();
      }
      break;
    case 'moon':
      ctx.fillStyle = '#dfe6ff';
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.38, Math.PI * 0.32, Math.PI * 1.68, false);
      ctx.arc(x + s * 0.68, y + s * 0.42, s * 0.3, Math.PI * 1.48, Math.PI * 0.52, true);
      ctx.closePath(); ctx.fill();
      break;
    case 'cloud':
    case 'storm':
      ctx.fillStyle = kind === 'storm' ? '#8f9bb3' : '#c9d3e6';
      for (const [cx, cy, r] of [[0.32, 0.5, 0.18], [0.52, 0.38, 0.22], [0.72, 0.52, 0.16]]) { ctx.beginPath(); ctx.arc(x + s * cx, y + s * cy, s * r, 0, Math.PI * 2); ctx.fill(); }
      roundRect(ctx, x + s * 0.14, y + s * 0.5, s * 0.74, s * 0.18, s * 0.09); ctx.fill();
      if (kind === 'storm') { ctx.fillStyle = '#ffd23f'; poly(ctx, x, y, s, [[0.52, 0.6], [0.38, 0.8], [0.5, 0.8], [0.44, 0.98], [0.64, 0.74], [0.52, 0.74], [0.6, 0.6]]); ctx.fill(); }
      else { ctx.strokeStyle = '#6fb3ff'; ctx.lineWidth = s * 0.06; for (const dx of [0.3, 0.5, 0.7]) { ctx.beginPath(); ctx.moveTo(x + s * dx, y + s * 0.76); ctx.lineTo(x + s * (dx - 0.05), y + s * 0.92); ctx.stroke(); } }
      break;
    case 'note':
      ctx.fillStyle = '#c7a6ff';
      ctx.beginPath(); ctx.ellipse(x + s * 0.32, y + s * 0.75, s * 0.15, s * 0.11, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(x + s * 0.43, y + s * 0.15, s * 0.07, s * 0.6);
      poly(ctx, x, y, s, [[0.43, 0.15], [0.78, 0.25], [0.78, 0.4], [0.5, 0.32]]); ctx.fill();
      break;
    case 'random':
      ctx.fillStyle = '#c7a6ff';
      roundRect(ctx, x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.8, s * 0.16); ctx.fill();
      ctx.fillStyle = '#1b1530'; ctx.font = `800 ${s * 0.6}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x + s / 2, y + s * 0.54);
      break;
    case 'letter': {
      ctx.fillStyle = '#3a4252';
      roundRect(ctx, x + s * 0.06, y + s * 0.06, s * 0.88, s * 0.88, s * 0.16); ctx.fill();
      ctx.fillStyle = '#e6e8ec'; ctx.font = `800 ${s * 0.5}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((label || '?')[0].toUpperCase(), x + s / 2, y + s * 0.53);
      break;
    }
    default: // command / unknown
      ctx.fillStyle = '#2a3140';
      roundRect(ctx, x + s * 0.06, y + s * 0.14, s * 0.88, s * 0.72, s * 0.12); ctx.fill();
      ctx.fillStyle = '#4fd1a5'; ctx.font = `800 ${s * 0.34}px ui-monospace, monospace`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('>_', x + s / 2, y + s * 0.52);
  }
  ctx.restore();
}

/** Draws a Minecraft texture (pixel art, first animation frame) or a gift picture (smooth). */
function drawPicture(ctx, img, x, y, s, pixelated) {
  ctx.save();
  ctx.imageSmoothingEnabled = !pixelated;
  const sw = img.naturalWidth || img.width;
  const sh = Math.min(img.naturalHeight || img.height, sw); // animated textures are vertical strips
  const k = Math.min(s / sw, s / sh);
  const w = sw * k;
  const h = sh * k;
  ctx.drawImage(img, 0, 0, sw, sh, x + (s - w) / 2, y + (s - h) / 2, w, h);
  ctx.restore();
}

function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t + '…';
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Splits a label into at most two lines that fit maxW at this font, or returns null. */
function twoLines(ctx, str, maxW) {
  const words = String(str).split(' ');
  if (words.length < 2) return null;
  for (let i = words.length - 1; i > 0; i--) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    if (ctx.measureText(a).width <= maxW && ctx.measureText(b).width <= maxW) return [a, b];
  }
  return null;
}

function text(ctx, str, x, y, { size, weight = 700, color = '#ffffff', align = 'left', maxW = 9999, shadow = true, minSize = size }) {
  ctx.save();
  // Shrink long text down to minSize before cutting it off with "…"
  let fs = size;
  ctx.font = `${weight} ${fs}px ${FONT}`;
  while (fs > minSize && ctx.measureText(str).width > maxW) {
    fs = Math.max(minSize, fs - 0.5);
    ctx.font = `${weight} ${fs}px ${FONT}`;
  }
  size = fs;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = size * 0.25; ctx.shadowOffsetY = size * 0.06; }
  ctx.fillStyle = color;
  ctx.fillText(fitText(ctx, str, maxW), x, y);
  ctx.restore();
}

function countBadge(ctx, n, x, y, size) {
  if (!n || n <= 1) return;
  ctx.save();
  ctx.font = `900 ${size}px system-ui, sans-serif`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = size * 0.28;
  ctx.strokeStyle = 'rgba(0,0,0,.85)';
  ctx.strokeText(`×${n}`, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`×${n}`, x, y);
  ctx.restore();
}

/**
 * Measures and draws the cards. Returns { width, height } in CSS pixels.
 * @param {HTMLCanvasElement} canvas
 * @param {object[]} cards from buildCards
 * @param {object} options see DEFAULT_OPTIONS
 * @param {{pixelRatio?:number, base?:string, t?:Function}} [env] t: translator for "one of" etc.
 */
export async function drawPreview(canvas, cards, options = {}, env = {}) {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const s = Math.max(0.3, Number(o.scale) || 1);
  const cols = Math.max(1, Math.min(4, Number(o.columns) || 1));
  const W = Math.max(240, Number(o.width) || 900);
  const pad = 16 * s;
  const gap = 12 * s;
  const cardH = 96 * s;
  const titleH = o.title ? 52 * s : 0;
  const rows = Math.ceil(cards.length / cols) || 1;
  const H = Math.round(pad * 2 + titleH + rows * cardH + (rows - 1) * gap);
  const ratio = env.pixelRatio || 1;

  await loadAll(cards, env.base || '');

  canvas.width = Math.round(W * ratio);
  canvas.height = Math.round(H * ratio);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (o.background === 'dark') { ctx.fillStyle = '#101216'; ctx.fillRect(0, 0, W, H); }

  if (o.title) text(ctx, o.title, W / 2, pad + 36 * s, { size: 30 * s, weight: 800, align: 'center', maxW: W - pad * 2 });
  if (!cards.length) {
    text(ctx, (env.t || createT('en'))('card.empty'), W / 2, pad + titleH + cardH / 2 + 8 * s, { size: 18 * s, align: 'center', color: '#c7ccd6' });
    return { width: W, height: H };
  }

  const cardW = (W - pad * 2 - gap * (cols - 1)) / cols;
  cards.forEach((card, i) => {
    const cx = pad + (i % cols) * (cardW + gap);
    const cy = pad + titleH + Math.floor(i / cols) * (cardH + gap);
    drawCard(ctx, card, cx, cy, cardW, cardH, s, o, env.t || createT('en'));
  });
  return { width: W, height: H };
}

function drawCard(ctx, card, x, y, w, h, s, o, tx) {
  const accent = ACCENT[card.trigger.kind] || '#4fd1a5';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)';
  ctx.shadowBlur = 10 * s;
  ctx.fillStyle = `rgba(22,25,31,${Math.max(0, Math.min(1, Number(o.cardOpacity)))})`;
  roundRect(ctx, x, y, w, h, 14 * s);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, 14 * s);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 5 * s, h);
  ctx.restore();

  // Trigger: up to 3 pictures overlapping, then name and coins
  const t = card.trigger;
  const icon = 56 * s;
  const ix = x + 16 * s;
  const iy = y + (h - icon) / 2;
  const n = t.items.length;
  const step = n > 1 ? icon * 0.55 : 0;
  t.items.forEach((it, k) => {
    const px = ix + k * step;
    if (it.img) drawPicture(ctx, it.img, px, iy, icon, false);
    else drawIcon(ctx, it.draw || 'gift', px, iy, icon);
  });
  const textX = ix + icon + step * Math.max(0, n - 1) + 12 * s;
  const leftW = Math.min(w * 0.5, Math.max(w * 0.38, 230 * s));
  const textMax = x + leftW - textX - 8 * s;
  const hasSub = (o.showCoins && t.coins) || t.sub;
  // Long names (common in Ukrainian) go on two lines when there is room, otherwise shrink.
  ctx.font = `800 ${15 * s}px ${FONT}`;
  const split = !hasSub && ctx.measureText(t.label).width > textMax ? twoLines(ctx, t.label, textMax) : null;
  if (split) {
    text(ctx, split[0], textX, y + h / 2 - 3 * s, { size: 16 * s, minSize: 14 * s, weight: 800, maxW: textMax });
    text(ctx, split[1], textX, y + h / 2 + 16 * s, { size: 16 * s, minSize: 14 * s, weight: 800, maxW: textMax });
  } else {
    text(ctx, t.label, textX, y + h / 2 + (hasSub ? 0 : 7 * s), { size: 19 * s, minSize: 13 * s, weight: 800, maxW: textMax });
  }
  if (o.showCoins && t.coins) {
    drawIcon(ctx, 'coin', textX, y + h / 2 + 8 * s, 16 * s);
    text(ctx, `${t.coins}${t.sub ? ` · ${t.sub}` : ''}`, textX + 20 * s, y + h / 2 + 22 * s, { size: 14 * s, minSize: 11 * s, weight: 700, color: '#f5c55a', maxW: textMax - 20 * s });
  } else if (t.sub) {
    text(ctx, t.sub, textX, y + h / 2 + 22 * s, { size: 14 * s, minSize: 11 * s, weight: 600, color: '#aeb5c2', maxW: textMax });
  }

  // Arrow
  const ax = x + leftW + 4 * s;
  ctx.save();
  ctx.fillStyle = '#c7ccd6';
  poly(ctx, ax, y + h / 2 - 9 * s, s, [[0, 5], [12, 5], [12, 0], [22, 9], [12, 18], [12, 13], [0, 13]]);
  ctx.fill();
  ctx.restore();

  // Rewards
  let rx = ax + 34 * s;
  const right = x + w - 12 * s;
  const top = y + (o.showNames && card.name ? 12 * s : 10 * s);
  if (card.random) {
    drawIcon(ctx, 'random', rx, top + 2 * s, 30 * s);
    text(ctx, tx('card.oneOf'), rx + 15 * s, top + 48 * s, { size: 11 * s, weight: 700, color: '#c7a6ff', align: 'center' });
    rx += 36 * s;
  }
  const nr = card.rewards.length;
  const slot = Math.min(80 * s, Math.max(60 * s, (right - rx) / nr));
  const r = Math.min(44 * s, slot - 18 * s);
  const fit = Math.max(1, Math.floor((right - rx) / slot));
  const shown = nr > fit ? card.rewards.slice(0, Math.max(1, fit - 1)) : card.rewards;
  shown.forEach((rw, k) => {
    const sx = rx + k * slot + (slot - r) / 2;
    if (rw.img) drawPicture(ctx, rw.img, sx, top, r, true);
    else drawIcon(ctx, rw.letter || rw.tex ? (rw.draw || 'letter') : rw.draw, sx, top, r, rw.label);
    countBadge(ctx, rw.count, sx + r + 4 * s, top + r + 2 * s, 17 * s);
    const lw = slot - 4 * s;
    ctx.font = `700 ${11.5 * s}px ${FONT}`;
    const wrap = !rw.sub && ctx.measureText(rw.label).width > lw ? twoLines(ctx, rw.label, lw) : null;
    if (wrap) {
      text(ctx, wrap[0], sx + r / 2, top + r + 16 * s, { size: 11.5 * s, weight: 700, align: 'center', maxW: lw });
      text(ctx, wrap[1], sx + r / 2, top + r + 29 * s, { size: 11.5 * s, weight: 700, align: 'center', maxW: lw });
    } else {
      text(ctx, rw.label, sx + r / 2, top + r + 18 * s, { size: 12.5 * s, minSize: 10.5 * s, weight: 700, align: 'center', maxW: lw });
    }
    if (rw.sub) text(ctx, rw.sub, sx + r / 2, top + r + 32 * s, { size: 11 * s, weight: 600, align: 'center', color: '#aeb5c2', maxW: lw });
  });
  if (shown.length < card.rewards.length) {
    text(ctx, `+${card.rewards.length - shown.length}`, rx + shown.length * slot + slot / 2, top + r / 2 + 8 * s, { size: 20 * s, weight: 800, align: 'center', color: '#c7ccd6' });
  }
  if (o.showNames && card.name) text(ctx, card.name, x + w - 12 * s, y + h - 6 * s, { size: 10.5 * s, weight: 600, align: 'right', color: '#8b93a3', maxW: w / 2 });
}
