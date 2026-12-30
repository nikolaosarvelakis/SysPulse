// SysPulse — main process
// Starts the sensors, the FPS counter, the splash screen, the main window and the in-game overlay.
const { app, BrowserWindow, ipcMain, globalShortcut, screen, shell, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');

// CAPTURE-TALL-START
// A picture of the whole page of a hidden window, also when it is taller than the window: scroll, photograph,
// keep the new rows, join them (W x H = the full size in picture pixels, VH = the window's height, k = its zoom)
async function captureTall(win, W, H, VH, k) {
  const parts = [];
  let y = 0, width = 0;
  while (y < H) {
    const top = Math.min(y, H - VH);
    await win.webContents.executeJavaScript(`window.scrollTo(0, ${top / k}); 0`);
    await new Promise((res) => setTimeout(res, 150));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: W, height: VH });
    const sz = img.getSize(), f = sz.height / VH; // (picture pixels per window pixel)
    width = sz.width;
    const from = Math.round((y - top) * f), rows = Math.round(Math.min(VH - (y - top), H - y) * f);
    const bmp = img.toBitmap();
    parts.push(bmp.subarray(from * sz.width * 4, (from + rows) * sz.width * 4));
    y += Math.min(VH - (y - top), H - y);
  }
  const buf = Buffer.concat(parts);
  return nativeImage.createFromBitmap(buf, { width, height: buf.length / (width * 4) });
}
// CAPTURE-TALL-END
const { spawn } = require('child_process');
const { Sensors } = require('./sensors');
const { Fps } = require('./fps');
const { Store } = require('./store');
const { Recorder } = require('./recorder');
const Bound = require('./bound');
const { readSettings, friendlyName } = require('./gamesettings');
const { FanCurves } = require('./fancurves');
const { loadSpecs } = require('./specs');
const { ScreenTime, newUse, addUse, packUse, writeSafe, REOPEN } = require('./usage');
const { AppTime, nameApp } = require('./apptime');
const FanNames = require('./ui/fannames');
let specsPromise = null;

// Developer check mode uses its own data folder, so it can run next to the real app
if (process.env.SYSPULSE_SHOT) app.setPath('userData', path.join(process.env.SYSPULSE_SHOT, 'data'));
// --data-dir=<folder>: keep settings and sessions in another folder (a second, separate SysPulse — e.g. for testing)
const dataDirArg = process.argv.find((a) => a.startsWith('--data-dir='));
if (dataDirArg) app.setPath('userData', path.resolve(dataDirArg.slice(11)));

// The app used to be called CoolPulse: the first time SysPulse starts, copy your settings, sessions
// and theme from the old data folder (%APPDATA%\CoolPulse) into the new one (%APPDATA%\SysPulse).
// The old folder is left as it is; "Clean uninstall" removes it too.
const OLD_DATA_DIR = path.join(app.getPath('appData'), 'CoolPulse');
if (!process.env.SYSPULSE_SHOT) {
  const fs = require('fs');
  const newDir = app.getPath('userData');
  try {
    if (fs.existsSync(OLD_DATA_DIR) && !fs.existsSync(path.join(newDir, 'settings.json'))) {
      fs.cpSync(OLD_DATA_DIR, newDir, {
        recursive: true, force: false, errorOnExist: false,
        filter: (src) => !/[\\/](lockfile|SingletonLock|SingletonCookie|SingletonSocket)$/i.test(src),
      });
    }
  } catch (e) {
    console.error('Could not copy the old CoolPulse data:', e.message);
  }
}

app.setAppUserModelId('SysPulse'); // own taskbar icon instead of Electron's

// SysPulse is already running: ask it to open its window. Windows' own way ('second-instance') doesn't get
// through when the running SysPulse has administrator rights and this one doesn't (e.g. opened from a pinned
// taskbar icon) — so also leave a small note in the data folder, which the running SysPulse watches.
const OPEN_SIGNAL = 'open-window.signal';
if (!app.requestSingleInstanceLock()) {
  if (!process.argv.includes('--background')) {
    try { require('fs').writeFileSync(path.join(app.getPath('userData'), OPEN_SIGNAL), String(Date.now())); } catch {}
  }
  app.quit();
  process.exit(0);
}

const UI = path.join(__dirname, 'ui');
const PRELOAD = path.join(__dirname, 'preload.js');
const ICON = path.join(__dirname, '..', 'assets', 'syspulse.ico'); // the SysPulse chart icon (assets/syspulse-icon.svg)
const TRAY_ICON = path.join(__dirname, '..', 'assets', 'icon-32.png');
let tray = null;
let quitting = false;
const HISTORY_MAX = 600; // 10 minutes of live history

let splash = null;
let mainWin = null;
let overlay = null;
let store, recorder, curves, screenTime, appTime, wrapLog;
const sensors = new Sensors();
const fps = new Fps();
const history = [];
const { HourStats, valuesOf } = require('./hourstats');
const hour = new HourStats(); // min / max / average of the last hour
const { Peaks } = require('./peaks');
let peaks = null; // the highest readings ever
let forPhone = null; // the numbers for the phone and for the desktop widget (phonedata.js)
let deskWidget = null; // the boxes on the desktop (deskwidget.js)
let phone = null, phoneLook = 0; // SysPulse on your phone (phonelink.js, off until you turn it on), when it last asked for live readings
let fpsStarted = false;
let lastOverlaySize = null;

function ownPids() {
  const s = new Set([process.pid]);
  for (const m of app.getAppMetrics()) s.add(m.pid);
  return s;
}

function send(win, ch, data) {
  if (win && !win.isDestroyed()) win.webContents.send(ch, data);
}
function broadcast(ch, data) {
  send(splash, ch, data);
  send(mainWin, ch, data);
  send(overlay, ch, data);
}

// Just opened: some readings need a few seconds. Until then they are "still checking", not "needs fixing".
// A reading that hasn't come after 15 s really is missing.
const bootAt = Date.now();
let firstAt = null, fpsAt = null;
function waiting() {
  const now = Date.now(), s = sensors.status, lastS = history[history.length - 1];
  const base = !firstAt && now - bootAt < 40000;
  const soon = base || (firstAt && now - firstAt < 15000 && s.admin); // (without administrator nothing more will come)
  return {
    base,
    cpu: !!soon && !s.cpuTemp,
    fans: !!soon && !s.boardFans,
    drives: !!soon && !lastS?.drives?.length,
    fps: base || fps.paused || ((!fps.running || !!fps.error) && !/^(needs-admin|missing|blocked)/.test(fps.error || '') && now - (fpsAt || now) < 15000),
  };
}
function status() {
  return {
    wait: waiting(),
    ...sensors.status,
    fps: { running: fps.running, error: fps.error },
    hotkeys: hotkeyStatus,
    static: sensors.static,
    dataDir: store.dir,
    version: app.getVersion(),
  };
}

// ---------- windows
// The graphics card's name from Windows (its installed display drivers, ~40 ms): for the very first start only,
// when there's no name saved yet. With two (built-in + graphics card), the separate card wins, like in the sensors.
function gpuFromWindows() {
  try {
    const key = 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}';
    // (some subkeys can't be read: reg then ends with an error code, but has still printed the rest)
    const out = require('child_process').spawnSync('reg', ['query', key, '/s', '/v', 'DriverDesc'], { encoding: 'utf8', windowsHide: true, timeout: 1500 }).stdout || '';
    const names = [...out.matchAll(/DriverDesc\s+REG_SZ\s+(.+)/g)].map((m) => m[1].trim()).filter((n) => /NVIDIA|AMD|Radeon|Intel/i.test(n));
    return names.find((n) => /NVIDIA|Radeon\s+(RX|Pro)/i.test(n)) || names.find((n) => /AMD|Radeon|Arc/i.test(n)) || names[0] || '';
  } catch {
    return '';
  }
}
function createSplash() {
  const { appColor, accent, font, tempUnit } = store.settings;
  splash = new BrowserWindow({
    width: 560, height: 420, frame: false, resizable: false, show: false, center: true,
    backgroundColor: appColor === 'white' ? '#e3e6eb' : appColor === 'reverse' || appColor === 'black' || isGlass(appColor) ? '#000000' : '#292a2e', // (as in splash.html)
    skipTaskbar: false, title: 'SysPulse', icon: ICON,
    webPreferences: { preload: PRELOAD },
  });
  pinDetails(splash);
  // The sensors need a few seconds to give the names of the processor and graphics card: show the ones from the last
  // start right away (the very first time: the ones Windows knows). The first reading corrects them if a part changed.
  const parts = store.settings.lastParts || {};
  splash.loadFile(path.join(UI, 'splash.html'), { query: { app: isGlass(appColor) ? 'black' : appColor || '', accent: accent || '', font: font || '', f: tempUnit === 'F' ? '1' : '', cpu: parts.cpu || require('os').cpus()[0]?.model || '', gpu: parts.gpu || gpuFromWindows() } });
  const remember = (s) => {
    if (!s?.cpu?.name || !s?.gpu?.name) return;
    sensors.off('sample', remember);
    const old = store.settings.lastParts || {};
    if (old.cpu !== s.cpu.name || old.gpu !== s.gpu.name) store.setSettings({ lastParts: { cpu: s.cpu.name, gpu: s.gpu.name } });
  };
  sensors.on('sample', remember);
  splash.once('ready-to-show', () => splash.show());
}

