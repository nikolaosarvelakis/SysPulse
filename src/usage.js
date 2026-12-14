// Screen time per day, and where the battery went each time the laptop ran on battery.
// Plain classes without Electron: main.js feeds them one sample at a time and asks them what to show.
const fs = require('fs');
const path = require('path');

const SLEEP_GAP = 90000; // no sample for 90 s while SysPulse keeps running = the PC was asleep
const SAVE_EVERY = 120000; // written to disk every 2 minutes (a crash loses at most that)
const KEEP_DAYS = 730;
const REOPEN = 5 * 60000; // closed and opened again within 5 minutes = counted as if it had never closed

// Written next to the old file first, then swapped: a crash while writing never leaves half a file
function writeSafe(file, data) {
  try {
    fs.writeFileSync(file + '.tmp', JSON.stringify(data));
    fs.renameSync(file + '.tmp', file);
  } catch {}
}
const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nextMidnight = (t) => { const d = new Date(t); d.setHours(24, 0, 0, 0); return d.getTime(); };

// Each day = a list of [from, to, 'o' screen on | 'z' sleep], in ms. Screen off but awake = nothing is counted.
class ScreenTime {
  constructor(dir) {
    this.file = path.join(dir, 'screentime.json');
    this.days = {};
    this.left = null; // how the last run ended: {t, on}
    try {
      const f = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.days = f.days || {};
      const day = this.days[Object.keys(this.days).sort().pop()] || [], l = day[day.length - 1];
      this.left = f.last || (l ? { t: l[1], on: l[2] === 'o' } : null); // (files from 0.2.8 don't have "last")
    } catch {}
    this.prev = null; // {t, on}
    this.sleepFrom = null;
    this.slept = null; // a sleep that just ended, handed over by the next tick()
    this.saved = 0;
  }

  _add(type, a, b) {
    while (a < b) {
      const end = Math.min(b, nextMidnight(a)); // (a stretch over midnight belongs to both days)
      const key = dayKey(a), list = this.days[key] || (this.days[key] = []);
      const l = list[list.length - 1];
      if (l && l[2] === type && a - l[1] < 15000) l[1] = Math.max(l[1], end);
      else list.push([a, end, type]);
      a = end;
    }
  }

  // screen: 0 = off, anything else = on. Returns {asleep} or {slept: [from, to] | null}
  tick(t, screen) {
    if (this.sleepFrom != null) {
      // Modern laptops wake up for a moment now and then while they "sleep": the screen stays off, so it still counts as sleep
      if (screen === 0 || t - this.sleepFrom < 15000) return { asleep: true, slept: null };
      this.resume(t);
    }
    const on = screen !== 0, p = this.prev;
    if (!p && this.left) {
      if (on && this.left.on && t > this.left.t && t - this.left.t <= REOPEN) this._add('o', this.left.t, t);
      this.left = null;
    }
    if (p && t > p.t) {
      if (t - p.t > SLEEP_GAP) { this._add('z', p.t, t); this.slept = [p.t, t]; }
      else if (p.on) this._add('o', p.t, t);
    }
    this.prev = { t, on };
    const slept = this.slept;
    this.slept = null;
    if (t - this.saved > SAVE_EVERY) this.save(t);
    return { asleep: false, slept };
  }

  suspend(t) {
    if (this.sleepFrom != null) return;
    if (this.prev) {
      // (the event can come late, only after waking up: then the gap since the last sample is the sleep)
      if (t - this.prev.t > SLEEP_GAP) t = this.prev.t;
      else if (this.prev.on) this._add('o', this.prev.t, t);
    }
    this.sleepFrom = t;
    this.save(t);
  }

  resume(t) {
    if (this.sleepFrom == null) return;
    const a = this.sleepFrom;
    this.sleepFrom = null;
    if (t - a > 5000) { this._add('z', a, t); this.slept = [a, t]; }
    this.prev = { t, on: false }; // (the next sample says whether the screen is on)
  }

