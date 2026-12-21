import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render, sanitize, safeName } from '../src/template.js';

test('fills placeholders and leaves SNBT/JSON alone', () => {
  const out = render('execute at {player} run summon zombie ~ ~ ~ {CustomName:"{nickname}",CustomNameVisible:1b}', { player: 'Steve', nickname: 'Bob' });
  assert.equal(out, 'execute at Steve run summon zombie ~ ~ ~ {CustomName:"Bob",CustomNameVisible:1b}');
  assert.equal(render('tellraw @a {"text":"{nickname}"}', { nickname: 'A' }), 'tellraw @a {"text":"A"}');
  assert.equal(render('summon tnt ~ ~ ~ {fuse:60}', {}), 'summon tnt ~ ~ ~ {fuse:60}');
  assert.equal(render('{unknown} {count}', { count: 5 }), '{unknown} 5');
});

test('viewer text cannot break out of quotes or inject lines', () => {
  const evil = 'x"} run op Evil\nstop §4';
  const out = render('tellraw @a {"text":"{comment}"}', { comment: evil });
  assert.equal(out, 'tellraw @a {"text":"x\\"} run op Evil stop"}');
  assert.ok(!out.includes('\n'));
  assert.equal(sanitize('a\\b'), 'a\\\\b');
  assert.equal(sanitize('y'.repeat(300)).length, 100);
});

test('random helpers', () => {
  for (let i = 0; i < 50; i++) {
    const n = Number(render('{random:-4-4}', {}));
    assert.ok(n >= -4 && n <= 4 && Number.isInteger(n));
    assert.ok(['a', 'b'].includes(render('{randomOf:a|b}', {})));
  }
});

test('safeName', () => {
  assert.equal(safeName('héllo world!!_123456789'), 'hlloworld_123456');
  assert.equal(safeName('???'), 'viewer');
});