// Pinned to the taskbar: Windows would pin electron.exe with Electron's icon (when SysPulse runs from the source).
// These tell it what to pin instead: the SysPulse icon and name, and how to start SysPulse again.
function pinDetails(win) {
  if (process.platform !== 'win32' || !win) return;
  const relaunchCommand = app.isPackaged ? `"${process.execPath}"` : `"${process.execPath}" "${app.getAppPath()}"`;
  try { win.setAppDetails({ appId: 'SysPulse', appIconPath: ICON, appIconIndex: 0, relaunchCommand, relaunchDisplayName: 'SysPulse' }); } catch {}
}

// The window's top bar (Windows draws its minimise / close buttons) in the colours of the App color (Setup; see ui/colors.css)
const BARS = {
  standard: { color: '#000000', symbolColor: '#c3c2b7' },
  white: { color: '#ffffff', symbolColor: '#3f434b' },
  reverse: { color: '#292a2e', symbolColor: '#c3c2b7' },
  black: { color: '#000000', symbolColor: '#c3c2b7' },
  glass: { color: '#00000000', symbolColor: '#f0efec' },
  darkglass: { color: '#00000000', symbolColor: '#dad9d2' },
};
// Glass and Dark glass: Windows 11 (22H2 and newer) blurs what is behind the window. On an older one the page draws a background of its own.
const isGlass = (id) => id === 'glass' || id === 'darkglass', WIN_GLASS = process.platform === 'win32' && +process.getSystemVersion().split('.')[2] >= 22621;
const backOf = (id) => (isGlass(id) ? (WIN_GLASS ? '#00000000' : '#060607') : barOf(id).color);
const glassTint = (id) => { require('electron').nativeTheme.themeSource = isGlass(id) && WIN_GLASS ? 'dark' : 'system'; }; // (the blur of Windows is light when Windows is)
const barOf = (id) => (Object.hasOwn(BARS, id) ? BARS[id] : BARS.standard);
function createMain(show) {
  // as big as you left it; the first time a bit bigger when the screen has room (so a session's 8 boxes fit comfortably). Never bigger than the screen
  const wa = screen.getPrimaryDisplay().workAreaSize, had = store.settings.win || {};
  const side = (v, def, min, max) => Math.max(min, Math.min(Number.isFinite(v) ? v : def, max));
  const bar = barOf(store.settings.appColor); // (the colours of the chosen App color)
  glassTint(store.settings.appColor);
  mainWin = new BrowserWindow({
    width: side(had.w, Math.min(1460, wa.width - 40), 980, wa.width), height: side(had.h, Math.min(880, wa.height - 40), 640, wa.height), minWidth: 980, minHeight: 640, show,
    backgroundColor: backOf(store.settings.appColor), ...(isGlass(store.settings.appColor) && WIN_GLASS ? { backgroundMaterial: 'acrylic' } : {}), title: 'SysPulse', icon: ICON,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...bar, height: 38 },
    webPreferences: { preload: PRELOAD },
  });
  pinDetails(mainWin);
  rememberSize(mainWin, had.max === true, show);
  if (process.argv.includes('--front')) {
    mainWin.once('show', () => {
      if (!mainWin || mainWin.isDestroyed()) return;
      mainWin.setAlwaysOnTop(true);
      mainWin.focus();
      setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.setAlwaysOnTop(false); }, 500);
    });
  }
  for (const ev of ['show', 'hide', 'minimize', 'restore']) mainWin.on(ev, () => pace());
  for (const ev of ['show', 'restore', 'focus']) mainWin.on(ev, checkAgain);
  mainWin.loadFile(path.join(UI, 'index.html'));
  // Closing the window = background mode: the window is destroyed (frees its memory),
  // the sensors and the overlay keep running, and SysPulse stays in the tray next to the clock.
  mainWin.on('closed', () => {
    mainWin = null;
    if (quitting) return;
    pace();
    if (store.settings.closeToTray === false) return quitApp();
    if (!store.settings.trayHintShown && tray) {
      tray.displayBalloon({ iconType: 'info', title: 'SysPulse is still running', content: 'Only the overlay is running now. Click the SysPulse icon next to the clock to open the app again.' });
      store.setSettings({ trayHintShown: true });
    }
    updateTray();
  });
}

// The size of the window is kept (settings.win), also if it was maximised
function rememberSize(win, max, show) {
  if (max) { if (show) win.maximize(); else win.once('show', () => win.maximize()); } // (maximize also shows it, so not before its time)
  let timer = null;
  const keep = () => {
    clearTimeout(timer);
    if (win.isDestroyed() || win.isMinimized() || !win.isVisible() || win.isFullScreen()) return;
    const b = win.getNormalBounds(), old = store.settings.win || {}, now = { w: b.width, h: b.height, max: win.isMaximized() };
    if (old.w !== now.w || old.h !== now.h || old.max !== now.max) store.setSettings({ win: now });
  };
  for (const ev of ['resize', 'maximize', 'unmaximize']) win.on(ev, () => { clearTimeout(timer); timer = setTimeout(keep, 600); });
  win.on('close', keep);
}

function openMain() {
  if (mainWin && !mainWin.isDestroyed()) {
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  } else createMain(true);
}

// Opened from outside (taskbar, desktop icon, a second start): bring the window to the front
// (Windows doesn't always let a program that runs in the background put itself in front — briefly 'on top' does)
function openMainFront() {
  openMain();
  if (!mainWin || mainWin.isDestroyed()) return;
  mainWin.setAlwaysOnTop(true);
  mainWin.focus();
  setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.setAlwaysOnTop(false); }, 500);
}
// The note another start leaves in the data folder (see OPEN_SIGNAL at the top)
function watchOpenSignal() {
  const fs = require('fs');
  const file = path.join(store.dir, OPEN_SIGNAL);
  try { fs.unlinkSync(file); } catch {}
  let busy = false;
  try {
    fs.watch(store.dir, (_ev, name) => {
      if (name !== OPEN_SIGNAL || busy || !fs.existsSync(file)) return;
      busy = true;
      setTimeout(() => { try { fs.unlinkSync(file); } catch {} openMainFront(); busy = false; }, 150);
    });
  } catch {}
}

function quitApp() {
  quitting = true;
  app.quit();
}

function updateTray() {
  if (!tray) return;
  const rec = recorder && recorder.active;
  tray.setToolTip(rec ? 'SysPulse — recording' : 'SysPulse');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open SysPulse', click: openMain },
    { type: 'separator' },
    { label: 'Show overlay', type: 'checkbox', checked: !!store.settings.overlay.visible, accelerator: store.settings.hotkeys.overlay || undefined, click: (i) => setOverlayVisible(i.checked) },
    { label: rec ? 'Stop recording' : 'Start recording', accelerator: store.settings.hotkeys.record || undefined, click: toggleRecording },
    { type: 'separator' },
    { label: 'Quit SysPulse', click: quitApp },
  ]));
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(TRAY_ICON));
  tray.on('click', openMain);
  updateTray();
}

// The overlay window has a fixed, generous size (big enough for 4x4 boxes, a long Line or a tall Panel at the biggest Size;
// never bigger than the screen). It is transparent and lets clicks through, so its empty part is invisible; the boxes sit in its corner.
const OVERLAY_W = 1400, OVERLAY_H = 900;
function placeOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  const b = overlayBounds(OVERLAY_W, OVERLAY_H);
  const now = overlay.getBounds();
  if (now.x === b.x && now.y === b.y && now.width === b.width && now.height === b.height) return;
  overlay.setResizable(true); // (Windows ignores new bounds on a fixed-size window)
  overlay.setBounds(b);
  overlay.setResizable(false);
}

// Which screen the overlay goes on: the one you chose (settings.overlay.screen = display id), else the main screen.
// If the chosen screen is off / unplugged, it falls back to the main one and comes back when the screen does.
function overlayDisplay() {
  const all = screen.getAllDisplays();
  const want = store.settings.overlay.screen;
  if (want && want !== 'main') {
    const d = all.find((x) => String(x.id) === String(want)) || all.find((x) => x.label && x.label === store.settings.overlay.screenLabel);
    if (d) return d;
  }
  return screen.getPrimaryDisplay();
}
// Screens turned off / on, unplugged, PC woke up, resolution changed: put the overlay back in its corner
let replaceTimer = null;
function replaceOverlaySoon() {
  clearTimeout(replaceTimer);
  replaceTimer = setTimeout(() => { placeOverlay(); deskWidget?.place(); }, 1500);
}
function watchScreens() {
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, replaceOverlaySoon);
  try {
    const { powerMonitor } = require('electron');
    powerMonitor.on('resume', replaceOverlaySoon);
    powerMonitor.on('unlock-screen', replaceOverlaySoon);
  } catch {}
  setInterval(placeOverlay, 10000); // safety net: every 10 s check it is still where it should be
}

