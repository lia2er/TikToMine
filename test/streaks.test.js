import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GiftStreaks, normalizeUser } from '../src/tiktok.js';

const rose = (repeatCount, repeatEnd = 0, user = 'u1') => ({ giftId: 5655, groupId: '1', repeatCount, repeatEnd, user: { id: user }, gift: { type: 1, name: 'Rose', diamondCount: 1 } });

test('live mode emits each increase of a streak once', () => {
  const s = new GiftStreaks('live');
  assert.deepEqual([rose(1), rose(2), rose(5), rose(5, 1)].map((m) => s.process(m)), [1, 1, 3, 0]);
  // A new streak afterwards starts from zero again
  assert.equal(s.process(rose(2)), 2);
});

test('end mode emits the whole streak when it ends', () => {
  const s = new GiftStreaks('end');
  assert.deepEqual([rose(1), rose(2), rose(5), rose(5, 1)].map((m) => s.process(m)), [0, 0, 0, 5]);
});

test('streaks of different viewers are kept apart', () => {
  const s = new GiftStreaks('live');
  assert.equal(s.process(rose(3, 0, 'a')), 3);
  assert.equal(s.process(rose(2, 0, 'b')), 2);
  assert.equal(s.process(rose(4, 0, 'a')), 1);
});

test('non-streak gifts count once each', () => {
  const s = new GiftStreaks('live');
  const lion = { giftId: 1, repeatCount: 1, repeatEnd: 1, user: { id: 'x' }, gift: { type: 2, name: 'Lion' } };
  assert.equal(s.process(lion), 1);
  assert.equal(s.process(lion), 1);
});

test('normalizeUser reads the v2 proto fields', () => {
  assert.deepEqual(normalizeUser({ id: '42', displayId: 'cool_guy', nickname: 'Cool Guy' }), { id: '42', uniqueId: 'cool_guy', nickname: 'Cool Guy' });
});
