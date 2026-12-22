// Measures FPS with Intel PresentMon (it watches every frame Windows shows).
// PresentMon needs administrator rights. Without them, FPS stays empty.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { StringDecoder } = require('string_decoder');

const EXE = path.join(__dirname, '..', 'tools', 'presentmon', 'PresentMon.exe');

// Programs that draw frames but are never "the game"
const IGNORE = new Set(
  ['dwm.exe', 'electron.exe', 'syspulse.exe', 'coolpulse.exe', 'explorer.exe', 'searchhost.exe', 'shellexperiencehost.exe',
   'startmenuexperiencehost.exe', 'textinputhost.exe', 'applicationframehost.exe', 'nvcontainer.exe',
   'nvidia overlay.exe', 'nvidia app.exe', 'msedgewebview2.exe', 'claude.exe', 'gamebar.exe', 'steamwebhelper.exe']
);

const avgOf = (a) => (a && a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);

// What limits the FPS this second (Intel's PresentMon method): compare how long the GPU / the CPU were busy with
// the time each frame took. GPU busy ≈ the whole frame time → the graphics card is the limit ("GPU-bound").
// Otherwise the CPU busy ≈ frame time → the processor is the limit ("CPU-bound"). Neither (both have spare time)
// → something else holds the FPS back: an FPS limit, V-Sync or the game itself ("Limited").
function bottleneck(p) {
  if (!(p.bt > 0)) return { gpuBusy: null, cpuBusy: null, bound: null };
  const gpu = Math.min(100, Math.round((p.gb / p.bt) * 100)), cpu = Math.min(100, Math.round((p.cb / p.bt) * 100));
  const bound = gpu >= 85 ? 'gpu' : cpu >= 85 ? 'cpu' : 'limit';
  return { gpuBusy: gpu, cpuBusy: cpu, bound };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

class Fps {
  constructor() {
    this.proc = null;
    this.decoder = null;
    this.buf = '';
    this.cols = null;
    this.pending = new Map(); // pid -> {app, frames: []}
    this.recent = []; // last ~5 s of frame times of the current target
    this.target = null; // {pid, app}
    this.running = false;
    this.error = null;
    this.stopped = false;
  }

  start(isAdmin) {
    if (!isAdmin) {
      this.error = 'needs-admin';
      return;
    }
    this.stopped = false;
    // A Windows trace session can be left behind when PresentMon is killed (app closed hard, PC asleep…).
    // Starting again with the same name then fails with "access denied" and the FPS freezes.
    // So: close any old session first, and give every start its own new session name.
    this._closeOld();
    this.attempt = (this.attempt || 0) + 1;
    this.session = `SysPulse_${process.pid}_${this.attempt}`;
    // v2 metrics + tracking frames to the display = also the LATENCY of every frame (and "PC latency" in NVIDIA
    // Reflex games). If v2 doesn't work on a PC, it falls back to the old v1 format (FPS only) by itself.
    const metrics = this.useV1
      ? ['--v1_metrics', '--no_track_gpu', '--no_track_display']
      : ['--v2_metrics', '--track_pc_latency'];
    const args = ['--output_stdout', '--no_console_stats', ...metrics, '--stop_existing_session',
      '--session_name', this.session, '--no_track_input',
      ...[...IGNORE].flatMap((n) => ['--exclude', n])];
    let proc;
    try { proc = spawn(EXE, args, { windowsHide: true }); } catch (e) { return this._cantStart(e); }
    this.proc = proc;
    this.running = true;
    this.error = null;
    // (never started: PresentMon.exe is gone or blocked, e.g. by an antivirus. SysPulse goes on without FPS)
    proc.on('error', (e) => { if (proc.pid == null && this.proc === proc) this._cantStart(e); });
    this.proc.stdout.on('data', (d) => this._onData(d));
    // (error messages get their OWN text decoder: before, they shared the FPS one and could garble the FPS lines)
    const errDec = new StringDecoder('utf8');
    this.proc.stderr.on('data', (d) => {
      const msg = errDec.write(d).replace(/\0/g, '');
      if (/error|fail|denied/i.test(msg)) this.error = msg.trim().slice(0, 600);
    });
    this.proc.on('exit', () => {
      this.running = false;
      this.proc = null;
      this.decoder = null;
      this.cols = null;
      this.buf = '';
      if (/access denied/i.test(this.error || '')) this._fixAccessDenied();
      // v2 options not understood by this PresentMon / no FPS column in its output → use the old format next time
      if (!this.useV1 && (this.v2Failed || (/unrecogni|invalid|unknown|usage/i.test(this.error || '') && !this.cols))) this.useV1 = true;
      this._again(3000);
    });
  }

  _cantStart(e) {
    this.running = false;
    this.proc = null;
    this.error = fs.existsSync(EXE) ? `blocked (${e.code || e.message})` : 'missing';
    this._again(30000); // (it may come back: the antivirus gave it back, SysPulse was extracted again)
  }
  _again(ms) {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => { if (!this.stopped && !this.proc) this.start(true); }, ms);
  }

  // close trace sessions left over from before (this run's earlier ones, and the old fixed names —
  // e.g. "CoolPulse" from before the rename, which kept the new one from starting: "access denied").
  // Waits for each (max 4 s) so the new session starts only after the old ones are gone.
  _closeOld() {
    const names = ['CoolPulse', 'SysPulse', ...(this.session ? [this.session] : [])];
    for (const n of names) {
      try { spawnSync(EXE, ['--terminate_existing_session', '--session_name', n], { windowsHide: true, timeout: 4000 }); } catch {}
    }
  }

  // "access denied" while running as administrator = an old trace session is in the way, or Windows ran out of them.
  // List every running trace session (needs admin — the app has it), stop the leftovers from PresentMon /
  // CoolPulse / SysPulse, and keep the list for diag.json. Done at most once a minute.
  _fixAccessDenied() {
    if (this.lastFix && Date.now() - this.lastFix < 60000) return;
    this.lastFix = Date.now();
    try {
      const q = spawnSync('logman', ['query', '-ets'], { windowsHide: true, timeout: 6000, encoding: 'utf8' });
      const out = String(q.stdout || '') + String(q.stderr || '');
      const names = out.split(/\r?\n/).map((l) => l.trim().split(/\s{2,}/)[0]).filter((n) => n && !/^(Data Collector Set|-+|The command)/i.test(n));
      const stale = names.filter((n) => /presentmon|coolpulse|syspulse/i.test(n) && n !== this.session);
      for (const n of stale) spawnSync('logman', ['stop', n, '-ets'], { windowsHide: true, timeout: 6000 });
      this.etw = { at: new Date().toISOString(), count: names.length, stopped: stale, sessions: names.slice(0, 80) };
    } catch (e) {
      this.etw = { error: String(e).slice(0, 200) };
    }
  }

  stop() {
    this.stopped = true;
    if (this.proc) this.proc.kill();
    // Make sure the Windows trace session is closed too
    this._closeOld();
  }

  // Background on battery: nobody looks at the FPS, so the frame counter rests (closing its trace makes it exit)
  pause() {
    if (this.paused || !this.proc) return;
    this.paused = true;
    this.stopped = true;
    const p = this.proc;
    try { spawn(EXE, ['--terminate_existing_session', '--session_name', this.session], { windowsHide: true }).on('error', () => {}); } catch {}
    setTimeout(() => { if (this.proc === p) p.kill(); }, 3000);
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.proc) { this.proc.once('exit', () => { if (!this.paused && !this.proc) this.start(true); }); return; } // (still closing)
    this.start(true);
  }

  _decode(d) {
    // PresentMon may write UTF-16 or UTF-8 depending on the version
    if (!this.decoder) {
      const looksWide = d.length > 3 && d[1] === 0 && d[3] === 0;
      this.decoder = new StringDecoder(looksWide ? 'utf16le' : 'utf8');
    }
    return this.decoder.write(d);
  }

  _onData(d) {
    this.buf += this._decode(d);
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).replace(/\r$/, '').replace(/^﻿/, '');
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      const parts = line.split(',');
      this.lines = (this.lines || 0) + 1;
      if (!this.cols || parts[0] === 'Application') {
        if (parts[0] !== 'Application') {
          this.unparsed = line.slice(0, 200);
          continue;
        }
        this.header = line.slice(0, 400);
        const lower = parts.map((p) => p.toLowerCase());
        this.cols = {
          app: 0,
          pid: lower.indexOf('processid'),
          ft: lower.indexOf('msbetweenpresents') >= 0 ? lower.indexOf('msbetweenpresents') : lower.indexOf('frametime'),
          dropped: lower.indexOf('dropped'),
          // how the game shows its frames (fullscreen / windowed), V-Sync and the graphics API — measured, works for every game
          mode: lower.indexOf('presentmode'),
          sync: lower.indexOf('syncinterval'),
          runtime: lower.indexOf('runtime') >= 0 ? lower.indexOf('runtime') : lower.indexOf('presentruntime'),
          // latency (v2): frame start → on screen, and NVIDIA's PC latency (Reflex games only)
          lat: lower.indexOf('displaylatency') >= 0 ? lower.indexOf('displaylatency') : lower.indexOf('msuntildisplayed'),
          pcl: lower.indexOf('pclatency'),
          // bottleneck (v2): how long the CPU and the GPU actually worked on each frame
          cpuBusy: lower.indexOf('cpubusy'),
          gpuBusy: lower.indexOf('gpubusy'),
        };
        if (this.cols.ft < 0 && !this.useV1) { this.v2Failed = true; this.proc && this.proc.kill(); } // no frame times → back to v1
        continue;
      }
      const c = this.cols;
      const pid = parseInt(parts[c.pid], 10);
      const ft = parseFloat(parts[c.ft]);
      if (!pid || !(ft > 0) || ft > 2000) continue;
      if (c.dropped >= 0 && parts[c.dropped] === '1') continue;
      let p = this.pending.get(pid);
      if (!p) {
        p = { app: parts[c.app], frames: [] };
        this.pending.set(pid, p);
      }
      p.frames.push(ft);
      // latency of this frame (missing / "NA" when the frame was never shown)
      const lat = c.lat >= 0 ? parseFloat(parts[c.lat]) : NaN;
      if (lat > 0 && lat < 1000) (p.lat = p.lat || []).push(lat);
      const pcl = c.pcl >= 0 ? parseFloat(parts[c.pcl]) : NaN;
      if (pcl > 0 && pcl < 1000) (p.pcl = p.pcl || []).push(pcl);
      const cb = c.cpuBusy >= 0 ? parseFloat(parts[c.cpuBusy]) : NaN, gb = c.gpuBusy >= 0 ? parseFloat(parts[c.gpuBusy]) : NaN;
      if (cb >= 0 && gb >= 0) { p.cb = (p.cb || 0) + cb; p.gb = (p.gb || 0) + gb; p.bt = (p.bt || 0) + ft; }
      p.present = { mode: c.mode >= 0 ? parts[c.mode] : null, sync: c.sync >= 0 ? parts[c.sync] : null, runtime: c.runtime >= 0 ? parts[c.runtime] : null };
    }
  }

  // Called once per second. Returns the FPS of the game in front.
  // `frames` = all frame times (ms) of that game during this second (used for 1% lows).
  // For the diagnostics file: what PresentMon is seeing right now
  debug() {
    return {
      running: this.running, error: this.error, lines: this.lines || 0, header: this.header || null, unparsed: this.unparsed || null,
      target: this.target, apps: this.lastApps || [], session: this.session || null, etw: this.etw || null,
      format: this.useV1 ? 'v1 (no latency)' : 'v2 (with latency)', latencyColumn: this.cols ? this.cols.lat >= 0 : null,
    };
  }

  tick(fgPid, ownPids) {
    this.lastApps = [...this.pending.entries()].map(([pid, p]) => ({ pid, app: p.app, frames: p.frames.length })).slice(0, 12);
    let chosen = null;
    const fg = this.pending.get(fgPid);
    if (fg && fg.frames.length && !ownPids.has(fgPid)) {
      chosen = { pid: fgPid, ...fg };
    } else if (this.target && this.pending.get(this.target.pid)?.frames.length && ownPids.has(fgPid)) {
      // You clicked on SysPulse itself: keep showing the game you were playing
      chosen = { pid: this.target.pid, ...this.pending.get(this.target.pid) };
    }
    this.pending.clear();

    if (!chosen || chosen.frames.length < 2) {
      if (!chosen) this.target = null;
      this.recent = [];
      return null;
    }
    if (!this.target || this.target.pid !== chosen.pid) this.recent = [];
    this.target = { pid: chosen.pid, app: chosen.app };

    const frames = chosen.frames;
    const sum = frames.reduce((a, b) => a + b, 0);
    const avgFt = sum / frames.length;
    this.recent.push(...frames);
    if (this.recent.length > 2000) this.recent.splice(0, this.recent.length - 2000);
    const sorted = [...this.recent].sort((a, b) => a - b);
    const p99 = percentile(sorted, 0.99);
    return {
      app: chosen.app.replace(/\.exe$/i, ''),
      pid: chosen.pid,
      fps: Math.round(1000 / avgFt),
      low1: p99 ? Math.round(1000 / p99) : null,
      frametime: Math.round(avgFt * 100) / 100,
      maxFrametime: Math.round(Math.max(...frames) * 10) / 10,
      present: chosen.present || null,
      latency: avgOf(chosen.lat), // ms, frame start → on screen (this second's average)
      pcl: avgOf(chosen.pcl), // ms, NVIDIA PC latency (Reflex games), else null
      ...bottleneck(chosen),
      frames,
    };
  }
}

module.exports = { Fps, percentile };
