// Reads a game's graphics settings from its own settings file (read-only — it never changes anything,
// and it never touches the running game, so anti-cheat has nothing to complain about).
// Every game keeps them somewhere else, so each family of games has its own small reader.
// read('FortniteClient-Win64-Shipping') -> { game, file, items: [{ k: 'Resolution', v: '2560 x 1440' }, …] } or null
const fs = require('fs');
const path = require('path');
const os = require('os');

const HOME = os.homedir();
const LOCAL = process.env.LOCALAPPDATA || path.join(HOME, 'AppData', 'Local');
const ROAMING = process.env.APPDATA || path.join(HOME, 'AppData', 'Roaming');
// "Documents" can be moved (another disk, OneDrive…): ask Windows where it is, and try the usual places too
const winDocs = () => { try { return process.versions.electron ? require('electron').app.getPath('documents') : null; } catch { return null; } };
const DOCS = [...new Set([winDocs(), path.join(HOME, 'Documents'), path.join(HOME, 'OneDrive', 'Documents'), path.join(HOME, 'OneDrive', 'Έγγραφα')])].filter((p) => p && fs.existsSync(p));
// "Saved Games" can be moved the same way. Windows keeps its place in the registry (saved to a file: that keeps Greek letters right).
let savedDirs = null;
const savedGamesIn = (reg) => /"\{4C5C32FF-BB9D-43B0-B5B4-2D72E54EAAA4\}"="([^"]+)"/i.exec(reg || '')?.[1].replace(/\\\\/g, '\\') || null;
function savedGames() {
  if (savedDirs) return savedDirs;
  let moved = null;
  const tmp = path.join(os.tmpdir(), `syspulse-folders-${process.pid}.reg`);
  try {
    require('child_process').spawnSync('reg', ['export', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Folders', tmp, '/y'], { windowsHide: true, timeout: 3000 });
    moved = savedGamesIn(fs.readFileSync(tmp, 'utf16le'));
  } catch {}
  try { fs.rmSync(tmp, { force: true }); } catch {}
  return (savedDirs = [...new Set([moved, path.join(HOME, 'Saved Games')].filter(Boolean))]);
}

const read = (f) => { try { return fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); } catch { return null; } };
const exists = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const newest = (files) => files.filter(exists).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] || null;
const inDocs = (...parts) => DOCS.map((d) => path.join(d, ...parts));
const onOff = (v) => (v == null ? null : /^(1|true|on|enabled)$/i.test(String(v).trim()) ? 'On' : 'Off');
const pct = (v) => (v == null || v === '' || isNaN(v) ? null : `${Math.round(Number(v) * (Number(v) <= 4 ? 100 : 1))}%`);
const level = (names) => (v) => (v == null || v === '' ? null : names[Number(v)] ?? `Level ${v}`);
const push = (items, k, v) => { if (v != null && v !== '' && !/^(undefined|null)$/.test(String(v))) items.push({ k, v: String(v) }); };

// ---- "Every setting in the game's file": the game's own names, just made readable
// ("bUseVSync" -> "Use V Sync", "ShadowQuality" -> "Shadow Quality", true/false -> On/Off). Sound, mouse,
// controls, language… are left out — only things about the picture.
const prettyKey = (k) => String(k).replace(/^(sg\.|GstRender\.|setting\.)/, '').replace(/^b(?=[A-Z])/, '').replace(/_/g, ' ')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
const prettyVal = (v) => {
  const s = String(v).trim();
  if (/^(true|false)$/i.test(s)) return /true/i.test(s) ? 'On' : 'Off';
  if (/^-?\d+\.\d+$/.test(s)) return String(Math.round(Number(s) * 1000) / 1000);
  return s.replace(/^kSetting(Level|API)_/, '');
};
const SKIP = /audio|sound|volume|voice|music|mouse|sensitiv|keybind|language|subtitle|chat|controller|gamepad|invert|crosshair|^last|benchmark|version|guid|account|region|telemetry|tutorial|replay|locker|samsung|mobile|cosmetic|notification|discovery|qualcomm|^arm|crash|debug|filtersbytag/i;
// for files that mix the picture with other things (HUD, menus…): names that are about the picture
const GFX = /quality|resolution|display|fullscreen|window|vsync|fps|frame|dlss|fsr|xess|nvidia|reflex|shadow|texture|ray|anti|alias|filter|blur|depth|detail|particle|light|occlusion|volumetric|tessellation|hdr|sharp|upscal|bloom|grain|fov|fieldofview|refresh|monitor|render|streaming|lod|reflection|water|weather|terrain|model|foliage|vram|gpu|rhi|brightness|gamma|nanite|lumen|scale/i;
const rawList = (obj, keep = () => true) => Object.entries(obj || {})
  .filter(([k, v]) => v != null && v !== '' && !SKIP.test(k) && keep(k)).map(([k, v]) => ({ k: prettyKey(k), v: prettyVal(v) }));
// all <Tag value="x" /> and <tag>text</tag> inside one <section> of an XML settings file
function xmlSection(text, sec) {
  const m = new RegExp(`<${sec}>([\\s\\S]*?)</${sec}>`, 'i').exec(text || '');
  const out = {};
  if (!m) return out;
  for (const x of m[1].matchAll(/<(\w+)\s+value="([^"]*)"\s*\/>|<(\w+)>([^<]*)<\/\3>/g)) out[x[1] || x[3]] = x[2] ?? x[4];
  return out;
}

// ---------- Unreal Engine 4/5 (Fortnite, Valorant, PUBG, Palworld, many more): GameUserSettings.ini
function iniSections(text) {
  const out = {};
  let sec = '';
  for (const line of text.split(/\r?\n/)) {
    const m = /^\[(.+)\]\s*$/.exec(line);
    if (m) { sec = m[1]; out[sec] = out[sec] || {}; continue; }
    const kv = /^([^=;]+)=(.*)$/.exec(line);
    if (kv) (out[sec] = out[sec] || {})[kv[1].trim()] = kv[2].trim();
  }
  return out;
}
const UE_Q = ['Low', 'Medium', 'High', 'Epic', 'Cinematic'];
function unrealFile(proc) {
  const base = proc.replace(/(-Win64-Shipping|-WinGDK-Shipping|-Win64-Test)$/i, '');
  const names = [...new Set([base, base.replace(/Client$/i, ''), base.replace(/Client$/i, '') + 'Game', base + 'Game'])];
  const files = [];
  for (const n of names) for (const sub of ['Windows', 'WindowsClient', 'WindowsNoEditor', 'WinGDK'])
    files.push(path.join(LOCAL, n, 'Saved', 'Config', sub, 'GameUserSettings.ini'));
  return newest(files);
}
function readUnreal(file) {
  const ini = iniSections(read(file) || '');
  const g = Object.entries(ini).find(([s]) => /GameUserSettings$/i.test(s))?.[1] || {};
  const sg = ini.ScalabilityGroups || {};
  const items = [];
  if (g.ResolutionSizeX) push(items, 'Resolution', `${g.ResolutionSizeX} x ${g.ResolutionSizeY}`);
  push(items, 'Display mode', { 0: 'Fullscreen', 1: 'Windowed fullscreen (borderless)', 2: 'Windowed' }[g.FullscreenMode]);
  push(items, 'V-Sync', onOff(g.bUseVSync));
  if (g.FrameRateLimit != null) push(items, 'Frame rate limit', Number(g.FrameRateLimit) > 0 ? `${Math.round(Number(g.FrameRateLimit))} FPS` : 'Unlimited');
  push(items, '3D resolution', sg['sg.ResolutionQuality'] ? `${Math.round(Number(sg['sg.ResolutionQuality']))}%` : null);
  // game-specific extras that many UE games write (Fortnite: DLSS, ray tracing, DirectX version…)
  for (const [k, v] of Object.entries(g)) {
    if (/AntiAliasingMethod$/i.test(k)) push(items, 'Anti-aliasing / upscaling', v);
    // (the DLSS level number isn't confirmed for Fortnite, so only "DLSS" is shown via the anti-aliasing method)
    else if (/FrameGeneration/i.test(k)) push(items, 'Frame generation', onOff(v));
    else if (/^bRayTracing$/i.test(k)) push(items, 'Ray tracing', onOff(v));
  }
  const rhi = ini.D3DRHIPreference?.PreferredRHI;
  push(items, 'Graphics API', rhi ? rhi.toUpperCase().replace('DX', 'DirectX ') : null);
  const SG = [['View distance', 'ViewDistance'], ['Anti-aliasing quality', 'AntiAliasing'], ['Shadows', 'Shadow'], ['Global illumination', 'GlobalIllumination'],
    ['Reflections', 'Reflection'], ['Post processing', 'PostProcess'], ['Textures', 'Texture'], ['Effects', 'Effects'], ['Foliage', 'Foliage'], ['Shading', 'Shading']];
  for (const [k, n] of SG) push(items, k, level(UE_Q)(sg[`sg.${n}Quality`]));
  items.raw = [...rawList(g, (k) => GFX.test(k)), ...rawList(sg), ...rawList(ini.D3DRHIPreference)];
  return items;
}

