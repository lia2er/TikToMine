// Keeps a picture of every TikTok gift on disk (cache/gifts/), so previews work even when
// you are not live. Pictures are saved automatically when TikTok sends a gift's image address,
// and you can upload your own for any gift in the dashboard.

import fs from 'node:fs';
import path from 'node:path';
import { tr } from './messages.js';

const TYPES = { png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', gif: 'image/gif' };
const MAX_BYTES = 2 * 1024 * 1024;

export function giftSlug(name) {
  const s = String(name || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return s || 'gift';
}

/** Recognises the image format from its first bytes. */
export function sniffImage(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 6 && buf.toString('ascii', 0, 3) === 'GIF') return 'gif';
  return null;
}

export class GiftImages {
  constructor(dir, log = () => {}) {
    this.dir = dir;
    this.log = log;
    this.pending = new Set();
    this.failed = new Map(); // slug -> time of last failed download
  }

  find(name) {
    const slug = giftSlug(name);
    for (const ext of Object.keys(TYPES)) {
      const file = path.join(this.dir, `${slug}.${ext}`);
      if (fs.existsSync(file)) return { file, type: TYPES[ext] };
    }
    return null;
  }

  /** Names (slugs) of all saved pictures. */
  list() {
    try {
      return fs.readdirSync(this.dir).filter((f) => /\.(png|webp|jpg|gif)$/.test(f)).map((f) => f.replace(/\.[a-z]+$/, ''));
    } catch { return []; }
  }

  save(name, buf) {
    const ext = sniffImage(buf);
    if (!ext) throw new Error(tr('pic.notImage'));
    if (buf.length > MAX_BYTES) throw new Error(tr('pic.tooBig'));
    fs.mkdirSync(this.dir, { recursive: true });
    const slug = giftSlug(name);
    for (const e of Object.keys(TYPES)) fs.rmSync(path.join(this.dir, `${slug}.${e}`), { force: true });
    fs.writeFileSync(path.join(this.dir, `${slug}.${ext}`), buf);
    return ext;
  }

  remove(name) {
    const slug = giftSlug(name);
    for (const e of Object.keys(TYPES)) fs.rmSync(path.join(this.dir, `${slug}.${e}`), { force: true });
  }

  /** Downloads a gift's picture once, in the background. */
  fetchIfMissing(name, url) {
    if (!name || !url || !/^https:\/\//.test(url)) return;
    const slug = giftSlug(name);
    if (this.pending.has(slug) || this.find(name)) return;
    const lastFail = this.failed.get(slug);
    if (lastFail && Date.now() - lastFail < 10 * 60_000) return;
    this.pending.add(slug);
    (async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        this.save(name, buf);
        this.log('info', tr('pic.saved', { name }));
      } catch (err) {
        this.failed.set(slug, Date.now());
        this.log('warn', tr('pic.failed', { name, error: err.message }));
      } finally {
        this.pending.delete(slug);
      }
    })();
  }
}

/**
 * Downloads pictures for many gifts (e.g. the whole gift list TikTok sends on connect),
 * a few at a time, skipping ones already saved. Calls onDone(savedCount) at the end.
 */
GiftImages.prototype.fetchMany = function fetchMany(items, { concurrency = 3, onDone = () => {} } = {}) {
  const todo = items.filter((g) => g?.name && /^https:\/\//.test(g.image || '') && !this.find(g.name) && !this.pending.has(giftSlug(g.name)));
  if (!todo.length) { onDone(0); return; }
  let saved = 0;
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const g = todo[next++];
      const slug = giftSlug(g.name);
      if (this.pending.has(slug)) continue;
      this.pending.add(slug);
      try {
        const res = await fetch(g.image, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        this.save(g.name, Buffer.from(await res.arrayBuffer()));
        saved++;
      } catch { this.failed.set(slug, Date.now()); } finally { this.pending.delete(slug); }
    }
  };
  Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker)).then(() => onDone(saved));
};

/** First usable URL from TikTok's image objects (live events use urlList, the gift list uses url_list). */
export function imageUrl(img) {
  const list = img?.urlList || img?.url_list || img?.mUrls || img?.urls || [];
  return list.find((u) => typeof u === 'string' && u.startsWith('https://')) || null;
}
