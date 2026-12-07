// The things you can put on the in-game overlay. Shared by the overlay and the Overlay settings page.
(function () {
  const r0 = (v) => (v == null ? '--' : Math.round(v));
  const r1 = (v) => (v == null ? '--' : (Math.round(v * 10) / 10).toFixed(1));
  // colours follow your limits from Setup (default: warm 80 °C, hot 90 °C for CPU / 88 °C for GPU)
  const DEF = { cpu: { warm: 80, hot: 90 }, gpu: { warm: 80, hot: 88 } };
  const heat = (t, st, kind) => { const L = st?.tempLimits?.[kind] || DEF[kind]; return t == null ? '' : t >= L.hot ? 'hot' : t >= L.warm ? 'warn' : ''; };
  function dur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
  }

  // get(sample) -> { v: value, u: unit, cls }
  const ITEMS = [
    { id: 'fps', name: 'FPS', k: 'FPS', get: (s) => ({ v: s.fps ? s.fps.fps : '--', big: true }) },
    { id: 'low1', name: '1% low', k: '1% LOW', get: (s) => ({ v: s.fps?.low1 ?? '--' }) },
    { id: 'frametime', name: 'Frame time', k: 'FRAME', get: (s) => ({ v: s.fps ? r1(s.fps.frametime) : '--', u: 'ms' }) },
    // latency (ms, this second's average): render = frame start → on screen (every game);
    // PC latency = NVIDIA's full click-to-screen measure, only in games with Reflex (else "--")
    { id: 'latency', name: 'Latency (render)', k: 'LAT', get: (s) => ({ v: s.fps?.latency != null ? r0(s.fps.latency) : '--', u: 'ms' }) },
    { id: 'pcLatency', name: 'PC latency (Reflex)', k: 'PC LAT', get: (s) => ({ v: s.fps?.pcl != null ? r0(s.fps.pcl) : '--', u: 'ms' }) },
    // what limits the FPS this second: GPU / CPU (with how busy it was) or "CAP" (FPS limit, V-Sync)
    { id: 'bound', name: 'Bottleneck (GPU or CPU)', k: 'LIMIT', get: (s) => {
      const f = s.fps;
      if (!f || !f.bound) return { v: '--' };
      // (the processor holding back the FPS shows orange, like a warm temperature)
      // ('fast' = the processor limits, but above what the screen can show: no real loss, so not orange;
      //  'limit' = the game's FPS limit or V-Sync: SYNC when it's V-Sync)
      return f.bound === 'gpu' ? { v: 'GPU', u: f.gpuBusy + '%' } : f.bound === 'cpu' ? { v: 'CPU', u: f.cpuBusy + '%', cls: 'warn' }
        : f.bound === 'fast' ? { v: 'CPU', u: f.cpuBusy + '%' } : { v: /v-sync/i.test(f.boundWhy || '') ? 'SYNC' : 'CAP' };
    } },
    { id: 'cpuTemp', name: 'CPU temp', k: 'CPU', get: (s, st) => ({ v: r0(s.cpu.temp), u: '°C', cls: heat(s.cpu.temp, st, 'cpu') }) },
    { id: 'cpuLoad', name: 'CPU usage', k: 'CPU', get: (s) => ({ v: r0(s.cpu.load), u: '%' }) },
    { id: 'gpuTemp', name: 'GPU temp', k: 'GPU', get: (s, st) => ({ v: r0(s.gpu.temp), u: '°C', cls: heat(s.gpu.temp, st, 'gpu') }) },
    { id: 'gpuLoad', name: 'GPU usage', k: 'GPU', get: (s) => ({ v: r0(s.gpu.load), u: '%' }) },
    // (RTX 50 cards no longer report a hot spot: then it isn't offered, and hidden if it was already placed)
    { id: 'gpuHot', name: 'GPU hot spot', k: 'HOT SPOT', has: (s) => s.gpu.hotspot != null,
      get: (s, st) => (s.gpu.hotspot == null ? null : { v: r0(s.gpu.hotspot), u: '°C', cls: heat(s.gpu.hotspot, st, 'gpu') }) },
    { id: 'cpuPower', name: 'CPU power', k: 'CPU', get: (s) => ({ v: r0(s.cpu.power), u: 'W' }) },
    { id: 'gpuPower', name: 'GPU power', k: 'GPU', get: (s) => ({ v: r0(s.gpu.power), u: 'W' }) },
    // whole PC (≈: CPU + GPU measured + the rest estimated)
    { id: 'totalPower', name: 'Power usage (whole PC ≈)', k: 'POWER', get: (s) => ({ v: r0(s.power?.system ?? s.power?.total ?? ((s.cpu.power || 0) + (s.gpu.power || 0))), u: 'W' }) },
    { id: 'cpuClock', name: 'CPU clock', k: 'CPU', get: (s) => ({ v: r0(s.cpu.clock), u: 'MHz' }) },
    { id: 'gpuClock', name: 'GPU clock', k: 'GPU', get: (s) => ({ v: r0(s.gpu.clock), u: 'MHz' }) },
    { id: 'ram', name: 'RAM', k: 'RAM', get: (s) => ({ v: r1(s.ram.used), u: 'GB' }) },
    { id: 'vram', name: 'VRAM', k: 'VRAM', get: (s) => ({ v: s.gpu.vramUsed != null ? r1(s.gpu.vramUsed / 1024) : '--', u: 'GB' }) },
    // hottest SSD (when the drives can be read) and the laptop battery (laptops only)
    { id: 'driveTemp', name: 'SSD temp (hottest)', k: 'SSD', has: (s) => (s.drives || []).some((d) => d.temp != null),
      // colour from the drive's own warning temperature (red there, orange 15° before), else 70 / 60 °C
      get: (s) => {
        const d = (s.drives || []).filter((x) => x.temp != null).sort((a, b) => b.temp - a.temp)[0];
        if (!d) return null;
        const hot = d.warnTemp > 40 ? d.warnTemp : 70, warm = d.warnTemp > 40 ? d.warnTemp - 15 : 60;
        return { v: r0(d.temp), u: '°C', cls: d.temp >= hot ? 'hot' : d.temp >= warm ? 'warn' : '' };
      } },
    { id: 'battery', name: 'Battery (laptop)', k: 'BAT', has: (s) => !!s.battery,
      get: (s) => (!s.battery ? null : { v: s.battery.pct ?? '--', u: s.battery.ac ? '% ⚡' : '%', cls: !s.battery.ac && s.battery.pct != null && s.battery.pct < 20 ? 'hot' : !s.battery.ac ? 'warn' : '' }) },
    // Shows only while a session is being recorded: how long it has been running
    { id: 'rec', name: 'Session time', k: 'REC', get: (s) => (s.rec && s.rec.active ? { v: dur(Date.now() - s.rec.startedAt), cls: 'rec' } : null) },
  ];

  window.OverlayItems = { ITEMS, byId: Object.fromEntries(ITEMS.map((i) => [i.id, i])), COLS: 4, ROWS: 4 };
})();