// ---------- Frostbite (Battlefield, Star Wars Battlefront): Documents\<game>\settings\PROFSAVE_profile
const FROSTBITE = { bf6: 'Battlefield 6', bf2042: 'Battlefield 2042', bf1: 'Battlefield 1', bfv: 'Battlefield V', bf4: 'Battlefield 4',
  starwarsbattlefront: 'STAR WARS Battlefront', starwarsbattlefrontii: 'STAR WARS Battlefront II' };
function frostbiteFile(folder) {
  const files = [];
  // Battlefield: PROFSAVE_profile, Star Wars Battlefront: ProfileOptions_profile; the Steam version keeps them one folder
  // deeper. Battlefield 6 has TWO: PROFSAVE_profile (campaign) and PROFSAVEbf6mp_profile (multiplayer) — the game writes
  // the one you are playing, so the most recently saved one is the right one.
  const isProfile = (n) => /^(PROFSAVE|ProfileOptions)\w*_profile$/i.test(n);
  for (const d of inDocs(folder, 'settings')) {
    try {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.isFile() && isProfile(e.name)) files.push(path.join(d, e.name));
        if (e.isDirectory()) try { for (const n of fs.readdirSync(path.join(d, e.name))) if (isProfile(n)) files.push(path.join(d, e.name, n)); } catch {}
      }
    } catch {}
  }
  return newest(files);
}
// Games whose quality numbers are NOT the usual 0 Low … 4 Overkill: their quality levels are not shown, so nothing
// wrong is shown (Battlefield 6: "Effects 1" is High in its menu). Add a game here once its scale is checked in its menu.
const FROSTBITE_UNKNOWN_LEVELS = new Set(['Battlefield 6']);
function readFrostbite(file, game) {
  const r = {};
  for (const line of (read(file) || '').split(/\r?\n/)) {
    const m = /^GstRender\.(\w+)\s+(.+)$/.exec(line.trim());
    if (m) r[m[1]] = m[2].trim();
  }
  // older Frostbite games (BF1, BFV, BF2042, Battlefront I/II): every quality menu is Low, Medium, High, Ultra (0-3);
  // anything else is not shown
  const Q = (v) => ['Low', 'Medium', 'High', 'Ultra'][Number(v)];
  const items = [];
  if (r.ResolutionWidth) push(items, 'Resolution', `${r.ResolutionWidth} x ${r.ResolutionHeight}`);
  // FullscreenEnabled 0 = windowed. When it is 1, newer games (BF2042, BF6) write FullscreenMode 2 for borderless;
  // older ones (BF1, BFV) write 0 there for normal fullscreen — so only "2" means borderless.
  push(items, 'Display mode', r.FullscreenEnabled == null ? null
    : r.FullscreenEnabled !== '1' ? 'Windowed' : r.FullscreenMode === '2' ? 'Borderless' : 'Fullscreen');
  push(items, 'Resolution scale', r.ResolutionScale ? `${Math.round(Number(r.ResolutionScale) * 100)}%` : null);
  push(items, 'V-Sync', r.VSyncEnabled != null ? onOff(r.VSyncEnabled) : null);
  if (r.FrameRateLimiterEnable != null) push(items, 'Frame rate limit', r.FrameRateLimiterEnable === '1' ? `${Math.round(Number(r.FrameRateLimit))} FPS` : 'Off');
  // Battlefield 2042: DLSSEnabled + NvidiaDLSSMode (5 Quality, 4 Balanced, 3 Performance — community-confirmed)
  if (r.DLSSEnabled != null) {
    const m = { 5: 'Quality', 4: 'Balanced', 3: 'Performance' }[r.NvidiaDLSSMode];
    push(items, 'Upscaling', r.DLSSEnabled === '1' ? `DLSS ${m || ''}`.trim() : 'Off');
  }
  const bf6 = FROSTBITE_UNKNOWN_LEVELS.has(game);
  // Battlefield 6: which upscaler (NVIDIA family vs AMD/Intel); its level numbers are not confirmed, so only the type is shown
  if (r.NvidiaUpscalingTechnique != null || r.AMDIntelUpscalingTechnique != null) {
    const nv = r.NvidiaUpscalingTechnique, ai = r.AMDIntelUpscalingTechnique;
    push(items, 'Upscaling', r.NvidiaAntiAliasing === '1' && nv && nv !== '0' ? 'NVIDIA DLSS / DLAA' : ai && ai !== '0' ? (ai === '1' ? 'AMD FSR' : 'Intel XeSS') : 'Off');
  }
  // Frame generation: multi frame generation (BF6: 2 = 3x, checked in the game) wins over the plain on/off switch
  const mfg = Number(r.NvidiaMultiFrameGeneration || 0), imfg = Number(r.IntelMultiFrameGeneration || 0);
  const fgOn = [r.NVIDIAFrameGenerationEnabled, r.FrameGeneration, r.AMDFrameGenerationEnabled, r.IntelFrameGenerationEnabled].some((v) => v === '1');
  if (mfg > 0) push(items, 'Frame generation', `DLSS ${mfg + 1}x`);
  else if (imfg > 0) push(items, 'Frame generation', `XeSS ${imfg + 1}x`);
  else if (r.NVIDIAFrameGenerationEnabled != null || r.FrameGeneration != null) push(items, 'Frame generation', fgOn ? 'On (2x)' : 'Off');
  if (!bf6) { // (BF6's low-latency numbers aren't confirmed either)
    const reflex = r.NvidiaReflex ?? r.NvidiaLowLatency;
    push(items, 'NVIDIA Reflex', reflex != null ? ({ 0: 'Off', 1: 'On', 2: 'On + Boost' }[reflex] ?? reflex) : null);
  }
  push(items, 'Ray-traced ambient occlusion', r.RaytracingAmbientOcclusion != null ? onOff(r.RaytracingAmbientOcclusion) : null);
  // (STAR WARS Battlefront I / II have no "Undergrowth" setting in their menus, although the file has the line — not shown for them)
  const battlefront = /battlefront/i.test(game || '');
  if (!bf6) for (const [k, n] of [['Textures', 'TextureQuality'], ['Texture filtering', 'TextureFiltering'], ['Lighting', 'LightingQuality'], ['Effects', 'EffectsQuality'],
    ['Post processing', 'PostProcessQuality'], ['Meshes', 'MeshQuality'], ['Terrain', 'TerrainQuality'], ['Undergrowth', 'UndergrowthQuality'], ['Shadows', 'ShadowQuality']])
    if (!(battlefront && n === 'UndergrowthQuality')) push(items, k, Q(r[n]));
  if (bf6) readBf6(r, items);
  items.raw = rawList(r);
  return items;
}