function overlayNudge(v, side, size, m) {
  const wall = Math.round(size / 4);
  const lo = side === 'start' ? -m : -wall, hi = side === 'end' ? m : wall;
  return Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
}
function overlayBounds(w, h) {
  const d = overlayDisplay().bounds;
  const m = 16;
  w = Math.min(w, d.width - 2 * m); h = Math.min(h, d.height - 2 * m);
  const ov = store.settings.overlay; // each style keeps its own corner (overlay.styles.<style>.position)
  const pos = ov.styles?.[ov.style || 'boxes']?.position || ov.position;
  let x = pos.endsWith('right') ? d.x + d.width - w - m : pos.endsWith('center') ? d.x + Math.round((d.width - w) / 2) : d.x + m;
  let y = pos.startsWith('bottom') ? d.y + d.height - h - m : d.y + m;
  // moved a little with the arrows (overlay.styles.<style>.offset, px): up to the screen's edge on the corner's side,
  // and at most a quarter of the screen away from its corner (the "wall")
  const off = ov.styles?.[ov.style || 'boxes']?.offset || {};
  x += overlayNudge(off.x, pos.endsWith('right') ? 'end' : pos.endsWith('center') ? 'mid' : 'start', d.width, m);
  y += overlayNudge(off.y, pos.startsWith('bottom') ? 'end' : 'start', d.height, m);
  return { x, y, width: w, height: h };
}

// ---------- quick panel: the overlay settings in a small window on top of the game (hotkey, e.g. Ctrl+Alt+P)
let panel = null;
function togglePanel() {
  if (panel && !panel.isDestroyed()) return closePanel();
  const d = overlayDisplay().workArea; // the same screen as the overlay (Overlay page → screen)
  const w = Math.min(980, d.width - 40), h = Math.min(760, d.height - 40);
  panel = new BrowserWindow({
    x: d.x + d.width - w - 24, y: d.y + Math.round((d.height - h) / 2), width: w, height: h,
    frame: false, resizable: false, skipTaskbar: true, alwaysOnTop: true, show: false,
    backgroundColor: '#0c0c0c', title: 'SysPulse overlay settings', icon: ICON,
    webPreferences: { preload: PRELOAD },
  });
  panel.setAlwaysOnTop(true, 'screen-saver');
  panel.setOpacity(0.96);
  panel.loadFile(path.join(UI, 'index.html'), { query: { panel: '1' } });
  panel.once('ready-to-show', () => { panel.show(); panel.focus(); });
  panel.on('closed', () => (panel = null));
}
function closePanel() {
  if (panel && !panel.isDestroyed()) panel.close(); // closed = no memory used while you play
  panel = null;
}

