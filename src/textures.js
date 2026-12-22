// Mob / item / effect pictures for rule previews, read from the user's own Minecraft
// installation (the client .jar is a zip file with the game's textures inside).
// Nothing from Minecraft is shipped with this app: if no installation is found, the user
// can have the official client .jar downloaded from Mojang into the local cache.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

// ── Minimal zip reader (reads only the directory up front, files on demand) ──────────────

export class ZipFile {
  constructor(file) {
    this.file = file;
    this.fd = fs.openSync(file, 'r');
    this.entries = new Map();
    const size = fs.fstatSync(this.fd).size;
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    fs.readSync(this.fd, tail, 0, tailLen, size - tailLen);
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(`${path.basename(file)} is not a zip/jar file`);
    const count = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    const cd = Buffer.alloc(cdSize);
    fs.readSync(this.fd, cd, 0, cdSize, cdOffset);
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p + 10);
      const compSize = cd.readUInt32LE(p + 20);
      const size2 = cd.readUInt32LE(p + 24);
      const nameLen = cd.readUInt16LE(p + 28);
      const extraLen = cd.readUInt16LE(p + 30);
      const commentLen = cd.readUInt16LE(p + 32);
      const local = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nameLen);
      this.entries.set(name, { method, compSize, size: size2, local });
      p += 46 + nameLen + extraLen + commentLen;
    }
  }

  has(name) { return this.entries.has(name); }

  read(name) {
    const e = this.entries.get(name);
    if (!e) return null;
    const head = Buffer.alloc(30);
    fs.readSync(this.fd, head, 0, 30, e.local);
    if (head.readUInt32LE(0) !== 0x04034b50) throw new Error(`Broken zip entry ${name}`);
    const start = e.local + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const data = Buffer.alloc(e.compSize);
    fs.readSync(this.fd, data, 0, e.compSize, start);
    if (e.method === 0) return data;
    if (e.method === 8) return zlib.inflateRawSync(data);
    throw new Error(`Unsupported zip compression ${e.method} for ${name}`);
  }

  close() { try { fs.closeSync(this.fd); } catch { /* already closed */ } }
}

// ── Finding a Minecraft client jar ───────────────────────────────────────────────────────

const TEX = 'assets/minecraft/textures/';

function launcherDirs() {
  const home = os.homedir();
  const appdata = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const mac = path.join(home, 'Library', 'Application Support');
  const xdg = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  const prismLibs = (base) => path.join(base, 'libraries', 'com', 'mojang', 'minecraft');
  return {
    // <dir>/<version>/<version>.jar
    versions: [
      path.join(home, '.minecraft', 'versions'),
      path.join(appdata, '.minecraft', 'versions'),
      path.join(mac, 'minecraft', 'versions'),
      path.join(home, '.var', 'app', 'com.mojang.Minecraft', '.minecraft', 'versions'),
    ],
    // <dir>/<version>/minecraft-<version>-client.jar  (Prism Launcher, MultiMC)
    libraries: [
      prismLibs(path.join(xdg, 'PrismLauncher')),
      prismLibs(path.join(home, '.var', 'app', 'org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher')),
      prismLibs(path.join(appdata, 'PrismLauncher')),
      prismLibs(path.join(mac, 'PrismLauncher')),
      prismLibs(path.join(xdg, 'multimc')),
    ],
  };
}

function safeReaddir(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
}

/** Candidate client jars, newest first. */
export function findClientJars(cacheDir) {
  const found = [];
  const add = (file, version, source) => {
    try {
      const st = fs.statSync(file);
      if (st.isFile() && st.size > 1_000_000) found.push({ file, version, source, mtime: st.mtimeMs });
    } catch { /* missing */ }
  };
  const dirs = launcherDirs();
  for (const d of dirs.versions) {
    for (const v of safeReaddir(d)) if (v.isDirectory()) add(path.join(d, v.name, `${v.name}.jar`), v.name, 'Minecraft Launcher');
  }
  for (const d of dirs.libraries) {
    for (const v of safeReaddir(d)) if (v.isDirectory()) add(path.join(d, v.name, `minecraft-${v.name}-client.jar`), v.name, 'Prism/MultiMC');
  }
  if (cacheDir) {
    for (const f of safeReaddir(cacheDir)) {
      const m = /^client-(.+)\.jar$/.exec(f.name);
      if (m) add(path.join(cacheDir, f.name), m[1], 'downloaded from Mojang');
    }
  }
  return found.sort((a, b) => b.mtime - a.mtime);
}

