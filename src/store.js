// Saves settings and recorded sessions as JSON files in the app's data folder.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { keySettings, friendlyName } = require('./gamesettings');
const Menus = require('./menus');

// The game of a session and its 5 key settings: worked out from the game's settings file (auto),
// and anything you set yourself in the session wins (s.tags)
function gameInfo(s) {
  const g = s.games?.[s.summary?.game];
  const auto = g ? keySettings(g.changed && g.end ? g.end : g.items) : {};
  const own = s.tags || {};
  const tags = { ...auto };
  for (const k of Object.keys(own)) if (own[k] != null && own[k] !== '' && !(Array.isArray(own[k]) && !own[k].length)) tags[k] = own[k];
  return { game: g?.game || friendlyName(s.summary?.game), autoTags: auto, tags };
}
// Sessions recorded before scenes were recognised: worked out when they are read (their files stay as they were)
function withScenes(s) {
  if (!s?.summary || !s.samples?.length) return s;
  if (s.summary.scenes) return withMenus(s);
  try { Object.assign(s.summary, Menus.summary(s.samples, null, null, s.summary, s.summary.pauses || []), { scenesLater: true }); } catch {}
  return s;
}
// Sessions recorded with the earlier menu rules (menus.js RULE): the menus are worked out again too, also only when read.
// menusWas keeps what the file has, so saving a new name doesn't change it
const PARTS = ['pauses', 'play', 'scenes', 'playScenes', 'playBoth'];
function withMenus(s) {
  const m = s.summary;
  if (m.menusRule >= Menus.RULE || !s.samples.some((r) => r.cur != null)) return s;
  try {
    if (JSON.stringify(Menus.detect(s.samples)) === JSON.stringify(m.pauses || [])) return s;
    const now = Menus.summary(s.samples, null, null, m), was = {};
    for (const k of PARTS) if (k in m) { was[k] = m[k]; delete m[k]; }
    Object.assign(m, now, { menusWas: was });
  } catch {}
  return s;
}
const noScenes = ({ scenes, playScenes, playBoth, scenesLater, menusRule, ...rest }) => rest;
const asSaved = (m) => {
  if (m?.scenesLater) return noScenes(m);
  if (!m?.menusWas) return m;
  const { menusWas, menusRule, ...rest } = m;
  for (const k of PARTS) delete rest[k];
  return { ...rest, ...menusWas };
};
const SAFE = /^[\w.-]+$/;
const EDITS = ['name', 'tags', 'shots']; // what you can change in a session

