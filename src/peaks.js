// The highest readings ever (temperatures, watts), with the day and the game, and the average and the lowest of all the time
// SysPulse was reading. For the phone's All time page.
// They start from your recorded sessions and go on with every reading while SysPulse runs. Nothing is guessed:
// a reading counts only when two readings in a row reached it, so one wrong value of a sensor never becomes a record.
const fs = require('fs');
const path = require('path');
const { writeSafe } = require('./usage');

const NEAR = 15000; // two readings further apart than this are not "in a row"
const SAVE_EVERY = 60000;
const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const LOADS = new Set(['cl', 'gl']); // usage: 0% is a real value, and 100% is no record
const fits = (k, v) => ok(v) || (v === 0 && LOADS.has(k));

class Peaks {
  constructor(dir) {
    this.file = path.join(dir, 'peaks.json');
    let f = null;
    try { f = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch {}
    this.since = f?.since || null; // the first moment anything was looked at
    this.top = f?.top && typeof f.top === 'object' ? f.top : {}; // key -> { v, t, app }
    this.first = f?.first && typeof f.first === 'object' ? f.first : {}; // key -> since when it is looked at (sessions don't have every sensor)
    this.fans = f?.fans && typeof f.fans === 'object' ? f.fans : {}; // key -> highest RPM ever: headers that never spun have no fan
    // key -> { s: sum of value x seconds, n: seconds, lo: lowest, t: when }. Live readings from allSince on; the sessions recorded before that
    // are added once each (later ones are already in the live readings).
    this.all = f?.all && typeof f.all === 'object' ? f.all : {};
    this.allSince = f?.allSince || null;
    this.seen = new Set(Array.isArray(f?.seen) ? f.seen : []);
    this.last = null;
    this.dirty = false;
    this.saved = Date.now();
  }

  _put(key, v, t, app) {
    if (!ok(v)) return;
    if (!(this.first[key] <= t)) { this.first[key] = t; this.dirty = true; }
    const v1 = Math.round(v * 10) / 10;
    if (this.top[key] && this.top[key].v >= v1) return;
    this.top[key] = { v: v1, t, app: app || null };
    this.dirty = true;
  }
  // two readings in a row, dt seconds apart
  _mean(key, a, b, dt, t) {
    if (!fits(key, a) || !fits(key, b) || !(dt > 0)) return;
    const x = (this.all[key] = this.all[key] || { s: 0, n: 0, lo: null, t: null }), low = Math.round(Math.max(a, b) * 10) / 10;
    x.s += ((a + b) / 2) * dt; x.n += dt;
    if (x.lo == null || low < x.lo) { x.lo = low; x.t = t; }
    this.dirty = true;
  }
  _fan(key, rpm) { if (ok(rpm) && !(this.fans[key] >= rpm)) { this.fans[key] = Math.round(rpm); this.dirty = true; } }

  // one live reading
  add(s, app) {
    const now = {
      cpu: s.cpu?.temp, gpu: s.gpu?.temp, hot: s.gpu?.hotspot, mem: s.gpu?.memTemp, ram: s.ram?.temp,
      cpuW: s.cpu?.power, gpuW: s.gpu?.power, pcW: s.power?.system,
    };
    const load = { cl: s.cpu?.load, gl: s.gpu?.load };
    if (!this.allSince) this.allSince = s.t;
    for (const d of s.drives || []) now['drive:' + d.name] = d.temp;
    const was = this.last;
    if (was && s.t > was.t && s.t - was.t <= NEAR) for (const k in now) if (ok(now[k]) && ok(was.v[k])) this._put(k, Math.min(now[k], was.v[k]), s.t, app);
    if (was && s.t > was.t && s.t - was.t <= NEAR) { const dt = (s.t - was.t) / 1000; for (const k in now) this._mean(k, was.v[k], now[k], dt, s.t); for (const k in load) this._mean(k, was.load[k], load[k], dt, s.t); }
    this.last = { t: s.t, v: now, load };
    for (const f of [...(s.board?.fans || []), ...(s.gpu?.fans || [])]) this._fan(f.key, f.rpm);
    if (!this.since || s.t < this.since) { this.since = s.t; this.dirty = true; }
    if (s.t - this.saved > SAVE_EVERY) this.save();
  }

  // a recorded session (each one is looked at once per start; the same session never changes the result)
  addSession(s, app) {
    const rows = s.samples || [], KEYS = { cpu: 'ct', gpu: 'gt', hot: 'gh', cpuW: 'cp', gpuW: 'gp', pcW: 'sp' };
    const LOAD = { cl: 'cl', gl: 'gl' }, fresh = s.id && !this.seen.has(s.id) && s.startedAt < (this.allSince || Infinity);
    const at = (r) => s.startedAt + Math.round((r.t || 0) * 1000);
    const drives = (s.drives || []).map((d) => (typeof d === 'string' ? d : d?.name));
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      if (b.t - a.t > NEAR / 1000) continue;
      for (const k in KEYS) if (ok(a[KEYS[k]]) && ok(b[KEYS[k]])) {
        // (watts of the whole PC without the processor's own watts were far too low: never a record)
        if (k === 'pcW' && !(ok(a.cp) && ok(b.cp))) continue;
        this._put(k, Math.min(a[KEYS[k]], b[KEYS[k]]), at(b), app);
        if (fresh) this._mean(k, a[KEYS[k]], b[KEYS[k]], b.t - a.t, at(b));
      }
      if (fresh) for (const k in LOAD) this._mean(k, a[k], b[k], b.t - a.t, at(b));
      drives.forEach((n, j) => { if (n && ok(a.dt?.[j]) && ok(b.dt?.[j])) { this._put('drive:' + n, Math.min(a.dt[j], b.dt[j]), at(b), app); if (fresh) this._mean('drive:' + n, a.dt[j], b.dt[j], b.t - a.t, at(b)); } });
      (s.fans || []).forEach((f, j) => this._fan(f.key, b.rpm?.[j]));
    }
    if (fresh) { this.seen.add(s.id); this.dirty = true; }
    if (s.startedAt && (!this.since || s.startedAt < this.since)) { this.since = s.startedAt; this.dirty = true; }
  }

  // all: key -> { avg, lo, t }. mins: how long that is, in steps of ten minutes so that it does not change all the time
  get() {
    const all = {}; let most = 0;
    for (const k in this.all) { const x = this.all[k]; if (!(x.n > 0)) continue; all[k] = { avg: Math.round((x.s / x.n) * 10) / 10, lo: x.lo, t: x.t }; most = Math.max(most, x.n); }
    return { since: this.since, first: this.first, top: this.top, all, mins: most < 600 ? Math.round(most / 60) : Math.round(most / 600) * 10 };
  }

  save() {
    this.saved = Date.now();
    if (!this.dirty) return;
    this.dirty = false;
    writeSafe(this.file, { v: 1, since: this.since, first: this.first, top: this.top, fans: this.fans, all: this.all, allSince: this.allSince, seen: [...this.seen] });
  }
}

module.exports = { Peaks };
