// The bridge's own messages (log, errors, command-line help) in English and Ukrainian.
// Each entry is [English, Ukrainian]; see public/i18n.js for the format.

import { makeTranslator, normalizeLanguage } from '../public/i18n.js';

const n = (en, uk) => [en, uk];

export const MESSAGES = {
  // Startup and files
  'start.started': n('tiktok-mc-bridge {version} started', 'tiktok-mc-bridge {version} запущено'),
  'start.replacing': n('Another copy of the bridge ({version}) is already running on port {port}. Closing it so this one takes over…',
    'Інша копія мосту ({version}) уже працює на порту {port}. Закриваю її, щоб працювала ця…'),
  'start.olderVersion': n('an older version', 'старіша версія'),
  'start.replaced': n('The other copy has stopped.', 'Іншу копію зупинено.'),
  'start.oldWontQuit': n('Another copy of the bridge on port {port} did not stop. Close it (its Quit button, or end the "tiktok-mc-bridge" process), then start this one again.',
    'Інша копія мосту на порту {port} не зупинилася. Закрийте її (кнопкою «Вийти» або завершивши процес "tiktok-mc-bridge") і запустіть цю знову.'),
  'start.failedTitle': n('tiktok-mc-bridge could not start', 'tiktok-mc-bridge не вдалося запустити'),
  'start.config': n('Config: {file}', 'Налаштування: {file}'),
  'start.profile': n(
    { one: 'Profile: {name} ({n} rule)', other: 'Profile: {name} ({n} rules)' },
    { one: 'Профіль: {name} ({n} правило)', few: 'Профіль: {name} ({n} правила)', many: 'Профіль: {name} ({n} правил)', other: 'Профіль: {name} ({n} правила)' },
  ),
  'start.logFile': n('Log file: {file}', 'Файл журналу: {file}'),
  'start.language': n('Language: English (change it at the top of the dashboard)', 'Мова: українська (змінити можна вгорі панелі)'),
  'start.firstRun': n('First run: created {file}', 'Перший запуск: створено {file}'),
  'settings.saved': n('Settings saved: {list}', 'Налаштування збережено: {list}'),
  'settings.unknown': n('"{key}" can\'t be changed here', '«{key}» тут змінити не можна'),
  'settings.badNumber': n('Enter a whole number from {min} to {max}', 'Введіть ціле число від {min} до {max}'),
  'settings.badUsername': n('That doesn\'t look like a TikTok name: use letters, numbers, . and _ (like my.name_1), or paste your profile link', 'Це не схоже на нік TikTok: літери, цифри, . і _ (напр. my.name_1), або вставте посилання на профіль'),
  'settings.badHost': n('Enter the server\'s address, e.g. 127.0.0.1 or play.example.com', 'Введіть адресу сервера, напр. 127.0.0.1 або play.example.com'),
  'settings.badPlayer': n('Enter your Minecraft name', 'Введіть свій нік у Minecraft'),
  'start.firstRunHelp': n('Open the dashboard\'s Settings tab to link your TikTok account and connect your Minecraft server.', 'Відкрийте вкладку «Налаштування» на панелі, щоб прив’язати акаунт TikTok і під’єднати сервер Minecraft.'),
  'start.offline': n('Offline mode: not connecting to TikTok. Use the dashboard simulator.', 'Офлайн-режим: без підключення до TikTok. Користуйтеся імітатором у панелі.'),
  'start.dashboard': n('Dashboard: {url}', 'Панель: {url}'),
  'start.shutdown': n('Shutting down…', 'Завершення роботи…'),
  'config.error': n('Config error: {error}', 'Помилка в налаштуваннях: {error}'),
  'config.errorTitle': n('TikTok → Minecraft: config error', 'TikTok → Minecraft: помилка в налаштуваннях'),
  'config.notReloaded': n('Config not reloaded: {error}', 'Налаштування не перезавантажено: {error}'),
  'config.notYaml': n('{file} is not valid YAML: {error}', '{file} містить помилку YAML: {error}'),
  'config.yamlFixFirst': n('{file} has a YAML error, fix it first: {error}', 'У {file} помилка YAML, спершу виправте її: {error}'),
  'config.streakMode': n('tiktok.streakMode must be "live" or "end"', 'tiktok.streakMode має бути "live" або "end"'),
  'config.language': n('language must be "auto", "en" or "uk"', 'language має бути "auto", "en" або "uk"'),
  'language.set': n('Language: English', 'Мова: українська'),

  // Rule validation
  'rule.notMapping': n('{where} must be a mapping', '{where} має бути набором полів (mapping)'),
  'rule.badOn': n('{where}: "on" must be one of {list} (got "{got}")', '{where}: "on" має бути одним із: {list} (зараз "{got}")'),
  'rule.badAction': n('{where}: action {i}: {error}', '{where}: дія {i}: {error}'),
  'rule.noActions': n('{where}: needs at least one action or entry under "commands"', '{where}: потрібна хоча б одна дія або запис у "commands"'),
  'rule.badCommand': n('{where}: each command must be a string, a list of strings, or {wait: seconds}', '{where}: кожна команда має бути рядком, списком рядків або {wait: секунди}'),
  'rule.badMatchMode': n('{where}: matchMode must be command, exact, contains, regex or any', '{where}: matchMode має бути command, exact, contains, regex або any'),
  'rule.badRegex': n('{where}: invalid regex: {error}', '{where}: неправильний regex: {error}'),
  'rule.where': n('rules[{i}]', 'rules[{i}]'),
  'action.empty': n('A custom command action is empty', 'Дія «Свої команди» порожня'),
  'action.unknown': n('Unknown action type "{type}"', 'Невідомий тип дії "{type}"'),
  'rules.notList': n('rules must be a list', 'rules має бути списком'),
  'rules.noSuch': n('No such rule', 'Такого правила немає'),
  'rules.saved': n(
    { one: 'Saved {n} rule to profile "{profile}" (previous version: {backup})', other: 'Saved {n} rules to profile "{profile}" (previous version: {backup})' },
    { one: 'Збережено {n} правило в профіль «{profile}» (попередня версія: {backup})', few: 'Збережено {n} правила в профіль «{profile}» (попередня версія: {backup})', many: 'Збережено {n} правил у профіль «{profile}» (попередня версія: {backup})', other: 'Збережено {n} правила в профіль «{profile}» (попередня версія: {backup})' },
  ),

  // Profiles
  'profile.default': n('Default', 'Основний'),
  'profile.badName': n('Profile names can use letters, numbers, spaces, - and _ (max 40 characters)', 'Назва профілю може містити літери, цифри, пробіли, - і _ (до 40 символів)'),
  'profile.notFound': n('Profile "{name}" not found ({file}). Using Default.', 'Профіль «{name}» не знайдено ({file}). Використовується основний.'),
  'profile.invalid': n('Profile "{name}": {error}. Using Default.', 'Профіль «{name}»: {error}. Використовується основний.'),
  'profile.noSuch': n('No profile called "{name}"', 'Профілю «{name}» немає'),
  'profile.reserved': n('"Default" is the built-in profile; pick another name', '«Default» — вбудований профіль; виберіть іншу назву'),
  'profile.exists': n('A profile called "{name}" already exists', 'Профіль «{name}» уже існує'),
  'profile.cantRename': n('The Default profile can\'t be renamed', 'Основний профіль не можна перейменувати'),
  'profile.cantDelete': n('The Default profile can\'t be deleted', 'Основний профіль не можна видалити'),
  'profile.switched': n(
    { one: 'Switched to profile "{name}" ({n} rule)', other: 'Switched to profile "{name}" ({n} rules)' },
    { one: 'Перемкнуто на профіль «{name}» ({n} правило)', few: 'Перемкнуто на профіль «{name}» ({n} правила)', many: 'Перемкнуто на профіль «{name}» ({n} правил)', other: 'Перемкнуто на профіль «{name}» ({n} правила)' },
  ),
  'profile.loaded': n(
    { one: 'Loaded profile "{name}": {n} rule', other: 'Loaded profile "{name}": {n} rules' },
    { one: 'Завантажено профіль «{name}»: {n} правило', few: 'Завантажено профіль «{name}»: {n} правила', many: 'Завантажено профіль «{name}»: {n} правил', other: 'Завантажено профіль «{name}»: {n} правила' },
  ),
  'profile.created': n('Created empty profile "{name}"', 'Створено порожній профіль «{name}»'),
  'profile.copied': n('Created profile "{name}" as a copy of "{from}"', 'Створено профіль «{name}» як копію «{from}»'),
  'profile.renamed': n('Renamed profile "{from}" to "{to}"', 'Профіль «{from}» перейменовано на «{to}»'),
  'profile.deleted': n('Deleted profile "{name}" (kept as {file})', 'Профіль «{name}» видалено (збережено як {file})'),
  'profile.header': n(
    '# Rule profile "{name}" for tiktok-mc-bridge.\n# Switch profiles in the dashboard. Shared settings (TikTok, RCON, ...) are in config.yml;\n# you can also put player:, rcon: or queue: here to override them for this profile only.\n',
    '# Профіль правил «{name}» для tiktok-mc-bridge.\n# Профілі перемикаються в панелі. Спільні налаштування (TikTok, RCON, ...) — у config.yml;\n# сюди також можна додати player:, rcon: або queue:, щоб змінити їх лише для цього профілю.\n',
  ),

  // Engine
  'engine.paused': n('Paused: commands will wait in the queue', 'Пауза: команди чекатимуть у черзі'),
  'engine.resumed': n('Resumed', 'Продовжено'),
  'engine.capped': n('"{rule}" wanted to run {times}x, capped at queue.maxRepeat={cap}', '«{rule}» мало виконатися {times} разів, обмежено до queue.maxRepeat={cap}'),
  'engine.queueFull': n('Command queue full ({max}); dropping oldest commands', 'Черга команд заповнена ({max}); найстаріші команди відкидаються'),
  'engine.cleared': n('Cleared {n} queued command(s)', 'Очищено команд у черзі: {n}'),
  'engine.reset': n('Cooldowns and counters reset', 'Затримки й лічильники скинуто'),
  'ev.viewer': n('viewer', 'глядач'),
  'ev.gift': n(
    { one: '{who} sent {count}× {gift} ({n} coin each)', other: '{who} sent {count}× {gift} ({n} coins each)' },
    { one: '{who} надсилає {count}× {gift} ({n} монета за шт.)', few: '{who} надсилає {count}× {gift} ({n} монети за шт.)', many: '{who} надсилає {count}× {gift} ({n} монет за шт.)', other: '{who} надсилає {count}× {gift} ({n} монети за шт.)' },
  ),
  'ev.comment': n('{who}: {comment}', '{who}: {comment}'),
  'ev.like': n('{who} liked ×{n}', '{who} ставить вподобайки ×{n}'),
  'ev.follow': n('{who} followed', '{who} підписується'),
  'ev.share': n('{who} shared the stream', '{who} ділиться стрімом'),
  'ev.join': n('{who} joined', '{who} заходить на стрім'),
  'ev.subscribe': n('{who} subscribed', '{who} оформлює платну підписку'),
  'ev.connected': n('connected to the LIVE', 'підключено до ефіру'),

  // Rule summaries (Live tab list)
  'sum.anyGift': n('any gift', 'будь-який подарунок'),
  'sum.minCoins': n('≥{n} coins', '≥{n} монет'),
  'sum.anyComment': n('any comment', 'будь-який коментар'),
  'sum.everyLikes': n(
    { one: 'every like', other: 'every {n} likes' },
    { one: 'кожна {n} вподобайка', few: 'кожні {n} вподобайки', many: 'кожні {n} вподобайок', other: 'кожні {n} вподобайки' },
  ),
  'sum.perViewer': n(' per viewer', ' на глядача'),
  'sum.everyLikeEvent': n('every like event', 'кожна подія вподобайок'),
  'sum.cooldown': n('cooldown {n}s', 'затримка {n} с'),
  'sum.userCooldown': n('per-viewer cooldown {n}s', 'затримка для глядача {n} с'),
  'sum.once': n('once per viewer', 'раз на глядача'),
  'sum.commands': n(
    { one: '{n} command', other: '{n} commands' },
    { one: '{n} команда', few: '{n} команди', many: '{n} команд', other: '{n} команди' },
  ),

  // RCON
  'rcon.connected': n('RCON connected to {addr}', 'RCON підключено до {addr}'),
  'rcon.disconnected': n('RCON disconnected: {error}', 'RCON відключено: {error}'),
  'rcon.noPassword': n('Enter the RCON password in the dashboard\'s Settings tab (the rcon.password from server.properties)', 'Вкажіть rcon.password у config.yml (такий самий, як rcon.password у server.properties)'),
  'rcon.authFailed': n('RCON authentication failed: wrong rcon.password', 'Помилка входу RCON: неправильний rcon.password'),
  'rcon.timeout': n('RCON connection to {addr} timed out', 'Час очікування з’єднання RCON з {addr} вичерпано'),
  'rcon.refused': n('Cannot reach RCON at {addr} (is the server running with enable-rcon=true?)', 'Не вдається з’єднатися з RCON на {addr} (сервер запущено з enable-rcon=true?)'),
  'rcon.notConnected': n('RCON not connected', 'RCON не підключено'),
  'rcon.tooLong': n('Command is longer than {n} bytes, which RCON does not allow', 'Команда довша за {n} байтів, а RCON такого не дозволяє'),
  'rcon.closed': n('RCON connection closed', 'З’єднання RCON закрито'),
  'rcon.requestTimeout': n('RCON request timed out', 'Час очікування відповіді RCON вичерпано'),
  'rcon.stopped': n('RCON client stopped', 'Клієнт RCON зупинено'),
  'rcon.settingsChanged': n('RCON settings changed', 'Налаштування RCON змінено'),

  // TikTok
  'tt.connected': n('Connected to TikTok LIVE of @{user}', 'Підключено до ефіру TikTok @{user}'),
  'tt.connecting': n('Connecting to TikTok LIVE of @{user}…', 'Підключення до ефіру TikTok @{user}…'),
  'tt.noUser': n('Set tiktok.username in config.yml', 'Вкажіть tiktok.username у config.yml'),
  'tt.offline': n('@{user} is not live right now', '@{user} зараз не в ефірі'),
  'tt.retry': n('{error}. Retrying in {n}s', '{error}. Нова спроба через {n} с'),
  'tt.badEvent': n('Could not read a TikTok event: {error}', 'Не вдалося прочитати подію TikTok: {error}'),
  'tt.ended': n('The LIVE ended. Waiting for the next one', 'Ефір завершився. Чекаю на наступний'),
  'tt.disconnected': n('Disconnected from TikTok', 'Відключено від TikTok'),

  // Dashboard
  'dash.forbidden': n('Refused: requests are only accepted from this dashboard', 'Відхилено: запити приймаються лише з цієї панелі'),
  'dash.emptyCommand': n('Type a command first', 'Спершу введіть команду'),
  'dash.notFound': n('Not found', 'Не знайдено'),
  'dash.portBusy': n('Dashboard port {port} is used by another program. Close it, or set another dashboard.port in config.yml.',
    'Порт панелі {port} зайнятий іншою програмою. Закрийте її або вкажіть інший dashboard.port у config.yml.'),
  'dash.portInUse': n('Dashboard port {port} is already in use. Change dashboard.port in config.yml.', 'Порт панелі {port} уже зайнятий. Змініть dashboard.port у config.yml.'),
  'dash.error': n('Dashboard: {error}', 'Панель: {error}'),

  // Pictures
  'pic.notImage': n('That file is not a PNG, WebP, JPEG or GIF picture', 'Цей файл не є зображенням PNG, WebP, JPEG чи GIF'),
  'pic.tooBig': n('Pictures can be at most 2 MB', 'Зображення може бути не більше 2 МБ'),
  'gifts.catalogSaved': n('Saved your stream\'s gift list ({n} gifts) for the gift picker; fetching their pictures in the background.',
    'Збережено список подарунків вашого стріму (подарунків: {n}) для вибору подарунків; картинки завантажуються у фоні.'),
  'gifts.catalogFailed': n('Could not save the gift list: {error}', 'Не вдалося зберегти список подарунків: {error}'),
  'gifts.picturesSaved': n('Saved {n} gift pictures.', 'Збережено картинок подарунків: {n}.'),
  'pic.saved': n('Saved the picture of the "{name}" gift for previews', 'Зображення подарунка «{name}» збережено для прев’ю'),
  'pic.uploaded': n('Saved your picture for the "{name}" gift', 'Ваше зображення для подарунка «{name}» збережено'),
  'pic.failed': n('Could not download the picture of the "{name}" gift: {error}', 'Не вдалося завантажити зображення подарунка «{name}»: {error}'),
  'tex.notZip': n('{file} is not a zip/jar file', '{file} не є файлом zip/jar'),
  'tex.httpFailed': n('Mojang download failed: HTTP {status}', 'Не вдалося завантажити з Mojang: HTTP {status}'),
  'tex.damaged': n('Downloaded file is damaged (checksum mismatch); try again', 'Завантажений файл пошкоджено (контрольна сума не збігається); спробуйте ще раз'),
  'tex.downloaded': n('Downloaded the Minecraft {version} game files for previews', 'Завантажено файли гри Minecraft {version} для прев’ю'),

  // Command line
  'cli.help': n(
    `Usage: tiktok-mc-bridge [options]   (npm start -- [options] from source)
  -c, --config <file>  config file (default: config.yml next to the app, or
                       next to the .AppImage file)
  -p, --profile <name> start with this rule profile (default: the one picked in the dashboard)
  -l, --lang <en|uk>   language for this run (default: language in config.yml)
  --offline            do not connect to TikTok (test rules with the dashboard simulator)
  --no-dashboard       do not start the web dashboard
  -v, --version        show the version`,
    `Використання: tiktok-mc-bridge [параметри]   (з вихідного коду: npm start -- [параметри])
  -c, --config <файл>  файл налаштувань (типово: config.yml поруч із програмою
                       або поруч із файлом .AppImage)
  -p, --profile <назва> запустити з цим профілем правил (типово: вибраний у панелі)
  -l, --lang <en|uk>   мова для цього запуску (типово: language у config.yml)
  --offline            не підключатися до TikTok (перевіряйте правила імітатором у панелі)
  --no-dashboard       не запускати веб-панель
  -v, --version        показати версію`,
  ),
};

let current = 'en';
let translator = makeTranslator(MESSAGES, current);

/** The language the bridge talks in. */
export const getLanguage = () => current;

export function setLanguage(lang) {
  current = lang === 'uk' ? 'uk' : 'en';
  translator = makeTranslator(MESSAGES, current);
  return current;
}

/** Translates a bridge message into the current language. */
export const tr = (key, vars) => translator(key, vars);

/** Turns the "language" setting into en/uk; "auto" (or nothing) follows the computer's language. */
export function resolveLanguage(setting, env = process.env) {
  const explicit = normalizeLanguage(setting);
  if (explicit) return explicit;
  for (const v of [env.LC_ALL, env.LC_MESSAGES, env.LANG, env.LANGUAGE]) {
    const l = normalizeLanguage(String(v || '').split(':')[0]);
    if (l) return l;
  }
  try {
    return normalizeLanguage(Intl.DateTimeFormat().resolvedOptions().locale) || 'en';
  } catch {
    return 'en';
  }
}