// ---------- Battlefield 6: the number = the position in THAT setting's own option list (Low = 0), and each
// setting has a different list (Effects is Low/High/Ultra, Sun shadows is Low…Overkill). The lists come from the
// in-game menu (user's screenshots) + PC guides (pcoptimizedsettings.com, vgtimes.com…), and all 16 values
// checked against the menu fit them. A number past the end of a list is not shown.
const BF6 = [
  ['TextureQuality', 'Textures', ['Low', 'High', 'Ultra', 'Overkill']],
  ['TextureFiltering', 'Texture filtering', ['Low', 'High', 'Ultra', 'Overkill']],
  ['MeshQuality', 'Meshes', ['Low', 'Medium', 'High', 'Ultra', 'Overkill']],
  ['TerrainQuality', 'Terrain', ['Low', 'Medium', 'High', 'Ultra']],
  ['UndergrowthQuality', 'Undergrowth', ['Low', 'Medium', 'High', 'Ultra']],
  ['EffectsQuality', 'Effects', ['Low', 'High', 'Ultra']],
  ['VolumetricQuality', 'Volumetrics', ['Low', 'High', 'Ultra']],
  ['LightingQuality', 'Lighting', ['Low', 'High', 'Ultra']],
  ['LocalLightShadowQuality', 'Local light & shadows', ['Low', 'High', 'Ultra']],
  ['SunShadowQuality', 'Sun shadows', ['Low', 'Medium', 'High', 'Ultra', 'Overkill']],
  ['ShadowFiltering', 'Shadow filtering', ['PCF', 'PCSS']],
  ['ReflectionQuality', 'Reflections', ['Low', 'Medium', 'High']],
  ['ScreenSpaceReflections', 'Screen space reflections', ['Off', 'Low', 'High']],
  ['PostProcessQuality', 'Post processing', ['Low', 'High', 'Ultra']],
  ['AmbientOcclusion', 'Ambient occlusion & GI', ['Off', 'GTAO Low', 'GTAO High']],
  ['SignificanceQuality', 'High fidelity objects', ['Low', 'Medium', 'High', 'Ultra']],
];
function readBf6(r, items) {
  // upscaling: technique 1 = DLSS; quality = Quality, Balanced, Performance, Ultra Performance (0 = Quality, checked)
  const up = items.findIndex((x) => x.k === 'Upscaling');
  if (up >= 0 && r.NvidiaAntiAliasing === '1' && r.NvidiaUpscalingTechnique === '1') {
    const q = ['Quality', 'Balanced', 'Performance', 'Ultra Performance'][r.AMDNvidiaUpscalingQuality];
    items[up].v = q ? `DLSS ${q}` : 'DLSS';
  }
  push(items, 'DLSS model', { 0: '4.0' }[r.NvidiaDLSSModel]);
  push(items, 'Dynamic frame generation', r.NVIDIADynamicFrameGenerationEnabled != null ? onOff(r.NVIDIADynamicFrameGenerationEnabled) : null);
  push(items, 'NVIDIA Reflex', ['Off', 'On', 'On + Boost'][r.NvidiaLowLatency]);
  push(items, 'Future frame rendering', r.FutureFrameRendering != null ? onOff(r.FutureFrameRendering) : null);
  push(items, 'Dynamic resolution', r.DRSEnabled != null ? onOff(r.DRSEnabled) : null);
  if (r.FrameRateLimiterMenuEnable != null) push(items, 'Frame rate limit (menu)', r.FrameRateLimiterMenuEnable === '1' ? `${Math.round(Number(r.FrameRateLimitMenu))} FPS` : 'Off');
  push(items, 'Graphics preset', { 6: 'Custom' }[r.OverallGraphicsQuality]);
  for (const [key, label, list] of BF6) if (r[key] != null) push(items, label, list[Math.round(Number(r[key]))]);
}

// ---------- Rockstar: GTA V (legacy + Enhanced) settings.xml, Red Dead Redemption 2 system.xml
const xmlVal = (text, tag) => {
  const m = new RegExp(`<${tag}\\s+value="([^"]*)"\\s*/>|<${tag}>([^<]*)</${tag}>`, 'i').exec(text);
  return m ? (m[1] ?? m[2]) : null;
};
function readGta(file) {
  const t = read(file) || '';
  const Q = level(['Normal', 'High', 'Very High', 'Ultra']);
  const items = [];
  const w = xmlVal(t, 'ScreenWidth'), h = xmlVal(t, 'ScreenHeight');
  if (w) push(items, 'Resolution', `${w} x ${h}`);
  push(items, 'Display mode', { 0: 'Fullscreen', 1: 'Windowed', 2: 'Windowed borderless' }[xmlVal(t, 'Windowed')]);
  push(items, 'V-Sync', { 0: 'Off', 1: 'On', 2: 'Half' }[xmlVal(t, 'VSync')]);
  // GTA V Enhanced: ray tracing has its own quality per effect (0-3 = Normal … Ultra); "Ray tracing" = the highest one
  const rtOn = xmlVal(t, 'Raytracing_Enabled');
  const RTQ = [['RT reflections', 'RTReflectionQuality', 'RTReflection_Enabled'], ['RT global illumination', 'RTGIQuality', 'RTIndirectDiffuse_Enabled'],
    ['RT shadows', 'RTShadowQuality', 'RTShadows_Enabled'], ['RT ambient occlusion', 'RTAOQuality', 'RTAmbientOcclusion_Enabled']];
  const rtLevels = RTQ.map(([, q, en]) => (xmlVal(t, en) === 'false' ? -1 : Number(xmlVal(t, q) ?? -1)));
  const rtMax = Math.max(-1, ...rtLevels);
  if (rtOn != null) push(items, 'Ray tracing', rtOn !== 'true' ? 'Off' : rtMax >= 0 ? Q(rtMax) : 'On');
  // Enhanced: upscaling and frame generation (DLSS / FSR)
  const fgType = xmlVal(t, 'FrameGenType');
  if (fgType != null) {
    const dlssFg = { 0: '2x', 1: '3x', 2: '4x' }[xmlVal(t, 'dlssFrameGenMode')];
    push(items, 'Frame generation', fgType === '0' ? 'Off' : fgType === '1' ? `DLSS ${dlssFg || 'On'}` : 'FSR');
  }
  const dq = xmlVal(t, 'dlssQuality');
  // ResScalingType: 0 Off, 1 SSAA, 2 FSR, 3 FSR 3, 4 DLSS / DLAA (PCGamingWiki).
  // dlssQuality: 0 Performance, 1 Balanced, 2 Quality, 3 DLAA (a GTA mod's notes + checked in the game menu: 3 = DLAA)
  const rst = xmlVal(t, 'ResScalingType');
  if (rst != null) {
    const mode = { 0: 'Performance', 1: 'Balanced', 2: 'Quality', 3: 'DLAA' }[dq];
    push(items, 'Upscaling', rst === '4' ? (mode === 'DLAA' ? 'DLAA' : `DLSS ${mode || ''}`.trim())
      : { 0: 'Off', 1: 'SSAA', 2: 'FSR', 3: 'FSR 3' }[rst] || null);
  }
  push(items, 'NVIDIA Reflex', { 0: 'Off', 1: 'On', 2: 'On + Boost' }[xmlVal(t, 'ReflexMode')]);
  for (let i = 0; i < RTQ.length; i++) if (rtOn === 'true' && rtLevels[i] >= -1 && xmlVal(t, RTQ[i][1]) != null) push(items, RTQ[i][0], rtLevels[i] < 0 ? 'Off' : Q(rtLevels[i]));
  push(items, 'DirectX', { 0: 'DirectX 10', 1: 'DirectX 10.1', 2: 'DirectX 11' }[xmlVal(t, 'DX_Version')]);
  for (const [k, n] of [['Textures', 'TextureQuality'], ['Shaders', 'ShaderQuality'], ['Shadows', 'ShadowQuality'], ['Reflections', 'ReflectionQuality'],
    ['Water', 'WaterQuality'], ['Particles', 'ParticleQuality'], ['Grass', 'GrassQuality'], ['Post FX', 'PostFX']])
    push(items, k, Q(xmlVal(t, n)));
  push(items, 'Population density', pct(xmlVal(t, 'CityDensity')));
  items.raw = [...rawList(xmlSection(t, 'graphics')), ...rawList(xmlSection(t, 'video'))];
  return items;
}
function readRdr2(file) {
  const t = read(file) || '';
  const L = (v) => (v ? v.replace(/^kSetting(Level|API)_/, '').replace(/([a-z])([A-Z])/g, '$1 $2') : null);
  const items = [];
  const w = xmlVal(t, 'screenWidth'), h = xmlVal(t, 'screenHeight');
  if (w) push(items, 'Resolution', `${w} x ${h}`);
  const wm = xmlVal(t, 'windowed');
  push(items, 'Display mode', wm != null ? ({ 0: 'Fullscreen', 1: 'Windowed', 2: 'Windowed borderless' }[wm] ?? wm) : null);
  push(items, 'V-Sync', xmlVal(t, 'vSync') != null ? ({ 0: 'Off', 1: 'On', 2: 'Half' }[xmlVal(t, 'vSync')] ?? xmlVal(t, 'vSync')) : null);
  push(items, 'Graphics API', L(xmlVal(t, 'API'))?.replace(/^DX/, 'DirectX ').replace(/^Vulkan/, 'Vulkan'));
  push(items, 'Quality preset', xmlVal(t, 'graphicsQualityPreset') != null ? `${Math.round(Number(xmlVal(t, 'graphicsQualityPreset')) * 100)}%` : null);
  push(items, 'HDR', xmlVal(t, 'hdr') != null ? onOff(xmlVal(t, 'hdr')) : null);
  // Upscaling: dlssIndex = the position in the game's DLSS menu: 0 Off, 1 Auto, 2 Quality, 3 Balanced, 4 Performance,
  // 5 Ultra Performance (same as the community RDR2 settings parser, github.com/Forceflow/rdr2_settings_parser). FSR 2 when fsr2Index > 0.
  const di = xmlVal(t, 'dlssIndex'), fi = xmlVal(t, 'fsr2Index');
  if (di != null || fi != null) {
    const MENU = { 1: 'Auto', 2: 'Quality', 3: 'Balanced', 4: 'Performance', 5: 'Ultra Performance' };
    push(items, 'Upscaling', Number(di) > 0 ? `DLSS ${MENU[di] || di}` : Number(fi) > 0 ? 'FSR 2' : 'Off');
  }
  for (const [k, n] of [['Textures', 'textureQuality'], ['Shadows', 'shadowQuality'], ['Lighting', 'lightingQuality'], ['Reflections', 'reflectionQuality'],
    ['Volumetrics', 'volumetricsQuality'], ['Ambient occlusion', 'ssao'], ['Particles', 'particleQuality'], ['TAA', 'taa']])
    push(items, k, L(xmlVal(t, n)));
  items.raw = [...rawList(xmlSection(t, 'graphics')), ...rawList(xmlSection(t, 'advancedGraphics')), ...rawList(xmlSection(t, 'video'))];
  return items;
}

