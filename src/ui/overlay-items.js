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

  // the last 30 seconds of "what limits the FPS", for LIMIT
  const boundHist = [];

  // the battery meter: the number sits inside; where the fill is under it, it turns dark so it can always be read
  // (plugged in: a lightning bolt beside it, in the battery colour; on battery it goes away)
  function batMeter(pct, low, plugged) {
    const p = pct == null ? 0 : Math.max(0, Math.min(100, Math.round(pct)));
    const n = pct == null ? '--' : p;
    const bolt = plugged ? '<svg class="bat-bolt" viewBox="0 0 10 16" aria-label="charging"><path d="M6.2 0 0 9.2h3.9L2.9 16 10 6.4H5.9z"/></svg>' : '';
    return `<span class="bat-w${low ? ' low' : ''}"><span class="bat-m" style="--p:${p}"><span class="bat-in"><span class="bat-f"></span></span></span><span class="bat-out">${n}<small>%</small></span><span class="bat-sp">${bolt}</span></span>`;
  }

  // get(sample) -> { v: value, u: unit, cls }
  // °C or °F (Setup → App): the readings come in °C
  const tf = (c, st) => (c == null || st?.tempUnit !== 'F' ? c : (c * 9) / 5 + 32);
  const tu = (st) => (st?.tempUnit === 'F' ? '°F' : '°C');
  const ITEMS = [
    { id: 'fps', name: 'FPS', k: 'FPS', get: (s) => ({ v: s.fps ? s.fps.fps : '--', big: true }) },
    { id: 'low1', name: '1% low', k: '1% LOW', get: (s) => ({ v: s.fps?.low1 ?? '--' }) },
    { id: 'frametime', name: 'Frame time', k: 'FRAME', get: (s) => ({ v: s.fps ? r1(s.fps.frametime) : '--', u: 'ms' }) },
    // latency (ms, this second's average): render = frame start → on screen (every game);
    // PC latency = NVIDIA's full click-to-screen measure, only in games with Reflex (else "--")
    { id: 'latency', name: 'Latency (render)', k: 'LAT', get: (s) => ({ v: s.fps?.latency != null ? r0(s.fps.latency) : '--', u: 'ms' }) },
    { id: 'pcLatency', name: 'PC latency (Reflex)', k: 'PC LAT', get: (s) => ({ v: s.fps?.pcl != null ? r0(s.fps.pcl) : '--', u: 'ms' }) },
    // what held back the FPS MOST over the last 30 seconds, and for how much of that time
    // (one second alone jumps GPU → CPU → GPU with every scene; 30 seconds shows what is really going on)
    { id: 'bound', name: 'Bottleneck (GPU or CPU)', k: 'LIMIT', get: (s) => {
      const f = s.fps;
      if (!f || !f.bound) { boundHist.length = 0; return { v: '--' }; } // (no game: start again next time)
      // each second counted once (the settings page asks several times for the same second)
      if (boundHist.last !== s) {
        boundHist.last = s;
        boundHist.push({ b: f.bound, sync: /v-sync/i.test(f.boundWhy || '') });
        if (boundHist.length > 30) boundHist.shift();
      }
      const n = boundHist.length, count = (k) => boundHist.filter((x) => x.b === k).length;
      // 'fast' = the processor limits, but above what the screen can show: no real loss, so not orange;
      // 'limit' = the game's FPS limit or V-Sync: SYNC when it's V-Sync
      const top = ['gpu', 'cpu', 'fast', 'limit'].map((k) => [k, count(k)]).sort((a, b) => b[1] - a[1])[0];
      const pct = Math.round((top[1] / n) * 100) + '%';
      if (top[0] === 'gpu') return { v: 'GPU', u: pct };
      if (top[0] === 'cpu') return { v: 'CPU', u: pct, cls: 'warn' }; // (the processor holding you back: orange, like a warm temperature)
      if (top[0] === 'fast') return { v: 'CPU', u: pct };
      const lim = boundHist.filter((x) => x.b === 'limit');
      return { v: lim.filter((x) => x.sync).length > lim.length / 2 ? 'SYNC' : 'CAP', u: pct };
    } },
    { id: 'cpuTemp', name: 'CPU temp', k: 'CPU', get: (s, st) => ({ v: r0(tf(s.cpu.temp, st)), u: tu(st), cls: heat(s.cpu.temp, st, 'cpu') }) },
    { id: 'cpuLoad', name: 'CPU usage', k: 'CPU', get: (s) => ({ v: r0(s.cpu.load), u: '%' }) },
    { id: 'gpuTemp', name: 'GPU temp', k: 'GPU', get: (s, st) => ({ v: r0(tf(s.gpu.temp, st)), u: tu(st), cls: heat(s.gpu.temp, st, 'gpu') }) },
    { id: 'gpuLoad', name: 'GPU usage', k: 'GPU', get: (s) => ({ v: r0(s.gpu.load), u: '%' }) },
    // (RTX 50 cards no longer report a hot spot: then it isn't offered, and hidden if it was already placed)
    { id: 'gpuHot', name: 'GPU hot spot', k: 'HOT SPOT', has: (s) => s.gpu.hotspot != null,
      get: (s, st) => (s.gpu.hotspot == null ? null : { v: r0(tf(s.gpu.hotspot, st)), u: tu(st), cls: heat(s.gpu.hotspot, st, 'gpu') }) },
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
      get: (s, st) => {
        const d = (s.drives || []).filter((x) => x.temp != null).sort((a, b) => b.temp - a.temp)[0];
        if (!d) return null;
        const hot = d.warnTemp > 40 ? d.warnTemp : 70, warm = d.warnTemp > 40 ? d.warnTemp - 15 : 60;
        return { v: r0(tf(d.temp, st)), u: tu(st), cls: d.temp >= hot ? 'hot' : d.temp >= warm ? 'warn' : '' };
      } },
    // a small battery with the charge inside (its colour: Colours → Battery, white by default; red under 20 % on battery)
    { id: 'battery', name: 'Battery (laptop)', k: '', laptop: true, has: (s) => !!s.battery,
      get: (s) => (!s.battery ? null : { v: batMeter(s.battery.pct, !s.battery.ac && s.battery.pct != null && s.battery.pct < 20, s.battery.ac) }) },
    // Shows only while a session is being recorded: how long it has been running
    { id: 'rec', name: 'Session time', k: 'REC', get: (s) => (s.rec && s.rec.active ? { v: dur(Date.now() - s.rec.startedAt), cls: 'rec' } : null) },
  ];

  // One plain sentence per item: shown when you hold the mouse over it on the Overlay page
  const TIPS = {
    fps: 'Frames per second: how many pictures the game draws each second. Higher = smoother.',
    low1: 'The FPS in your worst moments (the slowest 1% of frames). Much lower than FPS = you feel stutters.',
    frametime: 'How long each picture takes, in milliseconds. Low and steady = smooth.',
    latency: 'How long a picture takes from the moment the game starts it until it is on your screen. Lower = more responsive.',
    pcLatency: "NVIDIA's full delay from your mouse click to the screen. Only in games with NVIDIA Reflex, else --.",
    bound: "What held back your FPS most in the last 30 seconds, and for how much of that time. GPU = graphics card, CPU = processor (orange: it holds you back), CAP / SYNC = the game's FPS limit or V-Sync. Best: GPU near 100%, or CAP / SYNC.",
    cpuTemp: 'How hot the processor is. Turns orange, then red, at the limits you set in Setup.',
    cpuLoad: 'How busy the processor is, 0–100%.',
    gpuTemp: 'How hot the graphics card is. Turns orange, then red, at the limits you set in Setup.',
    gpuLoad: 'How busy the graphics card is, 0–100%. Near 100% in a game is normal and good.',
    gpuHot: 'The hottest point on the graphics card chip, usually 10–20 °C (18–36 °F) above GPU temp.',
    cpuPower: 'How much electricity the processor uses right now, in watts.',
    gpuPower: 'How much electricity the graphics card uses right now, in watts.',
    totalPower: 'Roughly how much electricity the whole PC uses: processor and graphics card measured, the rest estimated.',
    cpuClock: 'How fast the processor runs right now, in MHz. It goes up and down with the load.',
    gpuClock: 'How fast the graphics card runs right now, in MHz. It goes up and down with the load.',
    ram: "How much of your PC's memory (RAM) is in use, in GB.",
    vram: "How much of the graphics card's own memory is in use, in GB. When it is full, games can stutter.",
    driveTemp: 'The temperature of your hottest SSD.',
    battery: 'Battery charge, inside a small battery. ⚡ = plugged in. Laptops only.',
    rec: 'How long the current recording has been running. Shows only while you record a session.',
  };
  ITEMS.forEach((i) => (i.tip = TIPS[i.id] || ''));
  const byId = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

  // ---------- the other overlay styles: "Line" (everything in one thin line) and "Panel" (one narrow panel with an FPS graph)
  // Both use the same items as the boxes, in the order of the boxes: left to right, top to bottom.
  // Each item belongs to a part (g) with its own colour; sl = its small label inside the line, pl = its label in the panel.
  const PART = {
    fps: ['fps', '', 'FPS'], low1: ['fps', '1%', '1% LOW'], frametime: ['fps', 'FRAME', 'FRAME'], latency: ['fps', 'LAT', 'LATENCY'],
    pcLatency: ['fps', 'PC LAT', 'PC LAT'], bound: ['fps', 'LIMIT', 'LIMIT'],
    gpuLoad: ['gpu', '', 'USAGE'], gpuTemp: ['gpu', '', 'TEMP'], gpuHot: ['gpu', 'HOT', 'HOT SPOT'], gpuPower: ['gpu', '', 'POWER'],
    gpuClock: ['gpu', '', 'CLOCK'], vram: ['gpu', 'VRAM', 'VRAM'],
    cpuLoad: ['cpu', '', 'USAGE'], cpuTemp: ['cpu', '', 'TEMP'], cpuPower: ['cpu', '', 'POWER'], cpuClock: ['cpu', '', 'CLOCK'],
    ram: ['ram', '', 'RAM'],
  };
  const LABEL = { fps: 'FPS', gpu: 'GPU', cpu: 'CPU', ram: 'RAM' };
  const part = (id) => PART[id] || [id, '', byId[id]?.k ?? id]; // the rest (power, SSD, battery, REC): a part of its own

  // Short names for the top of the panel: "NVIDIA GeForce RTX 5070" → "RTX 5070", "AMD Ryzen 7 5800X3D 8-Core Processor" → "Ryzen 7 5800X3D"
  function shortGpu(n) {
    return String(n || '').replace(/\((R|TM)\)/gi, '').replace(/^NVIDIA\s+/i, '').replace(/GeForce\s+/i, '').replace(/^AMD\s+(Radeon\s+(?=RX))?/i, '')
      .replace(/^Intel\s+/i, '').replace(/^(Arc\s+\S+)\s+Graphics$/i, '$1').replace(/\s+GPU$/i, '').replace(/\s+/g, ' ').trim();
  }
  function shortCpu(n) {
    return String(n || '').replace(/\((R|TM)\)/gi, '').replace(/\s+(w\/|with)\s.*$/i, '').replace(/@.*$/, '').replace(/\d+th Gen\s+/i, '')
      .replace(/\b\d+-Core\b|\bProcessor\b|\bCPU\b/gi, '').replace(/^(AMD|Intel)\s+/i, '').replace(/\s+/g, ' ').trim();
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (val) => `${val.v}${val.u ? `<small>${val.u}</small>` : ''}`;

  // The order of the items for Line / Panel: the boxes read left to right, top to bottom — as they are in the top-right corner.
  // (Moving the overlay to another corner mirrors the boxes; this undoes that, so the order never changes with the corner.)
  function orderKey(o) {
    const pos = o.position || 'top-right', bottom = pos.startsWith('bottom'), left = pos.endsWith('left');
    return (x) => (bottom ? 3 - x.r : x.r) * 4 + (left ? 3 - x.c : x.c);
  }
  // The items that have something to show now, in the order of the boxes, as [{ id, g, sl, pl, val }]
  // (edit = in the app's editor: items with nothing to show now, e.g. REC when not recording, still show, so you can move / remove them)
  // (keep = also the items with nothing to show now, with val null: the Cards keep their place empty)
  function ordered(o, s, st, edit, keep) {
    const out = [];
    const key = orderKey(o);
    for (const it of [...o.items].sort((a, b) => key(a) - key(b))) {
      const def = byId[it.id];
      if (!def) continue;
      const val = def.get(s, st) || (edit ? { v: it.id === 'rec' ? '0:00' : '--' } : null);
      if (!val && !keep) continue;
      const [g, sl, pl] = part(it.id);
      out.push({ id: it.id, g, sl, pl, val, it });
    }
    return out;
  }
  // the parts in the order they first appear
  function groups(list) {
    const m = new Map();
    for (const x of list) (m.get(x.g) || m.set(x.g, []).get(x.g)).push(x);
    return [...m.entries()];
  }

  // Line: GPU 91% 47°C | CPU 36% 68°C | FPS 111 1% 88 | ● REC 2:14
  function renderLine(o, s, st, edit) {
    const parts = groups(ordered(o, s, st, edit)).map(([g, xs]) => {
      const lab = LABEL[g] || xs[0].pl;
      const vals = xs.map((x) => `<span class="ln-i" data-id="${x.id}">${x.sl ? `<span class="ln-s">${x.sl}</span>` : ''}<span class="ln-v ${x.val.cls || ''}">${num(x.val)}</span></span>`).join('');
      return `<span class="ln-g p-${PART[xs[0].id] ? g : 'other'} ${xs[0].id === 'rec' ? 'rec' : ''}"><span class="ln-k">${lab}</span>${vals}</span>`;
    });
    return parts.join('<span class="ln-sep"></span>');
  }

  // A small graph of the last minute, scaled to its own low and high (so a stutter shows as a dip); % always 0–100
  function fpsGraph(hist, w = 160, h = 26, cls = 'pn-graph', pct = false) {
    const pts = (hist || []).slice(-60);
    const vals = pts.filter((v) => v != null);
    if (vals.length < 2) return '';
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const span = Math.max(4, Math.abs(hi + lo) / 2 * 0.1); // (a flat line stays flat, not every small wiggle blown up)
    if (pct) { lo = 0; hi = 100; } else if (hi - lo < span) { const mid = (hi + lo) / 2; lo = mid - span / 2; hi = mid + span / 2; }
    const step = w / 59, off = 60 - pts.length; // fill from the right: the newest value is always at the right edge
    const line = pts.map((v, i) => (v == null ? null : `${((off + i) * step).toFixed(1)},${(h - 2 - ((v - lo) / (hi - lo)) * (h - 4)).toFixed(1)}`)).filter(Boolean).join(' ');
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none"><polyline points="${line}" /></svg>`;
  }

  // Panel: names of the graphics card and processor on top, then the big FPS with its graph, then the rest in rows per part
  function renderPanel(o, s, st, hist, edit) {
    const list = ordered(o, s, st, edit);
    const order = partOrder(o);
    // on top: the names of the graphics card and processor side by side ("RTX 5070 · Ryzen 7 5800XT"), in the order of their parts
    const names = { gpu: shortGpu(s.gpu?.name), cpu: shortCpu(s.cpu?.name) };
    const hw = order.filter((g) => names[g]).map((g) => `<span class="p-${g}">${esc(names[g])}</span>`);
    const html = [];
    if (hw.length) html.push(`<div class="pn-hw">${hw.join('<span class="pn-dot">·</span>')}</div>`);
    const row = (x) => `<div class="pn-row" data-id="${x.id}"><span class="pn-k">${x.pl}</span><span class="pn-v ${x.val.cls || ''}">${num(x.val)}</span></div>`;
    // the parts (FPS, GPU, CPU, RAM) in the order you set (drag an item onto another part's item to swap the two parts),
    // then the rest (power, SSD, battery, REC: rows without a heading)
    for (const g of order) {
      const xs = list.filter((x) => x.g === g);
      if (!xs.length) continue;
      if (g === 'fps') {
        const big = xs.find((x) => x.id === 'fps');
        html.push('<div class="pn-sec p-fps">');
        if (big) html.push(`<div class="pn-fps" data-id="fps"><span class="pn-k">FPS</span><span class="pn-big">${big.val.v}</span></div>${fpsGraph(hist)}`);
        html.push(xs.filter((x) => x !== big).map(row).join(''), '</div>');
      } else html.push(`<div class="pn-sec p-${g}">${g === 'ram' ? '' : `<div class="pn-h">${LABEL[g]}</div>`}${xs.map(row).join('')}</div>`);
    }
    const own = groups(list.filter((x) => !PART[x.id]));
    if (own.length) html.push(`<div class="pn-sec p-other">${own.map(([, xs]) => xs.map((x) => `<div class="${x.id === 'rec' ? 'rec' : ''}">${row(x)}</div>`).join('')).join('')}</div>`);
    return html.join('');
  }

  // Cards: each item in its own small card — name, value and a graph of the last minute (hist = the last samples)
  // Same places as the Boxes: a 4 x 4 grid, each card in its own box (c, r). In the game empty rows / columns take no
  // space; a card hidden right now (e.g. REC when not recording) leaves its box empty. In the editor all 16 boxes show.
  function renderCards(o, s, st, hist, edit) {
    const at = (c, r) => `grid-column:${c + 1};grid-row:${r + 1}`;
    const used = new Set(o.items.filter((x) => byId[x.id]).map((x) => x.c + ',' + x.r));
    const slots = [];
    if (edit) for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (!used.has(c + ',' + r)) slots.push(`<div class="cd-slot" data-c="${c}" data-r="${r}" style="${at(c, r)}"></div>`);
    return slots.join('') + ordered(o, s, st, edit).map((x) => {
      const def = byId[x.id];
      const lab = (x.g === 'gpu' || x.g === 'cpu') ? LABEL[x.g] + ' ' + x.pl : x.pl;
      let graph = '';
      if (x.id !== 'rec' && x.id !== 'bound') {
        const pts = (hist || []).slice(-60).map((h) => { let v = null; try { v = def.get(h, st); } catch {} const n = v ? parseFloat(v.v) : NaN; return Number.isFinite(n) ? n : null; });
        graph = fpsGraph(pts, 100, 18, 'cd-graph', x.val.u === '%');
      }
      return `<div class="cd p-${PART[x.id] ? x.g : 'other'} ${x.id === 'rec' ? 'rec' : ''}" data-id="${x.id}" style="${at(x.it.c, x.it.r)}"><div class="cd-k">${lab}</div><div class="cd-v ${x.val.cls || ''}">${num(x.val)}</div>${graph}</div>`;
    }).join('');
  }

  // ---------- each style keeps its own items, corner, size, background and colours (overlay.styles.<style>);
  // what a style hasn't changed yet comes from the overlay settings as they were before there were styles
  const PER_STYLE = ['items', 'position', 'opacity', 'noBg', 'scale', 'color', 'colors', 'partOrder', 'offset'];
  // Panel: the order of the parts (o.partOrder, e.g. ['fps', 'cpu', 'gpu', 'ram']); anything missing goes at the end
  const PARTS = ['fps', 'gpu', 'cpu', 'ram'];
  function partOrder(o) {
    const mine = (o.partOrder || []).filter((g) => PARTS.includes(g));
    return [...new Set([...mine, ...PARTS])];
  }
  const partOf = (id) => (PART[id] ? PART[id][0] : null);
  function ovConf(o) {
    const style = o.style || 'boxes';
    return { ...o, ...((o.styles || {})[style] || {}), style };
  }

  // ---------- colours: each part (FPS, GPU, CPU, RAM) has its own colour, chosen on the Overlay page ("With color"),
  // or all white ("No color"). The other items (power, SSD, battery) stay white, REC stays red.
  const COLORS = [['yellow', 'Yellow', '#ffd23f'], ['orange', 'Orange', '#ffb43a'], ['red', 'Red', '#ff6b6b'], ['pink', 'Pink', '#ff7ad9'],
    ['purple', 'Purple', '#d896ff'], ['blue', 'Blue', '#62b8ff'], ['green', 'Green', '#7ddc78'], ['white', 'White', '#f0f0ea']];
  // red and orange are kept for the low-battery warning, so the battery itself can't use them
  const BAT_OFF = ['red', 'orange'];
  const DEF_COLORS = { fps: 'orange', gpu: 'green', cpu: 'blue', ram: 'purple', bat: 'white' };
  const PLAIN = '#ececE7'; // "No color": the same white as the labels of the boxes always had
  const hexOf = (id) => (COLORS.find((c) => c[0] === id) || [])[2];
  // puts --c-fps / --c-gpu / --c-cpu / --c-ram on the overlay element (+ --ov-accent: the app's colour, for the panel's stripe)
  function applyColors(el, o, st) {
    const on = o.color !== false;
    for (const g in DEF_COLORS) {
      const id = g === 'bat' && BAT_OFF.includes((o.colors || {})[g]) ? DEF_COLORS.bat : (o.colors || {})[g];
      el.style.setProperty('--c-' + g, on ? hexOf(id) || hexOf(DEF_COLORS[g]) : PLAIN);
    }
    const acc = (window.CP_ACCENTS || []).find((a) => a[0] === (st?.accent || 'ember'));
    if (acc) el.style.setProperty('--ov-accent', acc[2]);
  }
  const partClass = (id) => (PART[id] ? 'p-' + PART[id][0] : ''); // for the boxes: the label gets its part's colour

  window.OverlayItems = { ITEMS, byId, COLS: 4, ROWS: 4, STYLES: ['boxes', 'line', 'panel', 'cards'], renderLine, renderPanel, renderCards, PER_STYLE, ovConf, partOrder, partOf, shortGpu, shortCpu,
    COLORS, DEF_COLORS, BAT_OFF, applyColors, partClass, orderKey };
})();