// ── Texture lookup ───────────────────────────────────────────────────────────────────────

const clean = (name) => String(name || '').toLowerCase().replace(/^minecraft:/, '').replace(/[^a-z0-9_]/g, '');

// Things that don't have a texture of the same name.
const ITEM_ALIASES = {
  tnt: ['block/tnt_side'],
  command: ['block/command_block_front'],
  lightning: ['item/lightning_rod', 'block/lightning_rod'],
  sound: ['block/note_block', 'block/jukebox_top'],
  message: ['item/name_tag', 'item/writable_book'],
  weather: ['item/water_bucket'],
  time: ['item/clock_00', 'item/clock'],
  coin: ['item/gold_nugget'],
  heart: ['item/heart_of_the_sea'],
  enchanted_golden_apple: ['item/golden_apple'],
};

export class Textures {
  /** @param {{cacheDir:string, jar?:string}} opts jar: explicit path from config (textures.jar) */
  constructor(opts) {
    this.cacheDir = opts.cacheDir;
    this.explicitJar = opts.jar || '';
    this.zip = null;
    this.info = null;
    this.cache = new Map();
    this.downloading = null;
    this.lastError = null;
  }

  /** Opens the best jar that actually contains textures. Cheap to call again. */
  open() {
    if (this.zip) return true;
    const candidates = this.explicitJar
      ? [{ file: this.explicitJar, version: '?', source: 'config textures.jar' }]
      : findClientJars(this.cacheDir);
    for (const c of candidates) {
      try {
        const zip = new ZipFile(c.file);
        if (zip.has(`${TEX}item/diamond.png`)) {
          this.zip = zip;
          this.info = { file: c.file, version: c.version, source: c.source };
          this.lastError = null;
          return true;
        }
        zip.close();
      } catch (err) {
        this.lastError = err.message;
      }
    }
    return false;
  }

  status() {
    this.open();
    return {
      available: !!this.zip,
      version: this.info?.version ?? null,
      source: this.info?.source ?? null,
      file: this.info?.file ?? null,
      downloading: !!this.downloading,
      error: this.lastError,
    };
  }

  _first(paths) {
    if (!this.open()) return null;
    for (const p of paths) {
      const full = `${TEX}${p}.png`;
      if (this.zip.has(full)) return this.zip.read(full);
    }
    return null;
  }

  /** @param {'item'|'mob'|'effect'|'block'} kind */
  get(kind, name) {
    const n = clean(name);
    if (!n) return null;
    const key = `${kind}/${n}`;
    if (this.cache.has(key)) return this.cache.get(key);
    let paths;
    switch (kind) {
      case 'mob': paths = [`item/${n}_spawn_egg`]; break;
      case 'effect': paths = [`mob_effect/${n}`]; break;
      case 'block': paths = [`block/${n}`]; break;
      default: paths = [...(ITEM_ALIASES[n] || []), `item/${n}`, `block/${n}`, `block/${n}_side`, `block/${n}_front`, `block/${n}_top`];
    }
    const png = this._first(paths);
    this.cache.set(key, png);
    return png;
  }

  /** Downloads the official client jar of the latest release from Mojang into the cache. */
  download() {
    if (this.downloading) return this.downloading;
    this.downloading = (async () => {
      try {
        const manifest = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
        const id = manifest.latest.release;
        const entry = manifest.versions.find((v) => v.id === id);
        const meta = await getJson(entry.url);
        const { url, sha1 } = meta.downloads.client;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`Mojang download failed: HTTP ${res.status}`);
        const buf = Buffer.from(await res.arrayBuffer());
        const got = crypto.createHash('sha1').update(buf).digest('hex');
        if (got !== sha1) throw new Error('Downloaded file is damaged (checksum mismatch); try again');
        fs.mkdirSync(this.cacheDir, { recursive: true });
        const file = path.join(this.cacheDir, `client-${id}.jar`);
        fs.writeFileSync(`${file}.part`, buf);
        fs.renameSync(`${file}.part`, file);
        this.zip?.close();
        this.zip = null;
        this.cache.clear();
        this.open();
        return { ok: true, version: id };
      } catch (err) {
        this.lastError = err.message;
        return { ok: false, error: err.message };
      } finally {
        this.downloading = null;
      }
    })();
    return this.downloading;
  }
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}