// ---------- Call of Duty (MW2/MW3/BO6…): Documents\Call of Duty\players\s.1.0.cod*.txt0
function codFile() {
  const files = [];
  for (const d of inDocs('Call of Duty', 'players')) {
    try { for (const f of fs.readdirSync(d)) if (/^s\.1\.0\.cod\d+\.txt0$/i.test(f)) files.push(path.join(d, f)); } catch {}
  }
  return newest(files);
}
function readCod(file) {
  const r = {};
  for (const line of (read(file) || '').split(/\r?\n/)) {
    const m = /^(\w+)@[\d;]+\s*=\s*([^/]*?)\s*(\/\/.*)?$/.exec(line);
    if (m) r[m[1]] = m[2];
  }
  const items = [];
  push(items, 'Quality preset', r.GraphicsQuality);
  push(items, 'Display mode', r.DisplayMode);
  push(items, 'Resolution', r.Resolution);
  push(items, 'Render resolution', r.ResolutionMultiplier ? `${r.ResolutionMultiplier}%` : null);
  push(items, 'V-Sync', r.VSync ? (r.VSync === 'disabled' ? 'Off' : r.VSync) : null);
  if (r.CapFps != null) push(items, 'Frame rate limit', r.CapFps === 'true' && r.MaxFpsInGame ? `${r.MaxFpsInGame} FPS` : 'Off');
  push(items, 'NVIDIA Reflex', r.NvidiaReflex);
  push(items, 'DLSS frame generation', r.DLSSFrameGeneration != null ? onOff(r.DLSSFrameGeneration) : null);
  // "higher number means lower resolution" (the file's own note); the menu is Very Low, Low, Normal, High
  push(items, 'Textures', { 0: 'High', 1: 'Normal', 2: 'Low', 3: 'Very Low' }[r.TextureQuality]);
  push(items, 'Shadows', r.ShadowQuality?.replace(/_/g, ' '));
  push(items, 'Models', r.ModelQuality);
  push(items, 'Particles', r.ParticleQuality);
  push(items, 'Ambient lighting', r.AmbientLightingQuality);
  // (CoD's file also holds audio, controls, HUD… — keep only the picture settings)
  items.raw = rawList(r, (k) => GFX.test(k));
  return items;
}

// ---------- Apex Legends: Saved Games\Respawn\Apex\local\videoconfig.txt
function readApex(file) {
  const r = {};
  for (const m of (read(file) || '').matchAll(/"setting\.(\w+)"\s+"([^"]*)"/g)) r[m[1]] = m[2];
  const items = [];
  if (r.defaultres) push(items, 'Resolution', `${r.defaultres} x ${r.defaultresheight}`);
  push(items, 'Display mode', r.fullscreen === '1' ? 'Fullscreen' : r.nowindowborder === '1' ? 'Borderless window' : r.fullscreen === '0' ? 'Windowed' : null);
  push(items, 'V-Sync', r.mat_vsync_mode != null ? (r.mat_vsync_mode === '0' ? 'Off' : 'On') : null);
  push(items, 'Adaptive resolution', r.dvs_enable != null ? onOff(r.dvs_enable) : null);
  push(items, 'Anti-aliasing', r.mat_antialias_mode != null ? (r.mat_antialias_mode === '0' ? 'Off' : 'TSAA') : null);
  push(items, 'Texture filtering', r.mat_forceaniso ? `${r.mat_forceaniso}x anisotropic` : null);
  push(items, 'Volumetric lighting', r.volumetric_lighting != null ? onOff(r.volumetric_lighting) : null);
  push(items, 'Dynamic spot shadows', r.shadow_enable != null ? onOff(r.shadow_enable) : null);
  // Apex writes its quality settings as technical numbers — turn them into the words of the game's menu
  const n = (k) => (r[k] == null ? null : Number(r[k]));
  const pick = (v, table) => (v == null ? null : table.find(([lim]) => v <= lim)?.[1] ?? table[table.length - 1][1]);
  push(items, 'Model detail', pick(n('r_lod_switch_scale'), [[0.6, 'Low'], [0.8, 'Medium'], [Infinity, 'High']]));
  push(items, 'Effects detail', pick(n('particle_cpu_level'), [[0, 'Low'], [1, 'Medium'], [Infinity, 'High']]));
  push(items, 'Ragdolls', pick(n('cl_ragdoll_maxcount'), [[0, 'Low'], [4, 'Medium'], [Infinity, 'High']]));
  if (r.csm_enabled === '0') push(items, 'Sun shadows', 'Off');
  else {
    push(items, 'Sun shadow coverage', pick(n('csm_coverage'), [[1, 'Low'], [Infinity, 'High']]));
    push(items, 'Sun shadow detail', pick(n('csm_cascade_res'), [[512, 'Low'], [Infinity, 'High']]));
  }
  push(items, 'Ambient occlusion', pick(n('ssao_quality'), [[0, 'Off'], [1, 'Low'], [2, 'Medium'], [Infinity, 'High']]));
  // Texture streaming budget: the file value is NOT the amount of memory — it's one step of the menu, each step named
  // after the graphics card memory it is meant for (3000000 = Insane, 8 GB VRAM — checked in the game). Unknown → not shown.
  const TEX = { 0: 'None', 160000: 'Very Low (2 GB VRAM)', 300000: 'Low (2-3 GB VRAM)', 600000: 'Medium (3 GB VRAM)',
    1000000: 'High (4 GB VRAM)', 2000000: 'Very High (6 GB VRAM)', 3000000: 'Insane (8 GB VRAM)' };
  push(items, 'Texture streaming budget', TEX[n('stream_memory')]);
  items.raw = rawList(r);
  return items;
}

