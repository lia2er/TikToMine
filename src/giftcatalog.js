// The list of TikTok gifts shown in the dashboard's gift picker.
//
// TikTok sends the full gift list for your region (names, coin values, pictures) when the
// bridge connects to your LIVE. It is saved to cache/gifts/catalog.json, so the picker shows
// your real gifts even when you are not live. Before your first stream, a built-in list of
// popular gifts is used instead (src/gifts.js; values are approximate).

import fs from 'node:fs';
import path from 'node:path';

export class GiftCatalog {
  constructor(file) {
    this.file = file;
    this.saved = null;
  }

  /** The list saved from your last stream: { savedAt, gifts: [{ name, diamonds, image }] } or null. */
  load() {
    if (this.saved) return this.saved;
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (Array.isArray(data?.gifts) && data.gifts.length) this.saved = data;
    } catch { /* none yet, or damaged: ignore */ }
    return this.saved;
  }

  /** Saves the list TikTok sent. Returns true when it was saved (non-empty and different). */
  save(gifts) {
    const clean = (gifts || [])
      .filter((g) => g?.name)
      .map((g) => ({ name: String(g.name), diamonds: Number(g.diamonds) || 0, ...(g.image ? { image: g.image } : {}) }));
    if (!clean.length) return false;
    const before = JSON.stringify(this.load()?.gifts || []);
    if (before === JSON.stringify(clean)) return false;
    const data = { savedAt: new Date().toISOString(), gifts: clean };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
    fs.renameSync(tmp, this.file);
    this.saved = data;
    return true;
  }
}

/**
 * The gifts to offer, cheapest first. With a real list from TikTok (live now, or saved from
 * your last stream) only those are shown, since built-in names may not exist in your region.
 * Gifts seen during the stream are always added.
 */
export function mergeGifts({ builtin = [], saved = null, live = [], seen = [] }) {
  const real = live.length ? live : saved?.gifts || [];
  const source = live.length ? 'live' : real.length ? 'saved' : 'builtin';
  const byName = new Map();
  for (const g of [...(real.length ? real : builtin), ...seen]) {
    if (!g?.name) continue;
    const key = g.name.toLowerCase();
    const prev = byName.get(key);
    byName.set(key, { name: prev?.name || g.name, diamonds: Number(g.diamonds) || prev?.diamonds || 0, image: g.image || prev?.image || null });
  }
  const gifts = [...byName.values()].sort((a, b) => a.diamonds - b.diamonds || a.name.localeCompare(b.name));
  return { source, savedAt: source === 'saved' ? saved.savedAt : null, gifts };
}
