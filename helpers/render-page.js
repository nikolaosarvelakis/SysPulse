// Saves a picture of an HTML file (run with: electron helpers/render-page.js <html> <png> <width> <height>)
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const [html, png, w = '1900', h = '760'] = process.argv.slice(2);

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: +w, height: +h, show: false, webPreferences: { offscreen: true } });
  await win.loadFile(path.resolve(html));
  await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)');
  await new Promise((r) => setTimeout(r, 1500));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.resolve(png), img.toPNG());
  console.log('saved', png);
  app.quit();
});
