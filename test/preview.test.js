import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import YAML from 'yaml';
import { buildCards, giftSlug as browserSlug } from '../public/preview.js';
import { ZipFile, Textures } from '../src/textures.js';
import { GiftImages, giftSlug, sniffImage, imageUrl } from '../src/giftimages.js';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f0b1c40000000049454e44ae426082', 'hex');

/** Writes a small zip (some entries stored, some deflated) like a Minecraft .jar. */
function writeZip(file, entries) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [i, [name, data]] of Object.entries(entries).entries()) {
    const deflate = i % 2 === 0;
    const body = deflate ? zlib.deflateRawSync(data) : data;
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(deflate ? 8 : 0, 8);
    lh.writeUInt32LE(body.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(deflate ? 8 : 0, 10);
    ch.writeUInt32LE(body.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, body);
    central.push(ch, n);
    offset += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  // Pad so it passes the "real client jar" size check
  fs.writeFileSync(file, Buffer.concat([...locals, cd, end]));
}

const T = 'assets/minecraft/textures/';

test('zip reader reads stored and deflated entries', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-zip-'));
  const file = path.join(dir, 'a.jar');
  const big = Buffer.alloc(5000, 7);
  writeZip(file, { 'a.txt': Buffer.from('hello'), 'b/c.bin': big, 'd.txt': Buffer.from('deflated '.repeat(50)) });
  const z = new ZipFile(file);
  assert.equal(z.read('a.txt').toString(), 'hello');
  assert.deepEqual(z.read('b/c.bin'), big);
  assert.equal(z.read('d.txt').toString(), 'deflated '.repeat(50));
  assert.equal(z.read('missing'), null);
  z.close();
  fs.writeFileSync(file, 'not a zip at all');
  assert.throws(() => new ZipFile(file), /not a zip/);
});

test('textures: mobs use spawn eggs, items fall back to blocks, aliases work', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-tex-'));
  const jar = path.join(dir, 'client.jar');
  const tag = (s) => Buffer.concat([PNG, Buffer.from(s)]);
  writeZip(jar, {
    [`${T}item/diamond.png`]: tag('diamond'),
    [`${T}item/zombie_spawn_egg.png`]: tag('zombie'),
    [`${T}block/tnt_side.png`]: tag('tnt'),
    [`${T}block/oak_log.png`]: tag('log'),
    [`${T}mob_effect/speed.png`]: tag('speed'),
  });
  const tex = new Textures({ cacheDir: dir, jar });
  assert.equal(tex.status().available, true);
  assert.match(tex.get('item', 'minecraft:diamond').toString(), /diamond$/);
  assert.match(tex.get('mob', 'zombie').toString(), /zombie$/);
  assert.match(tex.get('item', 'tnt').toString(), /tnt$/);
  assert.match(tex.get('item', 'oak_log').toString(), /log$/);
  assert.match(tex.get('effect', 'speed').toString(), /speed$/);
  assert.equal(tex.get('mob', 'ender_dragon'), null);
  assert.equal(tex.get('item', '../../etc/passwd'), null, 'names are cleaned, no path tricks');
});

test('textures: a jar without textures (e.g. a server jar) is not used', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-tex-'));
  const jar = path.join(dir, 'server.jar');
  writeZip(jar, { 'net/minecraft/Main.class': Buffer.from('x') });
  const tex = new Textures({ cacheDir: dir, jar });
  assert.equal(tex.status().available, false);
  assert.equal(tex.get('item', 'diamond'), null);
});

test('gift pictures: saved by name, format checked, safe file names', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-gift-'));
  const gi = new GiftImages(dir);
  assert.equal(gi.find('Rose'), null);
  assert.equal(gi.save('Rose', PNG), 'png');
  assert.equal(gi.find('rose').type, 'image/png');
  assert.deepEqual(gi.list(), ['rose']);
  assert.throws(() => gi.save('Rose', Buffer.from('<svg onload=alert(1)>')), /not a PNG/);
  gi.save('../../evil', PNG);
  assert.ok(fs.existsSync(path.join(dir, 'evil.png')));
  assert.equal(giftSlug('Finger Heart'), 'finger-heart');
  assert.equal(giftSlug('Café Ölfest!'), 'café-ölfest');
  assert.equal(browserSlug('Finger Heart'), giftSlug('Finger Heart'), 'browser and server agree on names');
  gi.remove('Rose');
  assert.equal(gi.find('Rose'), null);
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'webp');
  assert.equal(imageUrl({ urlList: ['http://x', 'https://p16.tiktokcdn.com/rose.webp'] }), 'https://p16.tiktokcdn.com/rose.webp');
  assert.equal(imageUrl({ url_list: ['https://a/b.png'] }), 'https://a/b.png');
  assert.equal(imageUrl(undefined), null);
});