// A session's own name until you give it one: "Fortnite · 22 Dec, 15:11" (not "FortniteClient-Win64-Shipping")
function autoName(s) {
  const when = new Date(s.startedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const game = s.games?.[s.summary?.game]?.game || s.summary?.game;
  return game ? `${game} · ${when}` : `Session · ${when}`;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.sessionsDir = path.join(dir, 'sessions');
    fs.mkdirSync(this.sessionsDir, { recursive: true });
    this.settingsFile = path.join(dir, 'settings.json');
    const saved = this._readSettings();
    this.settings = {
      splash: true,
      fanNames: {}, // header key -> your own name
      caseFans: {}, // header key -> { front, top, rear, bottom } = how many fans of that header sit there
      ...saved,
      overlay: {
        visible: true,
        position: 'top-right',
        opacity: 0.8,
        scale: 1,
        ...(saved.overlay || {}),
      },
    };
    const o = this.settings.overlay;
    // Overlay grid: each item sits in a cell (c = column 0-3, r = row 0-3) of a 4x4 grid in the chosen corner
    if (!Array.isArray(o.items)) {
      o.items = [
        { id: 'fps', c: 3, r: 0 }, { id: 'cpuTemp', c: 2, r: 0 }, { id: 'gpuTemp', c: 3, r: 1 },
        { id: 'cpuLoad', c: 1, r: 0 }, { id: 'gpuLoad', c: 2, r: 1 }, { id: 'rec', c: 3, r: 2 },
      ];
      if (o.position && o.position.startsWith('top-left')) o.items.forEach((it) => (it.c = 3 - it.c));
    }
    if (!['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(o.position)) o.position = 'top-right';
    if (o.opacity < 0.2) { o.noBg = true; o.opacity = 0.8; } // old "slider at 0" = no background
    // The clock item was removed. The session timer (REC) is always on the overlay; it only shows while recording.
    o.items = o.items.filter((x) => x.id !== 'clock' && x.id !== 'pump'); // removed items
    if (!o.items.some((x) => x.id === 'rec')) {
      const right = o.position.endsWith('right');
      search: for (let r = 0; r < 4; r++)
        for (let i = 0; i < 4; i++) {
          const c = right ? 3 - i : i;
          if (!o.items.some((x) => x.c === c && x.r === r)) {
            o.items.push({ id: 'rec', c, r });
            break search;
          }
        }
    }
    // Keyboard shortcuts. The first version used Alt+Shift+R / Alt+Shift+O, but Alt+Shift also switches the
    // keyboard language in Windows (e.g. English / Greek), so those often didn't work.
    if (!this.settings.hotkeys) this.settings.hotkeys = { record: 'Ctrl+Alt+T', overlay: 'Ctrl+Alt+O' };
    // When a temperature counts as Warm (yellow) or Hot (red). You can change these in Setup.
    if (!this.settings.tempLimits) this.settings.tempLimits = { cpu: { warm: 80, hot: 90 }, gpu: { warm: 80, hot: 88 } };
    if (!('panel' in this.settings.hotkeys)) this.settings.hotkeys.panel = 'Ctrl+Alt+P'; // quick overlay settings over the game
    if (!this.settings.caseDir) this.settings.caseDir = { front: 'intake', top: 'exhaust', rear: 'exhaust', bottom: 'intake' };
    delete o.show;
  }

  _read(file, fallback) {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  // settings.json, and a copy of it from the last start that worked (settings.backup.json).
  // If settings.json is broken (the PC lost power while Windows was writing it), the copy is used.
  _readSettings() {
    const copy = path.join(this.dir, 'settings.backup.json');
    const good = (file) => { const x = this._read(file, null); return x && typeof x === 'object' && !Array.isArray(x) ? x : null; };
    const now = good(this.settingsFile);
    if (now) {
      try { this._writeSafe(copy, JSON.stringify(now, null, 2)); } catch {}
      return now;
    }
    return good(copy) || {};
  }

  // Writes the new file next to the old one, waits until it is really on the disk, then swaps them:
  // whatever happens in between, one whole file is always there
  _writeSafe(file, text) {
    const tmp = file + '.tmp';
    try {
      const h = fs.openSync(tmp, 'w');
      try { fs.writeFileSync(h, text); fs.fsyncSync(h); } finally { fs.closeSync(h); }
      fs.renameSync(tmp, file);
    } catch { // (another program, e.g. an antivirus, holds the file for a moment: write it the simple way)
      fs.writeFileSync(file, text);
    }
  }

  setSettings(patch) {
    const merge = (a, b) => {
      for (const k in b) {
        if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = merge({ ...(a[k] || {}) }, b[k]);
        else a[k] = b[k];
      }
      return a;
    };
    this.settings = merge({ ...this.settings }, patch);
    this._writeSafe(this.settingsFile, JSON.stringify(this.settings, null, 2));
    return this.settings;
  }

  // ---- Session files are saved compressed (<id>.json.gz, about 8x smaller, nothing lost).
  //      Older ones (<id>.json) are still read, and compactOld() turns them into .json.gz once.
  _sessionFile(id) {
    const gz = path.join(this.sessionsDir, id + '.json.gz');
    if (fs.existsSync(gz)) return gz;
    const js = path.join(this.sessionsDir, id + '.json');
    return fs.existsSync(js) ? js : null;
  }
  _readSession(file) {
    if (!file) return null;
    try {
      const b = fs.readFileSync(file);
      const s = withScenes(JSON.parse((file.endsWith('.gz') ? zlib.gunzipSync(b) : b).toString('utf8')));
      const live = this._live(s.id); // (being recorded right now: what you changed in it is newer than its last copy)
      if (live) for (const k of EDITS) if (live[k] !== undefined) s[k] = live[k];
      // Cut off while recording (the PC lost power, SysPulse was closed by force): nobody is recording it any more.
      // Its last copy is a normal session, up to 30 s shorter
      if (s.live && !live) { s.live = false; if (!s.name) s.name = autoName(s); }
      return s;
    } catch {
      return null;
    }
  }
  // The session being recorded right now (the recorder keeps it in memory and saves a copy every 30 s)
  _live(id) {
    const s = this.recorder?.session;
    return s && s.id === id ? s : null;
  }
  // Save what you changed in a session (name, key settings, screenshots). While it is being recorded the change goes
  // to the recorder's own session too: otherwise its next copy would bring the old one back.
  _saveEdit(s) {
    const live = this._live(s.id);
    if (!live) return this.saveSession(s);
    for (const k of EDITS) if (s[k] !== undefined) live[k] = s[k];
    this.recorder.lastSave = 0; // (saved with the next second)
  }
  sessionIds() {
    const ids = new Set();
    for (const f of fs.readdirSync(this.sessionsDir)) {
      const m = /^([\w-]+)\.json(\.gz)?$/.exec(f);
      if (m) ids.add(m[1]);
    }
    return [...ids];
  }

  saveSession(session) {
    const js = path.join(this.sessionsDir, session.id + '.json');
    const file = js + '.gz';
    const data = Buffer.from(JSON.stringify(session.summary ? { ...session, summary: asSaved(session.summary) } : session));
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, zlib.gzipSync(data, { level: 6 }));
    fs.renameSync(tmp, file);
    try { if (fs.existsSync(js)) fs.unlinkSync(js); } catch {} // (an older, uncompressed copy: the .gz has it all now)
  }

  // Older sessions saved uncompressed (<id>.json): compress each one once. The .json goes only after the .json.gz
  // has been read back and matches it byte for byte. Returns how many were compressed.
  compactOld() {
    let n = 0;
    for (const f of fs.readdirSync(this.sessionsDir)) {
      const m = /^([\w-]+)\.json$/.exec(f);
      if (!m) continue;
      const js = path.join(this.sessionsDir, f), gz = js + '.gz';
      try {
        if (fs.existsSync(gz)) continue; // (the .gz is the one that is read: leave both as they are)
        const raw = fs.readFileSync(js);
        JSON.parse(raw.toString('utf8')); // (a broken file stays as it is)
        fs.writeFileSync(gz + '.tmp', zlib.gzipSync(raw, { level: 6 }));
        if (!zlib.gunzipSync(fs.readFileSync(gz + '.tmp')).equals(raw)) { fs.unlinkSync(gz + '.tmp'); continue; }
        fs.renameSync(gz + '.tmp', gz);
        fs.unlinkSync(js);
        n++;
      } catch {
        try { fs.unlinkSync(gz + '.tmp'); } catch {}
      }
    }
    return n;
  }

  listSessions() {
    const out = [];
    for (const id of this.sessionIds()) {
      const file = this._sessionFile(id);
      const s = this._readSession(file);
      if (!s) continue;
      const gi = gameInfo(s);
      out.push({ id: s.id, name: s.name, startedAt: s.startedAt, endedAt: s.endedAt, summary: s.summary, live: !!s.live, size: this._size(file) + this._shotsSize(s.id),
        game: gi.game, tags: gi.tags, shots: (s.shots || []).length });
    }
    return out.sort((a, b) => b.startedAt - a.startedAt);
  }

  // How much disk space a file takes (bytes)
  _size(file) {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  }

  getSession(id) {
    if (!/^[\w-]+$/.test(id)) return null;
    const file = this._sessionFile(id);
    const s = this._readSession(file);
    if (s) {
      s.size = this._size(file) + this._shotsSize(id);
      // sessions recorded before: STAR WARS Battlefront I / II have no "Undergrowth" setting in their menus — don't show it
      for (const g of Object.values(s.games || {})) {
        if (!/battlefront/i.test(g.game || '')) continue;
        for (const k of ['items', 'end']) if (Array.isArray(g[k])) g[k] = g[k].filter((x) => x.k !== 'Undergrowth');
      }
      Object.assign(s, { gameName: gameInfo(s).game, autoTags: gameInfo(s).autoTags });
    }
    return s;
  }

  // ---- Delete with Undo: a deleted session first goes to sessions\.trash (its file and its screenshots).
  //      Undo puts it back; the trash is emptied the next time SysPulse starts.
  _trashDir() { return path.join(this.sessionsDir, '.trash'); }
  trashSession(id) {
    if (!/^[\w-]+$/.test(id)) return false;
    const t = this._trashDir();
    fs.mkdirSync(t, { recursive: true });
    let gone = false;
    for (const f of [id + '.json', id + '.json.gz', id]) {
      const from = path.join(this.sessionsDir, f);
      if (!fs.existsSync(from)) continue;
      try { fs.rmSync(path.join(t, f), { recursive: true, force: true }); fs.renameSync(from, path.join(t, f)); gone = true; } catch {}
    }
    return gone;
  }
  restoreSession(id) {
    if (!/^[\w-]+$/.test(id)) return false;
    let back = false;
    for (const f of [id + '.json', id + '.json.gz', id]) {
      const from = path.join(this._trashDir(), f), to = path.join(this.sessionsDir, f);
      if (!fs.existsSync(from) || fs.existsSync(to)) continue;
      try { fs.renameSync(from, to); back = true; } catch {}
    }
    return back;
  }
  emptyTrash() {
    try { fs.rmSync(this._trashDir(), { recursive: true, force: true }); } catch {}
  }

  deleteSession(id) {
    if (!/^[\w-]+$/.test(id)) return false;
    try { fs.rmSync(this._shotsDir(id), { recursive: true, force: true }); } catch {}
    let gone = false;
    for (const f of [id + '.json', id + '.json.gz']) {
      try { fs.unlinkSync(path.join(this.sessionsDir, f)); gone = true; } catch {}
    }
    return gone;
  }

  // ---- The graphics settings of the game's PREVIOUS session (newest first, skipping `exceptId`).
  //      Used to show what changed since then (e.g. a setting the game only saves after a restart).
  lastGameSettings(app, exceptId) {
    let ids = [];
    try { ids = this.sessionIds().sort().reverse(); } catch { return null; }
    for (const id of ids) {
      if (id === exceptId) continue;
      const s = this._readSession(this._sessionFile(id));
      const g = s?.games?.[app];
      if (g && (g.items?.length || g.raw?.length)) {
        return { id: s.id, name: s.name, startedAt: s.startedAt, items: g.changed && g.end ? g.end : g.items, raw: g.changed && g.rawEnd ? g.rawEnd : g.raw || [] };
      }
    }
    return null;
  }

  // ---- your own key settings of a session (quality, upscaling, ray tracing, frame generation, resolution)
  setTags(id, tags) {
    const s = this.getSession(id);
    if (!s) return null;
    delete s.gameName; delete s.autoTags; delete s.size;
    s.tags = { ...(s.tags || {}), ...tags };
    for (const k of Object.keys(s.tags)) if (s.tags[k] == null) delete s.tags[k]; // null = back to automatic
    this._saveEdit(s);
    return gameInfo(s).tags;
  }

  // ---- screenshots you add to a session: copied into sessions\<id>\
  _shotsDir(id) { return path.join(this.sessionsDir, id); }
  _shotsSize(id) {
    try { return fs.readdirSync(this._shotsDir(id)).reduce((a, f) => a + this._size(path.join(this._shotsDir(id), f)), 0); } catch { return 0; }
  }
  addShots(id, files) {
    const s = this.getSession(id);
    if (!s || !/^[\w-]+$/.test(id)) return [];
    delete s.gameName; delete s.autoTags; delete s.size;
    const dir = this._shotsDir(id);
    fs.mkdirSync(dir, { recursive: true });
    s.shots = s.shots || [];
    for (const f of files) {
      const ext = path.extname(f).toLowerCase();
      if (!['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif'].includes(ext)) continue;
      const name = `shot-${Date.now()}-${s.shots.length}${ext}`;
      fs.copyFileSync(f, path.join(dir, name));
      s.shots.push(name);
    }
    this._saveEdit(s);
    return s.shots;
  }
  shotData(id, name) {
    if (!/^[\w-]+$/.test(id) || !SAFE.test(name)) return null;
    try {
      const ext = path.extname(name).slice(1).replace('jpg', 'jpeg');
      return `data:image/${ext};base64,${fs.readFileSync(path.join(this._shotsDir(id), name)).toString('base64')}`;
    } catch { return null; }
  }
  deleteShot(id, name) {
    const s = this.getSession(id);
    if (!s || !SAFE.test(name)) return [];
    delete s.gameName; delete s.autoTags; delete s.size;
    try { fs.unlinkSync(path.join(this._shotsDir(id), name)); } catch {}
    s.shots = (s.shots || []).filter((x) => x !== name);
    this._saveEdit(s);
    return s.shots;
  }

  renameSession(id, name) {
    const s = this.getSession(id);
    if (!s) return false;
    delete s.gameName; delete s.autoTags; delete s.size;
    s.name = String(name).slice(0, 80);
    this._saveEdit(s);
    return true;
  }
}

module.exports = { Store, autoName };
