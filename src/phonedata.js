// What the phone may see: small copies of what SysPulse already shows on the PC. Only reading; nothing here changes anything.
const crypto = require('crypto');
const fs = require('fs');
const FanNames = require('./ui/fannames');
const { friendlyName } = require('./gamesettings');
const { autoName } = require('./store');
const { dayKey } = require('./usage');
const Wrapped = require('./ui/wrap');
const PartRate = require('./ui/rate');

const r1 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
const r0 = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null);
const avgMax = (x) => (x && x.avg != null ? [r1(x.avg), r1(x.max)] : null);
const POINTS = 240; // a phone chart has no room for more
const CHARTS = 2; // raise it when session() sends more lines: the phones then ask again for the sessions they keep
const DAYS_WITH_HOURS = 92; // the hours of each day are sent for the last three months, the totals for all of them

// { store, peaks, curves, screenTime, sensors, last(), specs(), rec(), version, newest() -> the newest version there is, null when it is not known }
class PhoneData {
  constructor(o) {
    Object.assign(this, o);
    this.sessions = new Map(); // id -> { stamp, item }
    this.reading = null;
  }

  // ---- sessions: each file is read once, and again only when it changes. One at a time, so SysPulse never stops for it.
  readSessions() {
    if (!this.reading) this.reading = this._readSessions().finally(() => (this.reading = null));
    return this.reading;
  }
  async _readSessions() {
    const ids = this.store.sessionIds(), have = new Set(ids);
    for (const id of [...this.sessions.keys()]) if (!have.has(id)) this.sessions.delete(id);
    for (const id of ids) {
      let stamp;
      try { const st = fs.statSync(this.store._sessionFile(id)); stamp = st.mtimeMs + ':' + st.size; } catch { continue; }
      if (this.sessions.get(id)?.stamp === stamp) continue;
      const s = this.store.getSession(id);
      if (s) {
        this.sessions.set(id, { stamp, item: this._item(s) });
        if (!s.live) this.peaks.addSession(s, s.gameName);
      }
      await new Promise((r) => setImmediate(r));
    }
    this.peaks.save();
  }
  _item(s) {
    const m = s.summary || {}, one = (p) => (p ? { avg: r0(p.avgFps ?? p.fps?.avg), low1: r0(p.low1), low01: r0(p.low01), max: r0(p.fps?.max), min: r0(p.fps?.min) } : null);
    return {
      id: s.id, game: s.gameName || null, name: s.name && s.name !== autoName(s) ? s.name : null, at: s.startedAt, secs: r0(m.duration), live: !!s.live,
      f: { all: one(m), menus: one(m.play), scenes: one(m.playScenes), both: one(m.playBoth) },
      ct: avgMax(m.cpuTemp), gt: avgMax(m.gpuTemp), cl: avgMax(m.cpuLoad), gl: avgMax(m.gpuLoad), w: m.cpuPower ? avgMax(m.systemPower) : null, vram: avgMax(m.vram), lat: avgMax(m.latency),
      bn: m.bottleneck ? { gpu: m.bottleneck.gpu, cpu: m.bottleneck.cpu, limit: m.bottleneck.limit } : null,
      tags: this._tags(s),
    };
  }
  _tags(s) {
    const t = { ...(s.autoTags || {}) }, own = s.tags || {};
    for (const k of Object.keys(own)) if (own[k] != null && own[k] !== '' && !(Array.isArray(own[k]) && !own[k].length)) t[k] = own[k];
    return t;
  }
  // The same choice as on the PC: menus and scenes left out, unless you said otherwise (for all, or for this session)
  _fps(it) {
    const c = this.store.settings;
    const a = c.skipMenus !== false && it.f.menus && !(c.menuKeep || {})[it.id];
    const b = it.f.scenes && !((c.sceneKeep || {})[it.id] ?? c.skipScenes === false);
    return (a && b ? it.f.both || it.f.scenes : a ? it.f.menus : b ? it.f.scenes : null) || it.f.all;
  }
  _list() {
    return [...this.sessions.values()].map(({ item }) => { const { f, ...rest } = item; return { ...rest, fps: this._fps(item) }; }).sort((a, b) => b.at - a.at);
  }