// ---------- Rocket League (Unreal Engine 3): Documents\My Games\Rocket League\TAGame\Config\TASystemSettings.ini
function readRocketLeague(file) {
  const s = iniSections(read(file) || '').SystemSettings || {};
  const items = [];
  if (s.ResX) push(items, 'Resolution', `${s.ResX} x ${s.ResY}`);
  // (in Borderless mode Rocket League writes Fullscreen=False + Borderless=True, so check Borderless first)
  push(items, 'Display mode', /true/i.test(s.Borderless || '') ? 'Borderless' : s.Fullscreen == null ? null : /true/i.test(s.Fullscreen) ? 'Fullscreen' : 'Windowed');
  push(items, 'V-Sync', s.UseVsync != null ? onOff(s.UseVsync) : null);
  push(items, 'Render quality', s.ScreenPercentage ? `${Math.round(Number(s.ScreenPercentage))}%` : null);
  push(items, 'Detail', s.DetailMode != null ? ({ 0: 'Performance', 1: 'Quality', 2: 'High Quality' }[s.DetailMode] ?? s.DetailMode) : null);
  push(items, 'Texture filtering', s.MaxAnisotropy ? `${s.MaxAnisotropy}x anisotropic` : null);
  for (const [k, n] of [['Ambient occlusion', 'AmbientOcclusion'], ['Depth of field', 'DepthOfField'], ['Bloom', 'Bloom'], ['Dynamic shadows', 'DynamicShadows'], ['Motion blur', 'MotionBlur']])
    push(items, k, s[n] != null ? onOff(s[n]) : null);
  items.raw = rawList(s);
  return items;
}

// ---------- Cyberpunk 2077: %LOCALAPPDATA%\CD Projekt Red\Cyberpunk 2077\UserSettings.json (not tested on a real file yet)
function readCyberpunk(file) {
  let j;
  try { j = JSON.parse(read(file)); } catch { return []; }
  const all = {};
  for (const g of j.data || []) for (const o of g.options || []) all[o.name] = o.value;
  const items = [];
  const pick = [['Resolution', 'Resolution'], ['Display mode', 'WindowMode'], ['V-Sync', 'VSync'], ['Frame rate limit', 'MaxFPS'], ['Quality preset', 'QualityPreset'],
    ['DLSS', 'DLSS'], ['DLSS frame generation', 'DLSS_FrameGen'], ['Ray tracing', 'RayTracing'], ['Path tracing', 'RayTracedPathTracing'], ['Textures', 'TextureQuality']];
  for (const [k, n] of pick) if (all[n] != null) push(items, k, typeof all[n] === 'boolean' ? (all[n] ? 'On' : 'Off') : all[n]);
  items.raw = rawList(Object.fromEntries(Object.entries(all).filter(([, v]) => typeof v !== 'object')));
  return items;
}

// ---------- Minecraft (Java): options.txt in .minecraft, or in the launcher's own folder for each "instance".
// The one saved last = the one you play.
const subDirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(d, e.name)); } catch { return []; } };
function minecraftFile() {
  const files = [path.join(ROAMING, '.minecraft', 'options.txt')];
  for (const d of [path.join(HOME, 'curseforge', 'minecraft', 'Instances'), path.join(ROAMING, 'ModrinthApp', 'profiles'), path.join(ROAMING, 'PrismLauncher', 'instances')])
    for (const i of subDirs(d)) files.push(path.join(i, 'options.txt'), path.join(i, '.minecraft', 'options.txt'), path.join(i, 'minecraft', 'options.txt'));
  return newest(files);
}
function readMinecraft(file) {
  const r = {};
  for (const line of (read(file) || '').split(/\r?\n/)) {
    const m = /^(\w+):(.*)$/.exec(line);
    if (m) r[m[1]] = m[2].trim().replace(/^"(.*)"$/, '$1');
  }
  const items = [];
  const res = /^(\d+)x(\d+)/.exec(r.fullscreenResolution || '');
  if (res && r.fullscreen === 'true') push(items, 'Resolution', res[1] + ' x ' + res[2]);
  push(items, 'Display mode', r.fullscreen == null ? null : r.fullscreen === 'true' ? 'Fullscreen' : 'Windowed');
  push(items, 'V-Sync', onOff(r.enableVsync));
  if (r.maxFps) push(items, 'Frame rate limit', Number(r.maxFps) >= 260 ? 'Unlimited' : r.maxFps + ' FPS'); // (260 = the end of the slider)
  // newer versions write graphicsPreset with a word, older ones graphicsMode with a number
  push(items, 'Quality preset', { fast: 'Fast', fancy: 'Fancy', fabulous: 'Fabulous!', custom: 'Custom' }[r.graphicsPreset] || { 0: 'Fast', 1: 'Fancy', 2: 'Fabulous!' }[r.graphicsMode]);
  if (r.renderDistance) push(items, 'Render distance', r.renderDistance + ' chunks');
  if (r.simulationDistance) push(items, 'Simulation distance', r.simulationDistance + ' chunks');
  push(items, 'Entity distance', pct(r.entityDistanceScaling));
  push(items, 'Smooth lighting', /^(true|false)$/.test(r.ao || '') ? onOff(r.ao) : null);
  push(items, 'Clouds', { true: 'Fancy', fast: 'Fast', false: 'Off' }[r.renderClouds]);
  push(items, 'Particles', ['All', 'Decreased', 'Minimal'][r.particles]);
  push(items, 'Entity shadows', r.entityShadows != null ? onOff(r.entityShadows) : null);
  push(items, 'Mipmap levels', r.mipmapLevels);
  if (r.biomeBlendRadius) push(items, 'Biome blend', r.biomeBlendRadius === '0' ? 'Off' : (2 * r.biomeBlendRadius + 1) + ' x ' + (2 * r.biomeBlendRadius + 1));
  items.raw = rawList(r, (k) => !/^(modelPart|hide)/.test(k) && (GFX.test(k) || /^(graphics|ao$|renderClouds|entityShadows|mipmap|biomeBlend|gamma|simulationDistance|entityDistance|prioritizeChunk)/i.test(k)));
  return items;
}

// ---------- EA SPORTS FC 24-26: fcsetup.ini (KEY = value). FC 24 keeps it in Documents, newer ones in AppData\Local.
function fcFile(n) {
  return newest([path.join(LOCAL, 'EA SPORTS FC ' + n, 'fcsetup.ini'), ...inDocs('FC ' + n, 'fcsetup.ini')]);
}
function readFc(file) {
  const r = {};
  for (const line of (read(file) || '').split(/\r?\n/)) {
    const m = /^(\w+)\s*=\s*(.*)$/.exec(line.trim());
    if (m) r[m[1]] = m[2].trim();
  }
  const items = [];
  const full = r.FULLSCREEN === '1';
  // width 0 = picked by the game: the real one is in the list "mode_number" (number = width * 65536 + height)
  let w = Number(r.RESOLUTIONWIDTH), h = Number(r.RESOLUTIONHEIGHT);
  if (!w) {
    const mode = !full ? '2' : r.WINDOWED_BORDERLESS === '1' ? '1' : '0';
    const n = Number(new RegExp('(?:^|\\|)' + mode + '_(\\d+)').exec(r.RESOLUTION_FOR_DISPLAY_MODE_LIST || '')?.[1] || 0);
    w = Math.floor(n / 65536); h = n % 65536;
  }
  if (w && h) push(items, 'Resolution', w + ' x ' + h);
  push(items, 'Display mode', r.FULLSCREEN == null ? null : !full ? 'Windowed' : r.WINDOWED_BORDERLESS === '1' ? 'Borderless' : 'Fullscreen');
  push(items, 'V-Sync', r.WAITFORVSYNC != null ? onOff(r.WAITFORVSYNC) : null);
  // (MAX_FRAME_RATE is not shown as the FPS limit: a recording ran at 133 FPS and the file said 120)
  push(items, 'Resolution scale', Number(r.RENDERING_SCALE) > 0 ? pct(r.RENDERING_SCALE) : null);
  push(items, 'Dynamic resolution', r.DYNAMIC_RESOLUTION != null ? onOff(r.DYNAMIC_RESOLUTION) : null);
  // rendering quality counts from 1 (0 = not chosen yet), the others from 0 (-1 = not chosen yet) — FC 26 checked against the game's menu
  const Q = ['Low', 'Medium', 'High', 'Ultra'];
  push(items, 'Rendering', Q[Number(r.RENDERINGQUALITY) - 1]);
  for (const [k, n] of [['Crowd', 'CROWD_QUALITY'], ['Grass', 'GRASS_QUALITY'], ['Cloth', 'CLOTH_QUALITY']]) if (r[n]) push(items, k, Q[r[n]]);
  push(items, 'Strand-based hair', { 0: 'Off', 1: 'On' }[r.STRAND_BASED_HAIR]);
  push(items, 'Motion blur', { 0: 'Off', 1: 'On' }[r.MOTION_BLUR]);
  items.raw = rawList(r, (k) => !/LOCALE|DISPLAY_MODE_LIST|WINDOWTITLE|OUTPUT_INDEX/.test(k)).map((x) => ({ k: x.k.toLowerCase().replace(/^./, (c) => c.toUpperCase()), v: x.v }));
  return items;
}

