import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { GiftCatalog, mergeGifts } from '../src/giftcatalog.js';
import { GiftImages } from '../src/giftimages.js';
import { GIFTS } from '../src/gifts.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mcb-gifts-'));
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da6364f8ff3f0005fe02fea7d6a4a40000000049454e44ae426082', 'hex');

test('the gift list from TikTok is saved and read back', () => {
  const dir = tmp();
  const file = path.join(dir, 'gifts', 'catalog.json');
  const cat = new GiftCatalog(file);
  assert.equal(cat.load(), null);
  assert.equal(cat.save([]), false, 'an empty list is not saved');
  assert.equal(cat.save([{ name: 'Rose', diamonds: '1', image: 'https://x/rose.webp' }, { name: '' }, { name: 'Galaxy', diamonds: 1000 }]), true);
  assert.equal(cat.save([{ name: 'Rose', diamonds: 1, image: 'https://x/rose.webp' }, { name: 'Galaxy', diamonds: 1000 }]), false, 'unchanged list is not rewritten');
  const again = new GiftCatalog(file).load();
  assert.deepEqual(again.gifts, [{ name: 'Rose', diamonds: 1, image: 'https://x/rose.webp' }, { name: 'Galaxy', diamonds: 1000 }]);
  assert.ok(!Number.isNaN(Date.parse(again.savedAt)));
  fs.writeFileSync(file, '{broken');
  assert.equal(new GiftCatalog(file).load(), null, 'a damaged file is ignored');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('which gifts the picker offers', () => {
  // Nothing from TikTok yet: the built-in list, cheapest first.
  let r = mergeGifts({ builtin: GIFTS });
  assert.equal(r.source, 'builtin');
  assert.equal(r.gifts.length, GIFTS.length);
  assert.ok(r.gifts.every((g, i) => i === 0 || r.gifts[i - 1].diamonds <= g.diamonds));

  // Saved from the last stream: only the real gifts (built-in names may not exist in the region),
  // plus gifts seen during this session.
  const saved = { savedAt: '2026-12-20T10:00:00.000Z', gifts: [{ name: 'Rosa', diamonds: 10, image: 'https://x/rosa' }, { name: 'Rose', diamonds: 1 }] };
  r = mergeGifts({ builtin: GIFTS, saved, seen: [{ name: 'Mystery', diamonds: 7 }, { name: 'rose', diamonds: 1, image: 'https://x/rose' }] });
  assert.equal(r.source, 'saved');
  assert.equal(r.savedAt, saved.savedAt);
  assert.deepEqual(r.gifts.map((g) => g.name), ['Rose', 'Mystery', 'Rosa']);
  assert.equal(r.gifts[0].image, 'https://x/rose', 'a picture seen live fills in a missing one');

  // Live now: the live list wins over the saved one.
  r = mergeGifts({ builtin: GIFTS, saved, live: [{ name: 'Lion', diamonds: 29999 }] });
  assert.equal(r.source, 'live');
  assert.deepEqual(r.gifts.map((g) => g.name), ['Lion']);
  assert.equal(r.savedAt, null);
});

test('pictures for the whole gift list are downloaded a few at a time', async (t) => {
  const dir = tmp();
  const images = new GiftImages(dir);
  images.save('Rose', PNG); // already saved: must not be downloaded again
  const asked = [];
  let running = 0;
  let maxRunning = 0;
  t.mock.method(globalThis, 'fetch', async (url) => {
    asked.push(url);
    running++; maxRunning = Math.max(maxRunning, running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    if (url.includes('broken')) return new Response('nope', { status: 404 });
    return new Response(PNG, { status: 200 });
  });
  const list = [
    { name: 'Rose', image: 'https://cdn/rose.png' },
    { name: 'Galaxy', image: 'https://cdn/galaxy.png' },
    { name: 'Lion', image: 'https://cdn/lion.png' },
    { name: 'Swan', image: 'https://cdn/swan.png' },
    { name: 'Broken', image: 'https://cdn/broken.png' },
    { name: 'Plain http', image: 'http://cdn/plain.png' },
    { name: 'No picture' },
  ];
  const saved = await new Promise((resolve) => images.fetchMany(list, { concurrency: 2, onDone: resolve }));
  assert.equal(saved, 3);
  assert.deepEqual(asked.sort(), ['https://cdn/broken.png', 'https://cdn/galaxy.png', 'https://cdn/lion.png', 'https://cdn/swan.png']);
  assert.ok(maxRunning <= 2, `at most 2 downloads at once (saw ${maxRunning})`);
  assert.ok(images.find('Galaxy') && images.find('Lion') && images.find('Swan'));
  assert.equal(images.find('Broken'), null);
  // Nothing left to do: finishes at once with 0.
  assert.equal(await new Promise((resolve) => images.fetchMany(list.slice(0, 4), { onDone: resolve })), 0);
  fs.rmSync(dir, { recursive: true, force: true });
});
