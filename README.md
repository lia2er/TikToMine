# TikToMine

**English** · [Українська](README.uk.md)

Turn TikTok LIVE **gifts, comments, likes, follows, shares, subscriptions and joins** into
Minecraft commands. It's a free, open alternative to TikFinity + ServerTap.

```
TikTok LIVE ──► tiktok-mc-bridge ──RCON──► your Minecraft server
                (set up in the dashboard)
```

**Why it works on the newest Minecraft versions:** it doesn't need a server plugin.
It talks to the server over **RCON**, which is built into every Java Edition server
(vanilla, Paper, Spigot, Purpur, Folia, Fabric, Forge, NeoForge), so there is nothing
to update when Minecraft updates. Any command you can type in the server console works.

## Features

- **Visual rule editor** in the dashboard: pick a trigger (which gift, coin range, every N likes,
  `!command`…) and add actions from a menu (spawn mobs, give items, effects, TNT, lightning,
  titles, sounds, weather, time, waits, custom commands) with a live preview of the commands
- **Automatic previews**: a picture of your rules ("Rose → Zombie", "100 likes → Chicken") with
  real Minecraft pictures and TikTok gift pictures, as a PNG or a live **OBS overlay**
- **Profiles**: separate sets of rules ("Survival", "Chaos night") that you switch in one click
- **English and Ukrainian**: the dashboard, editor, previews, OBS overlay and messages, switchable at any time
- **Gift picker** with pictures and coin prices; your region's real gift list is saved the first time you go live
- Gift rules by gift name or id, by coin value (`minDiamonds` / `maxDiamonds`), or for any gift
- Correct gift streak handling: 5 roses run the command 5 times (live, or once at the end of the streak)
- Chat commands like `!tnt`, `!say hello`, with `{args}`, plus `exact`, `contains`, `regex` matching
- "Every 100 likes" counters (whole chat or per viewer)
- Follow / share / subscribe / join, with "once per viewer" de-duplication
- Global and per-viewer cooldowns, `repeat`, `randomOne` (mystery box), `wait: 2` delays
- Placeholders: `{nickname}`, `{giftName}`, `{count}`, `{random:1-10}`, `{randomOf:a|b|c}` …
- Viewer names and comments are cleaned so they **can't break out of quotes** or inject commands
- Rate-limited queue (no server lag spikes from a gift flood), a cap per trigger, pause and clear buttons
- Commands wait in the queue if the server restarts, then go through
- Auto-reconnect to TikTok: start it before you go live and it connects when you do
- Local **web dashboard** with live log, stats, a **simulator** to test rules without going live,
  "Test" button per rule, and a command console
- Config reloads automatically when you save `config.yml` or a profile file

## Setup

### 1. Turn on RCON on your Minecraft server

In `server.properties`:

```properties
enable-rcon=true
rcon.port=25575
rcon.password=pick-a-long-random-password
```

Restart the server. **Don't open port 25575 to the internet**; if the bridge runs on the same PC
or network as the server, you don't need to.

*Hosted server?* If your host lets you turn on RCON, use its address, RCON port and password.
If it doesn't offer RCON, this tool can't reach that server.

*Singleplayer?* RCON is a server feature, so run a local server on your PC and join it
(`localhost`). That's the usual setup for TikTok streams anyway.

### 2a. Linux: the AppImage (easiest)

Download `TikTok-Minecraft-Bridge-<version>-x86_64.AppImage` from the
[latest release](https://github.com/lia2er/TikToMine/releases/latest) (or `-aarch64` for 64-bit ARM such as a
Raspberry Pi 4/5), put it in its own folder, and make it executable:

```bash
chmod +x TikTok-Minecraft-Bridge-*.AppImage
./TikTok-Minecraft-Bridge-1.1.0-x86_64.AppImage
```

