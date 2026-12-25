# Changelog

All notable changes, newest first. Versions follow [Semantic Versioning](https://semver.org):
**MAJOR** for changes that need you to edit your config, **MINOR** for new features,
**PATCH** for fixes. Each version is a git tag `vX.Y.Z` with a GitHub Release that has the
Linux AppImage attached.

Українською: [нижче](#українською).

## 1.3.0 — 2026-12-24

### Added
- **Settings tab**: link your TikTok account (type your @name or paste your profile link),
  connect your Minecraft server with **Test connection** (tries the settings without saving and
  shows who's online), pick your Minecraft name from the players online, and change the streak
  mode, retry time, Euler Stream key, queue limits, game file for pictures and dashboard port.
  Passwords and keys are never sent back to the browser. Saving changes only those values in
  `config.yml`, keeping its comments and layout.
- Until TikTok, the server and your Minecraft name are set up, the dashboard opens on Settings
  with a **Finish setting up** bar.
- **Grid pickers with pictures** for mobs, items and effects (from your Minecraft game files),
  sounds (by group) and action types; any id from a mod can still be typed.
- Buttons instead of dropdown lists for short choices: the event in **When**, title style,
  weather, time of day, colour swatches, and the simulator's and preview's options.

### Changed
- First-run and "no RCON password" messages point to the Settings tab instead of `config.yml`.
- Changing the game file for pictures applies without a restart.

## 1.2.0 — 2026-12-22

### Added
- **Gift picker**: a grid of TikTok gifts with pictures and coin prices, with search, price
  filters and sorting. Click gifts to add them to a rule; the simulator has one too. Any name
  can still be typed, since gift names differ by region.
- When the bridge connects to your LIVE, your region's full gift list is saved
  (`cache/gifts/catalog.json`), so the picker shows your real gifts when you are offline too.
  All their pictures are downloaded in the background, for the picker and the previews.
- A bigger built-in list of popular gifts (32, approximate prices) for before your first stream.

## 1.1.0 — 2026-12-22

First published release.

### Added
- **Rule editor** in the dashboard: pick a gift, coin range, every N likes or a `!command`,
  then add actions (mobs, items, effects, TNT, lightning, titles, sounds, weather, time,
  waits, custom commands), each with a live preview of its Minecraft command.
- **Previews**: a picture of your rules with Minecraft and gift pictures, as a PNG or a live
  OBS overlay.
- **Profiles**: separate rule sets, switched in one click.
- **Ukrainian** alongside English for the dashboard, editor, previews, overlay and messages,
  with Minecraft's own names for mobs, items and effects.
- The version is shown next to the dashboard title; `--version` prints it.

### Changed
- Starting the bridge closes a copy that is already running and takes over. Before, a second
  copy kept running invisibly, the browser kept showing the old one, and gifts could run twice.
- If another program uses the dashboard port, the bridge now stops with a clear message.

## 1.0.0

Test builds shared before the first release: the RCON bridge, the dashboard with simulator
and live log, and the Linux AppImage. Several different builds carried this number, so
please use 1.1.0 or newer.

---

## Українською

Версії йдуть за [семантичним версіонуванням](https://semver.org/lang/uk/): **MAJOR** — зміни,
після яких треба правити налаштування, **MINOR** — нові можливості, **PATCH** — виправлення.
Кожна версія — це git-тег `vX.Y.Z` і GitHub Release з AppImage для Linux.

### 1.3.0 — 2026-12-24

**Вкладка «Налаштування»**: прив’язка акаунта TikTok (@нік або посилання на профіль), під’єднання
сервера Minecraft із кнопкою **Перевірити з’єднання** (пробує без збереження й показує, хто
онлайн), вибір свого ніку з гравців онлайн, а також режим серій, час повторних спроб, ключ Euler
Stream, обмеження черги, файл гри для картинок і порт панелі. Паролі й ключі не надсилаються назад
у браузер, а збереження змінює лише ці значення в `config.yml`, зберігаючи коментарі. Поки основне
не налаштовано, панель відкривається на цій вкладці зі смугою **Завершіть налаштування**.
**Сітки з картинками** для мобів, предметів, ефектів, звуків і типів дій (id із мода теж можна
ввести) та кнопки замість випадних списків для коротких варіантів (подія, вигляд титру, погода,
час, кольори). Повідомлення першого запуску тепер ведуть на вкладку «Налаштування».

### 1.2.0 — 2026-12-22

**Вибір подарунків**: сітка подарунків TikTok з картинками та цінами, з пошуком, фільтрами за
ціною та сортуванням — клацніть подарунки, щоб додати їх у правило (є й в імітаторі). Коли міст
під’єднується до ефіру, повний список подарунків вашого регіону зберігається, тож він доступний і
без ефіру, а всі їхні картинки завантажуються у фоні (для вибору та прев’ю). Більший вбудований
список популярних подарунків до першого ефіру.

### 1.1.0 — 2026-12-22

Перший опублікований випуск: редактор правил, прев’ю та оверлей для OBS, профілі, українська
мова поряд з англійською. Під час запуску міст закриває копію, яка вже працює, а версія
показана поруч із заголовком панелі (`--version` виводить її).

### 1.0.0

Тестові збірки до першого випуску. Під цим номером було кілька різних збірок, тож
використовуйте 1.1.0 або новішу.
