// Fake data, ONLY used when the page is opened in a normal browser (for design checks).
// Inside the real app, window.cp comes from preload.js and this file does nothing.
(function () {
  if (window.cp) return;
  const listeners = { sample: [], rec: [], settings: [] };
  const t0 = Date.now();
  const updProg = [];
  const MOCK_PHONE_URL = 'https://192.168.1.20:5297/#p=' + 'demo-code-'.repeat(2) + '&c=' + '0123456789abcdef'.repeat(4);
  const MOCK_IPHONE_URL = 'http://192.168.1.20:5317/#i=' + 'demo-code-'.repeat(2);
  const MOCK_PHONE = { iphone: { on: false, url: null }, on: false, url: null, until: null, network: true, apk: true, phones: [{ id: 'a', name: 'Xiaomi 15', since: Date.now() - 864e5, seen: Date.now() - 36e5 }] };
  const MOCK_UPDATE = {
    ok: true, current: '0.1.1', latest: '0.2.0', checkedAt: Date.now(), url: 'https://github.com/nikolaosarvelakis/SysPulse/releases/tag/v0.2.0',
    quick: { size: 431000, files: [], needTools: false },
    releases: [
      { version: '0.2.0', name: 'SysPulse 0.2.0', date: new Date(Date.now() - 864e5).toISOString(), url: 'https://github.com/nikolaosarvelakis/SysPulse/releases/tag/v0.2.0',
        notes: "## What's new\n- **Automatic recording**: a session starts when a game opens and stops when it closes (Setup, off by default).\n- **Stutters**: every session counts the frames slower than 50 ms and shows when they happened.\n- Fixed: the overlay sometimes stayed behind a game after Alt+Tab.\n\n---\nDownload SysPulse-portable.zip below." },
      { version: '0.1.2', name: 'SysPulse 0.1.2', date: new Date(Date.now() - 3 * 864e5).toISOString(), url: 'https://github.com/nikolaosarvelakis/SysPulse/releases/tag/v0.1.2',
        notes: "## What's new\n- Sessions open faster.\n- Fixed: the battery chart on some laptops showed 101%.\n\n---\nDownload SysPulse-portable.zip below." },
    ],
    history: [
      { version: '0.1.1', name: 'SysPulse 0.1.1', date: new Date(Date.now() - 6 * 864e5).toISOString(), url: 'https://github.com/nikolaosarvelakis/SysPulse/releases/tag/v0.1.1',
        notes: "## What's new\n- **Fans**: a drawing of your PC case with every fan in its place.\n- Drives show how much data was written.\n\n---\nDownload SysPulse-portable.zip below." },
      { version: '0.1.0', name: 'SysPulse 0.1.0', date: new Date(Date.now() - 9 * 864e5).toISOString(), url: 'https://github.com/nikolaosarvelakis/SysPulse/releases/tag/v0.1.0',
        notes: "## What's new\n- First version: live readings, FPS, overlay and sessions.\n\n---\nDownload SysPulse-portable.zip below." },
    ],
  };
  // (each version's size, like the real releases: the quick update and the full zip)
  window.MOCK_UPDATE = MOCK_UPDATE; // (screenshot scripts set the version shown)
  [...MOCK_UPDATE.releases, ...MOCK_UPDATE.history].forEach((r, i) => Object.assign(r, { upd: 577000 - i * 9000, zip: 107800000 }));
  let k = 0;
  const fans = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ key: '/lpc/nct6797d/0/fan/' + i, name: 'Fan #' + (i + 1), base: [0, 2000, 700, 680, 0, 0, 0][i] }));
  function sample(t, i) {
    const load = 55 + 30 * Math.sin(i / 40) + Math.random() * 6;
    const ct = 52 + 18 * Math.sin(i / 60) + Math.random() * 2;
    const gt = 58 + 12 * Math.sin(i / 80 + 1) + Math.random();
    const fps = Math.round(128 + 20 * Math.sin(i / 25) - Math.random() * 10);
    const pct = Math.round(Math.min(100, Math.max(25, (ct - 40) * 2.2 + 25)));
    return {
      t, fg: 1,
      cpu: { name: 'AMD Ryzen 7 5800XT 8-Core Processor', temp: Math.round(ct * 10) / 10, load: Math.round(load), power: Math.round(70 + load / 2), clock: 4650 },
      gpu: { name: 'NVIDIA GeForce RTX 5070', temp: Math.round(gt), hotspot: null /* RTX 50: no hot spot sensor */, memTemp: Math.round(gt + 4), load: Math.round(90 + Math.random() * 8), power: 210, clock: 2790,
        vramUsed: 7800, vramTotal: 12227, fans: [{ key: '/gpu/fan/0', name: 'GPU Fan 1', rpm: Math.round(gt * 22), pct: Math.round(gt - 10) }] },
      ram: { load: 52, used: 16.6, total: 31.9, temp: Math.round((38 + ct / 12) * 10) / 10 },
      board: { name: 'MSI MPG X570 GAMING PRO CARBON WIFI', temps: [{ name: 'CPU', v: Math.round(ct) }, { name: 'System', v: 36 }, { name: 'VRM MOS', v: 48 }, { name: 'PCH', v: 55 }],
        fans: fans.map((f) => ({ key: f.key, name: f.name, rpm: Math.round(f.base * (0.6 + pct / 150)), pct, mode: 'Default' })) },
      fps: { app: 'Battlefield 6', pid: 1, fps, low1: fps - 32, frametime: Math.round(100000 / fps) / 100, maxFrametime: Math.round(100000 / (fps - 40)) / 100,
        latency: Math.round((100000 / fps / 100) * 1.9 * 10 + 45) / 10, pcl: Math.round((100000 / fps / 100) * 2.8 * 10 + 95) / 10,
        ...(() => { const gb = Math.round(80 + Math.random() * 19), cb = Math.round(45 + Math.random() * 25); return { gpuBusy: gb, cpuBusy: cb, bound: gb >= 85 ? 'gpu' : cb >= 85 ? 'cpu' : 'limit' }; })() },
      rec: { active: false },
      // demo laptop: an SSD that doesn't share its health (like the ASUS laptop test)
      hdUsed: { d0: 46.5 },
      drives: /laptop/.test(location.search) ? [{ key: '/nvme/0', name: 'Micron 2400 MTFDKBA512QFM', smart: false, temp: null, health: null, writtenGB: null, readGB: null, used: 83, read: 0.1, write: Math.round(Math.max(0, Math.sin(k / 9) * 25) * 10) / 10 }] : [
        { key: '/nvme/0', name: 'Samsung SSD 990 PRO 2TB', temp: Math.round(ct * 0.55 + 14), warnTemp: 81, critTemp: 84, health: 99, writtenGB: 41230, readGB: 52310, used: 61, read: Math.round(Math.max(0, Math.sin(k / 7) * 900) * 10) / 10, write: Math.round(Math.max(0, Math.sin(k / 11) * 120) * 10) / 10 },
        { key: '/nvme/1', name: 'INTEL SSDPEKNW010T8', temp: 36, health: 91, writtenGB: 18800, readGB: 22000, used: 74, read: 0, write: 0 },
      ],
      // demo laptop: 4 min on battery (going down), then 4 min charging (going up), again and again
      battery: /laptop/.test(location.search) ? { ac: i % 480 >= 240, charging: i % 480 >= 240, pct: i % 480 < 240 ? 80 - Math.floor((i % 480) / 12) : 61 + Math.floor((i % 480 - 240) / 12),
        secLeft: 5400, rate: i % 480 >= 240 ? 18.5 : -64.2, designWh: 90, fullWh: 78.4, health: 87, cycles: 213, name: 'Demo battery', since: { mode: 'battery', t: t0 - 40 * 60000, pct: 95, fromAppStart: false } } : null,
      pump: { key: '/lpc/nct6797d/0/fan/1', rpm: 2096 },
      power: { total: Math.round(70 + load / 2) + 210, rest: 68, system: Math.round(70 + load / 2) + 210 + 68 },
    };
  }
  const history = [];
  for (let i = 300; i > 0; i--) history.push(sample(t0 - i * 1000, k++));
  setInterval(() => {
    const s = sample(Date.now(), k++);
    history.push(s);
    listeners.sample.forEach((f) => f(s));
  }, 1000);

  // a fake recorded session
  const rows = [];
  for (let i = 0; i < 1800; i++) {
    const s = sample(0, i);
    rows.push({ t: i, ct: s.cpu.temp, cl: s.cpu.load, cp: s.cpu.power, cc: 4650, gt: s.gpu.temp, gh: s.gpu.hotspot, gl: s.gpu.load, gp: 210, gc: 2790, rl: 52, vr: 7800, tp: s.power.total, sp: s.power.system,
      fps: s.fps.fps, low: s.fps.low1, ft: s.fps.frametime, fm: s.fps.maxFrametime, app: 'Battlefield 6',
      lat: Math.round((s.fps.frametime * 1.9 + 4 + Math.random() * 2) * 10) / 10, pcl: Math.round((s.fps.frametime * 2.8 + 9 + Math.random() * 3) * 10) / 10,
      gb: s.fps.gpuBusy, cb: s.fps.cpuBusy, bn: s.fps.bound,
      dt: s.drives.map((d) => d.temp), dr: s.drives[0].read, dw: s.drives[0].write,
      ...(s.battery ? { bp: s.battery.pct, ba: s.battery.ac ? 1 : 0, bw: s.battery.rate } : {}),
      rpm: [...s.board.fans.map((f) => f.rpm), s.gpu.fans[0].rpm], pct: [...s.board.fans.map((f) => f.pct), s.gpu.fans[0].pct] });
  }
  // a pause menu (pointer showing, high FPS), a loading screen and an Alt+Tab
  rows.forEach((r) => { r.cur = 0; r.id = 0; });
  for (let i = 1100; i < 1190; i++) Object.assign(rows[i], { id: i - 1100, fps: 88 + (i % 6), low: 74 }); // (a cutscene: nothing touched)
  for (let i = 300; i < 360; i++) Object.assign(rows[i], { cur: 1, fps: 236 + (i % 5), low: 200, gl: 38 });
  for (let i = 900; i < 940; i++) Object.assign(rows[i], { fps: 9 + (i % 4), low: 4, gl: 8, dr: 420 });
  for (let i = 1400; i < 1430; i++) Object.assign(rows[i], { fg: 0, cur: 1 });
  const menusOnce = () => { if (window.Menus && !session.summary.pauses) { session.summary.pauses = Menus.detect(rows); Object.assign(session.summary, Menus.summary(rows, null, null, { ...session.summary })); } };
  const curve = (i, src) => {
    const bins = {};
    rows.forEach((r) => { const b = Math.round((src === 'gpu' ? r.gt : r.ct) / 2) * 2; (bins[b] = bins[b] || []).push(r.pct[i]); });
    return Object.keys(bins).map(Number).sort((a, b) => a - b).map((b) => ({ temp: b, pct: Math.round(bins[b].reduce((a, c) => a + c, 0) / bins[b].length) }));
  };
  const sfans = [...fans.map((f) => ({ key: f.key, name: f.name, source: 'board' })), { key: '/gpu/fan/0', name: 'GPU Fan 1', source: 'gpu' }];
  const session = {
    id: 'demo', name: 'Battlefield 6 · 28 Nov, 21:30', startedAt: t0 - 7200e3, endedAt: t0 - 5400e3, live: false,
    hardware: { cpu: 'AMD Ryzen 7 5800XT 8-Core Processor', gpu: 'NVIDIA GeForce RTX 5070' }, fans: sfans,
    drives: [{ key: '/nvme/0', name: 'Samsung SSD 990 PRO 2TB' }, { key: '/nvme/1', name: 'INTEL SSDPEKNW010T8' }],
    bios: sfans.map((f) => ({ mode: f.source === 'board' ? 'Default' : null, pctAtStart: 30, rpmAtStart: 800 })),
    samples: rows,
    summary: { duration: 1799, game: 'Battlefield 6', avgFps: 127, low1: 88, low01: 71, frames: 228000, fps: { min: 96, max: 148, avg: 127 },
      cpuTemp: { avg: 52, max: 71.6, min: 34 }, gpuTemp: { avg: 58, max: 70, min: 46 }, cpuLoad: { avg: 56 }, gpuLoad: { avg: 94 },
      curves: sfans.map((f, i) => ({ key: f.key, name: f.name, source: f.source, driver: f.source === 'gpu' ? 'GPU temp' : 'CPU temp', points: curve(i, f.source), rpm: { avg: 1000, max: 1500, min: 600 } })) },
  };
  // demo graphics settings (real Fortnite values read on the developer PC) + a drawn "screenshot"
  const demoItems = [['Resolution', '2560 x 1440'], ['Display mode', 'Fullscreen'], ['Frame rate limit', '240 FPS'], ['3D resolution', '100%'], ['Anti-aliasing / upscaling', 'DLSS'],
    ['Frame generation', 'Off'], ['DLSS quality', 'Performance'], ['Ray tracing', 'Off'], ['Graphics API', 'DirectX 12'], ['View distance', 'Epic'], ['Shadows', 'High'],
    ['Global illumination', 'Medium'], ['Reflections', 'Medium'], ['Textures', 'High'], ['Effects', 'High']].map(([k, v]) => ({ k, v }));
  const demoGames = { [session.summary.game]: { app: session.summary.game, game: 'Fortnite', items: demoItems,
    raw: [['Fullscreen Mode', '0'], ['Motion Blur', 'Off'], ['Fort Anti Aliasing Method', 'DLSS'], ['Enable DLSS Frame Generation', 'Off'], ['Temporal Super Resolution Quality', 'Recommended'],
      ['DLSS Quality', '2'], ['Use Nanite', 'Off'], ['Ray Tracing', 'Off'], ['Frontend Frame Rate Limit', '120'], ['Display Gamma', '2.2'], ['Use V Sync', 'Off'], ['Use Dynamic Resolution', 'Off'],
      ['Resolution Size X', '2560'], ['Resolution Size Y', '1440'], ['Frame Rate Limit', '240'], ['Use HDR Display Output', 'Off'], ['View Distance Quality', '3'], ['Anti Aliasing Quality', '3'],
      ['Shadow Quality', '2'], ['Global Illumination Quality', '1'], ['Reflection Quality', '1'], ['Post Process Quality', '1'], ['Texture Quality', '2'], ['Effects Quality', '2'], ['Foliage Quality', '2'],
      ['Shading Quality', '2'], ['Landscape Quality', '2'], ['Preferred RHI', 'dx12'], ['Preferred Feature Level', 'sm6']].map(([k, v]) => ({ k, v })), measured: [{ k: 'Graphics API (measured)', v: 'DirectX 11 / 12' }] } };
  const demoAuto = { quality: ['High', 'Medium'], upscaling: 'DLSS Performance', rt: 'Off', fg: 'Off', res: '2560 x 1440' };
  const demoTags = {};
  const demoShots = ['demo.png'];
  const demoShotUrl = () => {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 640, 360); gr.addColorStop(0, '#1d2b45'); gr.addColorStop(1, '#0b0f18');
    g.fillStyle = gr; g.fillRect(0, 0, 640, 360);
    g.fillStyle = '#fff'; g.font = 'bold 26px Bahnschrift, sans-serif'; g.fillText('VIDEO SETTINGS', 36, 56);
    g.font = '17px Bahnschrift, sans-serif';
    demoItems.slice(0, 9).forEach((x, i) => { g.fillStyle = '#9aa4b8'; g.fillText(x.k, 36, 100 + i * 27); g.fillStyle = '#fff'; g.fillText(x.v, 330, 100 + i * 27); });
    return c.toDataURL('image/png');
  };
  let settings = { overlay: { visible: true, position: 'top-right', opacity: 0.8, scale: 1, items: [{ id: 'fps', c: 3, r: 0 }, { id: 'cpuTemp', c: 2, r: 0 }, { id: 'gpuTemp', c: 3, r: 1 }, { id: 'cpuLoad', c: 1, r: 0 }, { id: 'gpuLoad', c: 2, r: 1 }, { id: 'latency', c: 1, r: 1 }, { id: 'pcLatency', c: 1, r: 2 }, { id: 'rec', c: 3, r: 2 }] }, splash: true, fanNames: {}, caseFans: { '/lpc/nct6797d/0/fan/2': { front: 3 }, '/lpc/nct6797d/0/fan/3': { rear: 1 }, '/lpc/nct6797d/0/fan/1': { top: 2 } } };
  const merge = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) a[k] = merge({ ...(a[k] || {}) }, b[k]); else a[k] = b[k]; } return a; };
  let rec = { active: false };
  window.cp = {
    onSample: (f) => listeners.sample.push(f),
    onRec: (f) => listeners.rec.push(f),
    onSettings: (f) => listeners.settings.push(f),
    onStatic: () => {},
    // ?mock=admin: running as administrator · ?mock=laptop: an ASUS gaming laptop (two graphics cards, no fan readings)
    status: async () => /laptop/.test(location.search) ? ({ lhm: true, admin: true, cpuTemp: true, boardFans: false, fps: { running: true, error: null }, hotkeys: { record: 'ok', overlay: 'ok' },
      static: { laptop: true, pcMaker: 'ASUSTeK COMPUTER INC.', pcModel: 'ASUS TUF Gaming F15 FX507ZV4', gpu: 'Intel(R) UHD Graphics, NVIDIA GeForce RTX 4060 Laptop GPU', drives: ['nvme'], ramMTs: 4800, ramType: 'DDR5', ramSticks: 2 },
      dataDir: 'C:\\Users\\you\\AppData\\Roaming\\SysPulse' })
    : ({ lhm: true, admin: /admin/.test(location.search), cpuTemp: true, boardFans: true, fps: /admin/.test(location.search) ? { running: true, error: null } : { running: false, error: 'needs-admin' }, hotkeys: { record: 'ok', overlay: 'ok' }, static: { gpu: 'NVIDIA GeForce RTX 5070', cpu: 'AMD Ryzen 7 5800XT 8-Core Processor', board: 'Micro-Star International Co., Ltd. MPG X570 GAMING PRO CARBON WIFI (MS-7B93)', bios: '1.J0', biosDate: '2024-03-12', ramMTs: 3200, ramRatedMTs: 3200, ramType: 'DDR4', ramSticks: 2, drives: ['nvme', 'hdd', 'nvme'], hardDisks: [{ n: 0, name: 'SAMSUNG HD103SI', gb: 1000 }] }, dataDir: 'C:\\Users\\you\\AppData\\Roaming\\syspulse' }),
    history: async () => history,
    specs: async () => Object.assign({ displays: [{ label: 'Odyssey G61SH', width: 2560, height: 1440, hz: 240, primary: true }, { label: '24G4HRE', width: 1920, height: 1080, hz: 200, primary: false }] }, {"os":{"name":"Microsoft Windows 11 Pro","version":"26H2","build":"26300.9974","installed":"2024-10-27"},"cpu":{"name":"AMD Ryzen 7 5800XT 8-Core Processor","cores":8,"threads":16,"baseMHz":3801,"l2KB":4096,"l3KB":32768,"socket":"AM4"},"gpus":[{"name":"NVIDIA GeForce RTX 5070","vramGB":11.9,"driver":"32.0.16.2140","driverDate":"2026-11-21","resolution":"1920 x 1080","refreshHz":200}],"ram":{"totalGB":16,"type":"DDR4","modules":[{"slot":"DIMM 1","sizeGB":8,"speed":3200,"configured":3200,"maker":"Unknown","part":"CMW16GX4M2C3200C16"},{"slot":"DIMM 1","sizeGB":8,"speed":3200,"configured":3200,"maker":"Unknown","part":"CMW16GX4M2C3200C16"}]},"board":{"maker":"Micro-Star International Co., Ltd.","model":"MPG X570 GAMING PRO CARBON WIFI (MS-7B93)","version":"1.0","bios":"1.Q2","biosVendor":"American Megatrends International, LLC.","biosDate":"2026-07-27"},"drives":[{"driver":"Standard NVM Express Controller","driverBy":"Microsoft","driverVersion":"10.0.26100.9974","driverDate":"2006-06-21","name":"Samsung SSD 990 PRO 2TB","sizeGB":1863,"type":"SSD","bus":"NVMe","firmware":"8B2QJXD7"},{"driver":"Standard SATA AHCI Controller","driverBy":"Microsoft","driverVersion":"10.0.26100.9974","driverDate":"2006-06-21","name":"SAMSUNG HD103SI","sizeGB":931.5,"type":null,"bus":"SATA","firmware":"1AG01118"},{"driver":"Standard NVM Express Controller","driverBy":"Microsoft","driverVersion":"10.0.26100.9974","driverDate":"2006-06-21","name":"INTEL SSDPEKNW010T8","sizeGB":953.9,"type":"SSD","bus":"NVMe","firmware":"002C"}],"monitors":[{"name":"24G4HRE","maker":"AOC","year":2025},{"name":"Odyssey G61SH","maker":"SAM","year":2245}],"network":[{"name":"Intel(R) Wi-Fi 6 AX200 160MHz","speedMbps":522},{"name":"Intel(R) I211 Gigabit Network Connection","speedMbps":null},{"name":"Bluetooth Device (Personal Area Network)","speedMbps":3}]}),
    fanCurves: async () => { const o = {}; fans.forEach((f, i) => (o[f.key] = [36, 40, 44, 48, 52, 56, 60, 64, 68].map((t) => ({ temp: t, pct: Math.min(100, Math.round(25 + Math.max(0, t - 40) * (2 + i * 0.4))) })))); o['/gpu/fan/0'] = [40, 46, 52, 58, 64].map((t) => ({ temp: t, pct: Math.max(0, (t - 44) * 3) })); return o; },
    recState: async () => rec,
    recToggle: async () => {
      rec = rec.active ? { active: false, saved: { id: 'demo', name: session.name } } : { active: true, startedAt: Date.now() };
      listeners.rec.forEach((f) => f(rec));
      return rec;
    },
    // demo sessions for the "Latest first" / "By game" lists and the Graphics category
    listSessions: async () => {
      menusOnce();
      const t = (h) => session.startedAt - h * 3600e3;
      // demo bottleneck shares (GPU, CPU, limit, faster than screen, why); d4 = older session
      // (+ for the Bottleneck page: the card's ms per frame, the processor's FPS where it was the limit, the FPS at a limit)
      const B = { demo: [78, 0, 22, 0, null, 6.9, null, null], d2: [95, 3, 2, 0, null, 10.4, 116, null], d3: [88, 4, 8, 0, null, 5.2, null, null],
        d5: [20, 12, 18, 50, 'faster than your 240 Hz screen', 3.1, 214, null], rl: [0, 1, 99, 0, 'V-Sync 240 Hz', 1.76, null, 239], rdr: [95, 5, 0, 0, null, 10.56, 114, null] };
      const S = (id, name, game, h, fps, low, tags, shots = 0) => ({ id, name, startedAt: t(h), size: 182296, game, tags, shots,
        summary: { ...session.summary, ...(id === 'demo' ? {} : { pauses: undefined, play: undefined, scenes: undefined, playScenes: undefined, playBoth: undefined }), avgFps: fps, low1: low, bottleneck: B[id] ? { gpu: B[id][0], cpu: B[id][1], limit: B[id][2], fast: B[id][3], why: B[id][4] || null,
          gpuMs: B[id][5], cpuFps: B[id][6], limitFps: B[id][7], seconds: id === 'rl' ? 4000 : 1500, v: 3 } : undefined } });
      return [
        S('demo', session.name, 'Fortnite', 0, session.summary.avgFps, session.summary.low1, { ...demoAuto, ...demoTags }, demoShots.length),
        S('d2', 'GTA V Enhanced · 29 Nov, 22:10', 'GTA V Enhanced', 20, 96, 71, { quality: ['Ultra', 'Very High'], upscaling: 'DLSS Quality', rt: 'On', fg: 'On', res: '2560 x 1440' }),
        S('d3', 'Fortnite · 29 Nov, 18:02', 'Fortnite', 26, 212, 158, { quality: ['Epic', 'High'], upscaling: 'DLSS Quality', rt: 'Off', fg: 'Off', res: '2560 x 1440' }, 2),
        S('d4', 'Red Dead Redemption 2 · 28 Nov, 21:40', 'Red Dead Redemption 2', 50, 88, 64, { quality: ['Ultra', 'High'], upscaling: 'DLSS Quality', res: '2560 x 1440' }),
        S('d5', 'Fortnite · 27 Nov, 20:15', 'Fortnite', 75, 245, 181, { quality: ['Medium'], upscaling: 'DLSS Performance', rt: 'Off', fg: 'Off', res: '2560 x 1440' }),
        S('d6', 'Fortnite · 25 Nov, 19:40', 'Fortnite', 120, 231, 170, { quality: ['High'], upscaling: 'DLSS Balanced', rt: 'Off', fg: 'Off', res: '2560 x 1440' }),
        S('d7', 'Fortnite · 22 Nov, 21:05', 'Fortnite', 190, 198, 140, { quality: ['Epic'], upscaling: 'DLSS Quality', rt: 'Off', fg: 'Off', res: '2560 x 1440' }),
        S('rl', 'Rocket League · 21 Nov, 22:40', 'Rocket League', 215, 226, 150, { res: '2560 x 1440' }),
        S('rdr', 'Red Dead Redemption 2 · 20 Nov, 21:00', 'Red Dead Redemption 2', 240, 96, 70, { quality: ['Ultra', 'High'], upscaling: 'DLSS Quality', res: '2560 x 1440' }),
      ];
    },
    exportCard: async (o) => 'C:\\Users\\you\\Documents\\' + (o.name || 'card') + (o.type === 'pdf' ? '.pdf' : '.png'),
    showFile: async () => {},
    copyCard: async () => true,
    wrapCopy: async (png) => { window.mockPng = png; return true; },
    // other demo sessions: the same one on higher settings (fewer FPS, hotter, more power)
    getSession: async (id) => (menusOnce(), id !== 'demo') ? { ...session, id, name: 'Fortnite · 29 Nov, 18:02', startedAt: session.startedAt - 26 * 3600e3, size: 170000, gameName: 'Fortnite',
      autoTags: { quality: ['Epic', 'High'], upscaling: 'DLSS Quality', rt: 'On', fg: 'Off', res: '2560 x 1440' }, tags: {}, shots: [], games: demoGames, changes: [],
      summary: { ...session.summary, pauses: undefined, play: undefined, scenes: undefined, playScenes: undefined, playBoth: undefined, avgFps: 96, low1: 64, low01: 51, duration: 1500 },
      samples: rows.slice(0, 1500).map((r) => ({ ...r, fps: Math.round(r.fps * 0.76), low: Math.round(r.low * 0.73), ft: r.ft / 0.76, gt: r.gt + 6, gh: r.gh + 7, ct: r.ct - 2, gp: 248, sp: r.sp + 34, tp: r.tp + 38, vr: 9900,
        lat: r.lat * 1.25, pcl: r.pcl * 1.3, gb: Math.min(99, r.gb + 8), cb: r.cb - 12, bn: 'gpu' })) }
    : ({ ...session, size: 182296,
      sinceLast: { name: 'Fortnite · 29 Nov, 18:02', startedAt: session.startedAt - 26 * 3600e3, game: 'Fortnite', diffs: [{ k: 'V-Sync', from: 'On', to: 'Off' }, { k: 'RT reflections', from: 'Very High', to: 'Ultra' }] },
      changes: [{ t: 610, game: 'Fortnite', diffs: [{ k: 'Shadows', from: 'High', to: 'Epic' }, { k: 'DLSS quality', from: 'Performance', to: 'Quality' }] },
        { t: 1320, game: 'Fortnite', diffs: [{ k: 'Ray tracing', from: 'Off', to: 'On' }, { k: 'RT Shadows Quality', from: '3', to: '2' }] },
        { t: 1500, game: 'Fortnite', diffs: [{ k: 'Shadow Split Z End', from: '0.89', to: '0.9' }] }], gameName: 'Fortnite', autoTags: demoAuto, tags: { ...demoTags }, shots: [...demoShots], games: demoGames }),
    displays: async () => [{ id: '101', n: 1, label: '24G4HRE', primary: false, internal: false, res: '1920 x 1080', hz: 200 }, { id: '102', n: 2, label: 'Odyssey G61SH', primary: true, internal: false, res: '2560 x 1440', hz: 240 }],
    setSessionTags: async (_id, p) => { Object.assign(demoTags, p); for (const k in demoTags) if (demoTags[k] == null) delete demoTags[k]; return { ...demoAuto, ...demoTags }; },
    addSessionShots: async () => { demoShots.push('demo.png'); return [...demoShots]; },
    sessionShot: async () => demoShotUrl(),
    deleteSessionShot: async (_id, n) => { demoShots.splice(demoShots.indexOf(n), 1); return [...demoShots]; },
    deleteSession: async () => true,
    restoreSession: async () => true,
    renameSession: async (_id, n) => { session.name = n; return true; },
    openSessionsFolder: async () => {},
    getSettings: async () => ({ ...settings, appColor: localStorage.getItem('coolpulse:app') || 'standard' }),
    setSettings: async (p) => { settings = merge({ ...settings }, p); return settings; },
    overlaySize: () => {},
    openExternal: async () => {},
    restartAsAdmin: async () => false,
    // a pretend "new version on GitHub" (for screenshots of the update window)
    updateInfo: async () => MOCK_UPDATE,
    checkUpdate: async () => ({ ...MOCK_UPDATE, checkedAt: Date.now() }),
    // (pretend: 0 → 64% downloaded, then stop there, so a screenshot shows the bar)
    installUpdate: () => new Promise(() => { [0, 18, 41, 64].forEach((pct, i) => setTimeout(() => updProg.forEach((f) => f({ stage: 'download', pct })), i * 120)); }),
    onUpdateProgress: (f) => { updProg.push(f); return () => updProg.splice(updProg.indexOf(f), 1); },
    updateDone: async () => null,
    onUpdate: () => {},
    goBackground: async () => {},
    hotkeyStatus: async () => ({ record: 'ok', overlay: 'taken' }),
    pauseHotkeys: async () => {},
    hotkeyStatus: async () => ({ record: 'ok', overlay: 'taken' }),
    pauseHotkeys: async () => {},
    createShortcut: async () => true,
    // demo: ~6.5 hours — on battery 100 → 30 %, charging to 80 %, plugged in (full), on battery again… up to now
    batteryHistory: async () => {
      const h = [];
      const plan = [['b', 130, 100, 30], ['c', 45, 30, 80], ['f', 35, 80, 80], ['b', 95, 80, 41], ['c', 60, 41, 95], ['b', 25, 95, 82]]; // [state, minutes, from %, to %]
      // (the saved history ends where the demo seconds the window already has start, so the line doesn't jump)
      const cur = history.length ? history[0].battery : null, end = history.length ? history[0].t : Date.now();
      // (same state too: charging now = the history ends with a few minutes of charging up to it)
      if (cur && !cur.charging) plan[plan.length - 1][3] = cur.pct + 1;
      else if (cur) { plan[plan.length - 1][3] = cur.pct - 4; plan.push(['c', 6, cur.pct - 4, cur.pct - 1]); }
      let t = end - plan.reduce((a, p) => a + p[1], 0) * 60000;
      for (const [s, min, a, b] of plan) {
        for (let m = 0; m < min; m++) { h.push([t, Math.round(a + ((b - a) * m) / Math.max(1, min - 1)), s]); t += 60000; }
      }
      return h;
    },
    // demo: 5 weeks of days, some with sleep; today up to now
    screenTime: async (from, to) => {
      const days = {}, H = 3600e3, d0 = new Date(); d0.setHours(0, 0, 0, 0);
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const plans = [[[9.2, 10.3, 'o'], [10.3, 13.1, 'z'], [13.1, 15.6, 'o'], [17, 24, 'o']], [[0, 1.2, 'o'], [10.6, 13.5, 'o'], [13.5, 14.8, 'z'], [14.8, 17.3, 'o'], [20.2, 22.7, 'o']], [[10, 14.5, 'o'], [14.5, 15.7, 'z'], [17, 20.8, 'o']],
        [[8.5, 12, 'o'], [12, 14, 'z'], [14, 17.3, 'o']], [[18.1, 21.1, 'o']], [[9, 13, 'o'], [13, 15.3, 'z'], [19, 21.4, 'o']], [[16, 18.2, 'o'], [18.2, 18.9, 'z'], [18.9, 21, 'o']]];
      for (let i = 0; i < 35; i++) {
        const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - i), k = key(d), t = d.getTime(), shift = i > 6 ? (i % 5) / 4 : 0;
        if (k < from || k > to) continue;
        days[k] = plans[i % 7].map(([a, b, s]) => [t + a * H, Math.min(i ? t + 24 * H : Date.now(), t + (b - (b - a > 1.5 ? shift : 0)) * H), s]).filter((x) => x[1] > x[0]);
      }
      return { first: key(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - 34)), days };
    },
    appTime: async () => { const H = 3600e3, days = {}, d0 = new Date(); for (let i = 0; i < 35; i++) { const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - i), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; days[k] = [['Battlefield 6', 2.4, 1], ['Google Chrome', 1.7, 0], ['Rocket League', 0.9, 1], ['Discord', 0.6, 0], ['Visual Studio Code', 0.5, 0], ['Spotify', 0.3, 0], ['Steam', 0.2, 0], ['File Explorer', 0.12, 0], ['Desktop', 0.1, 0], ['SysPulse', 0.08, 0]].filter((_, j) => (i + j) % 4 !== 3).map(([n, h, g], j) => [n, h * H * (1 + ((i * 7 + j * 3) % 5 - 2) / 8), g]); } return { since: d0.getTime() - 34 * 864e5, days }; },
    // demo for the Wrapped: made-up sessions of three months, over the demo days above
    wrapData: async () => {
      const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, st = await window.cp.screenTime('0', '9'), ap = await window.cp.appTime(), days = {}, log = {}, now = Date.now();
      for (const k in st.days) { days[k] = { on: Math.round(st.days[k].reduce((a, x) => a + (x[2] === 'o' ? x[1] - x[0] : 0), 0) / 60000), a: (ap.days[k] || []).map(([n, ms, g]) => [n, Math.round(ms / 60000), g]) }; log[k] = { look: { 'standard|ember': 190, ...(k.endsWith('5') ? { 'black|purple': 120 } : {}) } }; }
      const G = [['Battlefield 6', 141, '2560 x 1440'], ['Rocket League', 236, '2560 x 1440'], ['Battlefield 6', 134, '3840 x 2160'], ['Red Dead Redemption 2', 98, '2560 x 1440'], ['Rocket League', 231, '1920 x 1080']];
      const sessions = Array.from({ length: 26 }, (_, i) => { const [game, fps, res] = G[i % 5], v = (i * 7) % 11; return { id: 'm' + i, game, at: now - (i * 3.3 + 0.2) * 864e5, secs: 1500 + v * 320, fps: { avg: fps + v - 5, max: fps + 40 + v * 3 }, ct: [58 + v / 2, 66 + v], gt: [61 + v / 3, 65 + v / 1.5], tags: { res, upscaling: i % 3 ? 'DLSS Quality' : 'Off', fg: 'Off' }, bn: { gpu: 60 + v * 2, cpu: 9, limit: 14 } }; });
      return { sessions, screen: { first: st.first, since: ap.since, days, old: {} }, log: { since: ap.since, days: log }, peaks: {}, unit: 'C', saved: window.mockWraps || [] };
    },
    wrapKeep: async (w) => (window.mockWraps = [w, ...(window.mockWraps || []).filter((x) => x.id !== w.id)]),
    wrapDrop: async (id) => (window.mockWraps = (window.mockWraps || []).filter((x) => x.id !== id)),
    widgetData: async () => ({ day: new Date().toISOString().slice(0, 10), week: [252, 418, 310, 505, 366, 441, 334], avg: 375, apps: { day: [['Battlefield 6', 142, 1], ['Google Chrome', 96, 0], ['Discord', 41, 0], ['Visual Studio Code', 28, 0]], week: [['Battlefield 6', 534, 1], ['Google Chrome', 435, 0], ['Rocket League', 210, 1], ['Discord', 138, 0]] }, cpu: { avg: 59, lo: 34, hi: 81 }, gpu: { avg: 62, lo: 31, hi: 76 }, unit: 'C' }),
    widgetReset: async (dir) => { settings.deskWidget = { ...settings.deskWidget, pos: null, x: null, y: null, dir }; return settings; },
    batteryLog: async () => [
      { mode: 'battery', startT: t0 - 30 * 60000 - 325 * 60000, endT: t0 - 30 * 60000, from: 100, to: 22, use: { apps: [['Google Chrome', 125 * 60000, 350], ['Visual Studio Code', 80 * 60000, 180], ['Discord', 40 * 60000, 60], ['Spotify', 5 * 60000, 40], ['Windows Explorer', 22 * 60000, 20], ['Notepad', 9 * 60000, 12], ['Microsoft Edge', 9 * 60000, 18]], other: null, sysE: 300, totalE: 980, sleep: [[t0 - 225 * 60000, t0 - 190 * 60000]], sleepDrop: 2, closed: [], closedDrop: 0 } },
      { mode: 'charging', startT: t0 - 460 * 60000, endT: t0 - 380 * 60000, from: 31, to: 100 },
      { mode: 'battery', startT: t0 - 760 * 60000, endT: t0 - 470 * 60000, from: 96, to: 31, use: { apps: [['Battlefield 6', 70 * 60000, 620], ['Google Chrome', 60 * 60000, 80]], other: [4 * 60000, 12], sysE: 240, totalE: 952, sleep: [], sleepDrop: 0, closed: [[t0 - 640 * 60000, t0 - 540 * 60000]], closedDrop: 6 } },
      { mode: 'charging', startT: t0 - 140 * 60000, endT: t0 - 95 * 60000, from: 30, to: 80 },
      { mode: 'battery', startT: t0 - 260 * 60000, endT: t0 - 140 * 60000, from: 100, to: 30 },
      { mode: 'charging', startT: t0 - 26 * 3600e3, endT: t0 - 25 * 3600e3 + 12 * 60000, from: 12, to: 100 },
      { mode: 'battery', startT: t0 - 29 * 3600e3, endT: t0 - 26 * 3600e3, from: 96, to: 12 },
      { mode: 'charging', startT: t0 - 31 * 3600e3, endT: t0 - 30 * 3600e3, from: 40, to: 96 },
    ],
    autostartGet: async () => ({ enabled: !!settings.autostart, here: true }),
    adminOnceGet: async () => ({ enabled: settings.adminOnce === true, here: true }),
    adminOnceSet: async (on) => { settings.adminOnce = on; return { ok: true, enabled: on, here: true }; },
    autostartSet: async (on) => { settings.autostart = on; return { ok: true, enabled: on, here: true }; },
    phoneStatus: async () => MOCK_PHONE, phoneSet: async (on) => Object.assign(MOCK_PHONE, { on, url: on ? MOCK_PHONE_URL : null }), phonePair: async (kind) => (kind === 'iphone' ? Object.assign(MOCK_PHONE, { iphone: { on: true, url: MOCK_IPHONE_URL } }) : Object.assign(MOCK_PHONE, { url: MOCK_PHONE_URL })),
    phoneIphone: async (on) => Object.assign(MOCK_PHONE, { iphone: { on, url: on ? MOCK_IPHONE_URL : null }, on: on || MOCK_PHONE.on }),
    phoneDrop: async (id) => Object.assign(MOCK_PHONE, { phones: MOCK_PHONE.phones.filter((p) => p.id !== id) }),
    uninstallInfo: async () => ({ packaged: false, appDir: null, devDir: 'C:\\Users\\you\\pc-monitor', dataDir: 'C:\\Users\\you\\AppData\\Roaming\\SysPulse', shortcut: true, pawnio: true }),
    uninstall: async (o) => { console.log('MOCK uninstall', JSON.stringify(o)); return true; },
  };
  const mockStatus = window.cp.status;
  window.cp.status = async () => ({ version: MOCK_UPDATE.current, ...(await mockStatus()) });
})();
