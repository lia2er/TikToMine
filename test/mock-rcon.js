// A fake Minecraft RCON server that behaves like vanilla's: answers login with the
// request id (or -1 for a wrong password) and echoes commands back.
import net from 'node:net';
import { encodePacket, decodePackets } from '../src/rcon.js';

export function startMockRcon(password = 'secret') {
  const received = [];
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    let authed = false;
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const { packets, rest } = decodePackets(buf);
      buf = rest;
      for (const p of packets) {
        if (p.type === 3) {
          authed = p.body === password;
          sock.write(encodePacket(authed ? p.id : -1, 2, ''));
        } else if (p.type === 2) {
          if (!authed) { sock.destroy(); return; }
          received.push(p.body);
          sock.write(encodePacket(p.id, 0, `ok: ${p.body}`));
        }
      }
    });
    sock.on('error', () => {});
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, received })));
}