function createOverlay() {
  overlay = new BrowserWindow({
    ...overlayBounds(OVERLAY_W, OVERLAY_H),
    frame: false, transparent: true, resizable: false, movable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, show: false, alwaysOnTop: true,
    webPreferences: { preload: PRELOAD, backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setIgnoreMouseEvents(true);
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.loadFile(path.join(UI, 'overlay.html'));
  overlay.once('ready-to-show', () => {
    if (store.settings.overlay.visible) overlay.showInactive();
  });
}

function setOverlayVisible(v) {
  store.setSettings({ overlay: { visible: v } });
  if (!overlay) return;
  if (v) overlay.showInactive();
  else overlay.hide();
  pace();
  send(mainWin, 'settings', store.settings);
  updateTray();
}

// ---------- keyboard shortcuts (work everywhere, also inside games)
let hotkeyStatus = {}, hkPaused = false;
const hkSeen = new WeakSet();
function registerHotkeys() {
  hkPaused = false;
  globalShortcut.unregisterAll();
  const hk = store.settings.hotkeys;
  const actions = { record: toggleRecording, overlay: () => setOverlayVisible(!store.settings.overlay.visible), panel: togglePanel };
  hotkeyStatus = {};
  for (const name of Object.keys(actions)) {
    const acc = hk[name];
    if (!acc) { hotkeyStatus[name] = 'off'; continue; }
    let ok = false;
    try { ok = globalShortcut.register(acc, actions[name]); } catch { ok = false; }
    hotkeyStatus[name] = ok ? 'ok' : 'taken'; // 'taken' = another program already uses this combination
  }
  updateTray();
  return hotkeyStatus;
}
// A short sound, so you know the recording started / stopped even when the overlay is hidden by the game
// (Setup → App → "Recording sound": on unless you turn it off)
function recSound(start) {
  if (store?.settings?.recSound === false) return;
  shell.beep();
  if (!start) setTimeout(() => shell.beep(), 220);
}

function toggleRecording() {
  if (recorder.active) {
    const res = recorder.stop();
    recSound(false);
    broadcast('rec', { ...recorder.state(), saved: res });
  } else {
    recorder.start(sensors.static);
    pace();
    recSound(true);
    broadcast('rec', recorder.state());
  }
  updateTray();
}

// Everything except CPU + graphics card, in watts — typical values (estimate):
// desktop: motherboard + chipset + USB ~30 W, laptop: board + screen ~12 W; RAM ~3 W per stick;
// NVMe ~4 W, SATA SSD ~3 W, hard disk ~7 W; each spinning fan ~2 W; an AIO pump ~5 W
function systemRest(sample) {
  const st = sensors.static || {};
  let w = st.laptop ? 12 : 30;
  w += (st.ramSticks || 2) * 3;
  for (const d of st.drives || ['nvme']) w += d === 'hdd' ? 7 : d === 'nvme' ? 4 : 3;
  const spinning = (sample.board.fans || []).filter((f) => f.rpm > 0 && f.key !== sample.pump?.key).length;
  w += spinning * 2;
  if (sample.pump && (sample.pump.rpm > 0 || sample.pump.key === 'icue')) w += 5;
  return w;
}

// ---------- Pace: one reading a second while you look at SysPulse, play or record; slower when nobody looks,
// so SysPulse itself doesn't use up the battery. Screen time and battery use are still counted.
let lastGame = 0;
const seen = (w) => !!w && !w.isDestroyed() && w.isVisible() && !w.isMinimized();
const onScreen = () => seen(mainWin) || seen(panel) || seen(splash); // (not the overlay or the desktop widget: you can't work in those)
function pace(sample = history[history.length - 1]) {
  if (!sample) return;
  if (sample.fps) lastGame = sample.t;
  const recording = !!recorder.active;
  const looking = onScreen();
  const off = sample.screen === 0;
  const onBattery = !!sample.battery && !sample.battery.ac;
  const ov = seen(overlay) && !off;
  const playing = Date.now() - lastGame < 60000;
  let ms = 1000;
  if (recording || (looking && !off)) ms = 1000;
  else if (off) ms = 10000;
  else if (playing) ms = 1000;
  else if (onBattery) ms = ov ? 3000 : 10000;
  else ms = ov ? 1000 : 5000;
  if (ms > 2000 && !onBattery && Date.now() - phoneLook < 10000) ms = 2000; // the phone is looking at the live readings
  sensors.setInterval(ms);
  if (fpsStarted) { if (ms === 10000) fps.pause(); else { if (fps.paused) fpsAt = Date.now(); fps.resume(); } }
}
function watchPower() {
  try {
    const { powerMonitor } = require('electron');
    powerMonitor.on('suspend', () => { screenTime.suspend(Date.now()); saveBatNow(); });
    powerMonitor.on('resume', () => { screenTime.resume(Date.now()); sensors.readNow(); });
    // charger in / out (WM_POWERBROADCAST, PBT_APMPOWERSTATUSCHANGE): read right away, don't wait for the next turn
    for (const ev of ['on-ac', 'on-battery']) powerMonitor.on(ev, () => sensors.readNow());
  } catch {}
}

// ---------- sensor loop
function onSample(sample) {
  if (!firstAt) firstAt = Date.now();
  if (!fpsStarted) {
    fpsStarted = true;
    fpsAt = Date.now();
    fps.start(sensors.status.admin);
  }
  const f = fps.tick(sample.fg, ownPids());
  sample.fps = f;
  if (f && f.bound) refineBound(f); // GPU / CPU / limit, checked against the game's FPS limit, V-Sync and the screen's Hz
  // AIO pump speed (from the header chosen in Fans, or the CPU Fan header automatically)
  const pk = FanNames.pumpKey(store.settings, sample.board.fans, sensors.static.board);
  sample.pump = !pk ? null : pk === 'icue' ? { key: 'icue', rpm: null } : { key: pk, rpm: sample.board.fans.find((x) => x.key === pk)?.rpm ?? null };
  // Whole PC power (ESTIMATED): CPU + graphics card are measured; the rest can't be read without a USB power supply,
  // so it is estimated from what this PC has (see systemRest)
  if (sample.power && sample.power.total != null) {
    const rest = systemRest(sample);
    sample.power.rest = rest;
    sample.power.system = Math.round(sample.power.total + rest);
    sample.power.wall = Math.round(sample.power.system / 0.9); // a good power supply is ~90% efficient
  }
  const st = screenTime.tick(sample.t, sample.screen);
  // the app in front while the screen is on (SysPulse's own windows are SysPulse, whatever Windows calls them). In the background it has
  // no window to look at, but Windows can still name it as the one in front, e.g. after you minimise it: that is nobody's time
  appTime.tick(sample.t, st.asleep || sample.screen === 0 || !sample.fg ? null : ownPids().has(sample.fg) ? (onScreen() ? ['SysPulse', 0] : null) : nameApp(sensors.front, f?.pid === sample.fg ? f.app : null));
  wrapLog.tick(sample.t, { on: !st.asleep && sample.screen !== 0, look: `${store.settings.appColor || 'standard'}|${store.settings.accent || 'ember'}`, cpu: sample.cpu?.temp, gpu: sample.gpu?.temp, app: f?.app ? friendlyName(f.app) : null });
  if (sample.battery) trackBattery(sample, st);
  pace(sample);
  recorder.add(sample); // (after the pump + whole-PC power are worked out, so sessions keep them too)
  curves.add(sample);
  peaks.add(sample, f?.app ? friendlyName(f.app) : null);
  const lite = { ...sample, fps: f ? { ...f, frames: undefined } : null, rec: recorder.state() };
  history.push(lite);
  if (history.length > HISTORY_MAX) history.shift();
  hour.add(sample.t || Date.now(), valuesOf(sample));
  broadcast('sample', { ...lite, hour: hour.get() });
  writeDiag(lite);
}

// The time of each game before SysPulse counted apps: from the sessions you had recorded (read one at a time, so nothing stops for it)
async function seedAppTime() {
  const list = [];
  for (const id of store.sessionIds()) {
    try { const s = store.getSession(id), g = s?.summary?.game; if (s && !s.live && s.gameName && g && !/^(chrome|msedge|firefox|discord|dwm|explorer)$/i.test(g)) list.push([s.gameName, s.startedAt, s.endedAt || s.startedAt + (s.summary.duration || 0) * 1000]); } catch {}
    await new Promise((r) => setTimeout(r, 30));
  }
  appTime.seed(list);
}

// ---------- Bottleneck, the smarter part (bound.js): the screen's refresh rate (main screen) and each game's own FPS
// limit (read from its settings file at most once a minute) decide when the FPS is simply "at the limit"
const gameCaps = {};
function screenHz() {
  try { return Math.round(screen.getPrimaryDisplay().displayFrequency) || null; } catch { return null; }
}
function gameCap(app) {
  const c = gameCaps[app];
  if (c && Date.now() - c.t < 60000) return c.cap;
  let cap = null;
  try { cap = Bound.capFromItems(readSettings(app)?.items); } catch {}
  gameCaps[app] = { t: Date.now(), cap };
  return cap;
}
function refineBound(f) {
  const hz = screenHz();
  const x = Bound.refine(f.bound, f.fps, { hz, vsync: Bound.vsyncFrom(f.present), cap: f.app ? gameCap(f.app) : null });
  f.bound = x.bound;
  f.boundWhy = x.why;
  f.hz = hz;
}
// ---------- New version on GitHub: checked 20 s after start, every half hour and when you open the window
//            (unless switched off in Setup). GitHub answers 60 questions an hour: this asks 6 at most.
//            Only the list of versions is asked for; the main window shows "New version" with what changed.
let updateInfo = null;
let updateBusy = false;
let updateDone = null; // how the last "Update now" went: 'ok' / 'failed' (read once at start)
// "Update now" only works in the portable SysPulse (resourcespp next to SysPulse.exe), not from the source
const resDir = () => path.dirname(app.getAppPath());
function updateHere() {
  if (!app.isPackaged || path.basename(app.getAppPath()).toLowerCase() !== 'app') return null;
  let toolsHash = null;
  try { toolsHash = JSON.parse(require('fs').readFileSync(path.join(app.getAppPath(), 'package.json'), 'utf8')).toolsHash || null; } catch {}
  // canFull: the whole folder can be swapped too (SysPulse.exe still has its name)
  return { electronMajor: Number(process.versions.electron.split('.')[0]), toolsHash, canFull: path.basename(process.execPath).toLowerCase() === 'syspulse.exe' };
}
// Download + check + unzip while SysPulse runs, then close; a small script swaps the folders and opens it again
async function installUpdate() {
  if (updateBusy) return { ok: false, why: 'Already updating' };
  if (!updateHere() || !(updateInfo?.quick || updateInfo?.engine)) return { ok: false, why: 'This copy of SysPulse can only be updated by downloading it.' };
  updateBusy = true;
  const updates = require('./updates');
  try {
    // an even newer one may have come out since the last look: always take the newest
    if (Date.now() - updateAsked > 60000) { await checkUpdates(true); if (!(updateInfo?.quick || updateInfo?.engine)) throw new Error('GitHub has no file for this copy any more. Try again later.'); }
    const p = await updates.prepare(updateInfo, resDir(), (x) => send(mainWin, 'update:progress', x));
    send(mainWin, 'update:progress', { stage: 'restart', pct: 100 });
    // (opened again the way it was opened: same data folder; no second Windows question if it was already answered)
    const args = process.argv.slice(1).filter((a) => a === '--elevated' || a.startsWith('--data-dir='));
    const swap = { resDir: resDir(), exe: process.execPath, args, pid: process.pid };
    if (!(await (p.full ? updates.launchSwapFull({ ...swap, root: p.root }) : updates.launchSwap({ ...swap, keepTools: p.keepTools })))) {
      require('fs').rmSync(p.stage, { recursive: true, force: true });
      throw new Error("couldn't start the update step");
    }
    setTimeout(quitApp, 300);
    return { ok: true };
  } catch (e) {
    updateBusy = false;
    return { ok: false, why: e.message || String(e) };
  }
}
let updateAsked = 0; // when GitHub was last asked
const checkAgain = () => { if (updateAsked && !updateBusy && Date.now() - updateAsked > 10 * 60000) checkUpdates(); }; // (you look at the window; not before the first check)
async function checkUpdates(force) {
  if (process.env.SYSPULSE_SHOT) return updateInfo; // (test runs stay offline)
  if (!force && store?.settings.updateCheck === false) return updateInfo;
  updateAsked = Date.now();
  const r = await require('./updates').check(app.getVersion(), updateHere()).catch(() => null);
  if (r) {
    // a failed check (offline) keeps what the last good one found
    updateInfo = r.ok || !updateInfo ? r : { ...updateInfo, lastFail: r.why };
    send(mainWin, 'update', updateInfo);
  }
  return updateInfo;
}

// Sessions recorded before these rules: fixed once (their seconds worked out again), then marked as done
function fixOldSessions() {
  const hz = screenHz();
  let n = 0;
  try {
    for (const id of store.sessionIds()) {
      try {
        const s = store._readSession(store._sessionFile(id)); // (compressed or not; saved back the same way)
        if (s && Bound.fixSession(s, hz)) { store.saveSession(s); n++; }
      } catch {}
    }
  } catch {}
  return n;
}

// ---------- Laptop battery: "lost 25% in 40 min", "charged 30% → 80% in 45 min"
// A period starts when you plug in / unplug (or when SysPulse starts) and ends at the next change.
// Finished periods (1 min or longer) are kept in battery.json: the last 20 on battery and the charges between them.
// On battery it also keeps where the battery went (apps, sleep). The running one is written to battery-now.json every
// 2 minutes, so it isn't lost when the laptop or SysPulse stops.
const BAT_LOG = 20;
let batSeg = null;
let batNowSaved = 0, batNowRead = false, batPrev = null;
const batNowFile = () => path.join(store.dir, 'battery-now.json');
function saveBatNow(t = Date.now()) {
  if (!store || batSeg?.mode !== 'battery') return;
  batNowSaved = t;
  writeSafe(batNowFile(), batSeg);
}
function logPeriod(seg, endT, to) {
  const done = { mode: seg.mode, startT: seg.startT, endT, from: seg.startPct, to, fromAppStart: seg.fromAppStart };
  if (seg.use) done.use = packUse(seg.use);
  if (done.endT - done.startT < 60000 || done.from === done.to) return;
  const log = batteryLog();
  log.push(done);
  while (log.filter((x) => x.mode === 'battery').length > BAT_LOG || log.length > BAT_LOG * 2 + 1) log.shift();
  writeSafe(path.join(store.dir, 'battery.json'), log);
}
// SysPulse starts: was there a discharge it didn't see the end of?
function restoreBat(sample) {
  if (batNowRead) return;
  batNowRead = true;
  let old = null;
  try { old = JSON.parse(require('fs').readFileSync(batNowFile(), 'utf8')); } catch {}
  if (!old || old.mode !== 'battery' || !old.use || !old.lastT) return;
  const b = sample.battery;
  if (!b.ac && b.pct <= old.lastPct && sample.t > old.lastT && sample.t - old.lastT < 12 * 3600e3) {
    // still on battery: the same discharge goes on. Closed for more than 5 minutes: that time is kept apart
    if (sample.t - old.lastT > REOPEN) {
      old.use.closed.push([old.lastT, sample.t]);
      old.use.closedDrop += old.lastPct - b.pct;
    }
    batSeg = old;
  } else logPeriod(old, old.lastT, old.lastPct);
  try { require('fs').writeFileSync(batNowFile(), 'null'); } catch {}
}
let batLog = null;
function batteryLog() {
  if (!batLog) {
    try { batLog = JSON.parse(require('fs').readFileSync(path.join(store.dir, 'battery.json'), 'utf8')); } catch { batLog = []; }
  }
  return batLog;
}
function trackBattery(sample, st) {
  const b = sample.battery;
  if (b.pct == null || st.asleep) return; // (a short wake-up while it sleeps: wait until it really wakes up)
  restoreBat(sample);
  const slept = st.slept; // [from, to] = it just woke up
  // on battery / plugged in & charging / plugged in & not charging (full, or held lower by the laptop's battery care)
  const mode = !b.ac ? 'battery' : b.charging ? 'charging' : 'full';
  if (!batSeg) batSeg = { mode, startT: sample.t, startPct: b.pct, fromAppStart: true, ...(mode === 'battery' ? { use: newUse() } : {}) };
  else if (mode !== batSeg.mode && !(batSeg.mode === 'charging' && mode === 'full')) {
    // plugged in / unplugged while it slept: nobody knows when exactly, so the old period ends where the sleep began
    const was = batSeg.mode, at = slept ? slept[0] : sample.t, pct = batSeg.lastPct ?? b.pct;
    logPeriod(batSeg, at, pct);
    if (was === 'battery') try { require('fs').writeFileSync(batNowFile(), 'null'); } catch {}
    batSeg = { mode, startT: mode === 'battery' ? sample.t : at, startPct: mode === 'battery' ? b.pct : slept ? pct : b.pct, fromAppStart: false, ...(mode === 'battery' ? { use: newUse() } : {}) };
    batPrev = null;
  } else if (mode === 'full' && batSeg.mode === 'charging') batSeg.fullAt = batSeg.fullAt || sample.t; // charged to full
  if (batSeg.mode === 'battery' && batSeg.use) {
    const u = batSeg.use;
    if (slept && batPrev) { u.sleep.push(slept); u.sleepDrop += Math.max(0, batPrev.pct - b.pct); }
    else addUse(u, {
      dt: batPrev && sample.screen !== 0 ? Math.min(90, (sample.t - batPrev.t) / 1000) : 0, front: sensors.use?.front, apps: sensors.use?.apps,
      cpuW: sample.cpu.power, gpuW: sample.gpu.power, cpuLoad: sample.cpu.load, gpuLoad: sample.gpu.load, rate: b.rate, pcW: sample.power?.system,
    });
  }
  batPrev = { t: sample.t, pct: b.pct };
  batSeg.lastPct = b.pct;
  batSeg.lastT = sample.t;
  if (sample.t - batNowSaved > 120000) saveBatNow(sample.t);
  addBatteryPoint(sample.t, b.pct, mode);
  // the period that is running now goes with every sample (the Laptop page shows it live)
  b.since = { mode: batSeg.mode, t: batSeg.startT, pct: batSeg.startPct, fromAppStart: batSeg.fromAppStart, fullAt: batSeg.fullAt || null };
}

// Battery history for the Laptop chart (hours, not just the last minutes): one point a minute, plus one whenever
// the % or plugged-in / charging changes. Kept 7 days in battery-history.json — [t, %, 'b' battery | 'c' charging | 'f' plugged, not charging]
const BAT_KEEP = 7 * 24 * 3600e3;
let batHist = null, batHistSaved = 0;
function batteryHistory() {
  if (!batHist) {
    try { batHist = JSON.parse(require('fs').readFileSync(path.join(store.dir, 'battery-history.json'), 'utf8')); } catch { batHist = []; }
  }
  return batHist;
}
function addBatteryPoint(t, pct, mode) {
  const h = batteryHistory();
  const s = mode === 'battery' ? 'b' : mode === 'charging' ? 'c' : 'f';
  const lastP = h[h.length - 1];
  const changed = !lastP || lastP[1] !== pct || lastP[2] !== s;
  if (!changed && t - lastP[0] < 60000) return;
  h.push([t, pct, s]);
  while (h.length && h[0][0] < t - BAT_KEEP) h.shift();
  // saved every 5 minutes and when you plug in / unplug (a crash loses at most a few minutes)
  if (t - batHistSaved > 300000 || (lastP && lastP[2] !== s)) {
    batHistSaved = t;
    try { require('fs').writeFileSync(path.join(store.dir, 'battery-history.json'), JSON.stringify(h)); } catch {}
  }
}

// Every 5 s, write what the app reads to diag.json (helps to find problems)
let lastDiag = 0;
function writeDiag(lite) {
  if (lite.t - lastDiag < (sensors.interval > 1000 ? 60000 : 5000)) return; // (in the background: once a minute)
  lastDiag = lite.t;
  try {
    require('fs').writeFileSync(path.join(store.dir, 'diag.json'), JSON.stringify({ status: status(), fps: fps.debug(), sample: lite, raw: sensors.raw || null }, null, 1));
  } catch {}
}

// ---------- The PC's parts (Specs page, phone)
async function fullSpecs() {
  const sp = await (specsPromise || (specsPromise = loadSpecs(store.dir)));
  // Every screen with its real resolution and refresh rate (Windows WMI only knows the main one)
  const primary = screen.getPrimaryDisplay().id;
  const displays = screen.getAllDisplays().map((d) => ({
    label: d.label || null,
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
    hz: Math.round(d.displayFrequency || 0) || null,
    scale: Math.round(d.scaleFactor * 100),
    primary: d.id === primary,
    internal: !!d.internal, // a laptop's own screen
    colorDepth: d.colorDepth || null,
  }));
  return sp ? { ...sp, displays } : null;
}

// ---------- IPC
function setupIpc() {
  ipcMain.handle('status', () => status());
  ipcMain.handle('history', () => history);
  ipcMain.handle('hotkeys:status', () => hotkeyStatus);
  // While you type a new shortcut, the old ones are paused so they don't fire
  // (and they come back by themselves when the window that asked for it closes or loads again)
  ipcMain.handle('hotkeys:pause', (e, paused) => {
    if (!paused) return registerHotkeys();
    hkPaused = true; globalShortcut.unregisterAll();
    if (hkSeen.has(e.sender)) return;
    hkSeen.add(e.sender);
    for (const ev of ['destroyed', 'did-start-navigation']) e.sender.on(ev, () => { if (hkPaused && !quitting) registerHotkeys(); });
  });
  ipcMain.handle('fancurves', () => curves.points());
  ipcMain.handle('specs', fullSpecs);
  ipcMain.handle('phone:status', () => phone.status());
  ipcMain.handle('phone:set', (_e, on) => phone.set(on === true));
  ipcMain.handle('phone:pair', (_e, kind) => phone.pair(kind === 'iphone' ? 'iphone' : ''));
  ipcMain.handle('phone:iphone', (_e, on) => phone.iphone(on === true));
  ipcMain.handle('phone:drop', (_e, id) => phone.drop(String(id)));
  ipcMain.handle('rec:state', () => recorder.state());
  ipcMain.handle('rec:toggle', () => {
    toggleRecording();
    return recorder.state();
  });
  ipcMain.handle('sessions:list', () => store.listSessions());
  ipcMain.handle('sessions:get', (_e, id) => store.getSession(id));
  ipcMain.handle('sessions:delete', (_e, id) => {
    // still recording it: stop first, or its next copy would bring it back (Undo gives the whole session back)
    if (recorder.active && recorder.state().id === id) {
      recorder.stop();
      recSound(false);
      broadcast('rec', recorder.state());
      updateTray();
    }
    return store.trashSession(id);
  }); // (Undo: sessions:restore, until SysPulse restarts)
  ipcMain.handle('sessions:restore', (_e, id) => store.restoreSession(id));
  ipcMain.handle('sessions:rename', (_e, id, name) => store.renameSession(id, name));
  ipcMain.handle('sessions:folder', () => shell.openPath(store.sessionsDir));
  // the screens you can put the overlay on (numbered like Windows' display settings: left to right)
  ipcMain.handle('displays:list', () => {
    const primary = screen.getPrimaryDisplay().id;
    return screen.getAllDisplays().sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y).map((d, i) => ({
      id: String(d.id), n: i + 1, label: d.label || null, primary: d.id === primary, internal: !!d.internal,
      res: `${Math.round(d.size.width * d.scaleFactor)} x ${Math.round(d.size.height * d.scaleFactor)}`,
      hz: Math.round(d.displayFrequency || 0) || null,
    }));
  });
  ipcMain.handle('sessions:tags', (_e, id, tags) => store.setTags(id, tags));
  // Screenshots for a session: you pick image files, they are copied next to the session
  ipcMain.handle('sessions:addShots', async (_e, id) => {
    const r = await dialog.showOpenDialog(mainWin, {
      title: 'Add screenshots to this session', properties: ['openFile', 'multiSelections'],
      defaultPath: app.getPath('pictures'), filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'] }],
    });
    return r.canceled ? null : store.addShots(id, r.filePaths);
  });
  ipcMain.handle('sessions:shot', (_e, id, name) => store.shotData(id, name));
  // Compare → comparison card: saved as a PDF or a PNG picture. The card is drawn on its own in a hidden window of
  // exactly its size (the picture at double size, so it stays sharp on a phone)
  ipcMain.handle('card:export', async (_e, { html, w, h, type, name }) => {
    const pdf = type === 'pdf';
    const file = `${String(name || 'SysPulse comparison').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'SysPulse comparison'}.${pdf ? 'pdf' : 'png'}`;
    const r = await dialog.showSaveDialog(mainWin, {
      title: pdf ? 'Save the card as a PDF' : 'Save the card as a picture',
      defaultPath: path.join(app.getPath(pdf ? 'documents' : 'pictures'), file),
      filters: [pdf ? { name: 'PDF', extensions: ['pdf'] } : { name: 'PNG picture', extensions: ['png'] }],
    });
    if (r.canceled || !r.filePath) return null;
    const k = pdf ? 1 : 2;
    // (a window can't be taller than the screen, so a tall card is photographed in pieces that are joined after)
    const W = Math.ceil(w * k), H = Math.ceil(h * k), VH = Math.min(H, 900);
    const win = new BrowserWindow({ show: false, width: W, height: pdf ? 900 : VH, useContentSize: true,
      webPreferences: { offscreen: !pdf, zoomFactor: k } });
    try {
      // (from a temporary file, not a data: address — no size limit)
      const tmp = path.join(app.getPath('temp'), `syspulse-card-${Date.now()}.html`);
      require('fs').writeFileSync(tmp, html);
      try { await win.loadFile(tmp); } finally { require('fs').rmSync(tmp, { force: true }); }
      await new Promise((res) => setTimeout(res, 400)); // (fonts)
      const data = pdf ? await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })
        : (await captureTall(win, W, H, VH, k)).toPNG();
      require('fs').writeFileSync(r.filePath, data);
      return r.filePath;
    } finally {
      win.destroy();
    }
  });
  const toClipboard = async (img) => {
    const { clipboard, ClipboardItem } = require('electron');
    if (clipboard.writeImage) clipboard.writeImage(img); // (Electron before 44)
    else await clipboard.write([new ClipboardItem({ 'image/png': new Blob([img.toPNG()], { type: 'image/png' }) })]);
  };
  // the Wrapped as a picture, drawn by the page
  ipcMain.handle('wrap:copy', async (_e, png) => {
    const img = require('electron').nativeImage.createFromBuffer(Buffer.from(png));
    if (img.isEmpty()) throw new Error('no picture');
    await toClipboard(img);
    return true;
  });
  // the card as a picture on the clipboard (Ctrl+V in Discord, Messenger, …)
  ipcMain.handle('card:copy', async (_e, { html, w, h }) => {
    const k = 2, W = Math.ceil(w * k), H = Math.ceil(h * k), VH = Math.min(H, 900);
    const win = new BrowserWindow({ show: false, width: W, height: VH, useContentSize: true, webPreferences: { offscreen: true, zoomFactor: k } });
    try {
      const tmp = path.join(app.getPath('temp'), `syspulse-card-${Date.now()}.html`);
      require('fs').writeFileSync(tmp, html);
      try { await win.loadFile(tmp); } finally { require('fs').rmSync(tmp, { force: true }); }
      await new Promise((res) => setTimeout(res, 400)); // (fonts)
      const img = await captureTall(win, W, H, VH, k);
      await toClipboard(img);
      return true;
    } finally {
      win.destroy();
    }
  });
  ipcMain.handle('file:show', (_e, p) => shell.showItemInFolder(String(p)));
  ipcMain.handle('sessions:delShot', (_e, id, name) => store.deleteShot(id, name));
  ipcMain.handle('settings:get', () => store.settings);
  ipcMain.handle('settings:set', (_e, patch) => {
    const was = deskWidget?.now();
    const s = store.setSettings(patch);
    if (patch.overlay && 'visible' in patch.overlay) setOverlayVisible(patch.overlay.visible);
    // (the corner can change with the style too: each style keeps its own)
    if (patch.overlay && ('position' in patch.overlay || 'screen' in patch.overlay || 'style' in patch.overlay || 'styles' in patch.overlay)) placeOverlay();
    if (patch.hotkeys) registerHotkeys();
    if ('appColor' in patch && mainWin && !mainWin.isDestroyed()) {
      const bar = barOf(s.appColor);
      try { glassTint(s.appColor); if (WIN_GLASS) mainWin.setBackgroundMaterial(isGlass(s.appColor) ? 'acrylic' : 'none'); mainWin.setTitleBarOverlay({ ...bar, height: 38 }); mainWin.setBackgroundColor(backOf(s.appColor)); } catch {}
    }
    send(overlay, 'settings', s);
    deskWidget?.settings(s, patch, was);
    // keep the main window and the quick panel in sync with each other
    if (_e.sender !== mainWin?.webContents) send(mainWin, 'settings', s);
    if (_e.sender !== panel?.webContents) send(panel, 'settings', s);
    return s;
  });
  ipcMain.handle('panel:close', () => closePanel());
  ipcMain.on('overlay:size', () => {}); // (old versions resized the window here)
  // ---- Clean uninstall
  const fs = require('fs');
  const desktopLnk = () => path.join(app.getPath('desktop'), 'SysPulse.lnk');
  const oldDesktopLnk = () => path.join(app.getPath('desktop'), 'CoolPulse.lnk'); // from before the rename
  const appDir = () => (app.isPackaged ? path.dirname(process.execPath) : null);
  const appDirIsOurs = () => {
    const d = appDir();
    if (!d) return false;
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(d, 'resources', 'app', 'package.json'), 'utf8'));
      return pkg.name === 'syspulse' && fs.existsSync(path.join(d, 'SysPulse.exe'));
    } catch {
      return false;
    }
  };
  ipcMain.handle('uninstall:info', () => ({
    packaged: app.isPackaged,
    appDir: appDirIsOurs() ? appDir() : null,
    devDir: app.isPackaged ? null : app.getAppPath(),
    dataDir: store.dir,
    shortcut: fs.existsSync(desktopLnk()) || fs.existsSync(oldDesktopLnk()),
    pawnio: fs.existsSync('C:\\Program Files\\PawnIO\\uninstall.exe'),
  }));
  // opts = { data, shortcut, app, pawnio } — what to remove
  ipcMain.handle('uninstall:run', (_e, opts) => {
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const lines = [
      '$ErrorActionPreference = "SilentlyContinue"',
      `Wait-Process -Id ${process.pid} -Timeout 30`, // wait until SysPulse has closed
      'Start-Sleep -Seconds 1',
      // Deletes a folder; if some files are still in use (SysPulse's helper processes closing), stop those and try again
      'function Remove-Folder($dir) {',
      '  for ($i = 0; $i -lt 20 -and (Test-Path -LiteralPath $dir); $i++) {',
      '    Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like "$dir*" -or $_.CommandLine -like "*$dir*" } | Where-Object { $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }',
      '    Remove-Item -LiteralPath $dir -Recurse -Force',
      '    if (Test-Path -LiteralPath $dir) { Start-Sleep -Milliseconds 500 }',
      '  }',
      '}',
    ];
    // only folders that are really SysPulse's
    if (opts.data && /syspulse$/i.test(store.dir)) {
      lines.push(`Remove-Folder ${q(store.dir)}`);
      if (fs.existsSync(OLD_DATA_DIR)) lines.push(`Remove-Folder ${q(OLD_DATA_DIR)}`); // the old CoolPulse data folder
    }
    if (opts.shortcut) {
      lines.push(`Remove-Item -LiteralPath ${q(desktopLnk())} -Force`);
      lines.push(`Remove-Item -LiteralPath ${q(oldDesktopLnk())} -Force`);
    }
    if (opts.app && appDirIsOurs()) {
      lines.push(`Remove-Folder ${q(appDir())}`);
      lines.push(`schtasks.exe /Delete /TN ${TASK} /F | Out-Null`); // "Start with Windows", if you had turned it on
      lines.push(`schtasks.exe /Delete /TN '${OPEN_TASK}' /F | Out-Null`); // "Ask for administrator rights only once"
    }
    if (opts.pawnio) {
      // PawnIO's own uninstaller (it may ask you to confirm)
      lines.push("$u = 'C:\\Program Files\\PawnIO\\uninstall.exe'", 'if (Test-Path $u) { Start-Process -FilePath $u -Wait }');
    }
    lines.push('Remove-Item -LiteralPath $PSCommandPath -Force');
    if (!process.env.SYSPULSE_SHOT) {
      lines.push('Add-Type -AssemblyName PresentationFramework', "[System.Windows.MessageBox]::Show('SysPulse was removed from this PC.', 'SysPulse') | Out-Null");
    }
    const script = path.join(app.getPath('temp'), `syspulse-uninstall-${Date.now()}.ps1`);
    fs.writeFileSync(script, '\uFEFF' + lines.join('\r\n'), 'utf8');
    // Start the clean-up through WMI, so it is NOT a child of SysPulse: Windows would otherwise
    // close it together with SysPulse before it could delete anything.
    const cmdLine = `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${script}"`;
    const launcher = spawn('powershell.exe', ['-NoProfile', '-Command',
      `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${q(cmdLine)} } | Out-Null`], { windowsHide: true });
    launcher.on('exit', () => setTimeout(quitApp, 300));
    return true;
  });

  // Puts a "SysPulse" icon on the desktop that starts the app as administrator
  ipcMain.handle('shortcut:create', () => {
    const lnk = path.join(app.getPath('desktop'), 'SysPulse.lnk');
    const psExe = path.join(process.env.WINDIR || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const args = app.isPackaged
      ? `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command "Start-Process -FilePath '${process.execPath.replace(/'/g, "''")}'"`
      : `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "${path.join(app.getAppPath(), 'helpers', 'start.ps1')}"`;
    const ok = shell.writeShortcutLink(lnk, 'create', {
      target: psExe, args, icon: ICON, iconIndex: 0, description: 'SysPulse — PC monitor and in-game overlay', cwd: path.dirname(process.execPath),
    });
    // the new SysPulse shortcut replaces the old CoolPulse one
    if (ok) try { fs.rmSync(oldDesktopLnk(), { force: true }); } catch {}
    return ok;
  });
  ipcMain.handle('open:external', (_e, url) => {
    // only official pages (driver / tool downloads) and the Windows Update settings page
    const ok = /^https:\/\/([a-z0-9-]+\.)*(github\.com|pawnio\.eu|nvidia\.com|amd\.com|msi\.com|samsung\.com|solidigm\.com|intel\.com|corsair\.com|crucial\.com|wd\.com|kingston\.com|seagate\.com|asus\.com|gigabyte\.com|asrock\.com|realtek\.com|dell\.com|hp\.com|lenovo\.com|acer\.com|razer\.com|microsoft\.com|samsung\.com|huawei\.com|xiaomi\.com|skroutz\.gr)\//i.test(url) || url === 'ms-settings:windowsupdate';
    if (ok) shell.openExternal(url);
  });
  // ---- Start with Windows (Setup switch, OFF unless you turn it on — SysPulse never turns it on by itself)
  ipcMain.handle('battery:history', () => (store ? batteryHistory() : []));
  ipcMain.handle('screentime:get', (_e, from, to) => (screenTime ? screenTime.get(String(from), String(to)) : { first: null, days: {} }));
  ipcMain.handle('wrap:data', () => forPhone.wrapData());
  ipcMain.handle('wrap:keep', (_e, w) => wrapLog.keep(w));
  ipcMain.handle('wrap:drop', (_e, id) => wrapLog.drop(String(id)));
  ipcMain.handle('apptime:get', (_e, from, to) => (appTime ? appTime.get(String(from), String(to)) : { since: null, days: {} }));
  ipcMain.handle('battery:log', () => (store ? batteryLog().slice().reverse() : [])); // newest first
  ipcMain.handle('autostart:get', () => autostartGet());
  ipcMain.handle('autostart:set', async (_e, on) => {
    const r = on ? await autostartCreate() : await autostartDelete();
    if (r.ok) store.setSettings({ autostart: !!on });
    return { ...r, ...(await autostartGet()) };
  });
  // ---- Ask for administrator rights only once (Setup switch, OFF unless you turn it on)
  ipcMain.handle('adminonce:get', () => adminOnceGet());
  ipcMain.handle('adminonce:set', async (_e, on) => {
    const r = on ? await adminOnceCreate() : await adminOnceDelete();
    if (r.ok) store.setSettings({ adminOnce: !!on });
    return { ...r, ...(await adminOnceGet()) };
  });
  // ---- New version on GitHub? (Setup → "Check for new versions"; on by default, a check now and then)
  ipcMain.handle('update:get', () => updateInfo);
  ipcMain.handle('update:check', () => checkUpdates(true));
  ipcMain.handle('update:install', () => installUpdate());
  ipcMain.handle('update:done', () => { const d = updateDone; updateDone = null; return d && { result: d, version: app.getVersion() }; });
  ipcMain.handle('restart:admin', () => restartAsAdmin());
  ipcMain.handle('app:background', () => { if (mainWin) mainWin.close(); });
}

