import { test } from 'node:test';
import assert from 'node:assert/strict';
import YAML from 'yaml';

import { applySettings, settingsView, parsePlayerList } from '../src/settings.js';
import { normalizeConfig } from '../src/config.js';
import { setLanguage } from '../src/messages.js';

setLanguage('en');
const CONFIG = `# my settings
tiktok:
  # my handle
  username: "your_tiktok_name"
  apiKey: ""
rcon:
  host: 127.0.0.1
  port: 25575
  password: "secret-1"   # from server.properties
player: "Steve"
rules:
  - { on: gift, gift: Rose, commands: ["say hi"] }
`;

test('the Settings tab never receives passwords or keys', () => {
  const view = settingsView(normalizeConfig(YAML.parse(CONFIG)));
  assert.equal(view.values['rcon.password'], '');
  assert.equal(view.secretsSet['rcon.password'], true);
  assert.equal(view.values['tiktok.apiKey'], '');
  assert.equal(view.secretsSet['tiktok.apiKey'], false);
  assert.equal(view.values['tiktok.username'], '', 'the example placeholder counts as not set');
  assert.equal(view.values.player, 'Steve');
  assert.equal(view.values['rcon.port'], 25575);
});

test('saving settings keeps comments and other content', () => {
  const { text, changed, restart } = applySettings(CONFIG, {
    'tiktok.username': 'https://www.tiktok.com/@my.stream_1/live',
    'rcon.port': '25580',
    'rcon.password': '',         // empty: keep the saved password
    'queue.maxRepeat': 50,       // section not in the file yet: created
    player: 'Steve',             // unchanged: not counted
  });
  assert.deepEqual(changed.sort(), ['queue.maxRepeat', 'rcon.port', 'tiktok.username']);
  assert.equal(restart, false);
  for (const kept of ['# my settings', '# my handle', '# from server.properties', 'say hi']) assert.ok(text.includes(kept), kept);
  const cfg = normalizeConfig(YAML.parse(text));
  assert.equal(cfg.tiktok.username, 'my.stream_1');
  assert.equal(cfg.rcon.port, 25580);
  assert.equal(cfg.rcon.password, 'secret-1');
  assert.equal(cfg.queue.maxRepeat, 50);
  assert.equal(cfg.rules.length, 1);
});

test('a new password replaces the old one; a dashboard port change needs a restart', () => {
  const { text, restart } = applySettings(CONFIG, { 'rcon.password': 'new pass', 'dashboard.port': 9000 });
  assert.equal(restart, true);
  const cfg = normalizeConfig(YAML.parse(text));
  assert.equal(cfg.rcon.password, 'new pass');
  assert.equal(cfg.dashboard.port, 9000);
});

test('bad values and unknown settings are refused with a clear message', () => {
  assert.throws(() => applySettings(CONFIG, { 'rcon.port': 70000 }), /whole number from 1 to 65535/);
  assert.throws(() => applySettings(CONFIG, { 'tiktok.username': 'not a name!' }), /TikTok name/);
  assert.throws(() => applySettings(CONFIG, { 'rcon.host': '' }), /address/);
  assert.throws(() => applySettings(CONFIG, { player: '  ' }), /Minecraft name/);
  assert.throws(() => applySettings(CONFIG, { 'tiktok.streakMode': 'sometimes' }), /streakMode/);
  assert.throws(() => applySettings(CONFIG, { 'dashboard.host': '0.0.0.0' }), /can't be changed here/);
  assert.throws(() => applySettings(CONFIG, { rules: [] }), /can't be changed here/);
  assert.throws(() => applySettings('a: [unclosed', { player: 'x' }), /config\.yml/);
});

test('old configs with "minecraft:" instead of "rcon:" are updated in place', () => {
  const old = 'minecraft:\n  host: 10.0.0.5\n  password: pw\nrules: []\n';
  const { text } = applySettings(old, { 'rcon.port': 25599 });
  const raw = YAML.parse(text);
  assert.equal(raw.rcon, undefined);
  assert.equal(raw.minecraft.port, 25599);
  assert.equal(normalizeConfig(raw).rcon.host, '10.0.0.5');
});

test('players online are read from the reply to "list"', () => {
  assert.deepEqual(parsePlayerList('There are 2 of a max of 20 players online: Steve, Alex_99'), ['Steve', 'Alex_99']);
  assert.deepEqual(parsePlayerList('There are 0 of a max of 20 players online: '), []);
  assert.deepEqual(parsePlayerList('Unknown command'), []);
});

test('only the changed values are rewritten: spacing, quotes and flow lists stay as they were', () => {
  const file = 'queue:\n  commandsPerSecond: 20   # speed\n  maxRepeat: 100          # cap\nrcon:\n  password: \'old\'\nplayer: Steve\nrules:\n  - { on: comment, match: ["!a", "!b"], commands: ["say {comment}"] }\n';
  const { text } = applySettings(file, { 'queue.commandsPerSecond': 15, 'rcon.password': "it's new", player: 'Alex 2' });
  assert.equal(text, 'queue:\n  commandsPerSecond: 15   # speed\n  maxRepeat: 100          # cap\nrcon:\n  password: \'it\'\'s new\'\nplayer: Alex 2\nrules:\n  - { on: comment, match: ["!a", "!b"], commands: ["say {comment}"] }\n');
  assert.equal(normalizeConfig(YAML.parse(text)).rcon.password, "it's new");
});
