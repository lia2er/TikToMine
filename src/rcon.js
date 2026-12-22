// Minimal Source/Minecraft RCON client with auto-reconnect.
// Protocol: https://minecraft.wiki/w/RCON
//   packet = int32 length | int32 requestId | int32 type | body (ASCII/UTF-8) | 0x00 | 0x00
//   type 3 = login, 2 = command, 0 = response

import net from 'node:net';
import { EventEmitter } from 'node:events';

const TYPE_AUTH = 3;
const TYPE_COMMAND = 2;
const MAX_BODY = 1446; // vanilla rejects client packets larger than 1460 bytes total

export function encodePacket(id, type, body) {
  const payload = Buffer.from(body, 'utf8');
  const buf = Buffer.alloc(14 + payload.length);
  buf.writeInt32LE(10 + payload.length, 0);
  buf.writeInt32LE(id, 4);
  buf.writeInt32LE(type, 8);
  payload.copy(buf, 12);
  // two trailing null bytes are already zero from Buffer.alloc
  return buf;
}

/** Splits a stream buffer into complete packets. Returns { packets, rest }. */
export function decodePackets(buffer) {
  const packets = [];
  let offset = 0;
  while (buffer.length - offset >= 4) {
    const len = buffer.readInt32LE(offset);
    if (len < 10 || len > 1024 * 1024) throw new Error(`Invalid RCON packet length ${len}`);
    if (buffer.length - offset - 4 < len) break;
    const id = buffer.readInt32LE(offset + 4);
    const type = buffer.readInt32LE(offset + 8);
    const body = buffer.toString('utf8', offset + 12, offset + 4 + len - 2);
    packets.push({ id, type, body });
    offset += 4 + len;
  }
  return { packets, rest: buffer.subarray(offset) };
}

export class RconClient extends EventEmitter {
  /**
   * @param {{host:string, port:number, password:string, timeoutMs?:number, reconnectMs?:number}} opts
   */
  constructor(opts) {
    super();
    this.opts = { timeoutMs: 5000, reconnectMs: 5000, ...opts };
    this.socket = null;
    this.connected = false;
    this.nextId = 1;
    this.pending = new Map();
    this.buffer = Buffer.alloc(0);
    this.stopped = true;
    this.reconnectTimer = null;
    this.lastError = null;
  }

  start() {
    this.stopped = false;
    this._connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.reconnectTimer);
    this._teardown(new Error('RCON client stopped'));
  }

  /** Reconfigure (e.g. after config reload). Reconnects only if something changed. */
  configure(opts) {
    const changed = ['host', 'port', 'password'].some((k) => opts[k] !== this.opts[k]);
    this.opts = { ...this.opts, ...opts };
    if (changed && !this.stopped) {
      this._teardown(new Error('RCON settings changed'));
      clearTimeout(this.reconnectTimer);
      this._connect();
    }
  }

  _connect() {
    if (this.stopped) return;
    const { host, port, password } = this.opts;
    if (!password) {
      // Minecraft never enables RCON without a password; wait for the config to be filled in.
      this.lastError = 'Set rcon.password in config.yml (same as rcon.password in server.properties)';
      this.emit('error', new Error(this.lastError));
      return;
    }
    const socket = net.createConnection({ host, port });
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    socket.setNoDelay(true);
    socket.setTimeout(this.opts.timeoutMs * 2);

    socket.on('connect', async () => {
      socket.setTimeout(0);
      try {
        const authId = this.nextId++;
        const res = await this._send(authId, TYPE_AUTH, password);
        if (res.id === -1) throw new Error('RCON authentication failed: wrong rcon.password');
        this.connected = true;
        this.lastError = null;
        this.emit('connected');
      } catch (err) {
        this.lastError = err.message;
        this.emit('error', err);
        // Wrong password will not fix itself quickly; back off longer.
        this._teardown(err, true);
      }
    });

    socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      let decoded;
      try {
        decoded = decodePackets(this.buffer);
      } catch (err) {
        this._teardown(err);
        return;
      }
      this.buffer = decoded.rest;
      for (const p of decoded.packets) {
        // Auth failures come back with id -1, so resolve the oldest pending auth request.
        const key = p.id === -1 ? [...this.pending.keys()][0] : p.id;
        const entry = this.pending.get(key);
        if (!entry) continue;
        // The server sends an empty RESPONSE_VALUE before the AUTH_RESPONSE; skip it.
        if (entry.type === TYPE_AUTH && p.type === 0) continue;
        clearTimeout(entry.timer);
        this.pending.delete(key);
        entry.resolve(p);
      }
    });

    socket.on('timeout', () => this._teardown(new Error(`RCON connection to ${host}:${port} timed out`)));
    socket.on('error', (err) => {
      this.lastError = err.code === 'ECONNREFUSED'
        ? `Cannot reach RCON at ${host}:${port} (is the server running with enable-rcon=true?)`
        : err.message;
    });
    socket.on('close', () => this._teardown(new Error(this.lastError || 'RCON connection closed')));
  }

  _teardown(err, slow = false) {
    const wasConnected = this.connected;
    this.connected = false;
    for (const [, entry] of this.pending) {
      clearTimeout(entry.timer);
      entry.reject(err);
    }
    this.pending.clear();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.on('error', () => {});
      this.socket.destroy();
      this.socket = null;
    }
    if (wasConnected) this.emit('disconnected', err);
    if (!this.stopped) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this._connect(), slow ? this.opts.reconnectMs * 6 : this.opts.reconnectMs);
    }
  }

  _send(id, type, body) {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('RCON not connected'));
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('RCON request timed out'));
      }, this.opts.timeoutMs);
      this.pending.set(id, { resolve, reject, timer, type });
      this.socket.write(encodePacket(id, type, body));
    });
  }

  /** Runs one Minecraft command (no leading slash needed) and returns the server's reply text. */
  async command(cmd) {
    if (!this.connected) throw new Error(this.lastError || 'RCON not connected');
    let text = String(cmd).trim();
    if (text.startsWith('/')) text = text.slice(1);
    if (Buffer.byteLength(text, 'utf8') > MAX_BODY) {
      throw new Error(`Command is longer than ${MAX_BODY} bytes, which RCON does not allow`);
    }
    const res = await this._send(this.nextId++, TYPE_COMMAND, text);
    return res.body;
  }
}
