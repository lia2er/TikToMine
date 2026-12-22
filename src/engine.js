// Matches normalized TikTok events against rules and feeds the resulting
// Minecraft commands through a rate-limited queue to RCON.

import { EventEmitter } from 'node:events';
import { render, safeName } from './template.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Engine extends EventEmitter {
  /**
   * @param {object} config normalized config
   * @param {{command:(cmd:string)=>Promise<string>, connected:boolean}} rcon
   */
  constructor(config, rcon) {
    super();
    this.rcon = rcon;
    this.queue = [];
    this.running = false;
    this.paused = false;
    this.stats = { gifts: 0, diamonds: 0, comments: 0, likes: 0, follows: 0, shares: 0, joins: 0, subscribes: 0, commandsSent: 0, commandsFailed: 0, commandsDropped: 0 };
    this.setConfig(config);
  }

  setConfig(config) {
    this.config = config;
    // Keep runtime state (cooldowns, like counters) for rules whose name survived the reload.
    const old = this.stateByName || new Map();
    this.ruleState = new Map();
    this.stateByName = new Map();
    for (const rule of config.rules) {
      const st = old.get(rule.name) || { lastFire: 0, userLast: new Map(), users: new Set(), likeAccum: 0, userLikes: new Map() };
      this.ruleState.set(rule, st);
      this.stateByName.set(rule.name, st);
    }
  }

  setPaused(paused) {
    this.paused = paused;
    this.log('warn', paused ? 'Paused: commands will wait in the queue' : 'Resumed');
    if (!paused) this._pump();
  }

  /** Forget cooldowns, "once per user" memory and like counters (e.g. at the start of a new stream). */
  resetState() {
    this.stateByName = new Map();
    this.setConfig(this.config);
  }

  log(level, msg) {
    this.emit('log', { time: Date.now(), level, msg });
  }

  /** Called for every TikTok (or simulated) event. Returns the names of the rules that fired. */
  handle(event) {
    this._count(event);
    this.emit('tiktok', event);
    const fired = [];
    for (const rule of this.config.rules) {
      if (!rule.enabled || rule.on !== event.type) continue;
      const times = this._match(rule, event);
      if (!times) continue;
      if (!this._passCooldown(rule, event)) continue;
      fired.push(rule.name);
      this._fire(rule, event, times);
      if (rule.stop) break;
    }
    return fired;
  }

  _count(e) {
    const s = this.stats;
    switch (e.type) {
      case 'gift': s.gifts += e.gift.count; s.diamonds += e.gift.diamonds * e.gift.count; break;
      case 'comment': s.comments++; break;
      case 'like': s.likes += e.likes; break;
      case 'follow': s.follows++; break;
      case 'share': s.shares++; break;
      case 'join': s.joins++; break;
      case 'subscribe': s.subscribes++; break;
      default: break;
    }
  }

  /** Returns how many times the rule should run for this event (0 = no match). */
  _match(rule, e) {
    const st = this.ruleState.get(rule);
    const userKey = e.user?.id || e.user?.uniqueId || '?';
    if (rule.oncePerUser && st.users.has(userKey)) return 0;

    switch (rule.on) {
      case 'gift': {
        const g = e.gift;
        if (rule.gifts.length && !rule.gifts.includes(String(g.name).toLowerCase()) && !rule.gifts.includes(String(g.id))) return 0;
        if (g.diamonds < rule.minDiamonds || g.diamonds > rule.maxDiamonds) return 0;
        return (rule.perGift ? g.count : 1) * rule.repeat;
      }
      case 'comment': {
        const text = String(e.comment || '').trim();
        const lower = text.toLowerCase();
        let ok = false;
        e.args = text;
        switch (rule.matchMode) {
          case 'any': ok = true; break;
          case 'exact': ok = rule.match.some((m) => lower === m.toLowerCase()); break;
          case 'contains': ok = rule.match.some((m) => lower.includes(m.toLowerCase())); break;
          case 'regex': ok = rule.regexes.some((r) => r.test(text)); break;
          case 'command': {
            const [first, ...rest] = text.split(/\s+/);
            ok = rule.match.some((m) => first.toLowerCase() === m.toLowerCase());
            if (ok) e.args = rest.join(' ');
            break;
          }
          default: break;
        }
        return ok ? rule.repeat : 0;
      }
      case 'like': {
        if (!rule.every) return rule.repeat;
        let accum;
        if (rule.perUser) {
          accum = (st.userLikes.get(userKey) || 0) + e.likes;
        } else {
          accum = st.likeAccum + e.likes;
        }
        const times = Math.floor(accum / rule.every);
        accum %= rule.every;
        if (rule.perUser) st.userLikes.set(userKey, accum); else st.likeAccum = accum;
        return times * rule.repeat;
      }
      default:
        return rule.repeat;
    }
  }

  _passCooldown(rule, e) {
    const st = this.ruleState.get(rule);
    const now = Date.now();
    const userKey = e.user?.id || e.user?.uniqueId || '?';
    if (rule.cooldown && now - st.lastFire < rule.cooldown * 1000) return false;
    if (rule.userCooldown && now - (st.userLast.get(userKey) || 0) < rule.userCooldown * 1000) return false;
    st.lastFire = now;
    if (rule.userCooldown) st.userLast.set(userKey, now);
    if (rule.oncePerUser) st.users.add(userKey);
    return true;
  }

  _vars(e, i, times) {
    const u = e.user || {};
    const words = String(e.args || '').split(/\s+/).filter(Boolean);
    return {
      player: this.config.player,
      user: u.uniqueId || u.nickname || 'viewer',
      nickname: u.nickname || u.uniqueId || 'viewer',
      userId: u.id || '',
      safeUser: safeName(u.uniqueId || u.nickname),
      giftName: e.gift?.name ?? '',
      giftId: e.gift?.id ?? '',
      count: e.gift?.count ?? e.likes ?? 1,
      diamonds: e.gift?.diamonds ?? 0,
      totalDiamonds: e.gift ? e.gift.diamonds * e.gift.count : 0,
      comment: e.comment ?? '',
      args: e.args ?? '',
      arg1: words[0] ?? '',
      arg2: words[1] ?? '',
      arg3: words[2] ?? '',
      likes: e.likes ?? 0,
      totalLikes: e.totalLikes ?? 0,
      subMonth: e.subMonth ?? 0,
      viewers: e.viewers ?? 0,
      i: i + 1,
      times,
    };
  }

  _fire(rule, e, times) {
    const cap = this.config.queue.maxRepeat;
    if (times > cap) {
      this.log('warn', `"${rule.name}" wanted to run ${times}x, capped at queue.maxRepeat=${cap}`);
      times = cap;
    }
    this.log('info', `▶ ${rule.name} ← ${describe(e)}${times > 1 ? ` ×${times}` : ''}`);
    const snapshot = { ...e };
    (async () => {
      for (let i = 0; i < times; i++) {
        let entries = rule.commands;
        if (rule.randomOne) entries = [entries[Math.floor(Math.random() * entries.length)]];
        const vars = this._vars(snapshot, i, times);
        for (const entry of entries.flat()) {
          if (entry && typeof entry === 'object' && 'wait' in entry) {
            await sleep(entry.wait * 1000);
          } else {
            this.enqueue(render(entry, vars), rule.name);
          }
        }
      }
    })().catch((err) => this.log('error', `${rule.name}: ${err.message}`));
  }

  enqueue(cmd, source = 'manual') {
    const max = this.config.queue.maxQueue;
    if (this.queue.length >= max) {
      this.queue.shift();
      this.stats.commandsDropped++;
      if (this.stats.commandsDropped % 50 === 1) this.log('warn', `Command queue full (${max}); dropping oldest commands`);
    }
    this.queue.push({ cmd, source });
    this._pump();
  }

  clearQueue() {
    const n = this.queue.length;
    this.queue = [];
    this.log('warn', `Cleared ${n} queued command(s)`);
    return n;
  }

  async _pump() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.length && !this.paused) {
        if (!this.rcon.connected) {
          await sleep(1000);
          continue;
        }
        const item = this.queue.shift();
        const started = Date.now();
        try {
          const reply = await this.rcon.command(item.cmd);
          // RCON has no error flag, so recognise Minecraft's error replies by their text.
          const ok = !looksLikeError(reply);
          if (ok) this.stats.commandsSent++; else this.stats.commandsFailed++;
          this.emit('command', { time: Date.now(), cmd: item.cmd, source: item.source, reply, ok });
        } catch (err) {
          if (!this.rcon.connected) {
            this.queue.unshift(item); // retry once the server is back
            continue;
          }
          this.stats.commandsFailed++;
          this.emit('command', { time: Date.now(), cmd: item.cmd, source: item.source, reply: err.message, ok: false });
        }
        const gap = 1000 / Math.max(1, this.config.queue.commandsPerSecond);
        const left = gap - (Date.now() - started);
        if (left > 0) await sleep(left);
      }
    } finally {
      this.running = false;
    }
  }
}

const ERROR_REPLY = /<--\[HERE\]|^Unknown or incomplete command|^Unknown (command|item|entity|effect|block)|^No (player|entity|targets?) (was |were )?found|^Only players may|^Incorrect argument|^Expected |^Invalid |^Can't /i;

export function looksLikeError(reply) {
  return ERROR_REPLY.test(String(reply || '').replace(/§./g, '').trim());
}

export function describe(e) {
  const who = e.user?.nickname || e.user?.uniqueId || 'viewer';
  switch (e.type) {
    case 'gift': return `${who} sent ${e.gift.count}× ${e.gift.name} (${e.gift.diamonds} coin${e.gift.diamonds === 1 ? "" : "s"} each)`;
    case 'comment': return `${who}: ${e.comment}`;
    case 'like': return `${who} liked ×${e.likes}`;
    case 'follow': return `${who} followed`;
    case 'share': return `${who} shared the stream`;
    case 'join': return `${who} joined`;
    case 'subscribe': return `${who} subscribed`;
    case 'connected': return 'connected to the LIVE';
    default: return e.type;
  }
}