// ---------- Start with Windows
// A Windows "scheduled task" that runs when you sign in. It can start SysPulse as administrator (needed for FPS
// and the motherboard sensors) WITHOUT the "Do you want to allow…" prompt every time — the usual "Startup"
// folder can't do that. It is created only when you turn the switch on in Setup and deleted when you turn it off.
const TASK = 'SysPulse';
function schtasks(args) {
  return new Promise((resolve) => {
    const p = spawn('schtasks.exe', args, { windowsHide: true });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', () => resolve({ code: -1, out }));
    p.on('exit', (code) => resolve({ code, out }));
  });
}
function autostartTarget() {
  // the portable SysPulse.exe — or, while developing, Electron + the app folder
  return app.isPackaged
    ? { cmd: process.execPath, args: '--background' }
    : { cmd: process.execPath, args: `"${app.getAppPath()}" --background` };
}
async function autostartGet() {
  const r = await schtasks(['/Query', '/TN', TASK, '/XML']);
  if (r.code !== 0) return { enabled: false };
  // does it still start THIS copy of SysPulse? (you may have moved the folder)
  const cmd = autostartTarget().cmd.replace(/&/g, '&amp;').toLowerCase();
  return { enabled: true, here: r.out.toLowerCase().includes(cmd) };
}
async function autostartCreate() {
  return createTask(TASK, autostartTarget(), 'Starts SysPulse in the background when you sign in. Turn it off in SysPulse: Setup, Start with Windows.', true);
}
// A task that starts SysPulse as administrator: at sign-in (Start with Windows), or only when asked (Ask only once)
async function createTask(name, t, description, atLogon) {
  const fs = require('fs');
  const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const user = `${process.env.USERDOMAIN || ''}${process.env.USERDOMAIN ? '\\' : ''}${process.env.USERNAME || ''}`;
  // only for YOUR sign-in; also on battery (laptops); never stopped after a time limit; normal priority
  const xml = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>${x(description)}</Description></RegistrationInfo>
  ${atLogon ? `<Triggers><LogonTrigger><Enabled>true</Enabled><UserId>${x(user)}</UserId><Delay>PT10S</Delay></LogonTrigger></Triggers>` : ''}
  <Principals><Principal id="Author"><UserId>${x(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>${atLogon ? 'IgnoreNew' : 'Parallel'}</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
  </Settings>
  <Actions Context="Author"><Exec><Command>${x(t.cmd)}</Command><Arguments>${x(t.args)}</Arguments><WorkingDirectory>${x(path.dirname(t.cmd))}</WorkingDirectory></Exec></Actions>
</Task>`;
  const file = path.join(app.getPath('temp'), `syspulse-task-${Date.now()}.xml`);
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(xml.replace(/\n/g, '\r\n'), 'utf16le')]));
  const r = await schtasks(['/Create', '/TN', name, '/XML', file, '/F']);
  try { fs.rmSync(file, { force: true }); } catch {}
  if (r.code === 0) return { ok: true };
  return { ok: false, needsAdmin: /access is denied|denied|0x80070005/i.test(r.out), error: r.out.trim().slice(0, 300) };
}
async function autostartDelete() {
  const r = await schtasks(['/Delete', '/TN', TASK, '/F']);
  if (r.code === 0) return { ok: true };
  const gone = (await autostartGet()).enabled === false;
  return gone ? { ok: true } : { ok: false, needsAdmin: /denied|0x80070005/i.test(r.out), error: r.out.trim().slice(0, 300) };
}

// ---------- Ask for administrator rights only once (Setup switch, OFF unless you turn it on)
// Windows asks "Do you want to allow…?" every time SysPulse opens. With this on, a Windows task (made once,
// while SysPulse already has the rights) starts it as administrator without asking — the same way
// "Start with Windows" does. The taskbar / desktop icons start SysPulse normally; it then runs this task.
const OPEN_TASK = 'SysPulse Open';
function openTaskTarget() {
  return app.isPackaged
    ? { cmd: process.execPath, args: '--elevated --front' }
    : { cmd: process.execPath, args: `"${app.getAppPath()}" --elevated --front` };
}
async function adminOnceGet() {
  const r = await schtasks(['/Query', '/TN', OPEN_TASK, '/XML']);
  if (r.code !== 0) return { enabled: false };
  // does it start THIS copy of SysPulse? (you may have moved the folder)
  const xml = r.out.toLowerCase();
  const esc = (v) => v.replace(/&/g, '&amp;').toLowerCase();
  const here = xml.includes(esc(process.execPath)) && (app.isPackaged || xml.includes(esc(app.getAppPath())));
  return { enabled: true, here };
}
const adminOnceCreate = () => createTask(OPEN_TASK, openTaskTarget(), 'Opens SysPulse as administrator without asking every time. Turn it off in SysPulse: Setup, Ask for administrator rights only once.', false);
async function adminOnceDelete() {
  const r = await schtasks(['/Delete', '/TN', OPEN_TASK, '/F']);
  if (r.code === 0 || (await adminOnceGet()).enabled === false) return { ok: true };
  return { ok: false, needsAdmin: /denied|0x80070005/i.test(r.out), error: r.out.trim().slice(0, 300) };
}

function restartAsAdmin() {
  const exe = process.execPath.replace(/'/g, "''");
  const appPath = app.getAppPath().replace(/'/g, "''");
  const args = app.isPackaged ? ` -ArgumentList '--elevated'` : ` -ArgumentList '"${appPath}"','--elevated'`;
  app.releaseSingleInstanceLock();
  const ps = spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${exe}'${args} -Verb RunAs`], { windowsHide: true });
  return new Promise((resolve) => {
    ps.on('exit', (code) => {
      if (code === 0) {
        app.quit();
        resolve(true);
      } else {
        app.requestSingleInstanceLock(); // you pressed "No" on the Windows prompt
        resolve(false);
      }
    });
  });
}

