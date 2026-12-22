# Changelog

All notable changes, newest first. Versions follow [Semantic Versioning](https://semver.org):
**MAJOR** for changes that need you to edit your config, **MINOR** for new features,
**PATCH** for fixes. Each version is a git tag `vX.Y.Z` with a GitHub Release that has the
Linux AppImage attached.

Українською: [нижче](#українською).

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

### 1.1.0 — 2026-12-22

Перший опублікований випуск: редактор правил, прев’ю та оверлей для OBS, профілі, українська
мова поряд з англійською. Під час запуску міст закриває копію, яка вже працює, а версія
показана поруч із заголовком панелі (`--version` виводить її).

### 1.0.0

Тестові збірки до першого випуску. Під цим номером було кілька різних збірок, тож
використовуйте 1.1.0 або новішу.