or double-click it in your file manager (you may need to allow it to run as a program in the
file's properties first). Node.js is included; nothing else to install.

- It creates `config.yml` (and `tiktok-mc-bridge.log`) **in the same folder as the AppImage**.
  If that folder isn't writable it uses `~/.config/tiktok-mc-bridge/` instead.
- On first run it keeps running and opens the dashboard on its **Settings** tab, where you link
  your TikTok account and connect your Minecraft server (see [Settings tab](#settings-tab)).
  No restart needed.
- Only one copy runs at a time: starting a new one closes the copy that's already running
  (for example an older version), so the dashboard always shows the one you just started.
- Started without a terminal, it opens the dashboard in your browser; stop it with the
  dashboard's **Quit** button. From a terminal, Ctrl+C stops it. Options work the same:
  `./TikTok-Minecraft-Bridge-*.AppImage --offline`.
- Needs a glibc-based distro from about 2019 on (glibc 2.28+: Ubuntu 20.04+, Debian 10+,
  Fedora 29+, RHEL/Rocky 8+, Arch, Mint…). Alpine/musl is not supported.
- If it says FUSE is missing, it still runs (it unpacks itself first). You can install
  `fuse3` to make it start a bit faster.

To build the AppImages yourself: `npm run build:appimage` (this machine's CPU) or
`./packaging/build-appimage.sh aarch64`. Output goes to `dist/`.

### 2b. Windows, macOS, or Linux from source: install Node.js

Install the **LTS** version from <https://nodejs.org> (version 20 or newer).

### 3. Get the bridge and run it (from source)

Download/copy this folder, then:

- **Windows:** double-click `start.bat`
- **macOS / Linux:** run `./start.sh`
- or from a terminal: `npm install`, then `npm start`

The first run creates `config.yml` and opens the dashboard at **<http://127.0.0.1:8787>** on its
**Settings** tab. Link your TikTok account, enter the RCON password and your Minecraft name there
(see [Settings tab](#settings-tab)). You can also edit `config.yml` by hand; it reloads when saved.

### 4. Test before going live

```bash
npm run simulate
```

This starts without connecting to TikTok. Use **Simulate a TikTok event** or a rule's **Test**
button in the dashboard and watch the commands run in-game.

When you go live, start it normally (`start.bat` / `npm start`). If you're not live yet it waits
and retries every 30 seconds.

## Settings tab

Everything you'd otherwise type into `config.yml`, with buttons. Until the basics are filled in,
the dashboard opens here and shows a **Finish setting up** bar.

- **TikTok account**: type your @name or paste your profile link and click **Link account**. No
  password or login: the bridge only reads your public LIVE, so it connects once you go live.
  **More options**: gift streak mode, how often to retry when you're not live, and an optional
  Euler Stream key.
- **Minecraft server**: address, RCON port and password. **Test connection** tries them *without
  saving* and shows who's online; **Save & connect** uses them right away. "How to turn on RCON"
  shows the `server.properties` lines to copy.
- **You in Minecraft**: your player name, or **Pick from players online** (or "nearest player",
  `@p`).
- **Advanced**: commands per second, the most runs from one gift event, the most commands waiting,
  the Minecraft game file for pictures, and the dashboard port (that one needs a restart).

Passwords and keys are never shown again or sent to the browser: the field says "saved (type to
change)", and leaving it empty keeps the saved one. Saving changes only those values in
`config.yml`, keeping its comments and layout; the previous file is kept as `config.yml.bak`. If
the current profile has its own `player`, `rcon` or `queue`, the tab says so.

## Rule editor

Open the dashboard (<http://127.0.0.1:8787>) and click **Rule editor**.

1. **+ New rule**, or pick a rule on the left.
2. **When**: choose the event.
   - *Gift*: click **🎁 Choose gifts** to pick from a grid of gifts with pictures and coin prices
     (search, filter by price, sort), or type a name. Leave it empty for any gift. Optionally limit
     it to a coin range, e.g. "at least 100 coins".

     The first time the bridge connects to your LIVE, it saves your region's full gift list and
     the gifts' pictures (`cache/gifts/`), so the picker shows your real gifts from then on, also
     offline. Before that it shows popular gifts with approximate prices.
   - *Likes*: "run once every **N** likes".
   - *Comment*: e.g. starts with the word `!tnt`.
   - Follow, share, subscribe, join, or "the bridge connects".
3. **Then do**: add actions from the menu. Mobs, items, effects and sounds are chosen from a
   **grid with pictures** (from your Minecraft game files) and their names in your language; search
   by name or id, or type any id, e.g. one from a mod. Short choices (title style, weather, time,
   colour) are buttons. Each action shows the exact Minecraft command(s) it will
   send. Click a placeholder chip (`{nickname}`, `{giftName}`, `{count}`…) to insert it into the
   last text box you clicked.
4. **Limits & options**: repeat, cooldowns, once per viewer, "pick ONE action at random"
   (mystery box), and "stop here".
5. **▶ Test this rule now** runs it in Minecraft as "Test Viewer", even before saving.
6. **Save & apply**: it's live immediately. The previous file is kept as `config.yml.bak`.

| Action | Settings |
|---|---|
| Spawn mob | mob, how many, name it after the viewer, distance from you, extra NBT |
| Give item | item, how many |
| Potion effect | effect, seconds, level |
| Drop TNT | how many, fuse seconds, height |
| Lightning strike | how many, distance |
| Message / title | chat, big title, title + subtitle, or action bar; text; color |
| Play sound | sound, volume, pitch |
| Weather / Time of day | clear/rain/thunder and duration / day, noon, night, midnight |
| Wait | seconds before the next action |
| Custom command(s) | any Minecraft commands, one per line |

The editor writes the `rules:` section of `config.yml` and keeps the rest of the file and its
comments. If you've written rules by hand, they open as "Custom command" actions.

## Profiles

A profile is its own set of rules. Pick one in the menu at the top of the dashboard; it switches
right away, even mid-stream. **Profiles…** next to it creates (empty, or a copy of another
profile), renames and deletes them.

- The **Default** profile's rules are the `rules:` in `config.yml`. Every other profile is a file
  in the `profiles` folder next to it, e.g. `profiles/Chaos night.yml`, with its own `rules:`.
- Your TikTok, RCON and dashboard settings are shared by all profiles. A profile file can also
  have its own `player:`, `rcon:` or `queue:` to override them, e.g. for a different server.
- The profile you pick is remembered in `config.yml` (`profile: Chaos night`). To start with a
  specific one: `--profile "Chaos night"`.
- Deleting a profile renames its file to `.deleted` instead of removing it, in case it was a mistake.

## Previews and OBS overlay

The dashboard's **Preview** tab draws a picture of the current profile's rules: what each gift,
like goal, chat command or follow does, with coin values. It is made from your rules, so it is
always up to date.

- **Download PNG** (or **Copy image**) for your TikTok profile, a pinned comment or a poster.
- **OBS overlay**: add a *Browser* source in OBS with the address shown in the tab (it looks like
  `http://127.0.0.1:8787/overlay?width=900&columns=2`). It redraws itself when you save rules or
  switch profiles. Set the source's width to the width in the tab; the background is transparent.
- Choose the title, number of columns, size, background, which events to include, and whether
  messages and sounds count as rewards. To leave one rule out, add `hideInPreview: true` to it.

**Minecraft pictures** (mobs as their spawn eggs, items, potion effects) come from the game files
of your own Minecraft Java installation. The official launcher and Prism Launcher / MultiMC are
found automatically; for anything else set `textures.jar` in `config.yml` to a client `.jar`. With
no installation, the tab offers to download the game files from Mojang once (about 40 MB, kept in
the `cache` folder). Minecraft's art isn't included with this app because it belongs to Mojang.
Anything without a picture shows as a letter tile.

**Gift pictures** are saved to `cache/gifts` when the bridge connects to your LIVE (pictures for
your region's whole gift list) and whenever a gift arrives, so they are there for later. You can upload your own (PNG, WebP, JPEG or GIF, up to 2 MB) for any
gift in the Preview tab, which also works before your first stream.

## Language

The bridge speaks **English** and **Ukrainian** (Українська): the dashboard, the rule editor, the
preview pictures, the OBS overlay, log messages and errors.

- Switch with the **EN / УКР** menu at the top of the dashboard. Everything changes right away,
  unsaved rule edits included, and the choice is saved as `language:` in `config.yml`.
- `language: auto` (the default) follows your computer's language. `--lang uk` or `--lang en`
  overrides it for one run.
- Mob, item and effect names in the preview and editor come from Minecraft's own translations.
  They're read from your game files when possible; otherwise a built-in list is used. The Preview
  tab can download the official names from Mojang.
- On first run in Ukrainian, `config.yml` is made from `config.example.uk.yml`, with Ukrainian rule
  names and messages.
- Things TikTok and Minecraft define stay as they are: gift names (as TikTok sends them), and
  mob/item ids and commands (`zombie`, `summon`). The OBS overlay follows the dashboard's language;
  add `&lang=uk` or `&lang=en` to its address to fix it.

## Writing rules by hand

Rules live under `rules:` in `config.yml`. **Every matching rule runs**, top to bottom, unless a
rule has `stop: true`. `config.example.yml` has many ready-made examples.

```yaml
rules:
  - name: Rose → zombie
    on: gift
    gift: Rose
    actions:
      - { type: spawn, mob: zombie, amount: 1, nameTag: true, distance: 3 }

  - name: Big gifts → lightning
    on: gift
    minDiamonds: 100      # coin value of ONE gift
    perGift: false        # once per gift event, not once per gift in the streak
    cooldown: 10
    actions:
      - { type: weather, weather: thunder, seconds: 120 }
      - { type: wait, seconds: 2 }
      - { type: lightning, amount: 2, distance: 5 }

  - name: "!tnt"
    on: comment
    match: "!tnt"
    userCooldown: 30      # each viewer can do this once per 30 seconds
    commands:             # raw commands work too (run after any actions)
      - 'execute at {player} run summon minecraft:tnt ~ ~4 ~ {fuse:60}'

  - name: Every 100 likes
    on: like
    every: 100
    actions:
      - { type: give, item: diamond, amount: 1 }
```

The action types and their settings are listed at the top of `config.example.yml`.

### Rule options

| Option | For | Meaning |
|---|---|---|
| `on` | all | `gift`, `comment`, `like`, `follow`, `share`, `join`, `subscribe`, `connected` |
| `actions` | all | list of ready-made actions (see Rule editor); this is what the editor writes |
| `commands` | all | raw commands (no `/` needed), run after the actions; an entry can also be `wait: 2` or a list (group) |
| `name` | all | shown in the log and dashboard |
| `enabled` | all | `false` turns the rule off |
| `repeat` | all | run the commands N times per trigger |
| `randomOne` | all | pick ONE action (or `commands` entry) at random each time |
| `cooldown` | all | seconds before the rule can fire again (for everyone) |
| `userCooldown` | all | seconds before the same viewer can trigger it again |
| `oncePerUser` | all | only once per viewer per session (default on for `follow` and `join`) |
| `stop` | all | don't check rules below this one when it fires |
| `hideInPreview` | all | leave this rule out of the Preview picture and OBS overlay |
| `gift` | gift | gift name, id, or a list; leave out to match any gift |
| `minDiamonds` / `maxDiamonds` | gift | coin value range of one gift |
| `perGift` | gift | default `true`: 5 roses = 5 runs. `false`: once per event |
| `match` | comment | text or list of texts |
| `matchMode` | comment | `command` (default: first word), `exact`, `contains`, `regex`, `any` |
| `every` | like | run once per N likes |
| `perUser` | like | count `every` per viewer instead of all together |

### Placeholders

| Placeholder | Value |
|---|---|
| `{player}` | your Minecraft name from config |
| `{nickname}` / `{user}` | viewer's display name / @handle |
| `{safeUser}` | handle with only `A-Z a-z 0-9 _` (max 16), for places that need a plain name |
| `{giftName}` `{giftId}` `{count}` | gift info; `count` is how many in this trigger |
| `{diamonds}` `{totalDiamonds}` | coin value of one gift / of all `count` gifts |
| `{comment}` `{args}` `{arg1}` `{arg2}` `{arg3}` | full comment; text after the `!command`; its words |
| `{likes}` `{totalLikes}` | likes in this event / likes on the stream so far |
| `{subMonth}` | subscription month |
| `{i}` `{times}` | which repetition this is (1-based) / how many in total |
| `{random:1-10}` | random whole number in a range, e.g. `~{random:-5-5}` |
| `{randomOf:zombie\|skeleton}` | random pick from a list |

Viewer text is cleaned before it's put into a command: line breaks, control characters and `§`
color codes are removed, and `"` and `\` are escaped, so it's safe inside `"..."` in `tellraw`,
`title` and NBT like `CustomName:"{nickname}"`.

### Command syntax and Minecraft versions

Commands are sent as-is, so use the syntax of **your** server's version. The examples use
current Java Edition syntax (text components as SNBT/JSON, `fuse` for TNT). For example
`CustomName:"{nickname}"` works on 1.21.5+, while older versions need
`CustomName:'{"text":"{nickname}"}'`. If a command is wrong, the dashboard shows the server's
error message next to it.

## Dashboard

<http://127.0.0.1:8787>: the profile menu, the Rule editor, Preview and Settings tabs, connection status, stream stats, live log of TikTok events and every
command with the server's reply, the event simulator, a command console, per-rule Test buttons,
and Pause / Clear queue / Reload config.

It only listens on your own computer by default (`dashboard.host: 127.0.0.1`), and it refuses
requests from other websites, so a web page open in your browser can't send commands to your
server.

## Settings reference

```yaml
tiktok:
  username: ""            # your @handle
  apiKey: ""              # optional Euler Stream key (see below)
  reconnectSeconds: 30
  streakMode: live        # live | end
rcon: { host: 127.0.0.1, port: 25575, password: "" }
player: "@p"
queue:
  commandsPerSecond: 20
  maxQueue: 1000
  maxRepeat: 100          # most runs one trigger can cause
dashboard: { enabled: true, host: 127.0.0.1, port: 8787 }
textures: { jar: "" }     # Minecraft client .jar for preview pictures; empty = find it
profile: ""               # set by the dashboard's profile menu
language: auto            # en | uk | auto (your computer's language)
```

Command-line options: `--config <file>`, `--profile <name>`, `--lang <en|uk>`, `--offline` (no
TikTok, use the simulator), `--no-dashboard`, `--version`.

Next to `config.yml` the bridge keeps `profiles/` (rule profiles), `cache/` (preview pictures; safe
to delete) and, when started without a terminal, `tiktok-mc-bridge.log`.

## How the TikTok connection works (and its limits)

TikTok has no official API for reading LIVE events. Like TikFinity and every similar tool,
this uses an unofficial connection, the open-source
[TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector) library, so:

- TikTok can change things and break it; updating usually fixes it: `npm update tiktok-live-connector`
- Connecting goes through Euler Stream's signing server, which is free with rate limits. If you
  see rate-limit or sign errors, get a key at eulerstream.com and put it in `tiktok.apiKey`.
- Gift names are TikTok's names (they vary by region/language). When live, the exact names appear
  in the dashboard log; copy them into your rules, or use `minDiamonds` instead of names.

## Troubleshooting

| Message | Fix |
|---|---|
| `Cannot reach RCON at …` | Server not running, `enable-rcon=true` missing, wrong host/port, or a firewall |
| `RCON authentication failed` | `rcon.password` doesn't match `server.properties` |
| `@name is not live right now` | Normal before you go live; it keeps retrying |
| Command shows red in the log | Minecraft rejected it. The reply says why (usually syntax for your version) |
| Preview shows letters instead of mobs/items | No Minecraft installation found: use **Download from Mojang** in the Preview tab, or set `textures.jar` |
| A gift has no picture in the preview | It's saved the first time someone sends that gift while you're live, or upload one in the Preview tab |
| The dashboard looks old (e.g. no Rule editor tab) | An older copy is still running. Version 1.1.0 and newer close it automatically when started; otherwise press **Quit** in the old dashboard (or end the `tiktok-mc-bridge` process) and start the new one. The version is shown next to the title. |
| Too much happening at once | Lower `queue.maxRepeat`, add `cooldown`, or press Pause / Clear queue |

## Versions and releases

Versions follow [Semantic Versioning](https://semver.org) and are listed in
[CHANGELOG.md](CHANGELOG.md). The version is shown next to the dashboard title, and
`--version` prints it. Each version is a git tag `vX.Y.Z` with a
[GitHub Release](https://github.com/lia2er/TikToMine/releases) that has the AppImage attached.

Making a release:

1. `npm version <patch|minor|major> --no-git-tag-version` (updates `package.json` and
   `package-lock.json`), and add the version to `CHANGELOG.md`.
2. `npm test`, then `npm run build:appimage` (and `./packaging/build-appimage.sh aarch64`
   for ARM). Files go to `dist/`. Write checksums: `cd dist && sha256sum *.AppImage > SHA256SUMS.txt`.
3. Merge to `main`, then on GitHub: **Releases → Draft a new release**, create the tag
   `vX.Y.Z` on `main`, paste the changelog entry, attach the AppImages and `SHA256SUMS.txt`,
   and publish.

## Development

```bash
npm test
```

Tests cover the RCON protocol (against a fake server), rule matching, cooldowns, like counters,
gift streaks, placeholders, escaping, every editor action type, profiles, both languages (same keys and placeholders), reading textures from
a game `.jar`, gift pictures, and turning rules into preview cards.
