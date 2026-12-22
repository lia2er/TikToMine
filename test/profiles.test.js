import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, listProfiles, profileFile, validateProfileName } from '../src/config.js';

function tmpConfig(base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmb-prof-'));
  const file = path.join(dir, 'config.yml');
  fs.writeFileSync(file, base);
  return { dir, file };
}

const BASE = `
tiktok: { username: streamer }
rcon: { host: 127.0.0.1, port: 25575, password: secret }
player: Steve
rules:
  - { name: Default rose, on: gift, gift: Rose, commands: "say default" }
`;

test('without a profile, config.yml rules are used', () => {
  const { file } = tmpConfig(BASE);
  const cfg = loadConfig(file);
  assert.equal(cfg.profile, 'Default');
  assert.equal(cfg.profileFile, file);
  assert.deepEqual(cfg.rules.map((r) => r.name), ['Default rose']);
});

test('a profile replaces the rules and can override player/rcon, keeping the rest', () => {
  const { dir, file } = tmpConfig(`profile: Chaos\n${BASE}`);
  fs.mkdirSync(path.join(dir, 'profiles'));
  fs.writeFileSync(path.join(dir, 'profiles', 'Chaos.yml'), `
player: Alex
rcon: { port: 25580 }
rules:
  - { name: Chaos tnt, on: comment, match: "!tnt", actions: [{ type: tnt, amount: 3 }] }
`);
  const cfg = loadConfig(file);
  assert.equal(cfg.profile, 'Chaos');
  assert.deepEqual(cfg.rules.map((r) => r.name), ['Chaos tnt']);
  assert.equal(cfg.player, 'Alex');
  assert.equal(cfg.rcon.port, 25580);
  assert.equal(cfg.rcon.password, 'secret', 'rcon settings not in the profile come from config.yml');
  assert.equal(cfg.tiktok.username, 'streamer');
  // Asking for a profile explicitly wins over config.yml
  assert.equal(loadConfig(file, { profile: 'Default' }).rules[0].name, 'Default rose');
});

test('a profile without rules has none (not the Default ones)', () => {
  const { dir, file } = tmpConfig(BASE);
  fs.mkdirSync(path.join(dir, 'profiles'));
  fs.writeFileSync(path.join(dir, 'profiles', 'Empty.yml'), '# nothing yet\n');
  assert.deepEqual(loadConfig(file, { profile: 'Empty' }).rules, []);
});

test('a missing profile falls back to Default with a warning', () => {
  const { file } = tmpConfig(`profile: Gone\n${BASE}`);
  const cfg = loadConfig(file);
  assert.equal(cfg.profile, 'Default');
  assert.match(cfg.warnings[0], /Profile "Gone" not found/);
  assert.equal(cfg.rules[0].name, 'Default rose');
});

test('a mistake in a profile names the profile file', () => {
  const { dir, file } = tmpConfig(BASE);
  fs.mkdirSync(path.join(dir, 'profiles'));
  fs.writeFileSync(path.join(dir, 'profiles', 'Bad.yml'), 'rules:\n  - { on: gift, gift: Rose }\n');
  assert.throws(() => loadConfig(file, { profile: 'Bad' }), /needs at least one action/);
  fs.writeFileSync(path.join(dir, 'profiles', 'Bad.yml'), 'rules: [oops\n');
  assert.throws(() => loadConfig(file, { profile: 'Bad' }), /Bad\.yml is not valid YAML/);
});

test('listProfiles: Default first, then files, with rule counts', () => {
  const { dir, file } = tmpConfig(BASE);
  fs.mkdirSync(path.join(dir, 'profiles'));
  fs.writeFileSync(path.join(dir, 'profiles', 'Zoo.yml'), 'rules: []\n');
  fs.writeFileSync(path.join(dir, 'profiles', 'Ölfest night.yml'), 'rules:\n  - { on: follow, commands: "say hi" }\n');
  fs.writeFileSync(path.join(dir, 'profiles', 'broken.yml'), 'rules: [\n');
  fs.writeFileSync(path.join(dir, 'profiles', 'Old.yml.deleted'), 'rules: []\n');
  fs.writeFileSync(path.join(dir, 'profiles', '.hidden.yml'), 'rules: []\n');
  const list = listProfiles(file);
  assert.deepEqual(list.map((p) => p.name), ['Default', 'broken', 'Ölfest night', 'Zoo']);
  assert.equal(list[0].rules, 1);
  assert.equal(list.find((p) => p.name === 'broken').broken, true);
  assert.equal(list.find((p) => p.name === 'Ölfest night').rules, 1);
});

test('profile names cannot escape the profiles folder', () => {
  for (const bad of ['../config', 'a/b', 'a\\b', '', ' ', '.hidden', 'x'.repeat(41), 'con:']) {
    assert.throws(() => validateProfileName(bad), /Profile names/, bad);
  }
  assert.equal(validateProfileName('  Chaos night 2 '), 'Chaos night 2');
  const { dir, file } = tmpConfig(BASE);
  assert.equal(profileFile(file, 'default'), file);
  assert.equal(profileFile(file, 'Chaos'), path.join(dir, 'profiles', 'Chaos.yml'));
});