  // ---- one session with its charts, small enough for a phone
  session(id) {
    const s = this.store.getSession(String(id));
    if (!s) return null;
    const it = this._item(s), rows = s.samples || [], c = this.store.settings;
    const end = rows.length ? rows[rows.length - 1].t : 0, step = Math.max(1, end / POINTS), pts = [];
    for (const r of rows) { const i = Math.min(POINTS - 1, Math.floor(r.t / step)); (pts[i] = pts[i] || []).push(r); }
    const mean = (l, k) => { const v = (l || []).map((r) => r[k]).filter((x) => typeof x === 'number'); return v.length ? r1(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const line = (k) => { const out = Array.from({ length: pts.length }, (_, i) => mean(pts[i], k)); return out.some((v) => v != null) ? out : null; };
    const m = s.summary || {};
    const menus = c.skipMenus !== false ? (m.pauses || []).map((p) => ({ a: p.a, b: p.b, k: 'menu', off: !(c.menuKeep || {})[s.id] })) : [];
    const scenes = (m.scenes || []).map((p) => ({ a: p.a, b: p.b, k: 'scene', off: !((c.sceneKeep || {})[s.id] ?? c.skipScenes === false) }));
    const board = this.sensors.static?.board;
    const fans = (s.fans || []).map((f, i) => {
      const rpm = rows.map((r) => r.rpm?.[i]).filter((v) => v > 0), pct = rows.map((r) => r.pct?.[i]).filter((v) => v != null);
      const avg = (l) => (l.length ? r0(l.reduce((a, b) => a + b, 0) / l.length) : null);
      return rpm.length ? { name: this._fanName(f.key, f.name, board), rpm: avg(rpm), max: r0(Math.max(...rpm)), pct: avg(pct) } : null;
    }).filter(Boolean);
    const g = s.games?.[s.summary?.game], items = g ? (g.changed && g.end ? g.end : g.items) || [] : [];
    const { f, ...rest } = it;
    return {
      ...rest, fps: this._fps(it), all: f.all, step, end,
      lines: { fps: line('fps'), low: line('low'), ct: line('ct'), gt: line('gt'), cl: line('cl'), gl: line('gl'), w: it.w ? line('sp') : null,
        // (for the chart you choose on the phone)
        cp: line('cp'), gp: line('gp'), cc: line('cc'), gc: line('gc'), rl: line('rl'), vr: line('vr'), lat: line('lat'), gh: line('gh') },
      vramMax: r0(m.vramTotal ?? null),
      parts: [...menus, ...scenes].filter((p) => p.off).map(({ a, b, k }) => ({ a, b, k })),
      fans, settings: items.slice(0, 40).map((x) => [String(x.k), String(x.v)]),
    };
  }

  // ---- fans: only headers with a fan on them (it has spun at least once)
  _fanName(key, raw, board) {
    const c = this.store.settings;
    if (!c.fanNames?.[key] && FanNames.pumpKey(c, this.last()?.board?.fans, board) === key) return 'AIO pump';
    return FanNames.name(key, raw, c, board);
  }
  fans() {
    const s = this.last(), st = this.sensors.static || {}, curves = this.curves.points();
    if (!s) return { list: [], bios: null };
    const list = [...(s.board?.fans || []).map((f) => ({ ...f, src: 'board' })), ...(s.gpu?.fans || []).map((f) => ({ ...f, src: 'gpu' }))]
      .filter((f) => this.peaks.fans[f.key] > 0 && !FanNames.phantom(f.key, st.board))
      .map((f) => ({
        key: f.key, name: this._fanName(f.key, f.name, st.board), src: f.src, rpm: f.rpm, pct: f.pct, max: this.peaks.fans[f.key],
        by: f.src === 'gpu' ? 'Graphics card (automatic)' : !f.mode || /^(Default|Undefined)$/.test(f.mode) ? 'BIOS (automatic)' : f.mode === 'Software' ? 'A program on the PC' : String(f.mode),
        // (temperatures it stayed at only for a moment say little)
        curve: (curves[f.key] || []).filter((p) => p.n >= 10).map((p) => [p.temp, p.pct]),
      }));
    return { list, bios: st.bios || null, biosDate: st.biosDate || null };
  }
  _laptop() { const c = this.store.settings.pcType; return c ? c === 'laptop' : !!this.sensors.static?.laptop; }

  // ---- screen time: minutes on per day + when
  screen() {
    const all = this.screenTime.get('0000', '9999'), keys = Object.keys(all.days).sort(), out = {};
    keys.forEach((k, i) => {
      const [y, mo, d] = k.split('-').map(Number), zero = new Date(y, mo - 1, d).getTime(), min = (t) => Math.round((t - zero) / 6000) / 10;
      let on = 0, sleep = 0; const spans = [];
      for (const [a, b, kind] of all.days[k]) {
        if (kind === 'o') { on += b - a; const l = spans[spans.length - 1]; if (l && min(a) - l[1] < 2) l[1] = min(b); else spans.push([min(a), min(b)]); } else sleep += b - a;
      }
      out[k] = { on: Math.round(on / 60000), sleep: Math.round(sleep / 60000), ...(i >= keys.length - DAYS_WITH_HOURS ? { h: spans } : {}) };
    });
    // the apps and games in front that day: [name, minutes, 1 = a game]. For a year (the Wrapped), of the older days only the first ones.
    // old: days from before the screen time was counted, with the games of your sessions
    const near = keys[Math.max(0, keys.length - DAYS_WITH_HOURS)] || '9999', apps = this.appTime ? this.appTime.get(dayKey(Date.now() - 371 * 864e5), '9999') : { since: null, days: {} }, old = {};
    for (const k in apps.days) { const a = apps.days[k].map(([n, ms, g]) => [n, Math.round(ms / 6000) / 10, g]).filter((x) => x[1] >= 0.5).slice(0, k >= near ? 25 : 8); if (out[k]) out[k].a = a; else if (a.length) old[k] = a; }
    return { first: all.first, since: apps.since, days: out, old };
  }

  // ---- the Wrapped (ui/wrap.js counts it from this): days of the look and the temperatures, and the saved ones
  wrapLog() {
    if (!this.wrap) return null;
    const got = this.wrap.get(dayKey(Date.now() - 371 * 864e5));
    return { log: got, saved: this.wrap.saved };
  }
  async wrapData() {
    await this.readSessions();
    const c = this.store.settings, d = { sessions: this._list(), screen: this.screen(), peaks: this.peaks.get().top, unit: c.tempUnit === 'F' ? 'F' : 'C', log: this.wrap.get() };
    this._yearsEnded(d);
    return { ...d, saved: this.wrap.saved };
  }
  // A year that ended is saved by itself, once: from January the "This year" one starts again
  _yearsEnded(d) {
    if (!this.wrap) return;
    const now = new Date().getFullYear(), first = new Date(Math.min(...d.sessions.map((s) => s.at), d.screen.first ? new Date(d.screen.first + 'T12:00').getTime() : Infinity)).getFullYear();
    for (let y = Math.max(first, now - 1); y < now; y++) { // (the days of an older year are not kept whole)
      if (this.wrap.years.includes(y)) continue;
      this.wrap.years.push(y);
      const w = { id: `year-${y}`, kind: 'year', from: `${y}-01-01`, to: `${y}-12-31`, r: Wrapped.build(d, `${y}-01-01`, `${y}-12-31`) };
      if (Wrapped.empty(w.r)) this.wrap.save(); else this.wrap.keep(w);
    }
  }

  async _specs() {
    // (right after SysPulse opens they are still being read: the rest goes to the phone without waiting for them)
    const sp = await Promise.race([this.specs().catch(() => null), new Promise((r) => setTimeout(r, 1500, null))]);
    if (!sp) return null;
    // (of the system part only this: the serial number never leaves the PC)
    return { ...sp, system: { laptop: !!sp.system?.laptop }, corsairUsb: undefined, network: undefined, ...(sp.network ? { network: sp.network.map((n) => ({ name: n.name })) } : {}) };
  }

  // the dots of "Rate my parts", the same as on the Specs page of the PC
  _rate(specs) { try { return specs && PartRate.rate(specs, this._laptop()); } catch { return null; } }

  async all() {
    await this.readSessions();
    const c = this.store.settings, sessions = this._list(), screen = this.screen(), specs = await this._specs();
    if (this.wrap) this._yearsEnded({ sessions, screen, peaks: this.peaks.get().top, log: this.wrap.get() });
    const body = {
      look: { app: c.appColor || 'standard', accent: c.accent || 'ember', font: c.font || 'bahnschrift' }, unit: c.tempUnit === 'F' ? 'F' : 'C',
      limits: c.tempLimits || null, version: this.version, newest: this.newest?.() || null, laptop: this._laptop(),
      peaks: this.peaks.get(), sessions, screen, wrap: this.wrapLog(), fans: this.fans(), specs, rate: this._rate(specs), charts: CHARTS,
    };
    // (what moves every second is not part of the "did anything change" mark)
    const still = JSON.stringify({ ...body, fans: { ...body.fans, list: body.fans.list.map(({ rpm, pct, ...f }) => f) } });
    // (up: just after SysPulse opens some fans and the parts are still missing — the phone keeps what it had)
    return { up: Math.round(process.uptime()), rev: crypto.createHash('sha256').update(still).digest('hex').slice(0, 16), at: Date.now(), ...body };
  }

  // for the boxes on the home screen of the phone: today's screen time with the week, and the temperatures of all time
  widget() {
    const now = new Date(), day = (i) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12).getTime());
    const keys = [6, 5, 4, 3, 2, 1, 0].map(day), got = this.screenTime.get(keys[0], keys[6]).days, p = this.peaks.get(), F = this.store.settings.tempUnit === 'F';
    const deg = (v) => (v == null ? null : Math.round(F ? (v * 9) / 5 + 32 : v)), temp = (k) => (p.all[k] && p.top[k] ? { avg: deg(p.all[k].avg), lo: deg(p.all[k].lo), hi: deg(p.top[k].v) } : null);
    const week = keys.map((k) => Math.round((got[k] || []).reduce((a, x) => a + (x[2] === 'o' ? x[1] - x[0] : 0), 0) / 60000)), on = week.filter((m) => m > 0);
    // the apps and games in front the most: today, and this week (from Monday)
    const mon = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7), 12).getTime()), used = this.appTime ? this.appTime.get(mon, keys[6]).days : {};
    const top = (l) => { const by = new Map(); for (const [n, ms, g] of l) { const r = by.get(n) || [n, 0, g]; r[1] += ms; by.set(n, r); } return [...by.values()].map(([n, ms, g]) => [n, Math.round(ms / 60000), g]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6); };
    return {
      day: keys[6], week, avg: on.length ? Math.round(on.reduce((a, m) => a + m, 0) / on.length) : null, // (a day with the PC off is not part of the average)
      apps: { day: top(used[keys[6]] || []), week: top(Object.values(used).flat()) },
      cpu: temp('cpu'), gpu: temp('gpu'), unit: F ? 'F' : 'C',
    };
  }

  live() {
    const s = this.last();
    if (!s) return { t: null };
    const rec = this.rec() || {};
    const day = dayKey(Date.now()), today = this.screenTime.get(day, day).days[day];
    return {
      t: s.t,
      cpu: { temp: r1(s.cpu.temp), load: r0(s.cpu.load), w: r0(s.cpu.power), mhz: r0(s.cpu.clock) },
      gpu: { temp: r1(s.gpu.temp), load: r0(s.gpu.load), w: r0(s.gpu.power), mhz: r0(s.gpu.clock), vram: r0(s.gpu.vramUsed), vramMax: r0(s.gpu.vramTotal) },
      ram: { load: r0(s.ram.load), used: s.ram.used, total: s.ram.total, temp: r1(s.ram.temp) },
      w: r0(s.power?.system ?? null),
      fps: s.fps?.fps ? { fps: r0(s.fps.fps), low1: r0(s.fps.low1), app: friendlyName(s.fps.app) } : null,
      fans: Object.fromEntries([...(s.board?.fans || []), ...(s.gpu?.fans || [])].map((f) => [f.key, [f.rpm, f.pct]])),
      drives: (s.drives || []).filter((d) => d.temp != null).map((d) => ({ name: d.name, temp: r1(d.temp) })),
      laptop: this._laptop(), battery: s.battery ? { pct: r0(s.battery.pct), ac: !!s.battery.ac } : null,
      rec: !!rec.active, on: today ? { day, min: Math.round(today.reduce((a, x) => a + (x[2] === 'o' ? x[1] - x[0] : 0), 0) / 60000) } : null,
    };
  }
}

module.exports = { PhoneData };
