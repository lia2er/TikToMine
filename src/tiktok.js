// Connects to a TikTok LIVE and turns raw webcast messages into simple, normalized events:
//   { type: 'gift'|'comment'|'like'|'follow'|'share'|'join'|'subscribe'|'connected',
//     user: { id, uniqueId, nickname }, ... }

import { EventEmitter } from 'node:events';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import { imageUrl } from './giftimages.js';
import { tr } from './messages.js';

export function normalizeUser(u) {
  return {
    id: String(u?.userId ?? u?.id ?? ''),
    uniqueId: u?.uniqueId || u?.displayId || '',
    nickname: u?.nickname || u?.uniqueId || u?.displayId || '',
  };
}

/**
 * Turns the stream of TikTok gift messages into "this many gifts were just sent".
 * Streakable gifts (Rose, TikTok, ...) arrive as repeated messages with a growing
 * repeatCount and a final one with repeatEnd set.
 *   mode "live": emit each increase right away (5 roses tapped quickly -> 1+1+2+1 ...)
 *   mode "end":  emit once when the streak ends, with the full count
 */
export class GiftStreaks {
  constructor(mode = 'live') {
    this.mode = mode;
    this.streaks = new Map();
  }

  /** @returns {number} how many new gifts this message represents (0 = nothing to do yet) */
  process(msg) {
    const gift = msg.gift || msg.giftDetails || {};
    const streakable = gift.type === 1 || gift.giftType === 1 || gift.combo === true;
    const repeat = Math.max(1, Number(msg.repeatCount) || 1);
    if (!streakable) return repeat;

    const user = msg.user?.userId ?? msg.user?.id ?? msg.user?.uniqueId ?? '?';
    const key = `${user}:${msg.giftId}:${msg.groupId ?? ''}`;
    const now = Date.now();
    this._gc(now);
    const prev = this.streaks.get(key)?.count || 0;
    const ended = Boolean(msg.repeatEnd);

    if (this.mode === 'end') {
      if (!ended) {
        this.streaks.set(key, { count: repeat, at: now });
        return 0;
      }
      this.streaks.delete(key);
      return repeat;
    }

    const delta = Math.max(0, repeat - prev);
    if (ended) this.streaks.delete(key);
    else this.streaks.set(key, { count: Math.max(prev, repeat), at: now });
    return delta;
  }

  _gc(now) {
    if (this.streaks.size < 200) return;
    for (const [k, v] of this.streaks) if (now - v.at > 120_000) this.streaks.delete(k);
  }
}

export class TikTokSource extends EventEmitter {
  constructor(cfg) {
    super();
    this.cfg = cfg;
    this.state = 'stopped';
    this.lastError = null;
    this.streaks = new GiftStreaks(cfg.streakMode);
    this.seen = new Set();
    this.seenOrder = [];
    this.totalLikes = 0;
    this.viewers = 0;
    this.timer = null;
    this.conn = null;
    this.seenGifts = new Map();
  }

  /** The gift list TikTok sent for this stream (names and coin values), if connected. */
  giftCatalog() {
    const list = this.conn?.availableGifts;
    if (!Array.isArray(list)) return [];
    return list
      .map((g) => ({ name: g.name, diamonds: Number(g.diamond_count ?? g.diamondCount ?? 0), image: imageUrl(g.image || g.icon) }))
      .filter((g) => g.name);
  }

  /** Where TikTok serves this gift's picture, if we have seen it in the gift list or a gift event. */
  giftImageUrl(name) {
    const key = String(name || '').toLowerCase();
    return this.seenGifts.get(key)?.image || this.giftCatalog().find((g) => g.name.toLowerCase() === key)?.image || null;
  }

  configure(cfg) {
    const changed = cfg.username !== this.cfg.username || cfg.apiKey !== this.cfg.apiKey;
    this.cfg = cfg;
    this.streaks.mode = cfg.streakMode;
    if (changed && this.active) {
      this.stop();
      this.start();
    }
  }

  start() {
    this.active = true;
    if (!this.cfg.username) {
      this.state = 'stopped';
      this.lastError = tr('tt.noUser');
      this.emit('status');
      return;
    }
    this.stopped = false;
    this._connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    try { this.conn?.disconnect(); } catch { /* ignore */ }
    this.conn = null;
    this.state = 'stopped';
    this.lastError = null;
    this.emit('status');
  }

