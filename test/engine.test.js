import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine, looksLikeError } from '../src/engine.js';
import { normalizeConfig, loadConfig } from '../src/config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function setup(rules, extra = {}) {
  const sent = [];
  const rcon = { connected: true, command: async (c) => { sent.push(c); return ''; } };
  const cfg = normalizeConfig({ player: 'Steve', queue: { commandsPerSecond: 1000 }, rules, ...extra });
  return { engine: new Engine(cfg, rcon), sent, rcon };
}
const user = (id = 'u1') => ({ id, uniqueId: id, nickname: `Nick ${id}` });
const gift = (name, count = 1, diamonds = 1, u = 'u1') => ({ type: 'gift', user: user(u), gift: { id: '1', name, diamonds, count } });

test('example config is valid', () => {
  const cfg = loadConfig(path.join(ROOT, 'config.example.yml'));
  assert.ok(cfg.rules.length > 10);
});

test('gift rules match by name, repeat per gift and fill placeholders', async () => {
  const { engine, sent } = setup([
    { on: 'gift', gift: 'Rose', commands: ['summon zombie {nickname} {i}/{times}'] },
    { on: 'gift', gift: ['tiktok'], commands: ['give {player} diamond {count}'], perGift: false },
  ]);
  assert.deepEqual(engine.handle(gift('rose', 3)), ['gift rule #1']);
  engine.handle(gift('TikTok', 4));
  engine.handle(gift('Lion', 1, 29999));
  await sleep(50);
  assert.deepEqual(sent, ['summon zombie Nick u1 1/3', 'summon zombie Nick u1 2/3', 'summon zombie Nick u1 3/3', 'give Steve diamond 4']);
});

test('minDiamonds and stop', async () => {
  const { engine, sent } = setup([
    { on: 'gift', minDiamonds: 100, stop: true, perGift: false, commands: ['big'] },
    { on: 'gift', perGift: false, commands: ['any'] },
  ]);
  engine.handle(gift('Corgi', 1, 299));
  engine.handle(gift('Rose', 1, 1));
  await sleep(50);
  assert.deepEqual(sent, ['big', 'any']);
});

test('maxRepeat caps huge streaks', async () => {
  const { engine, sent } = setup([{ on: 'gift', commands: ['x'] }], { queue: { commandsPerSecond: 1000, maxRepeat: 5 } });
  engine.handle(gift('Rose', 500));
  await sleep(50);
  assert.equal(sent.length, 5);
});

test('comment matching modes and args', async () => {
  const { engine, sent } = setup([
    { on: 'comment', match: '!tnt', commands: ['tnt by {user}'] },
    { on: 'comment', match: '!say', commands: ['say {args}|{arg1}'] },
    { on: 'comment', match: 'creeper', matchMode: 'contains', commands: ['creeper'] },
    { on: 'comment', match: '^\\d+$', matchMode: 'regex', commands: ['number {comment}'] },
  ]);
  const c = (text) => engine.handle({ type: 'comment', user: user(), comment: text });
  c('!TNT please');
  c('!tntx');
  c('!say hello world');
  c('look a CREEPER');
  c('42');
  await sleep(50);
  assert.deepEqual(sent, ['tnt by u1', 'say hello world|hello', 'creeper', 'number 42']);
});

test('likes every N accumulate across events', async () => {
  const { engine, sent } = setup([{ on: 'like', every: 100, commands: ['chicken'] }]);
  const like = (n) => engine.handle({ type: 'like', user: user(), likes: n });
  for (let i = 0; i < 6; i++) like(15); // 90
  assert.equal(sent.length, 0);
  like(15); // 105 -> 1
  like(200); // 205 -> 2 more, 5 left
  await sleep(50);
  assert.equal(sent.length, 3);
});

test('cooldowns, per-user cooldowns and once per user', async () => {
  const { engine, sent } = setup([
    { on: 'comment', match: '!a', cooldown: 60, commands: ['a'] },
    { on: 'comment', match: '!b', userCooldown: 60, commands: ['b {user}'] },
    { on: 'follow', commands: ['follow {user}'] },
  ]);
  const c = (text, u) => engine.handle({ type: 'comment', user: user(u), comment: text });
  c('!a', 'x'); c('!a', 'y');
  c('!b', 'x'); c('!b', 'x'); c('!b', 'y');
  engine.handle({ type: 'follow', user: user('x') });
  engine.handle({ type: 'follow', user: user('x') });
  await sleep(50);
  assert.deepEqual(sent, ['a', 'b x', 'b y', 'follow x']);
  engine.resetState();
  c('!a', 'z');
  await sleep(20);
  assert.equal(sent.at(-1), 'a');
});

test('waits, groups and randomOne', async () => {
  const { engine, sent } = setup([
    { on: 'share', commands: ['one', { wait: 0.15 }, 'two'] },
    { on: 'follow', randomOne: true, commands: [['g1a', 'g1b'], ['g2a', 'g2b']] },
  ]);
  engine.handle({ type: 'share', user: user() });
  await sleep(50);
  assert.deepEqual(sent, ['one']);
  await sleep(200);
  assert.deepEqual(sent, ['one', 'two']);
  engine.handle({ type: 'follow', user: user() });
  await sleep(30);
  const last = sent.slice(2).join(',');
  assert.ok(last === 'g1a,g1b' || last === 'g2a,g2b', last);
});

test('commands wait in the queue while RCON is down', async () => {
  const { engine, sent, rcon } = setup([{ on: 'share', commands: ['x'] }]);
  rcon.connected = false;
  engine.handle({ type: 'share', user: user() });
  await sleep(100);
  assert.equal(sent.length, 0);
  assert.equal(engine.queue.length, 1);
  rcon.connected = true;
  await sleep(1200);
  assert.deepEqual(sent, ['x']);
});

test('invalid rules give readable errors', () => {
  assert.throws(() => normalizeConfig({ rules: [{ on: 'gifts', commands: ['x'] }] }), /"on" must be one of/);
  assert.throws(() => normalizeConfig({ rules: [{ on: 'gift' }] }), /at least one entry/);
  assert.throws(() => normalizeConfig({ rules: [{ on: 'comment', match: '(', matchMode: 'regex', commands: ['x'] }] }), /invalid regex/);
  assert.equal(normalizeConfig({ tiktok: { username: 'https://www.tiktok.com/@someone/live' } }).tiktok.username, 'someone');
});

test('recognises Minecraft error replies (taken from a real 26.4.1 server)', () => {
  assert.ok(looksLikeError('No player was found'));
  assert.ok(looksLikeError('No entity was found'));
  assert.ok(looksLikeError('Only players may be affected by this command, but the provided selector includes entitiesgive @e[type=x] diamond<--[HERE]'));
  assert.ok(looksLikeError('Unknown or incomplete command, see below for error'));
  assert.ok(!looksLikeError('Summoned new Zombie'));
  assert.ok(!looksLikeError('Set the weather to rain and thunder'));
  assert.ok(!looksLikeError(''));
});
