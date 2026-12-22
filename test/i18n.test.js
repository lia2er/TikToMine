import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { UI, createT, normalizeLanguage, format, makeTranslator } from '../public/i18n.js';
import { MESSAGES, resolveLanguage, setLanguage, tr } from '../src/messages.js';
import { BUILTIN_NAMES } from '../public/mcnames.js';
import { ACTION_TYPES, MOBS, ITEMS, EFFECTS } from '../public/actions.js';
import { buildCards } from '../public/preview.js';
import { namesFromLangFile } from '../src/textures.js';
import { loadConfig } from '../src/config.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const forms = (v) => (typeof v === 'object' ? Object.values(v) : [v]);

for (const [name, table] of [['UI', UI], ['MESSAGES', MESSAGES]]) {
  test(`${name}: every text exists in both languages with the same placeholders`, () => {
    for (const [key, entry] of Object.entries(table)) {
      assert.ok(Array.isArray(entry) && entry.length === 2, `${key} must be [en, uk]`);
      const [en, uk] = entry;
      assert.ok(en && uk, `${key} is missing a language`);
      assert.equal(typeof en, typeof uk, `${key}: one language is plural, the other isn't`);
      // Plural forms may leave the number out ("Every like"), so compare all forms together.
      const all = (v) => [...new Set(forms(v).flatMap(placeholders))].sort();
      for (const f of [...forms(en), ...forms(uk)]) assert.ok(String(f).trim(), `${key} has an empty text`);
      assert.deepEqual(all(uk), all(en), `${key}: the languages use different placeholders`);
      if (typeof en !== 'object') assert.deepEqual(placeholders(uk), placeholders(en), `${key}: placeholders differ`);
      if (typeof en === 'object') {
        assert.ok(en.one && en.other, `${key}: English needs one/other`);
        assert.ok(uk.one && uk.few && uk.many, `${key}: Ukrainian needs one/few/many`);
      }
    }
  });
}

test('Ukrainian plural forms', () => {
  const t = createT('uk');
  assert.equal(t('coins.n', { n: 1 }), '1 монета');
  assert.equal(t('coins.n', { n: 3 }), '3 монети');
  assert.equal(t('coins.n', { n: 5 }), '5 монет');
  assert.equal(t('coins.n', { n: 11 }), '11 монет');
  assert.equal(t('coins.n', { n: 21 }), '21 монета');
  assert.equal(createT('en')('coins.n', { n: 1 }), '1 coin');
  assert.equal(createT('en')('coins.n', { n: 2 }), '2 coins');
});

test('format keeps placeholders it was not given (for {args} etc.)', () => {
  assert.equal(format('{a} and {args}', { a: 1 }), '1 and {args}');
  const t = makeTranslator({ x: ['Hi {name}', 'Привіт, {name}'] }, 'uk');
  assert.equal(t('x', { name: 'Оля' }), 'Привіт, Оля');
  assert.equal(t('missing.key'), 'missing.key');
});

test('language names and the computer language', () => {
  assert.equal(normalizeLanguage('uk_UA.UTF-8'), 'uk');
  assert.equal(normalizeLanguage('ua'), 'uk');
  assert.equal(normalizeLanguage('Українська'), 'uk');
  assert.equal(normalizeLanguage('en-GB'), 'en');
  assert.equal(normalizeLanguage('de'), null);
  assert.equal(normalizeLanguage('auto'), null);
  assert.equal(resolveLanguage('en', { LANG: 'uk_UA.UTF-8' }), 'en', 'an explicit setting wins');
  assert.equal(resolveLanguage('auto', { LANG: 'uk_UA.UTF-8' }), 'uk');
  assert.equal(resolveLanguage('', { LC_ALL: 'uk_UA.UTF-8', LANG: 'en_US.UTF-8' }), 'uk');
  assert.ok(['en', 'uk'].includes(resolveLanguage('auto', { LANG: 'C' })));
});

test('bridge messages follow the chosen language', () => {
  setLanguage('uk');
  assert.equal(tr('tt.offline', { user: 'streamer' }), '@streamer зараз не в ефірі');
  setLanguage('en');
  assert.equal(tr('tt.offline', { user: 'streamer' }), '@streamer is not live right now');
});

test('every editor action, field and option is translated', () => {
  const t = createT('uk');
  for (const [type, def] of Object.entries(ACTION_TYPES)) {
    assert.ok(t.has(`act.${type}`), `act.${type}`);
    for (const f of def.fields) {
      if (f.type === 'hidden') continue;
      assert.ok(t.has(`act.${type}.${f.key}`), `act.${type}.${f.key}`);
      for (const v of Object.keys(f.options || {})) assert.ok(t.has(`opt.${f.key}.${v}`), `opt.${f.key}.${v}`);
    }
  }
});