  save(t = Date.now()) {
    this.saved = t;
    const keys = Object.keys(this.days).sort();
    while (keys.length > KEEP_DAYS) delete this.days[keys.shift()];
    writeSafe(this.file, { v: 1, last: this.prev ? { t: this.prev.t, on: this.prev.on && this.sleepFrom == null } : this.left, days: this.days });
  }

  // the days asked for + the first day there is anything for
  get(from, to) {
    const keys = Object.keys(this.days).sort(), days = {};
    for (const k of keys) if (k >= from && k <= to) days[k] = this.days[k];
    return { first: keys[0] || null, days };
  }
}

// ---- One discharge: time and battery per app. `e` = estimated energy (W x s); only the proportions matter.
const newUse = () => ({ apps: {}, sysE: 0, totalE: 0, sleep: [], sleepDrop: 0, closed: [], closedDrop: 0 });

// Adds one sample. m = {dt: s since the last one, front: app name, apps: report from the helper | null, cpuW, gpuW, cpuLoad, gpuLoad, rate, pcW}
function addUse(use, m) {
  const app = (n) => use.apps[n] || (use.apps[n] = { ms: 0, e: 0 });
  if (m.front && m.dt > 0) app(m.front).ms += m.dt * 1000;
  // averages since the last report about the running apps
  const a = use.acc || (use.acc = { n: {}, s: {} });
  for (const k of ['cpuW', 'gpuW', 'cpuLoad', 'gpuLoad', 'rate', 'pcW']) if (m[k] != null) { a.n[k] = (a.n[k] || 0) + 1; a.s[k] = (a.s[k] || 0) + m[k]; }
  if (!m.apps || !(m.apps.dt > 0)) return;
  const avg = (k) => (a.n[k] ? a.s[k] / a.n[k] : null);
  const list = (Array.isArray(m.apps.list) ? m.apps.list : [m.apps.list]).filter(Boolean);
  const sumC = list.reduce((s, x) => s + x.c, 0), sumG = list.reduce((s, x) => s + x.g, 0);
  const cpuW = avg('cpuW'), gpuW = avg('gpuW'), rate = avg('rate');
  const P = (rate != null && rate < 0 ? -rate : null) ?? avg('pcW') ?? use.lastP ?? 10;
  use.lastP = P;
  let part; // what each process used, as a part (0-1) of everything the laptop used
  if (cpuW != null) {
    // measured watts, shared by how much each one used the processor and the graphics.
    // An idle chip also uses power: under 5% use, the rest of it belongs to the system.
    const c1 = Math.max(avg('cpuLoad') || 0, sumC, 5), g1 = Math.max(avg('gpuLoad') || 0, sumG, 5);
    part = list.map((x) => (cpuW * x.c / c1 + (gpuW || 0) * x.g / g1) / P);
  } else {
    // no watts on this laptop: the screen and the rest weigh as much as a 15% load
    const all = sumC + sumG;
    part = list.map((x) => (x.c + x.g) / (all + 15));
  }
  const tot = part.reduce((s, x) => s + x, 0), cut = tot > 0.95 ? 0.95 / tot : 1;
  const E = P * m.apps.dt;
  let mine = 0;
  list.forEach((x, i) => {
    if (x.s && !use.apps[x.n]?.ms) return; // Windows' own processes = "Screen and system"
    const e = part[i] * cut * E;
    app(x.n).e += e;
    mine += e;
  });
  use.totalE += E;
  use.sysE += E - mine;
  use.acc = null;
}

// The finished discharge, small enough to keep: the 12 apps that matter most, the others together
function packUse(use) {
  const l = Object.entries(use.apps).map(([n, x]) => [n, Math.round(x.ms), Math.round(x.e)]).sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  const rest = l.splice(12);
  return {
    apps: l, other: rest.length ? [rest.reduce((s, x) => s + x[1], 0), rest.reduce((s, x) => s + x[2], 0)] : null,
    sysE: Math.round(use.sysE), totalE: Math.round(use.totalE),
    sleep: use.sleep, sleepDrop: use.sleepDrop, closed: use.closed, closedDrop: use.closedDrop,
  };
}

module.exports = { ScreenTime, newUse, addUse, packUse, writeSafe, dayKey, REOPEN };