test('buildCards turns the example rules into sensible preview cards', () => {
  const raw = YAML.parse(fs.readFileSync(new URL('../config.example.yml', import.meta.url), 'utf8'));
  const cards = buildCards(raw.rules, { gifts: [{ name: 'Rose', diamonds: 1 }, { name: 'Doughnut', diamonds: 30 }], giftImages: ['rose'] });
  const byName = Object.fromEntries(cards.map((c) => [c.name, c]));
  // Disabled rules and "bridge connected" are left out
  assert.ok(!cards.some((c) => c.trigger.kind === 'connected' || c.trigger.kind === 'join'));
  const rose = cards.find((c) => c.trigger.label === 'Rose');
  assert.equal(rose.trigger.coins, '1');
  assert.equal(rose.trigger.items[0].has, true);
  assert.deepEqual(rose.rewards.map((r) => r.tex), ['mob/zombie']);
  const donut = cards.find((c) => c.trigger.label === 'Doughnut');
  assert.equal(donut.random, true);
  assert.ok(donut.rewards.length >= 2);
  const big = cards.find((c) => /coins/.test(c.trigger.label));
  assert.match(big.trigger.label, /^\d+\+ coins$/);
  const likes = cards.find((c) => c.trigger.kind === 'like');
  assert.match(likes.trigger.label, /likes$/);
  assert.ok(byName['Thank gifters'] || cards.length > 5);
});

test('buildCards understands raw commands and repeat', () => {
  const cards = buildCards([
    { on: 'gift', gift: ['Rose', 'TikTok'], repeat: 3, commands: ['execute at Steve run summon minecraft:creeper ~ ~ ~', 'give @p minecraft:golden_apple 2', 'effect give @p minecraft:speed 20 1', 'weather thunder', 'time set night', 'say hi'] },
    { on: 'like', every: 500, actions: [{ type: 'message', style: 'title', text: 'x' }, { type: 'sound', sound: 'x' }] },
    { on: 'comment', match: '!boom', actions: [{ type: 'lightning', amount: 2 }], hideInPreview: true },
  ]);
  assert.equal(cards.length, 2);
  const [gift, like] = cards;
  assert.equal(gift.trigger.label, 'Rose / TikTok');
  assert.deepEqual(gift.rewards.map((r) => [r.tex || r.draw, r.count || 1]), [
    ['mob/creeper', 3], ['item/golden_apple', 6], ['effect/speed', 3], ['storm', 3], ['moon', 3],
  ]);
  assert.equal(gift.rewards[2].label, 'Speed II');
  // A rule that only sends messages/sounds shows its first one; all of them when asked
  assert.deepEqual(like.rewards.map((r) => r.draw), ['bubble']);
  const both = [{ on: 'like', every: 500, actions: [{ type: 'message', style: 'title', text: 'x' }, { type: 'give', item: 'apple' }, { type: 'sound', sound: 'x' }] }];
  assert.deepEqual(buildCards(both)[0].rewards.map((r) => r.tex || r.draw), ['item/apple']);
  assert.deepEqual(buildCards(both, { showMinor: true })[0].rewards.map((r) => r.tex || r.draw), ['bubble', 'item/apple', 'note']);
  // Only unknown custom commands: a command tile named after the rule
  assert.deepEqual(buildCards([{ name: 'Mod magic', on: 'follow', commands: 'mymod do-thing' }])[0].rewards, [{ draw: 'command', label: 'Mod magic' }]);
  // Instant effects have no duration
  assert.deepEqual(buildCards([{ on: 'share', actions: [{ type: 'effect', effect: 'instant_health', level: 2, seconds: 1 }] }])[0].rewards[0], { tex: 'effect/instant_health', label: 'Heal II', sub: '' });
});