// ---------- Ask for administrator rights every time SysPulse opens (FPS, CPU temperature, fans and drives need them).
// Opened without them (double-click on SysPulse.exe, the taskbar, …): start a copy WITH them — Windows asks
// "Do you want to allow…?" — and close this one. Press "No" and SysPulse simply keeps going without them.
// (Start SysPulse.bat, the desktop icon and "Start with Windows" already start it as administrator: no second question.)
function isAdmin() {
  const { spawnSync } = require('child_process');
  // both only work as administrator (two checks, in case a Windows service one of them needs is turned off)
  const ok = (cmd, args) => { try { return spawnSync(cmd, args, { windowsHide: true, timeout: 4000 }).status === 0; } catch { return false; } };
  return ok('fltmc.exe', []) || ok('net.exe', ['session']);
}
async function elevateAtStart() {
  if (process.env.SYSPULSE_SHOT || process.argv.includes('--elevated') || isAdmin()) return false;
  // "Ask only once" is on: start through the task (no question) and close this one
  const t = await adminOnceGet().catch(() => ({ enabled: false }));
  if (t.enabled && t.here) {
    app.releaseSingleInstanceLock(); // (so the copy the task starts can take over)
    if ((await schtasks(['/Run', '/TN', OPEN_TASK])).code === 0) { app.quit(); return true; }
    app.requestSingleInstanceLock(); // the task didn't start: ask Windows as before
  }
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const args = [...(app.isPackaged ? [] : [`"${app.getAppPath()}"`]), '--elevated', ...(process.argv.includes('--background') ? ['--background'] : [])];
  app.releaseSingleInstanceLock(); // (so the new copy can start)
  const ps = spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath ${q(process.execPath)} -ArgumentList ${args.map(q).join(',')} -Verb RunAs`], { windowsHide: true });
  return new Promise((resolve) => {
    ps.on('error', () => { app.requestSingleInstanceLock(); resolve(false); });
    ps.on('exit', (code) => {
      if (code === 0) { app.quit(); resolve(true); } // the copy with administrator rights is starting
      else { app.requestSingleInstanceLock(); resolve(false); } // "No" on the Windows question: go on without
    });
  });
}

// ---------- start
app.whenReady().then(async () => {
  if (await elevateAtStart()) return;
  store = new Store(app.getPath('userData'));
  store.emptyTrash(); // (sessions deleted last time: Undo was only until now)
  // older sessions saved uncompressed: compress them once, a little after the start (about 8x smaller)
  setTimeout(() => { try { store.compactOld(); } catch {} }, 8000);
  recorder = new Recorder(store);
  curves = new FanCurves(store.dir);
  peaks = new Peaks(store.dir);
  screenTime = new ScreenTime(store.dir);
  appTime = new AppTime(store.dir);
  wrapLog = new (require('./wraplog').WrapLog)(store.dir);
  if (!appTime.seeded) setTimeout(seedAppTime, 12000); // (once: the games of the sessions you already had)
  const { PhoneData } = require('./phonedata');
  forPhone = new PhoneData({ store, peaks, curves, screenTime, appTime, wrap: wrapLog, sensors, specs: fullSpecs, last: () => history[history.length - 1] || null, rec: () => recorder.state(), version: app.getVersion(), newest: () => (updateInfo?.ok ? updateInfo.latest : null) });
  phone = require('./phonelink').createPhoneLink({ dir: store.dir, onLook: () => { phoneLook = Date.now(); }, data: forPhone });
  phone.begin().catch(() => {}); // (only if you turned it on)
  setupIpc();
  watchOpenSignal();
  if (updateHere()) updateDone = require('./updates').afterStart(resDir());
  setTimeout(fixOldSessions, 3000); // (once: older sessions get the smarter bottleneck too)
  setTimeout(() => checkUpdates(), 20000);
  setInterval(() => { if (!updateBusy) checkUpdates(); }, 30 * 60000);
  // You turned on "Start with Windows" and then moved the SysPulse folder: point the task at this copy
  // (only if YOU turned it on — it is never created otherwise)
  if (store.settings.autostart === true && !process.env.SYSPULSE_SHOT) {
    autostartGet().then((a) => { if (a.enabled && !a.here) autostartCreate(); }).catch(() => {});
  }
  if (store.settings.adminOnce === true && !process.env.SYSPULSE_SHOT) {
    adminOnceGet().then((a) => { if (a.enabled && !a.here) adminOnceCreate(); }).catch(() => {});
  }

  createTray();
  // (only "Start with Windows" starts it hidden; the old "Start in background" setting was removed)
  const startHidden = process.argv.includes('--background');
  const useSplash = store.settings.splash !== false && !startHidden;
  if (!startHidden) createMain(!useSplash);
  createOverlay();
  deskWidget = require('./deskwidget').createDeskWidget({ store, ui: UI, preload: PRELOAD, data: () => forPhone.widget(), toDesktop: (h) => sensors.toDesktop(h), openMain: openMainFront,
    changed: (st) => send(mainWin, 'settings', st), awake: () => history[history.length - 1]?.screen !== 0 });
  deskWidget.sync();
  watchScreens();
  watchPower();
  if (useSplash) {
    createSplash();
    const t0 = Date.now();
    let gotSample = false;
    sensors.once('sample', () => (gotSample = true));
    const check = setInterval(() => {
      const elapsed = Date.now() - t0;
      if ((elapsed > 4900 && gotSample) || elapsed > 12000) {
        clearInterval(check);
        if (mainWin) {
          mainWin.show();
          mainWin.focus();
        }
        if (splash && !splash.isDestroyed()) splash.close();
        splash = null;
      }
    }, 100);
  }

  // Read the specs in the background soon after start (takes ~10 s), so the Specs page opens ready
  setTimeout(() => { if (!specsPromise) specsPromise = loadSpecs(store.dir); }, 3000);

  sensors.on('sample', onSample);
  sensors.once('static', () => deskWidget?.toDesktop()); // (the helper that puts it on the desktop is ready now)
  sensors.on('static', (s) => broadcast('static', s));
  sensors.start();

  registerHotkeys();

  // Developer check: SYSPULSE_SHOT=<folder> saves screenshots of every window, then quits
  const shotDir = process.env.SYSPULSE_SHOT;
  if (shotDir) {
    const fs = require('fs');
    const snap = async (win, name) => {
      if (!win || win.isDestroyed()) return;
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(shotDir, name + '.png'), img.toPNG());
    };
    if (process.env.SYSPULSE_SHOT_REC) {
      setTimeout(toggleRecording, 3000);
      setTimeout(toggleRecording, 10000);
    }
    // Uninstall test: removes ONLY the app folder of a throw-away portable copy
    if (process.env.SYSPULSE_SHOT_UNINSTALL && app.isPackaged) {
      setTimeout(() => mainWin && mainWin.webContents.executeJavaScript(`window.cp.uninstall({ app: true, data: false, shortcut: false, pawnio: false })`), 6000);
    }
    if (process.env.SYSPULSE_SHOT_PANEL) setTimeout(togglePanel, 4000);
    if (process.env.SYSPULSE_SHOT_PAGE) {
      setTimeout(() => mainWin && mainWin.webContents.executeJavaScript(`document.querySelector('[data-page=${process.env.SYSPULSE_SHOT_PAGE}]').click()`), 8000);
    }
    setTimeout(() => snap(splash, 'splash-1'), 1200);
    setTimeout(() => snap(splash, 'splash-2'), 4200);
    setTimeout(async () => {
      await snap(mainWin, 'main');
      await snap(overlay, 'overlay');
      await snap(panel, 'panel');
      fs.writeFileSync(path.join(shotDir, 'overlay-bounds.json'), JSON.stringify({ got: overlay.getBounds() }));
      fs.writeFileSync(path.join(shotDir, 'last.json'), JSON.stringify({ status: status(), sample: history[history.length - 1] }, null, 1));
    }, 11000);
    setTimeout(() => app.quit(), 12500);
  }

  // Keep the overlay above games that grab "always on top" themselves
  setInterval(() => {
    if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.moveTop();
  }, 3000);
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (recorder && recorder.active) recorder.stop();
  if (curves) curves.save();
  if (peaks) peaks.save();
  if (phone) phone.stop();
  sensors.stop();
  fps.stop();
});

app.on('second-instance', (_e, argv) => { if (!argv.includes('--background')) openMainFront(); });
// Don't quit when the main window closes — the overlay and the tray keep running
app.on('window-all-closed', () => {});
app.on('before-quit', () => {
  quitting = true;
  if (screenTime) screenTime.save();
  if (appTime) appTime.save();
  if (wrapLog) wrapLog.save();
  if (deskWidget) deskWidget.stop();
  saveBatNow();
  // (the last minutes of battery history too)
  if (batHist && store) try { require('fs').writeFileSync(path.join(store.dir, 'battery-history.json'), JSON.stringify(batHist)); } catch {}
});
