// SysPulse — main window (sidebar pages, live charts, sessions)
(function () {
  const cp = window.cp;
  const { make, setData, legend, colors, fmtDur, fmtClock } = window.Charts;
  const S = colors.s;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f0 = (v) => (v == null ? '--' : Math.round(v));
  const f1 = (v) => (v == null ? '--' : (Math.round(v * 10) / 10).toFixed(1));

  const state = {
    history: [],
    status: null,
    settings: null,
    rec: { active: false },
    page: 'dashboard',
    range: 60, // live charts always show the last minute
    sessionStep: 1, // session charts: seconds per point
    sessionZoom: 1, // session charts: x1 / x2 / x4 (drag to move)
    sessionPan: 0, // where the zoomed part starts (0 = beginning, 1 - 1/zoom = end)
    sessionId: null,
    sessionChart: 'fps',
  };
  let charts = [];
  let pageAC = new AbortController();
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: pageAC.signal });
  let onTick = null; // function called on every new sample for the current page

  // ---------------------------------------------------------------- helpers
  // Line icons in the style of the menu (instead of emoji), in the theme's colour.
  // lineIc(name) = the icon in a soft tinted square; lineIc(name, 'tip') = small, inside a line of text.
  const LINE_IC = {
    wave: '<path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V10m0-.5V5a1.5 1.5 0 0 1 3 0v5m0-4a1.5 1.5 0 0 1 3 0v5m0-2.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-2.7L4.2 15a1.6 1.6 0 0 1 2.6-1.8L7 13.5"/><path d="M3 6.5c.3-1.4 1-2.5 2-3.3M19.5 3.5c1 .7 1.6 1.7 1.8 2.9"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    rec: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2" fill="currentColor"/>',
    desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    chart: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>',
    laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 18.5h19"/>',
    book: '<path d="M12 7c-1.5-1.3-4-2-7.5-2v13c3.5 0 6 .7 7.5 2 1.5-1.3 4-2 7.5-2V5c-3.5 0-6 .7-7.5 2zM12 7v13"/>',
    game: '<path d="M7 8h10a4 4 0 0 1 4 4.5l-.6 3.6a2.3 2.3 0 0 1-4 1.1L14.8 15H9.2l-1.6 2.2a2.3 2.3 0 0 1-4-1.1L3 12.5A4 4 0 0 1 7 8z"/><path d="M7.5 11v3M6 12.5h3"/><circle cx="15.5" cy="11.5" r=".6" fill="currentColor"/><circle cx="17.3" cy="13.3" r=".6" fill="currentColor"/>',
    warn: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.3" r=".7" fill="currentColor"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.3 1 2.1V16h5.2v-.1c0-.8.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    update: '<path d="M20 12a8 8 0 1 1-2.3-5.6"/><path d="M20 4v4.5h-4.5"/><path d="M12 8v5l3 2"/>',
  };
  const lineIc = (name, kind = '') => kind === 'tip'
    ? `<svg class="lic-tip" viewBox="0 0 24 24" aria-hidden="true">${LINE_IC[name]}</svg>`
    : `<span class="lic ${kind}"><svg viewBox="0 0 24 24" aria-hidden="true">${LINE_IC[name]}</svg></span>`;
  // File size: 34 KB, 1.2 MB…
  const fmtSize = (b) => (b == null ? '--' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  // Your keyboard shortcuts (Overlay page)
  const hk = () => state.settings?.hotkeys || { record: 'Ctrl+Alt+T', overlay: 'Ctrl+Alt+O', panel: 'Ctrl+Alt+P' };
  // Opened as the small quick panel over a game (only the overlay settings)
  const PANEL = new URLSearchParams(location.search).has('panel');
  // in-game settings: Keyboard shortcuts folded away unless you open them with the arrow (remembered)
  const hkFolded = () => state.settings.panelHkHidden !== false;
  let ovDisplaysSeen = null; // (the screens, kept so the Overlay page draws its screen step at once)
  // CPU + GPU watts (nothing without the processor's: the sum would be far too low)
  const totalW = (r) => r.power?.total ?? (r.cpu.power == null ? null : r.cpu.power + (r.gpu.power || 0));
  // Whole PC = CPU + GPU (measured) + the rest (motherboard, RAM, drives, fans — estimated). Falls back to CPU + GPU.
  const systemW = (r) => r.power?.system ?? totalW(r);
  const powerSub = (s) => (s.power?.system != null ? 'Whole PC, estimated' : systemW(s) != null ? 'CPU + GPU' : s.cpu.temp == null ? 'Needs setup' : "Can't be read on this PC");

  // °C or °F (Setup → App). Everything is measured and saved in °C: only what you see changes
  const isF = () => state.settings?.tempUnit === 'F';
  const tv = (c) => (c == null || !isF() ? c : (c * 9) / 5 + 32);
  const TU = () => (isF() ? '°F' : '°C');
  const deg = (c) => (c == null ? '--' : Math.round(tv(c)) + TU());
  // a text with temperatures in it ("around 70–80 °C"): its numbers and unit follow the choice
  const cTxt = (t) => (!isF() ? t : t.replace(/(\d+)(?:–(\d+))?\s?°C/g, (m, a, b) => `${Math.round(tv(+a))}${b ? '–' + Math.round(tv(+b)) : ''} °F`).replace(/°C/g, '°F'));
  window.cpTemp = { f: isF, v: tv }; // (for the charts)

  // Your limits (Setup → Temperature limits): below "warm" = OK, from "warm" = Warm, from "hot" = Hot
  const TEMP_DEFAULTS = { cpu: { warm: 80, hot: 90 }, gpu: { warm: 80, hot: 88 } };
  const limitsOf = (kind) => state.settings?.tempLimits?.[kind] || TEMP_DEFAULTS[kind];
  function tempChip(t, kind = 'cpu') {
    if (t == null) return '';
    const L = limitsOf(kind);
    if (t >= L.hot) return `<span class="status-chip critical" title="Hot — ${deg(L.hot)} or more">▲</span>`;
    if (t >= L.warm) return `<span class="status-chip warning" title="Warm — ${deg(L.warm)} or more">●</span>`;
    return `<span class="status-chip good" title="OK — under ${deg(L.warm)}">✓</span>`;
  }
  // Bottleneck colour = how much of the time the PROCESSOR held the FPS back (CPU-bound).
  // GPU-bound is the normal, healthy case (you get everything the graphics card can give), and "Limit"
  // (FPS cap / V-Sync) means nothing is maxed — both count as OK.
  const BOUND_LIMITS = { warn: 10, bad: 30 }; // % of the time CPU-bound
  // (tables with their own "Reached?" column: only the warning signs, no green tick)
  const boundWarn = (cpuShare) => (cpuShare != null && cpuShare >= BOUND_LIMITS.warn ? boundChip(cpuShare) : '');
  function boundChip(cpuShare) {
    if (cpuShare == null) return '';
    if (cpuShare >= BOUND_LIMITS.bad) return `<span class="status-chip critical" title="The processor held back your FPS ${cpuShare}% of the time (${BOUND_LIMITS.bad}% or more)">▲</span>`;
    if (cpuShare >= BOUND_LIMITS.warn) return `<span class="status-chip warning" title="The processor held back your FPS ${cpuShare}% of the time (${BOUND_LIMITS.warn}–${BOUND_LIMITS.bad}%)">●</span>`;
    return `<span class="status-chip good" title="Almost no bottleneck — the processor held back your FPS under ${BOUND_LIMITS.warn}% of the time">✓</span>`;
  }  function tile(label, value, unit, sub = '', extra = '', cls = '') {
    return `<div class="tile ${cls}"><div class="l">${label}${extra}</div><div class="v">${value}${unit ? `<small>${unit}</small>` : ''}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
  }
  function toast(msg, ms = 3200) {
    const t = $('#toast');
    t.innerHTML = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => (t.hidden = true), ms);
  }
  function destroyCharts() {
    charts.forEach((c) => c.destroy());
    charts = [];
  }
  function last() {
    return state.history[state.history.length - 1] || null;
  }
  function windowRows() {
    const h = state.history;
    if (!h.length) return [];
    const from = h[h.length - 1].t - state.range * 1000;
    return h.filter((r) => r.t >= from);
  }
  // Live charts always show the last minute (no choice needed)
  const rangeSeg = () => '';
  const bindRange = () => {};

  // A live chart = chart + the functions that read its values from a sample
  function liveChart(id, series, opts = {}) {
    const el = $(`#${id}`);
    if (!el) return;
    const ch = make(el, { series, xMode: 'clock', ...opts });
    const update = () => {
      const rows = windowRows();
      const end = rows.length ? rows[rows.length - 1].t : Date.now();
      // While the app has just started, don't squeeze the first seconds into the right edge
      ch.options.scales.x.min = Math.max(end - state.range * 1000, rows.length ? Math.min(rows[0].t, end - 60000) : 0);
      ch.options.scales.x.max = end;
      setData(ch, rows, (r) => r.t, series.map((s) => s.get));
    };
    update();
    charts.push(ch);
    return update;
  }
  // A chart's text under its title. "Hide descriptions" hides only the help part and keeps the unit:
  // "Watts — whole PC ≈ is an estimate" → "Watts" stays. Text with no unit in its first part is all help.
  const UNIT_RE = /°[CF]|%|\bW\b|Watts|MHz|\bGB\b|MB\/s|\bms\b|RPM/;
  function subHtml(t) {
    if (!t) return '';
    const m = t.match(/^(.*?)( — |\. )(.*)$/);
    const head = m ? m[1] : t;
    if (!UNIT_RE.test(head)) return `<div class="sub hint">${t}</div>`;
    return `<div class="sub">${head}${m ? `<span class="hint">${m[2]}${m[3]}</span>` : ''}</div>`;
  }
  function card(title, sub, chartId, series, tall = false) {
    return `<div class="card"><h2>${title}</h2>${subHtml(sub)}${legend(series)}<div class="chart ${tall ? 'tall' : ''}"><canvas id="${chartId}"></canvas></div></div>`;
  }

  // ---- Hide: any tile / chart on Dashboard and Temperatures can be hidden with its × button
  const hiddenList = (page) => state.settings.hidden?.[page] || [];
  // Returns the html with a hide button added, or '' if you hid it
  function hx(page, id, html) {
    if (hiddenList(page).includes(id)) return '';
    // (in a table row the button goes inside the first cell)
    const i = html.startsWith('<tr') ? html.indexOf('<td>') + 4 : html.indexOf('>') + 1;
    // info boxes (tiles) can also be dragged onto another box to swap places
    const drag = html.startsWith('<div class="tile') ? ' data-drag title="Drag onto another box to swap places"' : '';
    return html.slice(0, i).replace(/^<(div|tr)/, `<$1 data-hid="${page}:${esc(id)}"${drag}`).replace('class="', 'class="hideable ') +
      `<button class="hide-btn" data-hide-btn="${page}:${esc(id)}" title="Hide this">×</button>` + html.slice(i);
  }
  // Names for the "Show hidden" list
  const HIDE_NAMES = {
    fps: 'FPS', 'cpu-temp': 'CPU temperature', 'gpu-temp': 'GPU temperature', 'cpu-load': 'CPU usage', 'gpu-load': 'GPU usage', ram: 'RAM',
    power: 'Power usage', 'c-temp': 'Temperatures chart', 'c-fps': 'FPS chart', 'c-usage': 'Usage chart', 'c-power': 'Power chart',
    cpu: 'CPU', gpu: 'GPU core', 'gpu-hot': 'GPU hot spot', 'gpu-mem': 'GPU memory', 'c-temps': 'Temperature chart', 'c-board': 'Motherboard sensors',
    'fps-now': 'FPS now', 'fps-low': '1% low', 'fps-ft': 'Frame time', 'fps-avg': 'Average FPS', 'c-fps-main': 'FPS chart', 'c-ft': 'Frame time chart',
    'fan-board': 'Motherboard', 'fan-bios': 'BIOS version', 'fan-ctrl': 'Fan control', 'c-case': 'My PC (case drawing)', 'c-laptop': 'Laptop fans note',
    'c-curve': 'Fan speed % by temperature', 'c-rpm': 'Live fan speed', 'c-fantable': 'Fans right now',
    'u-cpu': 'CPU usage', 'u-gpu': 'GPU usage', 'u-ram': 'RAM used', 'u-vram': 'VRAM used', 'u-power': 'Power usage', 'u-cpupow': 'CPU power',
    'u-gpupow': 'GPU power', 'c-use': 'Usage chart', 'c-pow': 'Power chart', 'c-clock': 'Clock speed chart',
    's-bat': 'Power source', 'd-hot': 'Hottest drive', 'd-health': 'Lowest health', 'd-read': 'Reading now', 'd-write': 'Writing now', 'd-written': 'Written in total',
    'c-drv-list': 'Your drives', 'c-drv-temp': 'Drive temperature', 'c-drv-io': 'Read & write speed',
    'b-pct': 'Battery', 'b-src': 'Power source', 'b-rate': 'Charging / using', 'b-left': 'Time left', 'b-health': 'Battery health', 'b-cycles': 'Charge cycles',
    'bn-now': 'Bottleneck now', 'bn-all': 'Bottleneck overall', 'bn-target': 'Your target', 'bn-cpu': 'Processor', 'bn-gpu': 'Graphics card',
    'c-bn-res': 'Balance by resolution', 'c-bn-live': 'Bottleneck right now (chart)', 'c-bn-games': 'Your games', 'c-bn-up': 'What holds your PC back',
    'b-period': 'Battery used / charged', 'c-bat-log': 'Recent charging & battery use', 'c-bat-hist': 'Battery charge (hours)', 'c-bat-pct': 'Battery charge chart', 'c-bat-rate': 'Charging / using chart',
    's-fps': 'Average FPS', 's-low': '1% low', 's-cpu': 'CPU temp', 's-gpu': 'GPU temp', 's-use': 'Usage', 's-pow': 'Power', 's-vram': 'VRAM', 's-bound': 'Bottleneck',
    'fps-bound': 'Bottleneck', 'fps-bound-all': 'Bottleneck overall',
  };
  const hideName = (id) => (id.startsWith('mb:') ? `Sensor: ${id.slice(3)}` : HIDE_NAMES[id] || id);
  // "Show hidden (n)" opens a small list: bring back one box, or all of them
  function hiddenBar(page) {
    const list = hiddenList(page);
    if (!list.length) return '';
    return `<div class="unhide-wrap"><button class="btn" data-unhide-menu="${page}">Show hidden (${list.length}) ▾</button>
      <div class="unhide-pop" hidden>${list.map((id) => `<button class="unhide-item" data-unhide-one="${page}:${esc(id)}"><span>${esc(hideName(id))}</span><b>Show</b></button>`).join('')}
        <button class="unhide-item all" data-unhide="${page}"><span>Show all</span></button></div></div>`;
  }
  // ---- Charts area: charts can be moved (drag the ⠿ handle onto another chart), made half / full width (⇔)
  //      and low / medium / tall (↕). Saved per page in settings.chartOrder and settings.chartLayout.
  // items = [[id, cardHtml, { w: 'half'|'full', h: 's'|'m'|'l', fixedHeight }]]
  const H_NAMES = { s: 'Low', m: 'Medium', l: 'Tall', xl: 'Extra tall' };
  // opts.noResize: only move (⠿) and hide (×) — no width / height buttons, and the cards keep their own size
  function chartsArea(page, items, opts = {}) {
    const order = state.settings.chartOrder?.[page] || [];
    const pos = (id) => (order.indexOf(id) < 0 ? 1000 + items.findIndex((x) => x[0] === id) : order.indexOf(id));
    const html = [...items].sort((a, b) => pos(a[0]) - pos(b[0])).map(([id, cardHtml, def]) => {
      const out = hx(page, id, cardHtml);
      if (!out) return ''; // hidden
      const lay = opts.noResize ? { ...def } : { ...def, ...(state.settings.chartLayout?.[page]?.[id] || {}) };
      const tools = `<div class="card-tools">
        <button class="ct-btn drag-handle" data-drag-card="${page}:${esc(id)}" title="Drag onto another card to swap places">⠿</button>
        ${opts.noResize ? '' : `<button class="ct-btn" data-cw="${page}:${esc(id)}" title="${lay.w === 'full' ? 'Make it half width' : 'Make it full width'}">⇔</button>`}
        ${def.fixedHeight || opts.noResize ? '' : `<button class="ct-btn" data-ch="${page}:${esc(id)}" title="Height: ${H_NAMES[lay.h]} — click to change">↕</button>`}</div>`;
      const i = out.indexOf('>') + 1;
      return out.slice(0, i).replace('class="', `data-cid="${esc(id)}" class="w-${lay.w} ${def.fixedHeight ? '' : 'h-' + lay.h} `) + tools + out.slice(i);
    });
    return `<div class="charts" id="charts" data-page="${page}">${html.join('')}</div>`;
  }
  function setChartLayout(key, change) {
    const [page, ...rest] = key.split(':');
    const id = rest.join(':');
    const card = $(`#charts [data-cid="${CSS.escape(id)}"]`);
    const now = { w: card?.classList.contains('w-full') ? 'full' : 'half', h: card?.classList.contains('h-s') ? 's' : card?.classList.contains('h-l') ? 'l' : card?.classList.contains('h-xl') ? 'xl' : 'm' };
    const nu = change(now);
    const all = { ...(state.settings.chartLayout || {}) };
    all[page] = { ...(all[page] || {}), [id]: nu };
    return cp.setSettings({ chartLayout: all }).then((s) => { state.settings = s; render(); });
  }

  // Puts the boxes in your saved order (boxes the app doesn't know yet go to the end)
  function ordered(page, items) {
    const order = state.settings.tileOrder?.[page] || [];
    const pos = (id) => (order.indexOf(id) < 0 ? 1000 + items.findIndex((x) => x[0] === id) : order.indexOf(id));
    return [...items].sort((a, b) => pos(a[0]) - pos(b[0])).map((x) => x[1]).join('');
  }
  function setHidden(page, list) {
    return cp.setSettings({ hidden: { ...(state.settings.hidden || {}), [page]: list } }).then((s) => {
      state.settings = s;
      render();
    });
  }

  // The frame counter can't start: its file is gone or blocked (usually an antivirus). '' = nothing wrong with it
  const PM_PAGE = 'https://github.com/nikolaosarvelakis/SysPulse/releases/latest';
  function fpsBroken() {
    const e = state.status?.fps?.error || '';
    if (e === 'missing') return 'Its file, <b>PresentMon.exe</b>, is missing. An antivirus may have removed it: restore it there, or download SysPulse again and extract it over this folder. Your settings and sessions stay.';
    if (/^blocked/.test(e)) return `Windows couldn't start <b>PresentMon.exe</b>${/\((.+)\)/.test(e) ? ` (error ${esc(/\((.+)\)/.exec(e)[1])})` : ''}. An antivirus may be stopping it: allow it there.`;
    return '';
  }
  function setupBanner() {
    const st = state.status;
    if (!st) return '';
    const missing = [], wait = st.wait || {}; // (just opened: what is still being checked isn't "missing")
    if (wait.base) return '';
    if (!st.admin) missing.push('FPS (needs administrator)');
    else if (fpsBroken()) missing.push('FPS (its frame counter can\'t start)');
    if (!st.cpuTemp && !wait.cpu) missing.push('CPU temperature');
    // (a laptop, or a board whose chip reports no fans, is not "missing" anything you can fix)
    if (!st.boardFans && !wait.fans && !isLaptop() && !(st.admin && st.cpuTemp)) missing.push('motherboard fans');
    if (!missing.length) return '';
    return `<div class="banner"><div><b>Some sensors are not available yet:</b> ${missing.join(', ')}.<br>Open Setup to see how to turn them on.</div><button class="btn" data-go="setup">Open Setup</button></div>`;
  }

  // [min, max, average] of the last hour (main.js, hourstats.js). Until its first message comes: from the live history.
  function lastHour(key, get) {
    if (state.hour) return state.hour[key] || null;
    const v = state.history.map(get).filter((x) => x != null);
    return v.length ? [Math.min(...v), Math.max(...v), v.reduce((a, b) => a + b, 0) / v.length] : null;
  }

  // Fans that have been seen spinning (or have a duty value) in the live history
  function liveFans() {
    const map = new Map();
    for (const r of state.history) {
      for (const f of [...r.board.fans.map((x) => ({ ...x, src: 'board' })), ...r.gpu.fans.map((x) => ({ ...x, src: 'gpu' }))]) {
        let m = map.get(f.key);
        if (!m) map.set(f.key, (m = { key: f.key, raw: f.name, src: f.src, maxRpm: 0, minRpm: Infinity, any: false }));
        m.maxRpm = Math.max(m.maxRpm, f.rpm || 0);
        if (f.rpm != null) m.minRpm = Math.min(m.minRpm, f.rpm);
        if (f.rpm > 0 || f.pct != null) m.any = true;
      }
    }
    const board = state.status?.static?.board;
    return [...map.values()]
      .filter((f) => !FanNames.phantom(f.key, board))
      .map((f) => ({ ...f, name: FanNames.name(f.key, f.raw, state.settings, board) }));
  }
  const ctrlText = (mode, src) =>
    src === 'gpu' ? 'GPU (automatic)' : !mode || mode === 'Default' || mode === 'Undefined' ? 'BIOS (automatic)' : esc(mode);
  const fanOf =(r, key) => r.board.fans.find((f) => f.key === key) || r.gpu.fans.find((f) => f.key === key);

  // ---------------------------------------------------------------- pages
  const pages = {};

  pages.dashboard = () => {
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Dashboard</h1><p>Live readings, updated every second.</p></div><div class="grow"></div>${hiddenBar('dashboard')}</div>
      ${setupBanner()}
      <div class="tiles" id="tiles"></div>
      ${chartsArea('dashboard', [
        ['c-temp', card('Temperatures', `CPU and GPU, ${TU()}`, 'cTemp', [{ label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }]), { w: 'half', h: 'm' }],
        ['c-fps', card('FPS', 'Game in the foreground', 'cFps', [{ label: 'FPS', color: S[0] }]), { w: 'half', h: 'm' }],
        ['c-usage', card('Usage', 'CPU, GPU and RAM, %', 'cUse', [{ label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }, { label: 'RAM', color: S[2] }]), { w: 'half', h: 'm' }],
        ['c-power', card('Power', 'Watts — whole PC ≈ (estimated), CPU and GPU measured', 'cPow', [{ label: 'Whole PC ≈', color: S[2] }, { label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }]), { w: 'half', h: 'm' }],
      ])}`;
    const ups = [
      liveChart('cTemp', [{ label: 'CPU', color: S[0], get: (r) => r.cpu.temp }, { label: 'GPU', color: S[1], get: (r) => r.gpu.temp }], { unit: '°', suggestedMin: 30, suggestedMax: 80 }),
      liveChart('cFps', [{ label: 'FPS', color: S[0], get: (r) => r.fps?.fps }], { suggestedMin: 0, suggestedMax: 120 }),
      liveChart('cUse', [{ label: 'CPU', color: S[0], get: (r) => r.cpu.load }, { label: 'GPU', color: S[1], get: (r) => r.gpu.load }, { label: 'RAM', color: S[2], get: (r) => r.ram.load }], { unit: '%', min: 0, max: 100 }),
      liveChart('cPow', [{ label: 'Whole PC ≈', color: S[2], get: systemW }, { label: 'CPU', color: S[0], get: (r) => r.cpu.power }, { label: 'GPU', color: S[1], get: (r) => r.gpu.power }], { unit: ' W', suggestedMin: 0 }),
    ];
    const tiles = () => {
      const s = last();
      if (!s) return ($('#tiles').innerHTML = '<div class="empty">Waiting for the sensors…</div>');
      if (state.dragTile) return; // don't redraw while you drag a box
      const T = (id, html) => [id, hx('dashboard', id, html)];
      $('#tiles').innerHTML = ordered('dashboard', [
        T('fps', tile('FPS', s.fps ? s.fps.fps : '--', '', s.fps ? `${esc(s.fps.app)} · 1% low ${s.fps.low1 ?? '--'}` : 'No game in the foreground', '', 'big')),
        T('cpu-temp', tile('CPU temperature', f0(tv(s.cpu.temp)), TU(), s.cpu.temp == null ? 'Needs setup' : `${f0(s.cpu.power)} W · ${f0(s.cpu.clock)} MHz`, tempChip(s.cpu.temp, 'cpu'))),
        // (RTX 50 cards don't report a hot spot any more: then the memory temperature is shown instead)
        T('gpu-temp', tile('GPU temperature', f0(tv(s.gpu.temp)), TU(), [s.gpu.hotspot != null ? `Hot spot ${f0(tv(s.gpu.hotspot))}°` : s.gpu.memTemp != null ? `Memory ${f0(tv(s.gpu.memTemp))}°` : null, `${f0(s.gpu.power)} W`].filter(Boolean).join(' · '), tempChip(s.gpu.temp, 'gpu'))),
        T('cpu-load', tile('CPU usage', f0(s.cpu.load), '%', esc(s.cpu.name || ''))),
        T('gpu-load', tile('GPU usage', f0(s.gpu.load), '%', esc(s.gpu.name || ''))),
        T('ram', tile('RAM', f1(s.ram.used), 'GB', `${f0(s.ram.load)}% of ${f0(s.ram.total)} GB`)),
        T('power', tile('Power usage', f0(systemW(s)), 'W', powerSub(s))),
      ]);
    };
    tiles();
    bindRange();
    onTick = () => {
      tiles();
      ups.forEach((u) => u && u());
    };
  };

  pages.temps = () => {
    // only the sensors this graphics card really has (e.g. RTX 50 cards have no hot spot reading)
    const seen = (get) => state.history.some((r) => get(r) != null);
    const hasHot = seen((r) => r.gpu.hotspot), hasMem = seen((r) => r.gpu.memTemp), hasRam = seen((r) => r.ram?.temp);
    const tSeries = [
      { label: 'CPU', color: S[0], get: (r) => r.cpu.temp },
      { label: 'GPU core', color: S[1], get: (r) => r.gpu.temp },
      hasHot && { label: 'GPU hot spot', color: S[2], get: (r) => r.gpu.hotspot },
      hasMem && { label: 'GPU memory', color: S[3], get: (r) => r.gpu.memTemp },
    ].filter(Boolean);
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Temperatures</h1><p>Every temperature sensor the app can read. Min and max are from the last hour.</p></div><div class="grow"></div>${hiddenBar('temps')}</div>
      ${setupBanner()}
      <div class="tiles" id="tiles"></div>
      ${chartsArea('temps', [
        ['c-temps', card('CPU & GPU temperature', `${TU()} over time`, 'cT', tSeries, true), { w: 'full', h: 'l' }],
        ['c-board', '<div class="card"><h2>Motherboard sensors</h2><div class="sub hint">Read from the motherboard chip (needs administrator + PawnIO). Min and max are from the last hour. Hover a row to hide it.</div><div id="mbt"></div></div>', { w: 'full', fixedHeight: true }],
      ])}`;
    const up = liveChart('cT', tSeries, { unit: '°', suggestedMin: 30, suggestedMax: 85 });
    const draw = () => {
      const s = last();
      if (!s) return;
      const mm = (key, get) => {
        const h = lastHour(key, get);
        return h ? `min ${Math.round(tv(h[0]))}° · max ${Math.round(tv(h[1]))}°` : '';
      };
      const T = (id, html) => [id, hx('temps', id, html)];
      if (!state.dragTile) $('#tiles').innerHTML = ordered('temps', [
        T('cpu', tile('CPU', f0(tv(s.cpu.temp)), TU(), mm('cpu', (r) => r.cpu.temp) || 'Needs setup', tempChip(s.cpu.temp, 'cpu'))),
        T('gpu', tile('GPU core', f0(tv(s.gpu.temp)), TU(), mm('gpu', (r) => r.gpu.temp), tempChip(s.gpu.temp, 'gpu'))),
        hasHot && T('gpu-hot', tile('GPU hot spot', f0(tv(s.gpu.hotspot)), TU(), mm('hot', (r) => r.gpu.hotspot))),
        hasMem && T('gpu-mem', tile('GPU memory', f0(tv(s.gpu.memTemp)), TU(), mm('mem', (r) => r.gpu.memTemp))),
        // (only when the RAM sticks have a sensor: just the number, no chart)
        hasRam && T('ram', tile('RAM', f0(tv(s.ram.temp)), TU(), mm('ram', (r) => r.ram?.temp))),
      ].filter(Boolean));
      const mbt = $('#mbt');
      if (!mbt) return;
      const names = s.board.temps.map((t) => t.name).filter((n) => !hiddenList('temps').includes('mb:' + n));
      mbt.innerHTML = names.length
        ? `<table><tr><th>Sensor</th><th>Now</th><th>Min</th><th>Max</th></tr>${names
            .map((n) => {
              const h = lastHour('mb:' + n, (r) => r.board.temps.find((t) => t.name === n)?.v) || [];
              return hx('temps', 'mb:' + n, `<tr class="mb-row"><td>${esc(n)}</td><td>${f0(tv(s.board.temps.find((t) => t.name === n)?.v))} ${TU()}</td><td>${f0(tv(h[0]))} ${TU()}</td><td>${f0(tv(h[1]))} ${TU()}</td></tr>`);
            })
            .join('')}</table>`
        : '<div class="empty">No motherboard sensors yet. See Setup.</div>';
    };
    draw();
    bindRange();
    onTick = () => {
      draw();
      up && up();
    };
  };

  pages.usage = () => {
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Usage</h1><p>How hard the CPU, GPU and memory are working.</p></div><div class="grow"></div>${hiddenBar('usage')}</div>
      <div class="tiles" id="tiles"></div>
      ${chartsArea('usage', [
        ['c-use', card('Usage', '%', 'cU', [{ label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }, { label: 'RAM', color: S[2] }], true), { w: 'full', h: 'l' }],
        ['c-pow', card('Power', 'Watts — whole PC ≈ (estimated), CPU and GPU measured', 'cP', [{ label: 'Whole PC ≈', color: S[2] }, { label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }]), { w: 'half', h: 'm' }],
        ['c-clock', card('Clock speed', 'MHz (CPU = fastest core)', 'cC', [{ label: 'CPU', color: S[0] }, { label: 'GPU', color: S[1] }]), { w: 'half', h: 'm' }],
      ])}`;
    const ups = [
      liveChart('cU', [{ label: 'CPU', color: S[0], get: (r) => r.cpu.load }, { label: 'GPU', color: S[1], get: (r) => r.gpu.load }, { label: 'RAM', color: S[2], get: (r) => r.ram.load }], { unit: '%', min: 0, max: 100 }),
      liveChart('cP', [{ label: 'Whole PC ≈', color: S[2], get: systemW }, { label: 'CPU', color: S[0], get: (r) => r.cpu.power }, { label: 'GPU', color: S[1], get: (r) => r.gpu.power }], { unit: ' W', suggestedMin: 0 }),
      liveChart('cC', [{ label: 'CPU', color: S[0], get: (r) => r.cpu.clock }, { label: 'GPU', color: S[1], get: (r) => r.gpu.clock }], { unit: '', suggestedMin: 0 }),
    ];
    const draw = () => {
      const s = last();
      if (!s) return;
      if (state.dragTile) return; // don't redraw while you drag a box
      const T = (id, html) => [id, hx('usage', id, html)];
      $('#tiles').innerHTML = ordered('usage', [
        T('u-cpu', tile('CPU usage', f0(s.cpu.load), '%', esc(s.cpu.name || ''))),
        T('u-gpu', tile('GPU usage', f0(s.gpu.load), '%', esc(s.gpu.name || ''))),
        T('u-ram', tile('RAM used', f1(s.ram.used), 'GB', `of ${f0(s.ram.total)} GB · ${f0(s.ram.load)}%`)),
        T('u-vram', tile('VRAM used', s.gpu.vramUsed != null ? f1(s.gpu.vramUsed / 1024) : '--', 'GB', s.gpu.vramTotal ? `of ${f0(s.gpu.vramTotal / 1024)} GB` : '')),
        T('u-power', tile('Power usage', f0(systemW(s)), 'W', powerSub(s))),
        T('u-cpupow', tile('CPU power', f0(s.cpu.power), 'W', '')),
        T('u-gpupow', tile('GPU power', f0(s.gpu.power), 'W', '')),
      ]);
    };
    draw();
    bindRange();
    onTick = () => {
      draw();
      ups.forEach((u) => u && u());
    };
  };

  // Shown with the Bottleneck charts (FPS page and sessions): a big dip doesn't always mean a problem
  const BOUND_NOTE = 'Where the graphics card\'s use suddenly drops a lot, you were most likely in a <b>menu</b>, a <b>loading screen</b> or out of the game (Alt+Tab) at that moment — menus often limit the FPS and need little from the card. That is normal.';

  // what limits the FPS right now (the last 5 seconds, so it doesn't flicker every second) — Bottleneck page
  function liveBound() {
    const recent = state.history.slice(-5).map((r) => r.fps).filter((f) => f && f.bound);
    if (!recent.length) return null;
    const a = (k) => Math.round(recent.reduce((s, f) => s + (f[k] || 0), 0) / recent.length);
    const gpu = a('gpuBusy'), cpu = a('cpuBusy');
    // colour: how much of the last 30 seconds the processor was the limit
    const last30 = state.history.slice(-30).map((r) => r.fps).filter((f) => f && f.bound);
    const cpuShare = last30.length >= 5 ? Math.round((last30.filter((f) => f.bound === 'cpu').length / last30.length) * 100) : null;
    // the most common result of the last 5 seconds (already checked against the FPS limit, V-Sync and the screen)
    const n = (k) => recent.filter((f) => f.bound === k).length;
    const main = BOUND_KEYS.slice().sort((x, y) => n(y) - n(x))[0];
    return { main, gpu, cpu, why: recent.filter((f) => f.bound === main).pop()?.boundWhy || null, chip: boundChip(cpuShare) };
  }
  function liveBoundTile(s) {
    const b = liveBound();
    if (!b) return tile('Bottleneck now', '--', '', s?.fps ? 'Not measured for this game' : 'No game running');
    if (b.main === 'gpu') return tile('Bottleneck now', 'GPU', `${b.gpu}%`, `GPU-bound · CPU ${b.cpu}%`, b.chip);
    if (b.main === 'cpu') return tile('Bottleneck now', 'CPU', `${b.cpu}%`, `CPU-bound · GPU ${b.gpu}%`, b.chip);
    if (b.main === 'fast') return tile('Bottleneck now', 'CPU', `${b.cpu}%`, `${b.why ? b.why.charAt(0).toUpperCase() + b.why.slice(1) : 'Faster than your screen'} — no real loss`, b.chip);
    return tile('Bottleneck now', 'Limit', '', `${b.why || 'FPS limit / V-Sync'} · GPU ${b.gpu}% · CPU ${b.cpu}%`, b.chip);
  }
  // Games where the processor being the limit is NORMAL — esports at very high FPS, simulators, strategy and big
  // online worlds. They are left out of "Bottleneck overall" and the upgrade advice (each one can be switched back on).
  const EXPECTED_BOUND = /rocket league|counter-strike|\bcs2\b|valorant|league of legends|dota|overwatch|minecraft|flight simulator|cities|civilization|total war|\banno\b|factorio|stellaris|hearts of iron|europa universalis|crusader kings|victoria \d|escape from tarkov|star citizen|world of warcraft|\brust\b|dayz|arma|path of exile|\bosu/i;
  // Include is kept per resolution ("Fortnite@1080", "Fortnite@1440"…): switching a game off at 1080p doesn't change
  // 1440p. (An older switch saved without a resolution still counts as the starting value for every resolution.)
  const boundCounted = (game, res) => {
    const bc = state.settings.boundCount || {};
    const v = res && bc[`${game}@${res}`] != null ? bc[`${game}@${res}`] : bc[game];
    return v != null ? v : !EXPECTED_BOUND.test(game || '');
  };
  // Overall: first each game (its sessions together, by how long they measured), then every COUNTED game counts the
  // SAME — so one game you played for hours doesn't decide it alone
  function boundByGame(list, res) {
    const games = new Map();
    for (const x of list) {
      const b = x.summary?.bottleneck;
      if (!b || !(b.seconds > 0)) continue;
      const g = x.game || x.summary?.game || 'Other';
      if (!games.has(g)) games.set(g, { game: g, secs: 0, sessions: 0, sum: { gpu: 0, cpu: 0, limit: 0, fast: 0 }, whys: {} });
      const e = games.get(g);
      e.secs += b.seconds; e.sessions++;
      for (const k of BOUND_KEYS) e.sum[k] += (b[k] || 0) * b.seconds;
      if (b.why) e.whys[b.why] = (e.whys[b.why] || 0) + b.seconds;
    }
    const per = [...games.values()].map((e) => {
      const r = { game: e.game, sessions: e.sessions, secs: e.secs, counted: boundCounted(e.game, res), why: Object.keys(e.whys).sort((a, b) => e.whys[b] - e.whys[a])[0] || null };
      for (const k of BOUND_KEYS) r[k] = Math.round(e.sum[k] / e.secs);
      r.main = BOUND_KEYS.slice().sort((x, y) => r[y] - r[x])[0];
      return r;
    }).sort((a, b) => b.secs - a.secs);
    const use = per.filter((r) => r.counted);
    const out = { per, games: use.length, left: per.length - use.length, sessions: use.reduce((a, r) => a + r.sessions, 0) };
    if (!use.length) return { ...out, none: true };
    for (const k of BOUND_KEYS) out[k] = Math.round(use.reduce((a, r) => a + r[k], 0) / use.length);
    out.main = BOUND_KEYS.slice().sort((x, y) => out[y] - out[x])[0];
    return out;
  }
  // Bottleneck overall = the same answer as the chosen resolution's row in "Balance by resolution" (j: its verdict, which part
  // and how much it holds you back). Good = balanced, or the games reach your FPS · OK = one part costs you under 25% · else its name.
  function overallBoundTile(b, resLabel, j) {
    const lbl = `Bottleneck overall${resLabel ? ' · ' + resLabel : ''}`;
    if (!j.games) return tile(lbl, '--', '', b.left ? `All ${b.left} game${b.left > 1 ? 's' : ''} at ${resLabel} ${b.left > 1 ? 'are' : 'is'} left out (Include)` : 'Record a session to see it');
    const from = `${j.games} game${j.games > 1 ? 's' : ''}${j.src === 'Measured' ? '' : j.src === 'Partly measured' ? ', partly worked out' : ', worked out from your sessions'}`;
    if (j.v === 'limit') return tile(lbl, 'Good', '', `Your games reach ${j.goal} · ${from}`, '<span class="status-chip good" title="Nothing holds you back">✓</span>');
    if (j.v === 'balanced') return tile(lbl, 'Good', '', `The two parts are balanced · ${from}`, '<span class="status-chip good" title="No part really holds the other back">✓</span>');
    const name = j.part === 'cpu' ? 'processor' : 'graphics card', ok = j.pct < 25;
    return tile(lbl, ok ? 'OK' : j.part === 'cpu' ? 'CPU-bound' : 'GPU-bound', '', `The ${name} holds you back ${j.held || 'a little'} · ${from}`,
      ok || j.part === 'gpu' ? `<span class="status-chip warning" title="${ok ? `The ${name} holds you back a little` : 'The graphics card is the limit: normal at high resolutions and settings'}">●</span>`
        : '<span class="status-chip critical" title="The processor holds you back">▲</span>', ok ? '' : 'txt'); // (txt: a bit smaller, so the mark fits next to it)
  }

  pages.fps = () => {
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>FPS</h1><p>Frames per second of the game in the foreground (measured with Intel PresentMon). What limits them: the Bottleneck page.</p></div><div class="grow"></div>${hiddenBar('fps')}</div>
      <div id="fpsNote"></div>
      <div class="tiles fps-tiles one-row" id="tiles"></div>
      ${chartsArea('fps', [
        ['c-fps-main', card('FPS', 'Average each second, and the 1% low (the slowest frames)', 'cF', [{ label: 'FPS', color: S[0] }, { label: '1% low', color: S[1], dash: true }], true), { w: 'full', h: 'l' }],
        ['c-ft', card('Frame time', 'Milliseconds per frame — lower is smoother, spikes are stutters', 'cFt', [{ label: 'Average', color: S[0] }, { label: 'Worst frame', color: S[1] }]), { w: 'full', h: 'm' }],
      ])}`;
    const ups = [
      liveChart('cF', [{ label: 'FPS', color: S[0], get: (r) => r.fps?.fps }, { label: '1% low', color: S[1], dash: true, get: (r) => r.fps?.low1 }], { suggestedMin: 0, suggestedMax: 120 }),
      liveChart('cFt', [{ label: 'Average', color: S[0], get: (r) => r.fps?.frametime }, { label: 'Worst frame', color: S[1], get: (r) => r.fps?.maxFrametime }], { unit: ' ms', suggestedMin: 0 }),
    ];
    const draw = () => {
      const s = last();
      const st = state.status;
      $('#fpsNote').innerHTML = st && !st.admin && !st.wait?.base
        ? `<div class="banner"><div><b>FPS needs administrator rights.</b> Windows only lets programs that run as administrator see the frames of other apps.</div><button class="btn" data-admin>Restart as administrator</button></div>`
        : fpsBroken() ? `<div class="banner"><div><b>FPS can't be measured.</b> ${fpsBroken()}</div><button class="btn" data-ext="${PM_PAGE}">Open download page</button></div>`
        : !s?.fps ? '<div class="banner"><div><b>No game detected.</b> Start a game and click into it — the FPS of the window in front is shown. Tip: use <b>Borderless / Windowed fullscreen</b> so the overlay can show on top.</div></div>' : '';
      if (!s) return;
      const avg = lastHour('fps', (r) => r.fps?.fps);
      const T = (id, html) => [id, hx('fps', id, html)];
      if (!state.dragTile) $('#tiles').innerHTML = ordered('fps', [
        T('fps-now', tile('FPS now', s.fps ? s.fps.fps : '--', '', s.fps ? esc(s.fps.app) : '—', '', 'big')),
        T('fps-low', tile('1% low', s.fps?.low1 ?? '--', '', 'Last few seconds')),
        T('fps-ft', tile('Frame time', s.fps ? f1(s.fps.frametime) : '--', 'ms', s.fps ? `Worst ${f1(s.fps.maxFrametime)} ms` : '')),
        T('fps-avg', tile('Average', avg ? Math.round(avg[2]) : '--', '', 'Last hour')),
      ]);
    };
    draw();
    bindRange();
    onTick = () => {
      draw();
      ups.forEach((u) => u && u());
    };
  };

  // ---------------- fans
  // Case types (settings.caseType) and how many fans fit on each side
  const CASE_TYPES = {
    standard: { short: 'Mid Tower', name: 'SFF / Mini-ITX – Mid Tower', max: { front: 3, top: 3, rear: 1, bottom: 3, side: 0 } },
    fishbowl: { short: 'Fishbowl', name: 'Mid Tower fishbowl', hint: 'glass front, fans on the side — e.g. Corsair 3500X', max: { front: 0, top: 3, rear: 1, bottom: 3, side: 3 } },
    tower: { short: 'Full Tower', name: 'Full / Super Tower', max: { front: 4, top: 4, rear: 2, bottom: 3, side: 3 } },
  };
  const caseType = () => (CASE_TYPES[state.settings.caseType] ? state.settings.caseType : 'standard');
  const caseMax = () => CASE_TYPES[caseType()].max;
  const ALL_POS = ['front', 'top', 'rear', 'bottom', 'side'];
  const casePos = () => ALL_POS.filter((p) => caseMax()[p] > 0);
  const POS_NAME = { front: 'Front', top: 'Top', rear: 'Rear', bottom: 'Bottom', side: 'Side' };
  const NO_FANS = { front: 0, top: 0, rear: 0, bottom: 0, side: 0 };
  // Side view of the case: the FRONT is on the right, the back (rear) on the left, like looking through the glass panel.
  // Side-panel fans (fishbowl / big towers) face you: they sit INSIDE the case, between the motherboard and the front.
  // A fishbowl has no front fans, so its front is only a thin glass strip (the drawing gets narrower).
  function caseGeom() {
    const t = caseType();
    if (t === 'fishbowl') return { sideX: 440, stripX: 494, stripW: 26, glass: true, bodyW: 512, vbW: 524 };
    if (t === 'tower') return { sideX: 440, frontX: 622, stripX: 576, stripW: 92, bodyW: 662, vbW: 674 };
    return { frontX: 530, stripX: 486, stripW: 92, bodyW: 572, vbW: 584 };
  }
  function slotXY() {
    const m = caseMax(), G = caseGeom();
    const col = (x, n, y0, y1) => (n === 1 ? [[x, (y0 + y1) / 2]] : Array.from({ length: n }, (_, i) => [x, Math.round(y0 + (i * (y1 - y0)) / (n - 1))]));
    const row = (y, n, x0, x1) => (n === 1 ? [[(x0 + x1) / 2, y]] : Array.from({ length: n }, (_, i) => [Math.round(x0 + (i * (x1 - x0)) / (n - 1)), y]));
    return {
      front: m.front ? (m.front > 3 ? col(G.frontX, m.front, 100, 340) : col(G.frontX, m.front, 130, 310)) : [],
      top: m.top ? (m.top > 3 ? row(62, m.top, 152, 362) : row(62, m.top, 160, 340)) : [],
      rear: m.rear > 1 ? [[68, 120], [68, 240]] : m.rear ? [[68, 150]] : [],
      bottom: m.bottom ? row(378, m.bottom, 160, 340) : [],
      side: m.side ? col(G.sideX, m.side, 142, 352) : [],
    };
  }
  const AIR = { intake: '#6da7ec', exhaust: '#ec835a' };
  const spinDur = (rpm) => (rpm > 0 ? Math.max(0.22, Math.min(4, 650 / rpm)) : 0);
  const caseDir = () => ({ front: 'intake', top: 'exhaust', rear: 'exhaust', bottom: 'intake', side: 'intake', ...(state.settings.caseDir || {}) });

  function fanIcon(x, y, r, rpm, active) {
    const blades = [];
    for (let i = 0; i < 7; i++)
      blades.push(`<path transform="rotate(${(360 / 7) * i})" d="M -1.6 -${r * 0.3} Q 0 -${r * 0.78} ${r * 0.52} -${r * 0.74} Q ${r * 0.28} -${r * 0.45} ${r * 0.2} -${r * 0.24} Z"/>`);
    const d = spinDur(rpm);
    return `<g transform="translate(${x} ${y})" class="case-fan ${active ? '' : 'off'}">
      <rect x="-${r + 5}" y="-${r + 5}" width="${2 * r + 10}" height="${2 * r + 10}" rx="7" class="cf-frame"/>
      <circle r="${r}" class="cf-ring"/>
      <g class="cf-rotor" style="${d ? `animation-duration:${d}s` : 'animation-play-state:paused'}">${blades.join('')}</g>
      <circle r="${r * 0.24}" class="cf-hub"/></g>`;
  }

  // Arrow outside the case wall: shows if the fan pulls air in (intake) or pushes it out (exhaust)
  // A small round badge in the fan's corner (inside the case) with an arrow: which way the air goes
  function airArrow(p, x, y, dir) {
    const inward = dir === 'intake';
    // direction of the air: into the case or out of it, depending on the side
    const v = { front: [inward ? -1 : 1, 0], side: [inward ? -1 : 1, 0], rear: [inward ? 1 : -1, 0], top: [0, inward ? 1 : -1], bottom: [0, inward ? -1 : 1] }[p];
    const cx = x + 23, cy = y - 23;
    const x1 = cx - v[0] * 5, y1 = cy - v[1] * 5, x2 = cx + v[0] * 5, y2 = cy + v[1] * 5;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const h = (a) => `${x2 - 4.5 * Math.cos(ang + a)},${y2 - 4.5 * Math.sin(ang + a)}`;
    return `<g><title>${inward ? 'Intake — pulls air in' : 'Exhaust — pushes air out'}</title><circle cx="${cx}" cy="${cy}" r="9" fill="${AIR[dir]}"/>
      <g stroke="#0b0b0c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><polyline points="${h(0.7)} ${x2},${y2} ${h(-0.7)}"/></g></g>`;
  }

  // The AIO pump sits in the centre of the case, on the CPU.
  // settings.casePump = a fan header key, 'icue' (a pump the motherboard can't read, e.g. Corsair iCUE LINK) or '' (none)
  const rawPump = () => state.settings.casePump ?? Object.keys(state.settings.fanKinds || {}).find((k) => state.settings.fanKinds[k] === 'pump') ?? '';
  // CPU cooler type: 'air' (a fan on a heatsink) or 'aio' (liquid: pump on the CPU, fans on a radiator). '' = not chosen yet.
  const coolerType = () => state.settings.cooler || (rawPump() ? 'aio' : guessCooler());
  // Not chosen yet? Guess from the "CPU Fan" header: an AIO pump spins fast (~2000+ RPM) on little power,
  // and its speed stays the same when the BIOS changes the power. A heatsink fan does neither.
  function guessCooler() {
    const cpu = liveFans().find((f) => f.src === 'board' && /cpu fan/i.test(f.name));
    if (!cpu) return '';
    const rows = state.history.map((r) => fanOf(r, cpu.key)).filter((x) => x && x.rpm > 0);
    if (!rows.length) return 'air';
    const rpms = rows.map((x) => x.rpm), pcts = rows.map((x) => x.pct).filter((x) => x != null);
    const avg = rpms.reduce((a, b) => a + b, 0) / rpms.length;
    const steady = (Math.max(...rpms) - Math.min(...rpms)) / avg < 0.05;
    const pctMoved = pcts.length ? Math.max(...pcts) - Math.min(...pcts) >= 5 : false;
    const fastOnLowPower = avg >= 1800 && pcts.length && pcts[pcts.length - 1] <= 75;
    return (steady && pctMoved) || fastOnLowPower ? 'aio' : 'air';
  }
  // (automatic = the CPU Fan header, where AIO pumps report their speed)
  const pumpKey = () => FanNames.pumpKey({ ...state.settings, cooler: coolerType() }, liveFans().filter((f) => f.src === 'board').map((f) => ({ key: f.key, name: f.raw })), state.status?.static?.board);
  // Air cooler: which header drives the cooler's fan (default: the "CPU Fan" header)
  const coolerFanKey = () =>
    coolerType() !== 'air' ? '' : state.settings.coolerFan ?? (liveFans().find((f) => f.src === 'board' && /cpu fan/i.test(f.name))?.key || '');
  // Fans/pumps that sit on the CPU are drawn in the centre, not on a side of the case
  const isPump = (key) => !!key && (pumpKey() === key || coolerFanKey() === key);

  // Fans on the Corsair iCUE LINK hub (e.g. the AIO radiator fans). iCUE controls them and doesn't share
  // their speed with other apps, so they are drawn without RPM. By default: 3 on top (where the radiator usually is).
  const ICUE_KEY = 'virtual:icue';
  const icueFan = () => ({ key: ICUE_KEY, raw: 'Corsair iCUE LINK hub', name: state.settings.fanNames?.[ICUE_KEY] || 'iCUE fans', src: 'board', virtual: true, maxRpm: 0, minRpm: Infinity, any: true });
  const icueCfg = () => state.settings.caseFans?.[ICUE_KEY] || (coolerType() === 'aio' ? { top: 3 } : {});
  const ICUE_INFO = 'These fans are plugged into the Corsair iCUE LINK hub. iCUE controls them and does not share their speed with other apps, so SysPulse cannot read their RPM. You can see it in iCUE.';
  const approxRpm = (rpm) => (rpm == null ? '--' : `≈ ${Math.round(rpm / 50) * 50} RPM`);
  const approxNum = (rpm) => (rpm == null ? '--' : `≈ ${Math.round(rpm / 50) * 50}`); // (the "RPM" goes on its own line)

  function caseSvg(fans, s, colorOf) {
    const cfg = { ...(state.settings.caseFans || {}), [ICUE_KEY]: icueCfg() };
    const pk = pumpKey();
    const ck = coolerFanKey();
    const ckRpm = ck ? fanOf(s, ck)?.rpm || 0 : 0;
    fans = [...fans.filter((f) => !isPump(f.key)), icueFan()];
    const dirs = caseDir();
    const MAX = caseMax(), XY = slotXY(), POS = casePos();
    const slots = { front: [], top: [], rear: [], bottom: [], side: [] };
    for (const f of fans) {
      const c = cfg[f.key];
      if (!c) continue;
      for (const p of POS) for (let i = 0; i < (c[p] || 0); i++) if (slots[p].length < MAX[p]) slots[p].push(f);
    }
    const parts = [];
    for (const p of POS) {
      XY[p].forEach(([x, y], i) => {
        const f = slots[p][i];
        if (!f) {
          parts.push(`<g transform="translate(${x} ${y})"><circle r="28" class="cf-empty"/><text class="cf-plus" y="5" text-anchor="middle">+</text></g>`);
          return;
        }
        const rpm = f.virtual ? 900 : fanOf(s, f.key)?.rpm || 0; // iCUE fans: unknown speed, drawn spinning
        parts.push(`<g>${f.virtual ? `<title>${esc(ICUE_INFO)}</title>` : ''}${fanIcon(x, y, 28, rpm, rpm > 0)}</g>`);
        parts.push(`<rect x="${x - 26}" y="${y + 37}" width="52" height="4" rx="2" fill="${colorOf(f)}"/>`); // colour stripe = which header
        parts.push(airArrow(p, x, y, dirs[p]));
        // (side fans are stacked closer, so their two label lines sit tighter)
        const lbl = { front: [x - 44, y - 3, 'end'], top: [x, y + 56, 'middle'], rear: [x, y + 56, 'middle'], bottom: [x, y - 50, 'middle'], side: [x, y + 53, 'middle'] }[p];
        const gap = p === 'side' ? 11 : 14;
        parts.push(`<text class="cf-name" x="${lbl[0]}" y="${lbl[1]}" text-anchor="${lbl[2]}">${esc(f.name)}</text>` + (f.virtual
          ? `<text class="cf-rpm cf-icue" x="${lbl[0]}" y="${lbl[1] + gap}" text-anchor="${lbl[2]}"><title>${esc(ICUE_INFO)}</title>by iCUE ⓘ</text>`
          : `<text class="cf-rpm" data-rpm="${esc(f.key)}" x="${lbl[0]}" y="${lbl[1] + gap}" text-anchor="${lbl[2]}">${rpm} RPM</text>`));
      });
    }
    const gpuFans = s ? s.gpu.fans.map((g) => g.rpm) : [];
    const G = caseGeom();
    const sx = G.stripX + G.stripW / 2;
    return `<svg viewBox="8 8 ${G.vbW} 424" class="case-svg" role="img" aria-label="PC case with fans, front on the right">
      <rect x="14" y="14" width="${G.bodyW}" height="412" rx="18" class="case-body"/>
      <rect x="${G.stripX}" y="22" width="${G.stripW}" height="396" rx="10" class="case-front"/>
      ${G.glass ? `<text x="${sx}" y="220" text-anchor="middle" class="case-lbl" transform="rotate(90 ${sx} 220)">FRONT · GLASS</text>`
        : `<text x="${sx}" y="46" text-anchor="middle" class="case-lbl">FRONT</text>`}
      <text x="68" y="${MAX.rear > 1 ? 330 : 236}" text-anchor="middle" class="case-lbl">REAR</text>
      ${G.sideX ? `<rect x="${G.sideX - 42}" y="86" width="84" height="334" rx="12" class="case-side"/>
        <text x="${G.sideX}" y="101" text-anchor="middle" class="case-unit">SIDE PANEL</text>` : ''}
      <text x="${MAX.top > 3 ? 108 : 118}" y="66" text-anchor="end" class="case-lbl">TOP</text>
      <text x="118" y="382" text-anchor="end" class="case-lbl">BOTTOM</text>
      <rect x="116" y="138" width="240" height="160" rx="6" class="case-mb"/>
      <rect x="146" y="150" width="76" height="62" rx="8" class="case-cpu"/>
      <text x="184" y="174" text-anchor="middle" class="case-chip">CPU</text>
      <text x="184" y="196" text-anchor="middle" class="case-val" id="caseCpu">${f0(tv(s?.cpu.temp))}${TU()}</text>
      ${pk ? `<rect x="232" y="150" width="114" height="62" rx="8" class="case-cpu"/>
        <circle cx="255" cy="181" r="15" class="pump-cap"/>
        <g class="pump-spin"><circle cx="255" cy="181" r="9" class="pump-ring"/><path d="M255 172 L258 181 L255 190 L252 181 Z" class="pump-blade"/></g>
        <text x="278" y="170" class="case-chip">PUMP</text>
        <text x="278" y="189" class="case-val" ${pk === 'icue' ? '' : `data-pump="${esc(pk)}"`}>${pk === 'icue' ? 'iCUE' : (fanOf(s, pk)?.rpm ?? '--')}</text>
        <text x="278" y="203" class="case-unit">${pk === 'icue' ? 'speed hidden' : 'RPM'}</text>` : ''}
      ${coolerType() === 'air' ? `<rect x="232" y="150" width="114" height="62" rx="8" class="case-cpu"/>
        ${fanIcon(255, 181, 17, ckRpm, ckRpm > 0)}
        <text x="282" y="170" class="case-chip">COOLER</text>
        <text x="282" y="189" class="case-val" ${ck ? `data-rpmnum="${esc(ck)}"` : ''}>${ck ? ckRpm : '--'}</text>
        <text x="282" y="203" class="case-unit">RPM</text>` : ''}
      <rect x="126" y="244" width="220" height="38" rx="6" class="case-gpu"/>
      <text x="140" y="268" class="case-chip">GPU</text>
      <text x="334" y="268" text-anchor="end" class="case-val" id="caseGpu">${f0(tv(s?.gpu.temp))}${TU()} · ${gpuFans.length ? Math.max(...gpuFans) + ' RPM' : '--'}</text>
      ${parts.join('')}
    </svg>
    <div class="legend" style="justify-content:center"><span><i style="background:${AIR.intake}"></i>Intake — pulls air in</span><span><i style="background:${AIR.exhaust}"></i>Exhaust — pushes air out</span><span class="hint" style="color:var(--muted)">The coloured line under each fan = its header (same colour as in the charts)</span></div>
    ${slots.top.concat(slots.front, slots.rear, slots.bottom, slots.side).some((f) => f.virtual) ? `<div class="icue-note"><b>ⓘ iCUE fans</b> — ${esc(ICUE_INFO)}</div>` : ''}`;
  }

  // Desktop or laptop: your choice in Fans (settings.pcType), otherwise what Windows says (battery-powered chassis)
  const isLaptop = () => (state.settings.pcType ? state.settings.pcType === 'laptop' : !!state.status?.static?.laptop);

  pages.fans = () => {
    const st = state.status?.static || {};
    let editing = !!state.caseEdit;
    // Motherboard headers that never spun (empty headers) are not shown at all. GPU fans always show (they stop on purpose when cool).
    // The header chosen as the AIO pump is called "AIO pump" (unless you gave it your own name)
    const all = () => {
      const pk = pumpKey();
      return liveFans()
        .filter((f) => f.any && (f.src === 'gpu' || f.maxRpm > 0))
        .map((f) => (f.key === pk && !state.settings.fanNames?.[f.key] ? { ...f, name: 'AIO pump' } : f));
    };
    let fans = all();
    const conn = fans.filter((f) => f.maxRpm > 0);
    const colorOf = (f) => (conn.includes(f) || conn.some((c) => c.key === f.key) ? S[conn.findIndex((c) => c.key === f.key) % 8] : '#55554f');
    const rpmSeries = conn.map((f) => ({ label: f.name, color: colorOf(f) }));
    const T = (id, html) => [id, hx('fans', id, html)];
    // Laptop: no case to place fans in — the laptop controls its own fans
    const laptop = isLaptop();
    const pcName = [st.pcMaker, st.pcModel].filter((x) => x && !/to be filled|system product|default string/i.test(x)).join(' ');
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Fans</h1><p>Every fan in your PC: how fast it spins now and how much power the BIOS gives it.</p></div><div class="grow"></div>
        <div class="cooler-pick"><span class="range-l">This PC is a</span><div class="seg" id="pcTypeSeg">
          <button data-pctype="desktop" class="${!laptop ? 'on' : ''}">Desktop</button>
          <button data-pctype="laptop" class="${laptop ? 'on' : ''}">Laptop</button></div>
          ${!state.settings.pcType ? '<span class="fd">found automatically</span>' : ''}</div>
        ${hiddenBar('fans')}</div>
      ${setupBanner()}
      <div class="tiles" id="tiles">${ordered('fans', [
        T('fan-board', laptop
          ? tile('Laptop', '', '', esc(pcName || st.board || '—'))
          : tile('Motherboard', '', '', esc((st.board || '—').replace('Micro-Star International Co., Ltd.', 'MSI')))),
        T('fan-bios', tile('BIOS version', esc(st.bios || '--'), '', st.biosDate ? `Released ${esc(st.biosDate)}` : '')),
        T('fan-ctrl', tile('Fan control', '<span id="ctrlMode">--</span>', '', 'Who decides the fan speed')),
      ])}</div>
      ${chartsArea('fans', [
        laptop ? ['c-laptop', `<div class="card"><h2>Laptop fans</h2>
          <div class="sub">On a laptop there is no case to place fans in: the laptop's own chip (the "EC") controls its fans by itself.
          Most laptops don't share their fan speeds with Windows apps, so they may be missing below — that is normal, not a problem with your laptop.
          Temperatures, usage, power and FPS still work. The graphics card fan is shown if the laptop reports it.</div></div>`, { w: 'full', fixedHeight: true }] : null,
        laptop ? null : ['c-case', `<div class="card case-card">
        <div class="page-head" style="margin-bottom:6px"><div><h2>My PC</h2><div class="sub hint">Choose your case type, then put each fan where it is (seen from the side, front on the right): ${(() => { const m = caseMax(); return casePos().map((p) => `${m[p]} ${p === 'side' ? 'on the side panel' : POS_NAME[p].toLowerCase()}`).join(', '); })()}.</div></div>
        </div>
        <div class="case-picks">
            <div><span class="range-l">Case</span><div class="seg" id="caseTypeSeg">${Object.entries(CASE_TYPES).map(([id, t]) =>
              `<button data-casetype="${id}" class="${caseType() === id ? 'on' : ''}" title="${esc(t.name + (t.hint ? ' — ' + t.hint : ''))}">${esc(t.short)}</button>`).join('')}</div></div>
            <div><span class="range-l">CPU cooler${!state.settings.cooler && coolerType() ? ' <span class="fd">· found automatically</span>' : ''}</span><div class="seg" id="coolerSeg">
              <button data-cooler="air" class="${coolerType() === 'air' ? 'on' : ''}" title="A fan on a heatsink">Air</button>
              <button data-cooler="aio" class="${coolerType() === 'aio' ? 'on' : ''}" title="AIO: a pump on the processor, fans on a radiator">Liquid (pump)</button></div></div>
            <button class="btn ${editing ? 'primary' : ''}" id="caseEdit">${editing ? 'Done' : 'Place fans'}</button>
          </div>
        <div class="case-wrap ${editing ? 'editing' : ''} ${state.settings.fanAnimations === false ? 'no-anim' : ''}">
          <div id="caseBox"></div>
          <div class="case-info">
            <div id="caseList" ${editing ? 'hidden' : ''}></div>
            <div id="caseEditor" ${editing ? '' : 'hidden'}></div>
          </div>
        </div>
      </div>`, { w: 'full', fixedHeight: true }],
        ['c-curve', `<div class="card"><h2>Fan speed % by temperature</h2>
          <div class="sub hint">Fan power (%) at each temperature, learned from the BIOS.</div>
          <div id="curveLegend"></div><div class="chart"><canvas id="cCurve"></canvas></div></div>`, { w: 'half', h: 'm' }],
        ['c-rpm', conn.length
          ? card('Live fan speed', 'RPM of every fan that spins, right now', 'cRpm', rpmSeries)
          : '<div class="card"><h2>Live fan speed</h2><div class="empty">No spinning fans found yet.</div></div>', { w: 'half', h: 'm', fixedHeight: !conn.length }],
        ['c-fantable', '<div class="card"><h2>Fans right now</h2><div class="sub hint">Duty = how much power the BIOS / GPU gives the fan (0–100%). RPM = how fast it actually spins.</div><div id="fanTable"></div></div>', { w: 'full', fixedHeight: true }],
      ].filter(Boolean))}`;

    // ---- case drawing + editor (skipped when you hid the "My PC" card)
    const drawCase = () => {
      if ($('#caseBox')) $('#caseBox').innerHTML = caseSvg(fans.filter((f) => f.src === 'board'), last(), colorOf);
      drawList();
    };
    // Next to the drawing: where each fan is and how fast it spins (one row per header, like the coloured lines)
    function drawList() {
      const box = $('#caseList'), s = last();
      if (!box || editing || state.dragRow || state.caseMoving) return; // (not while you drag a row, or while they slide)
      const dirs = caseDir(), MAX = caseMax(), cfg = state.settings.caseFans || {};
      const pk = pumpKey(), ck = coolerFanKey();
      // each row can be dragged onto another one to swap places (the order is saved in settings.rowOrder.fans)
      const row = (id, title, sub, rpm, f) => [id, `<div class="cl-row" data-row="${esc(id)}" title="${esc(sub)}&#10;Drag onto another row to swap places"><b${f ? ` style="--c:${colorOf(f)}" class="cl-c"` : ''}>${esc(title)}</b>${rpm === null
        ? '<div class="cl-v txt">iCUE</div>' : `<div class="cl-v">${rpm ?? '--'}<small>RPM</small></div>`}</div>`];
      const placed = (c) => casePos().map((p) => [p, Math.min(MAX[p], c?.[p] || 0)]).filter(([, n]) => n > 0);
      const where = (at) => at.map(([p, n]) => `${POS_NAME[p]} ${n} fan${n > 1 ? 's' : ''}`).join(' + ');
      const air = (at) => { const d = [...new Set(at.map(([p]) => dirs[p]))]; return d.length > 1 ? 'pulls air in and pushes it out' : d[0] === 'intake' ? 'pulls air in' : 'pushes air out'; };
      const rows = [];
      const onSides = fans.filter((f) => f.src === 'board' && !isPump(f.key)).map((f) => ({ f, at: placed(cfg[f.key]) }));
      const order = (x) => (x.at.length ? ALL_POS.indexOf(x.at[0][0]) : 9);
      const icue = placed(icueCfg());
      if (icue.length) onSides.push({ f: null, at: icue });
      for (const { f, at } of onSides.sort((a, b) => order(a) - order(b))) {
        if (!f) rows.push(row('icue-fans', where(at), `${ICUE_INFO} They ${air(at).replace(/pulls/, 'pull').replace(/pushes/, 'push')}.`, null));
        else if (at.length) rows.push(row(f.key, where(at), `${f.name}, ${air(at)}`, fanOf(s, f.key)?.rpm, f));
        else rows.push(row(f.key, f.name, 'Not placed yet: press Place fans', fanOf(s, f.key)?.rpm, f));
      }
      const byKey = (k) => fans.find((f) => f.key === k);
      if (pk && pk !== 'none') rows.push(row('pump', 'Pump', 'Liquid cooler', pk === 'icue' ? null : fanOf(s, pk)?.rpm, byKey(pk)));
      if (ck) rows.push(row('cooler', 'CPU cooler', 'Its fan, on the processor', fanOf(s, ck)?.rpm, byKey(ck)));
      const g = (s?.gpu.fans || []).map((x) => x.rpm);
      if (g.length) rows.push(row('gpu-card', 'Graphics card', Math.max(...g) > 0 ? 'Its own fans' : "Its own fans, they stop while it's cool", Math.max(...g), fans.find((f) => f.src === 'gpu')));
      const saved = state.settings.rowOrder?.fans || [], pos = ([id], i) => (saved.includes(id) ? saved.indexOf(id) : 1000 + i);
      box.innerHTML = rows.map((r, i) => [pos(r, i), r[1]]).sort((a, b) => a[0] - b[0]).map((r) => r[1]).join('') || '<div class="empty">No fan speeds yet. Motherboard fans need administrator + PawnIO (see Setup).</div>';
    }
    const drawEditor = () => {
      if (!editing || !$('#caseEditor')) return;
      const cfg = { ...(state.settings.caseFans || {}), [ICUE_KEY]: icueCfg() };
      const dirs = caseDir();
      const used = { ...NO_FANS };
      const POS = casePos(), MAX = caseMax();
      // one column per side this case type has (+ the centre column) — the grid adapts to it
      const cols = `--ce-p: ${POS.length}`;
      const board = [...fans.filter((f) => f.src === 'board'), ...(coolerType() === 'aio' ? [icueFan()] : [])];
      // count only fans that are shown (not old / hidden / pump headers)
      for (const k in cfg) if (board.some((f) => f.key === k) && !isPump(k)) for (const p of POS) used[p] += cfg[k][p] || 0;
      // The 5th column = what sits in the centre, on the CPU: the AIO pump, or the air cooler's fan
      const ct = coolerType();
      const centreKey = ct === 'aio' ? pumpKey() : ct === 'air' ? coolerFanKey() : null;
      const centreName = ct === 'aio' ? 'Pump' : 'CPU cooler';
      const top = ct
        ? ''
        : `<div class="ce-pump"><div><div class="fl">Which CPU cooler do you have?</div><div class="fd">Choose Air or Liquid above. Then you can choose which header is your ${'pump / cooler fan'}.</div></div></div>`;
      $('#caseEditor').innerHTML = `
        ${top}
        <div class="ce-h ${POS.length > 4 ? 'tight' : ''}" style="${cols}">${POS.map((p) => `<span>${POS_NAME[p]} <em>${used[p]}/${MAX[p]}</em>
          <button class="dir-btn" data-dir="${p}" style="--c:${AIR[dirs[p]]}" title="Click to switch">${dirs[p] === 'intake' ? '← Intake' : 'Exhaust →'}</button></span>`).join('')}</div>
        ${board.map((f) => {
          const c = cfg[f.key] || {};
          const isCentre = centreKey === f.key || (f.virtual && centreKey === 'icue');
          const def = f.virtual ? 'iCUE fans' : isCentre && ct === 'aio' ? 'AIO pump' : FanNames.defaultName(f.key, f.raw, state.status?.static?.board) || f.raw;
          const lockSides = isCentre && !f.virtual; // a pump / cooler fan is not on a side of the case
          const sub = f.virtual ? 'On the Corsair iCUE LINK hub — speed not readable (controlled by iCUE)' : `Fan #${f.key.split('/').pop() * 1 + 1} · ${f.maxRpm > 0 ? 'now ' + (fanOf(last(), f.key)?.rpm ?? '--') + ' RPM' : 'not spinning'}`;
          const centreCell = !ct ? '' : f.virtual && ct !== 'aio' ? '<span></span>'
            : `<button class="centre-btn ${isCentre ? 'on' : ''}" data-centre="${esc(f.virtual ? 'icue' : f.key)}" title="${isCentre ? 'Click to remove' : `Make this your ${centreName.toLowerCase()}`}">${isCentre ? `✓ ${centreName}` : centreName}</button>`;
          return `<div class="ce-row ${POS.length > 4 ? 'tight' : ''} ${lockSides ? 'centre' : ''}" style="${cols}">
            <div class="ce-n"><i class="ce-sw" style="background:${colorOf(f)}"></i><div style="flex:1"><input class="ce-name" data-key="${esc(f.key)}" value="${esc(state.settings.fanNames?.[f.key] || '')}" placeholder="${esc(def)}">
              <div class="fd">${esc(sub)}</div>
              </div></div>
            ${POS.map((p) => `<div class="stepper"><button data-step="-1" data-key="${esc(f.key)}" data-p="${p}" ${lockSides || (c[p] || 0) === 0 ? 'disabled' : ''}>−</button><b>${lockSides ? '–' : c[p] || 0}</b><button data-step="1" data-key="${esc(f.key)}" data-p="${p}" ${lockSides || used[p] >= MAX[p] ? 'disabled' : ''}>+</button></div>`).join('')}
            ${centreCell}
          </div>`;
        }).join('')}
        <div class="fd" style="margin-top:10px">Tip: one header can drive several fans (with a splitter) — then press + more than once. Intake / Exhaust is set per side of the case: click it to switch. ${ct === 'aio' ? 'Pump: press it on the header your pump is plugged into (with Corsair iCUE LINK the pump is usually on the "CPU Fan" header, or on the hub = "iCUE fans").' : ''}</div>`;
    };
    drawCase();
    drawEditor();
    // Place fans / Done: what is on the right slides out one by one, the drawing glides to its new size,
    // and the other one slides in from the right
    async function switchEdit() {
      if (state.caseMoving) return;
      const go = () => { state.caseEdit = !editing; render(); };
      const card = $('.case-card');
      if (!card || matchMedia('(prefers-reduced-motion: reduce)').matches) return go();
      const parts = (ed) => $$(ed ? '#caseEditor > *' : '#caseList > *');
      const place = (c) => { const r = $('#caseBox').getBoundingClientRect(), p = c.getBoundingClientRect(); return { x: r.left - p.left, y: r.top - p.top, w: r.width, h: p.height }; };
      state.caseMoving = true;
      try {
        await Promise.all(parts(editing).map((el, i) => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }],
          { duration: 150, delay: i * 24, easing: 'ease-in', fill: 'forwards' }).finished));
        if (!card.isConnected) return; // (another page was opened meanwhile)
        const a = place(card);
        state.caseMoving = false;
        go();
        state.caseMoving = true;
        const c = $('.case-card');
        if (!c) return;
        const b = place(c), ease = 'cubic-bezier(.22,.8,.25,1)';
        const box = $('#caseBox');
        box.style.transformOrigin = '0 0';
        box.animate([{ transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.w / b.w})` }, { transform: 'none' }], { duration: 440, easing: ease });
        c.style.overflow = 'hidden';
        c.classList.add('moving');
        const done = [c.animate([{ height: `${a.h}px` }, { height: `${b.h}px` }], { duration: 440, easing: ease }),
          ...parts(!editing).map((el, i) => el.animate([{ opacity: 0, transform: 'translateX(70px)' }, { opacity: 1, transform: 'none' }], { duration: 340, delay: 60 + i * 45, easing: ease, fill: 'backwards' }))];
        await Promise.all(done.map((x) => x.finished));
        c.style.overflow = '';
        c.classList.remove('moving');
      } catch { /* (the page was drawn again in the middle: it is already right) */ } finally { state.caseMoving = false; }
    }
    on($('#page'), 'click', (e) => {
      const ctb = e.target.closest('[data-casetype]');
      if (ctb) return cp.setSettings({ caseType: ctb.dataset.casetype }).then((s) => { state.settings = s; render(); });
      const pt = e.target.closest('[data-pctype]');
      if (pt) return cp.setSettings({ pcType: pt.dataset.pctype }).then((s) => { state.settings = s; render(); });
      if (e.target.closest('#caseEdit')) {
        return switchEdit();
      }
      const cb = e.target.closest('[data-cooler]');
      if (cb) {
        return cp.setSettings({ cooler: cb.dataset.cooler }).then((s) => {
          state.settings = s;
          $$('#coolerSeg button').forEach((x) => x.classList.toggle('on', x === cb));
          drawCase();
          drawEditor();
        });
      }
      // Pump / CPU cooler column: one header at a time; press again to remove
      const cn = e.target.closest('[data-centre]');
      if (cn) {
        const key = cn.dataset.centre;
        const ct = coolerType();
        const current = ct === 'aio' ? pumpKey() : coolerFanKey();
        const off = current === key;
        const patch = ct === 'aio' ? { cooler: 'aio', casePump: off ? 'none' : key } : { cooler: 'air', coolerFan: off ? '' : key };
        if (!off && key !== 'icue') patch.caseFans = { [key]: { ...NO_FANS } }; // it moves to the centre
        return cp.setSettings(patch).then((s) => { state.settings = s; render(); });
      }
      const d = e.target.closest('[data-dir]');
      if (d) {
        const p = d.dataset.dir;
        const nu = caseDir()[p] === 'intake' ? 'exhaust' : 'intake';
        return cp.setSettings({ caseDir: { ...caseDir(), [p]: nu } }).then((s) => { state.settings = s; drawCase(); drawEditor(); });
      }
      const b = e.target.closest('[data-step]');
      if (b) {
        const key = b.dataset.key, p = b.dataset.p;
        const now = key === ICUE_KEY ? icueCfg() : state.settings.caseFans?.[key] || {};
        const cur = now[p] || 0;
        cp.setSettings({ caseFans: { [key]: { ...now, [p]: Math.max(0, cur + Number(b.dataset.step)) } } }).then((s) => {
          state.settings = s;
          drawCase();
          drawEditor();
        });
      }
    });
    on($('#page'), 'change', (e) => {
      if (e.target.id === 'coolerFanSel') {
        const key = e.target.value;
        const patch = { coolerFan: key };
        if (key) patch.caseFans = { [key]: { ...NO_FANS } };
        return cp.setSettings(patch).then((s) => { state.settings = s; drawCase(); drawEditor(); });
      }
      if (e.target.id === 'pumpSel') {
        const key = e.target.value;
        const patch = { casePump: key };
        if (key && key !== 'icue') patch.caseFans = { [key]: { ...NO_FANS } }; // a pump is not on a side of the case
        return cp.setSettings(patch).then((s) => { state.settings = s; drawCase(); drawEditor(); });
      }
      const inp = e.target.closest('.ce-name');
      if (!inp) return;
      cp.setSettings({ fanNames: { [inp.dataset.key]: inp.value.trim() } }).then((s) => {
        state.settings = s;
        render();
      });
    });

    // ---- live RPM chart (only fans that actually spin)
    const upRpm = conn.length && $('#cRpm') ? liveChart('cRpm', conn.map((f) => ({ label: f.name, color: colorOf(f), get: (r) => fanOf(r, f.key)?.rpm })), { unit: '', suggestedMin: 0 }) : null;

    // ---- fan curve (remembered by the app across restarts)
    // Each fan's name also says which temperature it follows
    const curveLabel = (f) => `${f.name} · ${f.src === 'gpu' ? 'GPU' : 'CPU'} temp`;
    // Solid line = what the BIOS really did. Dashed line = estimate for temperatures not reached yet.
    const curveChart = $('#cCurve') && make($('#cCurve'), {
      type: 'scatter', unit: '%', min: 0, max: 100, xUnit: TU(), xTitle: cTxt('Temperature (°C) — CPU for motherboard fans & pump, GPU for GPU fans'), xMax: 95,
      series: [...conn.map((f) => ({ label: curveLabel(f), color: colorOf(f) })), ...conn.map((f) => ({ label: `${curveLabel(f)} (estimated)`, color: colorOf(f), dash: true }))],
    });
    if (curveChart) {
      curveChart.data.datasets.forEach((ds, i) => {
        if (i >= conn.length) { ds.pointRadius = 0; ds.pointHoverRadius = 3; ds.borderWidth = 1.5; ds.tension = 0; }
      });
      charts.push(curveChart);
    }
    if ($('#curveLegend')) $('#curveLegend').innerHTML = legend(conn.map((f) => ({ label: curveLabel(f), color: colorOf(f) }))).replace('</div>', '<span><i class="dash" style="color:var(--ink-2)"></i>Estimated — not reached yet</span></div>') ||
      `<div class="legend"><span><i class="dash" style="color:var(--ink-2)"></i>Estimated — not reached yet</span></div>`;
    // Most BIOS curves reach 100% by about 85 °C, so the estimate climbs at least that fast from the last real point
    function estimate(points) {
      if (!points.length) return [];
      const lastP = points[points.length - 1];
      if (lastP.temp >= 95) return [];
      if (lastP.pct >= 100) return [{ x: lastP.temp, y: 100 }, { x: 95, y: 100 }];
      const tail = points.slice(-4);
      const seen = tail.length > 1 && lastP.temp > tail[0].temp ? (lastP.pct - tail[0].pct) / (lastP.temp - tail[0].temp) : 0;
      const needed = lastP.temp < 85 ? (100 - lastP.pct) / (85 - lastP.temp) : 100;
      const slope = Math.max(seen, needed);
      const out = [{ x: lastP.temp, y: lastP.pct }];
      const full = lastP.temp + (100 - lastP.pct) / slope; // where it reaches 100%
      for (let t = Math.ceil((lastP.temp + 1) / 5) * 5; t <= 95; t += 5) {
        if (t > full && out[out.length - 1].y < 100) out.push({ x: Math.round(full * 10) / 10, y: 100 });
        out.push({ x: t, y: Math.min(100, Math.round(lastP.pct + slope * (t - lastP.temp))) });
      }
      return out;
    }
    const drawCurve = async () => {
      if (!curveChart) return; // hidden
      const pts = await cp.fanCurves();
      conn.forEach((f, i) => {
        const real = pts[f.key] || [];
        curveChart.data.datasets[i].data = real.map((p) => ({ x: p.temp, y: p.pct }));
        curveChart.data.datasets[i + conn.length].data = estimate(real);
      });
      curveChart.update('none');
    };
    drawCurve();

    // ---- table, grouped like MSI Center (CPU cooling / System fans / Graphics card)
    const draw = () => {
      const s = last();
      if (!s) return;
      const byGroup = {};
      for (const f of fans) (byGroup[FanNames.group(f.name, f.src)] = byGroup[FanNames.group(f.name, f.src)] || []).push(f);
      const rows = [];
      for (const g of FanNames.GROUPS) {
        if (!byGroup[g]) continue;
        rows.push(`<tr class="grp"><td colspan="5">${g}</td></tr>`);
        for (const f of byGroup[g]) {
          const now = fanOf(s, f.key);
          const pct = now?.pct;
          const h = lastHour('fan:' + f.key, (r) => fanOf(r, f.key)?.rpm);
          const isOn = f.maxRpm > 0 || h?.[1] > 0;
          rows.push(`<tr class="${isOn ? '' : 'dim'}"><td><i class="ce-sw" style="background:${colorOf(f)}"></i>${esc(f.name)}</td>
            <td>${isOn ? (now ? now.rpm : '--') + ' RPM' : 'Not connected'}</td>
            <td><div class="bar-cell"><div class="mini-bar"><i style="width:${pct ?? 0}%;background:${colorOf(f)}"></i></div>${pct != null ? pct + '%' : '--'}</div></td>
            <td>${isOn && h ? `${h[0]} – ${h[1]} RPM` : '—'}</td>
            <td>${ctrlText(now?.mode, f.src)}</td></tr>`);
        }
      }
      if ($('#fanTable')) $('#fanTable').innerHTML = fans.length
        ? `<table class="fan-table"><tr><th>Fan</th><th>Speed now</th><th>Duty now</th><th>Range, last hour</th><th>Controlled by</th></tr>${rows.join('')}</table>
           <div class="sub hint" style="margin-top:8px">Empty fan headers (0 RPM) are hidden. GPU fans stop at low temperature on purpose ("0 RPM mode"). Rename a fan with <b>Place fans</b>.</div>`
        : '<div class="empty">No fans found yet. Motherboard fans need administrator + PawnIO (see Setup).</div>';
      const modes = s.board.fans.map((f) => f.mode).filter((m) => m && m !== 'Undefined');
      if ($('#ctrlMode')) $('#ctrlMode').textContent = s.board.fans.length ? (modes.some((m) => m === 'Software') ? 'Software' : 'BIOS') : s.gpu.fans.length ? 'BIOS / GPU' : '--';
      $$('[data-rpm]').forEach((el) => (el.textContent = `${fanOf(s, el.dataset.rpm)?.rpm ?? '--'} RPM`));
      drawList();
      $$('[data-pump]').forEach((el) => (el.textContent = fanOf(s, el.dataset.pump)?.rpm ?? '--'));
      $$('[data-rpmnum]').forEach((el) => (el.textContent = fanOf(s, el.dataset.rpmnum)?.rpm ?? '--'));
      const gf = s.gpu.fans.map((g) => g.rpm);
      if ($('#caseCpu')) $('#caseCpu').textContent = `${f0(tv(s.cpu.temp))}${TU()}`;
      if ($('#caseGpu')) $('#caseGpu').textContent = `${f0(tv(s.gpu.temp))}${TU()} · ${gf.length ? Math.max(...gf) + ' RPM' : '--'}`;
    };
    draw();
    bindRange();
    let ticks = 0;
    onTick = () => {
      const now = all();
      if (now.length !== fans.length || now.filter((f) => f.maxRpm > 0).length !== conn.length) return render(); // a fan appeared / started
      fans = now;
      draw();
      upRpm && upRpm();
      if (++ticks % 10 === 0) {
        drawCurve();
        if (!document.activeElement?.classList.contains('ce-name')) drawCase(); // refresh spin speeds
      }
    };
  };

  // ---------------- sessions
  // Search: capitals, accents and spaces don't matter ("rdr2", "battlefield6", "2560x1440"), and letters typed
  // with the Greek keyboard on count as the same keys ("γτα" = gta)
  const GR_KEYS = { α: 'a', β: 'b', ψ: 'c', δ: 'd', ε: 'e', φ: 'f', γ: 'g', η: 'h', ι: 'i', ξ: 'j', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ο: 'o', π: 'p', ρ: 'r', σ: 's', τ: 't', θ: 'u', ω: 'v', ς: 'w', χ: 'x', υ: 'y', ζ: 'z' };
  const plain = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x');
  const findWords = (t) => plain(t).split(/\s+/).filter(Boolean);
  function sessionHas(s, words, date) {
    const hay = plain([s.game, s.name, s.summary?.game, date, String(tagLine(s.tags) || '').replace(/<[^>]*>/g, ' ')].join(' '));
    const squeeze = (t) => t.replace(/[^\p{L}\p{N}]+/gu, '');
    const tight = [s.game, s.name, s.summary?.game, s.tags?.res].map((t) => squeeze(plain(t))).join('|');
    // (a short number is a whole number: "21 dec" is not PES2021, "battlefield 1" is not 1440p)
    const has = (w) => /^\d{1,2}$/.test(w) ? new RegExp(`(^|\\D)${w}(?!\\d)`).test(hay) : hay.includes(w) || (squeeze(w).length > 2 && tight.includes(squeeze(w)));
    return words.every((w) => has(w) || (/[α-ω]/.test(w) && has(w.replace(/[α-ω]/g, (c) => GR_KEYS[c] || c))));
  }
  pages.sessions = async () => {
    if (state.savedCards) return savedCardsView();
    if (state.compare) return compareView(state.compare);
    if (state.sessionId) return sessionDetail(state.sessionId);
    const list = (await listSessions()).filter((s) => !state.pick || !s.live);
    const picking = Array.isArray(state.pick);
    const total = list.reduce((a, s) => a + (s.size || 0), 0);
    const byGame = state.settings.sessionsView === 'game';
    // By game: each game shows its latest N sessions (Setup: 3 / 4 / 5); older ones are a scroll away
    const perGame = [3, 4, 5].includes(state.settings.sessionsPerGame) ? state.settings.sessionsPerGame : 3;
    const when = (s) => new Date(s.startedAt).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    // Latest first: every session, newest on top, whatever the game
    // (the bar: this session's average FPS next to the fastest one in the list)
    const topOf = (l) => Math.max(0, ...l.map((s) => s.summary?.avgFps || 0));
    const fullRow = (s, topFps) => {
      const m = s.summary || {};
      const tl = tagLine(s.tags);
      return `<button class="session-row" data-id="${esc(s.id)}">
        <div><div class="nm">${esc(s.name || 'Recording…')}${s.live ? '<span class="live">● RECORDING</span>' : ''}</div><div class="dt">${when(s)}</div>
          <div class="dt">${fmtDur(m.duration || 0)} · ${fmtSize(s.size)}${s.shots ? ` · ${s.shots} screenshot${s.shots > 1 ? 's' : ''}` : ''}</div></div>
        <div class="c fps">Avg FPS<b>${m.avgFps ?? '--'}</b></div>
        <div class="fpsb">${m.avgFps && topFps ? `<i style="width:${Math.max(2, Math.round((m.avgFps / topFps) * 100))}%" title="The longest bar is the fastest session in this list (${topFps} FPS)"></i>` : ''}${tl ? `<div class="tagline">${tl}</div>` : ''}</div>
        <div class="c t-cpu">CPU avg<b>${m.cpuTemp ? Math.round(tv(m.cpuTemp.avg)) + '°' : '--'}</b></div>
        <div class="c t-gpu">GPU avg<b>${m.gpuTemp ? Math.round(tv(m.gpuTemp.avg)) + '°' : '--'}</b></div>
        <div class="c">›</div></button>`;
    };
    // By game: only the FPS and the key settings, so you can compare sessions of the same game at a glance
    // (the bar: next to the fastest session of the same game)
    const gameRow = (s, best) => {
      const m = s.summary || {};
      return `<button class="session-row game-row" data-id="${esc(s.id)}">
        <div><div class="nm">${when(s)}${s.live ? '<span class="live">● RECORDING</span>' : ''}</div><div class="dt">${fmtDur(m.duration || 0)}${s.shots ? ` · ${s.shots} screenshot${s.shots > 1 ? 's' : ''}` : ''}</div></div>
        <div class="c fps">Avg FPS<b>${m.avgFps ?? '--'}</b></div>
        <div class="c">1% low<b>${m.low1 ?? '--'}</b></div>
        <div class="c">›</div>
        <div class="fpsb gr-tags">${m.avgFps && best ? `<i style="width:${Math.max(2, Math.round((m.avgFps / best) * 100))}%" title="The longest bar is the fastest session of this game (${best} FPS)"></i>` : ''}<div class="tagline">${tagLine(s.tags) || '<span class="fd">No graphics settings saved</span>'}</div></div></button>`;
    };
    // the search box: only the sessions with every word you typed, in the game, the name, the date or the graphics settings
    if (list.length < 2) state.sessFind = '';
    const bodyOf = (list) => {
    let body;
    if (!list.length && state.sessFind) body = `<div class="card"><div class="empty">No session matches "${esc(state.sessFind.trim())}".</div></div>`;
    else if (!list.length) body = '<div class="card"><div class="empty">No sessions yet. Press <b>Start recording</b>, play for a while, then press it again.</div></div>';
    else if (!byGame) { const top = topOf(list); body = list.map((s) => fullRow(s, top)).join(''); }
    else {
      const groups = new Map();
      for (const s of list) {
        const g = s.game || 'No game detected';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push(s);
      }
      // each game is a card like the charts: 2 per row, drag ⠿ to move, ⇔ for full width, × to hide
      body = chartsArea('sessions', [...groups.entries()].map(([g, ss]) => {
        const best = Math.max(...ss.map((s) => s.summary?.avgFps || 0));
        const more = ss.length - perGame;
        return [g, `<div class="card game-card"><h2>${esc(g)}</h2><div class="sub">${ss.length} session${ss.length > 1 ? 's' : ''}${best ? ` · best average ${best} FPS` : ''}</div>
          <div class="gc-list ${more > 0 ? 'scrolls' : ''}">${ss.map((s) => gameRow(s, best)).join('')}</div>
          ${more > 0 ? `<div class="gc-more">↓ ${more} older — scroll the list</div>` : ''}</div>`, { w: 'half', fixedHeight: true }];
      }));
      if (state.sessFind && !/data-cid=/.test(body)) body = '<div class="card"><div class="empty">This game is hidden. Bring it back with <b>Show hidden</b>, above.</div></div>';
    }
    return body;
    };
    const found = () => { const q = findWords(state.sessFind); return q.length ? list.filter((s) => sessionHas(s, q, when(s))) : list; };
    const countText = (n) => (findWords(state.sessFind).length ? `${n} of ${list.length} sessions` : `${fmtSize(total)} total`);
    $('#page').innerHTML = `
      <div class="page-head"><div><div class="h-row"><h1>Sessions</h1>${list.length > 1 ? `<label class="sess-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg><input type="search" id="sessFind" placeholder="Search a game" aria-label="Search your sessions" maxlength="60" autocomplete="off" spellcheck="false" value="${esc(state.sessFind || '')}"></label>` : ''}</div><p>Press <b>Start recording</b> (top right) or <span class="kbd">${esc(hk().record)}</span> in a game${state.settings.recSound !== false ? ' (you hear a beep)' : ''}. When you stop, the whole session is saved here with its charts.</p></div>
      <div class="grow"></div>${list.length ? `<span class="sz-total" id="sessCount">${countText(found().length)}</span>` : ''}
        ${byGame ? hiddenBar('sessions') : ''}
        <div class="seg" id="viewSeg" title="How to list the sessions"><button data-v="latest" class="${byGame ? '' : 'on'}">Latest first</button><button data-v="game" class="${byGame ? 'on' : ''}">By game</button></div>
        ${list.length > 1 ? `<button class="btn ${picking ? 'primary' : ''}" id="cmpBtn" title="Pick two sessions and see them side by side">Compare</button>` : ''}
        <button class="btn" id="openFolder">Open folder</button>
        ${list.length > 1 || savedCards().length ? `<button class="btn sv-go" id="savedGo" title="The comparison cards you saved: open one to change it">Saved cards${savedCards().length ? ` (${savedCards().length})` : ''}</button>` : ''}</div>
      ${picking ? `<div class="banner pick-banner"><div><b>Compare: pick ${state.pick.length ? 'one more session' : 'two sessions'}</b> (${state.pick.length} of 2) — e.g. the same game on High and on Ultra, or DLSS Quality and Balanced.</div><button class="btn" id="pickCancel">Cancel</button></div>`
        : '<div class="sub hint" style="margin:-8px 0 12px">Sessions shorter than 20 seconds are not kept.</div>'}
      <div class="session-list ${picking ? 'picking' : ''}"></div>`;
    $('#openFolder').onclick = () => cp.openSessionsFolder();
    if ($('#savedGo')) $('#savedGo').onclick = () => { state.pick = null; state.savedCards = true; render(); };
    if ($('#cmpBtn')) $('#cmpBtn').onclick = () => { state.pick = picking ? null : []; state.newCard = false; render(); };
    if ($('#pickCancel')) $('#pickCancel').onclick = () => { state.pick = null; if (state.newCard) { state.newCard = false; state.savedCards = true; } render(); };
    const drawList = () => {
    const show = found();
    $('.session-list').innerHTML = bodyOf(show);
    if ($('#sessCount')) $('#sessCount').textContent = countText(show.length);
    if (picking) $$('.session-row').forEach((b) => b.classList.toggle('picked', state.pick.includes(b.dataset.id)));
    // each game's list is exactly as tall as its first N sessions (rows can be 1 or 2 lines tall)
    $$('.gc-list.scrolls').forEach((l) => {
      const rows = l.children, top = l.getBoundingClientRect().top;
      l.style.maxHeight = Math.ceil(rows[perGame - 1].getBoundingClientRect().bottom - top) + 'px';
      const more = l.nextElementSibling;
      l.onscroll = () => {
        const end = l.scrollTop + l.clientHeight >= l.scrollHeight - 4;
        l.classList.toggle('at-end', end);
        if (more) more.classList.toggle('done', end);
      };
    });
    $$('.session-row').forEach((b) => (b.onclick = () => openRow(b.dataset.id)));
    };
    $('#viewSeg').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      cp.setSettings({ sessionsView: b.dataset.v }).then((s) => { state.settings = s; render(); });
    };
    const openRow = (id) => {
      if (!picking) { state.sessionId = id; state.sessionBack = null; return render(); }
      // compare mode: click to pick / un-pick; the second pick opens the comparison
      state.pick = state.pick.includes(id) ? state.pick.filter((x) => x !== id) : [...state.pick, id];
      if (state.pick.length === 2) { state.compare = state.pick; state.pick = null; state.compareSwap = false; state.compareCard = !!state.newCard; state.cardId = null; }
      render();
    };
    const box = $('#sessFind');
    if (box) {
      box.oninput = () => { state.sessFind = box.value; drawList(); };
      box.onkeydown = (e) => { if (e.key === 'Escape' && box.value) { e.stopPropagation(); box.value = state.sessFind = ''; drawList(); } };
    }
    drawList();
    onTick = null;
  };

  const SD_CSS = `
.sd-card { width: 640px; box-sizing: border-box; padding: 30px 32px 18px; border-radius: 18px; color: var(--sd-ink); font-family: Bahnschrift, "Segoe UI", system-ui, sans-serif; font-size-adjust: none; font-variant-numeric: tabular-nums;
  background: var(--sd-bg); border: 1px solid var(--sd-line); }
.sd-kicker { margin-bottom: 6px; font-size: 14px; color: var(--sd-mut); }
.sd-title { font-size: 32px; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
.sd-title .a { color: var(--sd-a); } .sd-title .b { color: var(--sd-b); } .sd-title .vs { color: var(--sd-mut); font-size: .6em; font-weight: 400; margin-left: .15em; }
.sd-sub { font-size: 14px; color: var(--sd-mut); margin-top: 5px; }
.sd-legend { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin: 14px 0 22px; }
.sd-leg { padding-left: 11px; border-left: 4px solid; min-width: 0; font-size: 13px; line-height: 1.5; color: var(--sd-mut); }
.sd-leg.a { border-color: var(--sd-a); } .sd-leg.b { border-color: var(--sd-b); } .sd-leg span { display: block; }
/* one stat = its name and the difference, and two bars: the 1st session on top, the 2nd right under it */
.sd-grid { display: grid; grid-template-columns: minmax(0, 1fr); } .sd-grid.two { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 34px; grid-auto-flow: dense; }
.sd-blk { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 0 18px; align-items: start; padding: 18px 0; border-top: 1px solid var(--sd-line); }
.sd-grid.two .sd-blk.full { grid-column: 1 / -1; }
.sd-h b { display: block; font-size: 17px; font-weight: 700; line-height: 1.2; }
.sd-badge { display: block; margin-top: 5px; font-size: 14px; } .sd-badge.a { color: var(--sd-a); } .sd-badge.b { color: var(--sd-b); } .sd-badge.tie { color: var(--sd-tie); } .sd-badge.n { color: var(--sd-ink2); }
.sd-q { display: grid; grid-template-columns: minmax(0, 1fr) 78px; gap: 12px; align-items: center; } .sd-q + .sd-q { margin-top: 5px; }
.sd-q u { display: block; height: 18px; border-radius: 3px; background: var(--sd-track); } .sd-q i { display: block; height: 100%; border-radius: 3px; } .sd-q i.a { background: var(--sd-a); } .sd-q i.b { background: var(--sd-b); }
.sd-q span { text-align: right; white-space: nowrap; font-size: 19px; line-height: 22px; color: var(--sd-mut); } .sd-q.w span { color: var(--sd-ink); font-weight: 700; } .sd-q small { font-size: .78em; margin-left: 1px; }
.sd-blk.big .sd-h b { font-size: 22px; } .sd-blk.big .sd-badge { font-size: 17px; } .sd-blk.big .sd-q { grid-template-columns: minmax(0, 1fr) 96px; } .sd-blk.big .sd-q u { height: 50px; }
.sd-blk.big .sd-q span { font-family: "Bahnschrift Condensed", Bahnschrift, "Segoe UI", sans-serif; font-size: 62px; line-height: 50px; } .sd-blk.big .sd-q small { display: none; }
/* half a line (2 stats per row): the name and the difference side by side, the bars under them */
.sd-grid.two .sd-blk:not(.full) { grid-template-columns: minmax(0, 1fr); row-gap: 10px; }
.sd-grid.two .sd-blk:not(.full) .sd-h { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; } .sd-grid.two .sd-blk:not(.full) .sd-h b { font-size: 15.5px; }
.sd-grid.two .sd-blk:not(.full) .sd-badge { margin: 0; white-space: nowrap; } .sd-grid.two .sd-blk:not(.full) .sd-q { grid-template-columns: minmax(0, 1fr) 66px; gap: 10px; }
.sd-t { display: flex; justify-content: space-between; gap: 14px; font-size: 14px; font-weight: 700; line-height: 22px; } .sd-t .a { color: var(--sd-a); } .sd-t .b { color: var(--sd-b); } .sd-t span:last-child { text-align: right; }
.sd-gfx { display: grid; grid-template-columns: auto 1fr 1fr; gap: 7px 14px; font-size: 13.5px; }
.sd-gfx .k { color: var(--sd-mut); } .sd-gfx .a { color: var(--sd-a); font-weight: 700; } .sd-gfx .b { color: var(--sd-b); font-weight: 700; }
.sd-gfx .chg { text-decoration: underline 2px var(--sd-tie); text-underline-offset: 3px; }
.sd-empty { padding: 26px; text-align: center; color: var(--sd-mut); border: 1px dashed var(--sd-line2); border-radius: 14px; font-size: 13px; }
.sd-over { grid-column: 1 / -1; margin-top: 16px; } .sd-wave-h { font-size: 13px; color: var(--sd-mut); }
.sd-wave { display: block; margin-top: 6px; font-family: Bahnschrift, "Segoe UI", system-ui, sans-serif; }
.sd-foot { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--sd-mut2); border-top: 1px solid var(--sd-line); padding-top: 15px; }
.sd-wave line { stroke: var(--sd-track); } .sd-wave text { fill: var(--sd-mut2); }
/* backgrounds */
.sd-card { --sd-ink: #f2f2ee; --sd-ink2: #c9c9c3; --sd-mut: #9a9a94; --sd-mut2: #6f6f6a; --sd-line: rgba(255,255,255,.08); --sd-line2: rgba(255,255,255,.22);
  --sd-panel: rgba(255,255,255,.045); --sd-track: rgba(255,255,255,.07); --sd-tie: #ffd23f;
  --sd-bg: radial-gradient(520px 260px at 0% 0%, rgba(255,255,255,.06), transparent 60%), linear-gradient(180deg, #17181b, #0e0f11); }
/* the app's own grey (page and boxes of App color "Standard") */
.sd-card.bg-grey { --sd-bg: #292a2e; --sd-panel: linear-gradient(180deg, #36373c, #303135); --sd-track: rgba(255,255,255,.1); --sd-line: rgba(255,255,255,.1); --sd-mut: #a6a5a0; --sd-mut2: #8f8e89; }
.sd-card.bg-black { --sd-bg: #000; --sd-panel: rgba(255,255,255,.06); --sd-track: rgba(255,255,255,.09); }
.sd-card.bg-white { --sd-bg: #f6f6f2; --sd-ink: #16171a; --sd-ink2: #3a3b3f; --sd-mut: #6b6c70; --sd-mut2: #8d8e92; --sd-line: rgba(0,0,0,.08); --sd-line2: rgba(0,0,0,.2);
  --sd-panel: rgba(0,0,0,.045); --sd-track: rgba(0,0,0,.08); --sd-tie: #c99700; }
.sd-card.bg-midnight { --sd-bg: radial-gradient(600px 300px at 85% -10%, rgba(61,156,255,.30), transparent 60%), linear-gradient(170deg, #0d1630, #05070f);
  --sd-panel: rgba(130,170,255,.07); --sd-track: rgba(255,255,255,.08); --sd-line: rgba(140,170,255,.16); }
.sd-card.bg-emerald { --sd-bg: radial-gradient(600px 300px at 12% -10%, rgba(34,201,176,.28), transparent 60%), radial-gradient(520px 300px at 100% 110%, rgba(126,211,33,.14), transparent 60%), linear-gradient(170deg, #08261c, #030c09);
  --sd-panel: rgba(140,255,210,.055); --sd-track: rgba(255,255,255,.08); --sd-line: rgba(140,255,210,.14); }
.sd-card.bg-ember { --sd-bg: radial-gradient(600px 320px at 90% -10%, rgba(255,140,40,.30), transparent 60%), radial-gradient(520px 300px at 0% 110%, rgba(255,77,77,.18), transparent 60%), linear-gradient(170deg, #2a1208, #0d0604);
  --sd-panel: rgba(255,200,160,.06); --sd-track: rgba(255,255,255,.08); --sd-line: rgba(255,170,120,.15); }
.sd-card.bg-dusk { --sd-bg: radial-gradient(600px 320px at 10% -10%, rgba(255,95,162,.30), transparent 60%), radial-gradient(520px 320px at 100% 105%, rgba(160,107,255,.26), transparent 60%), linear-gradient(170deg, #1d0f2b, #0b0610);
  --sd-panel: rgba(255,255,255,.055); --sd-track: rgba(255,255,255,.08); --sd-line: rgba(255,170,220,.14); }
`;

  // ---------------- comparison cards saved in the app. Each one keeps its two sessions, its words and its look; open = edit
  const savedCards = () => state.settings.savedCards || [];
  const setSavedCards = (l) => cp.setSettings({ savedCards: l }).then((x) => (state.settings = x));
  async function savedCardsView() {
    if (!$('#sdCss')) document.head.insertAdjacentHTML('beforeend', `<style id="sdCss">${SD_CSS}</style>`);
    const there = new Set((await listSessions()).map((s) => s.id));
    if (!state.savedCards || state.page !== 'sessions') return; // (another page was opened meanwhile)
    const cards = savedCards();
    const day = (t) => new Date(t).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) }); // (the year only when it isn't this one)
    const one = (c) => {
      const ok = c.ids.every((id) => there.has(id)), top = Math.max(...c.fps.map((v) => v || 0)) || 1;
      const line = (w, i) => `<div class="sv-n ${w}">${esc(c.text[w])}</div><div class="sd-q ${(c.fps[i] || 0) >= top ? 'w' : ''}"><u><i class="${w}" style="width:${c.fps[i] ? ((c.fps[i] / top) * 100).toFixed(1) : 0}%"></i></u><span>${c.fps[i] ? Math.round(c.fps[i]) : '--'}</span></div>`;
      return `<div class="sv"><button class="sv-open sd-card bg-${esc(c.bg)}" data-open-card="${esc(c.id)}" ${ok ? '' : 'disabled'} style="--sd-a:${esc(c.paint[0])};--sd-b:${esc(c.paint[1])}">${line('a', 0)}${line('b', 1)}</button>
        <div class="sv-foot"><span>${ok ? `Saved ${day(c.at)}` : 'One of its sessions was deleted'}</span><button class="btn" data-del-card="${esc(c.id)}">Delete</button></div></div>`;
    };
    $('#page').innerHTML = `
      <button class="back" id="back">‹ Back to Sessions</button>
      <div class="page-head"><div><h1>Saved cards</h1><p>${cards.length ? 'Open a card to change it, copy it or save it as a picture.' : there.size > 1 ? 'Nothing saved yet. Press New card and pick two sessions.' : 'A card compares two sessions. Record at least two first.'}</p></div></div>
      <div class="sv-list">${cards.map(one).join('')}${there.size > 1 ? '<button class="sv-new" id="svNew"><span aria-hidden="true">+</span>New card</button>' : ''}</div>`;
    $('#back').onclick = () => { state.savedCards = false; state.compare = null; state.compareCard = false; render(); };
    $('.sv-list').onclick = async (e) => {
      // New: pick two sessions, and their card opens already saved
      if (e.target.closest('#svNew')) { Object.assign(state, { savedCards: false, sessionId: null, compare: null, compareCard: false, pick: [], newCard: true }); return render(); }
      const del = e.target.closest('[data-del-card]')?.dataset.delCard, open = e.target.closest('[data-open-card]')?.dataset.openCard;
      if (del) {
        const before = savedCards(), at = before.findIndex((c) => c.id === del), gone = before[at];
        if (!gone) return;
        await setSavedCards(before.filter((c) => c.id !== del));
        if (state.cardId === del) state.cardId = null;
        render();
        toast(`Card deleted <button class="btn ov-undo" id="svUndo">Undo</button>`, 6000);
        $('#svUndo').onclick = async () => { $('#toast').hidden = true; const l = [...savedCards()]; l.splice(Math.min(at, l.length), 0, gone); await setSavedCards(l); if (state.savedCards) render(); };
        return;
      }
      const c = savedCards().find((x) => x.id === open);
      if (!c) return;
      state.settings = await cp.setSettings({ cardItems: c.items, cardWide: c.wide, cardCols: c.cols, cardFpsRow: c.fpsRow, cardWave: c.wave, cardBadges: c.badges, cardBg: c.bg, cardColors: c.colors });
      Object.assign(state, { savedCards: false, sessionId: null, pick: null, compare: [...c.ids], compareFirst: c.ids[0], compareSwap: false, compareCard: true, cardId: c.id, cardText: { key: c.ids.join('|'), ...c.text } });
      render();
    };
    onTick = null;
  }

  // ---------------- compare two sessions side by side
  async function compareView(ids) {
    const got = await Promise.all(ids.map((id) => getSession(id)));
    if (got.some((x) => !x)) { state.compare = null; return render(); }
    // A = the older one, B = the newer one ("what changed since"); ⇄ swaps them
    let [A, B] = got.sort((x, y) => x.startedAt - y.startedAt);
    if (state.compareFirst && B.id === state.compareFirst && !state.compareSwap) state.compareSwap = true;
    state.compareFirst = null;
    if (state.compareSwap) [A, B] = [B, A];
    const list = (s, k) => s.samples.map((r) => r[k]).filter((v) => v != null && v > 0);
    const av = (s, k) => { const v = list(s, k); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const mx = (s, k) => { const v = list(s, k); return v.length ? Math.max(...v) : null; };
    const power = (s) => av(s, 'sp') ?? av(s, 'tp');
    const fps = (s) => s.summary?.avgFps ?? av(s, 'fps');
    // [label, value(session), unit, which is better ('high' | 'low' | null), decimals, show % difference]
    const METRICS = [
      ['FPS', null],
      ['Average FPS', fps, '', 'high', 0, true],
      ['1% low', (s) => s.summary?.low1 ?? null, '', 'high', 0, true],
      ['0.1% low', (s) => s.summary?.low01 ?? null, '', 'high', 0, true],
      ['Frame time', (s) => av(s, 'ft'), ' ms', 'low', 1, false],
      ['Temperatures', null],
      ['CPU average', (s) => tv(av(s, 'ct')), TU(), 'low', 0, false],
      ['CPU max', (s) => tv(mx(s, 'ct')), TU(), 'low', 0, false],
      ['GPU average', (s) => tv(av(s, 'gt')), TU(), 'low', 0, false],
      ['GPU max', (s) => tv(mx(s, 'gt')), TU(), 'low', 0, false],
      ['GPU hot spot max', (s) => tv(mx(s, 'gh')), TU(), 'low', 0, false],
      ['Power', null],
      ['Whole PC ≈ average', power, ' W', 'low', 0, true],
      ['CPU average', (s) => av(s, 'cp'), ' W', 'low', 0, true],
      ['GPU average', (s) => av(s, 'gp'), ' W', 'low', 0, true],
      ['FPS per watt', (s) => (fps(s) && power(s) ? fps(s) / power(s) : null), '', 'high', 2, true],
      ['More', null],
      ['CPU usage', (s) => av(s, 'cl'), '%', null, 0, false],
      ['GPU usage', (s) => av(s, 'gl'), '%', null, 0, false],
      ['VRAM max', (s) => { const v = mx(s, 'vr'); return v ? v / 1024 : null; }, ' GB', 'low', 1, false],
      ['Render latency', (s) => av(s, 'lat'), ' ms', 'low', 1, false],
      ['PC latency (Reflex)', (s) => av(s, 'pcl'), ' ms', 'low', 1, false],
    ];
    const fmt = (v, d) => (v == null ? '--' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
    const diff = (a, b, unit, better, d, pct) => {
      if (a == null || b == null) return '<span class="fd">—</span>';
      const x = b - a;
      if (Math.abs(x) < 0.5 * 10 ** -d) return '<span class="fd">same</span>';
      const good = better ? (better === 'high' ? x > 0 : x < 0) : null;
      const p = pct && a ? ` (${x > 0 ? '+' : ''}${Math.round((x / a) * 100)}%)` : '';
      return `<span class="${good == null ? '' : good ? 'up' : 'down'}">${x > 0 ? '+' : '−'}${fmt(Math.abs(x), d)}${/°/.test(unit) ? '°' : unit}${p}</span>`;
    };
    const rowsHtml = METRICS.map(([label, get, unit, better, d, pct]) => {
      if (!get) return `<div class="cmp-sec">${label}</div>`;
      const a = get(A), b = get(B);
      if (a == null && b == null) return '';
      return `<div class="cmp-row"><span>${label}</span><b>${fmt(a, d)}${a == null ? '' : unit}</b><b>${fmt(b, d)}${b == null ? '' : unit}</b>${diff(a, b, unit, better, d, pct)}</div>`;
    }).join('');
    // what held the FPS back in each
    const bnText = (s) => { const b = boundShare(s.samples); return b ? `${BOUND_NAME[b.main]} ${b[b.main]}%` : '--'; };
    // the key graphics settings, differences marked
    const tags = (s) => ({ ...(s.autoTags || {}), ...(s.tags || {}) });
    const tA = tags(A), tB = tags(B);
    const KEYS = [['Quality', (t) => t.quality?.join(' / ')], ['Upscaling', (t) => t.upscaling], ['Ray tracing', (t) => t.rt], ['Frame generation', (t) => t.fg], ['Resolution', (t) => t.res]];
    const setRows = KEYS.map(([label, g]) => {
      const a = g(tA) || '--', b = g(tB) || '--';
      if (a === '--' && b === '--') return '';
      return `<div class="cmp-row ${a !== b ? 'changed' : ''}"><span>${label}</span><b>${esc(a)}</b><b>${esc(b)}</b>${a !== b ? '<span class="chg-dot">changed</span>' : '<span class="fd">same</span>'}</div>`;
    }).join('');
    const head = (s, letter) => `<div class="cmp-head"><span class="cmp-l">${letter}</span><div><div class="nm">${esc(s.name || 'Session')}</div>
      <div class="dt">${new Date(s.startedAt).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${fmtDur(s.summary?.duration || 0)}</div></div></div>`;
    // the headline: what B does differently from A
    const fa = fps(A), fb = fps(B), pa = power(A), pb = power(B), ga = tv(mx(A, 'gt')), gb = tv(mx(B, 'gt'));
    const big = (label, a, b, unit, better, pct) => {
      if (a == null || b == null) return tile(label, '--', '', 'Not in both sessions');
      const x = b - a, p = a ? Math.round((x / a) * 100) : 0;
      const good = better === 'high' ? x > 0 : x < 0;
      const val = pct ? `${p > 0 ? '+' : ''}${p}` : `${x > 0 ? '+' : ''}${Math.round(x)}`;
      return tile(label, val, pct ? '%' : unit, `A ${Math.round(a)}${unit} → B ${Math.round(b)}${unit}`, Math.round(x) ? `<span class="status-chip ${good ? 'good' : 'critical'}">${good ? 'better' : 'worse'}</span>` : '');
    };
    if (state.compareCard) return drawCard();

    // ---- the comparison card: two sessions as bars, like a GPU showdown video. You choose what is on it
    // (click an item to add it, click a block on the card to take it off), then save it as a PDF or a picture.
    function drawCard() {
      // [id, label, value(session), unit, which is better ('high' | 'low' | null), decimals]
      const CARD = [
        ['fps', 'Average FPS', fps, ' FPS', 'high', 0],
        ['low1', '1% low', (s) => s.summary?.low1 ?? null, ' FPS', 'high', 0],
        ['low01', '0.1% low', (s) => s.summary?.low01 ?? null, ' FPS', 'high', 0],
        ['ft', 'Frame time', (s) => av(s, 'ft'), ' ms', 'low', 1],
        ['ctAvg', 'CPU temperature (average)', (s) => tv(av(s, 'ct')), TU(), 'low', 0],
        ['ctMax', 'CPU temperature (max)', (s) => tv(mx(s, 'ct')), TU(), 'low', 0],
        ['gtAvg', 'GPU temperature (average)', (s) => tv(av(s, 'gt')), TU(), 'low', 0],
        ['gtMax', 'GPU temperature (max)', (s) => tv(mx(s, 'gt')), TU(), 'low', 0],
        ['gh', 'GPU hot spot (max)', (s) => tv(mx(s, 'gh')), TU(), 'low', 0],
        ['pw', 'Power, whole PC ≈', power, ' W', 'low', 0],
        ['cpw', 'CPU power', (s) => av(s, 'cp'), ' W', 'low', 0],
        ['gpw', 'GPU power', (s) => av(s, 'gp'), ' W', 'low', 0],
        ['fpw', 'FPS per watt', (s) => (fps(s) && power(s) ? fps(s) / power(s) : null), '', 'high', 2],
        ['cl', 'CPU usage', (s) => av(s, 'cl'), '%', null, 0],
        ['gl', 'GPU usage', (s) => av(s, 'gl'), '%', null, 0],
        ['vr', 'VRAM (max)', (s) => { const v = mx(s, 'vr'); return v ? v / 1024 : null; }, ' GB', 'low', 1],
        ['lat', 'Render latency', (s) => av(s, 'lat'), ' ms', 'low', 1],
        ['pcl', 'PC latency (Reflex)', (s) => av(s, 'pcl'), ' ms', 'low', 1],
        ['bn', 'Bottleneck', null],
        ['gfx', 'Graphics settings', null],
      ];
      const byKey = Object.fromEntries(CARD.map((c) => [c[0], c]));
      const has = ([id, , get]) => (id === 'gfx' ? KEYS.some(([, g]) => g(tA) || g(tB)) : id === 'bn' ? true : get(A) != null || get(B) != null);
      const DEF = ['fps', 'low1', 'gtAvg', 'ctAvg', 'pw'];
      let sel = (state.settings.cardItems || DEF).filter((id) => id === '_' || (byKey[id] && has(byKey[id]))); // ('_' = an empty place you left on the card)
      // the words on the card: yours to change (kept while you stay on this comparison)
      const key = [A.id, B.id].join('|');
      if (state.cardText?.key !== key) {
        const short = (s) => (s.name || 'Session').split(' · ')[0];
        const same = short(A) === short(B);
        const nA = same ? A.name || 'A' : short(A), nB = same ? B.name || 'B' : short(B);
        state.cardText = { key, a: nA, b: nB, sub: '', kicker: '' };
      }
      const T = state.cardText;
      // 10 colours; the 1st and the 2nd can't have the same one (kept for the next cards)
      const CARD_COLORS = [['red', 'Red', '#ff4d4d'], ['orange', 'Orange', '#ff9a1f'], ['yellow', 'Yellow', '#ffd23f'], ['green', 'Green', '#7ed321'], ['teal', 'Teal', '#22c9b0'],
        ['blue', 'Blue', '#3d9cff'], ['purple', 'Purple', '#a06bff'], ['pink', 'Pink', '#ff5fa2'], ['white', 'White', '#f0f0ea'], ['grey', 'Grey', '#9aa0a6'], ['black', 'Black', '#111214']];
      const col = { a: 'red', b: 'green', ...(state.settings.cardColors || {}) };
      if (col.a === col.b) col.b = CARD_COLORS.find(([id]) => id !== col.a)[0];
      const hex = (id) => CARD_COLORS.find((c) => c[0] === id)?.[2] || '#ffffff';
      // the card's background (shown as colours)
      const CARD_BGS = [['classic', 'Classic', 'linear-gradient(160deg, #2a2b30, #0e0f11)'], ['grey', 'Grey, like the app', 'linear-gradient(180deg, #3c3d42, #36373c)'], ['black', 'Black', '#000'], ['white', 'White', '#f6f6f2'],
        ['midnight', 'Midnight blue', 'radial-gradient(circle at 75% 15%, #3d9cff, #0d1630 60%)'], ['dusk', 'Dusk', 'linear-gradient(140deg, #ff5fa2, #a06bff 50%, #1d0f2b)'],
        ['emerald', 'Emerald', 'radial-gradient(circle at 25% 15%, #22c9b0, #08261c 60%)'], ['ember', 'Ember', 'linear-gradient(140deg, #ff9a1f, #ff4d4d 45%, #2a1208)']];
      const bg = CARD_BGS.some((b) => b[0] === state.settings.cardBg) ? state.settings.cardBg : 'classic';
      // name colours that wouldn't show on this background are hidden (too little contrast with its main colour)
      const BG_BASE = { classic: '#16171a', grey: '#36373c', black: '#000000', white: '#f6f6f2', midnight: '#0f1a36', dusk: '#2a1236', emerald: '#0a2a1e', ember: '#2a1208' };
      const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const fits = (id) => { const x = lum(hex(id)), y = lum(BG_BASE[bg] || '#16171a'); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) >= 2.2; };
      const shown = CARD_COLORS.filter(([id]) => fits(id));
      // (only on this card: your saved choice comes back on a background where it shows)
      if (!fits(col.a)) col.a = shown.find(([id]) => id !== col.b)[0];
      if (!fits(col.b) || col.b === col.a) col.b = shown.find(([id]) => id !== col.a)[0];
      const bgPick = () => `<div class="sd-bgs">${CARD_BGS.map(([id, name, c]) => `<button class="sd-bgt ${bg === id ? 'on' : ''}" data-bg="${id}" aria-pressed="${bg === id}"><i style="background:${c}"></i>${name.split(',')[0].replace(' blue', '')}</button>`).join('')}</div>`;
      const swatches = (w) => `<div class="sd-cols" data-side="${w}">${shown.map(([id, name, c]) => {
        const taken = col[w === 'a' ? 'b' : 'a'] === id;
        return `<button class="accent-sw ${col[w] === id ? 'on' : ''}" data-col="${id}" title="${taken ? `${name} — used by the ${w === 'a' ? '2nd' : '1st'}` : name}" ${taken ? 'disabled' : ''} style="--c:${c};--t:${id === 'black' ? '#fff' : '#141416'}">${col[w] === id ? '✓' : ''}</button>`;
      }).join('')}</div>`;
      const dt = (s) => new Date(s.startedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const setLine = (t) => [t.quality?.join(' / '), t.upscaling, t.rt ? `RT ${t.rt.toLowerCase()}` : '', t.fg && t.fg !== 'Off' ? `Frame gen ${t.fg.toLowerCase()}` : '', t.res].filter(Boolean).join(', ');
      const mins = (s) => { const d = s.summary?.duration || 0; return d < 60 ? `${Math.round(d)} s` : `${Math.round(d / 60)} min`; };
      const leg = (s, w, t) => `<div class="sd-leg ${w}"><span>${dt(s)}, ${mins(s)}</span>${setLine(t) ? `<span>${esc(setLine(t))}</span>` : ''}</div>`;
      // 1 or 2 stats on each row; with 2, Average FPS can keep a row of its own (it always does with its lines under it)
      const two = () => state.settings.cardCols === 2;
      const ownRow = (id) => id === 'bn' || id === 'gfx' || (id === 'fps' && (state.settings.cardFpsRow !== false || !!state.settings.cardWave)) || (id !== 'fps' && (state.settings.cardWide || []).includes(id));
      const fixedRow = (id) => id === 'bn' || id === 'gfx' || (id === 'fps' && !!state.settings.cardWave); // (always a whole row)
      const isBig = (id) => id === 'fps' && (!two() || ownRow('fps'));
      const fullSet = () => new Set(sel.filter(ownRow));
      // What goes where with 2 per row: every half place is either a stat or '_' (empty), so you can drag a stat into an empty one
      const lay = () => {
        const q = [...sel], res = [];
        if (!two()) return q.filter((x) => x !== '_');
        let col = 0;
        while (q.length) {
          const x = q.shift();
          if (x === '_') {
            if (col === 0 && q[0] === '_') { q.shift(); continue; } // (a row with nothing in it)
            if (col === 0 && (!q.length || ownRow(q[0]))) continue;
            res.push('_'); col = 1 - col;
          } else if (ownRow(x)) {
            // (a whole row after a single half: the next half goes up beside it, or its place stays empty)
            if (col === 1) { const j = q.findIndex((y) => y !== '_' && !ownRow(y)); res.push(j < 0 ? '_' : q.splice(j, 1)[0]); col = 0; }
            res.push(x);
          } else { res.push(x); col = 1 - col; }
        }
        if (col === 1) res.push('_');
        return res;
      };
      const tidy = (l) => { const r = [...l]; while (r[r.length - 1] === '_') r.pop(); return r; };
      const colAt = (l, i) => { let c = 0; for (let k = 0; k < i; k++) c = ownRow(l[k]) ? 0 : 1 - c; return c; };
      // "FPS over the session": 5-second averages of both, from their start (like Compare → Over time)
      const wave = () => {
        const bins = (s) => {
          const m = new Map();
          for (const r of s.samples || []) { if (!(r.fps > 0)) continue; const i = Math.floor(r.t / 5); if (!m.has(i)) m.set(i, []); m.get(i).push(r.fps); }
          return [...m.entries()].sort((x, y) => x[0] - y[0]).map(([i, v]) => ({ x: i * 5 + 2.5, y: v.reduce((p, c) => p + c, 0) / v.length }));
        };
        const dA = bins(A), dB = bins(B);
        if (dA.length < 2 && dB.length < 2) return '';
        const all = [...dA, ...dB].map((p) => p.y);
        const W = 556, H = 140;
        const xMax = Math.max(dA.at(-1)?.x || 0, dB.at(-1)?.x || 0) || 1;
        const span = Math.max(...all) - Math.min(...all);
        const step = [5, 10, 20, 25, 50, 100, 200].find((x) => span / x <= 4) || 500;
        const lo = Math.floor((Math.min(...all) - step * 0.3) / step) * step, hi = Math.ceil((Math.max(...all) + step * 0.3) / step) * step;
        const Y = (v) => H - ((v - lo) / (hi - lo || 1)) * H, X = (t) => (t / xMax) * (W - 30); // (room on the right for the FPS numbers)
        const line = (d, w) => (d.length > 1 ? `<polyline fill="none" stroke="var(--sd-${w})" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${d.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}"/>` : '');
        const grid = [];
        for (let g = lo + step; g < hi; g += step) grid.push(`<line x1="0" x2="${W}" y1="${Y(g)}" y2="${Y(g)}" /><text x="${W - 2}" y="${Y(g) - 4}" font-size="10" text-anchor="end">${g}</text>`);
        const mm = (t) => fmtDur(Math.round(t));
        return `<div class="sd-over"><div class="sd-wave-h">FPS over the session, 5-second averages</div>
          <svg class="sd-wave" viewBox="0 0 ${W} ${H + 18}" width="100%">${grid.join('')}${line(dA, 'a')}${line(dB, 'b')}
          <text x="0" y="${H + 14}" font-size="10">0:00</text><text x="${(W - 30) / 2}" y="${H + 14}" font-size="10" text-anchor="middle">${mm(xMax / 2)}</text><text x="${W - 30}" y="${H + 14}" font-size="10" text-anchor="end">${mm(xMax)}</text></svg></div>`;
      };
      const block = (c, full) => {
        const [id, label, get, unit, better, d] = c;
        const name = label.replace(' (average)', '').replace(' (max)', ', max').replace(' ≈', '');
        const open = `<div class="sd-blk ${full.has(id) ? 'full' : ''} ${isBig(id) ? 'big' : ''}" draggable="true" data-cid="${id}" title="Click to take it off, drag it to another place">${two() && !fixedRow(id) ? `<button class="sd-size" data-size="${id}" title="${full.has(id) ? 'Half a row' : 'The whole row'}">${full.has(id) ? 'Make half' : 'Extend'}</button>` : ''}`;
        const top = (badge) => `<div class="sd-h"><b>${name}</b>${badge || ''}</div>`;
        if (id === 'bn') return `${open}${top()}<div><div class="sd-t"><span class="a">${esc(T.a)}</span><span>${bnText(A)}</span></div><div class="sd-t"><span class="b">${esc(T.b)}</span><span>${bnText(B)}</span></div></div></div>`;
        if (id === 'gfx') {
          const rows = KEYS.map(([l, g]) => { const a = g(tA) || '--', b = g(tB) || '--'; return a === '--' && b === '--' ? '' : `<span class="k">${l}</span><span class="a ${a !== b ? 'chg' : ''}">${esc(a)}</span><span class="b ${a !== b ? 'chg' : ''}">${esc(b)}</span>`; }).join('');
          return `${open}${top()}<div class="sd-gfx"><span></span><span class="a">${esc(T.a)}</span><span class="b">${esc(T.b)}</span>${rows}</div></div>`;
        }
        const a = get(A), b = get(B);
        const u = unit, deg = /°/.test(u);
        // who is better: a tie when they are within 2% (the same degree for temperatures). The better one's number is bold,
        // and the difference has its colour ("5° cooler": counted from the numbers you see)
        let badge = '', win = null;
        if (a != null && b != null && a > 0 && b > 0) {
          const gap = deg ? Math.abs(Math.round(b) - Math.round(a)) : Math.abs(b - a);
          const tie = deg ? gap < 1 : gap / Math.min(a, b) < 0.02;
          const hiW = b > a ? 'b' : 'a';
          if (!tie) win = better === 'high' ? hiW : better === 'low' ? (hiW === 'a' ? 'b' : 'a') : null;
          if (state.settings.cardBadges !== false) {
            const up = Math.round((Math.max(a, b) / Math.min(a, b) - 1) * 100), down = Math.round((1 - Math.min(a, b) / Math.max(a, b)) * 100);
            const txt = tie ? 'Tie' : deg ? `${gap}° cooler` : better === 'low' ? `${down}% less` : better === 'high' ? `${up}% ${id === 'fpw' ? 'better' : 'faster'}` : `${up}% apart`;
            badge = `<span class="sd-badge ${tie ? 'tie' : win || 'n'}">${txt}</span>`;
          }
        }
        const top2 = Math.max(a || 0, b || 0) || 1;
        const bar = (w, v) => `<div class="sd-q ${win === w || !win ? 'w' : ''}"><u><i class="${w}" style="width:${v == null ? 0 : Math.max(2, (v / top2) * 100).toFixed(1)}%"></i></u><span>${fmt(v, d)}${v == null || id === 'fps' || id === 'low1' || id === 'low01' ? '' : `<small>${u}</small>`}</span></div>`;
        return `${open}${top(badge)}<div>${bar('a', a)}${bar('b', b)}</div>${id === 'fps' && state.settings.cardWave ? wave() : ''}</div>`;
      };
      const cardHtml = () => `<div class="sd-card bg-${bg}" id="sdCard" style="--sd-a:${hex(col.a)};--sd-b:${hex(col.b)}">
          ${T.kicker ? `<div class="sd-kicker">${esc(T.kicker)}</div>` : ''}<div class="sd-title"><div><span class="a">${esc(T.a)}</span> <span class="vs">vs</span></div><div class="b">${esc(T.b)}</div></div>${T.sub ? `<div class="sd-sub">${esc(T.sub)}</div>` : ''}
          <div class="sd-legend">${leg(A, 'a', tA)}${leg(B, 'b', tB)}</div>
          ${sel.some((x) => x !== '_') ? `<div class="sd-grid ${two() ? 'two' : ''}">${((full) => lay().map((id, i) => (id === '_' ? `<div class="sd-slot" data-slot="${i}"><span>Empty. Drag a stat here</span></div>` : block(byKey[id], full))).join(''))(fullSet())}</div>` : '<div class="sd-empty">Nothing on the card yet. Click a stat in the menu to add it.</div>'}
          <div class="sd-foot"><span>SysPulse</span><span>${A.cpu || A.specs?.cpu || ''}</span></div></div>`;
      if (!$('#sdCss')) document.head.insertAdjacentHTML('beforeend', `<style id="sdCss">${SD_CSS}</style>`);
      const mine = () => savedCards().find((c) => c.id === state.cardId && c.ids.includes(A.id) && c.ids.includes(B.id));
      const snap = () => ({ ids: [A.id, B.id], text: { a: T.a, b: T.b, sub: T.sub, kicker: T.kicker }, items: [...sel], wide: state.settings.cardWide || [], cols: two() ? 2 : 1, fpsRow: state.settings.cardFpsRow !== false,
        wave: !!state.settings.cardWave, badges: state.settings.cardBadges !== false, bg, colors: { a: col.a, b: col.b }, paint: [hex(col.a), hex(col.b)], fps: [fps(A), fps(B)] });
      // (a saved card: write it again whenever something on it changed)
      const keepCard = () => {
        const c = mine();
        if (!c) return;
        const now = { id: c.id, at: c.at, ...snap() };
        if (JSON.stringify(now) !== JSON.stringify(c)) setSavedCards(savedCards().map((x) => (x.id === c.id ? now : x)));
      };
      const tab = ['stats', 'games', 'look'].includes(state.cardTab) ? state.cardTab : 'stats';
      const field = (k, l) => `<label class="sd-field"><span>${l}</span><input data-t="${k}" value="${esc(T[k] || '')}" maxlength="60"></label>`;
      $('#page').innerHTML = `
        <button class="back" id="back">‹ Back to ${mine() ? 'Saved cards' : 'Compare'}</button>
        <div class="page-head"><div><h1>Comparison card</h1><p>Click a stat on the card to take it off, drag it to move it.${mine() ? ' This card is saved, every change is kept.' : ''}</p></div>${mine() ? '' : '<button class="btn sd-save" id="saveCard" title="Keeps the card in SysPulse, in Sessions, Saved cards. You can open and change it later">Save card</button>'}<div class="grow"></div>
          <div class="head-btns"><button class="btn" id="swap" title="Swap A and B">⇄ Swap</button><button class="btn primary" id="copyPng" title="Copies the card as a picture — then press Ctrl+V in Discord, Messenger, a chat or an email">Copy picture</button><button class="btn" id="savePng">Save picture</button><button class="btn" id="savePdf">Save PDF</button></div></div>
        <div class="sd-layout">
          <div class="sd-wrap" id="sdWrap">${cardHtml()}</div>
          <div class="card sd-side">
            <div class="seg sd-tabs" id="sdTabs">${[['stats', 'Stats'], ['games', 'Names'], ['look', 'Look']].map(([id, l]) => `<button data-tab="${id}" class="${tab === id ? 'on' : ''}">${l}</button>`).join('')}</div>
            <div data-pane="stats" ${tab === 'stats' ? '' : 'hidden'}>
              <div class="sd-sec">On the card</div>
              <div class="sd-pal" id="sdPal"></div>
              <div class="sd-sec">Stats per row</div>
              <div class="sd-rows" id="sdCols">${[1, 2].map((n) => `<button data-cols="${n}" class="${(two() ? 2 : 1) === n ? 'on' : ''}" aria-pressed="${(two() ? 2 : 1) === n}"><span class="sd-mini n${n}" aria-hidden="true">${'<i></i>'.repeat(n === 1 ? 3 : 6)}</span>${n === 1 ? '1 per row' : '2 per row'}</button>`).join('')}</div>
              <div class="sd-toggle" id="sdFpsBox"></div>
              <div class="sd-toggle"><div><b>Show the difference</b><span>32% faster, 5° cooler, Tie</span></div><label class="switch"><input type="checkbox" id="sdBadges" ${state.settings.cardBadges !== false ? 'checked' : ''}><span></span></label></div>
              <div class="sd-toggle"><div><b>Show FPS over time</b><span>The FPS of both sessions as lines, under Average FPS</span></div><label class="switch"><input type="checkbox" id="sdWave" ${state.settings.cardWave ? 'checked' : ''}><span></span></label></div>
            </div>
            <div data-pane="games" ${tab === 'games' ? '' : 'hidden'}>
              ${field('a', '1st name, the bar on top')}${swatches('a')}
              <div class="sd-gap"></div>
              ${field('b', '2nd name, the bar under it')}${swatches('b')}
              <div class="fd sd-bg-note">Colours that wouldn't show on this background are hidden.</div>
            </div>
            <div data-pane="look" ${tab === 'look' ? '' : 'hidden'}>
              <div class="sd-sec">Background</div>${bgPick()}
              ${field('kicker', 'Small text above the names (empty = none)')}${field('sub', 'Small text under the names (empty = none)')}
            </div>
          </div>
        </div>`;
      // every stat there is: the ones on the card are filled, a click adds or takes off
      const drawPal = () => {
        $('#sdPal').innerHTML = CARD.filter(has).map(([id, l]) => `<button class="ov-chip ${sel.includes(id) ? 'on' : ''}" data-add="${id}" aria-pressed="${sel.includes(id)}">${l.replace(' (average)', '').replace(' (max)', ', max').replace(', whole PC ≈', ', whole PC')}</button>`).join('');
        const must = !two() || !!state.settings.cardWave;
        $('#sdFpsBox').innerHTML = `<div><b>Average FPS on its own row</b><span>${!two() ? 'For 2 per row' : must ? 'Always, while FPS over time is on' : 'Bigger than the others'}</span></div><label class="switch"><input type="checkbox" id="sdFpsRow" ${must || state.settings.cardFpsRow !== false ? 'checked' : ''} ${must ? 'disabled' : ''}><span></span></label>`;
        $('#sdFpsBox').classList.toggle('off', must);
      };
      const redraw = () => { $('#sdWrap').innerHTML = cardHtml(); drawPal(); };
      const keep = () => cp.setSettings({ cardItems: sel }).then((x) => (state.settings = x));
      drawPal();
      keepCard();
      new MutationObserver(keepCard).observe($('#sdWrap'), { childList: true });
      $('#back').onclick = () => { if (mine()) { state.savedCards = true; state.compare = null; } state.compareCard = false; render(); };
      const saveNew = async () => {
        const c = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: Date.now(), ...snap() };
        state.cardId = c.id;
        await setSavedCards([c, ...savedCards()]);
        render();
        toast('<b>Card saved</b>. Find it in Sessions, Saved cards.', 5000);
      };
      if ($('#saveCard')) $('#saveCard').onclick = saveNew;
      if (state.newCard) { state.newCard = false; saveNew(); }
      $('#swap').onclick = () => {
        state.compareSwap = !state.compareSwap;
        state.cardText = { ...T, key: [B.id, A.id].join('|'), a: T.b, b: T.a };
        cp.setSettings({ cardColors: { a: col.b, b: col.a } }).then((x) => { state.settings = x; render(); });
      };
      $('#sdPal').onclick = (e) => { const id = e.target.closest('[data-add]')?.dataset.add; if (!id) return; if (sel.includes(id)) dropStat(id); else addStat(id); keep(); redraw(); };
      $('#sdTabs').onclick = (e) => {
        const id = e.target.closest('[data-tab]')?.dataset.tab;
        if (!id) return;
        state.cardTab = id;
        $$('#sdTabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === id));
        $$('.sd-side [data-pane]').forEach((x) => (x.hidden = x.dataset.pane !== id));
      };
      $('#sdCols').onclick = (e) => {
        const n = Number(e.target.closest('[data-cols]')?.dataset.cols);
        if (!n) return;
        $$('#sdCols button').forEach((x) => { const on = Number(x.dataset.cols) === n; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
        // (2 per row: every one you had extended goes back to half. Average FPS follows its own switch)
        const patch = { cardCols: n };
        if (n === 2 && state.settings.cardWide?.length) { sel = sel.filter((x) => x !== '_'); patch.cardWide = []; patch.cardItems = sel; }
        cp.setSettings(patch).then((x) => { state.settings = x; if ($('#sdWrap') === wrap) glide(); });
      };
      $('#sdFpsBox').onchange = (e) => cp.setSettings({ cardFpsRow: e.target.checked }).then((x) => { state.settings = x; if ($('#sdWrap') === wrap) glide('fps'); });
      // taking one off: the rest close up, unless you have left empty places yourself (then everything stays where you put it)
      function dropStat(id) {
        const l = two() ? tidy(lay()) : [...sel];
        sel = two() && l.includes('_') && !ownRow(id) ? tidy(l.map((x) => (x === id ? '_' : x))) : l.filter((x) => x !== id);
      }
      // a new one takes the first empty place
      function addStat(id) {
        const l = two() ? lay() : [...sel], at = two() && !ownRow(id) ? l.indexOf('_') : -1;
        if (at < 0) sel = [...(two() ? tidy(l) : l), id]; else { l[at] = id; sel = tidy(l); }
      }
      // Draw the card again, with every stat gliding from where it was to its new place ("top" passes over the others).
      // One that became wider or narrower changes shape: its bars stretch, its words and numbers slide to their new spot
      const glide = (top) => {
        const spots = () => {
          const m = new Map();
          const card = $('#sdCard');
          m.set('card', { h: card.offsetHeight });
          const add = (k, el) => { const r = el.getBoundingClientRect(); m.set(k, { el, x: r.left, r: r.right, y: r.top, w: r.width, h: r.height, f: parseFloat(getComputedStyle(el).fontSize) }); };
          add('foot', $('#sdWrap .sd-foot'));
          $$('#sdWrap [data-cid]').forEach((b) => {
            const id = b.dataset.cid;
            add(id, b);
            b.querySelectorAll('.sd-h b, .sd-badge, .sd-q u, .sd-q span').forEach((el, i) => add(`${id}/${i}`, el));
          });
          return m;
        };
        const from = spots();
        redraw();
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const to = spots(), opt = { duration: 340, easing: 'cubic-bezier(.22,.8,.25,1)' };
        const resized = (id) => from.has(id) && to.has(id) && Math.abs(from.get(id).w - to.get(id).w) > 1;
        for (const [k, b] of to) {
          const a = from.get(k), id = k.split('/')[0];
          if (!a) continue;
          if (k === 'card') { if (a.h !== b.h) $('#sdCard').animate([{ height: `${a.h}px`, overflow: 'hidden' }, { height: `${b.h}px`, overflow: 'hidden' }], opt); continue; }
          const part = k !== id;
          if (part !== resized(id)) continue; // (a stat moves whole, unless its size changed: then its parts move)
          const z = id === top ? 2 : 1;
          let t, origin = '0 0';
          if (!part) { if (a.x === b.x && a.y === b.y) continue; t = `translate(${a.x - b.x}px, ${a.y - b.y}px)`; }
          else if (b.el.tagName === 'U') t = `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.w / b.w}, ${a.h / b.h})`;
          else if (b.el.closest('.sd-q')) { origin = '100% 0'; t = `translate(${a.r - b.r}px, ${a.y - b.y}px) scale(${a.f / b.f})`; }
          else t = `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(${a.f / b.f})`;
          b.el.animate([{ transform: t, transformOrigin: origin, zIndex: z }, { transform: 'none', transformOrigin: origin, zIndex: z }], opt);
        }
      };
      // Extend / Make half
      const resize = (id) => {
        const wide = !ownRow(id), l = lay(), i = l.indexOf(id);
        if (wide) { const p = colAt(l, i) === 0 ? i + 1 : i - 1; if (l[p] === '_') l.splice(p, 1); } // (it takes the empty place beside it)
        sel = tidy(l);
        const list = (state.settings.cardWide || []).filter((x) => x !== id);
        cp.setSettings({ cardItems: sel, ...(id === 'fps' ? { cardFpsRow: wide } : { cardWide: wide ? [...list, id] : list }) }).then((x) => { state.settings = x; if ($('#sdWrap') === wrap) glide(id); });
      };
      let dragCid = null;
      const wrap = $('#sdWrap');
      wrap.ondragstart = (e) => { const b = e.target.closest('[data-cid]'); if (!b) return; dragCid = b.dataset.cid; e.dataTransfer.setData('text/plain', dragCid); e.dataTransfer.effectAllowed = 'move'; setTimeout(() => dragCid && wrap.classList.add('dragging')); }; // (the empty places show only while you hold one)
      wrap.ondragover = (e) => {
        if (!dragCid) return;
        const t = e.target.closest('[data-cid], [data-slot]');
        $$('#sdWrap .over').forEach((x) => x !== t && x.classList.remove('over'));
        if (t) { e.preventDefault(); if (t.dataset.cid !== dragCid) t.classList.add('over'); }
      };
      wrap.ondragend = () => { dragCid = null; wrap.classList.remove('dragging'); $$('#sdWrap .over').forEach((x) => x.classList.remove('over')); };
      wrap.ondrop = (e) => {
        const t = e.target.closest('[data-cid], [data-slot]');
        e.preventDefault();
        wrap.classList.remove('dragging');
        if (dragCid && t && t.dataset.cid !== dragCid) {
          const l = lay(), i = l.indexOf(dragCid), j = t.dataset.slot ? Number(t.dataset.slot) : l.indexOf(t.dataset.cid);
          if (t.dataset.slot && ownRow(dragCid)) {
            // a whole row can't fit in a half place: it goes right under that row
            const end = j + (colAt(l, j) === 0 ? 2 : 1);
            l.splice(end, 0, dragCid);
            l.splice(i < end ? i : i + 1, 1);
          } else [l[i], l[j]] = [l[j], l[i]];
          sel = two() ? tidy(l) : l;
          keep();
          glide(dragCid);
        }
        dragCid = null;
      };
      $('#sdWrap').onclick = (e) => {
        const size = e.target.closest('[data-size]');
        if (size) return resize(size.dataset.size);
        const b = e.target.closest('[data-cid]');
        if (!b) return;
        const id = b.dataset.cid, before = [...sel];
        dropStat(id);
        const after = sel.join();
        keep();
        redraw();
        // a click by mistake: Undo puts it back in the same place for a few seconds
        toast(`<b>${esc(byKey[id]?.[1] || id)}</b> taken off <button class="btn ov-undo" id="sdUndo">Undo</button>`, 6000);
        $('#sdUndo').onclick = () => {
          $('#toast').hidden = true;
          if ($('#sdWrap') !== wrap || sel.includes(id)) return;
          if (sel.join() === after) sel = before; else addStat(id);
          keep();
          redraw();
        };
      };
      $('.sd-side').onclick = (e) => {
        const g = e.target.closest('[data-bg]');
        if (g) return cp.setSettings({ cardBg: g.dataset.bg }).then((x) => { state.settings = x; render(); });
        const b = e.target.closest('.sd-cols [data-col]');
        if (!b || b.disabled) return;
        col[b.parentElement.dataset.side] = b.dataset.col;
        cp.setSettings({ cardColors: { a: col.a, b: col.b } }).then((x) => (state.settings = x));
        $$('.sd-cols[data-side]').forEach((el) => (el.outerHTML = swatches(el.dataset.side)));
        $('#sdWrap').innerHTML = cardHtml();
      };
      $('#sdWave').onchange = (e) => {
        // (the lines live under Average FPS: put it on the card if it isn't)
        if (e.target.checked && !sel.includes('fps')) { sel.unshift('fps'); keep(); }
        cp.setSettings({ cardWave: e.target.checked }).then((x) => { state.settings = x; redraw(); });
      };
      $('#sdBadges').onchange = (e) => cp.setSettings({ cardBadges: e.target.checked }).then((x) => { state.settings = x; $('#sdWrap').innerHTML = cardHtml(); });
      $('.sd-side').oninput = (e) => { const k = e.target.dataset.t; if (!k) return; T[k] = e.target.value; $('#sdWrap').innerHTML = cardHtml(); };
      const cardFile = () => {
        const el = $('#sdCard');
        const w = el.offsetWidth, h = el.offsetHeight;
        // (the buttons and the "Empty" words are only for you, not for the picture)
        const pic = el.cloneNode(true);
        pic.querySelectorAll('.sd-size, .sd-slot > *').forEach((x) => x.remove());
        return { w, h, html: `<!doctype html><html><head><meta charset="utf-8"><style>${SD_CSS}
          html, body { margin: 0; background: #0e0f11; overflow: hidden; } .sd-card { border-radius: 0; border: 0; min-height: ${h}px; } @page { size: ${w}px ${h}px; margin: 0; }</style></head><body>${pic.outerHTML}</body></html>` };
      };
      const save = async (type) => {
        const p = await cp.exportCard({ ...cardFile(), type, name: `${T.a} vs ${T.b}` });
        if (!p) return;
        toast(`Saved: ${esc(p)} <button class="btn ov-undo" id="showSaved">Show in folder</button>`, 8000);
        $('#showSaved').onclick = () => cp.showFile(p);
      };
      $('#savePdf').onclick = () => save('pdf');
      $('#savePng').onclick = () => save('png');
      $('#copyPng').onclick = async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        b.textContent = 'Copying…';
        try {
          await cp.copyCard(cardFile());
          toast('<b>Copied</b> — press Ctrl+V in Discord, Messenger or any chat to paste the card.', 6000);
        } catch {
          toast("Couldn't copy the card — try Save picture instead.", 6000);
        } finally {
          b.disabled = false;
          b.textContent = 'Copy picture';
        }
      };
      onTick = null;
    }

    const CH = [['fps', 'FPS', '', 0], ['gt', 'GPU temp', '°', 30], ['ct', 'CPU temp', '°', 30], ['sp', 'Power ≈', ' W', 0], ['gl', 'GPU usage', '%', 0], ['gb', 'GPU busy', '%', 0]];
    if (!CH.find((c) => c[0] === state.compareChart)) state.compareChart = 'fps';

    $('#page').innerHTML = `
      <button class="back" id="back">‹ ${state.sessionBack === 'bottleneck' ? 'Bottleneck' : 'All sessions'}</button>
      <div class="page-head"><div><h1>Compare</h1><p>B compared with A — green is better, red is worse.</p></div><div class="grow"></div>
        <button class="btn" id="swap" title="Swap A and B">⇄ Swap</button><button class="btn" id="again">Pick other sessions</button><button class="btn primary" id="mkCard" title="A card with bars, like the ones in GPU comparison videos — choose what's on it, then save it as a PDF or a picture">Make a comparison card</button></div>
      <div class="cmp-heads">${head(A, 'A')}${head(B, 'B')}</div>
      <div class="tiles">
        ${big('Average FPS', fa, fb, ' FPS', 'high', true)}
        ${big('1% low', A.summary?.low1, B.summary?.low1, ' FPS', 'high', true)}
        ${big('GPU temperature max', ga, gb, TU(), 'low', false)}
        ${big('Power usage ≈', pa, pb, ' W', 'low', false)}
      </div>
      <div class="cmp-grid">
        <div class="card"><h2>Numbers</h2><div class="cmp-table"><div class="cmp-row cmp-th"><span></span><b>A</b><b>B</b><span>B vs A</span></div>${rowsHtml}
          <div class="cmp-row"><span>Bottleneck</span><b>${bnText(A)}</b><b>${bnText(B)}</b><span></span></div></div></div>
        <div>
          <div class="card"><h2>Graphics settings</h2><div class="cmp-table"><div class="cmp-row cmp-th"><span></span><b>A</b><b>B</b><span></span></div>${setRows || '<div class="empty">No graphics settings saved for these sessions.</div>'}</div></div>
          <div class="card"><h2>Over time</h2><div class="sub hint">Both sessions from their start, 5-second averages</div>
            <div class="seg cmp-seg" id="cmpSeg">${CH.map(([k, n]) => `<button data-v="${k}" class="${state.compareChart === k ? 'on' : ''}">${n}</button>`).join('')}</div>
            ${legend([{ label: 'A', color: S[0] }, { label: 'B', color: S[1] }])}<div class="chart tall"><canvas id="cmpC"></canvas></div></div>
        </div>
      </div>`;
    $('#back').onclick = () => { state.compare = null; state.compareCard = false; render(); };
    $('#again').onclick = () => { state.compare = null; state.compareCard = false; state.pick = []; render(); };
    $('#swap').onclick = () => { state.compareSwap = !state.compareSwap; render(); };
    $('#mkCard').onclick = () => { state.compareCard = true; state.cardId = null; render(); };
    $('#cmpSeg').onclick = (e) => { const b = e.target.closest('button'); if (b) { state.compareChart = b.dataset.v; render(); } };
    destroyCharts();
    const [k, , unit, sugMin] = CH.find((c) => c[0] === state.compareChart);
    const smooth = (s) => {
      const key = k === 'sp' && !s.samples.some((r) => r.sp != null) ? 'tp' : k; // old sessions: CPU + GPU
      const b = new Map();
      for (const r of s.samples) { if (r[key] == null) continue; const i = Math.floor(r.t / 5); if (!b.has(i)) b.set(i, []); b.get(i).push(r[key]); }
      return [...b.entries()].map(([i, v]) => ({ x: i * 5 + 2.5, y: v.reduce((a, c) => a + c, 0) / v.length }));
    };
    const dA = smooth(A), dB = smooth(B);
    const xMax = Math.max(dA.at(-1)?.x || 0, dB.at(-1)?.x || 0) || undefined;
    const ch = make($('#cmpC'), { series: [{ label: 'A', color: S[0] }, { label: 'B', color: S[1] }], unit, suggestedMin: sugMin, xMode: 'duration', xMin: 0, xMax, ...(unit === '%' ? { min: 0, max: 100 } : {}) });
    ch.data.datasets[0].data = dA;
    ch.data.datasets[1].data = dB;
    ch.update('none');
    charts.push(ch);
    onTick = null;
  }

  // "Ultra / High · DLSS Quality · RT off · 2560 x 1440" — the key settings of a session as small chips
  function tagLine(t) {
    if (!t) return '';
    const parts = [
      t.quality?.length ? t.quality.join(' / ') : null,
      t.upscaling ? (t.upscaling === 'Off' ? 'Upscaling off' : t.upscaling) : null,
      t.rt ? (t.rt === 'Off' ? 'RT off' : t.rt === 'On' ? 'RT on' : t.rt === 'Path tracing' ? t.rt : `RT ${t.rt}`) : null,
      t.fg && t.fg !== 'Off' ? `Frame gen ${t.fg === 'On' ? 'on' : t.fg}` : null,
      t.res || null,
    ].filter(Boolean);
    return parts.map((p) => `<span class="tag">${esc(p)}</span>`).join('');
  }

  const SESSION_CHARTS = [
    { id: 'fps', name: 'FPS', sub: 'Average FPS each second and the 1% low', unit: '', sugMin: 0, series: [['FPS', 'fps'], ['1% low', 'low', true]] },
    { id: 'temps', name: 'Temperatures', sub: '°C over the whole session', unit: '°', sugMin: 30, series: [['CPU', 'ct'], ['GPU core', 'gt'], ['GPU hot spot', 'gh']] },
    { id: 'graphics', name: 'Graphics', panel: true }, // the game's graphics settings + your screenshots (not a chart)
    { id: 'usage', name: 'Usage', sub: 'CPU, GPU and RAM, %', unit: '%', min: 0, max: 100, series: [['CPU', 'cl'], ['GPU', 'gl'], ['RAM', 'rl']] },
    { id: 'vram', name: 'VRAM', sub: 'GB used — near the top, the game may stutter', unit: ' GB', sugMin: 0, vram: true, series: [['VRAM used', 'vrg']] },
    { id: 'power', name: 'Power', sub: 'Watts — whole PC ≈ is an estimate', unit: ' W', sugMin: 0, stats: true,
      series: [['CPU', 'cp'], ['GPU', 'gp'], ['CPU + GPU', 'tp'], ['Whole PC ≈', 'sp']] },
    { id: 'clocks', name: 'Clock speed', sub: 'MHz — CPU = its fastest core', unit: ' MHz', sugMin: 0, stats: true, series: [['CPU', 'cc'], ['GPU', 'gc']] },
    { id: 'latency', name: 'Latency', sub: 'ms — lower feels faster. PC latency: only games with NVIDIA Reflex', unit: ' ms', sugMin: 0, stats: true, series: [['Render latency', 'lat'], ['PC latency (Reflex)', 'pcl']] },
    { id: 'bottleneck', name: 'Bottleneck', sub: '% of each frame each part was busy. Near 100% = that part is the limit', unit: '%', min: 0, max: 100, stats: true, series: [['CPU busy', 'cb'], ['GPU busy', 'gb']], note: BOUND_NOTE },
    { id: 'drives', name: 'Drives', sub: '°C of each SSD — they slow down around 70–80 °C', unit: '°', sugMin: 25, arr: 'dt' },
    { id: 'diskio', name: 'Drive speed', sub: 'MB/s read and written by all drives together — loading screens show as spikes', unit: ' MB/s', sugMin: 0, stats: true, series: [['Read', 'dr'], ['Write', 'dw']] },
    { id: 'battery', name: 'Battery', sub: 'Laptop: battery charge % during the session — green where it went up (charging), red where it went down (on battery)', unit: '%', min: 0, max: 100, laptop: true, series: [['Battery', 'bp']] },
    { id: 'fanrpm', name: 'Fan speed', sub: 'RPM of every fan', unit: '', sugMin: 0, fans: 'rpm' },
    { id: 'fanpct', name: 'Fan duty (BIOS)', sub: 'The % the BIOS / GPU gave each fan', unit: '%', min: 0, max: 100, fans: 'pct' },
    { id: 'curve', name: 'Fan curve (observed)', sub: 'Duty % at each temperature, rebuilt from this session', curve: true },
  ];

  // What held the FPS back in a session, from its saved seconds: share of seconds GPU-bound / CPU-bound / limited
  // gpu / cpu / limit (FPS limit or V-Sync) / fast (processor-bound, but faster than the screen — no real loss)
  const BOUND_NAME = { gpu: 'GPU-bound', cpu: 'CPU-bound', limit: 'At the limit', fast: 'Faster than screen' };
  const BOUND_KEYS = ['gpu', 'cpu', 'limit', 'fast'];
  const boundShort = (k) => ({ gpu: 'GPU', cpu: 'CPU', limit: 'Limit', fast: 'CPU' }[k]);
  function boundShare(rows) {
    const b = rows.filter((r) => r.bn);
    if (b.length < 5) return null;
    const pc = (k) => Math.round((b.filter((r) => r.bn === k).length / b.length) * 100);
    const out = { gpu: pc('gpu'), cpu: pc('cpu'), limit: pc('limit'), fast: pc('fast') };
    out.main = BOUND_KEYS.slice().sort((x, y) => out[y] - out[x])[0];
    return out;
  }
  // what the main result means, in a few words ("V-Sync 240 Hz", "faster than your 240 Hz screen")
  const boundHint = (k, why) => (k === 'limit' ? (why ? ` (${why})` : ' (FPS limit / V-Sync)') : k === 'fast' ? ' — no real loss' : '');
  function boundTile(rows, why) {
    const b = boundShare(rows);
    if (!b) return tile('Bottleneck', '--', '', 'Not recorded (older session)');
    const others = BOUND_KEYS.filter((k) => k !== b.main && b[k] > 0).map((k) => `${BOUND_NAME[k]} ${b[k]}%`).join(' · ');
    return tile('Bottleneck', boundShort(b.main), `${b[b.main]}%`, `${BOUND_NAME[b.main]} ${b[b.main]}% of the time${boundHint(b.main, why)}${others ? ' · ' + others : ''}`, boundChip(b.cpu));
  }

  // Setup → "Leave out menus & loading": a session's FPS numbers without them (menus.js, worked out when it was recorded).
  // Each session can still count them (its own switch, settings.menuKeep).
  const skipsMenus = (s) => !!(state.settings.skipMenus !== false && s?.summary?.play && !(state.settings.menuKeep || {})[s.id]);
  // Scenes (cutscenes, corners, replays): left out too, unless Setup → "Leave out scenes" is off or the session's own switch (settings.sceneKeep) says otherwise
  const skipsScenes = (s) => !!(s?.summary?.playScenes && !((state.settings.sceneKeep || {})[s.id] ?? state.settings.skipScenes === false));
  function playOf(s) {
    const m = s?.summary, a = skipsMenus(s), b = skipsScenes(s);
    return a && b ? m.playBoth || m.playScenes : a ? m.play : b ? m.playScenes : null;
  }
  function playView(s) {
    const p = playOf(s);
    if (!p) return s;
    return { ...s, summary: { ...s.summary, fps: p.fps, avgFps: p.avgFps, low1: p.low1, low01: p.low01 } };
  }
  // Older sessions recorded without the processor's watts (no PawnIO) have a total that is far too low: not shown
  const honestPower = (s) => (s?.samples?.length && !s.samples.some((r) => r.cp != null) && s.samples.some((r) => r.sp != null || r.tp != null)
    ? { ...s, samples: s.samples.map((r) => ({ ...r, sp: null, tp: null })) } : s);
  const getSession = (id) => cp.getSession(id).then((s) => playView(honestPower(s)));
  const listSessions = () => cp.listSessions().then((l) => l.map(playView));

  async function sessionDetail(id) {
    const s = await getSession(id);
    if (!s) {
      state.sessionId = null;
      return render();
    }
    const m = s.summary || {};
    const rows = s.samples;
    // VRAM (graphics card memory): saved every second as MB → GB for the box and the chart (works for old sessions too)
    for (const r of rows) r.vrg = r.vr != null ? Math.round((r.vr / 1024) * 100) / 100 : null;
    const vrams = rows.map((r) => r.vrg).filter((v) => v != null);
    const vramTotalGB = (m.vramTotal || s.vramTotal || last()?.gpu?.vramTotal || 0) / 1024;
    const vramMax = vrams.length ? Math.max(...vrams) : null;
    const vramAvg = vrams.length ? vrams.reduce((a, b) => a + b, 0) / vrams.length : null;
    const boardName = s.hardware?.board || state.status?.static?.board;
    // only fans that actually spun during the session
    const fanIdx = s.fans.map((f, i) => i).filter((i) => !FanNames.phantom(s.fans[i].key, boardName) && rows.some((r) => (r.rpm[i] || 0) > 0));
    const fanName = (i) => FanNames.name(s.fans[i].key, s.fans[i].name, state.settings, boardName);
    const has = (c) => {
      if (c.panel) return true;
      if (c.curve) return (m.curves || []).some((x) => x.points.length);
      if (c.fans) return fanIdx.some((i) => rows.some((r) => r[c.fans][i] != null));
      if (c.arr) return rows.some((r) => (r[c.arr] || []).some((v) => v != null));
      return c.series.some(([, k]) => rows.some((r) => r[k] != null));
    };
    // FPS first; a session without FPS opens on its temperatures (only that one: the next opens on FPS again)
    if (state.chartNoFps || !SESSION_CHARTS.find((c) => c.id === state.sessionChart)) state.sessionChart = 'fps';
    state.chartNoFps = state.sessionChart === 'fps' && !has(SESSION_CHARTS.find((c) => c.id === 'fps'));
    if (state.chartNoFps) state.sessionChart = 'temps';

    $('#page').innerHTML = `
      <button class="back" id="back">‹ ${state.sessionBack === 'bottleneck' ? 'Bottleneck' : 'All sessions'}</button>
      <div class="page-head"><div><h1 id="sName">${esc(s.name || 'Recording…')}</h1><p class="keep">${new Date(s.startedAt).toLocaleString('en-GB')} · ${fmtDur(m.duration || 0)} · ${fmtSize(s.size)}${s.hardware?.cpu ? ' · ' + esc(s.hardware.cpu) : ''}${s.hardware?.gpu ? ' · ' + esc(s.hardware.gpu) : ''}</p></div>
        <div class="grow"></div><div class="head-btns">${hiddenBar('session')}${s.live ? '' : '<button class="btn" id="cmpWith" title="Pick another session to see both side by side">Compare with…</button>'}<button class="btn" id="rename">Rename</button><button class="btn danger" id="del">Delete</button></div></div>
      <div class="tiles one-row many" id="tiles">${ordered('session', [
        // × hides a box, drag a box onto another to swap them (the same for every session)
        ['s-fps', tile('Average FPS', m.avgFps ?? '--', '', m.fps ? `min ${m.fps.min} · max ${m.fps.max}` : '')],
        ['s-low', tile('1% low', m.low1 ?? '--', '', `0.1% low ${m.low01 ?? '--'}`)],
        ['s-cpu', tile('CPU temp', m.cpuTemp ? Math.round(tv(m.cpuTemp.avg)) : '--', TU(), m.cpuTemp ? `avg · max ${Math.round(tv(m.cpuTemp.max))}°` : 'Not available', m.cpuTemp ? tempChip(m.cpuTemp.avg, 'cpu') : '')],
        ['s-gpu', tile('GPU temp', m.gpuTemp ? Math.round(tv(m.gpuTemp.avg)) : '--', TU(), m.gpuTemp ? `avg · max ${Math.round(tv(m.gpuTemp.max))}°` : '', m.gpuTemp ? tempChip(m.gpuTemp.avg, 'gpu') : '')],
        ['s-use', tile('Usage', m.cpuLoad ? Math.round(m.cpuLoad.avg) : '--', '%', `CPU avg · GPU ${m.gpuLoad ? Math.round(m.gpuLoad.avg) + '%' : '--'}`)],
        ['s-pow', (() => {
          // worked out from the saved seconds, so it also works for old sessions (which only have CPU + GPU)
          const st = (k) => { const v = rows.map((r) => r[k]).filter((x) => x != null && x > 0); return v.length ? { avg: v.reduce((a, b) => a + b, 0) / v.length, max: Math.max(...v) } : null; };
          const sp = st('sp'), tp = st('tp');
          // (details of what is measured / estimated: the Power chart)
          return sp ? tile('Power ≈', Math.round(sp.avg), 'W', `whole PC avg · max ${Math.round(sp.max)} W`)
            : tp ? tile('Power', Math.round(tp.avg), 'W', `CPU + GPU avg · max ${Math.round(tp.max)} W`)
            : tile('Power', '--', 'W', 'Not recorded');
        })()],
        ['s-vram', tile('VRAM', vramAvg != null ? vramAvg.toFixed(1) : '--', 'GB', vramAvg != null ? `avg · max ${vramMax.toFixed(1)}${vramTotalGB ? ` of ${Math.round(vramTotalGB)} GB` : ' GB'}` : 'Not recorded',
          vramAvg != null && vramTotalGB && vramAvg / vramTotalGB > 0.9 ? '<span class="status-chip warning" title="Almost full — the game may stutter or lower its textures">●</span>' : '')],
        ['s-bound', boundTile(rows, m.bottleneck?.why)],
        // laptops only: played plugged in or on battery (and how much charge it used)
        ...(() => {
          const b = rows.filter((r) => r.ba != null);
          if (!b.length) return [];
          const onBat = Math.round((b.filter((r) => r.ba === 0).length / b.length) * 100);
          const from = b[0].bp, to = b[b.length - 1].bp;
          return [['s-bat', tile('Power source', onBat >= 50 ? 'Battery' : 'Plug', '', `${onBat ? `on battery ${onBat}% of the time` : 'plugged in all the time'}${from != null && to != null ? ` · ${from}% → ${to}%` : ''}`,
            onBat ? '<span class="status-chip warning" title="Played on battery — most laptops give games less power">●</span>' : '<span class="status-chip good" title="Plugged in — full performance">✓</span>', 'txt')]];
        })(),
      ].map(([id, html]) => [id, hx('session', id, html)]))}</div>
      <div class="split">
        <div class="chart-list"><div class="cl-h">CHARTS</div>${SESSION_CHARTS.filter((c) => !c.laptop || has(c)).map((c) => `<button data-c="${c.id}" class="${state.sessionChart === c.id ? 'on' : ''}" ${has(c) ? '' : 'style="opacity:.45"'}><i></i>${c.name}</button>`).join('')}</div>
        <div><div class="card" id="sCard"></div>
          <div class="card" id="sFansCard"><h2>Fans in this session</h2><div class="sub hint">BIOS setting at the start of the session and the speeds measured during it.</div><div id="sFans"></div></div>
        </div>
      </div>`;

    $('#back').onclick = () => {
      state.sessionId = null;
      if (state.sessionBack) { state.page = state.sessionBack; state.sessionBack = null; }
      render();
    };
    if ($('#cmpWith')) $('#cmpWith').onclick = () => { state.sessionId = null; state.sessionBack = null; state.pick = [id]; state.newCard = false; render(); };
    // delete at once, with Undo for a few seconds (the session waits in the trash until SysPulse restarts)
    $('#del').onclick = async () => {
      const back = state.sessionBack, recording = state.rec.active && state.rec.id === id;
      await cp.deleteSession(id);
      state.sessionId = null;
      if (back) { state.page = back; state.sessionBack = null; }
      render();
      toast(`${recording ? 'Recording stopped, session deleted' : 'Session deleted'} <button class="btn ov-undo" id="sessUndo">Undo</button>`, 8000);
      const u = $('#sessUndo');
      if (u) u.onclick = async () => {
        $('#toast').hidden = true;
        if (!(await cp.restoreSession(id))) return toast('Could not bring the session back');
        Object.assign(state, { page: 'sessions', sessionId: id, sessionBack: back || null });
        render();
        toast('Session back');
      };
    };
    // Electron has no prompt(), so the title turns into a text box
    $('#rename').onclick = () => {
      const h = $('#sName');
      if (h.querySelector('input')) return;
      h.innerHTML = `<input id="nameIn" maxlength="80" style="font:inherit;color:inherit;background:var(--surface-2);border:1px solid var(--accent);border-radius:8px;padding:2px 8px;width:min(520px,60vw)">`;
      const inp = $('#nameIn');
      inp.value = s.name || '';
      inp.focus();
      inp.select();
      const done = async (saveIt) => {
        const name = inp.value.trim();
        if (saveIt && name) {
          await cp.renameSession(id, name);
          s.name = name;
        }
        h.textContent = s.name || 'Recording…';
      };
      inp.onkeydown = (e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
      inp.onblur = () => done(true);
    };
    $$('.chart-list button').forEach((b) => (b.onclick = () => { state.sessionChart = b.dataset.c; state.chartNoFps = false; $$('.chart-list button').forEach((x) => x.classList.toggle('on', x === b)); drawSessionChart(); }));

    // ---- Graphics settings of each game in this session (read from the game's own settings file + measured by PresentMon)
    const games = Object.values(s.games || {}).sort((a, b) => (b.app === m.game) - (a.app === m.game));
    // Changes are shown only for the main settings (clear names like "RT shadows"), never the file's technical ones
    // (like "RT Shadows Quality 3 → 2") — this also cleans up sessions recorded before
    const mainKeys = new Set(games.flatMap((g) => [...(g.items || []), ...(g.end || [])].map((x) => x.k)));
    const mainOnly = (ds) => (ds || []).filter((d) => mainKeys.has(d.k));
    const sessChanges = (s.changes || []).map((c) => ({ ...c, diffs: mainOnly(c.diffs) })).filter((c) => c.diffs.length);
    const gfxFileHtml = !s.games
      ? '<div class="empty">Not saved for this session — graphics settings are recorded for sessions made from now on.</div>'
      : !games.length
        ? '<div class="empty">No game was detected in this session (FPS needs administrator rights and a game in front).</div>'
        : games.map((g) => {
            const endMap = g.changed ? Object.fromEntries((g.end || []).map((x) => [x.k, x.v])) : {};
            const cell = (k, v, extra = '') => `<div class="gs-item"><span>${esc(k)}</span><b>${esc(v)}${extra}</b></div>`;
            const items = g.items.map((x) => cell(x.k, x.v, g.changed && endMap[x.k] != null && endMap[x.k] !== x.v ? ` <em>→ ${esc(endMap[x.k])}</em>` : ''));
            return `<div class="gs-game">${games.length > 1 ? `<h3>${esc(g.game)}</h3>` : ''}
              <div class="sub">${g.items.length ? `From the game's settings file${g.changed && g.items.some((x) => endMap[x.k] != null && endMap[x.k] !== x.v) ? ' — <b>you changed some settings during this session</b> (old → new)' : ''}.` : 'This game\'s settings file is not supported yet — below is only what was measured while it ran.'}</div>
              <div class="gs-grid">${items.join('')}${(g.measured || []).map((x) => cell(x.k, x.v)).join('')}</div>
</div>`;
            // (the full technical list of the file is kept only for spotting changes — it is not shown)
          }).join('');

    const curveMap = Object.fromEntries((m.curves || []).map((c) => [c.key, c]));
    $('#sFans').innerHTML = fanIdx.length
      ? `<table><tr><th>Fan</th><th>Controlled by</th><th>Duty at start</th><th>Average</th><th>Max</th></tr>${fanIdx
          .map((i) => {
            const b = s.bios[i] || {};
            const c = curveMap[s.fans[i].key];
            return `<tr><td><span style="display:inline-block;width:10px;height:3px;border-radius:2px;background:${S[i % 8]};margin-right:8px;vertical-align:middle"></span>${esc(fanName(i))}</td>
              <td>${ctrlText(b.mode, s.fans[i].source)}</td>
              <td>${b.pctAtStart != null ? b.pctAtStart + '%' : '--'} · ${b.rpmAtStart ?? '--'} RPM</td>
              <td>${c?.rpm ? c.rpm.avg + ' RPM' : '--'}</td><td>${c?.rpm ? c.rpm.max + ' RPM' : '--'}</td></tr>`;
          })
          .join('')}</table>`
      : '<div class="empty">No fan data in this session.</div>';

    // Settings that changed since your previous session of this game (e.g. ones the game only saves after a restart)
    function sinceLastHtml() {
      const sl = s.sinceLast && { ...s.sinceLast, diffs: mainOnly(s.sinceLast.diffs) };
      if (!sl || !sl.diffs.length) return '';
      const when = new Date(sl.startedAt).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      return `<div class="chg-list since-last"><div class="fd">Changed since your previous ${esc(sl.game || '')} session (${when}):</div>
        <div class="chg"><b class="chg-n">↺</b><span>${sl.diffs.map((d) => `${esc(d.k)}: ${esc(d.from)} → <b>${esc(d.to)}</b>`).join(' · ')}</span></div></div>`;
    }

    // ---- "Graphics" category: the 5 key settings (filled in from the game's file, you can change them),
    //      your screenshots, and every setting read from the game's file
    function drawGraphics(box) {
      const auto = s.autoTags || {};
      const own = { ...(s.tags || {}) };
      const cur = (k) => own[k] ?? auto[k];
      const QUAL = ['Low', 'Medium', 'High', 'Very High', 'Ultra', 'Epic', 'Max'];
      const UPS = ['Off', 'DLAA', 'DLSS Quality', 'DLSS Balanced', 'DLSS Performance', 'DLSS Ultra Performance', 'FSR Quality', 'FSR Balanced', 'FSR Performance',
        'XeSS Quality', 'XeSS Balanced', 'XeSS Performance', 'TSR'];
      const src = (k) => own[k] != null ? `<button class="key-reset" data-reset="${k}" title="Use what the game's settings file says">↺ automatic</button>`
        : auto[k] != null ? '<span class="key-auto">from the game file</span>' : '<span class="key-auto">not set</span>';
      const chips = (k, opts, multi) => {
        const v = cur(k);
        const sel = multi ? v || [] : v;
        const all = [...opts, ...(multi ? sel : sel ? [sel] : []).filter((x) => !opts.includes(x))];
        return all.map((o) => `<button class="key-chip ${(multi ? sel.includes(o) : sel === o) ? 'on' : ''}" data-k="${k}" data-v="${esc(o)}">${esc(o)}</button>`).join('');
      };
      const ups = cur('upscaling');
      // "Edit by hand" off (default): only what was read from the game's file is shown, no buttons.
      // On: you can pick / change each of the 5 yourself.
      const manual = !!state.settings.gfxManual;
      const KEYS = [['quality', 'Quality'], ['upscaling', 'Upscaling'], ['rt', 'Ray tracing'], ['fg', 'Frame generation'], ['res', 'Resolution']];
      const shown = (k) => { const v = cur(k); return Array.isArray(v) ? v.join(' / ') : v; };
      const anyKnown = KEYS.some(([k]) => shown(k));
      const readOnly = `<div class="gs-grid key-read">${KEYS.map(([k, l]) => `<div class="gs-item"><span>${l}</span><b>${esc(shown(k) || '—')}</b></div>`).join('')}</div>
        ${anyKnown ? '' : '<div class="fd" style="margin-top:8px">This game\'s settings file isn\'t supported yet, so nothing could be read. Turn on <b>Edit by hand</b> to set them yourself.</div>'}`;
      const editor = `<div class="key-grid">
            <div class="kl">Quality ${src('quality')}</div><div class="key-chips">${chips('quality', QUAL, true)}</div>
            <div class="kl">Upscaling ${src('upscaling')}</div><div class="key-chips"><select class="key-in" data-sel="upscaling"><option value="">—</option>${[...UPS, ...(ups && !UPS.includes(ups) ? [ups] : [])].map((o) => `<option ${o === ups ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>
            <div class="kl">Ray tracing ${src('rt')}</div><div class="key-chips">${chips('rt', ['Off', 'Low', 'Medium', 'High', 'Ultra', 'Path tracing'])}</div>
            <div class="kl">Frame generation ${src('fg')}</div><div class="key-chips">${chips('fg', ['Off', 'On', '2x', '3x', '4x'])}</div>
            <div class="kl">Resolution ${src('res')}</div><div class="key-chips"><input class="key-in" data-in="res" list="resList" placeholder="e.g. 2560 x 1440" value="${esc(cur('res') || '')}">
              <datalist id="resList"><option>1920 x 1080</option><option>2560 x 1440</option><option>3440 x 1440</option><option>3840 x 2160</option></datalist></div>
          </div>`;
      box.innerHTML = `
        <div class="gfx-sec"><div class="page-head" style="margin:0"><div><h2>Graphics settings</h2>
          <div class="sub hint">The 5 that matter most for FPS, read by themselves from the game's settings file when the game is supported.${manual ? ' Change any of them, e.g. pick two qualities for a mix like Ultra / High.' : ''}</div></div>
          <div class="grow"></div><span style="font-weight:600;font-size:13px">Edit by hand</span><label class="switch" title="Show the buttons to set these yourself"><input type="checkbox" id="gfxManual" ${manual ? 'checked' : ''}><span></span></label></div>
          ${manual ? editor : readOnly}${sinceLastHtml()}</div>
        <div class="gfx-sec"><div class="page-head" style="margin:0"><div><h3>Screenshots</h3><div class="sub hint">Add pictures of the game's settings menu (or anything else) to remember exactly how it was set.</div></div><div class="grow"></div><button class="btn" id="addShots">+ Add screenshots</button></div>
          <div class="shots" id="shots">${(s.shots || []).length ? '' : '<div class="fd">No screenshots yet.</div>'}</div></div>
        <div class="gfx-sec"><h3>Main settings from the game's file</h3>${gfxFileHtml}</div>`;
      const save = (patch) => cp.setSessionTags(id, patch).then(() => {
        Object.assign(own, patch);
        for (const k of Object.keys(patch)) if (patch[k] == null) delete own[k];
        s.tags = { ...own };
        drawGraphics(box);
      });
      box.onclick = async (e) => {
        const ch = e.target.closest('.key-chip');
        if (ch) {
          const k = ch.dataset.k, v = ch.dataset.v;
          if (k === 'quality') {
            const q = [...(cur('quality') || [])];
            const i = q.indexOf(v);
            if (i >= 0) q.splice(i, 1); else q.push(v);
            const ordered = q.slice(-3).sort((a, b) => QUAL.indexOf(b) - QUAL.indexOf(a)); // best first, at most 3
            return save({ quality: ordered });
          }
          return save({ [k]: v });
        }
        const rs = e.target.closest('[data-reset]');
        if (rs) return save({ [rs.dataset.reset]: null });
        if (e.target.closest('#addShots')) {
          const shots = await cp.addSessionShots(id);
          if (shots) { s.shots = shots; drawGraphics(box); toast('Screenshots added to this session'); }
          return;
        }
        const del = e.target.closest('.shot .x');
        if (del) {
          e.stopPropagation();
          if (!confirm('Remove this screenshot from the session?')) return;
          s.shots = await cp.deleteSessionShot(id, del.dataset.name);
          return drawGraphics(box);
        }
        const sh = e.target.closest('.shot');
        if (sh) {
          const lb = document.createElement('div');
          lb.className = 'lightbox';
          lb.innerHTML = `<img src="${sh.querySelector('img').src}">`;
          lb.onclick = () => lb.remove();
          document.body.appendChild(lb);
        }
      };
      if (manual) {
        $('[data-sel="upscaling"]', box).onchange = (e) => save({ upscaling: e.target.value || null });
        $('[data-in="res"]', box).onchange = (e) => save({ res: e.target.value.trim() || null });
      }
      $('#gfxManual', box).onchange = (e) => cp.setSettings({ gfxManual: e.target.checked }).then((st) => { state.settings = st; drawGraphics(box); });
      // load the screenshots (they live next to the session file)
      for (const name of s.shots || []) {
        cp.sessionShot(id, name).then((url) => {
          if (!url || !$('#shots')) return;
          const d = document.createElement('div');
          d.className = 'shot';
          d.innerHTML = `<img src="${url}" alt=""><button class="x" data-name="${esc(name)}" title="Remove">✕</button>`;
          $('#shots').appendChild(d);
        });
      }
    }

    // "CPU: average 4,520 MHz · max 4,850 · min 3,610" — the exact numbers of each line of the chart
    function statsLine(c) {
      const parts = c.series.map(([label, k]) => {
        const v = rows.map((r) => r[k]).filter((x) => x != null && x > 0);
        if (!v.length) return '';
        const f = (x) => Math.round(x).toLocaleString('en-GB');
        return `<span><b>${esc(label)}:</b> average ${f(v.reduce((a, b) => a + b, 0) / v.length)}${c.unit} · max ${f(Math.max(...v))} · min ${f(Math.min(...v))}</span>`;
      }).filter(Boolean);
      // RAM speed doesn't change while playing, so it's one fixed line under the clock speeds
      if (c.id === 'clocks') {
        const hw = { ...(state.status?.static || {}), ...(s.hardware || {}) };
        if (hw.ramMTs) parts.push(`<span><b>RAM:</b> ${hw.ramMTs.toLocaleString('en-GB')} MT/s = ${Math.round(hw.ramMTs / 2).toLocaleString('en-GB')} MHz${hw.ramType ? ' ' + esc(hw.ramType) : ''}${hw.ramRatedMTs && hw.ramRatedMTs !== hw.ramMTs ? ` (rated ${hw.ramRatedMTs})` : ''}</span>`);
      }
      return parts.length ? `<div class="chart-stats">${parts.join('')}</div>` : '';
    }

    // Setup → Leave out menus: under the FPS charts, what was left out and a switch for this session (in case it got it wrong)
    const menuRow = () => {
      const total = (parts) => { const by = {}; for (const x of parts) by[Menus.NAMES[x.k]] = (by[Menus.NAMES[x.k]] || 0) + (x.b - x.a); return Object.entries(by).map(([k, sec]) => `${k} ${fmtDur(Math.round(sec))}`).join(' · '); };
      const row = (id, parts, kept, p, look, tip) => `<div class="menu-row"><div><i class="mr-sw ${id === 'menuKeep' ? 'menu' : 'scene'}"></i><b>${kept ? 'Counted in the FPS' : 'Left out of the FPS'}:</b> ${total(parts)}${look ? ` <span class="fd">(${look})</span>` : ''}
          <div class="fd">${kept ? `Without ${id === 'menuKeep' ? 'them' : 'these scenes'}: ` : 'Now: '}${p.avgFps} FPS average, 1% low ${p.low1}${p.approx ? ' (approx.)' : ''}. ${tip}</div></div>
        <label class="switch" title="Leave these parts out of this session's FPS"><input type="checkbox" id="${id}" ${kept ? '' : 'checked'}><span></span></label><span class="fd">Leave out</span></div>`;
      const now = playOf(s), a = skipsMenus(s), b = skipsScenes(s);
      return (state.settings.skipMenus !== false && m.play ? row('menuKeep', m.pauses || [], !a, a ? now : (b && m.playBoth) || m.play, '', 'Wrong? Use the switch.') : '')
        + (m.playScenes ? row('sceneKeep', m.scenes, !b, b ? now : (a && m.playBoth) || m.playScenes, b ? '' : 'striped on the chart', 'Cutscenes, corners, replays and videos. Wrong? Use the switch.') : '');
    };
    // (true / false per session: settings are merged, so a removed key would stay on)
    const menuKeepSwitch = () => {
      for (const id of ['menuKeep', 'sceneKeep']) {
        const k = $('#' + id);
        if (k) k.onchange = () => { k.disabled = true; cp.setSettings({ [id]: { [s.id]: !k.checked } }).then((x) => { state.settings = x; render(); }); };
      }
    };
    function drawSessionChart() {
      destroyCharts();
      $('#sCard').onclick = null;
      const c = SESSION_CHARTS.find((x) => x.id === state.sessionChart);
      const box = $('#sCard');
      // the fans table only belongs to the fan charts (Fan speed, Fan duty, Fan curve)
      $('#sFansCard').hidden = !(c.fans || c.curve);
      if (c.panel) return drawGraphics(box);
      if (!has(c)) {
        box.innerHTML = `<h2>${c.name}</h2><div class="empty">No data for this chart in this session.${c.id === 'fps' || c.id === 'frametime' ? ' FPS needs administrator rights and a game in the foreground.' : c.fans || c.curve ? ' Motherboard fans need administrator + PawnIO.' : c.arr || c.id === 'diskio' ? ' Drives are recorded since this version, and need administrator.' : ''}</div>`;
        return;
      }
      if (c.curve) {
        const spun = new Set(fanIdx.map((i) => s.fans[i].key));
        const curves = (m.curves || []).filter((x) => x.points.length && spun.has(x.key));
        const ser = curves.map((x) => {
          const i = s.fans.findIndex((f) => f.key === x.key);
          return { label: `${fanName(i)} (${x.driver})`, color: S[i % 8] };
        });
        box.innerHTML = `<h2>${c.name}</h2>${subHtml(`${cTxt(c.sub)}. Motherboard fans follow the CPU temperature, GPU fans follow the GPU temperature.`)}${legend(ser)}<div class="chart tall"><canvas id="sc"></canvas></div>`;
        const ch = make($('#sc'), { type: 'scatter', series: ser, unit: '%', min: 0, max: 100, xUnit: TU(), xTitle: cTxt('Temperature (°C)') });
        ch.data.datasets.forEach((ds, k) => (ds.data = curves[k].points.map((p) => ({ x: p.temp, y: p.pct }))));
        ch.update('none');
        charts.push(ch);
        return;
      }
      let ser, getters;
      if (c.fans) {
        const idx = fanIdx.filter((i) => rows.some((r) => r[c.fans][i] != null));
        ser = idx.map((i) => ({ label: fanName(i), color: S[i % 8] }));
        getters = idx.map((i) => (r) => r[c.fans][i]);
      } else if (c.arr) {
        // one line per drive (s.drives keeps their names in the same order as each second's values)
        const list = s.drives || [];
        const idx = list.map((_, i) => i).filter((i) => rows.some((r) => r[c.arr]?.[i] != null));
        ser = idx.map((i) => ({ label: list[i].name, color: S[i % 8] }));
        getters = idx.map((i) => (r) => r[c.arr]?.[i] ?? null);
      } else {
        const avail = c.series.filter(([, k]) => rows.some((r) => r[k] != null));
        ser = avail.map(([label, , dash]) => ({ label, dash, color: S[c.series.findIndex((x) => x[0] === label)] }));
        getters = avail.map(([, k]) => (r) => r[k]);
      }
      const steps = [1, 3, 5, 10];
      box.innerHTML = `<div class="page-head" style="margin:0 0 4px"><div><h2>${c.name}</h2>${subHtml(cTxt(c.sub))}</div><div class="grow"></div>
          <span class="ctl-grp"><span class="range-l">Zoom</span><div class="seg" id="zoomSeg" title="Zoom in on the time, then drag the chart left or right">${[1, 2, 4].map((v) => `<button data-v="${v}" class="${state.sessionZoom === v ? 'on' : ''}">x${v}</button>`).join('')}</div></span>
          <span class="ctl-grp"><span class="range-l">One point every</span><div class="seg" id="stepSeg" title="Average the data over a few seconds — fewer, smoother points">${steps.map((v) => `<button data-v="${v}" class="${state.sessionStep === v ? 'on' : ''}">${v} s</button>`).join('')}</div></span></div>
        ${legend(ser)}${c.stats ? statsLine(c) : ''}<div class="chart tall"><canvas id="sc"></canvas></div>
        <div class="zbar" id="zbar" title="Drag, or use the mouse wheel on the chart, to move along the session" ${state.sessionZoom > 1 ? '' : 'hidden'}><div class="zthumb" id="zthumb"></div></div>${c.note ? `<div class="chart-note hint">${lineIc('bulb', 'tip')} ${c.note}</div>` : ''}`;
      $('#zoomSeg').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const z = Number(b.dataset.v), mid = state.sessionPan + 1 / (2 * state.sessionZoom); // keep the middle where it was
        state.sessionPan = state.sessionZoom === 1 ? 0 : mid - 1 / (2 * z); // (from x1: start at the beginning)
        state.sessionZoom = z;
        drawSessionChart();
      };
      $('#stepSeg').onclick = (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        state.sessionStep = Number(b.dataset.v);
        drawSessionChart();
      };
      // Average every N seconds into one point
      const step = state.sessionStep;
      let pts = rows, gets = getters, getX = (r) => r.t;
      if (step > 1) {
        const buckets = new Map();
        for (const r of rows) {
          const k = Math.floor(r.t / step);
          if (!buckets.has(k)) buckets.set(k, []);
          buckets.get(k).push(r);
        }
        pts = [...buckets.entries()].map(([k, rs]) => ({
          t: k * step + step / 2,
          v: getters.map((g) => {
            const vals = rs.map(g).filter((x) => x != null);
            return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
          }),
        }));
        getX = (p) => p.t;
        gets = getters.map((_, i) => (p) => p.v[i]);
      }
      // Menus, loading screens, Alt+Tab (Setup → Leave out menus): grey bands on the FPS charts, with their name on top
      // Scenes (cutscenes, corners, replays): striped while they count, a bluish grey when left out (the menus are a plain grey)
      const fpsChart = c.id === 'fps' || c.id === 'frametime';
      const menuParts = fpsChart && state.settings.skipMenus !== false ? m.pauses || [] : [], sceneParts = fpsChart ? m.scenes || [] : [];
      const parts = [...menuParts, ...sceneParts], menuChart = parts.length > 0;
      const out = [...(skipsMenus(s) ? menuParts : []), ...(skipsScenes(s) ? sceneParts : [])]; // the parts that don't count now
      const GREY = { menu: '172, 170, 167', scene: '118, 131, 154' }, greyOf = (p) => (sceneParts.includes(p) ? GREY.scene : GREY.menu);
      const menuBands = {
        id: 'menuBands',
        beforeDatasetsDraw(chart) {
          if (!menuChart) return;
          const { ctx, chartArea: a, scales: { x } } = chart;
          ctx.save();
          for (const p of parts) {
            let x0 = Math.max(a.left, x.getPixelForValue(p.a)), x1 = Math.min(a.right, x.getPixelForValue(p.b));
            if (x1 - x0 < 5) { const mid = (x0 + x1) / 2; x0 = Math.max(a.left, mid - 2.5); x1 = Math.min(a.right, mid + 2.5); } // (short parts in a long session: still visible)
            if (x1 <= x0) continue;
            if (sceneParts.includes(p) && !out.includes(p)) {
              ctx.save();
              ctx.beginPath(); ctx.rect(x0, a.top, x1 - x0, a.bottom - a.top); ctx.clip();
              ctx.fillStyle = `rgba(${GREY.scene}, 0.08)`; ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
              ctx.strokeStyle = `rgba(${GREY.scene}, 0.36)`; ctx.lineWidth = 1; ctx.beginPath();
              const h = a.bottom - a.top;
              for (let q = Math.floor((x0 - h) / 9) * 9; q < x1; q += 9) { ctx.moveTo(q, a.bottom); ctx.lineTo(q + h, a.top); }
              ctx.stroke(); ctx.restore();
            } else {
              ctx.fillStyle = `rgba(${greyOf(p)}, 0.26)`;
              ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top);
            }
            ctx.font = window.cpCanvasFont(600, 11);
            if (x1 - x0 > Math.max(46, ctx.measureText(Menus.NAMES[p.k] || '').width + 8)) {
              ctx.fillStyle = document.documentElement.dataset.app === 'white' ? 'rgba(60, 63, 70, 0.8)' : 'rgba(200, 200, 206, 0.75)'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
              ctx.fillText(Menus.NAMES[p.k] || '', (x0 + x1) / 2, a.top + 6);
            }
          }
          ctx.restore();
        },
      };
      // Graphics settings you changed while recording: a dashed line at that moment, with a number (details below the chart)
      const changes = sessChanges;
      const markers = {
        id: 'gfxChanges',
        afterDatasetsDraw(chart) {
          if (!changes.length) return;
          const { ctx, chartArea: a, scales: { x } } = chart;
          ctx.save();
          changes.forEach((chg, i) => {
            const px = x.getPixelForValue(chg.t);
            if (px < a.left || px > a.right) return;
            const css = getComputedStyle(document.documentElement), col = (n, d) => css.getPropertyValue(n).trim() || d;
            ctx.strokeStyle = col('--accent', '#ff5a1f');
            ctx.setLineDash([5, 4]); ctx.lineWidth = 1.5;
            ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = col('--accent-fill', ctx.strokeStyle);
            ctx.beginPath(); ctx.arc(px, a.top + 9, 9, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = col('--accent-edge', 'transparent'); ctx.lineWidth = 1; ctx.stroke(); // (thin edge when the colour would hardly show)
            ctx.fillStyle = col('--on-accent', '#fff'); ctx.font = window.cpCanvasFont(700, 11); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(String(i + 1), px, a.top + 9.5);
          });
          ctx.restore();
        },
      };
      box.insertAdjacentHTML('beforeend', sinceLastHtml());
      if (menuChart) { box.insertAdjacentHTML('beforeend', menuRow()); menuKeepSwitch(); }
      if (changes.length) box.insertAdjacentHTML('beforeend', `<div class="chg-list"><div class="fd">Graphics settings changed during this session:</div>${changes.map((chg, i) =>
        `<div class="chg"><b class="chg-n">${i + 1}</b><span class="chg-t">${fmtDur(chg.t)}</span><span>${chg.diffs.map((d) => `${esc(d.k)}: ${esc(d.from)} → <b>${esc(d.to)}</b>`).join(' · ')}</span></div>`).join('')}</div>`);
      // (VRAM chart: the top of the chart = the card's whole memory, so you see how close to full it got)
      const ch = make($('#sc'), { series: ser, unit: c.unit, min: c.min, max: c.vram && vramTotalGB ? Math.ceil(vramTotalGB) : c.max, suggestedMin: c.sugMin, xMode: 'duration', xMin: 0, xMax: rows.length ? rows[rows.length - 1].t : 1, plugins: [markers, menuBands] });
      if (step > 1) ch.data.datasets.forEach((ds) => { ds.pointRadius = 2.5; ds.pointBackgroundColor = ds.borderColor; });
      // battery: green where it went up (charging), red where it went down (on battery)
      if (c.id === 'battery') colorUpDown(ch.data.datasets[0]);
      if (out.length) ch.data.datasets.forEach((ds) => {
        const base = ds.borderColor;
        ds.segment = { ...(ds.segment || {}), borderColor: (cx) => { const p = out.find((q) => Menus.inAny(cx.p0.parsed.x, [q]) || Menus.inAny(cx.p1.parsed.x, [q])); return p ? `rgba(${greyOf(p)}, 0.65)` : base; } };
      });
      setData(ch, pts, getX, gets);
      charts.push(ch);
      zoomable(ch, rows.length ? rows[rows.length - 1].t : 1);
    }
    // Zoom x2 / x4: show part of the session; drag the chart or the bar under it to move left / right
    function zoomable(ch, end) {
      const cv = ch.canvas, bar = $('#zbar'), thumb = $('#zthumb');
      const apply = () => {
        const z = state.sessionZoom;
        state.sessionPan = Math.min(Math.max(0, state.sessionPan), 1 - 1 / z);
        ch.options.scales.x.min = z > 1 ? state.sessionPan * end : 0;
        ch.options.scales.x.max = z > 1 ? (state.sessionPan + 1 / z) * end : end;
        ch.update('none');
        thumb.style.width = 100 / z + '%';
        thumb.style.left = state.sessionPan * 100 + '%';
        cv.style.cursor = z > 1 ? 'grab' : '';
      };
      apply();
      // drag: the chart moves with the mouse (like a map); the bar's handle moves the other way round
      const drag = (el, sign, width) => el.addEventListener('pointerdown', (e) => {
        if (state.sessionZoom === 1 || e.button !== 0) return;
        const x0 = e.clientX, p0 = state.sessionPan, w = width();
        el.setPointerCapture(e.pointerId);
        if (el === cv) cv.style.cursor = 'grabbing';
        const move = (ev) => { state.sessionPan = p0 + (sign * (ev.clientX - x0)) / w; apply(); };
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); apply(); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      });
      drag(cv, -1, () => (ch.chartArea.right - ch.chartArea.left) * state.sessionZoom);
      drag(thumb, 1, () => bar.clientWidth);
      // click on the bar: jump there
      bar.addEventListener('pointerdown', (e) => {
        if (e.target === thumb) return;
        const r = bar.getBoundingClientRect();
        state.sessionPan = (e.clientX - r.left) / r.width - 1 / (2 * state.sessionZoom);
        apply();
      });
      // the wheel with the mouse on a zoomed chart (or the bar under it): up = forward in the session, down = back.
      // The side wheel / tilting the wheel / a touchpad sideways move it too. At either end it just stops: the page
      // scrolls only with the mouse off the chart.
      const wheel = (e) => {
        if (state.sessionZoom === 1) return;
        let d = e.deltaX || -e.deltaY;
        if (!d) return;
        if (e.deltaMode === 1) d *= 40; else if (e.deltaMode === 2) d *= 400; // (lines / pages → pixels)
        e.preventDefault();
        const max = 1 - 1 / state.sessionZoom, was = state.sessionPan;
        if ((d < 0 && was <= 0) || (d > 0 && was >= max)) return; // (already at the start / end)
        state.sessionPan += d / ((ch.chartArea.right - ch.chartArea.left) * state.sessionZoom);
        apply();
      };
      cv.addEventListener('wheel', wheel, { passive: false });
      bar.addEventListener('wheel', wheel, { passive: false });
    }
    drawSessionChart();
    onTick = null;
  }

  // ---------------- overlay settings
  pages.overlay = () => {
    const { ITEMS, byId, COLS, ROWS } = window.OverlayItems;
    // each style keeps its own items, corner, size, background and colours: cur() = the settings of the chosen style
    const cur = () => window.OverlayItems.ovConf(state.settings.overlay);
    const o = cur();
    let items = o.items.filter((x) => byId[x.id]).map((x) => ({ ...x })); // (items that no longer exist are left out)
    const corners = [['top-left', 'Top left'], ['top-right', 'Top right'], ['bottom-left', 'Bottom left'], ['bottom-right', 'Bottom right']];
    // Boxes = each item in its own box (the default); Line = all in one thin line; Panel = one narrow panel with an FPS graph;
    // Cards = each item in a small card with a graph
    const styles = [['boxes', 'Boxes', 'Each item in its own small box'], ['line', 'Line', 'Everything in one thin line — takes the least space'],
      ['panel', 'Panel', 'One narrow panel: your graphics card and processor on top, big FPS with a graph, the rest in rows'],
      ['cards', 'Cards', 'Each item in a small card with a graph of the last minute']];
    const style = () => state.settings.overlay.style || 'boxes';
    // "With color": one row per part, 8 colours to pick from
    const PARTS = [['fps', 'FPS'], ['gpu', 'GPU'], ['cpu', 'CPU'], ['ram', 'RAM'], ['bat', 'Battery']];
    const partColors = () => { const p = { ...window.OverlayItems.DEF_COLORS, ...(cur().colors || {}) }; if (window.OverlayItems.BAT_OFF.includes(p.bat)) p.bat = window.OverlayItems.DEF_COLORS.bat; return p; };
    const colorRows = () => PARTS.map(([g, l]) => `<div class="ov-color-row"><span class="ov-color-k" style="color:${window.OverlayItems.COLORS.find((c) => c[0] === partColors()[g])[2]}">${l}</span>
      <div class="accent-pick">${window.OverlayItems.COLORS.map(([id, name, c]) => g === 'bat' && window.OverlayItems.BAT_OFF.includes(id)
        ? `<button class="accent-sw" disabled title="${name} — kept for the low battery warning" style="--c:${c};--t:#141416"></button>`
        : `<button class="accent-sw ${partColors()[g] === id ? 'on' : ''}" data-part="${g}" data-col="${id}" title="${name}" style="--c:${c};--t:#141416">${partColors()[g] === id ? '✓' : ''}</button>`).join('')}</div></div>`).join('');
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>In-game overlay</h1><p${PANEL ? ' class="keep"' : ''}>${PANEL ? `Quick settings — press <span class="kbd">${esc(hk().panel || 'Esc')}</span> or Esc to close` : 'Small boxes on top of your game, like the NVIDIA overlay. Mouse clicks go through them to the game.'}</p></div>
        <div class="grow"></div><label class="switch" title="Show overlay (${esc(hk().overlay)})"><input type="checkbox" id="ovVis" ${o.visible ? 'checked' : ''}><span></span></label><span style="font-weight:600">Show overlay</span>
        ${PANEL ? '<button class="btn panel-close" id="panelClose" title="Close (Esc)">✕</button>' : ''}</div>
      ${state.settings.fsWarnHidden ? '' : `<div class="banner fs-warn" id="fsWarn">${lineIc('warn')}<div><b>Doesn't show in Exclusive fullscreen.</b> Set your game to <b>Borderless</b> or <b>Windowed fullscreen</b> in its video settings.${PANEL ? '' : ' <button class="linkish fs-more" id="fsMore">Why, and what else to check ›</button>'}</div><button class="fs-x" id="fsX" title="Got it — don't show this again (the full tip stays at the bottom of this page)">✕</button></div>`}
      <div class="card">
        <div class="ov-top"><div class="ov-steps"><div class="ov-side">
          <div><div class="ov-step"><b>1</b> Choose the style</div><div class="seg" id="ovStyle">${styles.map(([v, l, t]) => `<button data-v="${v}" title="${t}" class="${style() === v ? 'on' : ''}">${l}</button>`).join('')}</div><div class="ov-tip">Each style keeps its own items, corner, size and colours.</div></div>
          <div id="ovScreenStep" class="ov-step-screen" hidden><div class="ov-step"><b>2</b> Choose the screen</div><div class="seg" id="ovDisp"></div><div class="ov-tip">If it's turned off or unplugged, the overlay moves to the main screen and comes back by itself.</div></div>
          <div class="ov-step-corner"><div class="ov-step"><b id="ovNumCorner">2</b> Choose the corner</div><div class="ov-tip">The corner of the screen the overlay sits in. The arrows below move it a little from there.</div><div class="seg" id="ovPos">${corners.map(([v, l]) => `<button data-v="${v}" class="${o.position === v ? 'on' : ''}">${l}</button>`).join('')}</div>
            <div class="ov-nudge" id="ovNudge" title="Click = 10 px, hold to keep moving, Shift + click = 50 px"><span class="fd ov-nudge-lab">Move it a little</span><span class="ov-arrows"><button data-nx="-1" aria-label="Left">←</button><button data-ny="-1" aria-label="Up">↑</button><button data-ny="1" aria-label="Down">↓</button><button data-nx="1" aria-label="Right">→</button></span><span class="ov-nudge-row2"><button class="ov-reset" id="ovOffReset">Back to the corner</button><span class="fd" id="ovOff"></span></span></div></div>
          </div>
          <div class="ov-step-items"><div class="ov-step"><b id="ovNumItems">3</b> <span id="ovStep3">Drag each item into a box</span></div><div class="ov-tip" id="ovHelp">Click an item on the screen to take it off. Drop on a full box to swap.</div><span class="fd ov-corner-hint">Click a corner of the screen to move the overlay there</span></div>
        </div>
        <div class="ov-screen ${o.position}" id="ovScreen">
          <div class="ov-screen-label">YOUR SCREEN</div>
          ${corners.map(([v, l]) => `<button class="ov-corner" data-v="${v}" title="Move the overlay to this corner of the screen" ${o.position === v ? 'hidden' : ''}>${l}</button>`).join('')}
          <div class="ov-grid ov-editor ${o.noBg ? 'nobg' : ''}" id="ovGrid" style="--op:${o.opacity}"></div>
          <div id="ovStyled" hidden></div>
        </div></div>
        <div class="ov-palette-h">Not on the overlay — drag onto the screen or click to add</div>
        <div class="ov-palette" id="ovPal"></div>
        <div class="ov-look">
        <div class="field"><div><div class="fl">No background</div><div class="fd">Only the numbers, with a dark outline so you can read them</div></div><label class="switch"><input type="checkbox" id="ovNoBg" ${o.noBg ? 'checked' : ''}><span></span></label></div>
        <div class="field" id="ovOpRow" ${o.noBg ? 'style="opacity:.4;pointer-events:none"' : ''}><div><div class="fl">Black background</div><div class="fd">How dark the background is</div></div><input type="range" id="ovOp" min="0.2" max="1" step="0.05" value="${o.opacity}" style="--p:${(o.opacity - 0.2) / 0.8 * 100}%"></div>
        <div class="field"><div><div class="fl">Size</div><div class="fd">Smaller or bigger on the screen</div></div><input type="range" id="ovSc" min="0.6" max="1.6" step="0.1" value="${o.scale}" style="--p:${(o.scale - 0.6) * 100}%"></div>
        <div class="field"><div><div class="fl">Colours</div><div class="fd">FPS, GPU, CPU and RAM each in their own colour, or all white</div></div><div class="seg" id="ovColor"><button data-v="0" class="${o.color === false ? 'on' : ''}">No color</button><button data-v="1" class="${o.color !== false ? 'on' : ''}">With color</button></div></div>
        <div class="ov-colors" id="ovColors" ${o.color === false ? 'hidden' : ''}>${colorRows()}</div>
        </div>
      </div>
      <div class="card hk-card ${PANEL && hkFolded() ? 'folded' : ''}">
        ${PANEL ? `<button class="hk-fold" id="hkFold" aria-expanded="${!hkFolded()}"><span class="hk-arrow"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span><h2>Keyboard shortcuts</h2></button>` : '<h2>Keyboard shortcuts</h2>'}
        <div class="field hk-row"><div><div class="fl">Start / stop recording</div><div class="fd">Works inside games too. ${state.settings.recSound !== false ? 'You hear 1 beep when it starts, 2 when it stops (Setup → Recording sound).' : 'No beep: Recording sound is off in Setup.'} <span id="hkSt-record"></span></div></div><button class="btn hk-btn" data-hk="record">${esc(hk().record)}</button></div>
        <div class="field hk-row"><div><div class="fl">Show / hide overlay</div><div class="fd">Click the button, then press the keys you want. <span id="hkSt-overlay"></span></div></div><button class="btn hk-btn" data-hk="overlay">${esc(hk().overlay)}</button></div>
        <div class="field hk-row"><div><div class="fl">Overlay settings in the game</div><div class="fd">Opens these overlay settings in a small window on top of the game. <span id="hkSt-panel"></span></div></div><button class="btn hk-btn" data-hk="panel">${esc(hk().panel || 'Off')}</button></div>
      </div>
      <div class="banner fs-tip" id="fsTip"><div><b>Fullscreen games:</b> the overlay shows on top of games in <b>Borderless</b>, <b>Windowed</b>, and in most modern <b>Fullscreen</b> games (Windows 11 runs them like borderless).
        It can't show in old-style <b>Exclusive fullscreen</b> — there Windows hides every other window. Even NVIDIA's overlay only shows there because it hooks into the game itself. If you don't see it in a game:
        <br>1. In the game's video settings choose <b>Borderless</b> / <b>Windowed fullscreen</b>.
        <br>2. Keep Windows' <b>Optimizations for windowed games</b> on (Settings → System → Display → Graphics).
        <br>3. Don't tick <b>Disable fullscreen optimizations</b> in the game's .exe → Properties → Compatibility.
        <br>The record shortcut and its beep work in every mode, even when the overlay is hidden.</div></div>`;

    if ($('#fsX')) $('#fsX').onclick = () => { $('#fsWarn').remove(); cp.setSettings({ fsWarnHidden: true }).then((x) => (state.settings = x)); };
    if ($('#fsMore')) $('#fsMore').onclick = () => $('#fsTip')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    // (items, corner, size, background, colours go to the chosen style; the rest — shown, screen, style — is for all)
    const save = (patch) => {
      const top = {}, mine = {};
      for (const k in patch) (window.OverlayItems.PER_STYLE.includes(k) ? mine : top)[k] = patch[k];
      if (Object.keys(mine).length) top.styles = { [style()]: mine };
      return cp.setSettings({ overlay: top }).then((s) => (state.settings = s));
    };
    // Screen picker: "Main screen" + one button per screen (numbered left to right, like Windows)
    const drawDisplays = async () => {
      if (ovDisplaysSeen) paintDisplays(ovDisplaysSeen);
      const ds = (await cp.displays?.()) || [];
      const same = JSON.stringify(ds) === JSON.stringify(ovDisplaysSeen);
      ovDisplaysSeen = ds;
      if (!same) paintDisplays(ds);
    };
    const paintDisplays = (ds) => {
      const want = state.settings.overlay.screen || 'main';
      const box = $('#ovDisp');
      if (!box) return;
      const many = ds.length >= 2; // one screen: nothing to choose, no step for it
      $('#ovScreenStep').hidden = !many;
      $('#ovNumCorner').textContent = many ? 3 : 2;
      $('#ovNumItems').textContent = many ? 4 : 3;
      if (!many) return;
      box.innerHTML = `<button data-scr="main" class="${want === 'main' ? 'on' : ''}">Main screen</button>` + ds.map((d) =>
        `<button data-scr="${esc(d.id)}" data-label="${esc(d.label || '')}" class="${want === d.id ? 'on' : ''}" title="${esc([d.label, d.res, d.primary ? 'main screen' : ''].filter(Boolean).join(' · '))}">${d.internal ? 'Laptop screen' : d.label ? `${d.n} · ${esc(d.label)}` : `Screen ${d.n}`}</button>`).join('');
      box.onclick = (e) => {
        const b = e.target.closest('[data-scr]');
        if (!b) return;
        save({ screen: b.dataset.scr, screenLabel: b.dataset.label || null }).then(() => paintDisplays(ovDisplaysSeen || ds));
      };
    };
    drawDisplays();
    const saveItems = () => save({ items: items.map((x) => ({ ...x })) });
    const at = (c, r) => items.find((x) => x.c === c && x.r === r);

    const chip = (id, s) => {
      const def = byId[id];
      const val = (s && def.get(s, state.settings)) || { v: id === 'rec' ? '0:00' : '--', cls: id === 'rec' ? 'rec' : '' };
      return `<div class="ov-item ${val.big ? 'big' : ''} ${val.cls || ''} ${window.OverlayItems.partClass(id)}" draggable="true" data-id="${id}" title="${esc(def.name + (def.tip ? ': ' + def.tip : ''))}&#10;Click to take it off.">
        <span class="ov-k">${def.k}</span><span class="ov-v">${val.v}${val.u ? `<small>${val.u}</small>` : ''}</span><button class="ov-x" data-rm="${id}" title="Remove">×</button></div>`;
    };
    function draw() {
      const s = last();
      const cells = [];
      for (let r = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++) {
          const it = at(c, r);
          cells.push(`<div class="ov-cell" data-c="${c}" data-r="${r}">${it ? chip(it.id, s) : ''}</div>`);
        }
      $('#ovGrid').innerHTML = cells.join('');
      const placed = new Set(items.map((x) => x.id));
      const now = last();
      // (items this PC can't measure, e.g. the hot spot of RTX 50 cards, aren't offered)
      const noLaptop = (d) => d.laptop && now && !d.has(now);
      $('#ovPal').innerHTML = ITEMS.filter((d) => !placed.has(d.id) && (!d.has || !now || d.has(now) || d.laptop))
        .map((d) => noLaptop(d)
          ? `<button class="ov-chip off" data-off="${d.id}" title="Works only on laptops">${d.name}</button>`
          : `<button class="ov-chip" draggable="true" data-id="${d.id}" title="${esc(d.tip || '')}">${d.name}</button>`).join('') || '<span class="fd">Everything is on the overlay.</span>';
      drawPreview();
    }
    // Line and Panel: in the same place as the boxes, the line / panel itself, as it looks in the game.
    // Drag an item onto another to swap them, drag it down to remove it, × removes it too.
    function drawPreview() {
      const st = style(), boxes = st === 'boxes';
      $('#ovStep3').textContent = boxes ? 'Drag each item into a box' : 'Add, remove and order the items';
      $('#ovHelp').textContent = boxes ? 'Click an item on the screen to take it off. Drop on a full box to swap.'
        : st === 'cards' ? 'Like the boxes: drag each card into a box. Drop on another card to swap them. Click a card to take it off.'
        : st === 'panel' ? 'Click or drag an item from below to add it. Click it on the screen to take it off. Drag one onto another to swap them — onto another part (e.g. CPU onto GPU) to swap the whole parts.'
        : 'Click or drag an item from below to add it. Drag one onto another to swap them. Click it on the screen to take it off.';
      $('#ovScreen').classList.toggle('styled', !boxes);
      $('#ovGrid').hidden = !boxes;
      window.OverlayItems.applyColors($('#ovGrid'), cur(), state.settings);
      window.OverlayItems.applyColors($('#ovStyled'), cur(), state.settings);
      const el = $('#ovStyled');
      el.hidden = boxes;
      const s = last();
      if (boxes || !s) return placeCorners();
      const ov = { ...cur(), items };
      el.className = 'ov-' + st + (ov.noBg ? ' nobg' : '');
      el.style.setProperty('--op', ov.opacity);
      const tmp = document.createElement('div');
      tmp.innerHTML = (st === 'line' ? window.OverlayItems.renderLine(ov, s, state.settings, true)
        : st === 'cards' ? window.OverlayItems.renderCards(ov, s, state.settings, state.history.slice(-60), true)
        : window.OverlayItems.renderPanel(ov, s, state.settings, state.history.slice(-60).map((r) => (r.fps ? r.fps.fps : null)), true))
        || '<span class="fd">Nothing on the overlay yet — click an item below.</span>';
      tmp.querySelectorAll('[data-id]').forEach((x) => {
        x.draggable = true;
        const d = byId[x.dataset.id];
        x.title = (d ? d.name + (d.tip ? ': ' + d.tip : '') : '') + '\nClick to take it off, drag it onto another to swap.';
      });
      // change only what is different (the numbers, a graph line, a warning colour) — the rest stays,
      // so a tooltip or the hover under the mouse isn't lost every second
      morph(el, tmp);
      fitPreview();
    }
    // Line / Panel / Cards bigger than the screen picture (e.g. a long line): shown smaller, so all of it fits
    function fitPreview() {
      const sc = $('#ovScreen'), el = $('#ovStyled');
      if (!sc || !el || el.hidden) return;
      const pos = cur().position;
      el.style.transform = '';
      const k = Math.min(1, (sc.clientWidth - 24) / el.offsetWidth, (sc.clientHeight - 24) / el.offsetHeight);
      el.style.transformOrigin = `${pos.startsWith('bottom') ? 'bottom' : 'top'} ${pos.endsWith('right') ? 'right' : 'left'}`;
      el.style.transform = k < 1 ? `scale(${k})` : '';
      placeCorners();
    }
    // The corners you can click on the screen picture. Where the overlay itself covers a corner, its button
    // moves next to the overlay (or above / below it), so every corner can always be clicked
    function placeCorners() {
      const sc = $('#ovScreen'), box = style() === 'boxes' ? $('#ovGrid') : $('#ovStyled');
      if (!sc || !box) return;
      const S = sc.getBoundingClientRect(), b = box.getBoundingClientRect(), M = 12, GAP = 10;
      const W = sc.clientWidth, H = sc.clientHeight, R = { l: b.left - S.left, r: b.right - S.left, t: b.top - S.top, b: b.bottom - S.top };
      const hits = (x, y, w, h, q) => x < q.r + GAP - 2 && x + w > q.l - GAP + 2 && y < q.b + GAP - 2 && y + h > q.t - GAP + 2;
      const put = [], moved = [];
      $$('#ovScreen .ov-corner').forEach((el) => {
        el.hidden = el.dataset.v === cur().position;
        const w = el.offsetWidth, h = el.offsetHeight; // (0 = the small window, which has the corner buttons instead)
        if (el.hidden || !w) return;
        const right = el.dataset.v.endsWith('right'), bottom = el.dataset.v.startsWith('bottom');
        const p = { el, w, h, bottom, x: right ? W - M - w : M, y: bottom ? H - M - h : M };
        if (!hits(p.x, p.y, w, h, R)) return put.push(p);
        const nx = right ? R.l - GAP - w : R.r + GAP, ny = bottom ? R.t - GAP - h : R.b + GAP;
        if (nx >= M && nx + w <= W - M) p.x = nx; else if (ny >= M && ny + h <= H - M) p.y = ny;
        moved.push(p);
      });
      for (const p of moved) {
        for (let i = 0; i < 3 && put.some((q) => hits(p.x, p.y, p.w, p.h, { l: q.x, r: q.x + q.w, t: q.y, b: q.y + q.h })); i++) p.y += (p.bottom ? -1 : 1) * (p.h + GAP);
        put.push(p);
      }
      put.forEach((p) => { p.el.style.left = p.x + 'px'; p.el.style.top = p.y + 'px'; });
    }
    function morph(a, b) {
      const an = [...a.childNodes], bn = [...b.childNodes];
      if (an.length !== bn.length) { a.replaceChildren(...bn); return; }
      an.forEach((x, i) => {
        const y = bn[i];
        if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return x.replaceWith(y);
        if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
        for (const at of [...x.attributes]) if (!y.hasAttribute(at.name)) x.removeAttribute(at.name);
        for (const at of [...y.attributes]) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
        morph(x, y);
      });
    }
    // For Line / Panel a new item goes to the end of the order: the first free box after the last used one
    const nextFree = () => {
      const key = window.OverlayItems.orderKey(cur()); // (the same order as the line / panel, in every corner)
      const cells = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cells.push({ c, r });
      cells.sort((a, b) => key(a) - key(b));
      const lastUsed = items.reduce((m, x) => Math.max(m, key(x)), -1);
      return cells.find((p) => key(p) > lastUsed && !at(p.c, p.r)) || cells.find((p) => !at(p.c, p.r)) || null;
      return null;
    };
    draw();

    // ---- drag & drop
    let dragId = null;
    const page = $('#page');
    on(page, 'dragstart', (e) => {
      const el = e.target.closest('[data-id]');
      if (!el) return;
      dragId = el.dataset.id;
      e.dataTransfer.setData('text/plain', dragId);
      e.dataTransfer.effectAllowed = 'move';
    });
    on(page, 'dragover', (e) => {
      if (!dragId) return;
      const cell = e.target.closest('.ov-cell') || e.target.closest('#ovStyled [data-id]') || e.target.closest('#ovStyled .cd-slot');
      const pal = e.target.closest('#ovPal');
      const styled = e.target.closest('#ovScreen.styled');
      if (cell || pal || styled) e.preventDefault();
      $$('#ovScreen .over').forEach((x) => x !== cell && x.classList.remove('over'));
      if (cell) cell.classList.add('over');
    });
    on(page, 'dragend', () => {
      dragId = null;
      $$('#ovScreen .over').forEach((x) => x.classList.remove('over'));
    });
    on(page, 'drop', (e) => {
      if (!dragId) return;
      e.preventDefault();
      const cell = e.target.closest('.ov-cell');
      const from = items.find((x) => x.id === dragId);
      const styled = e.target.closest('#ovScreen.styled');
      if (styled) {
        // Line / Panel: onto another item = swap the two; a new item goes to the end
        const slot = e.target.closest('#ovStyled .cd-slot');
        if (slot) {
          // Cards: onto an empty box = the card goes there, like the boxes
          const p = { c: Number(slot.dataset.c), r: Number(slot.dataset.r) };
          if (from) Object.assign(from, p); else items.push({ id: dragId, ...p });
          dragId = null;
          draw();
          return saveItems();
        }
        const tgt = e.target.closest('#ovStyled [data-id]');
        const other = tgt && items.find((x) => x.id === tgt.dataset.id);
        const { partOf, partOrder } = window.OverlayItems;
        const pa = from && partOf(from.id), pb = other && partOf(other.id);
        if (style() === 'panel' && pa && pb && pa !== pb) {
          // Panel: onto an item of another part (e.g. CPU temp onto GPU usage) = the two whole parts change places
          const order = partOrder(cur()), i = order.indexOf(pa), j = order.indexOf(pb);
          [order[i], order[j]] = [order[j], order[i]];
          dragId = null;
          return save({ partOrder: order }).then(draw);
        }
        if (from && other && other !== from) [from.c, from.r, other.c, other.r] = [other.c, other.r, from.c, from.r];
        else if (!from) {
          const p = nextFree();
          if (!p) { dragId = null; return toast('The overlay is full — remove something first.'); }
          items.push({ id: dragId, ...p });
        }
      } else if (cell) {
        const c = Number(cell.dataset.c), r = Number(cell.dataset.r);
        const other = at(c, r);
        if (other && other.id !== dragId) {
          if (from) { other.c = from.c; other.r = from.r; } // swap places
          else items = items.filter((x) => x !== other); // the old one goes back down
        }
        if (from) { from.c = c; from.r = r; } else items.push({ id: dragId, c, r });
      } else if (e.target.closest('#ovPal')) {
        items = items.filter((x) => x.id !== dragId);
      }
      dragId = null;
      draw();
      saveItems();
    });
    on(page, 'click', (e) => {
      // a click on an item that is on the overlay (or its ×) takes it off — back to the list below
      const placed = e.target.closest('#ovGrid .ov-item[data-id], #ovStyled [data-id]');
      const rm = e.target.closest('[data-rm]') || placed;
      if (rm) {
        const id = rm.dataset.rm || rm.dataset.id;
        const gone = items.find((x) => x.id === id);
        items = items.filter((x) => x.id !== id);
        draw();
        saveItems();
        // a click by mistake: Undo puts it back in the same place for a few seconds
        if (!gone) return;
        toast(`<b>${esc(byId[id]?.name || id)}</b> taken off <button class="btn ov-undo" id="ovUndo">Undo</button>`, 6000);
        $('#ovUndo').onclick = () => {
          $('#toast').hidden = true;
          if (items.some((x) => x.id === id)) return;
          const p = at(gone.c, gone.r) ? (style() === 'boxes' || style() === 'cards' ? null : nextFree()) : gone;
          if (!p) return toast('That place is taken now — drag it back from the list.');
          items.push({ id, c: p.c, r: p.r });
          draw();
          saveItems();
        };
        return;
      }
      const off = e.target.closest('.ov-chip.off');
      if (off) return toast(`<b>${esc(byId[off.dataset.off].name.replace(/ \(laptop\)$/, ''))}</b> works only on laptops: this PC has no battery.`);
      const add = e.target.closest('.ov-chip');
      if (add) {
        // put it in the free box closest to the corner
        const right = cur().position.endsWith('right');
        const bottom = cur().position.startsWith('bottom');
        const free = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) if (!at(c, r)) free.push({ c, r, d: (right ? COLS - 1 - c : c) + (bottom ? ROWS - 1 - r : r) * 1.1 });
        free.sort((a, b) => a.d - b.d);
        const p = style() === 'boxes' || style() === 'cards' ? free[0] : nextFree(); // (cards: in the free box closest to the corner, like the boxes)
        if (!p) return toast('The overlay is full — remove something first.');
        items.push({ id: add.dataset.id, c: p.c, r: p.r });
        draw();
        saveItems();
      }
    });

    $('#ovVis').onchange = (e) => save({ visible: e.target.checked });
    if (PANEL) $('#panelClose').onclick = () => cp.closePanel();
    if (PANEL) $('#hkFold').onclick = () => {
      const card = $('#hkFold').closest('.hk-card'), hide = !card.classList.contains('folded');
      card.classList.toggle('folded', hide);
      $('#hkFold').setAttribute('aria-expanded', String(!hide));
      cp.setSettings({ panelHkHidden: hide }).then((x) => (state.settings = x));
    };

    // ---- keyboard shortcuts: click a button, then press the new keys
    const showHkStatus = async () => {
      const st = await cp.hotkeyStatus();
      for (const name of ['record', 'overlay', 'panel']) {
        const el = $(`#hkSt-${name}`);
        if (!el) continue;
        el.innerHTML = st[name] === 'ok' ? '<b class="hk-ok">✓ Works</b>' : st[name] === 'taken' ? '<b class="hk-bad">✗ Another program already uses these keys — pick others</b>' : '';
      }
    };
    showHkStatus();
    const keyName = (code) => {
      let m;
      if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
      if ((m = /^Digit(\d)$/.exec(code))) return m[1];
      if ((m = /^Numpad(\d)$/.exec(code))) return 'num' + m[1];
      if (/^F\d{1,2}$/.test(code)) return code;
      return { Space: 'Space', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' }[code] || null;
    };
    let capturing = null;
    const stopCapture = async (btn, label) => {
      capturing = null;
      btn.classList.remove('capturing');
      btn.textContent = label;
      await cp.pauseHotkeys(false);
      showHkStatus();
    };
    $$('.hk-btn').forEach((btn) => (btn.onclick = async () => {
      if (capturing) return;
      capturing = btn.dataset.hk;
      btn.classList.add('capturing');
      btn.textContent = 'Press the keys… (Esc = cancel)';
      await cp.pauseHotkeys(true);
    }));
    // left without choosing (another page, another program): the shortcuts work again
    pageAC.signal.addEventListener('abort', () => { if (capturing) { capturing = null; cp.pauseHotkeys(false); } });
    on(window, 'blur', () => { if (capturing) stopCapture($(`.hk-btn[data-hk="${capturing}"]`), hk()[capturing]); });
    on(window, 'keydown', async (e) => {
      if (!capturing) return;
      e.preventDefault();
      const btn = $(`.hk-btn[data-hk="${capturing}"]`);
      if (e.code === 'Escape') return stopCapture(btn, hk()[capturing]);
      const key = keyName(e.code);
      if (!key) return; // only a modifier so far — wait for the real key
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
      if (!mods.length && !/^F\d/.test(key)) {
        btn.textContent = 'Add Ctrl / Alt / Shift (or use an F key)';
        return;
      }
      const acc = [...mods, key].join('+');
      if (Object.entries(hk()).some(([k, v]) => k !== capturing && v === acc)) {
        btn.textContent = 'Already used for the other shortcut';
        return;
      }
      const name = capturing;
      state.settings = await cp.setSettings({ hotkeys: { ...hk(), [name]: acc } });
      stopCapture(btn, acc);
    });
    $('#ovStyle').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      // the page is drawn again with that style's own items, corner, size and colours
      save({ style: b.dataset.v }).then(render);
    };
    $('#ovColor').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('#ovColor button').forEach((x) => x.classList.toggle('on', x === b));
      $('#ovColors').hidden = b.dataset.v === '0';
      save({ color: b.dataset.v === '1' }).then(draw);
    };
    $('#ovColors').onclick = (e) => {
      const b = e.target.closest('[data-col]');
      if (!b) return;
      save({ colors: { ...partColors(), [b.dataset.part]: b.dataset.col } }).then(() => { $('#ovColors').innerHTML = colorRows(); draw(); });
    };
    $('#ovNoBg').onchange = (e) => {
      $('#ovGrid').classList.toggle('nobg', e.target.checked);
      $('#ovOpRow').style.cssText = e.target.checked ? 'opacity:.4;pointer-events:none' : '';
      save({ noBg: e.target.checked }).then(drawPreview);
    };
    $$('#ovOp, #ovSc').forEach((s) => s.addEventListener('input', () => s.style.setProperty('--p', (s.value - s.min) / (s.max - s.min) * 100 + '%')));
    $('#ovOp').oninput = (e) => {
      $('#ovGrid').style.setProperty('--op', e.target.value);
      save({ opacity: Number(e.target.value) }).then(drawPreview);
    };
    $('#ovSc').oninput = (e) => save({ scale: Number(e.target.value) });
    $('#ovPos').onclick = $('#ovScreen').onclick = (e) => {
      const b = e.target.closest('#ovPos button, .ov-corner');
      if (!b) return;
      const old = cur().position, nu = b.dataset.v;
      // Mirror the layout, so the item that was next to the edge stays next to the edge
      if (old.endsWith('right') !== nu.endsWith('right')) items.forEach((x) => (x.c = COLS - 1 - x.c));
      if (old.startsWith('bottom') !== nu.startsWith('bottom')) items.forEach((x) => (x.r = ROWS - 1 - x.r));
      $$('#ovPos button').forEach((x) => x.classList.toggle('on', x.dataset.v === nu));
      $('#ovScreen').className = 'ov-screen ' + nu;
      save({ position: nu, items: items.map((x) => ({ ...x })), offset: { x: 0, y: 0 } }).then(() => { draw(); drawOff(); });
    };
    // ---- move it a little from its corner with the arrows (10 px a click, Shift = 50 px, hold = keeps going).
    // The wall: up to the screen's edge on the corner's side, at most a quarter of the screen away from the corner
    // (SysPulse checks it again against the real screen when it places the overlay)
    const offNow = () => ({ x: 0, y: 0, ...(cur().offset || {}) });
    const offClamp = (o) => {
      const pos = cur().position, m = 16, wx = Math.round(screen.width / 4), wy = Math.round(screen.height / 4);
      const c = (v, side, wall) => Math.max(side === 'start' ? -m : -wall, Math.min(side === 'end' ? m : wall, v));
      return { x: c(o.x, pos.endsWith('right') ? 'end' : pos.endsWith('center') ? 'mid' : 'start', wx), y: c(o.y, pos.startsWith('bottom') ? 'end' : 'start', wy) };
    };
    const drawOff = () => {
      const o = offNow(), el = $('#ovOff');
      if (!el) return;
      const part = (v, a, b) => (v ? `${Math.abs(v)} px ${v < 0 ? a : b}` : '');
      el.textContent = [part(o.x, 'left', 'right'), part(o.y, 'up', 'down')].filter(Boolean).join(' · ') || 'in the corner';
      $('#ovOffReset').disabled = !o.x && !o.y; // (always there, so nothing moves)
      // (an arrow that would only push against the wall is greyed out)
      $$('#ovNudge [data-nx],#ovNudge [data-ny]').forEach((b) => {
        const t = offClamp({ x: o.x + Number(b.dataset.nx || 0), y: o.y + Number(b.dataset.ny || 0) });
        b.disabled = t.x === o.x && t.y === o.y;
      });
    };
    let offSave = null;
    const nudge = (dx, dy) => {
      const o = offNow(), nu = offClamp({ x: o.x + dx, y: o.y + dy });
      if (nu.x === o.x && nu.y === o.y) return;
      state.settings.overlay.styles = { ...(state.settings.overlay.styles || {}), [style()]: { ...((state.settings.overlay.styles || {})[style()] || {}), offset: nu } };
      drawOff();
      clearTimeout(offSave);
      offSave = setTimeout(() => save({ offset: nu }), 60);
    };
    let hold = null;
    const stopHold = () => { clearTimeout(hold); clearInterval(hold); hold = null; };
    $('#ovNudge').onpointerdown = (e) => {
      const b = e.target.closest('[data-nx],[data-ny]');
      if (!b || b.disabled) return;
      const k = e.shiftKey ? 50 : 10, go = () => nudge(Number(b.dataset.nx || 0) * k, Number(b.dataset.ny || 0) * k);
      go();
      stopHold();
      hold = setTimeout(() => (hold = setInterval(go, 70)), 350);
    };
    on(window, 'pointerup', stopHold);
    on(window, 'blur', stopHold);
    $('#ovOffReset').onclick = () => { clearTimeout(offSave); save({ offset: { x: 0, y: 0 } }).then(drawOff); };
    drawOff();
    // live values in the preview (only while not dragging)
    // (not while a mouse button is down: redrawing the line / panel would swallow a click on × or the start of a drag)
    on(window, 'resize', () => { fitPreview(); placeCorners(); });
    let mouseDown = false;
    on(page, 'mousedown', () => (mouseDown = true));
    on(window, 'mouseup', () => (mouseDown = false));
    onTick = () => {
      if (dragId) return;
      if (!mouseDown) drawPreview();
      const s = last();
      $$('#ovGrid .ov-item').forEach((el) => {
        const val = byId[el.dataset.id].get(s, state.settings);
        if (val) el.querySelector('.ov-v').innerHTML = `${val.v}${val.u ? `<small>${val.u}</small>` : ''}`;
      });
    };
  };

  // ---------------- specs (hardware only, no live readings)
  const RAM_MAKERS = [[/^CM/, 'Corsair'], [/^F[345]-/, 'G.Skill'], [/^(KF|KHX|KVR)/, 'Kingston'], [/^(BL|CT)/, 'Crucial'], [/^(HX|HMA|HMT)/, 'SK hynix'], [/^M3|^M4/, 'Samsung'], [/^TF|^TL/, 'TeamGroup']];
  const MON_MAKERS = {
    // laptop panel makers
    BOE: 'BOE', AUO: 'AU Optronics', LGD: 'LG Display', SDC: 'Samsung Display', CMN: 'Innolux', IVO: 'InfoVision', SHP: 'Sharp', CSO: 'CSOT', TMA: 'Tianma', NCP: 'Nanosys', APP: 'Apple',
    SAM: 'Samsung', AOC: 'AOC', GSM: 'LG', DEL: 'Dell', ACR: 'Acer', AUS: 'ASUS', BNQ: 'BenQ', MSI: 'MSI', HPN: 'HP', LEN: 'Lenovo', GBT: 'Gigabyte', PHL: 'Philips', VSC: 'ViewSonic', AOU: 'AOC' };
  // Who built the graphics card (PCI subsystem vendor ID)
  const CARD_MAKERS = { '1043': 'ASUS', '1462': 'MSI', '1458': 'Gigabyte', '3842': 'EVGA', '19DA': 'ZOTAC', '1569': 'Palit', '196E': 'PNY', '10DE': 'NVIDIA (Founders Edition)',
    '1682': 'XFX', '148C': 'PowerColor', '1DA2': 'Sapphire', '7377': 'Colorful', '1B4C': 'KFA2 / Galax', '1849': 'ASRock', '17AA': 'Lenovo', '1028': 'Dell', '103C': 'HP',
    '8086': 'Intel', '1002': 'AMD (reference)', '1ACC': 'Point of View', '1B0A': 'Inno3D', '174B': 'Sapphire', '1787': 'HIS', '1554': 'Inno3D', '10B0': 'Gainward', '1EAE': 'XFX', '1E50': 'Gainward' };
  const ramMaker = (m) => (m.maker && !/unknown|undefined/i.test(m.maker) ? m.maker : (RAM_MAKERS.find(([re]) => re.test(m.part || '')) || [, ''])[1]);

  // ---------------- Bottleneck: is the processor or the graphics card holding your games back — at 1080p, 1440p and 4K?
  // Three levels, each row says which one it is:
  //   Measured          — your sessions at the resolution you played (what really happened)
  //   From your sessions — other resolutions worked out from your own sessions: the card's time per frame changes with the
  //                        number of pixels, the processor's doesn't; the processor's FPS comes from the seconds where it was
  //                        the limit (or, if there were none, the parts table)
  //   Estimate          — no sessions yet: the parts table only (hwdb.js)
  const RES_CLASSES = [{ id: '1080', label: '1080p', px: 1920 * 1080 }, { id: '1440', label: '1440p', px: 2560 * 1440 }, { id: '2160', label: '4K', px: 3840 * 2160 }];
  const GPU_EXP = 0.85; // the card's time per frame grows a bit slower than the number of pixels
  const BAL_LO = 0.42, BAL_HI = 0.58; // the bar within 8% of its middle = "Balanced — good"
  // the balance bar starts from its middle: to the left = the processor limits, to the right = the graphics card limits.
  // Each half goes from 0 to 100% "holds you back", so the bar is as long as the % next to it. The green zone in the middle
  // is "balanced": up to BAL_PCT % (the same as BAL_LO - BAL_HI: 0.58 = one part gives 28% fewer FPS than the other).
  const BAL_PCT = (2 - 1 / BAL_HI) * 100;
  const BAR_ZONE = `<i class="bn-zone" style="left:${50 - BAL_PCT / 2}%;width:${BAL_PCT}%"></i>`;
  const resOf = (s) => {
    const m = /(\d{3,5})\s*x\s*(\d{3,5})/i.exec(s?.tags?.res || '');
    return m ? { w: +m[1], h: +m[2], px: +m[1] * +m[2] } : null;
  };
  const classOf = (r) => (!r ? null : r.h <= 1200 ? '1080' : r.h <= 1700 ? '1440' : '2160');

  // How much the slower part holds you back: the FPS you lose because of it, in % of what the other part could give
  // (never counted above the FPS limit / target). 82 FPS from the card, 100 from the processor → the card, 18%.
  // sure: 'yes' = both measured · 'least' = the processor can do at least this much, so the card's loss is at least this
  // (and the processor's at most this) · 'about' = the processor's FPS comes from the parts table
  const heldBack = (gpuFps, cpuFps, lim, from) => {
    if (!(gpuFps > 0) || !(cpuFps > 0)) return null;
    const part = gpuFps <= cpuFps ? 'gpu' : 'cpu', could = Math.min(Math.max(gpuFps, cpuFps), lim);
    const least = from === 'busy' || from === 'at least';
    // (the processor reaches the limit for sure: then the card's loss up to it is exact)
    return { part, pct: Math.max(0, 1 - Math.min(gpuFps, cpuFps) / could) * 100, sure: least ? (part === 'gpu' && cpuFps >= lim ? 'yes' : 'least') : from === 'yours' ? 'yes' : 'about' };
  };
  // "18%" · "about 18%" · "at least 18%" (graphics card) / "up to 18%" (processor) — '' when there is nothing to say
  const heldTxt = (part, pct, sure) => (Math.round(pct) < 1 ? '' : `${sure === 'yes' ? '' : sure === 'about' ? 'about ' : part === 'gpu' ? 'at least ' : 'up to '}${Math.round(pct)}%`);

  // one game → what limits it at a resolution: { gpuFps, cpuFps, cpuFrom, fps, verdict: 'gpu' | 'cpu' | 'balanced' | 'limit' }
  // (target = the most FPS that counts for you: your screen's Hz, or the game's own FPS limit if lower — more than
  //  that you don't see, so it isn't counted as a gain and a part that reaches it isn't "holding you back")
  function predictGame(g, res, hw, gpuScale = 1, cpuScale = 1, target = Infinity) {
    const gpuFps = (1000 / (g.gpuMs * Math.pow(res.px / g.res.px, GPU_EXP))) * gpuScale;
    // the processor: measured where it was the limit; at a limit we only know it managed at least the limit
    let cpuFps = g.cpuFps, cpuFrom = 'yours';
    if (!cpuFps) { cpuFps = hw.cpu ? hw.cpu.fps : null; cpuFrom = 'table'; }
    // never less than what the processor already gave in this game: the graphics card was the limit, so the processor
    // kept up with at least those FPS (e.g. 230 FPS measured beats a parts-table 112, which would wrongly blame the processor)
    if (!g.cpuFps && g.gpuMs > 0 && (!cpuFps || cpuFps < 1000 / g.gpuMs)) { cpuFps = 1000 / g.gpuMs; cpuFrom = 'at least'; }
    // the graphics card was the limit: how busy the processor was in each frame shows how much it had to spare
    // (e.g. busy 60% of each frame at 110 FPS → it could do about 110 / 0.6 = 183). Its busy time can also hold some
    // waiting, so this is on the safe side: the processor can do at least this much.
    if (!g.cpuFps && g.gpuMs > 0 && g.b?.cpuBusy > 0 && g.b.cpuBusy < 95) {
      const spare = (1000 / g.gpuMs) * (100 / g.b.cpuBusy);
      if (spare > cpuFps) { cpuFps = spare; cpuFrom = 'busy'; }
    }
    if (g.limitFps && (!cpuFps || cpuFps < g.limitFps)) { cpuFps = g.limitFps; cpuFrom = 'at least'; }
    if (cpuFps) cpuFps *= cpuScale;
    const lim = Math.min(g.limitFps || Infinity, target);
    const top = Math.min(gpuFps, cpuFps || Infinity);
    const held = heldBack(gpuFps, cpuFps, lim, cpuFrom);
    if (top >= lim * 0.97) return { gpuFps, cpuFps, cpuFrom, fps: lim, verdict: 'limit', held: null };
    if (!cpuFps) return { gpuFps, cpuFps, cpuFrom, fps: gpuFps, verdict: 'gpu', held };
    const x = gpuFps / (gpuFps + cpuFps);
    // (close to the middle = balanced: both parts work well together — that's good, not a bottleneck)
    return { gpuFps, cpuFps, cpuFrom, fps: top, x, held, verdict: x > BAL_HI ? 'cpu' : x < BAL_LO ? 'gpu' : 'balanced' };
  }

  pages.bottleneck = async () => {
    const st = state.status || {};
    const s0 = last() || {};
    const laptop = isLaptop();
    const cpuName = st.static?.cpu || s0.cpu?.name || '';
    // (a laptop can have two: built into the processor + a dedicated one that sleeps — then Windows' list has the dedicated one)
    const winGpus = String(st.static?.gpu || '').split(',').map((x) => x.trim()).filter(Boolean);
    const sensorGpu = s0.gpu?.name || '';
    const gpuName = (sensorGpu && !window.HWDB?.builtIn(sensorGpu) ? sensorGpu : winGpus.find((n) => window.HWDB?.gpu(n) && !window.HWDB.builtIn(n))) || sensorGpu || winGpus[winGpus.length - 1] || '';
    const hw = { cpu: window.HWDB?.cpu(cpuName), gpu: window.HWDB?.gpu(gpuName) };
    // your target: the most FPS your screen shows (its Hz); a game's own FPS limit lowers it for that game
    const screens = await cp.displays().catch(() => []);
    const hz = state.history.map((r) => r.fps?.hz).filter(Boolean).pop() || (screens.find((d) => d.primary) || screens[0])?.hz || 144;
    // two ways to look (switch at the top): "Your N Hz target" (the default) = only what stops you reaching your screen's Hz counts;
    // "Hardware balance" = no screen target: just whether the processor and the graphics card hold each other back
    const balanceMode = state.settings.bnMode === 'balance';
    const target = balanceMode ? Infinity : hz;
    const upTo = (txt) => (balanceMode ? '' : txt); // (texts about the target: not in Hardware balance)
    const allSessions = await listSessions().catch(() => []);
    const list = allSessions.filter((x) => x.summary?.bottleneck?.v >= 3 && x.summary.bottleneck.gpuMs > 0);
    // per game: its latest session (today's settings) — and its latest session at EACH resolution (1080p / 1440p / 4K),
    // so every resolution keeps its own measured results
    const games = [];
    for (const x of list.sort((a, b) => b.startedAt - a.startedAt)) {
      const name = x.game || x.summary?.game;
      if (!name) continue;
      const b = x.summary.bottleneck, res = resOf(x), cls = classOf(res);
      const d = { id: x.id, res, gpuMs: b.gpuMs, cpuFps: b.cpuFps, limitFps: b.limitFps, b, at: x.startedAt };
      let g = games.find((y) => y.game === name);
      if (!g) { g = { game: name, ...d, byRes: {} }; games.push(g); }
      if (cls && !g.byRes[cls]) g.byRes[cls] = d;
    }
    // (games where a bottleneck is normal — or that you switched off at that resolution — don't decide the balance or the advice)
    const withRes = games.filter((g) => g.res);
    const incAt = (rc) => withRes.filter((g) => boundCounted(g.game, rc));
    const counts = {};
    for (const g of withRes) for (const c of Object.keys(g.byRes)) if (boundCounted(g.game, c)) counts[c] = (counts[c] || 0) + 1;
    const played = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || '1440';
    if (!state.bnRes) state.bnRes = played;
    const selRc = RES_CLASSES.find((r) => r.id === state.bnRes) || RES_CLASSES[1];
    // Bottleneck overall — for the chosen resolution: only sessions played at it (older ones without a resolution count as the one you play most)
    const overall = boundByGame(allSessions.filter((x) => (classOf(resOf(x)) || played) === selRc.id), selRc.id);

    // the three rows (1080p / 1440p / 4K): a game played at that resolution uses that session (measured),
    // otherwise its latest session worked out for that resolution
    const rows = RES_CLASSES.map((rc) => {
      if (incAt(rc.id).length) {
        const per = incAt(rc.id).map((g) => { const src = g.byRes[rc.id] || g; return { g: src, game: g.game, measured: !!g.byRes[rc.id], p: predictGame(src, rc, hw, 1, 1, target) }; });
        const free = per.filter((x) => x.p.verdict !== 'limit');
        const x = free.length ? free.reduce((a, y) => a + (y.p.x ?? 0.3), 0) / free.length : 0.5;
        const n = (v) => per.filter((y) => y.p.verdict === v).length;
        return { rc, per, x, src: per.every((y) => y.measured) ? 'Measured' : per.some((y) => y.measured) ? 'Partly measured' : 'From your sessions', n };
      }
      if (hw.cpu && hw.gpu) {
        const gpuFps = hw.gpu.fps / Math.pow(rc.px / RES_CLASSES[1].px, GPU_EXP);
        const x = gpuFps / (gpuFps + hw.cpu.fps);
        return { rc, per: [], x, src: 'Estimate', gpuFps, cpuFps: hw.cpu.fps, atTarget: Math.min(gpuFps, hw.cpu.fps) >= target * 0.97, n: () => 0 };
      }
      return { rc, per: [], x: null, src: 'Unknown', n: () => 0 };
    });
    // How much each part holds you back, on average in these games. In some games it can be the processor and in others the
    // card: the row shows the average of all the games (7% processor and 6% card = 1%, balanced), each part's own % is on hover
    for (const r of rows) {
      if (r.x == null) continue;
      const h = r.per.length ? null : r.gpuFps && !r.atTarget ? heldBack(r.gpuFps, r.cpuFps, target, 'table') : null;
      const pctOf = (part) => (r.per.length ? r.per.reduce((a, y) => a + (y.p.held?.part === part ? y.p.held.pct : 0), 0) / r.per.length : h?.part === part ? h.pct : 0);
      r.cpu = pctOf('cpu'); r.gpu = pctOf('gpu');
      r.net = Math.abs(r.cpu - r.gpu);
      const share = 1 / (2 - r.net / 100); // (the same scale as BAL_LO - BAL_HI)
      r.x = r.cpu > r.gpu ? share : 1 - share;
    }
    const verdictOf = (r) => (r.x == null ? 'unknown' : (r.per.length && r.per.every((y) => y.p.verdict === 'limit')) || r.atTarget ? 'limit' : r.x > BAL_HI ? 'cpu' : r.x < BAL_LO ? 'gpu' : 'balanced');
    // both = the average of all the games (the bar, the row's text); otherwise only this part's own share (on hover)
    const heldOf = (r, part, both) => {
      if (!r.per.length) {
        const h = r.gpuFps ? heldBack(r.gpuFps, r.cpuFps, target, 'table') : null;
        return h && h.part === part && !r.atTarget ? heldTxt(part, h.pct, 'about') : '';
      }
      const hit = r.per.filter((y) => y.p.held && (both || y.p.held.part === part) && (y.p.held.pct >= 0.5 || y.p.held.sure === 'least')); // (0% but 'least' = not known: then the average is a 'least' too)
      const kinds = new Set(hit.map((y) => (y.measured || y.p.held.sure !== 'yes' ? y.p.held.sure : 'about'))); // (worked out for another resolution = about)
      return heldTxt(part, both ? r.net : r[part], kinds.has('least') ? 'least' : kinds.has('about') ? 'about' : 'yes');
    };
    const VERDICT = { cpuLittle: '<b class="bn-cpu">Processor</b>', cpu: '<b class="bn-cpu">Processor</b>', gpu: '<b class="bn-gpu">Graphics card</b>', balanced: '<b class="bn-ok">Balanced</b>', limit: `<b class="bn-ok">${balanceMode ? 'At the games\' FPS limit' : `Reaches your ${target} FPS`}</b>`, unknown: '<span class="fd">Not known for these parts</span>' };
    const bar = (r) => {
      let v = verdictOf(r);
      // just outside the green zone: the processor limits only a little
      if (v === 'cpu' && r.x <= 0.7) v = 'cpuLittle';
      // who holds you back, and how much (balanced: the part slightly behind)
      const part = v === 'limit' || v === 'unknown' ? null : r.x > 0.5 ? 'cpu' : 'gpu';
      const held = part ? heldOf(r, part, true) : '', partName = part === 'cpu' ? 'processor' : 'graphics card', otherName = part === 'cpu' ? 'graphics card' : 'processor';
      // hover: when it is the processor in some games and the card in others, what each of them costs on its own
      const own = part ? heldOf(r, part) : '', other = part ? heldOf(r, part === 'cpu' ? 'gpu' : 'cpu') : '';
      const tip = own && other ? `In some games your processor is the slower part, in others your graphics card${upTo(` (counted up to your ${target} FPS)`)}.\nProcessor: ${part === 'cpu' ? own : other} behind on average\nGraphics card: ${part === 'cpu' ? other : own} behind on average` : held ? `Your ${partName} costs you ${held} of the FPS your ${otherName} could give${upTo(` (counted up to your ${target} FPS)`)}${r.per.length > 1 ? ', on average in these games' : ''}.` : '';
      // how many of the games say the same (hover: what each of the others says)
      const count = r.n(v === 'cpuLittle' ? 'cpu' : v), all = `${r.per.length} game${r.per.length > 1 ? 's' : ''}`;
      const detail = r.per.length ? [['limit', balanceMode ? 'At the game\'s FPS limit' : 'Reaches your target'], ['cpu', 'Processor limits'], ['gpu', 'Graphics card limits'], ['balanced', 'Balanced']].filter(([k]) => r.n(k)).map(([k, l]) => `${l}: ${r.n(k)} of ${all}`).join('\n') : '';
      const games = r.per.length ? (count ? `${count} of ${all}` : `average of ${all}`)
        : r.gpuFps ? `about ${Math.round(Math.min(r.gpuFps, r.cpuFps, target))}${upTo(` of your ${target}`)} FPS` : '';
      return `<button class="bn-row ${state.bnRes === r.rc.id ? 'on' : ''}" data-bnres="${r.rc.id}"><span class="bn-rl">${r.rc.label}${r.rc.id === played && withRes.length ? '<span class="bn-you">you play most</span>' : ''}</span>
        <span class="bn-barw"${tip ? ` title="${esc(tip)}"` : ''}>
          <span class="bn-bar">${BAR_ZONE}${part ? `<i class="bn-${part === 'cpu' ? 'c' : 'g'}" style="width:${(r.net / 2).toFixed(1)}%"></i>` : ''}</span><i class="bn-mid"></i></span>
        <span class="bn-rv"${tip || detail ? ` title="${esc([tip, detail].filter(Boolean).join('\n'))}"` : ''}><span>${VERDICT[v]}${held && v !== 'balanced' ? ` holds you back <b class="bn-${part}">${held}</b>` : ''}</span><span class="fd">${[held && v === 'balanced' ? `${partName} ${held} behind` : '', games].filter(Boolean).join(' · ')}</span></span><span class="bn-src ${r.src.replace(/\s/g, '-').toLowerCase()}">${r.src}</span><svg class="bn-go" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5"/></svg></button>`;
    };

    // what holds THIS system back (at the resolution you play): only that part is suggested, in price tiers
    const sel = rows.find((r) => r.rc.id === state.bnRes) || rows[1];
    const selPart = sel.x > 0.5 ? 'cpu' : 'gpu';
    const judged = { v: verdictOf(sel), part: selPart, held: heldOf(sel, selPart, true), pct: sel.net || 0, games: sel.per.length, src: sel.src, goal: balanceMode ? 'their FPS limit' : `your ${target} FPS` };
    const lag = { cpu: 0, gpu: 0 };
    for (const y of sel.per) if ((y.p.verdict === 'cpu' || y.p.verdict === 'gpu') && y.p.fps < target * 0.9) lag[y.p.verdict] += 1;
    if (!sel.per.length && sel.x != null) lag[sel.x > 0.5 ? 'cpu' : 'gpu'] = 1;
    let weak = lag.cpu > lag.gpu ? 'cpu' : lag.gpu > 0 ? 'gpu' : null;
    const upgrade = () => {
      if (laptop) return ''; // (a laptop's processor and graphics card can't be changed: no upgrade advice at all)
      // almost no bottleneck (the two parts are balanced): that's a good PC — not "something holds you back".
      // The options are still there, folded, for whoever wants even more FPS (the part slightly behind).
      const balancedNow = verdictOf(sel) === 'balanced' || (!weak && sel.per.some((y) => y.p.verdict === 'balanced'));
      if (!weak && balancedNow) weak = sel.x > 0.5 ? 'cpu' : 'gpu';
      if (!weak) return `<div class="card bn-good"><h2>Nothing holds you back at ${sel.rc.label}</h2><div class="sub">In your games the FPS reaches your FPS limit, or more than your ${hz} Hz screen can show. An upgrade wouldn't show on screen.</div></div>`;
      const open = !!state.settings.bnUpOpen;
      if (balancedNow && !open) return `<div class="card bn-good"><h2>Your PC is well balanced at ${sel.rc.label}</h2>
        <div class="sub">Neither part really holds the other back: the processor and the graphics card are working well together. Where a game ${balanceMode ? 'runs slower' : `doesn't reach your ${target} FPS`},
        it's because it is a heavy game, not because one part is too weak for the other.</div>
        <button class="btn" data-bnup style="margin-top:10px">Show upgrade options anyway</button></div>`;
      const part = weak === 'gpu' ? hw.gpu : hw.cpu;
      if (!part) return `<div class="card"><h2>The ${weak === 'gpu' ? 'graphics card' : 'processor'} holds you back most</h2><div class="sub">This ${weak === 'gpu' ? 'card' : 'processor'} isn't in SysPulse's list yet, so no upgrade can be worked out for it.</div></div>`;
      const options = (weak === 'gpu' ? HWDB.gpuBuy : HWDB.cpuBuy(hw.cpu.socket)).filter((o) => o.fps >= part.fps * 1.12).sort((a, b) => a.fps - b.fps);
      // the gain in YOUR games at this resolution (the other part stays the same — so it can become the limit)
      const gainOf = (o) => {
        const sc = o.fps / part.fps;
        const g = sel.per.filter((y) => y.p.verdict !== 'limit');
        if (!g.length) {
          if (!sel.gpuFps) return { pct: null };
          // (only up to your target: more than your screen shows isn't a gain)
          const now = Math.min(sel.gpuFps, sel.cpuFps, target), nu = Math.min(weak === 'gpu' ? sel.gpuFps * sc : sel.gpuFps, weak === 'cpu' ? sel.cpuFps * sc : sel.cpuFps, target);
          return { pct: Math.round((nu / now - 1) * 100), capped: nu < target && (weak === 'gpu' ? sel.gpuFps * sc > sel.cpuFps : sel.cpuFps * sc > sel.gpuFps), reaches: nu >= target * 0.97 };
        }
        let sum = 0, capped = false, reaches = true;
        for (const y of g) {
          const nu = predictGame(y.g, sel.rc, hw, weak === 'gpu' ? sc : 1, weak === 'cpu' ? sc : 1, target);
          if (nu.verdict !== 'limit') reaches = false;
          sum += nu.fps / y.p.fps - 1;
          if (nu.fps < target * 0.97 && (weak === 'gpu' ? nu.gpuFps > nu.cpuFps : nu.cpuFps > nu.gpuFps)) capped = true;
        }
        return { pct: Math.round((sum / g.length) * 100), capped, reaches };
      };
      // (options from slower to faster — and so, roughly, from cheaper to more expensive)
      const opts = options.map((o) => ({ ...o, gain: gainOf(o) })).filter((o) => o.gain.pct == null || o.gain.pct > 0);
      // both parts together: a faster processor too (one that fits your motherboard, or a new AM5 platform) with the card
      // that gets the most out of it — shown only when it gives clearly more FPS than changing one part
      const gainBoth = (gs, cs) => {
        const g = sel.per.filter((y) => y.p.verdict !== 'limit');
        if (!g.length) {
          if (!sel.gpuFps) return { pct: null };
          const now = Math.min(sel.gpuFps, sel.cpuFps, target), nu = Math.min(sel.gpuFps * gs, sel.cpuFps * cs, target);
          return { pct: Math.round((nu / now - 1) * 100), reaches: nu >= target * 0.97 };
        }
        let sum = 0, reaches = true;
        for (const y of g) { const nu = predictGame(y.g, sel.rc, hw, gs, cs, target); if (nu.verdict !== 'limit') reaches = false; sum += nu.fps / y.p.fps - 1; }
        return { pct: Math.round((sum / g.length) * 100), reaches };
      };
      const combos = (() => {
        if (!hw.cpu || !hw.gpu) return [];
        // (a sensible step: up to ~1.75x your card, not straight to the most expensive one)
        const gpus = HWDB.gpuBuy.filter((o) => o.fps >= hw.gpu.fps * 1.12 && o.fps <= hw.gpu.fps * 1.75).sort((a, b) => a.fps - b.fps);
        const cpus = HWDB.cpuBuy(hw.cpu.socket).filter((o) => o.fps >= hw.cpu.fps * 1.08).sort((a, b) => a.fps - b.fps);
        if (!gpus.length || !cpus.length) return [];
        // (the cheapest card, then the cheapest processor, within 3 points of the best they can do)
        const near = (all, d = 3) => { const mx = Math.max(...all.map((x) => x.gain.pct ?? 0)); return all.find((x) => (x.gain.pct ?? 0) >= mx - d); };
        const pickFor = (c) => near(gpus.map((g) => ({ c, g, gain: gainBoth(g.fps / hw.gpu.fps, c.fps / hw.cpu.fps) })));
        const best = (list) => (list.length ? near(list.map(pickFor), 5) : null);
        // (compared with buying only the same card — or the same processor — on its own)
        const alone = (x) => Math.max(0, opts.find((o) => o.name === (weak === 'gpu' ? x.g.name : x.c.name))?.gain.pct ?? 0);
        return [['Processor + graphics card', best(cpus.filter((c) => !c.links))], ['New platform + graphics card', best(cpus.filter((c) => c.links))]]
          .filter(([, x]) => x && x.gain.pct != null && x.gain.pct >= alone(x) + 10)
          .filter(([, x], i, a) => i === 0 || x.gain.pct >= a[0][1].gain.pct + 10);
      })();
      // tiers: the smallest step that helps · something in between · the first one that gets everything your other part / your target allow
      const best = Math.max(...opts.map((o) => o.gain.pct ?? 0));
      const budget = opts[0];
      const top = opts.find((o) => o.gain.reaches || (o.gain.pct ?? 0) >= best - 2) || opts[opts.length - 1];
      const mid = opts.find((o) => o !== budget && o !== top && o.fps > budget.fps && o.fps < top.fps);
      const tiers = [['Budget', budget], ['Mid', mid], ['High', top]].filter(([, o], i, a) => o && a.findIndex(([, z]) => z === o) === i);
      const other = weak === 'gpu' ? 'processor' : 'graphics card';
      // prices change all the time: today's prices on skroutz.gr instead of numbers in the app — one link per product
      // (a new processor on another platform = processor + motherboard + memory: three links in the same box)
      const priceUrl = (q) => 'https://www.skroutz.gr/search?keyphrase=' + encodeURIComponent(q);
      const priceLinks = (o) => (o.links || [{ label: o.name, q: o.search || o.name }])
        .map((l, i, a) => `<button class="btn bn-price" data-ext="${esc(priceUrl(l.q))}">Check price${a.length > 1 ? ': ' + esc(l.label) : ''}</button>`).join('');
      const comboHtml = combos.length ? `<div class="bn-both"><h3>Both parts together</h3><div class="bn-tiers">${combos.map(([t, x]) => `<div class="bn-tier"><div class="bn-tt">${t}</div><div class="bn-tn">${esc(x.c.name)}<br>+ ${esc(x.g.name)}</div>
          <div class="bn-tg"><b>+${Math.max(0, x.gain.pct)}%</b> FPS in your games${x.gain.reaches ? ` <span class="fd">· reaches your ${target} FPS</span>` : ''}</div>
          ${x.c.note ? `<div class="fd">${esc(x.c.note)}</div>` : ''}<div class="bn-prices">${priceLinks({ links: [...(x.c.links || [{ label: x.c.name, q: x.c.name }]), { label: x.g.name, q: x.g.name }] })}</div></div>`).join('')}</div></div>` : '';
      const fold = `<button class="btn bn-fold" data-bnup aria-expanded="${open}">${open ? 'Hide' : 'Show upgrades'}</button>`;
      if (!opts.length) return `<div class="card"><h2 class="bn-uph ${open ? '' : 'shut'}"><span>${balancedNow ? 'If you still want more FPS' : `The ${weak === 'gpu' ? 'graphics card' : 'processor'} holds you back most`} <span class="fd" style="font-weight:500">— at ${sel.rc.label}</span></span>${fold}</h2>${open ? `
        <div class="sub">${options.length ? (sel.per.length && sel.per.every((y) => y.p.cpuFrom === 'at least') && weak === 'gpu' ? 'SysPulse can\'t tell yet how much a faster card alone would add: how much more your processor can give wasn\'t measured in these sessions.' : `A faster ${weak === 'gpu' ? 'card' : 'processor'} alone would add almost no FPS: your ${other} would hold it back.${combos.length ? ' Changing both does help:' : ''}`) : 'You already have one of the fastest — there\'s nothing much faster to buy.'}</div>
        ${comboHtml}${combos.length ? '<div class="chart-note hint">Prices change all the time, so they aren\'t in the app: "Check price" opens today\'s prices on skroutz.gr.</div>' : ''}` : ''}</div>`;
      const head = (`<h2 class="bn-uph ${open ? '' : 'shut'}"><span>${balancedNow ? `If you still want more FPS: the ${weak === 'gpu' ? 'graphics card' : 'processor'} is the part slightly behind` : `What holds your PC back most: the ${weak === 'gpu' ? 'graphics card' : 'processor'}`} <span class="fd" style="font-weight:500">— at ${sel.rc.label}${upTo(`, for your ${target} FPS`)}</span></span>${fold}</h2>`);
      if (!open) return `<div class="card">${head}</div>`;
      return `<div class="card">${head}
        <div class="sub">Your ${weak === 'gpu' ? 'card' : 'processor'}: <b>${esc(part.name)}</b>. From the smallest step to the biggest, with the FPS you'd gain in your games${upTo(` — counted only up to your ${target} FPS`)}.</div>
        <div class="bn-tiers">${tiers.map(([t, o]) => `<div class="bn-tier"><div class="bn-tt">${t}</div><div class="bn-tn">${esc(o.name)}</div>
          <div class="bn-tg">${o.gain.pct != null ? `<b>+${Math.max(0, o.gain.pct)}%</b> FPS in your games${o.gain.reaches ? ` <span class="fd">· reaches your ${target} FPS</span>` : ''}` : 'gain not known'}</div>
          ${o.note ? `<div class="fd">${esc(o.note)}</div>` : ''}${o.gain.capped ? `<div class="fd bn-warn">Your ${other} becomes the limit with this one</div>` : ''}
          <div class="bn-prices">${priceLinks(o)}</div></div>`).join('')}</div>
        ${top.gain.capped && opts.some((o) => o.fps > top.fps) ? `<div class="chart-note">Faster than <b>${esc(top.name)}</b> won't help much: your ${other} would hold it back. For more than that you would need both.</div>`
          : top.gain.capped ? `<div class="chart-note">With the ${tiers.length > 1 ? 'higher options' : 'upgrade'} your ${other} becomes the limit — for even more FPS you would need both.</div>` : ''}
        ${comboHtml}
        <div class="chart-note hint">Prices change all the time, so they aren't in the app: "Check price" opens today's prices on skroutz.gr.</div></div>`;
    };

    // a game's name opens its session (the one this row's result comes from)
    // …with, in small letters next to it, when that session was recorded
    const gameLink = (name, id, at) => (id ? `<button class="bn-game" data-open-game="${esc(id)}" title="Open this session">${esc(name)}</button>` : `<b>${esc(name)}</b>`)
      + (at ? ` <span class="bn-when">${new Date(at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : '');
    // (the switch is for the CHOSEN resolution only)
    const countSwitch = (game) => {
      const on = boundCounted(game, selRc.id);
      return `<label class="switch sm" title="${on ? `Included at ${selRc.label} — switch off to leave this game out of the ${selRc.label} results` : `Left out at ${selRc.label} — switch on to include this game in the ${selRc.label} results`}"><input type="checkbox" data-bcount="${esc(`${game}@${selRc.id}`)}" ${on ? 'checked' : ''}><span></span></label>`;
    };
    // every game you recorded — at the CHOSEN resolution: its latest session played at it (measured), or, if you
    // never played it at that resolution, what your other session works out to (marked as worked out)
    const extra = (overall.per || []).filter((r) => !games.some((g) => g.game === r.game)); // (older sessions, before the details were saved)
    const gameRow = (g) => {
      const d = g.byRes[selRc.id];
      const src = d || g;
      const tgt = Math.min(src.limitFps || Infinity, target);
      const p = src.res ? predictGame(src, selRc, hw, 1, 1, target) : null;
      const who = p && p.verdict !== 'limit' ? (p.cpuFps && p.cpuFps < p.gpuFps ? 'the processor' : 'the graphics card') : null;
      const heldG = p?.held ? heldTxt(p.held.part, p.held.pct, d || p.held.sure !== 'yes' ? p.held.sure : 'about') : '';
      const reached = !p ? '--' : p.verdict === 'limit' ? '<b class="bn-ok">Yes</b>' : `<b class="bn-${who === 'the processor' ? 'cpu' : 'gpu'}">No</b> <span class="fd"${heldG ? ` title="${esc(`${who[0].toUpperCase() + who.slice(1)} costs you ${heldG} of the FPS ${who === 'the processor' ? 'the graphics card' : 'the processor'} could give`)}"` : ''}>~${Math.round(p.fps)} FPS — ${who}${heldG ? `, ${heldG}` : ''}</span>`;
      if (!d) {
        return `<tr class="bn-est"><td>${gameLink(g.game, g.id, g.at)}</td><td><span class="fd">not played at ${selRc.label}</span></td>
          <td><span class="fd">worked out from your ${g.res ? `${g.res.w} x ${g.res.h}` : 'other'} session</span></td><td>${isFinite(tgt) ? `${tgt} FPS` : '<span class="fd">none</span>'}</td><td>${reached}</td><td>${countSwitch(g.game)}</td></tr>`;
      }
      const k = BOUND_KEYS.slice().sort((a, b) => d.b[b] - d.b[a])[0];
      return `<tr><td>${gameLink(g.game, d.id, d.at)}</td><td>${d.res ? `${d.res.w} x ${d.res.h}` : '--'}</td>
        <td><span class="bg-main">${BOUND_NAME[k]} ${d.b[k]}%</span>${boundWarn(d.b.cpu)}${d.b.why && (k === 'limit' || k === 'fast') ? ` <span class="fd">${esc(d.b.why)}</span>` : ''}</td>
        <td>${isFinite(tgt) ? `${tgt} FPS` : '<span class="fd">none</span>'}${src.limitFps && src.limitFps < target ? ' <span class="fd">(game limit)</span>' : ''}</td><td>${reached}</td><td>${countSwitch(g.game)}</td></tr>`;
    };
    // the table: the latest games first (the card shows the latest 3 or 5, "Show all" opens every game over the page)
    const allRows = [...games.map(gameRow), ...extra.map((r) => `<tr><td><b>${esc(r.game)}</b></td><td>--</td><td><span class="bg-main">${BOUND_NAME[r.main]} ${r[r.main]}%</span>${boundWarn(r.cpu)}</td><td>--</td><td><span class="fd">older session</span></td><td>${countSwitch(r.game)}</td></tr>`)];
    const gamesTable = (rowsHtml) => `<table class="bg-table bn-gt"><colgroup><col style="width:27%"><col style="width:13%"><col style="width:20%"><col style="width:11%"><col style="width:21%"><col style="width:8%"></colgroup>
      <tr><th>Game</th><th>Resolution</th><th>Result</th><th>${balanceMode ? 'FPS limit' : 'Your target'}</th><th>Reached?</th><th>Include</th></tr>${rowsHtml.join('')}</table>`;
    const nShow = [3, 5].includes(state.settings.bnGamesN) ? state.settings.bnGamesN : 5;
    window.__bnAllGames = { title: `Your games — at ${selRc.label}`, html: gamesTable(allRows) }; // (for "Show all")
    const measured = allRows.length ? `<div class="card"><div class="bn-gh"><h2>Your games <span class="fd" style="font-weight:500">— at ${selRc.label}: the latest session of each game</span></h2><div class="grow"></div>
        ${allRows.length > 3 ? `<span class="range-l">Show</span><div class="seg" title="How many of your latest games to show here">${[3, 5].map((n) => `<button data-bngn="${n}" class="${nShow === n ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
        ${allRows.length > nShow ? `<button class="btn bn-all" data-bnall>Show all (${allRows.length})</button>` : ''}</div>
      <div class="sub hint"><b>Include</b> on = the game counts in the results at ${selRc.label}. Games where the processor is always the limit (esports, simulators, strategy) start off.
        Click a game to open its session.</div>
      ${gamesTable(allRows.slice(0, nShow))}</div>` : '';

    // boxes and cards: move (drag), hide (×), wider / narrower (⇔) and the live chart taller / lower (↕), like the other pages
    const balanceCard = `<div class="card"><h2>Balance by resolution</h2><div class="sub${rows.some((r) => r.per.length) ? ' hint' : ''}">${rows.some((r) => r.per.length) ? `From your included games (${RES_CLASSES.map((rc) => `${rc.label}: ${incAt(rc.id).length}`).join(', ')}). Click a resolution to see what to upgrade.` : games.length ? 'None of your games is included — switch one on in "Your games" (Include).' : 'No sessions with this information yet — this is an estimate from the two parts. Record a session for a real result.'}</div>
        <div class="bn-rows">${rows.map(bar).join('')}</div>
        <div class="bn-legend"><div><span class="bn-cpu">the processor limits</span><span class="bn-ok">balanced</span><span class="bn-gpu">the graphics card limits</span></div></div></div>`;
    const liveCard = card('Bottleneck right now', '% of each frame the graphics card and the processor were busy — near 100% = that part limits your FPS', 'cBn', [{ label: 'CPU busy', color: S[0] }, { label: 'GPU busy', color: S[1] }])
      .replace(/<\/div>$/, `<div class="chart-note hint">${BOUND_NOTE}</div></div>`);
    const up = upgrade();
    // laptops: everything works, but some numbers are less exact — say so
    // "Laptop" chosen by hand while Windows says desktop: say so, with a button back to what Windows says
    const wrongLaptop = state.settings.pcType === 'laptop' && state.status?.static && !state.status.static.laptop;
    const laptopNote = laptop ? `<div class="banner bn-laptop"><div><b>This is a laptop — a few things to know.</b> What SysPulse <b>measures</b> in your sessions is exact.
      The <b>estimates</b> (resolutions you didn't play, and the parts list) are less exact on laptops: the same laptop graphics card can run at very different power
      (e.g. an RTX 4060 Laptop at 35 W or at 140 W). And on <b>battery</b> or in a <b>silent / quiet mode</b> the laptop gives the processor and the card less power,
      so a session played like that can show a different bottleneck than one played plugged in, in performance mode.
      ${wrongLaptop ? `<div class="bn-wrong-laptop"><span><b>Windows says this PC is a desktop</b> — "Laptop" was chosen by hand (Fans → This PC is a). On a laptop there is no upgrade advice.</span> <button class="btn" data-pcauto>It's a desktop — fix it</button></div>` : ''}</div></div>` : '';
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Bottleneck</h1><p>Is your processor or your graphics card holding your games back — and at which resolution?</p></div><div class="grow"></div>${hiddenBar('bottleneck')}
        <div class="bn-ctls"><div class="bn-ctl"><span class="range-l">Judge by</span><div class="seg" id="bnMode"><button data-bnmode="balance" class="${balanceMode ? 'on' : ''}" title="Hardware balance: do the processor and the graphics card hold each other back? Your screen's Hz isn't counted — FPS above it still count.">Hardware balance</button><button data-bnmode="target" class="${balanceMode ? '' : 'on'}" title="${hz} Hz target: what stops your games from reaching ${hz} FPS, the most your ${hz} Hz screen shows. Upgrades count only up to it.">${hz} Hz target</button></div></div>
        <div class="bn-ctl"><span class="range-l">Resolution</span><div class="seg" title="The resolution the whole page shows: Bottleneck overall, your games and the advice">${RES_CLASSES.map((r) => `<button data-bnres="${r.id}" class="${selRc.id === r.id ? 'on' : ''}">${r.label}</button>`).join('')}</div></div></div></div>
      ${laptopNote}
      <div class="tiles one-row many" id="tiles"></div>
      ${chartsArea('bottleneck', [
        ...(up ? [['c-bn-up', up, { w: 'full', fixedHeight: true }]] : []),
        ['c-bn-res', balanceCard, { w: 'full', fixedHeight: true }],
        ...(measured ? [['c-bn-games', measured, { w: 'full', fixedHeight: true }]] : []),
        ['c-bn-live', liveCard, { w: 'full', h: 'm' }],
      ], { noResize: true })}
      <details class="bn-how"><summary>How this is worked out</summary><div>"Holds you back 18%" = you get 18% fewer FPS than your other part could give. "At least" and "up to" = your processor was never the limit in that session, so SysPulse knows only the least it can do. The bar shows the same %: to the left the processor, to the right the graphics card. When it is one part in some games and the other part in others, it shows the average of all of them (hover it to see each part); inside the green zone the PC is balanced. Measured = your sessions. From your sessions = the card's time per frame (it changes with the number of pixels) and the processor's FPS where it was the limit. Estimate = average benchmark results for your parts, not your games. Everything is counted only up to your target: your screen's Hz, or a game's own FPS limit.</div></details>`;
    const upLive = liveChart('cBn', [{ label: 'CPU busy', color: S[0], get: (r) => r.fps?.cpuBusy }, { label: 'GPU busy', color: S[1], get: (r) => r.fps?.gpuBusy }], { unit: '%', min: 0, max: 100 });
    const cpuShort = cpuName.replace(/\s+\d+-Core Processor|\(R\)|\(TM\)|^AMD |^Intel /gi, '').trim();
    const drawTiles = () => {
      if (state.dragTile) return;
      const T = (id, html) => [id, hx('bottleneck', id, html)];
      $('#tiles').innerHTML = ordered('bottleneck', [
        T('bn-now', liveBoundTile(last())),
        T('bn-all', overallBoundTile(overall, selRc.label, judged)),
        T('bn-target', balanceMode ? tile('Your target', 'None', '', `Hardware balance: your ${hz} Hz screen isn't counted`)
          : tile('Your target', target, 'FPS', `Your ${hz} Hz screen — a game's own FPS limit counts instead when lower`)),
        T('bn-cpu', tile('Processor', esc(cpuShort || 'Unknown'), '', hw.cpu ? (hw.cpu.socket === 'laptop' ? 'Laptop processor' : 'Socket ' + hw.cpu.socket) : 'Not in SysPulse\'s list', '', 'txt')),
        T('bn-gpu', tile('Graphics card', esc(gpuName.replace(/^NVIDIA GeForce |^AMD Radeon |^Intel\(R\) /i, '') || 'Unknown'), '', window.HWDB?.builtIn(gpuName) ? 'Built into the processor' : hw.gpu ? (laptop || hw.gpu.laptop ? 'Laptop graphics card' : 'Desktop graphics card') : gpuName ? 'No speed estimate for it yet' : 'Not found', '', 'txt')),
      ]);
    };
    drawTiles();
    // a resolution row: its advice · a game's "Counted" switch: saved, and the page worked out again
    $('#page').querySelectorAll('[data-bnres]').forEach((b) => (b.onclick = () => { state.bnRes = b.dataset.bnres; render(); }));
    $('#page').querySelectorAll('[data-bnmode]').forEach((b) => (b.onclick = () => cp.setSettings({ bnMode: b.dataset.bnmode }).then((x) => { state.settings = x; render(); })));
    $('#page').querySelectorAll('[data-bnup]').forEach((b) => (b.onclick = () => cp.setSettings({ bnUpOpen: !state.settings.bnUpOpen }).then((s) => { state.settings = s; render(); })));
    // (back to "found automatically": what Windows says)
    $('#page').querySelectorAll('[data-pcauto]').forEach((b) => (b.onclick = () => cp.setSettings({ pcType: null }).then((s) => { state.settings = s; render(); })));
    $('#page').querySelectorAll('[data-bngn]').forEach((b) => (b.onclick = () => cp.setSettings({ bnGamesN: Number(b.dataset.bngn) }).then((s) => { state.settings = s; render(); })));
    onTick = () => { drawTiles(); upLive && upLive(); };
  };

  // ---------------- drives (SSD / NVMe)
  // Temperature colours: from each drive's OWN warning temperature when it reports one (NVMe: e.g. 81 °C on a
  // Samsung 990 PRO, 76 °C on an Intel 660p) — red from there, orange 15° before. Otherwise usual values.
  const DRIVE_LIMITS = { nvme: { warm: 60, hot: 70 }, ssd: { warm: 55, hot: 65 } };
  const driveKind = (d) => (/nvme/i.test(d.key) ? 'nvme' : 'ssd');
  const driveLimits = (d) => (d.warnTemp > 40 ? { warm: d.warnTemp - 15, hot: d.warnTemp, own: true } : DRIVE_LIMITS[driveKind(d)]);
  function driveTempChip(d) {
    if (d.temp == null) return '';
    const L = driveLimits(d);
    if (d.temp >= L.hot) return `<span class="status-chip critical" title="Hot — ${deg(L.hot)} or more${L.own ? ' (this drive\'s own warning temperature)' : ''}: the drive slows down to cool off">▲</span>`;
    if (d.temp >= L.warm) return `<span class="status-chip warning" title="Warm — ${deg(L.warm)} or more${L.own ? ` (${deg(L.hot)} is this drive's own warning temperature)` : ''}">●</span>`;
    return `<span class="status-chip good" title="OK — under ${deg(L.warm)}${L.own ? ` (this drive warns at ${deg(L.hot)})` : ''}">✓</span>`;
  }
  // health % (life left): 80+ fine, 50–80 keep an eye on it / have a backup, under 50 plan a new one
  function healthChip(h, good = 80, bad = 50) {
    if (h == null) return '';
    if (h < bad) return `<span class="status-chip critical" title="Under ${bad}%">▲</span>`;
    if (h < good) return `<span class="status-chip warning" title="${bad}–${good}%">●</span>`;
    return `<span class="status-chip good" title="${good}% or more">✓</span>`;
  }
  const tb = (gb) => (gb == null ? '--' : gb >= 1000 ? `${(gb / 1000).toFixed(1)} TB` : `${Math.round(gb)} GB`);
  const mbs = (v) => (v == null ? '--' : v >= 100 ? Math.round(v) : v.toFixed(1));

  const usedBar = (v) => (v != null ? `<div class="bar"><i style="width:${Math.min(100, v)}%"></i></div><span class="fd">${Math.round(v)}%</span>` : '--');
  // Hard disks: name, size and space used, all from Windows; the disk itself is never read. Same name twice: with the disk number, like the SSDs
  const hardDisks = () => {
    const l = [].concat(state.status?.static?.hardDisks || []);
    return l.map((d) => ({ ...d, name: l.filter((x) => x.name === d.name).length > 1 ? `${d.name} (Disk\u00a0${d.n})` : d.name }));
  };
  pages.drives = () => {
    const s0 = last();
    const drives = s0?.drives || [];
    const st = state.status;
    const hdds = hardDisks(), list = drives.length || (st?.admin && !st.wait?.drives && hdds.length); // (only hard disks: they still get their list)
    const tSeries = drives.map((d, i) => ({ label: d.name, color: S[i % 8], get: (r) => r.drives?.find((x) => x.key === d.key)?.temp }));
    const ioSeries = [
      { label: 'Read', color: S[0], get: (r) => (r.drives?.length ? r.drives.reduce((a, d) => a + (d.read || 0), 0) : null) },
      { label: 'Write', color: S[1], get: (r) => (r.drives?.length ? r.drives.reduce((a, d) => a + (d.write || 0), 0) : null) },
    ];
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Drives</h1><p>Your SSDs: temperature, health, how much has been written, and speed right now.</p></div><div class="grow"></div>${hiddenBar('drives')}</div>
      ${st && !st.admin && !st.wait?.base ? '<div class="banner"><div><b>Drives need administrator rights.</b> Windows only lets programs that run as administrator read a drive\'s temperature and health.</div><button class="btn" data-admin>Restart as administrator</button></div>' : ''}
      <div class="tiles one-row" id="tiles"></div>
      ${list ? chartsArea('drives', [
        ['c-drv-list', '<div class="card"><h2>Your drives</h2><div class="sub hint">Health = how much of its rated life is left (it goes down slowly as data is written). Written = everything ever saved on it.</div><div id="drvList"></div></div>', { w: 'full', fixedHeight: true }],
        // (no drive shares its temperature, e.g. some laptops: no empty chart)
        ...(drives.some((d) => d.temp != null) ? [['c-drv-temp', card('Drive temperature', cTxt('°C — NVMe drives get hot during loading and installs; around 70–80 °C they slow down'), 'cDt', tSeries), { w: 'half', h: 'm' }]] : []),
        ...(drives.length ? [['c-drv-io', card('Read & write speed', `MB/s of all ${hdds.length ? 'SSDs' : 'drives'} together — loading screens show as spikes`, 'cDio', ioSeries), { w: 'half', h: 'm' }]] : []),
      ]) : `<div class="card"><div class="empty">${st && !st.admin && !st.wait?.base ? 'Open SysPulse as administrator to see your drives.'
        // the window was updated but SysPulse kept running in the background with its old sensor reader
        : s0 && !('drives' in s0) ? '<b>SysPulse needs a full restart</b> to read your drives: right-click its icon next to the clock → <b>Quit</b>, then open SysPulse again.'
        : 'No SSD found yet — it shows up a few seconds after the app starts.'}</div></div>`}`;
    const ups = drives.length ? [
      liveChart('cDt', tSeries, { unit: '°', suggestedMin: 25, suggestedMax: 60 }),
      liveChart('cDio', ioSeries, { unit: ' MB/s', suggestedMin: 0, suggestedMax: 50 }),
    ] : [];
    const draw = () => {
      const s = last();
      const ds = s?.drives || [];
      if (!ds.length && !list) return;
      const T = (id, html) => [id, hx('drives', id, html)];
      const hot = ds.filter((d) => d.temp != null).sort((a, b) => b.temp - a.temp)[0];
      const low = ds.filter((d) => d.health != null).sort((a, b) => a.health - b.health)[0];
      const sum = (k) => ds.reduce((a, d) => a + (d[k] || 0), 0);
      // (null = no drive shared this number, so "--" and not "0 GB")
      const sumOrNull = (k) => (ds.some((d) => d[k] != null) ? sum(k) : null);
      const all = hdds.length ? 'All SSDs' : 'All drives';
      if (!state.dragTile && ds.length) $('#tiles').innerHTML = ordered('drives', [
        T('d-hot', tile('Hottest drive', hot ? f0(tv(hot.temp)) : '--', TU(), hot ? esc(hot.name) : 'Not available', hot ? driveTempChip(hot) : '')),
        T('d-health', tile('Lowest health', low ? low.health : '--', '%', low ? esc(low.name) : 'Not available', low ? healthChip(low.health) : '')),
        T('d-read', tile('Reading now', mbs(sum('read')), 'MB/s', `${all} together`)),
        T('d-write', tile('Writing now', mbs(sum('write')), 'MB/s', `${all} together`)),
        T('d-written', tile('Written in total', tb(sumOrNull('writtenGB')), '', sumOrNull('writtenGB') != null ? `${all}, over their life` : 'Not shared by the drive')),
      ]);
      const hidden = ds.filter((d) => d.smart === false);
      const box = $('#drvList');
      if (box) box.innerHTML = `<table class="drv-table"><tr><th>Drive</th><th>Temp</th><th>Health</th><th>Written</th><th>Read</th><th>Write</th><th>Space used</th></tr>${ds.map((d) => `
        <tr><td><b>${esc(d.name)}</b><div class="fd">${driveKind(d) === 'nvme' ? 'NVMe SSD' : 'SSD'}</div></td>
          <td><span class="drv-v">${d.temp != null ? f0(tv(d.temp)) + ' ' + TU() : '--'}</span>${driveTempChip(d)}</td>
          <td>${d.smart === false ? '<span class="fd" title="This drive doesn\'t share its health data with Windows on this PC">Not shared</span>' : `<span class="drv-v">${d.health != null ? d.health + '%' : '--'}</span>${healthChip(d.health)}`}</td>
          <td>${tb(d.writtenGB)}</td><td>${mbs(d.read)} MB/s</td><td>${mbs(d.write)} MB/s</td>
          <td>${usedBar(d.used)}</td></tr>`).join('')}${hdds.map((d) => `
        <tr class="drv-hdd"><td><b>${esc(d.name)}</b><div class="fd">Hard disk${d.gb ? ` · ${tb(d.gb)}` : ''}</div></td><td colspan="5"><span class="fd" title="Asking a hard disk for its temperature and health can wake it up, so SysPulse doesn't. Its space comes from Windows' memory: the disk isn't touched">Temperature and health aren't read, so it can sleep</span></td>
          <td>${usedBar(s.hdUsed?.[`d${d.n}`])}</td></tr>`).join('')}</table>
        ${hidden.length ? `<div class="sub" style="margin-top:10px">${hidden.map((d) => esc(d.name)).join(', ')}: the drive doesn't share its temperature and health with Windows on this PC — common on laptops, where the maker's storage controller keeps them to itself. Speed and space used still work.</div>` : ''}`;
    };
    draw();
    onTick = () => {
      // a drive showed up after the page opened (the app has just started): draw the page again
      if ((last()?.drives || []).length !== drives.length) return pages.drives();
      draw();
      ups.forEach((u) => u && u());
    };
  };

  // Battery line colours: green = going up (charging), red = going down (on battery), grey = not changing
  const BAT_C = { up: '#3fbf6f', down: '#e5484d', flat: '#8a8a85' };
  // A line coloured by its direction. The battery moves in 1% steps, so a flat piece keeps the colour of the
  // last move before it (a slow charge stays green between its steps).
  function colorUpDown(ds) {
    ds.segment = {
      borderColor: (ctx) => {
        const data = ctx.chart.data.datasets[ctx.datasetIndex].data;
        for (let i = ctx.p1DataIndex; i > 0; i--) {
          const a = data[i - 1]?.y, b = data[i]?.y;
          if (a == null || b == null) break;
          if (b > a) return BAT_C.up;
          if (b < a) return BAT_C.down;
        }
        return BAT_C.flat;
      },
    };
    ds.borderColor = BAT_C.flat;
  }

  // ---------------- laptop (battery). On a desktop the menu entry is greyed out and the page says why.
  const fmtLeft = (sec) => {
    if (sec == null || sec <= 0) return '--';
    const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${Math.max(1, m)} min`; // "2 h", not "2 h 0 min"
  };
  const fmtSpan = (ms) => fmtLeft(Math.max(60, ms / 1000));
  // A battery period (on battery / charging): how much it changed, in how long, and the pace per hour.
  // The pace needs at least 3 minutes and 2% of change, otherwise it says "measuring".
  function batPace(mode, fromPct, toPct, ms) {
    const diff = toPct - fromPct;
    const ok = ms >= 180000 && Math.abs(diff) >= 2;
    return { diff, ms, ok, perHour: ok ? Math.abs(diff) / (ms / 3600000) : null };
  }
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const dayClock = (t) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  // with the date too: "Sat 12/12 17:22" (day/month)
  const dateClock = (t) => { const d = new Date(t), z = (n) => String(n).padStart(2, '0'); return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${z(d.getDate())}/${z(d.getMonth() + 1)} ${clock(t)}`; };
  // ---------------------------------------------------------------- Screen time
  // "5h 20m" (whole minutes)
  const fmtHm = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`; };
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayStart = (back, from = new Date()) => new Date(from.getFullYear(), from.getMonth(), from.getDate() - back); // (midnight, also when the clocks change)
  // Coloured stretches of time on a bar: [[from, to, 'o' on | 'z' sleep | 'x' not known]]
  // A gap thinner than about 2 pixels (SysPulse closed for a moment) is drawn closed: a half-pixel slit flickers when the
  // window changes size. The times counted stay exact.
  const timeStrip = (parts, from, to, now) => {
    const gap = (to - from) / 450, end = now || to, l = [];
    for (const [x, y, k] of parts) {
      const p = l[l.length - 1], a = Math.max(from, x), b = Math.min(end, y);
      if (b <= a) continue;
      if (p && a - p[1] < gap) { if (p[2] === k) { p[1] = Math.max(p[1], b); continue; } p[1] = a; }
      l.push([a, b, k]);
    }
    if (now && l.length && now - l[l.length - 1][1] < gap) l[l.length - 1][1] = now;
    const pos = (t) => ((t - from) / (to - from)) * 100;
    return `<div class="st-strip"><div class="st-in">${l.map(([x, y, k]) => `<b class="${k}" style="left:${pos(x)}%;width:${pos(y) - pos(x)}%" title="${k === 'z' ? 'Sleep' : k === 'x' ? 'SysPulse was closed' : 'On'}: ${clock(x)} – ${clock(y)}"></b>`).join('')}</div>${now ? `<u style="left:${pos(now)}%" title="Now"></u>` : ''}</div>`;
  };
  const timeSum = (rows) => `<div class="st-sum">${rows.map(([k, l, ms]) => `<span class="st-key"><i class="${k}"></i>${l}</span><b>${fmtHm(ms)}</b>`).join('')}<span class="tot">Total</span><b class="tot">${fmtHm(rows.reduce((s, r) => s + Math.round(r[2] / 60000) * 60000, 0))}</b></div>`;

  pages.screentime = () => {
    state.stBack = state.stBack || 0; // weeks back
    $('#page').innerHTML = `<div class="page-head"><div><h1>Screen time</h1><p>How long the screen is on each day.</p></div></div><div id="stBody"></div>`;
    let shown = '', ticks = 0;
    const draw = async () => {
      const today = dayStart(0), days = [];
      const mo = (today.getDay() + 6) % 7; // weeks go Monday to Sunday (this week: the days still to come stay empty)
      for (let i = 0; i < 7; i++) days.push(dayStart(state.stBack * 7 + mo - i, today));
      const r = await cp.screenTime(dayKey(days[0]), dayKey(days[6])).catch(() => null);
      const ap = cp.appTime ? await cp.appTime(dayKey(days[0]), dayKey(days[6])).catch(() => null) : null;
      const cm = state.stCal && state.stCalM, rm = cm ? await cp.screenTime(dayKey(cm), dayKey(new Date(cm.getFullYear(), cm.getMonth() + 1, 0))).catch(() => null) : null;
      const body = $('#stBody');
      if (!body || !r) return;
      const sum = (l, k) => l.filter((x) => x[2] === k).reduce((s, x) => s + x[1] - x[0], 0);
      const list = days.map((d) => { const key = dayKey(d), l = r.days[key] || []; return { d, key, l, on: sum(l, 'o'), z: sum(l, 'z') }; });
      let cur = list.find((x) => x.key === state.stDay);
      if (!cur) { cur = [...list].reverse().find((x) => x.l.length) || list[6]; if (!state.stBack) cur = list[mo]; }
      const isToday = (x) => x.key === dayKey(today);
      const dm = (d, m = true) => d.getDate() + (m ? '/' + (d.getMonth() + 1) : '');
      const range = days[0].getMonth() === days[6].getMonth() ? `${dm(days[0], false)}-${dm(days[6])}` : `${dm(days[0])}-${dm(days[6])}`;
      // the scale: 4 steps that fit the longest day
      const most = Math.max(...list.map((x) => x.on + x.z)) / 3600e3;
      const step = [0.5, 1, 2, 3, 4, 5, 6].find((s) => s * 4 >= most) || 6.25, MAX = step * 4 * 3600e3, PX = 300;
      const seg = (cls, ms, min) => (ms < 30000 ? '' : `<span class="${cls}" style="height:${(ms / MAX) * 100}%">${(ms / MAX) * PX >= min ? `<s>${fmtHm(ms)}</s>` : ''}</span>`);
      const used = list.filter((x) => x.on > 60000);
      const a = cur.d.getTime(), b = dayStart(-1, cur.d).getTime(), m = Math.round(cur.on / 60000);
      const html = `<div class="card st-day"><div class="st-top"><div><h2>${isToday(cur) ? 'Today' : `${cur.d.toLocaleDateString('en-GB', { weekday: 'long' })} ${dm(cur.d)}`}</h2>
          <div class="st-num">${m >= 60 ? `${Math.floor(m / 60)}<small>h</small>` : ''}${m >= 60 ? String(m % 60).padStart(2, '0') : m}<small>m</small></div></div>
          ${timeSum([['o', 'Screen on', cur.on], ['z', 'Sleep', cur.z]])}</div>
        ${timeStrip(cur.l, a, b, isToday(cur) ? Math.min(b, Math.floor(Date.now() / 60000) * 60000) : 0)}
        <div class="st-hours">${[0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${String(h % 24).padStart(2, '0')}:00</span>`).join('')}</div></div>
      <div class="card st-week"><div class="st-wh"><div><h2>${state.stBack ? range : 'This week'}</h2>${state.stBack ? '' : `<div class="sub">${range}</div>`}</div><div class="grow"></div>
          <button class="btn st-cal-btn ${state.stCal ? 'open' : ''}" id="stCalBtn" aria-expanded="${!!state.stCal}" aria-haspopup="dialog">${CAL_IC}Pick a date</button>
          <button class="btn" data-week="1" ${!r.first || r.first >= dayKey(days[0]) ? 'disabled' : ''}>‹ Earlier</button><button class="btn" data-week="0" ${state.stBack ? '' : 'disabled'}>Today</button><button class="btn" data-week="-1" ${state.stBack ? '' : 'disabled'}>Later ›</button>${rm ? calendar(cm, rm, today, r.first, cur.key) : ''}</div>
        <div class="st-chart" style="height:${PX}px">${[0, 1, 2, 3, 4].map((i) => `<hr style="bottom:${i * 25}%"><q style="bottom:${i * 25}%">${step < 1 && i % 2 ? (i * step * 60) + 'm' : +(i * step).toFixed(1) + 'h'}</q>`).join('')}
          ${list.map((x) => `<button class="st-bar ${x === cur ? 'on' : ''}" ${x.key > dayKey(today) ? 'disabled' : ''} data-day="${x.key}" aria-pressed="${x === cur}" aria-label="${x.d.toLocaleDateString('en-GB', { weekday: 'long' })} ${dm(x.d)}: screen on ${fmtHm(x.on)}, sleep ${fmtHm(x.z)}" title="Screen on ${fmtHm(x.on)} · Sleep ${fmtHm(x.z)}"><em>${x.l.length ? fmtHm(Math.round(x.on / 60000) * 60000 + Math.round(x.z / 60000) * 60000) : '–'}</em>${seg('z', x.z, 17)}${seg('a', x.on, 24)}</button>`).join('')}</div>
        <div class="st-days">${list.map((x) => `<span class="${x === cur ? 'on' : x.key > dayKey(today) ? 'soon' : ''}">${isToday(x) ? 'Today' : `${x.d.toLocaleDateString('en-GB', { weekday: 'short' })} ${x.d.getDate()}`}</span>`).join('')}</div>
        <div class="st-foot"><span class="st-key"><i></i>Screen on</span><span class="st-key"><i class="z"></i>Sleep</span>${used.length ? `<span class="r">Average screen on <b>${fmtHm(used.reduce((s, x) => s + x.on, 0) / used.length)}</b> a day</span>` : ''}</div></div>
      ${appsCard(ap, days, cur, isToday(cur), range)}
      ${state.settings.autostart ? '' : `<div class="st-hint">${lineIc('bulb', 'tip')}<span>SysPulse counts only while it runs. To miss nothing, turn on <b>Start with Windows</b>.</span><button class="btn" id="stAuto">Open Setup</button></div>`}`;
      if (html === shown) return; // (nothing new: leave the page as it is)
      const f = document.activeElement, keep = body.contains(f) ? (f.dataset.day ? `[data-day="${f.dataset.day}"]` : f.dataset.pick ? `[data-pick="${f.dataset.pick}"]` : f.dataset.week ? `[data-week="${f.dataset.week}"]` : f.dataset.calm ? `[data-calm="${f.dataset.calm}"]` : f.dataset.stapps ? `[data-stapps="${f.dataset.stapps}"]` : f.id ? '#' + f.id : null) : null;
      shown = html;
      body.innerHTML = html;
      if (keep) $(keep, body)?.focus({ preventScroll: true });
    };
    // a day "ago" days back is in the week this many weeks back (weeks start on Monday)
    const weeksBack = (ago) => Math.floor((ago - (dayStart(0).getDay() + 6) % 7 + 6) / 7);
    const calOpen = (on) => {
      state.stCal = on;
      if (on) { const e = dayStart(state.stBack * 7); state.stCalM = new Date(e.getFullYear(), e.getMonth(), 1); } // opens on the month shown
    };
    $('#stBody').onclick = (e) => {
      const d = e.target.closest('[data-day]'), g = e.target.closest('[data-week]'), p = e.target.closest('[data-pick]'), m = e.target.closest('[data-calm]');
      const w = e.target.closest('[data-stapps]');
      if (w) state.stApps = w.dataset.stapps;
      else if (e.target.closest('#stAll')) state.stAll = !state.stAll;
      else if (e.target.closest('#stCalBtn')) calOpen(!state.stCal);
      else if (m) { const c = state.stCalM; state.stCalM = new Date(c.getFullYear(), c.getMonth() + Number(m.dataset.calm), 1); }
      else if (p) {
        // open the week (Monday to Sunday) with this day in it
        const [y, mo, da] = p.dataset.pick.split('-').map(Number), ago = Math.round((dayStart(0) - new Date(y, mo - 1, da)) / 864e5);
        state.stBack = weeksBack(ago); state.stDay = p.dataset.pick; calOpen(false);
        requestAnimationFrame(() => $('#stCalBtn')?.focus({ preventScroll: true }));
      }
      else if (d) state.stDay = d.dataset.day;
      else if (g) { const n = Number(g.dataset.week); state.stBack = n ? Math.max(0, state.stBack + n) : 0; state.stDay = null; if (state.stCal) calOpen(false); }
      else if (e.target.closest('.cal')) return;
      else if (e.target.closest('#stAuto')) return document.querySelector('#nav [data-page="setup"]').click();
      else return;
      draw();
    };
    // pointing at a day shows (grey) the 7 days that would open
    $('#stBody').onmouseover = (e) => {
      const c = e.target.closest('.cal'); if (!c) return;
      const p = e.target.closest('[data-pick]:not(:disabled)'), cells = [...c.querySelectorAll('[data-pick]')];
      cells.forEach((x) => x.classList.remove('pv', 'ps', 'pe'));
      if (!p || p.classList.contains('in')) return;
      const [y, mo, da] = p.dataset.pick.split('-').map(Number), ago = Math.round((dayStart(0) - new Date(y, mo - 1, da)) / 864e5), w = weeksBack(ago) * 7 + (dayStart(0).getDay() + 6) % 7;
      const a = dayKey(dayStart(w)), b = dayKey(dayStart(w - 6));
      const on = cells.filter((x) => x.dataset.pick >= a && x.dataset.pick <= b && !x.classList.contains('in'));
      on.forEach((x, i) => { x.classList.add('pv'); const dow = Number(x.dataset.dow); if (!i || dow === 0) x.classList.add('ps'); if (i === on.length - 1 || dow === 6) x.classList.add('pe'); });
    };
    $('#stBody').onmouseleave = () => document.querySelectorAll('.cal .pv').forEach((x) => x.classList.remove('pv', 'ps', 'pe'));
    // Esc or a click outside closes it
    if (!window.__stCalClose) {
      window.__stCalClose = true;
      document.addEventListener('mousedown', (e) => { if (state.stCal && document.querySelector('.cal') && !e.target.closest('.cal, #stCalBtn')) { state.stCal = false; state.stRedraw?.(); } });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.stCal && document.querySelector('.cal')) { state.stCal = false; state.stRedraw?.(); $('#stCalBtn')?.focus(); } });
    }
    state.stCal = false;
    state.stRedraw = draw;
    draw();
    onTick = () => { if (++ticks % 10 === 0) draw(); };
  };
  // Which apps and games were in front: the whole week, or the day you picked on the chart
  function appsCard(ap, days, cur, today, range) {
    if (!ap || (!ap.since && !Object.keys(ap.days).length)) return '';
    const one = state.stApps !== 'week', sum = new Map();
    for (const k of one ? [cur.key] : days.map(dayKey)) for (const [n, ms, g] of ap.days[k] || []) { const r = sum.get(n) || [n, 0, 0]; r[1] += ms; r[2] = r[2] || g; sum.set(n, r); }
    const l = [...sum.values()].filter((r) => r[1] >= 60000).sort((a, b) => b[1] - a[1]), total = (g) => l.filter((r) => !r[2] === !g).reduce((a, r) => a + r[1], 0), show = state.stAll ? l : l.slice(0, 8);
    const from = (one ? cur.d : days[0]).getTime(), to = dayStart(-1, one ? cur.d : days[6]).getTime(), since = ap.since || Date.now(), D = new Date(since), sd = D.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
    const note = since >= to ? `Only the games of your recorded sessions. Everything else is counted since ${sd}.` : since > from ? `Everything is counted since ${sd}, ${String(D.getHours()).padStart(2, '0')}:${String(D.getMinutes()).padStart(2, '0')}. Before that, only the games of your recorded sessions.` : '';
    const dn = today ? 'Today' : cur.d.toLocaleDateString('en-GB', { weekday: 'long' }) + ' ' + cur.d.getDate() + '/' + (cur.d.getMonth() + 1);
    return `<div class="card st-apps"><div class="st-wh"><div><h2>Apps and games</h2><div class="sub">What you had in front while the screen was on. Only its name is kept, on this PC.</div></div><div class="grow"></div>
        <div class="seg" role="group" aria-label="Which days">${[['day', dn], ['week', state.stBack ? range : 'This week']].map(([v, n]) => `<button data-stapps="${v}" class="${one === (v === 'day') ? 'on' : ''}" aria-pressed="${one === (v === 'day')}">${n}</button>`).join('')}</div></div>
      ${l.length ? `<div class="sa-key">${total(1) ? `<span class="st-key"><i></i>Games <b>${fmtHm(total(1))}</b></span>` : ''}${total(0) ? `<span class="st-key"><i class="ap"></i>Other apps <b>${fmtHm(total(0))}</b></span>` : ''}</div>
      <div class="sa-list">${show.map(([n, ms, g]) => `<span class="nm" title="${esc(n)}">${esc(n)}</span><span class="tr"><i class="${g ? '' : 'ap'}" style="width:${(ms / l[0][1]) * 100}%"></i></span><b>${fmtHm(ms)}</b>`).join('')}</div>
      ${l.length > 8 ? `<button class="btn" id="stAll">${state.stAll ? 'Show fewer' : `Show all ${l.length}`}</button>` : ''}` : '<div class="empty">Nothing here yet.</div>'}
      ${note ? `<div class="sub sa-note">${note}</div>` : ''}</div>`;
  }
  const CAL_IC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
  // A month, Monday first. Under each day a small bar: screen on that day (full = 12 h). Orange band = the 7 days shown now.
  function calendar(m0, r, today, first, sel) {
    const tk = dayKey(today), last = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate();
    const sB = state.stBack * 7 + (today.getDay() + 6) % 7, shown = [dayKey(dayStart(sB)), dayKey(dayStart(sB - 6))];
    const on = (l) => l.filter((x) => x[2] === 'o').reduce((s, x) => s + x[1] - x[0], 0);
    let g = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => `<i aria-hidden="true">${w}</i>`).join('') + '<b></b>'.repeat((m0.getDay() + 6) % 7);
    for (let d = 1; d <= last; d++) {
      const dt = new Date(m0.getFullYear(), m0.getMonth(), d), key = dayKey(dt), dow = (dt.getDay() + 6) % 7, c = [];
      if (key >= shown[0] && key <= shown[1]) { c.push('in'); if (key === shown[0] || !dow || d === 1) c.push('s'); if (key === shown[1] || dow === 6 || d === last) c.push('e'); }
      if (key === sel) c.push('sel');
      if (key === tk) c.push('today');
      const ms = on(r.days[key] || []), off = key > tk || !first || key < first;
      const name = dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
      g += `<button class="cal-d ${c.join(' ')}" data-pick="${key}" data-dow="${dow}" ${off ? 'disabled' : ''} aria-label="${name}${ms ? ', screen on ' + fmtHm(ms) : ''}" title="${off ? (key > tk ? 'Not yet' : 'Nothing saved') : ms ? 'Screen on ' + fmtHm(ms) : 'Nothing saved'}"><span>${d}</span>${ms >= 60000 ? `<u style="--f:${Math.min(100, (ms / 432e5) * 100)}%"></u>` : ''}</button>`;
    }
    const firstM = first ? first.slice(0, 7) : tk.slice(0, 7), mk = key => key.slice(0, 7), here = dayKey(m0);
    return `<div class="cal" role="dialog" aria-label="Pick a date"><div class="cal-h"><b>${m0.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b>
      <button data-calm="-1" title="Earlier month" aria-label="Earlier month" ${mk(here) <= firstM ? 'disabled' : ''}>‹</button><button data-calm="1" title="Later month" aria-label="Later month" ${mk(here) >= mk(tk) ? 'disabled' : ''}>›</button></div>
      <div class="cal-g">${g}</div><div class="cal-f"><u></u>Screen on that day (full bar = 12 h)<button class="btn" data-week="0">Today</button></div></div>`;
  }

  // ---------------------------------------------------------------- Laptop
  const BAT_RANGES = [1 / 6, 0.5, 1, 2, 5]; // hours on the battery chart
  // your last choice, kept between starts (the first time: 10 minutes)
  const batRange = () => BAT_RANGES.find((h) => Math.abs(h - (state.settings?.batRange || 0)) < 0.01) || BAT_RANGES[0];
  // whole numbers that still add up to the total
  function splitWhole(parts, total) {
    const all = parts.reduce((s, x) => s + x, 0);
    if (!(all > 0)) return parts.map(() => 0);
    const raw = parts.map((x) => (x / all) * total), out = raw.map(Math.floor);
    let left = Math.round(total - out.reduce((s, x) => s + x, 0));
    raw.map((x, i) => [x - out[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (left-- > 0) out[i]++; });
    return out;
  }
  // One discharge opened: active / sleep time, and what used the battery (estimate)
  function dischargeView(x) {
    const u = x.use, drop = x.from - x.to, sumT = (l) => l.reduce((s, p) => s + p[1] - p[0], 0);
    const sleepMs = sumT(u.sleep), closedMs = sumT(u.closed), active = Math.max(0, x.endT - x.startT - sleepMs - closedMs);
    const sleepDrop = Math.min(drop, u.sleepDrop), closedDrop = Math.min(drop - sleepDrop, u.closedDrop), awake = drop - sleepDrop - closedDrop;
    const part = (e) => (u.totalE > 0 ? (e / u.totalE) * awake : 0);
    let rows = u.apps.map(([n, ms, e]) => ({ n, ms, v: part(e) })).filter((r) => r.ms >= 30000 || (r.v / drop) >= 0.005);
    const other = { n: 'Other apps', ms: u.other?.[0] || 0, v: part(u.other?.[1] || 0) };
    for (const r of rows.splice(rows.length > 6 ? 5 : 6)) { other.ms += r.ms; other.v += r.v; }
    if (other.ms >= 30000 || other.v / drop >= 0.005) rows.push(other);
    const sys = [{ n: 'Screen and system', k: 'sy', ms: null, v: Math.max(0, awake - rows.reduce((s, r) => s + r.v, 0)) }];
    if (sleepMs) sys.push({ n: 'Sleep', k: 'z', ms: sleepMs, v: sleepDrop });
    if (closedMs) sys.push({ n: 'SysPulse was closed', k: 'sy', ms: closedMs, v: closedDrop });
    const all = [...rows, ...sys], share = splitWhole(all.map((r) => r.v), 100), bat = splitWhole(all.map((r) => r.v), drop), max = Math.max(...all.map((r) => r.v), 0.01);
    const line = (r, i) => `<${r.k ? 'span' : 'b'} class="nm" title="${esc(r.n)}">${esc(r.n)}</${r.k ? 'span' : 'b'}><span class="n">${r.ms ? fmtHm(r.ms) : ''}</span><span class="tr"><i class="${r.k || ''}" style="width:${(r.v / max) * 100}%"></i></span><span class="n">${share[i]}%</span><b class="n">${bat[i] ? '−' + bat[i] + '%' : r.v / drop >= 0.005 ? '<1%' : '0%'}</b>`;
    const cut = [...u.sleep.map((p) => [...p, 'z']), ...u.closed.map((p) => [...p, 'x'])].sort((p, q) => p[0] - q[0]), strip = [];
    let t = x.startT;
    for (const p of cut) { if (p[0] > t) strip.push([t, p[0], 'o']); strip.push(p); t = Math.max(t, p[1]); }
    if (t < x.endT) strip.push([t, x.endT, 'o']);
    return `<div class="bs-d"><div>${timeSum([['o', 'Active', active], ['z', 'Sleep', sleepMs], ...(closedMs ? [['x', 'SysPulse closed', closedMs]] : [])])}
        ${timeStrip(strip, x.startT, x.endT)}<div class="st-hours"><span style="left:0">${clock(x.startT)}</span><span style="left:100%">${clock(x.endT)}</span></div></div>
      <div class="bs-apps"><span class="hd">App</span><span class="hd n">Time</span><span class="hd">Estimate</span><span class="hd n">Share</span><span class="hd n">Battery</span>
        ${rows.map(line).join('')}${rows.length ? '<span class="ln"></span>' : ''}${sys.map((r, i) => line(r, rows.length + i)).join('')}<span class="ln"></span>
        <b>Total</b><b class="n">${fmtHm(x.endT - x.startT)}</b><span>${x.from}% → ${x.to}%</span><span class="n">100%</span><b class="n big">−${drop}%</b></div></div>`;
  }

  let batMarkT = null; // the row matching the period picked on the chart below
  // find the row of the same kind that overlaps the picked time most; mark it and scroll the list (not the page) to it
  const markBatLog = (a, b, mode) => {
    batMarkT = null;
    let best = 0;
    for (const it of $$('#batLog .bs-it')) {
      if (it.dataset.mode !== mode) continue;
      const o = Math.min(b, Number(it.dataset.to)) - Math.max(a, Number(it.dataset.from));
      if (o > best) { best = o; batMarkT = Number(it.dataset.from); }
    }
    $$('#batLog .bs-it').forEach((it) => it.classList.toggle('mark', Number(it.dataset.from) === batMarkT));
    const it = $('#batLog .bs-it.mark'), l = $('#batLog .bs-list');
    if (it && l) l.scrollTo({ top: l.scrollTop + it.getBoundingClientRect().top - l.getBoundingClientRect().top, behavior: 'smooth' });
    return batMarkT != null;
  };
  pages.laptop = () => {
    const s0 = last();
    if (!s0?.battery) {
      $('#page').innerHTML = `
        <div class="page-head"><div><h1>Laptop</h1><p>Battery: charge, health, and whether you play plugged in or on battery.</p></div></div>
        <div class="card off-card"><div class="off-ic">⏻</div><h2>No battery in this PC</h2><div class="sub">This page is for laptops. On a desktop PC it stays off — nothing to set up.</div></div>`;
      onTick = () => { if (last()?.battery) pages.laptop(); };
      return;
    }
    const pSeries = [{ label: 'Charge', color: BAT_C.flat, get: (r) => r.battery?.pct }];
    const rSeries = [{ label: 'Power in (+) / out (−)', color: BAT_C.flat, get: (r) => r.battery?.rate }];
    // (only for the legends: what the colours mean)
    const pLegend = [{ label: 'Charging', color: BAT_C.up }, { label: 'On battery', color: BAT_C.down }, { label: 'Plugged in, not charging', color: BAT_C.flat }];
    const rLegend = [{ label: 'Charging (+)', color: BAT_C.up }, { label: 'Using the battery (−)', color: BAT_C.down }];
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Laptop</h1><p>Battery: charge, health, and whether you play plugged in or on battery.</p></div><div class="grow"></div>${hiddenBar('laptop')}</div>
      <div id="batNote"></div>
      <div class="tiles one-row many" id="tiles"></div>
      ${chartsArea('laptop', [
        ['c-bat-log', `<div class="card"><div class="bs-h"><div><h2>Recent charging & battery use</h2><div class="sub hint">Click a time on battery to see where the battery went. The last 20 are kept.</div></div><div class="grow"></div><span class="fd">Show</span><div class="seg" id="batShow">${[3, 5].map((n) => `<button data-n="${n}" class="${(state.settings.batShow || 3) === n ? 'on' : ''}">${n}</button>`).join('')}</div></div><div id="batLog"></div></div>`, { w: 'full', fixedHeight: true }],
        ['c-bat-hist', `<div class="card" data-xl><div class="page-head bh-head"><div><h2>Battery charge</h2><div class="sub hint">The last minutes or hours. Drag the chart or use the mouse wheel on it to go back, up to 7 days.</div></div><div class="grow"></div>
            <div class="seg" id="bhRange">${BAT_RANGES.map((h) => `<button data-h="${h}" class="${batRange() === h ? 'on' : ''}">${h < 1 ? Math.round(h * 60) + ' min' : h + ' h'}</button>`).join('')}</div></div>
          ${legend(pLegend)}<div class="chart"><canvas id="cBh"></canvas></div><div id="bhPick" class="bh-pick"></div></div>`, { w: 'full', h: 'l' }],
        ['c-bat-rate', card('Charging / using', 'Watts: + = charging, − = running on the battery', 'cBr', rLegend), { w: 'full', h: 'm' }],
      ])}`;
    // the watts line is coloured by its sign
    const rUp = liveChart('cBr', rSeries, { unit: ' W' });
    const chR = rUp ? charts[charts.length - 1] : null; // (a hidden chart isn't created)
    if (chR) chR.data.datasets[0].segment = { borderColor: (ctx) => (ctx.p1.parsed.y > 0 ? BAT_C.up : ctx.p1.parsed.y < 0 ? BAT_C.down : BAT_C.flat) };
    const ups = [rUp, batteryHistoryChart()];
    ups.forEach((u) => u && u());
    // the list of finished periods (asked again whenever a new period starts): 3 or 5 in view, scroll for the rest
    let logFor = null;
    const fitLog = () => {
      const box = $('.bs-list');
      if (!box) return;
      const open = $('.bs-d', box);
      box.style.maxHeight = (state.settings.batShow || 3) * 47 + (open ? open.offsetHeight : 0) + 'px';
    };
    const drawLog = async () => {
      if (!$('#batLog') || !cp.batteryLog) return;
      const log = await cp.batteryLog().catch(() => []);
      const box = $('#batLog');
      if (!box) return;
      const top = $('.bs-list', box)?.scrollTop || 0;
      box.innerHTML = log.length ? `<div class="bs-list">${log.map((x) => {
        const p = batPace(x.mode, x.from, x.to, x.endT - x.startT);
        const on = x.mode === 'battery', can = on && !!x.use, open = can && state.batOpen === x.startT, tag = can ? 'button' : 'div';
        return `<div class="bs-it ${open ? 'open' : ''}${batMarkT === x.startT ? ' mark' : ''}" data-from="${x.startT}" data-to="${x.endT}" data-mode="${x.mode}"><${tag} class="bs-row" ${can ? `data-bs="${x.startT}" aria-expanded="${open}"` : on ? 'title="Noted before SysPulse kept the apps"' : ''}>
          <span class="bl-k"><span class="bl-dot ${on ? 'bat' : 'chg'}"></span><b>${on ? 'On battery' : 'Charging'}</b></span>
          <span>${dateClock(x.startT)} – ${new Date(x.startT).toDateString() === new Date(x.endT).toDateString() ? clock(x.endT) : dateClock(x.endT)}</span><span>${x.from}% → ${x.to}%</span>
          <span><b>${p.diff > 0 ? '+' : '−'}${Math.abs(p.diff)}%</b> in ${fmtHm(p.ms)}</span><span class="r">${p.perHour != null ? `≈ ${Math.round(p.perHour)}% per hour` : ''}</span>
          ${can ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>' : '<span></span>'}</${tag}>${open ? dischargeView(x) : ''}</div>`;
      }).join('')}</div>` : '<div class="empty">Nothing yet — unplug or plug in your laptop, and the time it took is noted here.</div>';
      fitLog();
      if ($('.bs-list', box)) $('.bs-list', box).scrollTop = top;
    };
    on(window, 'resize', fitLog);
    if ($('#batLog')) $('#batLog').onclick = async (e) => {
      const r = e.target.closest('[data-bs]');
      if (!r) return;
      const t = Number(r.dataset.bs);
      state.batOpen = state.batOpen === t ? null : t;
      await drawLog();
      const it = $(`#batLog [data-bs="${t}"]`);
      if (!it) return;
      it.focus({ preventScroll: true });
      if (state.batOpen) { const l = $('.bs-list'); l.scrollTop += it.getBoundingClientRect().top - l.getBoundingClientRect().top; $('.bs-d', l)?.classList.add('in'); }
    };
    if ($('#batShow')) $('#batShow').onclick = (e) => {
      const n = Number(e.target.closest('button')?.dataset.n);
      if (!n) return;
      state.settings.batShow = n;
      $$('#batShow button').forEach((x) => x.classList.toggle('on', Number(x.dataset.n) === n));
      fitLog();
      cp.setSettings({ batShow: n }).then((s) => (state.settings = s));
    };
    const draw = () => {
      const b = last()?.battery;
      if (!b) return;
      if (b.since && b.since.t !== logFor) { logFor = b.since.t; drawLog(); }
      const T = (id, html) => [id, hx('laptop', id, html)];
      // playing on battery: most laptops cut CPU / GPU power → fewer FPS
      $('#batNote').innerHTML = !b.ac && last()?.fps ? '<div class="banner"><div><b>You are playing on battery.</b> Most laptops lower the processor and graphics card power on battery, so games get fewer FPS. Plug in for full performance.</div></div>' : '';
      const src = b.ac ? (b.charging ? 'Charging' : 'Plugged in') : 'On battery';
      // the period running now: "−25% in 40 min" on battery, "+30% in 45 min" while charging
      const sn = b.since;
      const now = last().t;
      const pace = sn && b.pct != null ? batPace(sn.mode, sn.pct, b.pct, now - sn.t) : null;
      const since = sn?.fromAppStart ? 'since SysPulse started' : sn?.mode === 'battery' ? 'since unplugged' : 'since plugged in';
      // charging: time to full at the pace measured so far (≈)
      const toFull = sn?.mode === 'charging' && pace?.perHour > 0 && b.pct < 100 ? ((100 - b.pct) / pace.perHour) * 3600 : null;
      const periodTile = !sn ? tile('This period', '--', '', 'Measuring…')
        : sn.mode === 'full' ? tile('Plugged in', b.pct >= 99 ? 'Full' : 'Not charging', '', `for ${fmtSpan(now - sn.t)}${sn.fullAt ? '' : b.pct < 99 ? ' — the laptop may hold the charge lower to protect the battery' : ''}`, '', 'txt')
        : tile(sn.mode === 'battery' ? 'Battery used' : 'Charged', pace.diff ? `${pace.diff > 0 ? '+' : '−'}${Math.abs(pace.diff)}` : '0', '%',
          `in ${fmtSpan(pace.ms)} ${since}${pace.perHour != null ? ` · ≈ ${Math.round(pace.perHour)}%/h` : ' · measuring…'}`);
      if (!state.dragTile) $('#tiles').innerHTML = ordered('laptop', [
        T('b-pct', tile('Battery', b.pct ?? '--', '%', src, b.pct != null ? healthChip(b.pct, 30, 15) : '', 'big')),
        T('b-period', periodTile),
        T('b-src', tile('Power source', b.ac ? 'Plug' : 'Battery', '', b.ac ? 'Full performance' : 'Games may get fewer FPS', b.ac ? '<span class="status-chip good" title="Plugged in">✓</span>' : '<span class="status-chip warning" title="On battery">●</span>', 'txt')),
        T('b-rate', tile(b.rate != null && b.rate < 0 ? 'Using' : 'Charging at', b.rate != null ? Math.abs(b.rate) : '--', 'W', b.rate == null ? 'Not reported by this laptop' : b.rate < 0 ? 'from the battery' : 'into the battery')),
        T('b-left', toFull != null ? tile('Full in', `≈ ${fmtLeft(toFull)}`, '', 'At the charging pace so far', '', 'txt')
          : tile('Time left', fmtLeft(b.secLeft), '', b.ac ? (b.charging ? 'Measuring the charging pace…' : 'Only on battery') : 'At the current use (Windows estimate)', '', 'txt')),
        T('b-health', tile('Battery health', b.health ?? '--', '%', b.fullWh && b.designWh ? `${b.fullWh} of ${b.designWh} Wh when new` : 'Not reported by this laptop', healthChip(b.health))),
        T('b-cycles', tile('Charge cycles', b.cycles ?? '--', '', b.cycles ? 'Full charges so far' : 'Not reported by this laptop')),
      ]);
    };
    draw();
    onTick = () => { draw(); ups.forEach((u) => u && u()); };
  };
  // ---- Battery charge over hours (Laptop page): 5 / 12 / 24 h at a time, "Earlier" / "Later", a mark every hour.
  // Little history yet → it shows just what there is, zoomed in. Click a part of the line → that period + the sessions played then.
  function batteryHistoryChart() {
    const canvas = $('#cBh');
    if (!canvas) return null;
    let hist = [], sessions = [], pickRun = null, tick = 0;
    const GAP = 5 * 60000; // no point for 5 minutes = SysPulse wasn't running: the line breaks there
    const stateOf = (b) => (!b.ac ? 'b' : b.charging ? 'c' : 'f');
    const COL = { b: BAT_C.down, c: BAT_C.up, f: BAT_C.flat };
    // the saved history + the newest seconds the window already has
    const all = () => {
      const lastT = hist.length ? hist[hist.length - 1][0] : 0;
      return hist.concat(state.history.filter((r) => r.t > lastT && r.battery?.pct != null).map((r) => [r.t, r.battery.pct, stateOf(r.battery)]));
    };
    // the picked period: a light band behind the line
    const band = {
      id: 'batBand',
      beforeDatasetsDraw(ch) {
        if (!pickRun) return;
        const x = ch.scales.x, { top, bottom } = ch.chartArea;
        const a = Math.max(x.left, x.getPixelForValue(pickRun.a)), b = Math.min(x.right, x.getPixelForValue(pickRun.b));
        if (b <= a) return;
        const c = ch.ctx;
        c.save();
        c.fillStyle = `rgba(${colors.w}, 0.07)`;
        c.fillRect(a, top, b - a, bottom - top);
        c.strokeStyle = `rgba(${colors.w}, 0.25)`;
        c.setLineDash([4, 4]);
        c.beginPath(); c.moveTo(a, top); c.lineTo(a, bottom); c.moveTo(b, top); c.lineTo(b, bottom); c.stroke();
        c.restore();
      },
    };
    const ch = make(canvas, { series: [{ label: 'Charge', color: BAT_C.flat }], unit: '%', min: 0, max: 100, plugins: [band] });
    charts.push(ch);
    const ds = ch.data.datasets[0];
    // the line and the area under it take the colour of what the battery was doing
    // (the step where it changed — e.g. plugged in after it dropped — takes the colour of where it went: down is never green)
    const segCol = (ctx) => { const p0 = ds.data[ctx.p0DataIndex], p1 = ds.data[ctx.p1DataIndex]; const st = p1?.s === 'c' && p0 && p0.s !== 'c' && p1.y < p0.y ? p0.s : p1?.s; return COL[st] || BAT_C.flat; };
    ds.fill = 'origin';
    // (the area: a soft fill that fades out towards the bottom, so the line stands out)
    ds.segment = { borderColor: segCol, backgroundColor: (ctx) => { const { chartArea: ar, ctx: g } = ctx.chart, c = segCol(ctx); if (!ar) return c + '18'; const gr = g.createLinearGradient(0, ar.top, 0, ar.bottom); gr.addColorStop(0, c + '24'); gr.addColorStop(1, c + '05'); return gr; } };
    ds.pointHitRadius = 6;
    // (over more than a day the marks show the day too: "Tue 18:00", or just "Tue 3 Dec" a day apart)
    const dayName = (v) => new Date(v).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    Object.assign(ch.options.scales.x.ticks, { display: true, autoSkip: false, maxTicksLimit: 60,
      callback: (v) => (tickStep >= 24 * 3600e3 ? dayName(v) : (ch.scales.x.max - ch.scales.x.min) > 26 * 3600e3 ? dayClock(v) : clock(v)) });
    // marks on round times of YOUR clock (17:00, 18:00… or :15 / :30 when zoomed in), not wherever the chart starts
    let tickStep = 3600e3;
    ch.options.scales.x.afterBuildTicks = (scale) => {
      const d = new Date(scale.min);
      d.setSeconds(0, 0);
      const stepMin = tickStep / 60000;
      d.setMinutes(stepMin >= 60 ? 0 : Math.ceil(d.getMinutes() / stepMin) * stepMin);
      if (stepMin >= 24 * 60) d.setHours(0); // (a mark every day: at midnight)
      else if (stepMin >= 120) d.setHours(Math.ceil(d.getHours() / (stepMin / 60)) * (stepMin / 60));
      let t = d.getTime();
      while (t < scale.min) t += tickStep;
      const ticks = [];
      for (; t <= scale.max; t += tickStep) ticks.push({ value: t });
      scale.ticks = ticks;
    };
    ch.options.plugins.tooltip.callbacks.title = (items) => (items.length ? dateClock(items[0].parsed.x) : '');

    const draw = () => {
      const pts = all();
      const now = last()?.t || Date.now();
      const H = batRange() * 3600e3;
      if (state.batEnd && state.batEnd >= now) state.batEnd = null;
      const end = state.batEnd || now;
      let start = end - H;
      const first = pts.length ? pts[0][0] : now;
      // not that much history yet: show just what there is (zoomed in), not an empty chart
      if (!state.batEnd && first > start) start = Math.max(start, first - Math.max(60000, (now - first) * 0.03));
      const span = end - start;
      const step = span <= 12 * 60000 ? 60000 : span <= 35 * 60000 ? 5 * 60000 : span <= 65 * 60000 ? 10 * 60000 : span <= 1.5 * 3600e3 ? 15 * 60000 : span <= 3 * 3600e3 ? 30 * 60000 : span <= 8 * 3600e3 ? 3600e3 : span <= 14 * 3600e3 ? 2 * 3600e3
        : span <= 26 * 3600e3 ? 3 * 3600e3 : span <= 50 * 3600e3 ? 6 * 3600e3 : 24 * 3600e3;
      ch.options.scales.x.min = start;
      ch.options.scales.x.max = end;
      tickStep = step;
      const data = [];
      let prev = null;
      for (const p of pts) {
        if (p[0] < start - step || p[0] > end + 60000) { prev = p; continue; }
        if (prev && p[0] - prev[0] > GAP && data.length) data.push({ x: prev[0] + 1, y: null, s: p[2] });
        data.push({ x: p[0], y: p[1], s: p[2] });
        prev = p;
      }
      ds.data = data;
      ch.update('none');
    };
    // click on the line: the whole run around that moment with the same colour (no break in between)
    const pick = (x) => {
      const pts = all();
      let i = pts.findIndex((p) => p[0] > x) - 1;
      if (i === -2) i = pts.length - 1;
      if (i < 0) return;
      let a = i, b = i;
      while (a > 0 && pts[a - 1][2] === pts[i][2] && pts[a][0] - pts[a - 1][0] <= GAP) a--;
      while (b < pts.length - 1 && pts[b + 1][2] === pts[i][2] && pts[b + 1][0] - pts[b][0] <= GAP) b++;
      const s = pts[i][2];
      pickRun = { a: pts[a][0], b: b === pts.length - 1 && x > pts[b][0] - GAP ? Math.max(pts[b][0], last()?.t || 0) : pts[b][0] };
      const from = pts[a][1], to = pts[b][1];
      const p = batPace(s, from, to, pickRun.b - pickRun.a);
      const name = s === 'b' ? 'On battery' : s === 'c' ? 'Charging' : 'Plugged in, not charging';
      const played = sessions.filter((x2) => x2.startedAt < pickRun.b && x2.startedAt + (x2.summary?.duration || 0) * 1000 > pickRun.a);
      $('#bhPick').innerHTML = `<div class="bh-row"><span class="bl-k"><span class="bl-dot" style="background:${COL[s]}"></span><b>${name}</b></span>
          <span>${dateClock(pickRun.a)} – ${new Date(pickRun.a).toDateString() === new Date(pickRun.b).toDateString() ? clock(pickRun.b) : dateClock(pickRun.b)}</span><span>${from}% → ${to}%</span>
          <span><b>${p.diff > 0 ? '+' : p.diff < 0 ? '−' : ''}${Math.abs(p.diff)}%</b> in ${fmtSpan(p.ms)}</span>${p.perHour != null ? `<span class="fd">≈ ${Math.round(p.perHour)}% per hour</span>` : ''}
          <button class="bh-x" id="bhX" title="Close">×</button></div>
        <div class="bh-played">${played.length ? `<span class="fd">Played then:</span> ${played.map((x2) => `<button class="tag bh-sess" data-open-session="${esc(x2.id)}">${esc(x2.game || x2.name || 'Session')} · ${clock(x2.startedAt)} · ${fmtLeft(x2.summary?.duration || 60)} ›</button>`).join('')}`
          : '<span class="fd">No session was recorded in this time.</span>'}</div>`;
      const inLog = markBatLog(pickRun.a, pickRun.b, s === 'b' ? 'battery' : 'charging');
      $('#bhPick .bh-played').insertAdjacentHTML('beforeend', `<span class="fd bh-up">${inLog ? '↑ Marked in Recent charging & battery use' : b === pts.length - 1 ? 'Still going: it shows in Recent charging & battery use when it ends' : 'Not in Recent charging & battery use (it keeps the last 20)'}</span>`);
      ch.update('none');
    };
    ch.options.onClick = (evt) => {
      if (dragged) return; // (letting go after a drag isn't a click)
      const x = ch.scales.x.getValueForPixel(evt.x);
      if (x != null) pick(x);
    };
    // Hold the chart and drag it: to the right = earlier, to the left = later (stops at the oldest point and at now)
    let grab = null, dragged = false, frame = 0;
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const { left, right } = ch.chartArea, H = batRange() * 3600e3;
      grab = { x: e.clientX, end: state.batEnd || last()?.t || Date.now(), perPx: H / Math.max(1, right - left) };
      dragged = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!grab) return;
      const dx = e.clientX - grab.x;
      if (!dragged) {
        if (Math.abs(dx) < 5) return;
        dragged = true;
        canvas.setPointerCapture(e.pointerId); // (keeps moving when the mouse leaves the chart)
        canvas.style.cursor = 'grabbing';
        ch.options.plugins.tooltip.enabled = false;
      }
      const now = last()?.t || Date.now(), pts = all();
      const oldest = (pts.length ? pts[0][0] : now) + batRange() * 3600e3;
      const end = Math.max(oldest, grab.end - dx * grab.perPx);
      state.batEnd = end >= now ? null : end;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (canvas.isConnected) draw(); });
    });
    const letGo = () => {
      if (!grab) return;
      grab = null;
      canvas.style.cursor = 'grab';
      ch.options.plugins.tooltip.enabled = true;
    };
    canvas.addEventListener('pointerup', letGo);
    canvas.addEventListener('pointercancel', letGo);
    canvas.addEventListener('pointerleave', () => { if (!dragged) letGo(); });
    // the mouse wheel on the chart (like the session charts): up = later, down = earlier; the side wheel too.
    // At now / at the oldest point it just stops: the page scrolls only with the mouse off the chart.
    canvas.addEventListener('wheel', (e) => {
      let d = e.deltaX || -e.deltaY;
      if (!d) return;
      if (e.deltaMode === 1) d *= 40; else if (e.deltaMode === 2) d *= 400; // (lines / pages → pixels)
      const now = last()?.t || Date.now(), pts = all(), H = batRange() * 3600e3;
      const oldest = (pts.length ? pts[0][0] : now) + H, end0 = state.batEnd || now;
      e.preventDefault();
      if ((d > 0 && !state.batEnd) || (d < 0 && end0 <= oldest)) return;
      const { left, right } = ch.chartArea;
      const end = Math.max(oldest, end0 + (d * H) / Math.max(1, right - left));
      state.batEnd = end >= now ? null : end;
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (canvas.isConnected) draw(); });
    }, { passive: false });
    $('#bhPick').innerHTML = `<span class="fd">${lineIc('bulb', 'tip')} Click a green or red part to see that period — when, how much, and which sessions you played.</span>`;
    $('#bhPick').onclick = (e) => {
      if (e.target.closest('#bhX')) { pickRun = null; $('#bhPick').innerHTML = ''; batMarkT = null; $$('#batLog .bs-it.mark').forEach((it) => it.classList.remove('mark')); ch.update('none'); return; }
      const s2 = e.target.closest('[data-open-session]');
      if (s2) { state.page = 'sessions'; state.sessionId = s2.dataset.openSession; state.compare = null; state.savedCards = false; render(); }
    };
    $('#bhRange').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const r = BAT_RANGES.find((h) => Math.abs(h - Number(b.dataset.h)) < 0.01);
      state.settings.batRange = r;
      cp.setSettings({ batRange: r }).then((s) => (state.settings = s));
      $$('#bhRange button').forEach((x) => x.classList.toggle('on', x === b));
      draw();
    };
    const load = () => Promise.all([cp.batteryHistory ? cp.batteryHistory().catch(() => []) : [], listSessions().catch(() => [])])
      .then(([h, ss]) => { hist = h || []; sessions = ss || []; if ($('#cBh')) draw(); });
    load();
    draw();
    // every 5 s: redraw; every 5 minutes: read the saved history again
    return () => { tick++; if (tick % 300 === 0) load(); else if (tick % 5 === 0) draw(); };
  }

  // greys out "Laptop" in the menu when there is no battery (it can still be opened)
  function markLaptopNav() {
    const btn = document.querySelector('#nav button[data-page="laptop"]');
    if (btn) btn.classList.toggle('nav-off', !last()?.battery);
  }

  pages.specs = async () => {
    $('#page').innerHTML = `<div class="page-head"><div><h1>Specs</h1><p>What is inside your PC.</p></div></div><div class="empty">Reading your hardware…</div>`;
    const sp = await cp.specs();
    if (state.page !== 'specs') return;
    if (!sp) {
      $('#page').innerHTML = `<div class="page-head"><div><h1>Specs</h1></div></div><div class="card"><div class="empty">Could not read the specs.</div></div>`;
      return;
    }
    const row = (k, v) => (v == null || v === '' ? '' : `<div class="spec"><span>${k}</span><b>${esc(v)}</b></div>`);
    const igpu = (n) => /intel.*(uhd|iris|graphics)|radeon\(tm\) graphics$|radeon graphics$/i.test(n || '') && !/arc a\d|arc b\d/i.test(n || '');
    // (rate = { lvl: 'good' | 'mid' | 'bad', why } — the coloured dot and its reason, when "Rate my parts" is on)
    const block = (title, icon, body, rate) => `<div class="card spec-card"><h2>${icon}${title}${rate ? `<span class="rate-dot ${rate.lvl}" title="${esc(rate.why)}"></span>` : ''}</h2>${rate ? `<div class="rate-why ${rate.lvl}">${esc(rate.why)}</div>` : ''}${body}</div>`;
    const gb = (v) => (v == null ? null : v >= 100 ? `${Math.round(v)} GB` : `${Math.round(v)} GB`);
    const tb = (v) => (v == null ? null : v >= 1000 ? `${(v / 1024).toFixed(v >= 1900 ? 0 : 1)} TB` : `${Math.round(v)} GB`);
    const c = sp.cpu || {}, b = sp.board || {}, ram = sp.ram || {};
    const mods = ram.modules || [];
    // Every screen: brand + model (from Windows) and resolution / refresh rate (from Electron), main screen first
    const mons = sp.monitors || [];
    const monName = (m) => (m ? `${MON_MAKERS[m.maker] || m.maker || ''} ${m.name || ''}`.trim() : '');
    const disp = [...(sp.displays || [])].sort((a, b) => b.internal - a.internal || b.primary - a.primary); // laptop screen first, then the main one
    // How the screen is plugged in (Windows "video output technology")
    const CONN = { 0: 'VGA', 4: 'DVI', 5: 'HDMI', 6: 'Built-in (LVDS)', 10: 'DisplayPort', 11: 'Built-in (eDP)', 12: 'UDI', 13: 'Built-in', 15: 'Wireless (Miracast)', 16: 'USB (DisplayLink)', 2147483648: 'Built-in' };
    const isBuiltIn = (m, d) => d?.internal || [6, 11, 13, 2147483648].includes(m?.conn);
    const usedMons = new Set();
    const screens = (disp.length ? disp : mons.map(() => ({}))).map((d, i) => {
      // match the Windows monitor info to the screen: by name, else the built-in one, else in order
      let m = mons.find((x) => !usedMons.has(x) && d.label && x.name && (d.label === x.name || d.label.includes(x.name)));
      if (!m && d.internal) m = mons.find((x) => !usedMons.has(x) && isBuiltIn(x));
      if (!m) m = mons.find((x) => !usedMons.has(x) && !d.label) || (!disp.length ? mons[i] : null);
      if (m) usedMons.add(m);
      const builtIn = isBuiltIn(m, d);
      const panel = m && !m.name ? `${MON_MAKERS[m.maker] || m.maker || ''} panel${m.product ? ' ' + m.product : ''}`.trim() : '';
      const name = builtIn ? (monName(m) && m.name ? monName(m) : 'Laptop screen') : monName(m) || d.label || `Screen ${i + 1}`;
      const inch = m?.widthCm ? Math.round((Math.hypot(m.widthCm, m.heightCm) / 2.54) * 10) / 10 : null;
      const year = m?.year >= 1995 && m.year <= new Date().getFullYear() + 1 ? m.year : null;
      return `<div class="drive">${row(`<b class="drive-n">${esc(name)}</b>`, [builtIn ? 'Built-in' : 'Monitor', d.primary ? 'main' : ''].filter(Boolean).join(' · '))}
        ${builtIn && panel ? row('Panel', panel) : ''}
        ${row('Size', inch ? `${inch}" (${m.widthCm} × ${m.heightCm} cm)` : null)}
        ${row('Resolution', d.width ? `${d.width} x ${d.height}${d.hz ? ` @ ${d.hz} Hz` : ''}` : null)}
        ${row('Windows scale', d.scale && d.scale !== 100 ? `${d.scale}%` : d.scale ? '100%' : null)}
        ${row('Connected by', m?.conn != null && m.conn >= 0 ? CONN[m.conn] || null : builtIn ? 'Built-in' : null)}
        ${row('Made in', year)}</div>`;
    }).join('');
    // ---- This PC: maker, exact model, product number and serial (the serial is hidden until you click it, and never copied)
    const sys = sp.system || {};
    const laptopNow = state.settings.pcType ? state.settings.pcType === 'laptop' : !!sys.laptop;
    const realName = sys.name && /[a-z]/i.test(sys.name) && sys.name !== sys.model ? sys.name : null; // (a bare "1.0" is not a name)
    const modelTxt = realName ? `${realName}${sys.model ? ` (${sys.model})` : ''}` : sys.model;
    const serialRow = sys.serial ? `<div class="spec private"><span>Serial number / Service Tag</span><b><button class="btn" id="showSerial" title="Only shown here — never sent anywhere, not included in Copy all">Show</button></b></div>` : '';
    // Laptop: its own "This PC" card. Desktop: just a few rows at the top of the motherboard card (a separate card looked empty)
    const thisPc = laptopNow
      ? block('This PC', '', row('Type', 'Laptop') + row('Maker', (sys.maker || '').replace('Micro-Star International Co., Ltd.', 'MSI')) +
          row('Model', modelTxt) + (sys.family && !(modelTxt || '').includes(sys.family) ? row('Series', sys.family) : '') + row('Product number (SKU)', sys.sku) + serialRow)
      : '';
    // a ready-made desktop (Dell, HP, Lenovo…) has its own model name; a self-built PC only repeats the board's code
    const prebuilt = sys.model && !(b.model || '').includes(sys.model) && !/micro-star|asus|gigabyte|asrock/i.test(sys.maker || '');
    const desktopRows = laptopNow ? '' : row('PC type', 'Desktop') + (prebuilt ? row('PC model', `${sys.maker ? sys.maker + ' ' : ''}${modelTxt}`) + row('Product number (SKU)', sys.sku) : '') + serialRow;
    // ---- "Rate my parts": each part compared with the REST of this PC (not with the best you can buy).
    //   Processor vs graphics card: what each can do in games (parts list, hwdb.js) at your main screen's resolution.
    //   Memory: size, two sticks or one, running at its rated speed. Storage: NVMe / SATA SSD / hard disk only.
    //   Screen: its Hz next to the FPS this PC can make. Green = fits the rest, yellow = a bit behind, red = holds the rest back.
    const R = {};
    if (state.settings.specRate === true) {
      const realGpus = (sp.gpus || []).filter((g) => !igpu(g.name));
      const gMain = realGpus[0] || (sp.gpus || [])[0];
      const hc = window.HWDB?.cpu(c.name), hg = window.HWDB?.gpu(gMain?.name);
      const mainScr = (sp.displays || []).find((d) => d.primary) || (sp.displays || [])[0] || {};
      const px = mainScr.width && mainScr.height ? mainScr.width * mainScr.height : 2560 * 1440;
      const resTxt = mainScr.width ? `${mainScr.width} x ${mainScr.height}` : '1440p';
      const gAt = hg ? hg.fps / Math.pow(px / (2560 * 1440), 0.85) : null; // the card at your screen's resolution
      const worst = (...xs) => xs.filter(Boolean).sort((a, b) => ['bad', 'mid', 'good'].indexOf(a.lvl) - ['bad', 'mid', 'good'].indexOf(b.lvl))[0];
      if (hc && gAt) {
        const r = hc.fps / gAt;
        R.cpu = r >= 0.85 ? { lvl: 'good', why: `Keeps up with your graphics card at ${resTxt}.` }
          : r >= 0.65 ? { lvl: 'mid', why: `A bit slower than your graphics card at ${resTxt} — it holds it back in processor-heavy games.` }
          : { lvl: 'bad', why: `Much slower than your graphics card at ${resTxt} — the card often waits for it.` };
        const r2 = gAt / hc.fps;
        R.gpu = r2 >= 0.65 ? { lvl: 'good', why: `Fits your processor at ${resTxt}${r2 < 0.85 ? ' (the card is the limit — that is normal)' : ''}.` }
          : r2 >= 0.45 ? { lvl: 'mid', why: `Slower than your processor could use at ${resTxt}.` }
          : { lvl: 'bad', why: `Much slower than your processor at ${resTxt} — the card holds the PC back.` };
      } else {
        if (!hc && c.name) R.cpu = null;
      }
      const vram = gMain?.vramGB ? Math.round(gMain.vramGB) : null;
      if (vram && R.gpu !== undefined) {
        const v = vram < 8 ? { lvl: 'bad', why: `${vram} GB of video memory is too little for today's games.` } : vram < 10 && px >= 2560 * 1440 ? { lvl: 'mid', why: `${vram} GB of video memory can run short at ${resTxt} in new games (lower the textures).` } : null;
        R.gpu = worst(R.gpu, v) || R.gpu;
      }
      // motherboard (desktops): its chipset — read from the model name, e.g. "MPG X570 GAMING PRO" → X570 — decides
      // the graphics card slot's speed (PCIe 3.0 / 4.0 / 5.0) and roughly how strong its power delivery is
      const chip = (/\b([ABXHZ]\d{3}E?)\b/i.exec(b.model || '') || [])[1]?.toUpperCase();
      const CHIPS = {
        A320: [3, 'basic'], A520: [3, 'basic'], B350: [3, 'mid'], B450: [3, 'mid'], X370: [3, 'high'], X470: [3, 'high'], B550: [4, 'mid'], X570: [4, 'high'],
        A620: [4, 'basic'], B650: [4, 'mid'], B650E: [5, 'mid'], X670: [4, 'high'], X670E: [5, 'high'], B840: [4, 'basic'], B850: [4, 'mid'], X870: [5, 'high'], X870E: [5, 'high'],
        H310: [3, 'basic'], B360: [3, 'mid'], B365: [3, 'mid'], H370: [3, 'mid'], Z370: [3, 'high'], Z390: [3, 'high'], H410: [3, 'basic'], B460: [3, 'mid'], H470: [3, 'mid'], Z490: [3, 'high'],
        H510: [3, 'basic'], B560: [4, 'mid'], H570: [4, 'mid'], Z590: [4, 'high'], H610: [4, 'basic'], B660: [4, 'mid'], H670: [5, 'mid'], Z690: [5, 'high'],
        B760: [4, 'mid'], H770: [5, 'mid'], Z790: [5, 'high'], H810: [4, 'basic'], B860: [5, 'mid'], Z890: [5, 'high'],
      };
      const ci = chip && CHIPS[chip];
      if (ci && !laptopNow) {
        const [pcie, tier] = ci;
        const gname = gMain?.name || '';
        const lanes = /6500|6400/i.test(gname) ? 4 : /4060|5060|6600|6650|7600|9060|B580|B570|A580|3050/i.test(gname) ? 8 : 16;
        const highCpu = (hc && hc.fps >= 140) || /ryzen 9|core\(tm\) i9|ultra 9/i.test(c.name || '');
        const oldSocket = /AM4|LGA1200|LGA1151/i.test(c.socket || hc?.socket || '');
        const checks = [
          lanes === 4 && pcie === 3 ? { lvl: 'bad', why: `Your graphics card uses only 4 PCIe lanes: in this ${chip} board's PCIe 3.0 slot it loses a lot of speed.` } : null,
          lanes === 8 && pcie === 3 ? { lvl: 'mid', why: `Your graphics card uses 8 PCIe lanes: in this ${chip} board's PCIe 3.0 slot it loses a few % FPS.` } : null,
          tier === 'basic' && highCpu ? { lvl: 'mid', why: `${chip} is a basic board: its power delivery can hold back a high-end processor under long, heavy load.` } : null,
        ];
        R.board = worst(...checks) || { lvl: 'good', why: `${chip} board (PCIe ${pcie}.0) — fits this processor and graphics card.${oldSocket ? ' No newer processors fit its socket, so a big processor upgrade would need a new board too.' : ''}` };
      }
      // memory
      const strong = (hc && hc.fps >= 110) || (gAt && gAt >= 90);
      const tot = ram.totalGB || 0, m0 = mods[0] || {};
      const memIssues = [
        tot && tot < 16 ? { lvl: 'bad', why: `${Math.round(tot)} GB is too little for today's games — 16 GB at least, 32 GB is better.` } : null,
        tot && tot >= 16 && tot < 32 && strong ? { lvl: 'mid', why: `16 GB is enough for most games; for a PC this fast, some new games run better with 32 GB.` } : null,
        mods.length === 1 ? { lvl: 'mid', why: 'One memory stick: it runs in "single channel", which costs FPS. Two sticks are faster.' } : null,
        m0.speed && m0.configured && m0.configured < m0.speed - 100 ? { lvl: 'mid', why: `Runs at ${m0.configured} instead of its rated ${m0.speed} MT/s — turn on XMP / EXPO in the BIOS.` } : null,
        ram.type === 'DDR4' && m0.configured && m0.configured < 3000 ? { lvl: 'mid', why: `DDR4 at ${m0.configured} MT/s is slow for gaming (3200–3600 is normal).` } : null,
      ];
      R.ram = worst(...memIssues) || (tot ? { lvl: 'good', why: `${Math.round(tot)} GB ${ram.type || ''}${m0.configured ? ' at ' + m0.configured + ' MT/s' : ''}, ${mods.length || 2} sticks — fits this PC.` } : undefined);
      // storage: the best drive this PC has (games and Windows should be on it)
      const ds = sp.drives || [];
      const kind = (d) => (/nvme/i.test(d.bus || '') ? 'nvme' : d.type === 'SSD' || /ssd/i.test(d.name) ? 'ssd' : 'hdd');
      const kinds = ds.map(kind);
      if (ds.length) R.drives = kinds.includes('nvme') ? { lvl: 'good', why: 'Has a fast NVMe SSD — keep your games on it.' }
        : kinds.includes('ssd') ? { lvl: strong ? 'mid' : 'good', why: strong ? 'SATA SSD only: fine, but an NVMe SSD loads big games faster.' : 'Has an SSD — keep your games on it.' }
        : { lvl: 'bad', why: 'Hard disks only: long loading and stutters in new games. An SSD is the biggest upgrade for this PC.' };
      // the main screen
      const pcFps = Math.min(hc ? hc.fps : Infinity, gAt || Infinity);
      if (mainScr.hz && isFinite(pcFps)) R.screen = pcFps >= mainScr.hz * 1.6 && mainScr.hz <= 75 ? { lvl: 'bad', why: `This PC makes far more FPS than a ${mainScr.hz} Hz screen can show — a 144 Hz+ screen would show it.` }
        : pcFps >= mainScr.hz * 1.4 ? { lvl: 'mid', why: `This PC often makes more FPS than your ${mainScr.hz} Hz screen shows.` }
        : { lvl: 'good', why: `${mainScr.hz} Hz fits what this PC can make.` };
      for (const k of Object.keys(R)) if (!R[k]) delete R[k];
    }
    const html = [
      thisPc,
      block('Processor', '', row('Model', c.name) + row('Cores / threads', c.cores ? `${c.cores} cores · ${c.threads} threads` : null) + row('Base clock', c.baseMHz ? `${(c.baseMHz / 1000).toFixed(1)} GHz` : null) +
        row('Cache', c.l3KB ? `L2 ${c.l2KB / 1024} MB · L3 ${c.l3KB / 1024} MB` : null) + row('Socket', c.socket), R.cpu),
      // the gaming card first; the graphics built into the processor (laptops, Intel/AMD CPUs) after it, with its own name
      ...[...(sp.gpus || [])].sort((a, b) => igpu(a.name) - igpu(b.name)).map((g, i, all) => block(all.length > 1 ? (igpu(g.name) ? 'Graphics built into the processor' : `Graphics card${all.filter((x) => !igpu(x.name)).length > 1 ? ' ' + (i + 1) : ''}`) : 'Graphics card', '', row('Model', g.name) +
        row('Made by', g.cardVendorId ? (CARD_MAKERS[g.cardVendorId.toUpperCase()] || `Vendor ${g.cardVendorId}`) + ` (card ID ${g.cardVendorId}:${g.cardModelId})` : null) +
        row('Card BIOS', g.vbios) + row('Video memory', g.vramGB ? `${Math.round(g.vramGB)} GB` : null) +
        row('Driver', g.driver ? `${g.driver}${g.driverDate ? ' · ' + g.driverDate : ''}` : null), !igpu(g.name) && i === 0 ? R.gpu : undefined)),
      screens ? block(disp.length > 1 || mons.length > 1 ? 'Screens' : 'Screen', '', screens, R.screen) : '',
      block('Memory (RAM)', '', row('Total', `${gb(ram.totalGB)}${ram.type ? ' ' + ram.type : ''}`) + row('Sticks', mods.length ? `${mods.length} × ${gb(mods[0].sizeGB)}` : null) +
        row('Speed', mods[0] ? `${mods[0].configured || mods[0].speed} MT/s${mods[0].speed && mods[0].configured && mods[0].speed !== mods[0].configured ? ` (rated ${mods[0].speed})` : ''}` : null) +
        row('Brand', mods[0] ? ramMaker(mods[0]) : null) + row('Part number', mods[0]?.part), R.ram),
      block('Motherboard & BIOS', '', desktopRows + row('Maker', (b.maker || '').replace('Micro-Star International Co., Ltd.', 'MSI')) + row('Model', b.model) + row('BIOS', b.bios ? `${b.bios}${b.biosDate ? ' · ' + b.biosDate : ''}` : null) + row('BIOS maker', b.biosVendor), R.board),
      block('Storage', '', (sp.drives || []).map((d) =>
        `<div class="drive">${row(`<b class="drive-n">${esc(d.name)}</b>`, [tb(d.sizeGB), d.type || (/ssd|nvme/i.test(d.name) ? 'SSD' : 'HDD'), d.bus].filter(Boolean).join(' · '))}${row('Firmware version', d.firmware)}</div>`).join(''), R.drives),
      block('Network', '', (sp.network || []).filter((n) => !/bluetooth/i.test(n.name)).map((n) => row(/wi-?fi|wireless/i.test(n.name) ? 'Wi-Fi' : 'Ethernet', n.name.replace(/\(R\)/g, ''))).join('')),
      block('Windows', '', row('Edition', sp.os?.name) + row('Version', sp.os?.version) + row('Build', sp.os?.build) + row('Installed', sp.os?.installed)),
    ];
    // ---- "Ask here": where / how to update each part of this PC
    const guide = UpdateGuide.topics(sp);
    const chipFor = (t) => t.id.startsWith('drive-') ? t.title.replace('Drive — ', '')
      : /^gpu/.test(t.id) ? `Driver: ${t.title.split(' — ')[1].replace(/^(NVIDIA|AMD|Intel\(R\))\s+/i, '').replace(/\(R\)|\(TM\)/gi, '')}` // one button per graphics card
      : t.title.split(' — ')[0];
    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Specs</h1><p>What is inside your PC.</p></div><div class="grow"></div>
        <label class="rate-sw" title="A green / yellow / red dot on each part: how it fits the rest of this PC"><span>Rate my parts</span><span class="switch"><input type="checkbox" id="specRate" ${state.settings.specRate === true ? 'checked' : ''}><span></span></span></label>
        <button class="btn" id="copySpecs">Copy all</button></div>
      ${state.settings.specRate === true ? '<div class="rate-legend"><span><i class="rate-dot good"></i>fits the rest of this PC</span><span><i class="rate-dot mid"></i>a bit behind the rest</span><span><i class="rate-dot bad"></i>holds the rest back</span><span class="fd">Compared with the other parts of this PC, not with the best you can buy.</span></div>' : ''}
      <div class="spec-grid">${html.join('')}</div>
      <div class="card ask-card">
        <h2>Ask here</h2><div class="sub hint">How do I update…? Ask in English or Greek, e.g. "how do I update my SSD", "driver κάρτας γραφικών", "BIOS".</div>
        <form id="askForm" class="ask-row"><input id="askIn" class="ask-in" placeholder="Type your question…" autocomplete="off"><button class="btn primary">Ask</button></form>
        <div class="ask-chips">${guide.map((t) => `<button class="ov-chip" data-topic="${esc(t.id)}">${esc(chipFor(t))}</button>`).join('')}</div>
        <div id="askOut"></div>
      </div>`;
    const answer = (list, q) => {
      $('#askOut').innerHTML = !list.length
        ? `<div class="ask-ans"><div class="fd">I don't know that one yet. Try: graphics driver, SSD, RAM, BIOS, chipset, Wi-Fi, Corsair or Windows — or tap a button above.</div></div>`
        : list.map((t) => `<div class="ask-ans"><h3>${esc(t.title)}</h3>${t.now ? `<div class="ask-now">${esc(t.now)}</div>` : ''}
            <ol>${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            ${t.links.length ? `<div class="ask-links">${t.links.map(([l, u]) => `<button class="btn" data-ext="${esc(u)}">${esc(l)} ↗</button>`).join('')}</div>` : ''}</div>`).join('');
      if (q) $$('.ask-chips .ov-chip').forEach((c) => c.classList.remove('on'));
    };
    $('#askForm').onsubmit = (e) => {
      e.preventDefault();
      answer(UpdateGuide.ask($('#askIn').value, guide), true);
    };
    $$('[data-topic]').forEach((b) => (b.onclick = () => {
      $$('.ask-chips .ov-chip').forEach((c) => c.classList.toggle('on', c === b));
      answer(guide.filter((t) => t.id === b.dataset.topic));
    }));
    if ($('#showSerial')) $('#showSerial').onclick = (e) => { e.target.closest('b').textContent = sys.serial; };
    $('#specRate').onchange = (e) => cp.setSettings({ specRate: e.target.checked }).then((s) => { state.settings = s; render(); });
    $('#copySpecs').onclick = () => {
      const txt = $$('.spec-card').map((cd) => `${cd.querySelector('h2').textContent}\n` + $$('.spec:not(.private)', cd).map((r) => `  ${r.children[0].textContent}: ${r.children[1].textContent}`).join('\n')).join('\n\n');
      navigator.clipboard.writeText(txt).then(() => toast('Specs copied — paste them anywhere'));
    };
  };

  // ---------------- App color (Setup): Standard, White, Reverse, Black, Glass, Dark glass (colors.css)
  const appColorNow = () => window.cpAppColor;
  function showAppColor(id) {
    if ((id || 'standard') === appColorNow()) return false;
    window.cpApplyAppColor(id);
    window.Charts.recolor();
    return true;
  }
  const appColorPick = () => window.CP_APP_COLORS.map(([id, name]) => {
    const on = appColorNow() === id;
    return `<button class="ac-opt ${on ? 'on' : ''}" data-app-color="${id}" aria-pressed="${on}"><span class="ac-mini ${id}" aria-hidden="true"><i></i><i></i><i></i><i></i></span><b>${name}</b></button>`;
  }).join('');

  // ---------------- clean uninstall (a window that asks what to remove)
  async function openUninstall() {
    const info = await cp.uninstallInfo();
    const opt = (id, label, desc, checked, disabled = false) => `<label class="un-opt ${disabled ? 'off' : ''}"><input type="checkbox" id="${id}" ${checked && !disabled ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      <span><b>${label}</b><span class="fd">${desc}</span></span></label>`;
    const box = document.createElement('div');
    box.className = 'modal-bg';
    box.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="unTitle">
      <h2 id="unTitle">Clean uninstall</h2>
      <div class="sub">Choose what to remove. SysPulse closes, and everything you tick is deleted. This can't be undone.</div>
      ${opt('unData', 'My settings and recorded sessions', esc(info.dataDir), true)}
      ${opt('unShortcut', 'Desktop shortcut', info.shortcut ? 'SysPulse.lnk on your desktop' : 'There is no shortcut on your desktop', info.shortcut, !info.shortcut)}
      ${opt('unApp', 'The SysPulse app files', info.appDir ? esc(info.appDir) : `You run SysPulse from its project folder (${esc(info.devDir || '')}). Delete that folder yourself if you want.`, !!info.appDir, !info.appDir)}
      ${opt('unPawn', 'PawnIO driver', info.pawnio ? 'Only if nothing else needs it — FanControl, LibreHardwareMonitor and similar apps use it too. Its own uninstaller opens.' : 'PawnIO is not installed', false, !info.pawnio)}
      <div class="modal-btns"><button class="btn" id="unCancel">Cancel</button><button class="btn danger-fill" id="unGo">Uninstall</button></div>
    </div>`;
    document.body.appendChild(box);
    const close = () => box.remove();
    box.addEventListener('click', (e) => e.target === box && close());
    $('#unCancel', box).onclick = close;
    $('#unGo', box).onclick = async () => {
      const opts = { data: $('#unData', box).checked, shortcut: $('#unShortcut', box).checked, app: $('#unApp', box).checked, pawnio: $('#unPawn', box).checked };
      if (!opts.data && !opts.shortcut && !opts.app && !opts.pawnio) return toast('Nothing is ticked.');
      $('#unGo', box).disabled = true;
      $('#unGo', box).textContent = 'Removing…';
      await cp.uninstall(opts);
    };
    $('#unCancel', box).focus();
  }

  // Which games' graphics settings are read (see gamesettings.js). "Well supported" = checked against the game's
  // menus on a real PC; the next group uses the same kind of file but hasn't been checked in-game yet.
  const GAME_SUPPORT = [
    { cls: 'ok', title: 'Well supported', note: 'checked against the game\'s own menus — quality, upscaling (DLSS…), ray tracing, frame generation, resolution',
      games: ['Fortnite', 'GTA V Enhanced', 'Battlefield 6', 'Apex Legends', 'Rocket League', 'STAR WARS Battlefront', 'STAR WARS Battlefront II', 'EA SPORTS FC 26'] },
    { cls: 'mid', title: 'Supported', note: 'read the same way, not checked in-game yet — tell us if something looks wrong',
      games: ['GTA V (Legacy)', 'Red Dead Redemption 2', 'Cyberpunk 2077', 'Call of Duty', 'Battlefield 2042', 'Battlefield V', 'Battlefield 1', 'Battlefield 4',
        'NBA 2K27', 'NBA 2K26', 'NBA 2K25', 'Minecraft (Java)', 'EA SPORTS FC 25', 'EA SPORTS FC 24', 'League of Legends', 'Rainbow Six Siege',
        'Forza Horizon 6', 'Forza Horizon 5', 'Forza Horizon 4'] },
    { cls: 'part', title: 'Partly supported', note: 'other Unreal Engine games — resolution, display mode, FPS limit and quality levels; DLSS and ray tracing names differ per game, so they may be missing',
      games: [] },
    { cls: 'off', title: 'All other games', note: 'FPS, 1% low, latency, bottleneck, display mode and V-Sync still work. Graphics settings: set them by hand in the session → Graphics → "Edit by hand".',
      games: [] },
  ];

  // A window over the app (the app behind is blurred). Closes with ×, Esc, or a click outside it.
  function openModal(title, html, cls = '') {
    closeModal();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-back" id="modal"><div class="modal card ${cls}" role="dialog" aria-modal="true">
      <div class="modal-head"><h2>${title}</h2><button class="modal-x" data-modal-x title="Close (Esc)">×</button></div><div class="modal-body">${html}</div></div></div>`);
    // the sticky table header inside needs the pop-up's own solid colour (themes paint it differently)
    const m = $('#modal .modal'), bg = getComputedStyle(m).backgroundColor;
    if (bg && !/rgba\(.*,\s*0\)|transparent/.test(bg)) m.style.setProperty('--modal-bg', bg);
    requestAnimationFrame(() => $('#modal')?.classList.add('show'));
  }
  function closeModal() { $('#modal')?.remove(); }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-modal-x]') || e.target.id === 'modal') return closeModal();
    if (e.target.closest('[data-games]')) {
      e.preventDefault();
      openModal('Supported games', `<div class="sub" style="margin-top:0">Which games' graphics settings SysPulse reads by itself when you record a session. FPS, latency and bottleneck work in <b>every</b> game.</div>
        ${GAME_SUPPORT.map((g) => `<div class="gs-group"><div class="gs-h"><span class="gs-dot ${g.cls}"></span><b>${g.title}</b></div><div class="fd gs-note">${g.note}</div>
          ${g.games.length ? `<div class="tagline">${g.games.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}</div>`).join('')}`);
    }
  });
  // Bottleneck → "Your games": a game's name opens its session · "Show all" opens every game over the page ·
  // the Include switches (on the page and in that window) are saved and the page is worked out again
  document.addEventListener('click', (e) => {
    const og = e.target.closest('[data-open-game]');
    if (og) {
      closeModal();
      // from the Bottleneck page: open the session at its Bottleneck chart, and its back button returns to the Bottleneck page
      const fromBn = state.page === 'bottleneck';
      Object.assign(state, { page: 'sessions', sessionId: og.dataset.openGame, compare: null, pick: null, sessionBack: fromBn ? 'bottleneck' : null });
      if (fromBn) state.sessionChart = 'bottleneck';
      return render();
    }
    if (e.target.closest('[data-bnall]') && window.__bnAllGames) {
      openModal(window.__bnAllGames.title, `<div class="sub hint" style="margin-top:0">Every game you recorded, the latest first. Click a game to open its session.</div>${window.__bnAllGames.html}`, 'wide');
    }
  });
  document.addEventListener('change', (e) => {
    const c = e.target.closest('[data-bcount]');
    if (!c) return;
    cp.setSettings({ boundCount: { ...(state.settings.boundCount || {}), [c.dataset.bcount]: c.checked } }).then((s) => { state.settings = s; if (state.page === 'bottleneck') render(); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
    if ($('#guideBody') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) showGuide(guideAt + (e.key === 'ArrowRight' ? 1 : -1));
  });

  // ---- "SysPulse on your phone": the QR code and the phones that may look (phonelink.js). Off until you turn it on here.
  let phoneSeen = null; // the phones known when the window opened: a new one = the code was used
  const qrSvg = (text) => {
    const q = window.qrcode(0, 'L'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return `<svg class="ph-qr" style="--n:${n + 8}" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code for your phone"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  };
  function drawPhone(p) {
    const box = $('#phoneBody');
    if (!box) return;
    const seen = (t) => (t > Date.now() - 60000 ? 'looking now' : `last seen ${new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`);
    const phones = p.phones.length ? `<h3>Connected phones</h3>${p.phones.map((x) => `<div class="field"><div><div class="fl">${esc(x.name || 'Phone')}</div><div class="fd">${p.on ? seen(x.seen) : 'waiting for you to turn it on'}</div></div><button class="btn" data-ph="drop" data-id="${esc(x.id)}">Remove</button></div>`).join('')}` : '';
    const html = !p.on ? `<p class="ph-t">See your highest temperatures, sessions, screen time, the game with the most FPS, what the BIOS does with your fans and your parts, on your phone.</p>
        <p class="ph-t">${p.failed ? '<b class="no">It could not start: another program uses its place on the network. Restart the PC and try again.</b>' : 'The phone only reads, over your own Wi-Fi. Your numbers never go to the internet, and only phones that scanned the code can look.'}</p>
        <div class="modal-btns"><button class="btn primary" data-ph="on">Turn on</button></div>${phones}`
      : `<div class="ph-row">${p.url ? qrSvg(p.url) : `<div class="ph-qr ph-no">${p.network ? '<span>This code was used or is too old.</span><button class="btn primary" data-ph="new">New code</button>' : '<span>This PC is not on a network. Connect it to the same router as the phone.</span>'}</div>`}
        <div><ol class="ph-steps"><li>Put the phone on the <b>same Wi-Fi</b> as this PC.</li><li>Scan the code with the <b>camera</b> of the phone and open the link.</li><li>The phone warns that the connection is not private, because this PC made its own certificate. Press <b>Advanced</b>, then <b>Proceed</b>.</li><li>${p.apk ? 'Choose the <b>Android app</b> or the browser.' : 'Press <b>Use it in the browser</b>.'}</li></ol>
        <p class="fd">The code works once, for ten minutes. If Windows asks whether SysPulse may use the network, press <b>Allow</b>.</p></div></div>
        ${phones}<div class="modal-btns"><button class="btn" data-ph="off">Turn off</button>${p.url ? '<button class="btn" data-ph="new">New code</button>' : ''}</div>`;
    if (box.dataset.h !== html) { box.dataset.h = html; box.innerHTML = html; }
    const now = p.phones.map((x) => x.id), fresh = phoneSeen && p.phones.find((x) => !phoneSeen.includes(x.id));
    if (fresh) toast(`${esc(fresh.name || 'Phone')} is connected`);
    phoneSeen = now;
  }
  async function openPhone() {
    phoneSeen = null;
    openModal('SysPulse on your phone', '<div id="phoneBody"></div>', 'wide');
    let p = await cp.phoneStatus();
    if (p.on && !p.url && !p.phones.length) p = await cp.phonePair();
    drawPhone(p);
    const t = setInterval(async () => { if (!$('#phoneBody')) return clearInterval(t); drawPhone(await cp.phoneStatus()); }, 2000);
  }
  document.addEventListener('click', async (e) => {
    if (e.target.closest('[data-phone]')) return openPhone();
    const b = e.target.closest('[data-ph]');
    if (!b) return;
    b.disabled = true;
    const a = b.dataset.ph;
    if (a === 'drop') phoneSeen = null;
    drawPhone(await (a === 'on' ? cp.phoneSet(true) : a === 'off' ? cp.phoneSet(false) : a === 'new' ? cp.phonePair() : cp.phoneDrop(b.dataset.id)));
    b.disabled = false;
  });

  // ---- "How to use SysPulse": a short guide in steps (opens only when you press it in Setup)
  const GUIDE = () => {
    const k = hk();
    const key = (x) => `<span class="kbd">${esc(x)}</span>`;
    return [
      { ic: lineIc('wave', 'big'), t: 'Welcome to SysPulse', b: `<p>SysPulse shows what your PC is doing — temperatures, usage, power, fans, drives — and the <b>FPS</b> of your games, with an <b>overlay</b> on top of the game.</p>
        <p>It only <b>reads</b> sensors. It never changes fan speeds, clocks or BIOS settings.</p>
        <p class="g-tip">${lineIc('bulb', 'tip')} Press <b>Yes</b> when Windows asks for administrator rights — FPS, CPU temperature, fans and drives need them.</p>` },
      { ic: lineIc('compass', 'big'), t: 'The pages', b: `<ul>
        <li><b>Dashboard</b> — everything at a glance.</li><li><b>Temperatures · Usage · FPS</b> — live numbers and charts of the last minutes.</li><li><b>Bottleneck</b> — is the processor or the graphics card holding your games back, at 1080p, 1440p and 4K. The switch at the top: <b>Hardware balance</b> (do they hold each other back) or your screen's <b>Hz target</b>.</li>
        <li><b>Fans</b> — every fan, its speed and a drawing of your PC case.</li><li><b>Drives</b> — your SSDs: temperature, health, data written.</li>
        <li><b>Laptop</b> — battery, and which apps used it (greyed out on a desktop PC).</li><li><b>Sessions</b> — your recorded gaming sessions.</li><li><b>Screen time</b> — how long the screen is on each day.</li><li><b>Specs</b> — what's inside your PC.</li></ul>
        <p class="g-tip">${lineIc('bulb', 'tip')} Boxes and charts can be moved (drag them) or hidden (×). "Show hidden" brings them back.</p>` },
      { ic: lineIc('rec', 'big'), t: 'Record a gaming session', b: `<ol>
        <li>Start a game.</li><li>Press ${key(k.record)}${state.settings.recSound !== false ? ' — you hear a beep —' : ''} or <b>Start recording</b> at the top.</li>
        <li>Play. When you are done, press ${key(k.record)} again.</li></ol>
        <p>The session is saved in <b>Sessions</b>: FPS, temperatures, power, bottleneck… second by second, and the game's <b>graphics settings</b> (in supported games).</p>
        <p class="g-tip">${lineIc('bulb', 'tip')} Sessions shorter than 20 seconds are not kept.</p>` },
      { ic: lineIc('desktop', 'big'), t: 'The in-game overlay', b: `<p>Small boxes with FPS, temperatures and more, on top of your game.</p>
        <ul><li>${key(k.overlay)} shows / hides it.</li><li>On the <b>Overlay</b> page choose the corner, the screen, and drag the items you want into the boxes.</li></ul>
        <p class="g-tip">${lineIc('bulb', 'tip')} Set the game to <b>Borderless</b> or <b>Windowed fullscreen</b> — in exclusive fullscreen Windows can hide the overlay.</p>` },
      { ic: lineIc('chart', 'big'), t: 'Read and compare sessions', b: `<ul>
        <li>Open a session: the boxes on top are the summary; on the left pick a chart (FPS, temperatures, power, bottleneck, drives…).</li>
        <li><b>Graphics</b>: the game's settings, and your screenshots of its menu.</li>
        <li><b>Compare</b> (in Sessions) — pick two sessions, e.g. High vs Ultra or DLSS Quality vs Balanced: green = better, red = worse.</li>
        <li><b>By game</b> groups your sessions per game.</li></ul>` },
      { ic: lineIc('gear', 'big'), t: 'Good to know', b: `<ul>
        <li><b>Bottleneck</b>: GPU = the graphics card is the limit (normal). CPU = the processor holds the FPS back.</li>
        <li>CPU temperature and motherboard fans need the free <b>PawnIO</b> driver — Setup shows how (2 minutes).</li>
        <li>Closing the window keeps SysPulse running next to the clock (only the overlay). To close it fully: right-click its icon → <b>Quit SysPulse</b>.</li>
        <li><b>Start with Windows</b> (Setup → App) opens it by itself in the background — off unless you turn it on.</li></ul>
        <p class="g-tip">${lineIc('bulb', 'tip')} Something shows "--"? Setup's list at the top tells you why, and how to fix it.</p>` },
    ];
  };
  let guideAt = 0;
  function showGuide(i) {
    const g = GUIDE();
    guideAt = Math.max(0, Math.min(g.length - 1, i));
    const s = g[guideAt];
    const body = $('#guideBody');
    if (!body) return;
    body.innerHTML = `<div class="g-step"><div class="g-ic">${s.ic}</div><div class="g-n">Step ${guideAt + 1} of ${g.length}</div><h3>${s.t}</h3><div class="g-b">${s.b}</div></div>
      <div class="g-nav"><button class="btn" data-gstep="${guideAt - 1}" ${guideAt ? '' : 'disabled'}>‹ Back</button>
        <div class="g-dots">${g.map((_, j) => `<button class="g-dot ${j === guideAt ? 'on' : ''}" data-gstep="${j}" title="${esc(g[j].t)}"></button>`).join('')}</div>
        ${guideAt < g.length - 1 ? `<button class="btn primary" data-gstep="${guideAt + 1}">Next ›</button>` : '<button class="btn primary" data-modal-x>Done</button>'}</div>`;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-guide]')) { openModal('How to use SysPulse', '<div id="guideBody"></div>'); showGuide(0); return; }
    const st = e.target.closest('[data-gstep]');
    if (st && !st.disabled) showGuide(Number(st.dataset.gstep));
  });

  // ---------------- setup
  pages.setup = () => {
    const st = state.status || {};
    const wait = st.wait || {};
    // ok = true (✓), false (! needs fixing), 'info' (i: not available here, and that is normal) or 'wait' (just opened: not known yet)
    const item = (ok, title, desc, btn = '') => ok === 'wait' ? `<div class="check"><div class="ic wait"></div><div><div class="t">${title}</div><div class="d">Checking…</div></div></div>` : `<div class="check"><div class="ic ${ok === 'info' ? 'info' : ok ? 'ok' : 'no'}">${ok === 'info' ? 'i' : ok ? '✓' : '!'}</div><div><div class="t">${title}</div><div class="d">${desc}</div></div>${ok ? '' : btn}</div>`;
    const laptop = isLaptop();
    // Fans: on a laptop (or when PawnIO already works but the board has no readable fan chip) nothing is broken
    const fansState = st.boardFans ? true : laptop || (st.admin && st.cpuTemp) ? 'info' : false;
    const fansText = st.boardFans ? 'Working.'
      : laptop ? 'This is a laptop: its own chip controls the fans, and most laptops don\'t share the fan speeds with Windows apps. That is normal — nothing to fix. Temperatures, usage, power and FPS work.'
      : st.admin && st.cpuTemp ? 'PawnIO works, but this motherboard\'s sensor chip doesn\'t report any fans to LibreHardwareMonitor. Nothing to fix in SysPulse.'
      : 'Needs administrator + PawnIO (same as CPU temperature).';
    // ---- everything the app checks on this PC: [state, title, text, fix button, counted in the summary?]
    const s = last() || {};
    const sx = st.static || {};
    const adminBtn = '<button class="btn" data-admin>Restart as administrator</button>';
    const rows = [
      [st.admin, 'Running as administrator', st.admin ? 'Yes.' : 'Needed for FPS, CPU temperature, fans and drives. Use <b>Start SysPulse.bat</b> — it asks Windows for administrator rights.', '<button class="btn primary" data-admin>Restart as administrator</button>'],
      [st.lhm, 'Hardware sensors (LibreHardwareMonitor)', st.lhm ? 'Loaded. GPU temperature, usage and fans work.' : 'Could not load: ' + esc(st.error || 'unknown error')],
      [st.cpuTemp, 'CPU temperature', st.cpuTemp ? 'Working.' : 'Needs the free <b>PawnIO</b> driver + administrator — see the step-by-step guide below.', '<button class="btn" data-ext="https://github.com/namazso/PawnIO.Setup/releases/latest">Open PawnIO page</button>'],
      [fansState, laptop ? 'Laptop fans' : 'Motherboard fans & BIOS fan settings',
        st.boardFans ? `Working — ${(s.board?.fans || []).filter((f) => f.rpm > 0).length || (s.board?.fans || []).length} fan${(s.board?.fans || []).length === 1 ? '' : 's'} found.` : fansText],
      [st.fps?.running && !st.fps?.error, 'FPS counter (Intel PresentMon)', st.fps?.running ? 'Running.' : st.fps?.error === 'needs-admin' ? 'Needs administrator.' : fpsBroken() ? `Can't start. ${fpsBroken()}` : 'Not running: ' + esc(st.fps?.error || 'starting…'), !st.admin ? adminBtn : fpsBroken() ? `<button class="btn" data-ext="${PM_PAGE}">Open download page</button>` : ''],
    ];
    // Drives: SSD / NVMe read as administrator; some laptops keep the SSD's own data to themselves
    const drv = s.drives || [];
    const hdds = hardDisks().length;
    const hddNote = hdds ? ` The hard disk${hdds > 1 ? 's are' : ' is'} left alone so ${hdds > 1 ? 'they' : 'it'} can sleep.` : '';
    const shy = drv.filter((d) => d.smart === false);
    rows.push(!st.admin ? [false, 'Drives (SSD)', 'Needs administrator to read temperature and health.', adminBtn]
      : !drv.length ? ['info', 'Drives (SSD)', `No SSD to read on this PC.${hddNote}`]
      : shy.length === drv.length ? ['info', 'Drives (SSD)', `Speed and space used work. ${drv.length > 1 ? 'These SSDs don\'t' : 'This SSD doesn\'t'} share temperature and health with Windows here — common on laptops.`]
      : [true, 'Drives (SSD)', `${drv.length - shy.length} SSD${drv.length - shy.length > 1 ? 's' : ''}: temperature, health and data written.${shy.length ? ` ${shy.length} more only shares speed and space.` : ''}${hddNote}`]);
    // Battery (laptops)
    const bat = s.battery;
    // still being checked: in the same order as above (administrator, sensors, CPU temperature, fans, FPS, drives)
    [wait.base, wait.base, wait.cpu, wait.fans, wait.fps, wait.drives].forEach((w, i) => { if (w) rows[i][0] = 'wait'; });
    rows.push(wait.base && !bat ? ['wait', 'Battery', ''] : bat ? [true, 'Battery', `Working — ${[bat.pct != null ? `charge ${bat.pct}%` : null, bat.health != null ? `health ${bat.health}%` : null, bat.cycles ? `${bat.cycles} charge cycles` : null].filter(Boolean).join(', ')}. See the Laptop page.`]
      : ['info', 'Battery', laptop ? 'No battery found — the Laptop page stays off.' : 'No battery — this is a desktop PC, so the Laptop page stays off.']);
    // Graphics: a second card (laptops: the one built into the processor), and the hot spot some cards no longer report
    const gpus = String(sx.gpu || '').split(',').map((x) => x.replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ').trim()).filter((x) => x && !/basic display|virtual|remote|parsec|meta display|indirect/i.test(x));
    if (gpus.length > 1) rows.push(['info', `${gpus.length === 2 ? 'Two' : gpus.length} graphics cards`, `${gpus.map(esc).join(' + ')}. SysPulse reads <b>${esc(s.gpu?.name || gpus[0])}</b> — the one games should use.`, '', false]);
    const hasHot = state.history.some((r) => r.gpu?.hotspot != null);
    if (s.gpu?.name && !hasHot && state.history.length > 5) rows.push(['info', 'GPU hot spot', /RTX\s*50\d\d/i.test(s.gpu.name) ? 'NVIDIA RTX 50 cards don\'t report a hot spot any more, so it\'s hidden. GPU core and memory temperatures work.' : 'This graphics card doesn\'t report a hot spot, so it\'s hidden. GPU core temperature works.']);
    rows.push([true, 'Game graphics settings', 'Read from the game\'s own settings file when you record a session. Which games: <a href="#" class="lnk" data-games>Supported games</a> (also at the top).']);
    // Hotkeys: another app may already use one of them
    const hs = st.hotkeys || {};
    const taken = ['record', 'overlay'].filter((k) => hs[k] === 'taken');
    rows.push([taken.length ? false : true, 'Hotkeys', `<span class="kbd">${esc(hk().record)}</span> record · <span class="kbd">${esc(hk().overlay)}</span> overlay on/off.${taken.length ? ` <b>${taken.map((k) => esc(hk()[k])).join(' and ')}</b> ${taken.length > 1 ? 'are' : 'is'} used by another app — pick another one on the Overlay page.` : ''}`, '<button class="btn" data-go="overlay">Open Overlay</button>']);
    rows.push(['info', 'Start with Windows', `<span id="autoRowTxt">${state.settings.autostart ? 'On — SysPulse starts in the background when you sign in.' : 'Off — you can turn it on further down, in App.'}</span>`, '', false]);

    // summary: what kind of PC, and how many things work / aren't on this PC / need fixing
    const counted = rows.filter((r) => r[4] !== false);
    const nOk = counted.filter((r) => r[0] === true).length, nInfo = counted.filter((r) => r[0] === 'info').length, nFix = counted.filter((r) => !r[0]).length, nWait = counted.filter((r) => r[0] === 'wait').length;
    // short maker names ("Micro-Star International Co., Ltd." → "MSI")
    const MAKERS = [[/^micro-star(\s+international)?(\s+co\.,?)?(\s+ltd\.?)?/i, 'MSI'], [/^asustek computer inc\.?/i, 'ASUS'], [/^gigabyte technology co\.,?\s*ltd\.?/i, 'Gigabyte'],
      [/^asrock\s*(inc\.?)?/i, 'ASRock'], [/^hewlett-packard|^hp inc\.?/i, 'HP'], [/^lenovo/i, 'Lenovo'], [/^dell inc\.?/i, 'Dell'], [/^acer inc\.?/i, 'Acer'], [/^razer inc\.?/i, 'Razer']];
    const shortName = (x) => {
      let t = String(x || '').trim();
      for (const [re, nm] of MAKERS) if (re.test(t)) { t = t.replace(re, nm + ' '); break; }
      return t.replace(/,?\s*(Inc\.?|Co\.,?\s*Ltd\.?|Ltd\.?|Corporation|Corp\.?)(?=\s|$)/gi, '').replace(/\s+/g, ' ').trim();
    };
    const maker = shortName(sx.pcMaker), model = shortName(sx.pcModel);
    const pcName = laptop ? [maker && !model.toLowerCase().startsWith(maker.toLowerCase()) ? maker : null, model].filter((x) => x && !/to be filled|system product|default string/i.test(x)).join(' ') : shortName(sx.board);
    const summary = `<div class="banner setup-sum"><div class="ss-ic">${lineIc(laptop ? 'laptop' : 'desktop')}</div>
      <div><b>${laptop ? 'Laptop' : 'Desktop PC'}${pcName ? ' — ' + esc(pcName) : ''}</b><br>
      ${nWait && !nFix ? 'Checking what works on this PC. It takes a few seconds.'
        : nFix ? `<b>${nFix} thing${nFix > 1 ? 's' : ''} to fix</b> — use the button next to ${nFix > 1 ? 'them' : 'it'} below.`
        : laptop ? 'Most things work on every laptop. A few readings depend on the laptop maker — <b>fan speeds</b> and the <b>SSD\'s temperature & health</b> are often kept hidden. That is normal, nothing is broken.'
        : 'Everything SysPulse can read works on this PC.'}
      <div class="ss-count"><span><b class="ok">${nOk}</b> working</span><span><b>${nInfo}</b> ${laptop ? 'not shared by this laptop' : 'not on this PC'}</span>${nWait ? `<span><b>${nWait}</b> checking…</span>` : ''}<span><b class="${nFix ? 'no' : ''}">${nFix}</b> to fix</span></div></div></div>`;
    const legend = '<div class="ss-legend"><span><b class="ok">✓</b> works</span><span><b>i</b> not on this PC — normal</span><span><b class="no">!</b> needs fixing (with a button to fix it)</span></div>';

    $('#page').innerHTML = `
      <div class="page-head"><div><h1>Setup</h1><p class="keep">What the app can read on this PC, and how to turn on the missing parts.</p></div></div>
      ${summary}
      <div class="setup-boxes">
        <button class="card games-box" data-guide><span class="gb-ic">${lineIc('book')}</span>
          <span class="gb-t"><b>How to use SysPulse</b><span class="fd">A short guide: the pages, recording a session, the overlay, comparing</span></span>
          <span class="gb-go">Open guide ›</span></button>
        <button class="card games-box" data-games><span class="gb-ic">${lineIc('game')}</span>
          <span class="gb-t"><b>Supported games</b><span class="fd">${GAME_SUPPORT[0].games.length} well supported · ${GAME_SUPPORT[1].games.length} supported · other games: set the graphics by hand</span></span>
          <span class="gb-go">See the list ›</span></button>
      </div>
      <button class="card games-box phone-box" data-phone><span class="gb-ic">${lineIc('phone')}</span>
        <span class="gb-t"><b>SysPulse on your phone</b><span class="fd" id="phSt">Your records, sessions, screen time, fans and parts, on the same Wi-Fi</span></span>
        <span class="gb-go">Show the code ›</span></button>
      <div class="card upd-card"><span class="gb-ic">${lineIc('update')}</span>
        <div class="upd-main"><div><b>Updates</b> <span class="upd-ver">· you have SysPulse ${esc(st.version || state.update?.current || '')}</span></div>
          <div class="fd" id="updSt">${updStatusText()}</div>
          <label class="upd-auto"><label class="switch sm"><input type="checkbox" id="updChk" ${state.settings.updateCheck !== false ? 'checked' : ''}><span></span></label>
            <span class="fd">Look for new versions by itself (on GitHub, every few hours) — only the list of versions is asked for, nothing about you or your PC is sent.</span></label></div>
        <div class="upd-btns"><span id="updGoWrap">${updGoBtn()}</span><button class="btn" id="updNow">Check now</button></div>
      </div>
      <div class="card">${legend}${rows.map((r) => item(r[0], r[1], r[2], r[3] || '')).join('')}</div>
      ${st.lhm && ((!st.cpuTemp && !wait.cpu) || (fansState === false && !wait.fans)) ? `<div class="card pawn-guide"><h2>Turn on CPU temperature & fans — step by step</h2>
        <div class="sub">About 2 minutes, only once. PawnIO is a free, signed driver that lets SysPulse (and apps like LibreHardwareMonitor and FanControl) read the motherboard chip. SysPulse only reads — it never changes anything.</div>
        <div id="pawnState" class="pawn-state"></div>
        <div class="pg-steps">
          <div class="pg-step"><b>1</b><div>Press <b>Open PawnIO download</b> — your web browser opens PawnIO's official page on GitHub.</div><button class="btn primary" data-ext="https://github.com/namazso/PawnIO.Setup/releases/latest">Open PawnIO download</button></div>
          <div class="pg-step"><b>2</b><div>Scroll down to <b>Assets</b> and click <b>PawnIO_setup.exe</b> — it downloads (about 1 MB).</div></div>
          <div class="pg-step"><b>3</b><div>Open the downloaded file (in your browser's downloads, or the Downloads folder). Windows asks "Do you want to allow this app…?" → <b>Yes</b> → <b>Install</b> → <b>Close</b>.</div></div>
          <div class="pg-step"><b>4</b><div>Come back here and press <b>Restart as administrator</b>. CPU temperature and fans appear in a few seconds.</div>${st.admin && !st.cpuTemp ? '<button class="btn" data-admin>Restart SysPulse</button>' : '<button class="btn" data-admin>Restart as administrator</button>'}</div>
        </div></div>` : ''}
      <div class="card"><h2>Temperature limits</h2>
        <div class="sub">When a temperature shows as <span class="status-chip good">✓</span> OK, <span class="status-chip warning">●</span> Warm or <span class="status-chip critical">▲</span> Hot — on the Dashboard, Temperatures, Sessions and the overlay colours.</div>
        ${['cpu', 'gpu'].map((k) => {
          const L = limitsOf(k), D = TEMP_DEFAULTS[k];
          return `<div class="field lim-row" data-kind="${k}"><div><div class="fl">${k.toUpperCase()}</div><div class="fd">Default: warm from ${deg(D.warm)}, hot from ${deg(D.hot)}</div></div>
            <div class="lim-inputs"><label>Warm from <input type="number" class="lim-in" data-k="warm" min="${Math.round(tv(30))}" max="${Math.round(tv(120))}" value="${Math.round(tv(L.warm))}">${TU()}</label>
            <label>Hot from <input type="number" class="lim-in" data-k="hot" min="${Math.round(tv(30))}" max="${Math.round(tv(120))}" value="${Math.round(tv(L.hot))}">${TU()}</label>
            <button class="btn lim-reset" ${L.warm === D.warm && L.hot === D.hot ? 'disabled' : ''}>Reset</button></div></div>`;
        }).join('')}
      </div>
      <div class="card"><h2>Customize</h2>
        <div class="sub">The colors and the letters of SysPulse.</div>
        <div class="field ac-field"><div><div class="fl">App color</div><div class="fd">The colours of the background, the menu and the boxes.</div></div>
          <div class="ac-pick">${appColorPick()}</div></div>
        <div class="field"><div><div class="fl">Accent colour</div><div class="fd">The colour of switches, sliders, buttons and highlights. The left menu stays as it is.</div></div>
          <div class="accent-pick">${window.CP_ACCENTS.map(([id, name, c, t]) => `<button class="accent-sw ${(state.settings.accent || 'ember') === id ? 'on' : ''}" data-accent="${id}" title="${name}" style="--c:${c};--t:${t}">${(state.settings.accent || 'ember') === id ? '✓' : ''}</button>`).join('')}</div></div>
        <div class="field font-field"><div><div class="fl">Font</div><div class="fd">The letters and numbers of the app, its charts and the overlay.</div></div>
          <div class="font-pick">${window.CP_FONTS.map(([id, name, fam, , note]) => `<button class="font-opt ${window.cpFont.id === id ? 'on' : ''}" data-font="${id}" aria-pressed="${window.cpFont.id === id}" style='font-family: ${fam || 'Bahnschrift'}, sans-serif'><b>79</b><span>${name}</span><i>${note}</i></button>`).join('')}</div></div>
      </div>
      <div class="card dw-card" id="dwCard">${deskCard()}</div>
      <div class="card"><h2>App</h2>
        <div class="field"><div><div class="fl">Temperature</div><div class="fd">Every temperature in SysPulse and the overlay. Your sessions stay the same: only how they are shown changes.</div></div>
          <div class="seg" id="tempUnit">${[['C', '°C Celsius'], ['F', '°F Fahrenheit']].map(([v, l]) => `<button data-v="${v}" class="${(isF() ? 'F' : 'C') === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="field"><div><div class="fl">Hide descriptions</div><div class="fd">Hide the help texts under titles and charts, for when you know the app well. Settings keep theirs.</div></div><label class="switch"><input type="checkbox" id="hideHints" ${state.settings.hideHints === true ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Fan animations</div><div class="fd">The spinning fans and pump on the Fans page. Turn off to make the app even lighter.</div></div><label class="switch"><input type="checkbox" id="fanAnim" ${state.settings.fanAnimations !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Startup animation</div><div class="fd">The short animation when the app opens</div></div><label class="switch"><input type="checkbox" id="spl" ${state.settings.splash !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Recording sound</div><div class="fd">A beep when a recording starts (1 beep) and stops (2 beeps) — handy inside a game, where you may not see the overlay</div></div><label class="switch"><input type="checkbox" id="recSnd" ${state.settings.recSound !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Leave out menus & loading from sessions</div><div class="fd">In your sessions, the average FPS and the lows don't count the seconds in a game's menu, on a loading screen or after Alt+Tab. They show grey on the FPS chart, and each session has a switch in case one is wrong. Sessions recorded from now on.</div></div><label class="switch"><input type="checkbox" id="skipMenus" ${state.settings.skipMenus !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Leave out scenes from sessions</div><div class="fd">Cutscenes, corners, replays and videos: the game plays, not you, and the FPS can be very different. With this on, the average FPS and the lows don't count them. They show grey on the FPS chart, and each session has its own switch in case one is wrong.
          To find them it looks at the FPS, at the graphics card, and at how many seconds ago you last touched the keyboard, mouse or controller (never which key).</div></div><label class="switch"><input type="checkbox" id="skipScenes" ${state.settings.skipScenes !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Keep running when I close the window</div><div class="fd">SysPulse stays next to the clock with only the overlay running — it uses much less of your PC. Click the SysPulse icon there to open it again.</div></div><label class="switch"><input type="checkbox" id="tray" ${state.settings.closeToTray !== false ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Start with Windows</div><div class="fd" id="autoFd">When you sign in to Windows, SysPulse starts by itself in the background (overlay + the icon next to the clock, no window). Off unless you turn it on.</div></div><label class="switch"><input type="checkbox" id="autoStart" ${state.settings.autostart === true ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Ask for administrator rights only once</div><div class="fd" id="admFd">Windows asks "Do you want to allow…?" every time SysPulse opens. Turn this on and SysPulse opens with administrator rights without asking — from the taskbar, the desktop icon or SysPulse.exe. Off unless you turn it on.
          <br><b>Only on your own PC:</b> a program that can change files in the SysPulse folder could then also start as administrator.</div></div><label class="switch"><input type="checkbox" id="adminOnce" ${state.settings.adminOnce === true ? 'checked' : ''}><span></span></label></div>
        <div class="field"><div><div class="fl">Sessions per game</div><div class="fd">Sessions → By game: how many of each game's latest sessions you see. Older ones: scroll the list.</div></div>
          <div class="seg" id="perGame">${[3, 4, 5].map((n) => `<button data-v="${n}" class="${(state.settings.sessionsPerGame || 3) === n ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="field"><div><div class="fl">Desktop shortcut</div><div class="fd">Puts a SysPulse icon on your desktop that opens the app as administrator</div></div><button class="btn" id="mkShortcut">Create desktop shortcut</button></div>
        <div class="field"><div><div class="fl">Sessions folder</div><div class="fd">${esc(st.dataDir || '')}</div></div><button class="btn" id="openFolder">Open</button></div>
      </div>
      <div class="card"><h2>Uninstall</h2>
        <div class="field"><div><div class="fl">Clean uninstall</div><div class="fd">Removes SysPulse from this PC: your settings and sessions, the desktop shortcut, the app files and, if you want, the PawnIO driver.</div></div><button class="btn danger" id="uninstallBtn">Clean uninstall…</button></div>
      </div>
      <div class="sub hint" style="padding:0 4px">SysPulse only <b>reads</b> sensors. It never changes fan speeds, clocks or BIOS settings.</div>`;
    $('#uninstallBtn').onclick = openUninstall;
    // PawnIO guide: say if the driver is already installed (then only the restart as administrator is missing)
    if ($('#pawnState')) cp.uninstallInfo().then((info) => {
      if (!$('#pawnState')) return;
      $('#pawnState').innerHTML = info.pawnio
        ? `<span class="status-chip good">✓</span> PawnIO is installed on this PC. ${st.admin ? 'Restart SysPulse once (step 4).' : 'Only step 4 is left: restart as administrator.'}`
        : '<span class="status-chip warning">●</span> PawnIO is not installed on this PC yet — follow the steps below.';
    });
    // Temperature limits: save when you change a number; Reset puts the default back
    $$('.lim-row').forEach((row) => {
      const kind = row.dataset.kind;
      const saveLim = (warm, hot) =>
        cp.setSettings({ tempLimits: { ...(state.settings.tempLimits || TEMP_DEFAULTS), [kind]: { warm, hot } } }).then((s) => {
          state.settings = s;
          render();
          toast(`${kind.toUpperCase()}: warm from ${deg(warm)}, hot from ${deg(hot)}`);
        });
      $$('.lim-in', row).forEach((inp) => (inp.onchange = () => {
        const toC = (v) => Math.round(isF() ? ((v - 32) * 5) / 9 : v); // (typed in °F: kept in °C)
        const warm = toC(Number($('[data-k=warm]', row).value)), hot = toC(Number($('[data-k=hot]', row).value));
        if (!(warm >= 30 && hot <= 120 && warm < hot)) {
          toast(`"Warm" must be lower than "Hot" (between ${deg(30)} and ${deg(120)}).`);
          return render();
        }
        saveLim(warm, hot);
      }));
      $('.lim-reset', row).onclick = () => saveLim(TEMP_DEFAULTS[kind].warm, TEMP_DEFAULTS[kind].hot);
    });
    $('#tempUnit').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.classList.contains('on')) return;
      cp.setSettings({ tempUnit: b.dataset.v }).then((s) => { state.settings = s; render(); toast(`Temperatures in ${TU()}`); });
    };
    $('#hideHints').onchange = (e) => cp.setSettings({ hideHints: e.target.checked }).then((s) => { state.settings = s; document.body.classList.toggle('no-hints', s.hideHints === true); });
    $('#fanAnim').onchange = (e) => cp.setSettings({ fanAnimations: e.target.checked }).then((s) => (state.settings = s));
    $$('[data-app-color]').forEach((b) => (b.onclick = () => {
      if (showAppColor(b.dataset.appColor)) cp.setSettings({ appColor: b.dataset.appColor }).then((s) => { state.settings = s; render(); });
    }));
    // Font: changes right away, in the overlay too. A font whose files are not in this copy of SysPulse is not offered.
    $$('[data-font]').forEach((b) => {
      const f = window.CP_FONTS.find((x) => x[0] === b.dataset.font);
      const missing = () => { b.hidden = true; };
      if (f[2]) document.fonts.load(`600 14px ${f[2]}`).then((l) => { if (!l.length) missing(); }, missing);
      b.onclick = async () => {
        if (!window.cpApplyFont(f[0])) return;
        state.settings = await cp.setSettings({ font: f[0] });
        await window.cpFontReady();
        window.Charts.recolor();
        render();
      };
    });
    // Accent colour: changes right away (and in the quick panel too)
    $$('[data-accent]').forEach((b) => (b.onclick = () => {
      window.cpApplyAccent(b.dataset.accent);
      cp.setSettings({ accent: b.dataset.accent }).then((s) => { state.settings = s; render(); });
    }));
    wireDesk();
    $('#spl').onchange = (e) => cp.setSettings({ splash: e.target.checked }).then((s) => (state.settings = s));
    $('#recSnd').onchange = (e) => cp.setSettings({ recSound: e.target.checked }).then((s) => { state.settings = s; toast(e.target.checked ? 'Recording sound on' : 'Recording sound off — no beep when you start / stop'); });
    $('#openFolder').onclick = () => cp.openSessionsFolder();
    $('#updChk').onchange = (e) => cp.setSettings({ updateCheck: e.target.checked }).then((s) => { state.settings = s; toast(e.target.checked ? 'SysPulse will look for new versions' : 'SysPulse won\'t look for new versions (Check now still works)'); });
    $('#updNow').onclick = async () => {
      $('#updNow').disabled = true;
      $('#updSt').textContent = 'Checking…';
      const u = await cp.checkUpdate().catch(() => null);
      showUpdate(u || undefined);
      if ($('#updNow')) $('#updNow').disabled = false;
    };
    $('#mkShortcut').onclick = async () => toast((await cp.createShortcut()) ? 'Shortcut created on your desktop' : 'Could not create the shortcut');
    $('#tray').onchange = (e) => cp.setSettings({ closeToTray: e.target.checked }).then((s) => (state.settings = s));
    $('#skipScenes').onchange = (e) => cp.setSettings({ skipScenes: e.target.checked }).then((s) => (state.settings = s));
    $('#skipMenus').onchange = (e) => cp.setSettings({ skipMenus: e.target.checked }).then((s) => (state.settings = s));
    $('#perGame').onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('#perGame button').forEach((x) => x.classList.toggle('on', x === b));
      cp.setSettings({ sessionsPerGame: Number(b.dataset.v) }).then((s) => (state.settings = s));
    };
    // Start with Windows: the switch shows what Windows really has (the task), not only the saved setting
    const autoBox = $('#autoStart');
    const autoNote = (a) => {
      autoBox.checked = !!a.enabled;
      const rt = $('#autoRowTxt'); // (the row at the top of Setup)
      if (rt) rt.textContent = a.enabled ? 'On — SysPulse starts in the background when you sign in.' : 'Off — you can turn it on further down, in App.';
      if (a.enabled && a.here === false) $('#autoFd').innerHTML += '<br><b>It starts a SysPulse from another folder</b> — turn it off and on again to use this one.';
    };
    if (cp.autostartGet) cp.autostartGet().then(autoNote).catch(() => {});
    // Ask for administrator rights only once: the switch shows whether Windows really has the task
    const admBox = $('#adminOnce');
    const admNote = (a) => {
      admBox.checked = !!a.enabled;
      if (a.enabled && a.here === false) $('#admFd').innerHTML += '<br><b>It opens a SysPulse from another folder</b> — turn it off and on again to use this one.';
    };
    if (cp.adminOnceGet) cp.adminOnceGet().then(admNote).catch(() => {});
    admBox.onchange = async () => {
      const on = admBox.checked;
      admBox.disabled = true;
      const r = await cp.adminOnceSet(on).catch(() => ({ ok: false }));
      admBox.disabled = false;
      admNote(r);
      state.settings.adminOnce = !!r.enabled;
      if (r.ok) toast(on ? 'Done — from now on SysPulse opens as administrator without asking' : 'Windows will ask for administrator rights again every time SysPulse opens', 5000);
      else toast(r.needsAdmin ? 'Needs administrator: open SysPulse and press Yes when Windows asks, then turn this on' : 'Windows did not allow it — try again', 6000);
    };
    autoBox.onchange = async () => {
      const on = autoBox.checked;
      autoBox.disabled = true;
      const r = await cp.autostartSet(on).catch(() => ({ ok: false }));
      autoBox.disabled = false;
      autoNote(r);
      state.settings.autostart = !!r.enabled;
      if (r.ok) toast(on ? 'SysPulse will start with Windows (in the background)' : 'SysPulse will no longer start with Windows');
      else toast(r.needsAdmin ? 'Needs administrator: open SysPulse from its desktop icon (or "Restart as administrator") and try again' : 'Windows did not allow it — try again as administrator', 6000);
    };
    onTick = null;
  };

  // ---------------------------------------------------------------- Setup: desktop widget
  let dwData = null;
  function deskCard() {
    const DW = window.DeskWidget, c = DW.conf(state.settings), now = DW.look(c, state.settings); // now: the colours it really has
    const seg = (k, list, on, name) => `<div class="seg" role="group" aria-label="${name}">${list.map(([v, n]) => `<button data-dw="${k}" data-v="${v}" class="${String(on) === String(v) ? 'on' : ''}" aria-pressed="${String(on) === String(v)}">${n}</button>`).join('')}</div>`;
    const dots = (k, list, on) => `<div class="accent-pick">${list.map(([n, v]) => `<button class="accent-sw dw-dot ${on === v ? 'on' : ''}" data-dw="${k}" data-v="${v}" title="${n}" aria-label="${n}" aria-pressed="${on === v}" style="--c:${v};--t:${/^#(f|e|d)/i.test(v) && v !== '#ff5a1f' && v !== '#e53945' ? '#141416' : '#fff'}">${on === v ? '✓' : ''}</button>`).join('')}</div>`;
    const field = (t, d, x) => `<div class="field"><div><div class="fl">${t}</div>${d ? `<div class="fd">${d}</div>` : ''}</div>${x}</div>`;
    const list = [...c.show, ...DW.KINDS.map((x) => x[0]).filter((k) => !c.show.includes(k))];
    return `<h2>Desktop widget</h2><div class="sub">Screen time and temperatures on your Windows desktop, behind your windows.</div>
      ${field('Show it on the desktop', 'A click on it opens SysPulse. It shows while SysPulse runs, also with its window closed.', `<label class="switch"><input type="checkbox" id="dwOn" ${c.on ? 'checked' : ''}><span></span></label>`)}
      ${!c.on ? '' : `<div class="dw-prev" id="dwPrev">${DW.html({ ...c, dir: 'row', size: 0.9 }, dwData, state.settings)}</div>
      <div class="field dw-list-f"><div><div class="fl">Boxes</div><div class="fd">In the order you want. Small leaves out the bars and the line below.</div></div><div class="dw-list">${list.map((k, i) => { const n = DW.KINDS.find((x) => x[0] === k)[1], on = c.show.includes(k), last = c.show.length - 1; return `<div class="${on ? '' : 'off'}">
        <label class="switch sm"><input type="checkbox" data-dwbox="${k}" ${on ? 'checked' : ''} aria-label="${n}"><span></span></label><b>${n}</b>
        ${on ? `<div class="seg" role="group" aria-label="Size of ${n}">${[['', 'Full'], ['1', 'Small']].map(([v, t]) => `<button data-dw="small:${k}" data-v="${v}" class="${!!c.small[k] === !!v ? 'on' : ''}" aria-pressed="${!!c.small[k] === !!v}">${t}</button>`).join('')}</div>
        <button class="btn dw-mv" data-dw="up" data-v="${k}" aria-label="Move ${n} earlier" title="Earlier" ${i ? '' : 'disabled'}>↑</button><button class="btn dw-mv" data-dw="down" data-v="${k}" aria-label="Move ${n} later" title="Later" ${i < last ? '' : 'disabled'}>↓</button>` : ''}</div>`; }).join('')}</div></div>
      ${c.show.includes('apps') ? field('Apps and games', 'Those you had in front the most.', seg('apps', [['day', 'Today'], ['week', 'This week']], c.apps, 'Apps and games')) : ''}
      ${field('Scale', '', seg('size', [[0.85, '85%'], [1, '100%'], [1.25, '125%'], [1.5, '150%']], c.size, 'Scale'))}
      ${field('Dragging', c.together ? 'Drag one box and all of them move.' : 'Drag each box anywhere on the desktop. The others stay.', seg('together', [['', 'Each on its own'], ['1', 'All together']], c.together ? '1' : '', 'Dragging'))}
      ${field('Line them up', 'Puts them in a line again, top right of the main screen.', `<div class="dw-kinds"><button class="btn" data-dwline="row">Side by side</button><button class="btn" data-dwline="col">Stacked</button></div>`)}
      ${field('Colors', '', seg('own', [['', 'Like the app'], ['1', 'My own']], c.own ? '1' : '', 'Colors'))}
      ${!c.own ? '' : `${field('Background', '', dots('bg', DW.BACKS, c.bg))}
      ${field('How solid', 'Lower: you see your wallpaper through it.', `<div class="dw-solid"><input type="range" id="dwA" min="0" max="100" step="5" value="${c.a}" aria-label="How solid the background is"><b>${c.a}%</b></div>`)}
      ${field('Bars', '', dots('accent', window.CP_ACCENTS.map(([, n, v]) => [n, v]).filter(([, v]) => window.cpBarShows(c.bg, c.a, now.ink, v)), now.accent))}
      ${field('Text', '', seg('text', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], c.text, 'Text'))}`}`}`;
  }
  function wireDesk() {
    const card = $('#dwCard'), DW = window.DeskWidget, set = (o) => cp.setSettings({ deskWidget: o }).then((s) => { state.settings = s; draw(); });
    const draw = () => { if (!card.isConnected) return; const f = document.activeElement, q = card.contains(f) ? (f.dataset.dw ? `[data-dw="${f.dataset.dw}"][data-v="${f.dataset.v}"]` : f.id ? '#' + f.id : null) : null; card.innerHTML = deskCard(); if (q) $(q, card)?.focus({ preventScroll: true }); };
    if (cp.widgetData) cp.widgetData().then((d) => { dwData = d; const p = $('#dwPrev'); if (p) p.innerHTML = DW.html({ ...DW.conf(state.settings), dir: 'row', size: 0.9 }, d, state.settings); }).catch(() => {});
    card.onchange = (e) => {
      if (e.target.id === 'dwOn') { const c = DW.conf(state.settings); set({ on: e.target.checked, ...(e.target.checked && !c.show.length ? { show: ['screen'] } : {}) }); toast(e.target.checked ? 'It is on your desktop, behind your windows' : 'Desktop widget off'); }
      else if (e.target.id === 'dwA') set({ a: Number(e.target.value) });
      else if (e.target.dataset.dwbox) {
        const k = e.target.dataset.dwbox, c = DW.conf(state.settings), l = c.show.includes(k) ? c.show.filter((x) => x !== k) : [...c.show, k];
        if (!l.length) { e.target.checked = true; return toast('At least one box. To take it away, turn the widget off.'); }
        set({ show: l });
      }
    };
    card.oninput = (e) => { if (e.target.id !== 'dwA') return; const a = Number(e.target.value); $('.dw-solid b', card).textContent = a + '%'; $('#dwPrev').innerHTML = DW.html({ ...DW.conf(state.settings), a, dir: 'row', size: 0.9 }, dwData, state.settings); };
    card.onclick = (e) => {
      const line = e.target.closest('[data-dwline]');
      if (line) return cp.widgetReset(line.dataset.dwline).then((s) => { state.settings = s; toast('Lined up, top right of the main screen'); });
      const b = e.target.closest('[data-dw]'); if (!b) return;
      const { dw, v } = b.dataset, c = DW.conf(state.settings);
      if (dw === 'up' || dw === 'down') { const l = [...c.show], i = l.indexOf(v), j = i + (dw === 'up' ? -1 : 1); if (i < 0 || !l[j]) return; [l[i], l[j]] = [l[j], l[i]]; set({ show: l }); }
      else if (dw.startsWith('small:')) set({ small: { [dw.slice(6)]: !!v } });
      else set({ [dw]: dw === 'own' || dw === 'together' ? !!v : dw === 'size' ? Number(v) : v });
    };
  }

  // ---------------------------------------------------------------- router
  var lastView = '';
  var renderToken = 0;
  function render() {
    document.body.classList.toggle('no-hints', state.settings?.hideHints === true);
    destroyCharts();
    onTick = null;
    pageAC.abort(); // remove the event listeners of the previous page
    pageAC = new AbortController();
    $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.page === state.page));
    // Same view drawn again (a switch, a colour, 3/5…) → stay where you were; a new page / session → start at the top
    const el = $('#page');
    const view = [state.page, state.sessionId || '', state.savedCards ? 'saved' : state.compare ? 'cmp' : ''].join('|');
    const keep = view === lastView ? el.scrollTop : 0;
    lastView = view;
    const token = ++renderToken;
    const restore = () => { if (token === renderToken) el.scrollTop = keep; };
    el.scrollTop = 0;
    const r = pages[state.page]();
    restore();
    if (keep) Promise.resolve(r).then(() => { restore(); requestAnimationFrame(restore); setTimeout(restore, 150); });
  }

  document.addEventListener('click', async (e) => {
    const nav = e.target.closest('#nav button[data-page]');
    if (nav) {
      state.sessionBack = null;
      if (nav.dataset.page === 'sessions' && state.page === 'sessions') { state.sessionId = null; state.compare = null; state.compareCard = false; state.pick = null; state.savedCards = false; state.newCard = false; state.sessFind = ''; }
      state.page = nav.dataset.page;
      return render();
    }
    const hb = e.target.closest('[data-hide-btn]');
    if (hb) {
      const [page, ...rest] = hb.dataset.hideBtn.split(':');
      const id = rest.join(':');
      return setHidden(page, [...hiddenList(page).filter((x) => x !== id), id]);
    }
    const uh = e.target.closest('[data-unhide]');
    if (uh) return setHidden(uh.dataset.unhide, []);
    // chart size buttons: ⇔ half / full width, ↕ low → medium → tall
    const cw = e.target.closest('[data-cw]');
    if (cw) return setChartLayout(cw.dataset.cw, (l) => ({ ...l, w: l.w === 'full' ? 'half' : 'full' }));
    const chb = e.target.closest('[data-ch]');
    // ↕ cycles low → medium → tall → (charts that allow it) extra tall → low
    if (chb) {
      const xl = !!chb.closest('[data-xl]');
      const me = chb.closest('[data-cid]'), page = $('#charts').dataset.page, H = ['s', 'm', 'l', 'xl'];
      const hOf = (c) => H.findIndex((h) => c.classList.contains('h-' + h));
      const row = $$('#charts > [data-cid]').filter((c) => Math.abs(c.offsetTop - me.offsetTop) < 4 && hOf(c) >= 0);
      const h = { s: 'm', m: 'l', l: xl ? 'xl' : 's', xl: 's' }[H[Math.max(...row.map(hOf))]];
      const all = { ...(state.settings.chartLayout || {}) };
      all[page] = { ...(all[page] || {}) };
      for (const c of row) all[page][c.dataset.cid] = { w: c.classList.contains('w-full') ? 'full' : 'half', h };
      return cp.setSettings({ chartLayout: all }).then((s) => { state.settings = s; render(); });
    }
    // "Show hidden" list: open / close it, or bring back one box
    const um = e.target.closest('[data-unhide-menu]');
    if (um) {
      const pop = um.parentElement.querySelector('.unhide-pop');
      pop.hidden = !pop.hidden;
      return;
    }
    const one = e.target.closest('[data-unhide-one]');
    if (one) {
      const [page, ...rest] = one.dataset.unhideOne.split(':');
      const id = rest.join(':');
      return setHidden(page, hiddenList(page).filter((x) => x !== id));
    }
    if (!e.target.closest('.unhide-wrap')) $$('.unhide-pop').forEach((p) => (p.hidden = true));
    const go = e.target.closest('[data-go]');
    if (go) {
      state.page = go.dataset.go;
      return render();
    }
    if (e.target.closest('[data-admin]')) {
      const ok = await cp.restartAsAdmin();
      if (!ok) toast('Windows did not give administrator rights.');
      return;
    }
    const ext = e.target.closest('[data-ext]');
    if (ext) cp.openExternal(ext.dataset.ext);
  });

  // ---------------- the info boxes at the top of a page lean towards the mouse
  // The boxes are drawn again every second, so the box under the mouse gets its lean back right away (no jump).
  (() => {
    const MAX = 15, calm = matchMedia('(prefers-reduced-motion: reduce)');
    let el = null, box = null, x = 0, y = 0;
    const lean = () => {
      const rx = (0.5 - (y - box.top) / box.height) * 2 * MAX, ry = ((x - box.left) / box.width - 0.5) * 2 * MAX;
      el.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };
    const flat = () => { if (el) el.style.transform = ''; el = box = null; };
    const take = (t) => { // (measured flat, so the edges don't move away from the mouse)
      if (!t || state.dragTile) return flat();
      if (el && el !== t) el.style.transform = '';
      el = t;
      t.style.transform = '';
      const q = t.getBoundingClientRect();
      box = { left: q.left, top: q.top, width: t.offsetWidth, height: t.offsetHeight };
      lean();
    };
    const inside = () => box && x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
    document.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || calm.matches || state.dragTile || state.dragCard || state.dragRow) return flat();
      x = e.clientX; y = e.clientY;
      if (el?.isConnected && inside()) return lean();
      const t = e.target.closest?.('#page .tiles .tile');
      if (t || el) take(t);
    });
    document.addEventListener('dragstart', flat);
    document.addEventListener('scroll', flat, true);
    document.documentElement.addEventListener('pointerleave', flat);
    new MutationObserver(() => {
      if (!el || el.isConnected) return;
      const t = inside() && document.elementFromPoint(x, y)?.closest('#page .tiles .tile');
      el = null;
      if (t) { t.classList.add('lean-now'); take(t); t.offsetWidth; t.classList.remove('lean-now'); } else box = null;
    }).observe($('#page'), { childList: true, subtree: true });
  })();

  // ---------------- drag an info box (or a chart, by its ⠿ handle) onto another one to swap their places
  // While you hold a box nothing else moves (the one under it gets an outline). When you let go, the two glide
  // straight to each other's place, above the boxes in between, which stay where they are.
  (() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    // What can be dragged. key = "page:id", flag = the state that stops redraws while you drag.
    const KINDS = {
      tile: { root: '#tiles', items: '#tiles .tile[data-drag]', key: (el) => el.dataset.hid, flag: 'dragTile', save: 'tileOrder', grow: 0.05, hop: 0.035, lean: true },
      card: { root: '#charts', items: '#charts > [data-cid]', key: (el) => `${$('#charts').dataset.page}:${el.dataset.cid}`, flag: 'dragCard', save: 'chartOrder', grow: 0.015, hop: 0.01, lean: false },
      row: { root: '#caseList', items: '#caseList > [data-row]', key: (el) => `fans:${el.dataset.row}`, flag: 'dragRow', save: 'rowOrder', grow: 0.02, hop: 0.015, lean: false },
    };
    const list = (kind) => $$(kind.items);
    let press = null, held = null;
    const scrollY = () => $('main').scrollTop;
    const put = (b) => { b.el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.k})` + (b.rx || b.ry ? ` perspective(700px) rotateX(${b.rx || 0}deg) rotateY(${b.ry || 0}deg)` : ''); };
    // Glide home (to its own place in the row). A longer way takes a bit longer, never slow
    function glide(b, z, hop) {
      const { x, y, k, rx = 0, ry = 0 } = b, d = Math.hypot(x, y), ms = calm.matches ? 0 : Math.min(620, 260 + d * 0.45), t0 = performance.now();
      b.el.classList.add('moving');
      b.el.style.zIndex = z;
      return new Promise((done) => {
        const step = (now) => {
          const p = ms ? Math.min(1, Math.max(0, (now - t0) / ms)) : 1, e = 1 - Math.pow(1 - p, 3);
          Object.assign(b, { x: x * (1 - e), y: y * (1 - e), k: k + (1 - k) * e + (d > 30 ? hop * Math.sin(Math.PI * e) : 0), rx: rx * (1 - e), ry: ry * (1 - e) });
          put(b);
          if (p < 1 && b.el.isConnected) return requestAnimationFrame(step);
          b.el.style.transform = b.el.style.zIndex = '';
          b.el.classList.remove('moving', 'dragging');
          done();
        };
        requestAnimationFrame(step);
      });
    }
    // A half-width chart can also go into an empty spot: the free half next to a half-width chart that is alone in its row.
    // Each spot is a dashed box while you drag; dropping there puts the chart right after its neighbour.
    function emptySpots(kind, el) {
      if (kind !== KINDS.card || el.classList.contains('w-full')) return [];
      const root = $(kind.root), cards = list(kind), gap = parseFloat(getComputedStyle(root).columnGap) || 0;
      return cards.filter((c) => c !== el && !c.classList.contains('w-full') && c.offsetLeft < root.clientWidth / 2 - 4
        && !cards.some((o) => o !== c && Math.abs(o.offsetTop - c.offsetTop) < 4 && o.offsetLeft > c.offsetLeft))
        .map((c) => {
          const s = document.createElement('div');
          s.className = 'tile-ghost card-slot';
          Object.assign(s.style, { left: c.offsetLeft + c.offsetWidth + gap + 'px', top: c.offsetTop + 'px', width: c.offsetWidth + 'px', height: c.offsetHeight + 'px' });
          s.innerHTML = '<span>Put it here</span>';
          s._after = c;
          root.append(s);
          return s;
        });
    }
    function setOver(t) {
      if (held.over === t) return;
      held.over?.classList.remove('drop-target');
      held.over = t;
      t?.classList.add('drop-target');
    }
    function lift() {
      const { kind, key } = press;
      const el = list(kind).find((q) => kind.key(q) === key); // (it may have been drawn again since you pressed)
      if (!el) return (press = null);
      state[kind.flag] = key;
      $(kind.root).classList.add('swapping');
      el.style.transform = '';
      const ghost = document.createElement('div');
      ghost.className = 'tile-ghost';
      Object.assign(ghost.style, { left: el.offsetLeft + 'px', top: el.offsetTop + 'px', width: el.offsetWidth + 'px', height: el.offsetHeight + 'px' });
      el.parentNode.append(ghost);
      const me = (held = { kind, el, ghost, x: 0, y: 0, k: 1, px: press.x, py: press.y, x0: press.x, y0: press.y + scrollY(), over: null, slots: emptySpots(kind, el) });
      el.classList.add('moving', 'dragging');
      el.style.zIndex = 10;
      const follow = () => {
        if (held !== me) return;
        if (!el.isConnected) { held = press = null; state[kind.flag] = null; return; } // (the page changed meanwhile)
        // near the top / bottom edge the page scrolls by itself, so you can reach the charts further down
        const m = $('main'), q = m.getBoundingClientRect(), up = q.top + 50 - me.py, down = me.py - (q.bottom - 50);
        if (up > 0) m.scrollTop -= Math.min(14, up / 3); else if (down > 0) m.scrollTop += Math.min(14, down / 3);
        if (up > 0 || down > 0) aim();
        const vx = (me.px - me.x0 - me.x) * 0.34, vy = (me.py + scrollY() - me.y0 - me.y) * 0.34, lim = (v, m) => (calm.matches || !kind.lean ? 0 : Math.max(-m, Math.min(m, v)));
        Object.assign(me, { x: me.x + vx, y: me.y + vy, k: me.k + (1 + kind.grow - me.k) * 0.25, rx: lim(-vy * 0.5, 10), ry: lim(vx * 0.5, 12) });
        put(me);
        requestAnimationFrame(follow);
      };
      follow();
    }
    async function drop(cancel) {
      press = null;
      if (!held) return;
      const a = held, kind = a.kind, to = cancel ? null : a.over;
      setOver(null);
      held = null;
      a.ghost.remove();
      a.slots.forEach((s) => s.remove());
      $(kind.root)?.classList.remove('swapping');
      const moves = [];
      let saved = null;
      if (to) {
        const page = state[kind.flag].split(':')[0], spot = to.classList.contains('card-slot'), b = spot ? null : { el: to, x: 0, y: 0, k: 1 };
        // where everything is now (a full-width chart that changes place can also push the others up or down)
        const all = [a, ...(b ? [b] : []), ...list(kind).filter((el) => el !== a.el && el !== to).map((el) => ({ el, x: 0, y: 0, k: 1 }))];
        const was = all.map((q) => [q.el.offsetLeft + q.x, q.el.offsetTop + q.y]);
        const mark = document.createComment('');
        if (spot) to._after.after(a.el); // (into the empty spot: right after the chart next to it)
        else { a.el.replaceWith(mark); to.replaceWith(a.el); mark.replaceWith(to); }
        all.forEach((q, i) => { q.x = was[i][0] - q.el.offsetLeft; q.y = was[i][1] - q.el.offsetTop; });
        for (const q of all) if (q === a || q === b || Math.hypot(q.x, q.y) > 1) { q.el.classList.add('moving'); put(q); if (q !== a) moves.push(glide(q, q === b ? 8 : 1, q === b ? kind.hop : 0)); }
        const ids = list(kind).map((x) => kind.key(x).slice(page.length + 1)); // the new order on screen
        const rest = (state.settings[kind.save]?.[page] || []).filter((x) => !ids.includes(x)); // keep hidden ones' places
        saved = cp.setSettings({ [kind.save]: { ...(state.settings[kind.save] || {}), [page]: [...ids, ...rest] } }).then((s) => { state.settings = s; }).catch(() => {});
      }
      moves.push(glide(a, 10, kind.hop));
      await Promise.all([...moves, saved]);
      state[kind.flag] = null; // (from here on the boxes are drawn every second again)
    }
    // the box under the mouse
    function aim() {
      const r = $(held.kind.root).getBoundingClientRect(), x = held.px - r.left, y = held.py - r.top;
      const inside = (q) => q !== held.el && x >= q.offsetLeft && x <= q.offsetLeft + q.offsetWidth && y >= q.offsetTop && y <= q.offsetTop + q.offsetHeight;
      setOver(list(held.kind).find(inside) || held.slots.find(inside) || null);
    }
    document.addEventListener('pointerdown', (e) => {
      if (e.button || state.dragTile || state.dragCard || state.dragRow) return;
      const card = e.target.closest?.('#charts .drag-handle')?.closest('[data-cid]');
      const t = card || (e.pointerType !== 'touch' && !e.target.closest?.('button, a, input') && e.target.closest?.(`${KINDS.tile.items}, ${KINDS.row.items}`));
      if (!t) return;
      const kind = card ? KINDS.card : t.dataset.row ? KINDS.row : KINDS.tile;
      press = { kind, key: kind.key(t), x: e.clientX, y: e.clientY };
    });
    document.addEventListener('pointermove', (e) => {
      if (!press) return;
      if (!(e.buttons & 1)) return drop(true); // (let go outside the window)
      if (!held) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
        lift();
        if (!held) return;
      }
      held.px = e.clientX; held.py = e.clientY;
      aim();
    });
    document.addEventListener('pointerup', () => drop(false));
    document.addEventListener('pointercancel', () => drop(true));
    window.addEventListener('blur', () => drop(true));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && held) drop(true); });
  })();

  // ---------------- recording button
  function drawRec() {
    const b = $('#recBtn');
    b.classList.toggle('on', state.rec.active);
    b.title = `Start / stop recording (${hk().record})`;
    $('#recLabel').textContent = state.rec.active ? 'Stop recording' : 'Start recording';
    $('#recTime').textContent = state.rec.active ? fmtDur((Date.now() - state.rec.startedAt) / 1000) : '';
  }
  let stoppedFromButton = false;
  $('#bgBtn').onclick = () => cp.goBackground();
  // The Wrapped (wrap.js): over the whole app, from what SysPulse counted
  $('#wrapBtn .wr-star').innerHTML = Wrapped.STAR.replace(/^<svg[^>]*>|<\/svg>$/g, '');
  $('#wrapBtn').onclick = async () => {
    const b = $('#wrapBtn'); if (b.disabled) return; b.disabled = true;
    try { const d = await cp.wrapData(); closeModal(); Wrapped.open({ data: d, saved: d.saved, themes: CP_APP_COLORS, accents: CP_ACCENTS, unit: d.unit, onSave: (w) => cp.wrapKeep(w), onDrop: (id) => cp.wrapDrop(id), onCopy: async (png) => { await cp.wrapCopy(await png.arrayBuffer()); return 'Copied, press Ctrl+V in a chat'; }, onClose: () => b.focus({ preventScroll: true }) }); }
    catch { toast('The Wrapped could not be read. Try again in a moment.'); }
    b.disabled = false;
  };
  $('#recBtn').onclick = async () => {
    stoppedFromButton = state.rec.active;
    await cp.recToggle();
  };
  cp.onRec((r) => {
    state.rec = r;
    drawRec();
    if (r.saved && r.saved.tooShort) {
      toast(`Not saved — the session was only ${r.saved.seconds} s. Sessions under ${r.saved.min} seconds are not kept.`, 4500);
      stoppedFromButton = false;
      if (state.page === 'sessions' && !state.sessionId) render();
    } else if (r.saved) {
      if (stoppedFromButton) {
        state.page = 'sessions';
        state.sessionId = r.saved.id;
        state.sessionChart = 'fps';
        render();
      } else if (state.page === 'sessions' && !state.sessionId) render();
      toast(`Session saved: <b>${esc(r.saved.name)}</b>`);
      stoppedFromButton = false;
    } else if (r.active) {
      toast('Recording started — press again to stop');
    }
  });

  // ---------------- live data
  cp.onSample((s) => {
    if (s.hour) { state.hour = s.hour; delete s.hour; }
    state.history.push(s);
    if (state.history.length > 600) state.history.shift();
    if (s.rec) state.rec = { ...state.rec, ...s.rec };
    drawRec();
    markLaptopNav();
    if (onTick) onTick();
  });
  cp.onSettings((s) => {
    state.settings = s;
    if (s.accent) window.cpApplyAccent(s.accent); // changed in the other window
    const font = window.cpApplyFont(s.font);
    if (font) window.Charts.recolor();
    if (showAppColor(s.appColor) || font) render();
  });

  async function refreshStatus() {
    state.status = await cp.status();
    if ($('#brandVer')) $('#brandVer').textContent = state.status?.version ? `v${state.status.version}` : ''; // (small, next to the name)
    const st = state.status;
    // the dot only means "something you can fix" — fans a laptop doesn't share are not that
    const w = st.wait || {};
    $('#setupDot').hidden = !!w.base || !!((st.admin) && (st.cpuTemp || w.cpu));
  }

  // ---- New version on GitHub: a "New version" button at the top, and a window with what changed in every
  //      version newer than yours — so you can decide if it's worth updating. "Skip this version" hides the button
  //      until an even newer one comes out.
  const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
  // release notes (Markdown) → simple HTML: headings, lists, **bold**, `code`, links. Everything after a "---" line
  // (download instructions) is left out.
  function mdLite(md) {
    const inline = (s) => esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, (_m, t, u) => `<button class="linkish" data-ext="${u.replace(/"/g, '')}">${t}</button>`);
    const out = [];
    let list = false;
    for (const raw of String(md || '').split(/\r?\n---\s*(\r?\n|$)/)[0].split(/\r?\n/)) {
      const line = raw.trim();
      const li = /^[-*]\s+(.*)/.exec(line);
      if (li) { if (!list) { out.push('<ul>'); list = true; } out.push(`<li>${inline(li[1])}</li>`); continue; }
      if (list) { out.push('</ul>'); list = false; }
      const h = /^#{1,6}\s+(.*)/.exec(line);
      if (h) out.push(`<b class="upd-h">${inline(h[1])}</b>`);
      else if (line) out.push(`<div>${inline(line)}</div>`);
    }
    if (list) out.push('</ul>');
    return out.join('') || '<span class="fd">No details were written for this version.</span>';
  }
  function showUpdate(info) {
    if (info !== undefined) state.update = info;
    const u = state.update;
    const last = !!(u?.ok && u.engine && cp.installUpdate); // the app is new, only the engine (Electron) is still the old one
    const has = !!(u?.ok && u.releases?.length) || last;
    const b = $('#updBtn');
    if (b) {
      b.hidden = !has || state.settings?.updateSkip === updKey(u);
      if (has) b.querySelector('span').textContent = last ? 'Finish the update' : `New version ${u.latest}`;
    }
    const el = $('#updSt');
    if (el) el.innerHTML = updStatusText();
    const g = $('#updGoWrap');
    if (g) g.innerHTML = updGoBtn();
    const cn = $('#updNow');
    if (cn) cn.className = has ? 'btn' : 'btn primary';
  }
  const updKey = (u) => (u?.releases?.length ? u.latest : `${u?.latest}-engine`); // what "Skip" remembers
  // Setup: "Update now" straight away when a new version is there (no need to open What's new first)
  function updGoBtn() {
    const u = state.update;
    if (u?.ok && u.engine && cp.installUpdate) return `<button class="btn primary" data-upd-open>Finish the update · ${fmtSize(u.engine.size)}</button>`;
    if (!(u?.ok && u.releases?.length)) return '';
    return canQuick(u) ? `<button class="btn primary" data-upd-go>Update now to ${esc(u.latest)} · ${fmtSize(u.quick.size)}</button>`
      : `<button class="btn primary" data-ext="${esc(u.url)}">Download ${esc(u.latest)}</button>`;
  }
  // "What changed": the version you have and the ones before it — also after updating, not only before
  async function openHistory() {
    let u = state.update;
    if (!u?.history) { u = await cp.checkUpdate().catch(() => null); if (u) showUpdate(u); }
    const hist = u?.history || [], newer = u?.releases || [];
    if (!u?.ok || (!hist.length && !newer.length)) {
      openModal('What changed in SysPulse', `<div class="sub" style="margin-top:0">Couldn't get the list of versions from GitHub — no internet connection? Try again later.</div><div class="modal-btns"><button class="btn primary" data-modal-x>Close</button></div>`);
      return;
    }
    const rel = (r, tag, more) => `<div class="upd-rel ${more ? 'upd-more' : ''}" ${more ? 'hidden' : ''}><div class="upd-v"><b>${esc(r.version)}</b>${tag}<span class="fd">${fmtDay(r.date)}</span>${r.upd || r.zip ? `<span class="fd upd-size" title="${r.upd ? 'Update now downloads this much for this version' : 'The full SysPulse zip'}">${fmtSize(r.upd || r.zip)}</span>` : ''}</div><div class="upd-notes">${mdLite(r.notes)}</div></div>`;
    const all = [...newer.map((r) => [r, '<span class="upd-tag new">New — not installed yet</span>']),
      ...hist.map((r, i) => [r, i === 0 && r.version === u.current ? '<span class="upd-tag you">Your version</span>' : ''])];
    // open: any newer ones, your version and the one before it; the rest behind "Show older versions"
    const shown = newer.length + 2;
    openModal('What changed in SysPulse',
      `<div class="sub" style="margin-top:0">You have version <b>${esc(u.current)}</b>. What each version brought, newest first.</div>
      ${all.map(([r, tag], i) => rel(r, tag, i >= shown)).join('')}
      ${all.length > shown ? `<button class="btn" id="updOlder" style="margin-top:10px">Show older versions (${all.length - shown})</button>` : ''}
      <div class="modal-btns">${newer.length ? '<button class="btn primary" data-upd-open>Update…</button>' : ''}<button class="btn${newer.length ? '' : ' primary'}" data-modal-x>Close</button></div>`, 'wide');
    const older = $('#updOlder');
    if (older) older.onclick = () => { $$('.upd-more').forEach((x) => (x.hidden = false)); older.hidden = true; };
  }
  function updStatusText() {
    const u = state.update;
    if (!u) return 'Not checked yet.';
    const when = u.checkedAt ? ` <span class="fd">· checked ${new Date(u.checkedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>` : '';
    if (!u.ok) return (u.why === 'private' ? "Couldn't check: the SysPulse page on GitHub isn't public." : "Couldn't check — no internet connection?") + when;
    const lk = 'style="border:0;background:none;padding:0;font:inherit;color:var(--accent-ink, var(--accent));cursor:pointer;text-decoration:underline"';
    const hist = ` · <button class="linkish" data-upd-hist ${lk}>what changed in each version</button>`;
    if (u.releases?.length) return `<b style="color:var(--accent-ink, var(--accent))">Version ${esc(u.latest)} is available</b> — <button class="linkish" data-upd-open ${lk}>see what's new</button>${hist}${when}`;
    if (u.engine && cp.installUpdate) return `You have version ${esc(u.current)}. <b style="color:var(--accent-ink, var(--accent))">One step left:</b> the newer Electron, the engine SysPulse runs on${hist}.${when}`;
    return `You have the latest version (${esc(u.current)})${hist}.${when}`;
  }
  function openUpdate() {
    const u = state.update;
    if (u?.engine && cp.installUpdate && !u.releases?.length) return openEngine(u);
    if (!u?.releases?.length) return;
    // only what the version you'd get brings; other newer versions you skipped are behind "Show more"
    const more = u.releases.length - 1;
    const skipped = u.releases.slice(1).map((x) => x.version);
    const names = skipped.length > 1 ? `${skipped.slice(0, -1).join(', ')} and ${skipped[skipped.length - 1]}` : skipped[0];
    const one = (r, i) => `<div class="upd-rel ${i ? 'upd-more' : ''}" ${i ? 'hidden' : ''}><div class="upd-v"><b>${esc(r.version)}</b><span class="fd">${fmtDay(r.date)}</span>${r.upd || r.zip ? `<span class="fd upd-size" title="${r.upd ? 'Update now downloads this much for this version' : 'The full SysPulse zip'}">${fmtSize(r.upd || r.zip)}</span>` : ''}</div><div class="upd-notes">${mdLite(r.notes)}</div></div>`;
    openModal(`SysPulse ${esc(u.latest)} is available`,
      `<div class="sub" style="margin-top:0">You have version <b>${esc(u.current)}</b>. Here is what ${esc(u.latest)} brings — so you can decide if it's worth updating.${more ? ` <b>You also get everything from ${esc(names)}</b>, which you don't have yet.` : ''}</div>
      ${u.releases.map(one).join('')}
      ${more ? `<button class="btn" id="updShowMore" style="margin:6px 0 4px">Show more — what ${esc(names)} brought</button>` : ''}
      ${updFoot(u)}`, 'wide');
    const sm = $('#updShowMore');
    if (sm) sm.onclick = () => { $$('.upd-more').forEach((x) => (x.hidden = false)); sm.hidden = true; };
  }
  // The small update is in, but it can't bring a newer Electron: one bigger download, once
  function openEngine(u) {
    openModal('Finish the update',
      `<div class="sub" style="margin-top:0">SysPulse <b>${esc(u.current)}</b> is installed. It still runs on the old version of <b>Electron</b>, the engine under the app. The new one (Electron ${esc(u.engine.electron)}) has the latest security fixes.</div>
      <div class="sub" id="updHow">This downloads ${fmtSize(u.engine.size)}, once. Then SysPulse closes and opens again by itself. Your settings and sessions stay. If something goes wrong, the version you have now comes back. <span class="fd">(Or <button class="linkish upd-link" data-ext="${esc(u.url)}">download the full zip</button> from GitHub.)</span></div>
      <div class="modal-btns" id="updBtns"><button class="btn" data-upd-skip>Don't remind me</button><button class="btn" data-modal-x>Later</button><button class="btn primary" data-upd-install>Finish the update · ${fmtSize(u.engine.size)}</button></div>`);
  }
  // The bottom of the window: "Update now" (portable SysPulse, small download) or "Download" (by hand)
  const canQuick = (u) => !!(u?.quick && cp.installUpdate);
  function updFoot(u) {
    return canQuick(u)
      ? `<div class="sub" id="updHow"><b>Update now</b> downloads ${u.quick.full ? 'the whole new SysPulse, because it also brings a newer Electron, the engine it runs on' : u.releases.length > 1 ? `all ${u.releases.length} new versions together` : 'only what changed'} (${fmtSize(u.quick.size)}), checks it, and restarts SysPulse${u.quick.full ? '' : ' — about 10 seconds'}. Your settings and sessions stay. <span class="fd">(Or <button class="linkish upd-link" data-ext="${esc(u.url)}">download the full zip</button> from GitHub.)</span></div>
        <div class="modal-btns" id="updBtns"><button class="btn" data-upd-skip>Skip this version</button><button class="btn" data-modal-x>Later</button><button class="btn primary" data-upd-install>Update now · ${fmtSize(u.quick.size)}</button></div>`
      : `<div class="sub" id="updHow">To update: download the new zip, close SysPulse (Quit next to the clock), and extract it over your old SysPulse folder. Your settings and sessions stay.</div>
        <div class="modal-btns" id="updBtns"><button class="btn" data-upd-skip>Skip this version</button><button class="btn" data-modal-x>Later</button><button class="btn primary" data-ext="${esc(u.url)}">Download ${esc(u.latest)}${u.releases[0]?.zip ? ` · ${fmtSize(u.releases[0].zip)}` : ''}</button></div>`;
  }
  // Update now: a progress bar instead of the buttons; on a problem, say what and offer the download
  async function installUpdate() {
    const u = state.update, how = $('#updHow'), btns = $('#updBtns');
    if (!how || !btns) return;
    how.innerHTML = '<b>Downloading the update…</b> SysPulse will close and open again by itself.';
    btns.innerHTML = '<div class="upd-prog"><i style="width:0%"></i></div><span class="fd" id="updPct">0%</span>';
    const off = cp.onUpdateProgress((p) => {
      const bar = $('.upd-prog i');
      if (bar) bar.style.width = `${p.pct}%`;
      if ($('#updPct')) $('#updPct').textContent = p.stage === 'download' ? `${p.pct}%` : p.stage === 'unzip' ? 'Unpacking and checking…' : 'Restarting…';
      if (p.stage === 'restart' && how) how.innerHTML = '<b>Restarting SysPulse…</b> It opens again in a few seconds.';
    });
    const r = await cp.installUpdate().catch((e) => ({ ok: false, why: String(e?.message || e) }));
    if (r.ok) return;
    off?.();
    if (!$('#updHow')) return;
    $('#updHow').innerHTML = `<b style="color:var(--bad, #f05252)">The update didn't work:</b> ${esc(r.why || 'unknown problem')}. Nothing was changed — you still have ${esc(u.current)}. You can download ${u.releases?.length ? 'the new version' : 'the full zip'} by hand instead.`;
    $('#updBtns').innerHTML = `<button class="btn" data-modal-x>Close</button><button class="btn primary" data-ext="${esc(u.url)}">Download ${esc(u.latest)}</button>`;
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-upd-hist]')) { closeModal(); $('#toast').hidden = true; return openHistory(); }
    if (e.target.closest('[data-upd-go]')) { openUpdate(); return canQuick(state.update) ? installUpdate() : null; }
    if (e.target.closest('#updBtn, [data-upd-open]')) { closeModal(); return openUpdate(); }
    if (e.target.closest('[data-upd-install]')) return installUpdate();
    if (e.target.closest('[data-upd-skip]')) {
      closeModal();
      const last = !state.update?.releases?.length;
      cp.setSettings({ updateSkip: updKey(state.update) }).then((s) => { state.settings = s; showUpdate(); toast(last ? 'OK. You can still finish it in Setup → Updates' : `Version ${state.update?.latest} skipped — you'll see the next one`); });
    }
  });

  // ---- left menu: names shown, or icons only (the button at the top of the menu). Saved in settings.navMin;
  //      a copy in localStorage applies it before the window is drawn, so the menu doesn't jump at start.
  // A small window (under 1100 x 760) shows icons only by itself, so every page stays in view.
  // The saved choice is only what you picked; opening the names in a small window lasts until it gets big again.
  let navPick = false, navOpenSmall = false;
  try { navPick = localStorage.getItem('navMin') === '1'; } catch {}
  const navSmall = () => innerWidth < 1100 || innerHeight < 760;
  const navCue = () => { const n = $('#nav'); if (n) n.classList.toggle('more-below', n.scrollTop + n.clientHeight < n.scrollHeight - 2); };
  const navApply = () => {
    if (!navSmall()) navOpenSmall = false;
    const min = navPick || (navSmall() && !navOpenSmall);
    document.documentElement.classList.toggle('nav-min', min);
    const t = $('#navToggle');
    if (t) t.title = min ? 'Show the names' : 'Hide the names (icons only)';
    // icons only: hovering an icon tells you its name
    $$('#nav button[data-page]').forEach((b) => { b.title = min ? b.querySelector('.nl')?.textContent || '' : ''; });
    navCue();
  };
  function applyNavMin(min) {
    navPick = !!min;
    try { localStorage.setItem('navMin', min ? '1' : ''); } catch {}
    navApply();
  }
  navApply();
  addEventListener('resize', navApply);
  $('#nav')?.addEventListener('scroll', navCue, { passive: true });
  const toggleNav = () => {
    const min = !document.documentElement.classList.contains('nav-min');
    if (!min && !navPick && navSmall()) { navOpenSmall = true; navApply(); return; } // names for now, not saved
    if (min && navOpenSmall) { navOpenSmall = false; navApply(); return; }
    applyNavMin(min);
    cp.setSettings({ navMin: min }).then((s) => (state.settings = s)).catch(() => {});
  };
  $('#navToggle')?.addEventListener('click', toggleNav);
  $('#navToggle')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleNav(); } });

  (async () => {
    state.settings = await cp.getSettings();
    applyNavMin(!!state.settings.navMin);
    if (cp.updateInfo) {
      cp.onUpdate((u) => showUpdate(u));
      cp.updateInfo().then((u) => showUpdate(u || null)).catch(() => {});
      // just updated? say how it went (once)
      cp.updateDone?.().then((d) => {
        if (d?.result === 'ok') toast(`SysPulse is updated to ${d.version} <button class="btn ov-undo" data-upd-hist>See what changed</button>`, 9000);
        else if (d) toast(`The update didn't finish — you still have ${d.version}. Try again, or download it from GitHub.`, 14000);
      }).catch(() => {});
    }
    if (!new URLSearchParams(location.search).get('font')) window.cpApplyFont(state.settings.font);
    await window.cpFontReady();
    window.Charts.recolor();
    showAppColor(state.settings.appColor); // (normally the same as the first frame: theme-boot.js)
    if (state.settings.accent && !new URLSearchParams(location.search).get('accent')) window.cpApplyAccent(state.settings.accent);
    if (PANEL) {
      document.body.classList.add('panel-mode');
      state.page = 'overlay';
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('.hk-btn.capturing')) cp.closePanel(); });
    }
    state.history = await cp.history();
    state.rec = await cp.recState();
    await refreshStatus();
    drawRec();
    render();
    // the sensors take a few seconds to report everything: look every second until all is known, then every 15 s.
    // The page is drawn again only when something it shows has changed.
    const seen = () => {
      const s = state.status || {};
      return state.page === 'setup' ? JSON.stringify([s.wait, s.admin, s.lhm, s.cpuTemp, s.boardFans, s.fps, s.hotkeys]) : ['dashboard', 'temps', 'fans'].includes(state.page) ? setupBanner() : '';
    };
    const look = async () => {
      const page = state.page, was = seen();
      await refreshStatus().catch(() => {});
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && document.activeElement.type !== 'checkbox';
      if (page === state.page && seen() !== was && !typing && !state.dragTile && !state.dragCard && !state.dragRow) render();
      setTimeout(look, Object.values(state.status?.wait || {}).some(Boolean) ? 1000 : 15000);
    };
    setTimeout(look, 1000);
  })();
})();
