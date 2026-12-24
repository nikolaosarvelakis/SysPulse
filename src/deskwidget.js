// The desktop widget (Setup, off until you turn it on): small see-through boxes that belong to the desktop, under every other window.
// Each box is a window of its own, so you can drag it on its own (or all together: Setup). They are opened by the first one, so all of them share one process.
const path = require('path');
const { BrowserWindow, ipcMain, screen } = require('electron');

const KINDS = ['screen', 'apps', 'cpu', 'gpu'];
const GAP = 10, EDGE = 24, SNAP = 9;
const hit = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (b, d) => ({ ...b, x: Math.round(Math.max(d.x, Math.min(d.x + d.width - b.width, b.x))), y: Math.round(Math.max(d.y, Math.min(d.y + d.height - b.height, b.y))) });
const areaOf = (b) => screen.getDisplayNearestPoint({ x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }).workArea;

// { store, data() = the numbers, ui = folder of the pages, preload, toDesktop(hwnd), openMain(), changed(settings), awake() }
function createDeskWidget(o) {
  const wins = new Map(); // kind -> { win, ready }
  const sizes = {}; // kind -> [w, h], told by the page
  let from = null, timer = null, quitting = false, again = null;
  const conf = () => o.store.settings.deskWidget || {};
  const shown = () => (conf().on === true ? [...new Set(conf().show || ['screen', 'cpu', 'gpu'])].filter((k) => KINDS.includes(k)) : []); // in your order
  const zoom = () => conf().size || 1;
  const high = (k) => (conf().small?.[k] ? 104 : 172); // (the same as in widget.css)
  const sizeOf = (k) => sizes[k] || [Math.ceil(186 * zoom()), Math.ceil(high(k) * zoom())];
  const alive = (k) => { const w = wins.get(k); return w && !w.win.isDestroyed() ? w : null; };
  const each = (fn) => { for (const k of wins.keys()) { const w = alive(k); if (w) fn(w.win, k); } };
  const send = (win, ch, x) => { if (!win.isDestroyed()) win.webContents.send(ch, x); };
  const kindOf = (e) => { for (const k of wins.keys()) if (alive(k)?.win.webContents === e.sender) return k; return null; };

  // The nearest spot next to the others that covers none of them
  function free(b, taken, gap) {
    if (!taken.some((t) => hit(b, t))) return b;
    const d = areaOf(b), xs = [b.x, d.x, d.x + d.width - b.width], ys = [b.y, d.y, d.y + d.height - b.height]; let best = null, far = Infinity;
    for (const t of taken) { xs.push(t.x, t.x + t.width + gap, t.x - b.width - gap); ys.push(t.y, t.y + t.height + gap, t.y - b.height - gap); }
    for (const x of xs) for (const y of ys) {
      const f = { ...b, x, y }, how = Math.hypot(x - b.x, y - b.y);
      if (how < far && x >= d.x && y >= d.y && x + b.width <= d.x + d.width && y + b.height <= d.y + d.height && !taken.some((t) => hit(f, t))) { best = f; far = how; }
    }
    return best || b;
  }
  const boxOf = (l) => { const x = Math.min(...l.map((b) => b.x)), y = Math.min(...l.map((b) => b.y)); return { x, y, width: Math.max(...l.map((b) => b.x + b.width)) - x, height: Math.max(...l.map((b) => b.y + b.height)) - y }; };

  // Where they go: where you left each one, whole on a screen that is there now. Those you never moved stand in a line, in your order:
  // top right of the main screen, or where you dragged the whole line. last = the one you just dropped: it makes room, not the others.
  function places(last) {
    const c = conf(), out = {}, taken = [], gap = Math.round(GAP * zoom()), main = screen.getPrimaryDisplay().workArea, col = c.dir === 'col', put = (k, b) => taken.push(out[k] = free(inside(b, areaOf(b)), taken, gap));
    const list = shown().sort((a, b) => (a === last) - (b === last)), rest = [];
    for (const k of list) { const p = c.pos?.[k], [width, height] = sizeOf(k); if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) put(k, { x: p.x, y: p.y, width, height }); else rest.push(k); }
    if (!rest.length) return out;
    let x = 0, y = 0;
    const line = rest.map((k) => { const [width, height] = sizeOf(k), b = { x, y, width, height }; if (col) y += height + gap; else x += width + gap; return b; }), all = boxOf(line);
    const at = Number.isFinite(c.x) && Number.isFinite(c.y) ? { ...all, x: c.x, y: c.y } : { ...all, x: main.x + main.width - EDGE - all.width, y: main.y + EDGE }, to = inside(at, areaOf(at));
    rest.forEach((k, i) => put(k, { ...line[i], x: to.x + line[i].x, y: to.y + line[i].y }));
    return out;
  }
  function place() {
    if (from) return;
    const p = places();
    each((win, k) => { const b = p[k], n = win.getBounds(); if (b && (n.x !== b.x || n.y !== b.y || n.width !== b.width || n.height !== b.height)) win.setBounds(b); });
  }

  const tell = () => { let d; try { d = o.data(); } catch { return; } each((win) => send(win, 'widget', d)); };
  function toDesktop() { each((win) => { if (!win.isVisible()) return; const h = win.getNativeWindowHandle(); o.toDesktop(String(h.length >= 8 ? h.readBigInt64LE() : h.readInt32LE())); }); }

  const options = (k) => ({
    ...(places()[k] || {}), frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, minimizable: false, maximizable: false, fullscreenable: false, focusable: false,
    skipTaskbar: true, hasShadow: false, show: false, title: 'SysPulse widget', webPreferences: { preload: o.preload },
  });
  function keep(k, win) {
    const me = { win, ready: false };
    wins.set(k, me);
    win.webContents.setWindowOpenHandler(({ url }) => {
      const want = /\/widget\.html\?k=(\w+)$/.exec(url)?.[1];
      return KINDS.includes(want) && !alive(want) ? { action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: options(want) } : { action: 'deny' };
    });
    win.webContents.on('did-create-window', (w, { url }) => keep(/\?k=(\w+)$/.exec(url)[1], w));
    win.webContents.once('did-finish-load', () => { me.ready = true; sync(); });
    // (Windows closes it when Explorer restarts, because it belongs to the desktop: it comes back by itself)
    win.on('closed', () => {
      if (wins.get(k) === me) wins.delete(k);
      if (quitting || !shown().includes(k)) return;
      clearTimeout(again); again = setTimeout(sync, 4000);
    });
  }
  function sync() {
    if (quitting) return;
    const want = shown();
    for (const k of [...wins.keys()]) if (!want.includes(k)) { const w = alive(k); wins.delete(k); if (w) w.win.destroy(); }
    if (!want.length) { clearInterval(timer); timer = null; return; }
    if (!timer) timer = setInterval(() => { if (o.awake()) tell(); }, 60000);
    const miss = want.filter((k) => !alive(k));
    if (miss.length) {
      const opener = [...wins.keys()].map(alive).find((w) => w?.ready);
      if (opener) for (const k of miss) opener.win.webContents.executeJavaScript(`void window.open('widget.html?k=${k}')`, true).catch(() => {});
      else if (!wins.size) { const win = new BrowserWindow(options(miss[0])); keep(miss[0], win); win.loadFile(path.join(o.ui, 'widget.html'), { search: 'k=' + miss[0] }); }
    }
    place();
  }

  // Another size: the boxes keep the same places next to each other, on each screen
  function resized(old) {
    const c = conf(), k = zoom() / old, groups = new Map(), pos = {};
    for (const kind of KINDS) {
      const p = c.pos?.[kind]; if (!Number.isFinite(p?.x)) continue;
      const b = { x: p.x, y: p.y, width: 186 * old, height: high(kind) * old }, d = areaOf(b), id = d.x + ',' + d.y;
      if (!groups.has(id)) groups.set(id, { d, l: [] });
      groups.get(id).l.push([kind, b]);
    }
    for (const { d, l } of groups.values()) {
      const o0 = boxOf(l.map((g) => g[1])), l2 = l.map(([n, b]) => [n, { x: o0.x + (b.x - o0.x) * k, y: o0.y + (b.y - o0.y) * k, width: 186 * zoom(), height: high(n) * zoom() }]), a = boxOf(l2.map((g) => g[1])), to = inside(a, d);
      for (const [n, b] of l2) pos[n] = { x: Math.round(b.x - a.x + to.x), y: Math.round(b.y - a.y + to.y) };
    }
    if (Object.keys(pos).length) o.store.setSettings({ deskWidget: { pos } });
  }
  // Another order: they change places with each other
  function reordered(was) {
    const c = conf(), now = shown(), pos = {}, old = was.filter((k) => now.includes(k));
    if (!c.pos || old.length !== now.length || old.every((k, i) => k === now[i]) || !now.every((k) => Number.isFinite(c.pos[k]?.x))) return;
    now.forEach((k, i) => { pos[k] = { ...c.pos[old[i]] }; });
    o.store.setSettings({ deskWidget: { pos } });
  }

  // While you drag: it sticks lightly to the sides of the others, so they line up
  function snap(k, b) {
    const gap = Math.round(GAP * zoom()); let bx = SNAP, by = SNAP, x = b.x, y = b.y;
    each((win, n) => {
      if (n === k) return;
      const t = win.getBounds(), near = gap + SNAP * 2;
      if (b.y < t.y + t.height + near && t.y < b.y + b.height + near) for (const v of [t.x, t.x + t.width - b.width, t.x + t.width + gap, t.x - b.width - gap]) if (Math.abs(v - b.x) < bx) { bx = Math.abs(v - b.x); x = v; }
      if (b.x < t.x + t.width + near && t.x < b.x + b.width + near) for (const v of [t.y, t.y + t.height - b.height, t.y + t.height + gap, t.y - b.height - gap]) if (Math.abs(v - b.y) < by) { by = Math.abs(v - b.y); y = v; }
    });
    return { ...b, x, y };
  }

  ipcMain.handle('widget:data', () => { try { return o.data(); } catch { return null; } });
  ipcMain.on('widget:size', (e, w, h) => {
    const k = kindOf(e);
    if (!k || !(w > 20 && h > 20 && w < 3000 && h < 3000)) return;
    sizes[k] = [Math.round(w), Math.round(h)];
    place();
    const { win } = alive(k);
    if (!win.isVisible()) { win.showInactive(); toDesktop(); }
  });
  ipcMain.on('widget:move', (e, how, x, y) => {
    const k = kindOf(e); if (!k) return;
    const { win } = alive(k), [width, height] = sizeOf(k);
    if (how === 'start') { from = { k, at: {} }; each((w, n) => { from.at[n] = w.getBounds(); }); return; }
    if (from?.k !== k) return;
    const start = from.at[k], all = conf().together === true;
    if (how === 'move' && Number.isFinite(x) && Number.isFinite(y)) {
      if (all) each((w, n) => { const b = from.at[n], s = sizeOf(n); if (b) w.setBounds({ x: Math.round(b.x + x), y: Math.round(b.y + y), width: s[0], height: s[1] }); });
      else win.setBounds(snap(k, { x: Math.round(start.x + x), y: Math.round(start.y + y), width, height }));
    } else if (how === 'end') {
      from = null;
      const now = {}; each((w, n) => { now[n] = w.getBounds(); });
      const list = Object.values(now), box = boxOf(list), whole = list.every((b) => { const i = inside(b, areaOf(b)); return i.x === b.x && i.y === b.y; }), to = all && !whole ? inside(box, areaOf(now[k])) : box;
      if (all && !conf().pos) o.store.setSettings({ deskWidget: { x: to.x, y: to.y } }); // (still in a line)
      else {
        const pos = {}; for (const n in now) pos[n] = { x: now[n].x - box.x + to.x, y: now[n].y - box.y + to.y }; // (the others stay where they are too)
        o.store.setSettings({ deskWidget: { pos } });
        const p = places(k); for (const n in p) pos[n] = { x: p[n].x, y: p[n].y };
        o.store.setSettings({ deskWidget: { pos } });
      }
      place();
      o.changed(o.store.settings);
    } else if (how === 'stop') from = null;
  });
  ipcMain.on('widget:open', (e) => { if (kindOf(e)) { from = null; o.openMain(); } });
  ipcMain.handle('widget:reset', (_e, dir) => { o.store.setSettings({ deskWidget: { pos: null, x: null, y: null, dir: dir === 'col' ? 'col' : 'row' } }); each((win) => send(win, 'settings', o.store.settings)); place(); return o.store.settings; });

  return {
    sync, place, toDesktop, tell, each,
    settings(s, patch, before) { // before = what it was: { size, order }
      const d = patch.deskWidget;
      if (d?.size && before.size !== zoom()) { for (const k in sizes) delete sizes[k]; resized(before.size); }
      if (d?.small) for (const k in d.small) delete sizes[k];
      if (d?.show) reordered(before.order);
      if (patch.deskWidget) sync();
      each((win) => send(win, 'settings', o.store.settings));
      if ('tempUnit' in patch) tell();
    },
    now: () => ({ size: zoom(), order: shown() }),
    stop() { quitting = true; clearInterval(timer); clearTimeout(again); },
  };
}

module.exports = { createDeskWidget };
