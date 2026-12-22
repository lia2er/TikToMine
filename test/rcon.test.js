import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { RconClient, encodePacket, decodePackets } from '../src/rcon.js';
import { startMockRcon } from './mock-rcon.js';

test('packet encode/decode roundtrip, including split chunks', () => {
  const a = encodePacket(7, 2, 'say héllo');
  const b = encodePacket(8, 0, '');
  const all = Buffer.concat([a, b]);
  const first = decodePackets(all.subarray(0, 10));
  assert.equal(first.packets.length, 0);
  const { packets, rest } = decodePackets(all);
  assert.equal(rest.length, 0);
  assert.deepEqual(packets, [{ id: 7, type: 2, body: 'say héllo' }, { id: 8, type: 0, body: '' }]);
});

test('connects, authenticates and runs commands', async () => {
  const mock = await startMockRcon('pw');
  const rcon = new RconClient({ host: '127.0.0.1', port: mock.port, password: 'pw' });
  rcon.start();
  await once(rcon, 'connected');
  assert.equal(await rcon.command('/say hi'), 'ok: say hi');
  const replies = await Promise.all(['a', 'b', 'c'].map((c) => rcon.command(c)));
  assert.deepEqual(replies, ['ok: a', 'ok: b', 'ok: c']);
  rcon.stop();
  mock.server.close();
});

test('wrong password is reported', async () => {
  const mock = await startMockRcon('right');
  const rcon = new RconClient({ host: '127.0.0.1', port: mock.port, password: 'wrong' });
  rcon.start();
  const [err] = await once(rcon, 'error');
  assert.match(err.message, /authentication failed/);
  assert.equal(rcon.connected, false);
  rcon.stop();
  mock.server.close();
});

test('reconnects after the server restarts', async () => {
  const mock = await startMockRcon('pw');
  const port = mock.port;
  const rcon = new RconClient({ host: '127.0.0.1', port, password: 'pw', reconnectMs: 100 });
  rcon.start();
  await once(rcon, 'connected');
  mock.server.close();
  // Kill live sockets so the client notices.
  rcon.socket.destroy();
  await once(rcon, 'disconnected');
  const again = await startMockRcon('pw');
  // Point the client at the new port, as a restarted server would be on the same one.
  rcon.configure({ port: again.port });
  await once(rcon, 'connected');
  assert.equal(await rcon.command('list'), 'ok: list');
  rcon.stop();
  again.server.close();
});

test('rejects commands that are too long for RCON', async () => {
  const mock = await startMockRcon('pw');
  const rcon = new RconClient({ host: '127.0.0.1', port: mock.port, password: 'pw' });
  rcon.start();
  await once(rcon, 'connected');
  await assert.rejects(rcon.command('say ' + 'x'.repeat(2000)), /longer than/);
  rcon.stop();
  mock.server.close();
});
