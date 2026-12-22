// Fills {placeholders} in command templates.
//
// Values that come from TikTok viewers (names, comments) are made safe before they reach
// the command line: control characters, newlines and Minecraft "§" color codes are removed,
// and backslashes and double quotes are escaped so they can sit inside "..." in
// tellraw / title text and in SNBT such as CustomName:"{nickname}" without breaking out.

const MAX_LEN = 100;

export function sanitize(value, maxLen = MAX_LEN) {
  let s = String(value ?? '');
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ');
  s = s.replace(/§./g, '').replace(/§/g, '');
  s = s.trim();
  if (s.length > maxLen) s = s.slice(0, maxLen - 1) + '…';
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** A safe Minecraft entity/player-like name: letters, digits and underscore only, max 16 chars. */
export function safeName(value) {
  const s = String(value ?? '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
  return s || 'viewer';
}

/**
 * Supported forms:
 *   {key}            sanitized value from vars
 *   {random:1-10}    random integer in range (inclusive)
 *   {randomOf:a|b|c} one of the listed words
 */
export function render(template, vars) {
  return String(template).replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)(?::([^{}]*))?\}/g, (match, key, arg) => {
    if (key === 'random' && arg) {
      const m = /^\s*(-?\d+)\s*-\s*(-?\d+)\s*$/.exec(arg);
      if (!m) return match;
      const lo = Math.min(+m[1], +m[2]);
      const hi = Math.max(+m[1], +m[2]);
      return String(lo + Math.floor(Math.random() * (hi - lo + 1)));
    }
    if (key === 'randomOf' && arg) {
      const opts = arg.split('|');
      return opts[Math.floor(Math.random() * opts.length)];
    }
    if (arg !== undefined) return match;
    if (!Object.prototype.hasOwnProperty.call(vars, key)) return match; // leave unknown placeholders alone (e.g. SNBT braces)
    const v = vars[key];
    return typeof v === 'number' ? String(v) : sanitize(v);
  });
}