  _retry(reason) {
    if (this.stopped) return;
    this.state = 'waiting';
    this.lastError = reason;
    this.emit('status');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._connect(), this.cfg.reconnectSeconds * 1000);
  }

  _dedupe(msg) {
    const id = msg?.common?.msgId;
    if (!id || id === '0') return false;
    if (this.seen.has(id)) return true;
    this.seen.add(id);
    this.seenOrder.push(id);
    if (this.seenOrder.length > 5000) this.seen.delete(this.seenOrder.shift());
    return false;
  }

  async _connect() {
    if (this.stopped) return;
    this.state = 'connecting';
    this.emit('status');
    const options = {
      // Do not replay chat/gifts that happened before we connected.
      processInitialData: false,
      enableExtendedGiftInfo: true,
    };
    if (this.cfg.apiKey) options.apiKey = this.cfg.apiKey;
    const conn = new TikTokLiveConnection(this.cfg.username, options);
    this.conn = conn;
    this._wire(conn);
    try {
      const state = await conn.connect();
      if (this.conn !== conn) return;
      this.state = 'connected';
      this.lastError = null;
      this.roomId = state?.roomId;
      this.emit('status');
      const catalog = this.giftCatalog();
      if (catalog.length) this.emit('catalog', catalog);
      this.emit('event', { type: 'connected', user: { id: '', uniqueId: this.cfg.username, nickname: this.cfg.username } });
    } catch (err) {
      if (this.conn !== conn) return;
      const name = err?.constructor?.name || '';
      const msg = name === 'UserOfflineError'
        ? tr('tt.offline', { user: this.cfg.username })
        : `${name ? name + ': ' : ''}${err?.message || err}`;
      this._retry(tr('tt.retry', { error: msg, n: this.cfg.reconnectSeconds }));
    }
  }

  _wire(conn) {
    const emit = (e) => this.emit('event', e);
    const guard = (fn) => (msg) => {
      if (this.conn !== conn || this._dedupe(msg)) return;
      try { fn(msg); } catch (err) { this.emit('warn', tr('tt.badEvent', { error: err.message })); }
    };

    conn.on(WebcastEvent.GIFT, guard((msg) => {
      const count = this.streaks.process(msg);
      if (!count) return;
      const g = msg.gift || {};
      const ext = msg.extendedGiftInfo || {};
      const gift = {
        id: String(msg.giftId ?? g.id ?? ''),
        name: g.name || ext.name || `Gift ${msg.giftId}`,
        diamonds: Number(g.diamondCount ?? ext.diamond_count ?? 0),
        count,
      };
      // Remember real gift names, so the rule editor can offer them.
      const image = imageUrl(g.image) || imageUrl(ext.image);
      this.seenGifts.set(gift.name.toLowerCase(), { name: gift.name, diamonds: gift.diamonds, image });
      if (image) this.emit('giftImage', { name: gift.name, url: image });
      emit({ type: 'gift', user: normalizeUser(msg.user), gift });
    }));

    conn.on(WebcastEvent.CHAT, guard((msg) => emit({ type: 'comment', user: normalizeUser(msg.user), comment: msg.comment ?? msg.content ?? '' })));

    conn.on(WebcastEvent.LIKE, guard((msg) => {
      const likes = Number(msg.likeCount ?? msg.count ?? 1);
      this.totalLikes = Number(msg.totalLikeCount ?? msg.total ?? this.totalLikes + likes);
      emit({ type: 'like', user: normalizeUser(msg.user), likes, totalLikes: this.totalLikes });
    }));

    conn.on(WebcastEvent.FOLLOW, guard((msg) => emit({ type: 'follow', user: normalizeUser(msg.user) })));
    conn.on(WebcastEvent.SHARE, guard((msg) => emit({ type: 'share', user: normalizeUser(msg.user) })));
    conn.on(WebcastEvent.MEMBER, guard((msg) => emit({ type: 'join', user: normalizeUser(msg.user) })));
    conn.on(WebcastEvent.SUB_NOTIFY, guard((msg) => emit({ type: 'subscribe', user: normalizeUser(msg.user), subMonth: Number(msg.subMonth || 1) })));
    conn.on(WebcastEvent.ROOM_USER, (msg) => {
      this.viewers = Number(msg.viewerCount ?? msg.totalUser ?? msg.total ?? this.viewers);
      this.emit('status');
    });

    conn.on(WebcastEvent.STREAM_END, () => {
      if (this.conn !== conn) return;
      this._retry(tr('tt.ended'));
    });
    conn.on(ControlEvent.DISCONNECTED, (info) => {
      if (this.conn !== conn || this.stopped) return;
      this._retry(tr('tt.retry', { error: `${tr('tt.disconnected')}${info?.reason ? ` (${info.reason})` : ''}`, n: this.cfg.reconnectSeconds }));
    });
    conn.on(ControlEvent.ERROR, (err) => {
      // Errors while connecting are reported once by _connect(); only surface errors on a live connection.
      if (this.conn !== conn || this.state !== 'connected') return;
      const text = err?.exception?.message || err?.info || err?.message || String(err);
      this.emit('warn', `TikTok: ${text}`);
    });
  }
}
