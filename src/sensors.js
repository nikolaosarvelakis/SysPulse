// Runs helpers/sensors.ps1 (LibreHardwareMonitor) and turns its raw sensor list
// into one tidy "sample" per second.
const { spawn } = require('child_process');
const os = require('os');
const path = require('path');
const EventEmitter = require('events');

const ROOT = path.join(__dirname, '..');

const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
// LibreHardwareMonitor reports 0 °C when it cannot read a sensor (e.g. no driver)
const temp = (v) => (num(v) && v > 1 && v < 130 ? Math.round(v * 10) / 10 : null);

function pick(list, pred) {
  return list.find(pred) || null;
}

// Graphics built into the processor, by name (same test as builtIn in ui/hwdb.js)
const builtInGpu = (name) => { const n = String(name || '').trim(); return /Radeon(\(TM\))?(\s+(RX )?Vega ([3-9]|1[01])|\s+R[2-7])?\s+Graphics$|Radeon(\(TM\))?\s+([6-8]\d0M|80[456]0S)\b/i.test(n) || (/Intel/i.test(n) && !/Arc.*\b[AB]\d{2,3}/i.test(n)); };

class Sensors extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.static = {};
    this.status = { lhm: false, admin: false, cpuTemp: false, boardFans: false, error: null };
    this.buf = '';
    this.lastCpuTimes = null;
    this.stopped = false;
    this.interval = 1000;
  }

  // How often the helper reads: 1000 ms normally, slower in the background (see pace() in main.js)
  setInterval(ms) {
    if (ms === this.interval) return;
    this.interval = ms;
    this._tell('i ' + ms);
  }
  readNow() { this._tell('now'); }
  toDesktop(hwnd) { this._tell('w ' + hwnd); } // the desktop widget: under every other window
  _tell(line) {
    try { if (this.proc?.stdin?.writable) this.proc.stdin.write(line + '\n'); } catch {}
  }

  start() {
    this.stopped = false;
    const script = path.join(ROOT, 'helpers', 'sensors.ps1');
    this.proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-IntervalMs', String(this.interval)], {
      windowsHide: true,
    });
    this.proc.stdin.on('error', () => {}); // (the helper just closed)
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (d) => this._onData(d));
    this.proc.stderr.on('data', (d) => {
      this.status.error = String(d).slice(0, 300);
    });
    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopped) setTimeout(() => this.start(), 2000); // restart if it crashed
    });
  }

  stop() {
    this.stopped = true;
    if (this.proc) this.proc.kill();
  }

  _onData(chunk) {
    this.buf += chunk;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let j;
      try {
        j = JSON.parse(line.replace(/^﻿/, ''));
      } catch {
        continue;
      }
      if (j.static) {
        this.static = j.static;
        this.emit('static', this.static);
        continue;
      }
      const sample = this._build(j);
      this.emit('sample', sample);
    }
  }

  // CPU usage from Windows itself (fallback when LibreHardwareMonitor fails)
  _osCpuLoad() {
    const cpus = os.cpus();
    let idle = 0, total = 0;
    for (const c of cpus) {
      for (const k in c.times) total += c.times[k];
      idle += c.times.idle;
    }
    const prev = this.lastCpuTimes;
    this.lastCpuTimes = { idle, total };
    if (!prev) return null;
    const dt = total - prev.total;
    return dt > 0 ? Math.round((1 - (idle - prev.idle) / dt) * 1000) / 10 : null;
  }

  _build(j) {
    const s = Array.isArray(j.sensors) ? j.sensors : j.sensors ? [j.sensors] : [];
    this.status.lhm = !!j.ok;
    this.status.admin = !!j.admin;
    if (j.err) this.status.error = j.err;

    const cpuS = s.filter((x) => x.hw === 'Cpu');
    const gpuS = s.filter((x) => /^Gpu/.test(x.hw));
    const memS = s.filter((x) => x.hw === 'Memory' && /Total|^Memory$/i.test(x.hn) && !/Virtual/i.test(x.hn));
    const sio = s.filter((x) => x.hw === 'SuperIO' || x.hw === 'EmbeddedController');

    // ---- CPU
    let cpuTemp =
      temp(pick(cpuS, (x) => x.t === 'Temperature' && /Tctl|Tdie/i.test(x.n))?.v) ??
      temp(pick(cpuS, (x) => x.t === 'Temperature' && /Package/i.test(x.n))?.v) ??
      temp(Math.max(...cpuS.filter((x) => x.t === 'Temperature').map((x) => x.v), 0));
    if (cpuTemp == null) {
      // Motherboard "CPU" temperature as a backup
      cpuTemp = temp(pick(sio, (x) => x.t === 'Temperature' && /^CPU/i.test(x.n))?.v);
    }
    const cpuLoad = num(pick(cpuS, (x) => x.t === 'Load' && x.n === 'CPU Total')?.v) ?? this._osCpuLoad();
    let cpuPower = num(pick(cpuS, (x) => x.t === 'Power' && /Package/i.test(x.n))?.v);
    if (!(cpuPower > 0)) cpuPower = null; // 0 W = can't read it (no driver)
    const coreClocks = cpuS.filter((x) => x.t === 'Clock' && /Core #/i.test(x.n)).map((x) => x.v).filter((v) => v > 0);
    const cpuClock = coreClocks.length ? Math.round(Math.max(...coreClocks)) : null;

    // ---- GPU (the first dedicated one; graphics built into the processor only when there is nothing else —
    // many laptops have both, and an AMD processor's own graphics come before the NVIDIA card in the list)
    const gpuName = (gpuS.find((x) => !builtInGpu(x.hn)) || gpuS[0])?.hn || null;
    const g = gpuS.filter((x) => x.hn === gpuName);
    const gpuFans = [];
    for (const f of g.filter((x) => x.t === 'Fan')) {
      const ctrl = pick(g, (x) => x.t === 'Control' && x.n === f.n);
      gpuFans.push({ key: f.id, name: f.n, rpm: Math.round(f.v), pct: ctrl ? Math.round(ctrl.v) : null });
    }
    const gpu = {
      name: gpuName,
      temp: temp(pick(g, (x) => x.t === 'Temperature' && x.n === 'GPU Core')?.v),
      hotspot: temp(pick(g, (x) => x.t === 'Temperature' && /Hot ?Spot/i.test(x.n))?.v),
      memTemp: temp(pick(g, (x) => x.t === 'Temperature' && /Memory/i.test(x.n))?.v),
      load: num(pick(g, (x) => x.t === 'Load' && x.n === 'GPU Core')?.v),
      power: num(pick(g, (x) => x.t === 'Power' && /Package|Board|GPU Power/i.test(x.n))?.v),
      clock: num(pick(g, (x) => x.t === 'Clock' && x.n === 'GPU Core')?.v),
      vramUsed: num(pick(g, (x) => x.t === 'SmallData' && /Memory Used/i.test(x.n))?.v),
      vramTotal: num(pick(g, (x) => x.t === 'SmallData' && /Memory Total/i.test(x.n))?.v),
      fans: gpuFans,
    };
    if (gpu.power != null) gpu.power = Math.round(gpu.power * 10) / 10;
    if (gpu.clock != null) gpu.clock = Math.round(gpu.clock);

    // ---- RAM
    const total = os.totalmem() / 1024 ** 3;
    const free = os.freemem() / 1024 ** 3;
    const ram = {
      load: num(pick(memS, (x) => x.t === 'Load' && x.n === 'Memory')?.v) ?? Math.round((1 - free / total) * 1000) / 10,
      used: Math.round((total - free) * 10) / 10,
      total: Math.round(total * 10) / 10,
    };
    // RAM temperature: only sticks with their own sensor have one (all DDR5, some DDR4), read from the stick itself (not its alarm limits or sensor resolution)
    // (needs administrator + PawnIO, like the motherboard). The hottest stick is shown.
    const dimmT = s.filter((x) => x.hw === 'Memory' && x.t === 'Temperature' && !/Limit|Resolution/i.test(x.n) && num(x.v) > 0 && num(x.v) < 125);
    ram.temp = dimmT.length ? Math.round(Math.max(...dimmT.map((x) => num(x.v))) * 10) / 10 : null;

    // ---- Motherboard fans + temperatures (needs admin + PawnIO driver)
    const boardFans = [];
    for (const f of sio.filter((x) => x.t === 'Fan')) {
      const idx = (f.id.match(/\/fan\/(\d+)$/) || [])[1];
      const ctrl = idx != null ? pick(sio, (x) => x.t === 'Control' && x.id.endsWith('/control/' + idx)) : null;
      boardFans.push({
        key: f.id,
        name: f.n,
        rpm: Math.round(f.v),
        pct: ctrl ? Math.round(ctrl.v) : null,
        mode: ctrl?.m || null,
      });
    }
    const boardTemps = sio
      .filter((x) => x.t === 'Temperature' && temp(x.v) != null)
      .map((x) => ({ name: x.n, v: temp(x.v) }));

    this.status.cpuTemp = cpuTemp != null;
    this.status.boardFans = boardFans.length > 0;

    // ---- Drives (SSD / NVMe; needs administrator). Hard disks aren't read so they can sleep.
    const stS = s.filter((x) => x.hw === 'Storage' && !x.id.startsWith('/hdd/')); // (hard disks: never, see sensors.ps1)
    // When the library only knows a generic name ("NVMe SSD"), use the name Windows gives the drive — but only
    // when it's certain which one it is (one SSD of that kind without a real name)
    const generic = (n) => /^(NVMe SSD|Generic|SSD|NVMe)\s*$/i.test(String(n || '').trim());
    const winNames = (this.static.driveNames || []).filter((d) => d.ssd);
    const named = new Set(stS.map((x) => x.hn).filter((n) => !generic(n)));
    const betterName = (key) => {
      const bus = /nvme/i.test(key) ? 'nvme' : 'sata';
      const left = winNames.filter((d) => d.bus === bus && !named.has(d.name));
      const gen = new Set(stS.filter((x) => generic(x.hn) && (/nvme/i.test(x.id) ? 'nvme' : 'sata') === bus).map((x) => x.id.match(/^\/[^/]+\/\d+/)?.[0]));
      return left.length === 1 && gen.size === 1 ? left[0].name : null;
    };
    this.raw = { storage: stS, battery: s.filter((x) => x.hw === 'Battery'), memory: s.filter((x) => x.hw === 'Memory') }; // (for diag.json)
    // One entry per drive, told apart by the library's id (/nvme/1), not by name: two SSDs of the same model have the same name
    const driveId = (x) => x.id.match(/^\/[^/]+\/\d+/)?.[0] || x.hn;
    const drives = [...new Set(stS.map(driveId))].map((key) => {
      const d = stS.filter((x) => driveId(x) === key), name = d[0].hn;
      const f = (t, re) => num(pick(d, (x) => x.t === t && re.test(x.n))?.v);
      const pctUsed = f('Level', /Percentage Used/i); // NVMe: how much of its rated life is used
      const remaining = f('Level', /^Life$|Remaining Life/i); // life left (the library works it out for NVMe; SATA SSDs report it)
      const mb = (v) => (v == null ? null : Math.round((v / 1048576) * 10) / 10);
      // Some laptops don't let Windows read the SSD's health data (the drive sits behind the maker's storage
      // controller). Then the library gives empty / impossible numbers (0 GB written, "101%"): don't show them.
      const written = f('Data', /Data Written|Total Bytes Written|Host Writes/i), readT = f('Data', /Data Read|Host Reads/i);
      const smartOk = !((written == null || written === 0) && (readT == null || readT === 0));
      const pct = (v) => (v != null && v >= 0 && v <= 100 ? Math.round(v) : null);
      const health = !smartOk ? null : pct(remaining) ?? (pct(pctUsed) != null ? 100 - pct(pctUsed) : null);
      return {
        key, name: generic(name) ? betterName(key) || name : name, smart: smartOk,
        temp: temp(f('Temperature', /Composite|^Temperature( 1| #1)?$/i) ?? d.find((x) => x.t === 'Temperature' && !/Warning|Critical/i.test(x.n))?.v),
        // the drive's OWN limits (NVMe): from "warning" it starts to slow down to cool off
        warnTemp: temp(f('Temperature', /Warning/i)),
        critTemp: temp(f('Temperature', /Critical/i)),
        health,
        spare: smartOk ? pct(f('Level', /^Available Spare$/i)) : null,
        writtenGB: smartOk ? written : null,
        readGB: smartOk ? readT : null,
        used: f('Load', /Used Space/i),
        activity: f('Load', /Total Activity/i),
        read: mb(f('Throughput', /Read/i)), // MB/s
        write: mb(f('Throughput', /Write/i)),
      };
    });
    // Same name twice: add the disk number Windows uses too (Task Manager's "Disk 1"), so you know which one is hot
    const names = drives.map((d) => d.name);
    for (const d of drives) {
      const n = /\/(\d+)$/.exec(d.key)?.[1];
      if (n != null && names.filter((x) => x === d.name).length > 1) d.name += ` (Disk\u00a0${n})`; // (kept on one line)
    }

    // ---- Laptop battery: Windows (plugged in, %, time left) + the hardware library (rate, capacity, wear)
    let battery = null;
    const bS = this.raw.battery;
    if (j.pw || bS.length) {
      const f = (t, re) => num(pick(bS, (x) => x.t === t && re.test(x.n))?.v);
      const st = this.static.battery || {};
      const charge = f('Power', /Charge Rate/i), discharge = f('Power', /Discharge Rate/i);
      const designWh = f('Energy', /Designed/i) != null ? f('Energy', /Designed/i) / 1000 : st.designWh ?? null;
      const fullWh = f('Energy', /Full/i) != null ? f('Energy', /Full/i) / 1000 : st.fullWh ?? null;
      const ac = j.pw ? !!j.pw.ac : charge > 0;
      battery = {
        ac,
        pct: j.pw?.pct ?? f('Level', /Charge Level/i),
        charging: j.pw ? /Charging/i.test(j.pw.state) : charge > 0,
        // seconds left on battery (Windows says -1 while plugged in)
        secLeft: !ac && j.pw?.sec > 0 ? j.pw.sec : f('TimeSpan', /Remaining Time/i),
        // W in (+, charging) or out (−, on battery)
        rate: discharge > 0 ? -Math.round(discharge * 10) / 10 : charge > 0 ? Math.round(charge * 10) / 10 : null,
        designWh: designWh != null ? Math.round(designWh * 10) / 10 : null,
        fullWh: fullWh != null ? Math.round(fullWh * 10) / 10 : null,
        // health = today's full capacity ÷ the capacity it had new
        health: designWh > 0 && fullWh > 0 ? Math.min(100, Math.round((fullWh / designWh) * 100)) : f('Level', /Degradation/i) != null ? 100 - Math.round(f('Level', /Degradation/i)) : null,
        cycles: st.cycles || null,
        name: st.name || null,
      };
    }
    // on battery only: the app in front and what each app used (for "where the battery went"; not sent to the windows)
    this.use = { front: j.fgn || null, apps: j.apps || null };
    this.front = j.app || null; // the program in front (for the time of each app)

    return {
      t: Date.now(),
      fg: j.fg || 0,
      cur: j.cur === 0 || j.cur === 1 ? j.cur : null, // mouse pointer showing (1) or hidden (0) — for telling menus from play
      idle: j.idl >= 0 ? j.idl : null, // seconds since the last key / mouse / controller input — for telling scenes from play
      screen: j.scr ?? -1, // 0 off, 1 on, 2 dimmed, -1 not known
      cpu: { name: this.static.cpu || cpuS[0]?.hn || null, temp: cpuTemp, load: cpuLoad, power: cpuPower != null ? Math.round(cpuPower * 10) / 10 : null, clock: cpuClock },
      gpu,
      ram,
      // CPU + GPU power. The rest of the PC (board, RAM, fans, drives) adds roughly 30–60 W more.
      // Without the processor's watts (no PawnIO) there is no total: it would come out far too low
      power: { total: cpuPower == null ? null : Math.round(cpuPower + (gpu.power || 0)) },
      board: { name: this.static.board || null, fans: boardFans, temps: boardTemps },
      drives,
      hdUsed: j.hd || null, // hard disks: { d0: 46.4 } = % full of Windows' disk 0
      battery,
    };
  }
}

module.exports = { Sensors };