test('every text the dashboard page asks for exists', () => {
  for (const file of ['public/index.html']) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const keys = [...html.matchAll(/data-i18n(?:-html|-ph|-title|-aria)?="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(keys.length > 50);
    for (const k of keys) assert.ok(UI[k], `${file}: ${k}`);
    // keys used from the script: t('…')
    for (const [, k] of html.matchAll(/\bt\('([\w.]+)'/g)) assert.ok(UI[k], `${file}: t('${k}')`);
  }
  for (const file of ['public/preview.js']) {
    const js = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const [, k] of js.matchAll(/\b(?:T|tx)\('([\w.]+)'/g)) assert.ok(UI[k], `${file}: '${k}'`);
  }
  for (const file of fs.readdirSync(path.join(ROOT, 'src'))) {
    const js = fs.readFileSync(path.join(ROOT, 'src', file), 'utf8');
    for (const [, k] of js.matchAll(/\btr\('([\w.]+)'/g)) assert.ok(MESSAGES[k], `src/${file}: tr('${k}')`);
  }
});

test('built-in Minecraft names cover every mob, item and effect in both languages', () => {
  for (const lang of ['en', 'uk']) {
    for (const id of MOBS) assert.ok(BUILTIN_NAMES[lang].mob[id], `${lang} mob ${id}`);
    for (const id of ITEMS) assert.ok(BUILTIN_NAMES[lang].item[id], `${lang} item ${id}`);
    for (const id of EFFECTS) assert.ok(BUILTIN_NAMES[lang].effect[id], `${lang} effect ${id}`);
  }
  assert.equal(BUILTIN_NAMES.uk.mob.zombie, 'Зомбі');
});

test('names are read from a Minecraft language file', () => {
  const names = namesFromLangFile({
    'entity.minecraft.zombie': 'Зомбі',
    'item.minecraft.diamond': 'Діамант',
    'block.minecraft.tnt': 'Динаміт',
    'block.minecraft.diamond': 'should not win over the item',
    'effect.minecraft.speed': 'Швидкість',
    'item.minecraft.zombie_spawn_egg': 'Яйце виклику зомбі',
  });
  assert.equal(names.mob.zombie, 'Зомбі');
  assert.equal(names.item.diamond, 'Діамант');
  assert.equal(names.item.tnt, 'Динаміт');
  assert.equal(names.effect.speed, 'Швидкість');
});

test('preview cards in Ukrainian', () => {
  const t = createT('uk');
  const cards = buildCards([
    { on: 'gift', gift: 'Rose', actions: [{ type: 'spawn', mob: 'zombie', amount: 2 }] },
    { on: 'like', every: 1000, actions: [{ type: 'effect', effect: 'speed', seconds: 30, level: 2 }] },
    { on: 'follow', actions: [{ type: 'give', item: 'diamond', amount: 1 }] },
    { on: 'gift', minDiamonds: 100, actions: [{ type: 'tnt', amount: 1 }] },
  ], { t, names: BUILTIN_NAMES.uk, gifts: [{ name: 'Rose', diamonds: 1 }] });
  assert.equal(cards[0].rewards[0].label, 'Зомбі');
  assert.match(cards[1].trigger.label, /^1\s000 вподобайок$/);
  assert.equal(cards[1].rewards[0].label, 'Швидкість II');
  assert.equal(cards[1].rewards[0].sub, '30 с');
  assert.equal(cards[2].trigger.label, 'Підписка');
  assert.equal(cards[2].rewards[0].label, 'Діамант');
  assert.equal(cards[3].trigger.label, '100+ монет');
  assert.equal(cards[3].rewards[0].label, 'Динаміт');
});

test('the Ukrainian example config is valid and matches the English one', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcb-i18n-'));
  const load = (name) => {
    fs.copyFileSync(path.join(ROOT, name), path.join(dir, 'config.yml'));
    return loadConfig(path.join(dir, 'config.yml'));
  };
  const en = load('config.example.yml');
  const uk = load('config.example.uk.yml');
  assert.equal(uk.language, 'uk');
  assert.equal(en.language, 'auto');
  assert.equal(uk.rules.length, en.rules.length);
  assert.deepEqual(uk.rules.map((r) => r.on), en.rules.map((r) => r.on));
  assert.deepEqual(uk.warnings, []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an unknown language in config.yml is refused with a clear message', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcb-i18n-'));
  fs.writeFileSync(path.join(dir, 'config.yml'), 'language: fr\nrules: []\n');
  setLanguage('en');
  assert.throws(() => loadConfig(path.join(dir, 'config.yml')), /language/);
  fs.rmSync(dir, { recursive: true, force: true });
});