// ---------- League of Legends: <game folder>\Config\game.cfg. Riot writes down where the game is installed.
function lolFile() {
  const pd = process.env.PROGRAMDATA || 'C:\\ProgramData';
  const yaml = read(path.join(pd, 'Riot Games', 'Metadata', 'league_of_legends.live', 'league_of_legends.live.product_settings.yaml')) || '';
  const dir = /^\s*product_install_full_path:\s*"?([^"\r\n]+?)"?\s*$/m.exec(yaml)?.[1];
  return newest([dir, 'C:\\Riot Games\\League of Legends'].filter(Boolean).map((d) => path.join(d, 'Config', 'game.cfg')));
}
function readLol(file) {
  const ini = iniSections(read(file) || '');
  const g = ini.General || {}, p = ini.Performance || {};
  const items = [];
  if (Number(g.Width)) push(items, 'Resolution', g.Width + ' x ' + g.Height);
  push(items, 'Display mode', { 0: 'Fullscreen', 1: 'Windowed', 2: 'Borderless' }[g.WindowMode]);
  push(items, 'V-Sync', g.WaitForVerticalSync != null ? onOff(g.WaitForVerticalSync) : null);
  // (FrameCapType is only a number and its meaning isn't confirmed, so the FPS limit is not shown)
  const Q = ['Very Low', 'Low', 'Medium', 'High', 'Very High'];
  for (const [k, n] of [['Characters', 'CharacterQuality'], ['Environment', 'EnvironmentQuality'], ['Effects', 'EffectsQuality']]) if (p[n]) push(items, k, Q[p[n]]);
  if (p.ShadowQuality) push(items, 'Shadows', p.ShadowQuality === '0' ? 'Off' : Q[p.ShadowQuality]);
  push(items, 'Anti-aliasing', p.EnableFXAA != null ? (onOff(p.EnableFXAA) === 'On' ? 'FXAA' : 'Off') : null);
  items.raw = [...rawList(g, (k) => /^(Width|Height|WindowMode|WaitForVerticalSync|HideEyeCandy|ShowGodray|EnableLightFx)$/.test(k)), ...rawList(p)];
  return items;
}

// ---------- Rainbow Six Siege: Documents\My Games\Rainbow Six - Siege\<account>\GameSettings.ini
function siegeFile() {
  return newest(inDocs('My Games', 'Rainbow Six - Siege').flatMap(subDirs).map((d) => path.join(d, 'GameSettings.ini')));
}
function readSiege(file) {
  const ini = iniSections(read(file) || '');
  const d = ini.DISPLAY_SETTINGS || {}, x = ini.DISPLAY || {}, q = ini.CUSTOM_QUALITY || {};
  const items = [];
  if (Number(d.ResolutionWidth)) push(items, 'Resolution', d.ResolutionWidth + ' x ' + d.ResolutionHeight);
  push(items, 'Display mode', { 0: 'Fullscreen', 1: 'Windowed', 2: 'Borderless' }[d.WindowMode]); // (explained in the file itself)
  push(items, 'V-Sync', { 0: 'Off', 1: 'On', 2: 'On (every 2nd frame)' }[d.VSync]);
  if (x.FPSLimit != null) push(items, 'Frame rate limit', Number(x.FPSLimit) >= 30 ? Math.round(Number(x.FPSLimit)) + ' FPS' : 'Off'); // ("below 30 = no limit")
  push(items, 'NVIDIA Reflex', { 0: 'Off', 1: 'On', 2: 'On + Boost' }[x.NVReflex]);
  const preset = ini.QUALITY?.OverallQualityLevelName || ini.QUALITY_SETTINGS?.QualityPresetName;
  if (preset && preset !== 'Custom') push(items, 'Quality preset', preset);
  else {
    // the separate settings count only when the preset is "Custom"
    const T = ['Low', 'Medium', 'High', 'Very High', 'Ultra'];
    for (const [k, n, list] of [['Textures', 'Texture', T], ['Level of detail', 'Geometry', T], ['Shading', 'Lighting', T.slice(0, 3)], ['Shadows', 'Shadow', T.slice(0, 4)],
      ['Reflections', 'Reflection', T.slice(0, 3)], ['Effects', 'VFX', T.slice(0, 3)], ['Texture filtering', 'TextureFiltering', ['Linear', '2x', '4x', '8x', '16x']],
      ['Lens effects', 'LensEffects', ['Off', 'Bloom', 'Bloom + lens flare']], ['Zoom depth of field', 'DOF', ['Off', 'On']]]) if (q[n]) push(items, k, list[q[n]]);
    if (q.AO) push(items, 'Ambient occlusion', q.AO === '0' ? 'Off' : 'On');
  }
  items.raw = [...rawList(d, (k) => /Resolution|Refresh|Window|VSync|Aspect|FOV|Buffered/.test(k)), ...rawList(x, (k) => /FPSLimit|^NVReflex$|FSR|DLSS/.test(k)), ...rawList(q)];
  return items;
}

// ---------- Forza Horizon 4 / 5 / 6: an XML file named UserConfigSelections (no extension); the Microsoft Store version keeps it elsewhere
const FORZA = {
  4: [['ForzaHorizon4', 'User_PCLocalStorageDirectory', 'ConnectedStorage'], ['Packages', 'Microsoft.SunriseBaseGame_8wekyb3d8bbwe', 'TempState', 'scratch', 'User_PCLocalStorageDirectory', 'ConnectedStorage']],
  5: [['ForzaHorizon5', 'User_SteamLocalStorageDirectory', 'ConnectedStorage'], ['Packages', 'Microsoft.624F8B84B80_8wekyb3d8bbwe', 'LocalCache', 'Local', 'User_GamingLocalStorageDirectory', 'ConnectedStorage']],
  6: [['ForzaHorizon6', 'LocalStorage_Shared']],
};
const forzaFile = (n) => newest(FORZA[n].map((p) => path.join(LOCAL, ...p, 'ForzaUserConfigSelections', 'UserConfigSelections')));
function readForza(file, n) {
  const t = read(file) || '';
  const o = {}; // <option id="VSync" value="1"/>: the choices in the menu
  for (const m of t.matchAll(/<option\s+id="(\w+)"\s+value="([^"]*)"/g)) o[m[1]] = m[2];
  const tag = (k, attr = 'value') => new RegExp('<' + k + '\\b[^>]*\\s' + attr + '="([^"]*)"').exec(t)?.[1];
  const items = [];
  if (Number(tag('ResolutionWidth'))) push(items, 'Resolution', tag('ResolutionWidth') + ' x ' + tag('ResolutionHeight'));
  push(items, 'Display mode', { 0: 'Windowed', 1: 'Fullscreen' }[tag('Fullscreen')]);
  push(items, 'V-Sync', o.VSync != null ? (o.VSync === '0' ? 'Off' : 'On') : null);
  push(items, 'HDR', o.EnableHDR != null ? onOff(o.EnableHDR) : null);
  // upscaling: only WHICH one is on (the numbers of Quality / Balanced… aren't confirmed)
  const on = (re) => Object.entries(o).some(([k, v]) => re.test(k) && Number(v) > 0);
  if (Object.keys(o).some((k) => /^(DLSS|FSR\d*|XeSS)Mode$/.test(k)))
    push(items, 'Upscaling', on(/^DLSSMode$/) ? 'DLSS' : on(/^DLAA$/) ? 'DLAA' : on(/^FSR\d*Mode$/) ? 'FSR' : on(/^XeSSMode$/) ? 'XeSS' : 'Off');
  if (o.DLSSGMode != null) push(items, 'Frame generation', Number(o.DLSSGMode) > 0 ? 'On' : 'Off');
  push(items, 'NVIDIA Reflex', { 0: 'Off', 1: 'On', 2: 'On + Boost' }[o.REFLEXMode]);
  if (Object.keys(o).some((k) => /^RT\w+Quality$/.test(k))) push(items, 'Ray tracing', on(/^RT\w+Quality$/) ? 'On' : 'Off');
  if (n === 6) {
    // Forza Horizon 6: the number = the place in that setting's list (two public projects that list both agree)
    const L = ['Low', 'Medium', 'High', 'Ultra', 'Extreme'], V = ['Very Low', ...L];
    for (const [k, id, list] of [['Car detail', 'CarLOD', L], ['Environment textures', 'EnvStreamingTex', L], ['Environment geometry', 'GeometryQuality', V],
      ['Reflections', 'ReflectionQuality', V], ['Screen space reflections', 'SSRQuality', ['Off', ...L]]]) if (o[id]) push(items, k, list[o[id]]);
  } else {
    // Horizon 4 / 5: the lists aren't confirmed, but the game writes the word itself for some settings (dynamicValue="Medium")
    const word = (k) => { const w = tag(k, 'dynamicValue'); return w && w !== 'Default' ? w.replace(/([a-z])([A-Z])/g, '$1 $2') : null; };
    push(items, 'Shadows', word('CSMShadowResolution'));
    push(items, 'Reflections', word('EnvMapFrequencyScale'));
    push(items, 'Screen space reflections', o.SSRQuality === '0' ? 'Off' : word('SSRQuality'));
  }
  items.raw = rawList(o);
  return items;
}

