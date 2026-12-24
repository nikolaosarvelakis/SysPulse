// How long each app and game was the one in front, per day, while the screen was on. Only its name is kept: never a window's title or
// what is in it, and it never leaves your PC (your own phone can read it, when you connect one).
// A plain class without Electron, like usage.js: main.js feeds it one sample at a time.
const fs = require('fs');
const path = require('path');
const { writeSafe, dayKey } = require('./usage');
const { friendlyName, isKnownGame } = require('./gamesettings');

const GAP = 90000; // no sample for 90 s = the PC was asleep (the same as screen time)
const SAVE_EVERY = 120000;
const KEEP_DAYS = 730;
const nextMidnight = (t) => { const d = new Date(t); d.setHours(24, 0, 0, 0); return d.getTime(); };
const norm = (n) => n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || n; // "Hollow Knight" and "HollowKnight" are the same game

// Windows' own programs say their name in the language of Windows; here they get the English one
const WINDOWS = { lockapp: 'Lock screen', logonui: 'Lock screen', systemsettings: 'Windows Settings', taskmgr: 'Task Manager', snippingtool: 'Snipping Tool', screenclippinghost: 'Snipping Tool',
  notepad: 'Notepad', calculatorapp: 'Calculator', mspaint: 'Paint', cmd: 'Command Prompt', windowsterminal: 'Windows Terminal', photos: 'Photos', mmc: 'Windows tools', regedit: 'Registry Editor', control: 'Control Panel' };
const SHELL = /^(searchhost|searchapp|startmenuexperiencehost|shellexperiencehost|shellhost|textinputhost|dwm|sihost|applicationframehost|consent|credentialuibroker|pickerhost|openwith)$/;
const APPS = { steamwebhelper: 'Steam', steam: 'Steam', epicgameslauncher: 'Epic Games Launcher', eadesktop: 'EA app', riotclientux: 'Riot Client', 'riot client': 'Riot Client', leagueclientux: 'League of Legends client', presentmon: 'SysPulse' };
const MORE_GAMES = { robloxplayerbeta: 'Roblox', 'minecraft.windows': 'Minecraft', genshinimpact: 'Genshin Impact', overwatch: 'Overwatch', dota2: 'Dota 2' };
// in a games folder, but not a game
const NOT_GAMES = /wallpaper[ _]?engine|^blender|^obs[ _-]?studio|^obs64|launcher|riot client|social club|directx|steamworks|redist|online services|soundpad|crash|anticheat|setup|install/i;

// a = {n: name of the program, x: its file without .exe, g: the game's folder | '', d: '1' = the desktop itself}. Returns [name, 1 = a game | 0] or null
function nameApp(a, fpsApp) {
  const x = String(a?.x || fpsApp || '').replace(/\.exe$/i, ''), k = x.toLowerCase();
  if (!k) return null;
  if (k === 'explorer') return [a.d ? 'Desktop' : 'File Explorer', 0];
  if (WINDOWS[k]) return [WINDOWS[k], 0];
  if (SHELL.test(k)) return ['Desktop', 0];
  if (APPS[k]) return [APPS[k], 0];
  if (MORE_GAMES[k]) return [MORE_GAMES[k], 1];
  const java = k === 'javaw' || k === 'java'; // (Minecraft, but also other programs made with Java)
  if (isKnownGame(k) && !java) return [friendlyName(x), 1];
  if (java && /minecraft/i.test(a.g + a.n)) return ['Minecraft', 1];
  const named = String(a?.n || '').trim() || x;
  if (a?.g && !NOT_GAMES.test(a.g) && !NOT_GAMES.test(x)) return [a.g.replace(/_/g, ' ').trim() || named, 1];
  return [named, 0];
}

class AppTime {
  constructor(dir) {
    this.file = path.join(dir, 'apptime.json');
    this.days = {}; // day -> { name: [ms, 1 = a game | 0] }
    this.since = null; // when counting started
    this.seeded = false; // the games of the sessions recorded before that are in too
    try { const f = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.days = f.days || {}; this.since = f.since || null; this.seeded = !!f.seeded; } catch {}
    this.prev = null; // {t, app}
    this.saved = 0;
  }

  _add(app, a, b) {
    while (a < b) {
      const end = Math.min(b, nextMidnight(a)), key = dayKey(a), day = this.days[key] || (this.days[key] = {});
      const row = Object.hasOwn(day, app[0]) ? day[app[0]] : null;
      if (row) { row[0] += end - a; if (app[1]) row[1] = 1; } else Object.defineProperty(day, app[0], { value: [end - a, app[1]], enumerable: true, writable: true, configurable: true });
      a = end;
    }
  }

  // app: from nameApp(), null = nothing to count (screen off, asleep, not known)
  tick(t, app) {
    const p = this.prev;
    if (this.since == null && app) this.since = t;
    if (p?.app && t > p.t && t - p.t <= GAP) this._add(p.app, p.t, t);
    this.prev = { t, app };
    if (t - this.saved > SAVE_EVERY) this.save(t);
  }

  // Once: the games of the sessions you had recorded before this was counted. list = [[name, from, to]]
  seed(list) {
    if (this.seeded) return;
    this.seeded = true;
    const until = this.since ?? Date.now(); let last = 0; // (two sessions never count the same minute)
    for (const [name, from, to] of [...list].sort((x, y) => x[1] - y[1])) {
      const a = Math.max(from, last), b = Math.min(to, until);
      if (name && b > a) { this._add([name, 1], a, b); last = b; }
    }
    this.save();
  }

  save(t = Date.now()) {
    this.saved = t;
    const keys = Object.keys(this.days).sort(), today = dayKey(t);
    while (keys.length > KEEP_DAYS) delete this.days[keys.shift()];
    // what was in front for less than 20 seconds in a whole day is not worth keeping
    for (const k of keys) if (k < today) for (const n of Object.keys(this.days[k])) if (this.days[k][n][0] < 20000) delete this.days[k][n];
    writeSafe(this.file, { v: 1, since: this.since, seeded: this.seeded, days: this.days });
  }

  // the days asked for, the biggest first: { since, days: { day: [[name, ms, game]] } }
  get(from, to) {
    const names = new Map(), out = {}, keys = Object.keys(this.days).sort().filter((k) => k >= from && k <= to);
    for (const k of keys) for (const n of Object.keys(this.days[k])) names.set(norm(n), n); // (the newest way it was written)
    const games = new Set(); for (const d of Object.values(this.days)) for (const n in d) if (d[n][1]) games.add(norm(n)); // (known as a game once, e.g. from a session: a game on every day)
    for (const k of keys) {
      const by = new Map();
      for (const n of Object.keys(this.days[k])) { const ms = this.days[k][n][0], id = norm(n), g = games.has(id) ? 1 : 0, r = by.get(id); if (r) r[1] += ms; else by.set(id, [names.get(id), ms, g]); }
      out[k] = [...by.values()].sort((a, b) => b[1] - a[1]);
    }
    return { since: this.since, days: out };
  }
}

module.exports = { AppTime, nameApp };
