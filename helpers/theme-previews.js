// Makes preview pictures of every look (run with: electron helpers/theme-previews.js)
// It opens the app hidden, with demo data, and saves design/look-<name>-<page>.png
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const THEMES = (process.env.THEMES || 'midnight,carbon,neon,glass,racing').split(',');
const PAGES = (process.env.PAGES || 'dashboard,fans').split(',');
const out = path.join(__dirname, '..', 'design');
fs.mkdirSync(out, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: Number(process.env.W) || 1320, height: Number(process.env.H) || 840, show: false, webPreferences: { offscreen: true } });
  for (const theme of THEMES) {
    for (const page of PAGES) {
      await win.loadFile(path.join(__dirname, '..', 'src', 'ui', 'index.html'), { query: { theme, bg: process.env.BG || '', layout: process.env.LAYOUT || '', tiles: process.env.TILES || '', nav: process.env.NAV || '', mock: process.env.MOCK || '', ...(process.env.PANEL ? { panel: '1' } : {}) } });
      await wait(1500);
      // optional extra CSS (e.g. to rebuild an older look for a before/after picture)
      if (process.env.CSS) {
        await win.webContents.executeJavaScript(`{ const st = document.createElement('style'); st.textContent = ${JSON.stringify(process.env.CSS)}; document.head.appendChild(st); }`);
        await wait(400);
      }
      if (page !== 'dashboard') {
        await win.webContents.executeJavaScript(`document.querySelector('[data-page=${page}]').click()`);
        await wait(1200);
      }
      // optional clicks / scrolling before the picture (e.g. open a session, pick two to compare)
      if (process.env.JS) {
        await win.webContents.executeJavaScript(`(async () => { ${process.env.JS} })()`);
        await wait(1200);
      }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(out, `look-${theme}${process.env.NAME ? '-' + process.env.NAME : ''}${process.env.BG ? '-' + process.env.BG : ''}${process.env.LAYOUT ? '-' + process.env.LAYOUT : ''}${process.env.TILES ? '-' + process.env.TILES : ''}${process.env.NAV ? '-nav-' + process.env.NAV : ''}-${page}.png`), img.toPNG());
      console.log('saved', theme, page);
    }
  }
  app.quit();
});
