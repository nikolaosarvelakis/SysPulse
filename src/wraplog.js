// What the Wrapped needs and nothing else keeps per day: the look you had on (theme + accent) and the temperatures of each day.
// The rest of it comes from your sessions, the screen time and the apps (see ui/wrap.js). It also keeps the Wrappeds you saved.
// A plain class without Electron, like usage.js: main.js feeds it one sample at a time.
const fs = require('fs');
const path = require('path');
const { writeSafe, dayKey } = require('./usage');

const GAP = 90000; // no sample for 90 s = the PC was asleep
const NEAR = 15000; // two readings further apart than this are not "in a row" (the same rule as peaks.js)
const SAVE_EVERY = 120000;
const KEEP_DAYS = 730;
const KEEP_SAVED = 40;
const ok = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
const DAY = /^\d{4}-\d\d-\d\d$/;

class WrapLog {
  constructor(dir) {
    this.file = path.join(dir, 'wrapped.json');
    let f = null;
    try { f = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch {}
    this.since = f?.since || null; // when counting began
    this.days = f?.days && typeof f.days === 'object' ? f.days : {}; // day -> { look: { 'black|purple': ms }, cpu, gpu: { hi, t, app, s: sum of value x seconds, n: seconds } }
    this.saved = Array.isArray(f?.saved) ? f.saved : []; // [{ id, kind, from, to, at, r: what ui/wrap.js counted }]
    this.years = Array.isArray(f?.years) ? f.years : []; // finished years already saved by themselves (one you deleted does not come back)
    this.prev = null;
    this.last = 0;
  }

  // s = { on: the screen is on and the PC awake, look: 'theme|accent', cpu, gpu: °C, app: the game }
  tick(t, s) {
    const p = this.prev;
    this.prev = { t, ...s };
    if (this.since == null) this.since = t;
    if (!p || t <= p.t || t - p.t > GAP) return;
    const k = dayKey(t), day = this.days[k] || (this.days[k] = { look: {} });
    if (p.on && p.look) day.look[p.look] = (day.look[p.look] || 0) + t - p.t;
    if (t - p.t <= NEAR) for (const c of ['cpu', 'gpu']) {
      if (!ok(s[c]) || !ok(p[c])) continue;
      const x = day[c] || (day[c] = { hi: 0, t: null, app: null, s: 0, n: 0 }), dt = (t - p.t) / 1000, low = Math.round(Math.min(s[c], p[c]) * 10) / 10;
      x.s += ((s[c] + p[c]) / 2) * dt; x.n += dt;
      if (low > x.hi) { x.hi = low; x.t = t; x.app = s.app || null; } // (one wrong value of a sensor never becomes a record)
    }
    if (t - this.last > SAVE_EVERY) this.save(t);
  }

  save(t = Date.now()) {
    this.last = t;
    const keys = Object.keys(this.days).sort();
    while (keys.length > KEEP_DAYS) delete this.days[keys.shift()];
    writeSafe(this.file, { v: 1, since: this.since, days: this.days, saved: this.saved, years: this.years });
  }

  // small, for the page: day -> { look: { id: minutes }, cpu, gpu: [highest, when, game, sum, seconds] }
  get(from = '0000') {
    const out = {}, small = (x) => (x?.n > 0 ? [x.hi, x.t, x.app, Math.round(x.s), Math.round(x.n)] : undefined);
    for (const k of Object.keys(this.days)) if (k >= from) out[k] = { look: Object.fromEntries(Object.entries(this.days[k].look || {}).map(([n, ms]) => [n, Math.round(ms / 6000) / 10])), cpu: small(this.days[k].cpu), gpu: small(this.days[k].gpu) };
    return { since: this.since, days: out };
  }

  keep(w) {
    if (!w || !DAY.test(w.from) || !DAY.test(w.to) || !w.r || typeof w.r !== 'object' || JSON.stringify(w).length > 60000) return this.saved;
    const x = { id: String(w.id || `${w.kind}-${w.from}-${w.to}`).slice(0, 60), kind: ['month', 'three', 'year', 'own'].includes(w.kind) ? w.kind : 'own', from: w.from, to: w.to, at: Number(w.at) || Date.now(), r: w.r };
    this.saved = [x, ...this.saved.filter((y) => y.id !== x.id)].slice(0, KEEP_SAVED); // (the same dates again: the new one takes its place)
    this.save();
    return this.saved;
  }
  drop(id) { this.saved = this.saved.filter((y) => y.id !== id); this.save(); return this.saved; }
}

module.exports = { WrapLog };
