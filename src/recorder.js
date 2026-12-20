// Records a session: every second it keeps a small copy of the sample.
// At the end it computes the summary (averages, 1% lows, observed fan curve).
const fs = require('fs');
const { percentile } = require('./fps');
const { readSettings, presentItems, friendlyName } = require('./gamesettings');
const Bound = require('./bound');
const Menus = require('./menus');

const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const vals = (rows, k) => rows.map((r) => r[k]).filter((v) => v != null);

const MIN_SECONDS = 20; // sessions shorter than this are not kept

// What changed between two sets of graphics settings: the clear names first, then any other setting in the file
// (deduplicated, e.g. "V-Sync" and "V Sync" count once)
function settingsDiff(oldItems, newItems, oldRaw, newRaw, keepNumbers = false) {
  const diff = (a, b) => {
    const before = Object.fromEntries((a || []).map((x) => [x.k, x.v]));
    const after = Object.fromEntries((b || []).map((x) => [x.k, x.v]));
    return [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((k) => before[k] !== after[k] && before[k] != null && after[k] != null).map((k) => ({ k, from: before[k], to: after[k] }));
  };
  const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
  const d = diff(oldItems, newItems);
  const seen = new Set(d.map((x) => norm(x.k)));
  for (const x of diff(oldRaw, newRaw)) if (!seen.has(norm(x.k)) && (keepNumbers || !numbersOnly(x))) d.push(x);
  return d.slice(0, 20);
}
// "RT Shadows Quality: 2 → 3" says nothing to a person — such file-only number settings are not shown
// (they are still used to notice that something changed)
const isNum = (v) => /^-?\d+(\.\d+)?$/.test(String(v).trim());
const numbersOnly = (x) => isNum(x.from) && isNum(x.to);

// Since the previous session: only what REALLY changed in the game's file (its own values). A clear name is shown
// when one matches ("RT shadows" for "RT Shadows Quality"); a clear name whose file value didn't change is left out
// (that is only a better translation from a SysPulse update, not something you changed).
function sinceLastDiff(prev, now) {
  const norm = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
  const raw = settingsDiff([], [], prev.raw, now.raw, true); // (numbers too: they tell WHAT changed, they're just not shown)
  if (!raw.length) return [];
  const main = settingsDiff(prev.items, now.items, [], []);
  const used = new Set();
  const out = [];
  for (const m of main) {
    const mk = norm(m.k).replace(/s$/, '');
    const hits = raw.map((x, i) => (norm(x.k).includes(mk) || mk.includes(norm(x.k)) ? i : -1)).filter((i) => i >= 0);
    if (!hits.length) continue;
    out.push(m);
    hits.forEach((i) => used.add(i));
  }
  // (technical file settings that changed without a matching main setting are not shown)
  return out.slice(0, 20);
}

class Recorder {
  constructor(store) {
    this.store = store;
    this.session = null;
    this.frames = [];
    this.fcount = [];
    this.lastSave = 0;
    this.watch = {};
  }

  get active() {
    return !!this.session;
  }

  state() {
    if (!this.session) return { active: false };
    return { active: true, id: this.session.id, startedAt: this.session.startedAt, count: this.session.samples.length };
  }

  start(staticInfo) {
    if (this.session) return this.state();
    const now = Date.now();
    this.session = {
      id: new Date(now).toISOString().replace(/[:.]/g, '-'),
      name: null,
      startedAt: now,
      endedAt: null,
      live: true,
      hardware: staticInfo || {},
      fans: [], // [{key, name, source: 'board'|'gpu'}]
      drives: [], // [{key, name}] — SSD / NVMe; each sample's `dt` (temperature) follows this order
      bios: [], // snapshot of each fan's BIOS control mode / duty at the start
      samples: [],
      // graphics settings of each game played in this session: { [app]: { game, file, items, measured, changed, end } }
      games: {},
      changes: [], // graphics settings you changed while recording: [{ t (seconds), game, diffs: [{ k, from, to }] }]
      summary: null,
    };
    this.watch = {};
    this.lastCheck = 0;
    this.frames = [];
    this.fcount = [];
    this.lastSave = now;
    this.boundWhys = {}; // why the FPS was at a limit / above the screen ("V-Sync 240 Hz"…), counted per second
    return this.state();
  }

  _fanIndex(key, name, source) {
    let i = this.session.fans.findIndex((f) => f.key === key);
    if (i < 0) {
      this.session.fans.push({ key, name, source });
      i = this.session.fans.length - 1;
    }
    return i;
  }

  add(sample) {
    const s = this.session;
    if (!s) return;
    const t = Math.round((sample.t - s.startedAt) / 100) / 10;
    const rpm = [];
    const pct = [];
    const allFans = [
      ...sample.board.fans.map((f) => ({ ...f, source: 'board' })),
      ...sample.gpu.fans.map((f) => ({ ...f, source: 'gpu' })),
    ];
    for (const f of allFans) {
      const i = this._fanIndex(f.key, f.name, f.source);
      rpm[i] = f.rpm;
      pct[i] = f.pct;
      if (!s.bios[i]) s.bios[i] = { mode: f.mode || null, pctAtStart: f.pct, rpmAtStart: f.rpm };
    }
    // drives: temperature of each one, and the read / write speed of all of them together (MB/s)
    if (!s.drives) s.drives = [];
    const dt = [];
    let dr = null, dw = null;
    for (const d of sample.drives || []) {
      let i = s.drives.findIndex((x) => x.key === d.key);
      if (i < 0) { s.drives.push({ key: d.key, name: d.name }); i = s.drives.length - 1; }
      dt[i] = d.temp;
      if (d.read != null) dr = r1((dr || 0) + d.read);
      if (d.write != null) dw = r1((dw || 0) + d.write);
    }
    const b = sample.battery;
    const f = sample.fps;
    if (f?.boundWhy) this.boundWhys[f.boundWhy] = (this.boundWhys[f.boundWhy] || 0) + 1;
    s.samples.push({
      t,
      ct: sample.cpu.temp, cl: r1(sample.cpu.load), cp: sample.cpu.power, cc: sample.cpu.clock,
      gt: sample.gpu.temp, gh: sample.gpu.hotspot, gl: r1(sample.gpu.load), gp: sample.gpu.power, gc: sample.gpu.clock,
      rl: r1(sample.ram.load), vr: sample.gpu.vramUsed, tp: sample.power ? sample.power.total : null,
      sp: sample.power?.system ?? null, // whole PC (estimated) = CPU + GPU measured + the rest estimated
      fps: f ? f.fps : null, low: f ? f.low1 : null, ft: f ? f.frametime : null, fm: f ? f.maxFrametime : null, app: f ? f.app : null,
      lat: f ? f.latency ?? null : null, pcl: f ? f.pcl ?? null : null, // latency, ms
      // what held the FPS back this second: GPU / CPU busy (% of the frame time) and 'gpu' | 'cpu' | 'limit'
      gb: f ? f.gpuBusy ?? null : null, cb: f ? f.cpuBusy ?? null : null, bn: f ? f.bound ?? null : null, // (bound already checked in main, see bound.js)
      ...(dt.length ? { dt } : {}), dr, dw,
      // for menus / loading / Alt+Tab (menus.js): the game not in front (fg 0), the mouse pointer showing (cur 1)
      ...(f && sample.fg && f.pid && sample.fg !== f.pid ? { fg: 0 } : {}), ...(f && sample.cur != null ? { cur: sample.cur } : {}),
      // laptop: battery %, plugged in (1) or on battery (0), and W in (+) / out (−)
      ...(b ? { bp: b.pct ?? null, ba: b.ac ? 1 : 0, bw: b.rate ?? null } : {}),
      rpm, pct,
    });
    if (f && f.frames) for (const x of f.frames) this.frames.push(x);
    this.fcount.push(f?.frames?.length || 0); // (frames of each second: the 1% low without the menus)
    if (!s.vramTotal && sample.gpu.vramTotal) s.vramTotal = sample.gpu.vramTotal; // (MB, for "of 12 GB")
    // The first time a game shows up: read its graphics settings from its settings file (once — small, fast)
    if (f && f.app) {
      let g = s.games[f.app];
      if (!g) {
        const st = readSettings(f.app);
        g = s.games[f.app] = { app: f.app, game: st?.game || friendlyName(f.app), file: st?.file || null, changedAt: st?.changedAt || null, items: st?.items || [], raw: st?.raw || [], measured: [] };
        // keep an eye on the settings file while you play (to catch changes and WHEN they happened)
        if (st?.path) this.watch[f.app] = { path: st.path, mtime: st.changedAt, items: st.items, raw: st.raw };
        // ...and compare with your previous session of this game: catches changes the game only saves
        // after a restart (e.g. ray tracing in GTA V Enhanced), made between two recordings
        if (st && this.store.lastGameSettings) {
          const prev = this.store.lastGameSettings(f.app, s.id);
          const d = prev ? sinceLastDiff(prev, st) : [];
          if (d.length) s.sinceLast = { id: prev.id, name: prev.name, startedAt: prev.startedAt, game: g.game, diffs: d };
        }
      }
      // what PresentMon sees (fullscreen / windowed, V-Sync, API) — kept up to date while you play
      const m = presentItems(f.present);
      if (m.length) g.measured = m;
    }

    // Every 5 s: did a game's settings file change? (only the file's date is checked — almost free)
    if (sample.t - (this.lastCheck || 0) > 5000) {
      this.lastCheck = sample.t;
      this._checkChanges(t);
    }

    // Save a copy every 30 s, so a crash doesn't lose the whole session
    if (sample.t - this.lastSave > 30000) {
      this.lastSave = sample.t;
      this.store.saveSession({ ...s, summary: this._summary(), endedAt: sample.t });
    }
  }

  stop() {
    const s = this.session;
    if (!s) return null;
    s.endedAt = Date.now();
    s.live = false;
    // Too short to be useful (e.g. pressed by mistake): don't keep it
    const seconds = (s.endedAt - s.startedAt) / 1000;
    if (seconds < MIN_SECONDS) {
      this.store.deleteSession(s.id); // (in case a copy was already saved)
      this.session = null;
      this.frames = [];
    this.fcount = [];
      return { tooShort: true, seconds: Math.round(seconds), min: MIN_SECONDS };
    }
    // Did you change the graphics settings during the session? Last check, then keep the new ones too
    // (the list of changes with their time is in s.changes — drawn as lines on the session charts)
    this._checkChanges(Math.round((s.endedAt - s.startedAt) / 100) / 10);
    for (const g of Object.values(s.games || {})) {
      const w = this.watch[g.app];
      if (w && s.changes.some((c) => c.app === g.app && c.diffs.length)) {
        g.changed = true;
        g.end = w.items;
        g.rawEnd = w.raw;
      }
    }
    s.summary = this._summary();
    const when = new Date(s.startedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const gameName = s.games?.[s.summary.game]?.game || s.summary.game; // "Fortnite", not "FortniteClient-Win64-Shipping"
    s.name = gameName ? `${gameName} · ${when}` : `Session · ${when}`;
    this.store.saveSession(s);
    this.session = null;
    this.frames = [];
    this.fcount = [];
    return { id: s.id, name: s.name, summary: s.summary };
  }

  // A game's settings file was saved again (you pressed Apply in the game): note what changed and when
  _checkChanges(t) {
    const s = this.session;
    for (const [app, w] of Object.entries(this.watch)) {
      let mtime;
      try { mtime = fs.statSync(w.path).mtimeMs; } catch { continue; }
      if (mtime === w.mtime) continue;
      w.mtime = mtime;
      const now = readSettings(app);
      if (!now) continue;
      // only the main settings (clear names) are listed — the file's technical ones are not shown
      const d = settingsDiff(w.items, now.items, [], []);
      w.items = now.items;
      w.raw = now.raw;
      // the exact moment = when the game saved the file (the check itself runs only every 5 s)
      const at = (mtime - s.startedAt) / 1000;
      const when = at > 0 && at <= t ? Math.round(at * 10) / 10 : t;
      if (d.length) s.changes.push({ t: when, app, game: s.games[app]?.game || app, diffs: d.slice(0, 20) });
    }
  }

  _summary() {
    const s = this.session;
    const rows = s.samples;
    const stat = (k) => {
      const v = vals(rows, k);
      return v.length ? { avg: r1(avg(v)), min: r1(Math.min(...v)), max: r1(Math.max(...v)) } : null;
    };
    // Which game was played the most?
    const apps = {};
    for (const r of rows) if (r.app) apps[r.app] = (apps[r.app] || 0) + 1;
    const game = Object.keys(apps).sort((a, b) => apps[b] - apps[a])[0] || null;

    const sorted = [...this.frames].sort((a, b) => a - b);
    const p99 = percentile(sorted, 0.99);
    const p999 = percentile(sorted, 0.999);
    const totalMs = this.frames.reduce((a, b) => a + b, 0);

    // Observed fan curve: average fan duty (%) for each 2 °C step of the temperature that drives it
    const curves = s.fans.map((fan, i) => {
      const tempKey = fan.source === 'gpu' ? 'gt' : 'ct';
      const bins = {};
      for (const r of rows) {
        const tv = r[tempKey];
        const pv = r.pct[i];
        if (tv == null || pv == null) continue;
        const b = Math.round(tv / 2) * 2;
        (bins[b] = bins[b] || []).push(pv);
      }
      const points = Object.keys(bins).map(Number).sort((a, b) => a - b).map((b) => ({ temp: b, pct: Math.round(avg(bins[b])) }));
      const rpms = rows.map((r) => r.rpm[i]).filter((v) => v != null);
      return {
        key: fan.key, name: fan.name, source: fan.source, driver: tempKey === 'gt' ? 'GPU temp' : 'CPU temp', points,
        rpm: rpms.length ? { avg: Math.round(avg(rpms)), max: Math.max(...rpms), min: Math.min(...rpms) } : null,
      };
    });

    return {
      duration: rows.length ? rows[rows.length - 1].t : 0,
      samples: rows.length,
      game,
      cpuTemp: stat('ct'), gpuTemp: stat('gt'), gpuHot: stat('gh'),
      cpuLoad: stat('cl'), gpuLoad: stat('gl'), ramLoad: stat('rl'),
      latency: stat('lat'), pcLatency: stat('pcl'), systemPower: stat('sp'),
      bottleneck: boundShare(rows, this.boundWhys),
      battery: batteryInfo(rows),
      vram: stat('vr'), vramTotal: s.vramTotal || null, // graphics card memory used (MB) and the card's total
      cpuPower: stat('cp'), gpuPower: stat('gp'), totalPower: stat('tp'),
      fps: stat('fps'),
      avgFps: totalMs > 0 ? Math.round((this.frames.length / totalMs) * 1000) : null,
      low1: p99 ? Math.round(1000 / p99) : null,
      low01: p999 ? Math.round(1000 / p999) : null,
      frames: this.frames.length,
      curves,
      // menus, loading screens and Alt+Tab (menus.js), and the FPS without them (used when Setup → "Leave out menus" is on)
      ...(() => { const parts = Menus.detect(rows); return parts.length ? { pauses: parts, play: Menus.play(rows, parts, this.frames, this.fcount) } : {}; })(),
    };
  }
}

// Share of the game seconds limited by the graphics card / the processor / a limit (FPS cap, V-Sync) /
// the processor but faster than the screen (see bound.js)
function boundShare(rows, whys) {
  const why = Object.keys(whys || {}).sort((a, b) => whys[b] - whys[a])[0] || null;
  return Bound.share(rows, why);
}

// Laptop: how much of the session was on battery, and the charge at the start and at the end
function batteryInfo(rows) {
  const b = rows.filter((r) => r.ba != null);
  if (!b.length) return null;
  return { onBattery: Math.round((b.filter((r) => r.ba === 0).length / b.length) * 100), start: b[0].bp ?? null, end: b[b.length - 1].bp ?? null };
}

module.exports = { Recorder };
