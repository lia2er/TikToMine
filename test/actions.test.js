import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTION_TYPES, compileAction, commandsToActions, defaultAction } from '../public/actions.js';
import { normalizeConfig } from '../src/config.js';
import { render } from '../src/template.js';

test('every action type compiles with its defaults', () => {
  for (const type of Object.keys(ACTION_TYPES)) {
    const out = compileAction(defaultAction(type));
    assert.ok(typeof out === 'string' || Array.isArray(out) || typeof out.wait === 'number', type);
  }
});

test('spawn: amount, name tag, extra NBT, odd ids', () => {
  assert.equal(compileAction({ type: 'spawn', mob: 'zombie', amount: 1, nameTag: false, distance: 0 }), 'execute at {player} run summon minecraft:zombie ~ ~ ~');
  const many = compileAction({ type: 'spawn', mob: 'Cave Spider', amount: 4, nameTag: true, distance: 2, nbt: '{IsBaby:1b}' });
  assert.equal(many.length, 4);
  assert.match(many[0], /summon minecraft:cave_spider ~2 ~ ~0 \{CustomName:"\{nickname\}",CustomNameVisible:1b,IsBaby:1b\}$/);
  assert.match(compileAction({ type: 'spawn', mob: 'zombie; op me', amount: 1 }), /summon minecraft:zombie /);
  assert.equal(compileAction({ type: 'spawn', mob: 'zombie', amount: 999, distance: 1 }).length, 50);
});

test('give, effect, tnt, weather, time, sound', () => {
  assert.equal(compileAction({ type: 'give', item: 'minecraft:diamond', amount: 3 }), 'give {player} minecraft:diamond 3');
  assert.equal(compileAction({ type: 'effect', effect: 'speed', seconds: 30, level: 2 }), 'effect give {player} minecraft:speed 30 1');
  assert.equal(compileAction({ type: 'tnt', amount: 1, fuse: 3, height: 4 }), 'execute at {player} run summon minecraft:tnt ~ ~4 ~ {fuse:60}');
  assert.match(compileAction({ type: 'tnt', amount: 2, fuse: 1, height: 5 })[1], /summon minecraft:tnt ~-2 ~5 ~0 \{fuse:20\}/);
  assert.equal(compileAction({ type: 'weather', weather: 'rain', seconds: 60 }), 'weather rain 60');
  assert.equal(compileAction({ type: 'time', time: 'evil' }), 'time set night');
  assert.equal(compileAction({ type: 'sound', sound: 'block.bell.use', volume: 2, pitch: 0.5 }), 'execute at {player} run playsound minecraft:block.bell.use master {player} ~ ~ ~ 2 0.5');
  assert.deepEqual(compileAction({ type: 'wait', seconds: 1.5 }), { wait: 1.5 });
});

test('message text from the streamer is escaped, viewer placeholders still filled safely', () => {
  const cmd = compileAction({ type: 'message', style: 'chat', text: 'He said "hi" \\o/ {nickname}', color: 'red' });
  assert.equal(cmd, 'tellraw @a {"text":"He said \\"hi\\" \\\\o/ {nickname}","color":"red"}');
  assert.equal(render(cmd, { nickname: 'a"b' }), 'tellraw @a {"text":"He said \\"hi\\" \\\\o/ a\\"b","color":"red"}');
  const sub = compileAction({ type: 'message', style: 'subtitle', text: 'Big', subtext: 'small', color: 'nope' });
  assert.deepEqual(sub, ['title {player} subtitle {"text":"small","color":"white"}', 'title {player} title {"text":"Big","color":"gold"}']);
});

test('custom commands: one per line, leading slash removed, empty rejected', () => {
  assert.deepEqual(compileAction({ type: 'command', command: '/say a\n\n time set day ' }), ['say a', 'time set day']);
  assert.throws(() => compileAction({ type: 'command', command: '  ' }), /empty/);
  assert.throws(() => compileAction({ type: 'nope' }), /Unknown action/);
});

test('hand-written commands convert to editor actions', () => {
  assert.deepEqual(commandsToActions(['say a', { wait: 2 }, ['x', 'y']]), [
    { type: 'command', command: 'say a' }, { type: 'wait', seconds: 2 }, { type: 'command', command: 'x\ny' },
  ]);
});

test('rules with actions load, with actions before hand-written commands', () => {
  const cfg = normalizeConfig({ rules: [{ on: 'like', every: 10, actions: [{ type: 'give', item: 'bread', amount: 1 }], commands: ['say hi'] }] });
  assert.deepEqual(cfg.rules[0].commands, ['give {player} minecraft:bread 1', 'say hi']);
  assert.throws(() => normalizeConfig({ rules: [{ on: 'like', actions: [{ type: 'command', command: '' }] }] }), /action 1: A custom command action is empty/);
});
