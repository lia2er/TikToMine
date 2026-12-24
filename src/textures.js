// Mob / item / effect pictures for rule previews, read from the user's own Minecraft
// installation (the client .jar is a zip file with the game's textures inside).
// Nothing from Minecraft is shipped with this app: if no installation is found, the user
// can have the official client .jar downloaded from Mojang into the local cache.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { tr } from './messages.js';
import { BUILTIN_NAMES } from '../public/mcnames.js';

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
    if (eocd < 0) throw new Error(tr('tex.notZip', { file: path.basename(file) }));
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
    // <dir>/indexes/*.json + <dir>/objects/xx/<hash>: game assets, including every language file
    assets: [
      path.join(home, '.minecraft', 'assets'),
      path.join(appdata, '.minecraft', 'assets'),
      path.join(mac, 'minecraft', 'assets'),
      path.join(home, '.var', 'app', 'com.mojang.Minecraft', '.minecraft', 'assets'),
      path.join(xdg, 'PrismLauncher', 'assets'),
      path.join(home, '.var', 'app', 'org.prismlauncher.PrismLauncher', 'data', 'PrismLauncher', 'assets'),
      path.join(appdata, 'PrismLauncher', 'assets'),
      path.join(mac, 'PrismLauncher', 'assets'),
      path.join(xdg, 'multimc', 'assets'),
    ],
  };
}

const LANG_FILES = { en: 'en_us', uk: 'uk_ua' };
const NAME_KEY = /^(entity|item|block|effect)\.minecraft\.([a-z0-9_]+)$/;

/** The names we need from a game language file: mobs, items/blocks and effects. */
export function namesFromLangFile(json) {
  const out = { mob: {}, item: {}, effect: {} };
  const blocks = {};
  for (const [k, v] of Object.entries(json || {})) {
    const m = NAME_KEY.exec(k);
    if (!m || typeof v !== 'string') continue;
    if (m[1] === 'entity') out.mob[m[2]] = v;
    else if (m[1] === 'effect') out.effect[m[2]] = v;
    else if (m[1] === 'item') out.item[m[2]] = v;
    else blocks[m[2]] = v;
  }
  out.item = { ...blocks, ...out.item };
  return out;
}

/** A language file from a launcher's downloaded assets (newest asset index first). */
function langFromLauncherAssets(file, dirs) {
  const key = `minecraft/lang/${file}.json`;
  for (const dir of dirs) {
    const indexes = safeReaddir(path.join(dir, 'indexes'))
      .filter((f) => f.isFile() && f.name.endsWith('.json'))
      .map((f) => path.join(dir, 'indexes', f.name))
      .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
    for (const idx of indexes) {
      try {
        const hash = JSON.parse(fs.readFileSync(idx, 'utf8')).objects?.[key]?.hash;
        if (!hash) continue;
        const obj = path.join(dir, 'objects', hash.slice(0, 2), hash);
        if (fs.existsSync(obj)) return JSON.parse(fs.readFileSync(obj, 'utf8'));
      } catch { /* broken index or file, try the next */ }
    }
  }
  return null;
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
    for (const v of safeReaddir(d)) if (v.isDirectory()) add(path.join(d, v.name, `${v.name}.jar`), v.name, 'launcher');
  }
  for (const d of dirs.libraries) {
    for (const v of safeReaddir(d)) if (v.isDirectory()) add(path.join(d, v.name, `minecraft-${v.name}-client.jar`), v.name, 'prism');
  }
  if (cacheDir) {
    for (const f of safeReaddir(cacheDir)) {
      const m = /^client-(.+)\.jar$/.exec(f.name);
      if (m) add(path.join(cacheDir, f.name), m[1], 'mojang');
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
    this.namesCache = new Map();
    this.downloading = null;
    this.lastError = null;
  }

  /** Uses another game file (Settings tab); empty = find one automatically. */
  setJar(jar) {
    if ((jar || '') === this.explicitJar) return;
    this.explicitJar = jar || '';
    this.zip = null;
    this.info = null;
    this.cache.clear();
    this.namesCache.clear();
  }

  /** Opens the best jar that actually contains textures. Cheap to call again. */
  open() {
    if (this.zip) return true;
    const candidates = this.explicitJar
      ? [{ file: this.explicitJar, version: '?', source: 'config' }]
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

  /**
   * Mob, item and effect names in a language: the game's own language file when it is on this
   * computer (or was downloaded), with the built-in list for the editor's menus underneath.
   */
  names(lang) {
    const l = LANG_FILES[lang] ? lang : 'en';
    if (this.namesCache.has(l)) return this.namesCache.get(l);
    let json = null;
    const cached = path.join(this.cacheDir, 'lang', `${LANG_FILES[l]}.json`);
    try { json = JSON.parse(fs.readFileSync(cached, 'utf8')); } catch { /* not downloaded */ }
    if (!json && l === 'en' && this.open()) {
      try { json = JSON.parse(this.zip.read('assets/minecraft/lang/en_us.json')?.toString('utf8') || 'null'); } catch { /* no lang file in jar */ }
    }
    if (!json) json = langFromLauncherAssets(LANG_FILES[l], launcherDirs().assets);
    const builtin = BUILTIN_NAMES[l];
    const game = json ? namesFromLangFile(json) : { mob: {}, item: {}, effect: {} };
    const result = {
      source: json ? 'game' : 'builtin',
      mob: { ...builtin.mob, ...game.mob },
      item: { ...builtin.item, ...game.item },
      effect: { ...builtin.effect, ...game.effect },
    };
    this.namesCache.set(l, result);
    return result;
  }

  /** Downloads only the game's names in one language (a few hundred KB), without the whole jar. */
  async downloadNames(lang) {
    const file = LANG_FILES[lang];
    if (!file) return { ok: false, error: 'language' };
    try {
      const manifest = await getJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
      const entry = manifest.versions.find((v) => v.id === manifest.latest.release);
      await this._downloadLang(await getJson(entry.url), file);
      return { ok: true, source: this.names(lang).source };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  /** Saves one of the game's language files (they are not in the jar) from Mojang into the cache. */
  async _downloadLang(meta, file) {
    const index = await getJson(meta.assetIndex.url);
    const hash = index.objects?.[`minecraft/lang/${file}.json`]?.hash;
    if (!hash) return;
    const res = await fetch(`https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (crypto.createHash('sha1').update(buf).digest('hex') !== hash) throw new Error(tr('tex.damaged'));
    JSON.parse(buf.toString('utf8'));
    fs.mkdirSync(path.join(this.cacheDir, 'lang'), { recursive: true });
    fs.writeFileSync(path.join(this.cacheDir, 'lang', `${file}.json`), buf);
    this.namesCache.clear();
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
        if (!res.ok) throw new Error(tr('tex.httpFailed', { status: res.status }));
        const buf = Buffer.from(await res.arrayBuffer());
        const got = crypto.createHash('sha1').update(buf).digest('hex');
        if (got !== sha1) throw new Error(tr('tex.damaged'));
        fs.mkdirSync(this.cacheDir, { recursive: true });
        const file = path.join(this.cacheDir, `client-${id}.jar`);
        fs.writeFileSync(`${file}.part`, buf);
        fs.renameSync(`${file}.part`, file);
        this.zip?.close();
        this.zip = null;
        this.cache.clear();
        this.namesCache.clear();
        this.open();
        // The Ukrainian names live outside the jar, in the game's assets. Nice to have, not required.
        await this._downloadLang(meta, 'uk_ua').catch(() => {});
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
