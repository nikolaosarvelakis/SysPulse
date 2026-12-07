// Renders the SysPulse icon to PNGs (run with: electron helpers/make-icons.js, then node helpers/make-ico.js)
// 256/64 px come from assets/syspulse-icon.svg; 32/16 px from assets/syspulse-icon-small.svg
// (thicker lines, no grid, so the taskbar and tray icons stay readable).
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets');
async function render(file) {
  const win = new BrowserWindow({ width: 256, height: 256, show: false, frame: false, transparent: true, webPreferences: { offscreen: true } });
  const svg = fs.readFileSync(path.join(dir, file), 'utf8');
  await win.loadURL('data:text/html,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise((r) => setTimeout(r, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 256, height: 256 });
  win.destroy();
  return img;
}
app.whenReady().then(async () => {
  const big = await render('syspulse-icon.svg');
  fs.writeFileSync(path.join(dir, 'icon-256.png'), big.toPNG());
  fs.writeFileSync(path.join(dir, 'icon-64.png'), big.resize({ width: 64, height: 64, quality: 'best' }).toPNG());
  const small = await render('syspulse-icon-small.svg');
  for (const s of [32, 16]) fs.writeFileSync(path.join(dir, `icon-${s}.png`), small.resize({ width: s, height: s, quality: 'best' }).toPNG());
  app.quit();
});
