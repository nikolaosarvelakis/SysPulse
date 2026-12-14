// Safe bridge between the windows (HTML) and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (cb) => {
  const fn = (_e, data) => cb(data);
  ipcRenderer.on(ch, fn);
  return () => ipcRenderer.removeListener(ch, fn);
};

contextBridge.exposeInMainWorld('cp', {
  onSample: on('sample'),
  onRec: on('rec'),
  onSettings: on('settings'),
  onStatic: on('static'),
  status: () => ipcRenderer.invoke('status'),
  history: () => ipcRenderer.invoke('history'),
  fanCurves: () => ipcRenderer.invoke('fancurves'),
  hotkeyStatus: () => ipcRenderer.invoke('hotkeys:status'),
  pauseHotkeys: (paused) => ipcRenderer.invoke('hotkeys:pause', paused),
  closePanel: () => ipcRenderer.invoke('panel:close'),
  specs: () => ipcRenderer.invoke('specs'),
  recState: () => ipcRenderer.invoke('rec:state'),
  recToggle: () => ipcRenderer.invoke('rec:toggle'),
  listSessions: () => ipcRenderer.invoke('sessions:list'),
  getSession: (id) => ipcRenderer.invoke('sessions:get', id),
  deleteSession: (id) => ipcRenderer.invoke('sessions:delete', id),
  renameSession: (id, name) => ipcRenderer.invoke('sessions:rename', id, name),
  openSessionsFolder: () => ipcRenderer.invoke('sessions:folder'),
  displays: () => ipcRenderer.invoke('displays:list'),
  setSessionTags: (id, tags) => ipcRenderer.invoke('sessions:tags', id, tags),
  addSessionShots: (id) => ipcRenderer.invoke('sessions:addShots', id),
  sessionShot: (id, name) => ipcRenderer.invoke('sessions:shot', id, name),
  exportCard: (o) => ipcRenderer.invoke('card:export', o),
  copyCard: (o) => ipcRenderer.invoke('card:copy', o),
  showFile: (p) => ipcRenderer.invoke('file:show', p),
  deleteSessionShot: (id, name) => ipcRenderer.invoke('sessions:delShot', id, name),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  overlaySize: (w, h) => ipcRenderer.send('overlay:size', w, h),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
  restartAsAdmin: () => ipcRenderer.invoke('restart:admin'),
  updateInfo: () => ipcRenderer.invoke('update:get'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  onUpdate: on('update'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  updateDone: () => ipcRenderer.invoke('update:done'),
  onUpdateProgress: on('update:progress'),
  goBackground: () => ipcRenderer.invoke('app:background'),
  createShortcut: () => ipcRenderer.invoke('shortcut:create'),
  autostartGet: () => ipcRenderer.invoke('autostart:get'),
  batteryLog: () => ipcRenderer.invoke('battery:log'),
  screenTime: (from, to) => ipcRenderer.invoke('screentime:get', from, to),
  batteryHistory: () => ipcRenderer.invoke('battery:history'),
  autostartSet: (on) => ipcRenderer.invoke('autostart:set', on),
  adminOnceGet: () => ipcRenderer.invoke('adminonce:get'),
  adminOnceSet: (on) => ipcRenderer.invoke('adminonce:set', on),
  uninstallInfo: () => ipcRenderer.invoke('uninstall:info'),
  uninstall: (opts) => ipcRenderer.invoke('uninstall:run', opts),
});