// ---------- NBA 2K25-2K27: VideoSettings.cfg (JSON). The game puts its own guide next to it, VideoSettingsHelp.txt, with what every number means.
const nbaFile = (n) => newest([path.join(LOCAL, '2K Sports', 'NBA 2K' + n, 'VideoSettings.cfg')]);
function readNba(file) {
  const r = JSON.parse(read(file)), has = (k) => r[k] != null, items = [];
  const L = ['High', 'Medium', 'Low'], U = ['Ultra', ...L]; // (0 is the highest)
  const is = (k, id) => push(items, k, has(id) ? onOff(r[id]) : null), of = (k, id, list) => push(items, k, has(id) ? list[Number(r[id])] : null);
  if (r.WIDTH && r.HEIGHT) push(items, 'Resolution', r.WIDTH + ' x ' + r.HEIGHT);
  push(items, 'Display mode', { 1: 'Windowed', 2: 'Borderless' }[r.WINDOWMODE]);
  is('V-Sync', 'VSYNC'); is('HDR', 'HDR');
  of('Textures', 'TEXTURELOD', L);
  if (has('MAXANISOTROPY')) push(items, 'Anisotropic filtering', r.MAXANISOTROPY + 'x');
  // with a preset the game ignores every setting that comes after it in its guide, so those numbers would be wrong
  const preset = Number(r.OVERALL_QUALITY) || 0;
  if (preset) push(items, 'Quality preset', [null, 'Ultra', 'High', 'Steam Deck', 'Medium', 'Low'][preset]);
  else {
    // upscaling: the numbers of Quality / Balanced… are not the same in every year, so the names come from the guide of this game
    const tech = [null, ['FSR', 'AMD FSR'], ['DLSS', 'NVIDIA DLSS'], ['XeSS', 'Intel XeSS']][r.RESOLUTION_SCALING_TECHNIQUE];
    const guide = tech && new RegExp('^ *' + tech[1] + '\\b[^\\n=]*\\n((?: *SCALING_QUALITY=.*\\n?)+)', 'm').exec((read(path.join(path.dirname(file), 'VideoSettingsHelp.txt')) || '').replace(/\r/g, ''))?.[1];
    const q = guide && new RegExp('SCALING_QUALITY=' + Number(r.SCALING_QUALITY) + '\\s+-\\s+([^.\\n]+)').exec(guide)?.[1].trim();
    push(items, 'Upscaling', Number(r.RESOLUTION_SCALING_TECHNIQUE) === 0 ? 'Off' : tech ? (q === 'DLAA' ? q : [tech[0], q].filter(Boolean).join(' ')) : null);
    if (r.DLSS_NEURAL_RENDERING === false || tech?.[0] === 'DLSS') is('DLSS 5 (neural rendering)', 'DLSS_NEURAL_RENDERING'); // (on, but without DLSS: not known what the game does)
    if (has('FRAME_GENERATION_ENABLED')) {
      const by = { NVIDIA: 'DLSS', AMD: 'FSR', INTEL: 'XeSS' }[r.FRAME_GENERATION_VENDOR] || '', n = r.FRAME_GENERATION_GENERATED_FRAME_COUNT;
      push(items, 'Frame generation', !r.FRAME_GENERATION_ENABLED ? 'Off' : `${by} ${n == null ? 'On' : Number(n) === 0 ? 'Auto / Dynamic' : /* (the file has one number for both) */ `${Number(n) + 1}x`}`.trim());
    }
    of('Latency reduction', 'LATENCY_REDUCTION_METHOD', ['Off', 'AMD Anti-Lag 2', 'NVIDIA Reflex', 'NVIDIA Reflex + Boost', 'Intel Xe Low Latency']);
    is('Ray tracing', 'RAY_TRACED_REFLECTIONS');
    if (r.RAY_TRACED_REFLECTIONS === true) of('Ray-traced reflections', 'RAY_TRACED_REFLECTIONS_DETAIL', U);
    of('Shaders', 'SHADER_DETAIL', L); of('Shadows', 'SHADOW_DETAIL', U); of('Global illumination', 'GLOBAL_ILLUMINATION', L);
    of('Reflections', 'REFLECTIONS_DETAIL', ['All', 'Floor and mirrors', 'Off']); of('Volumetric effects', 'VOLUMETRIC_EFFECTS', ['All', 'Fog only', 'Off']);
    of('Players', 'PLAYERLOD', L); of('Crowd', 'CROWDLOD', [...L, 'Off']); of('People in the arena and the City', 'NPC_DENSITY', L);
    is('Cloth simulation', 'CLOTH_SIM'); is('Ambient occlusion', 'AMBIENT_OCCLUSION'); is('Temporal anti-aliasing', 'TEMPORALAA');
    is('Depth of field', 'DEPTH_OF_FIELD'); is('Motion blur', 'MOTION_BLUR'); is('Bloom', 'BLOOM');
    of('Era filters', 'ERA_FILTERS', ['Full resolution', 'Half resolution', 'Off']);
    is('Half-rate online matches', 'HALF_RATE_ONLINE_MATCHES'); is('Spectators in online matches', 'SPECTATORS_IN_ONLINE_MATCHES');
  }
  items.raw = rawList(r, (k) => typeof r[k] !== 'object' && !/^(ADAPTER|CPU_|SYSTEM_|SHADER_BUILD|SHADER_ERROR|LATEST_|INSTALLED_|WINDOWS_|WINDOW_[XY]|CURSOR|VIBRATION|CONTROLLER|MONITOR)/.test(k))
    .map((x) => ({ k: x.k.toLowerCase().replace(/^./, (c) => c.toUpperCase()), v: x.v }));
  return items;
}

// ---------- which reader for which game (process name without ".exe", any case)
function locate(proc) {
  const p = String(proc || '').replace(/\.exe$/i, '');
  const lp = p.toLowerCase();
  if (FROSTBITE[lp]) { const f = frostbiteFile(FROSTBITE[lp]); return f && { game: FROSTBITE[lp], file: f, reader: (file) => readFrostbite(file, FROSTBITE[lp]) }; }
  if (lp === 'gta5_enhanced') { const f = newest(inDocs('Rockstar Games', 'GTAV Enhanced', 'settings.xml')); return f && { game: 'GTA V Enhanced', file: f, reader: readGta }; }
  if (lp === 'gta5' || lp === 'playgtav') { const f = newest(inDocs('Rockstar Games', 'GTA V', 'settings.xml')); return f && { game: 'GTA V', file: f, reader: readGta }; }
  if (lp === 'rdr2') { const f = newest(inDocs('Rockstar Games', 'Red Dead Redemption 2', 'Settings', 'system.xml')); return f && { game: 'Red Dead Redemption 2', file: f, reader: readRdr2 }; }
  if (/^(cod|cod\d+|blackops\w*|modernwarfare\w*|bo\d|mw\d)/i.test(p)) { const f = codFile(); return f && { game: 'Call of Duty', file: f, reader: readCod }; }
  if (/^r5apex/i.test(p)) { const f = newest(savedGames().map((d) => path.join(d, 'Respawn', 'Apex', 'local', 'videoconfig.txt'))); return f && { game: 'Apex Legends', file: f, reader: readApex }; }
  if (lp === 'rocketleague') { const f = newest(inDocs('My Games', 'Rocket League', 'TAGame', 'Config', 'TASystemSettings.ini')); return f && { game: 'Rocket League', file: f, reader: readRocketLeague }; }
  if (lp === 'cyberpunk2077') { const f = newest([path.join(LOCAL, 'CD Projekt Red', 'Cyberpunk 2077', 'UserSettings.json')]); return f && { game: 'Cyberpunk 2077', file: f, reader: readCyberpunk }; }
  if (lp === 'javaw' || lp === 'minecraft') { const f = minecraftFile(); return f && { game: 'Minecraft', file: f, reader: readMinecraft }; }
  const fc = /^fc(2[4-6])(_trial|_showcase)?$/.exec(lp);
  if (fc) { const f = fcFile(fc[1]); return f && { game: 'EA SPORTS FC ' + fc[1], file: f, reader: readFc }; }
  const nba = /^nba2k(2[5-7])$/.exec(lp);
  if (nba) { const f = nbaFile(nba[1]); return f && { game: 'NBA 2K' + nba[1], file: f, reader: readNba }; }
  if (lp === 'league of legends') { const f = lolFile(); return f && { game: 'League of Legends', file: f, reader: readLol }; }
  if (/^rainbowsix(_vulkan|_dx11|_dx12)?$/.test(lp)) { const f = siegeFile(); return f && { game: 'Rainbow Six Siege', file: f, reader: readSiege }; }
  const fh = /^forzahorizon([456])$/.exec(lp);
  if (fh) { const n = Number(fh[1]), f = forzaFile(n); return f && { game: 'Forza Horizon ' + n, file: f, reader: (file) => readForza(file, n) }; }
  // any other Unreal Engine game
  const ue = unrealFile(p);
  return ue && { game: p.replace(/(-Win64-Shipping|-WinGDK-Shipping)$/i, '').replace(/Client$/i, ''), file: ue, reader: readUnreal };
}

function readSettings(proc) {
  try {
    const loc = locate(proc);
    if (!loc) return null;
    const items = loc.reader(loc.file);
    if (!items.length) return null;
    // items = the important ones with clear names; raw = every picture setting in the file, as the game names it
    return { game: loc.game, file: loc.file.replace(HOME, '%USERPROFILE%'), path: loc.file, changedAt: fs.statSync(loc.file).mtimeMs, items: [...items], raw: items.raw || [] };
  } catch {
    return null;
  }
}

// What PresentMon measured for the game itself (works for every game, no settings file needed)
function presentItems(pr) {
  if (!pr) return [];
  const items = [];
  const mode = String(pr.mode || '');
  push(items, 'Display mode (measured)',
    /Legacy Flip/i.test(mode) ? 'Exclusive fullscreen'
      : /Hardware.*Independent Flip/i.test(mode) ? 'Fullscreen / borderless (direct to screen)'
      : /Composed/i.test(mode) ? 'Windowed (goes through Windows)'
      : mode || null);
  if (pr.sync != null && pr.sync !== '') push(items, 'V-Sync (measured)', Number(pr.sync) > 0 ? 'On' : 'Off');
  push(items, 'Graphics API (measured)', { DXGI: 'DirectX 11 / 12', D3D9: 'DirectX 9' }[pr.runtime] || (pr.runtime && pr.runtime !== 'Other' ? pr.runtime : null));
  return items;
}

// The 5 key settings of a session, worked out from the full list:
// quality (e.g. ["Ultra", "High"] when mixed), upscaling (DLSS…), ray tracing, frame generation, resolution
const RANK = ['Cinematic', 'Overkill', 'Epic', 'Extreme', 'Ultra', 'Very High', 'High', 'Balanced', 'Medium', 'Normal', 'Basic', 'Low', 'Very Low', 'Minimum'];
const rankOf = (v) => RANK.findIndex((x) => x.toLowerCase() === String(v).toLowerCase().replace(/[_ ]+/g, ' ').replace(/ quality$/, ''));
function keySettings(items) {
  if (!items || !items.length) return {};
  const get = (re) => items.find((x) => re.test(x.k))?.v;
  const out = {};
  const preset = get(/^Quality preset$/);
  if (preset && !/%$/.test(preset)) out.quality = [preset];
  else {
    // count the quality words (Ultra, High…) of all the separate settings; keep the 2 most used, best first
    const count = {};
    for (const x of items) {
      if (/measured|Display mode|V-Sync|filtering/i.test(x.k)) continue;
      const r = rankOf(x.v);
      if (r >= 0) count[RANK[r]] = (count[RANK[r]] || 0) + 1;
    }
    const top = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 2).sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b));
    if (top.length) out.quality = top;
  }
  const dq = get(/^DLSS quality$/), aa = get(/upscaling/i), dl = get(/^DLSS$/);
  if (dq && dq !== 'Off') out.upscaling = /^DLAA$/i.test(dq) ? 'DLAA' : `DLSS ${dq}`;
  else if (aa && /DLSS|DLAA|FSR|XeSS|TSR|^Off$/i.test(aa)) out.upscaling = aa;
  else if (dl) out.upscaling = dl === 'On' ? 'DLSS' : 'Off';
  const pt = get(/^Path tracing$/), rt = get(/^Ray tracing$/) ?? get(/^Ray-traced/);
  if (pt === 'On') out.rt = 'Path tracing';
  else if (rt) out.rt = rt;
  const fg = get(/frame generation/i);
  if (fg) out.fg = fg;
  const res = get(/^Resolution$/), sc = get(/^(Resolution scale|3D resolution|Render resolution|Render quality)$/);
  if (res) out.res = res.replace(/\s*x\s*/i, ' x ') + (sc && sc !== '100%' ? ` @ ${sc}` : '');
  return out;
}

// A nice name for a game's process ("starwarsbattlefront" -> "STAR WARS Battlefront"), also for old sessions
const NAMES = { ...FROSTBITE, gta5: 'GTA V', gta5_enhanced: 'GTA V Enhanced', playgtav: 'GTA V', rdr2: 'Red Dead Redemption 2', rocketleague: 'Rocket League',
  r5apex: 'Apex Legends', r5apex_dx12: 'Apex Legends', cyberpunk2077: 'Cyberpunk 2077', cod: 'Call of Duty', 'fortniteclient-win64-shipping': 'Fortnite',
  valorant: 'VALORANT', 'valorant-win64-shipping': 'VALORANT', cs2: 'Counter-Strike 2', eldenring: 'ELDEN RING', minecraft: 'Minecraft', javaw: 'Minecraft',
  fc24: 'EA SPORTS FC 24', fc25: 'EA SPORTS FC 25', fc26: 'EA SPORTS FC 26', 'league of legends': 'League of Legends',
  rainbowsix: 'Rainbow Six Siege', rainbowsix_vulkan: 'Rainbow Six Siege', rainbowsix_dx11: 'Rainbow Six Siege', rainbowsix_dx12: 'Rainbow Six Siege',
  forzahorizon4: 'Forza Horizon 4', forzahorizon5: 'Forza Horizon 5', forzahorizon6: 'Forza Horizon 6',
  'tslgame': 'PUBG', 'escapethebackrooms-win64-shipping': 'Escape the Backrooms', nba2k25: 'NBA 2K25', nba2k26: 'NBA 2K26', nba2k27: 'NBA 2K27', 'ror2': 'Risk of Rain 2', 'riskofrain2': 'Risk of Rain 2' };
function friendlyName(proc) {
  const p = String(proc || '').replace(/\.exe$/i, '');
  return NAMES[p.toLowerCase()] || p.replace(/(-Win64-Shipping|-WinGDK-Shipping)$/i, '').replace(/Client$/i, '') || null;
}

const isKnownGame = (proc) => Object.hasOwn(NAMES, String(proc || '').replace(/\.exe$/i, '').toLowerCase());

module.exports = { isKnownGame, savedGames, savedGamesIn, readSettings, presentItems, keySettings, friendlyName };
