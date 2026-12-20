// Menus, loading screens and Alt+Tab in a session: the parts that are not real play.
// Games don't tell Windows "I'm in a menu", so it is worked out from what each second recorded:
//   away = the game was not the window in front (Alt+Tab, SysPulse or another app on top) — certain
//   menu = the mouse pointer was showing while the game was in front. Games that always show the pointer
//          (strategy games, MOBAs) are recognised: then the pointer is not used.
//   load = graphics card almost idle, very low FPS and the drives reading a lot
// Sessions recorded before the pointer was saved: no FPS between game seconds = another app in front (away),
// and FPS far above the usual with the graphics card half idle = a pause menu (they run uncapped and light).
// Used by the recorder (main) and by the window (sessions), so both work out the same parts.
(function (root) {
  const MIN_LEN = 3; // s: shorter parts are ignored (a quick look at the map is not a menu)
  const GAP = 2; // s: two parts this close are one
  const EDGE = 3; // seconds at most added to each side of a menu (the climb into it and out of it)
  const POINTER_GAME = 0.6; // pointer showing in more than 60% of the game's seconds = the game uses the pointer to play

  function kindOf(r, usePointer, old) {
    if (r.fg === 0 || (r.fps == null && r.t >= old.from && r.t <= old.to)) return 'away';
    if (old.med && r.fps != null && r.fps >= old.med * 1.8 && r.gl != null && r.gl < 70) return 'menu';
    if (usePointer && r.cur === 1) return 'menu';
    if (r.gl != null && r.gl < 25 && (r.fps == null || r.fps < 25) && (r.dr || 0) > 40) return 'load';
    return null;
  }

  // -> [{ a, b, k }] in seconds from the start (a = first second, b = last second + 1)
  function detect(rows) {
    if (!rows?.length) return [];
    const game = rows.filter((r) => r.fps != null && r.fg !== 0);
    const withPtr = game.filter((r) => r.cur != null);
    const usePointer = withPtr.length > 0 && withPtr.filter((r) => r.cur === 1).length / withPtr.length <= POINTER_GAME;
    const fpsRows = rows.filter((r) => r.fps != null);
    if (!fpsRows.length) return [];
    const sorted = fpsRows.map((r) => r.fps).sort((a, b) => a - b);
    const old = { from: fpsRows[0].t, to: fpsRows[fpsRows.length - 1].t, med: withPtr.length ? 0 : sorted[sorted.length >> 1] };
    const out = [];
    for (const r of rows) {
      const k = kindOf(r, usePointer, old);
      if (!k) continue;
      const last = out[out.length - 1];
      if (last && last.k === k && r.t - last.b <= GAP) last.b = r.t + 1;
      else out.push({ a: r.t, b: r.t + 1, k });
    }
    // a menu's edges: the second or two where the FPS is still climbing into it (or falling out of it) belong to it too
    const med = sorted[sorted.length >> 1], high = (r) => r && r.fps != null && r.fps > med * 1.25;
    for (const p of out) {
      if (p.k !== 'menu' || p.b - p.a < MIN_LEN) continue;
      let i = rows.findIndex((r) => r.t >= p.a);
      for (let n = 0; n < EDGE && high(rows[i - 1]); n++, i--) p.a = rows[i - 1].t;
      let j = rows.findIndex((r) => r.t >= p.b);
      for (let n = 0; j >= 0 && n < EDGE && high(rows[j]); n++, j++) p.b = rows[j].t + 1;
    }
    return out.filter((p) => p.b - p.a >= MIN_LEN).map((p) => ({ a: Math.round(p.a * 10) / 10, b: Math.round(p.b * 10) / 10, k: p.k }));
  }

  const inAny = (t, parts) => parts.some((p) => t >= p.a && t < p.b);

  // FPS without those parts. frames + fcount (frames of each second, recorder only) give exact 1% / 0.1% lows;
  // without them (the window) the lows are worked out from each second's 1% low (close, marked approx).
  // base = the session's own numbers (from every frame): without frames, they are scaled by how much the seconds change
  function play(rows, parts, frames, fcount, base) {
    if (!parts?.length) return null;
    const keep = rows.map((r) => !inAny(r.t, parts));
    const fps = rows.filter((r, i) => keep[i] && r.fps != null).map((r) => r.fps);
    if (!fps.length) return null;
    const r1 = (v) => Math.round(v * 10) / 10;
    const out = {
      fps: { avg: r1(fps.reduce((a, b) => a + b, 0) / fps.length), min: r1(Math.min(...fps)), max: r1(Math.max(...fps)) },
      secs: Math.round(rows.filter((r, i) => !keep[i]).length), // seconds left out
    };
    if (frames && fcount) {
      const ft = [];
      let at = 0;
      rows.forEach((r, i) => { const n = fcount[i] || 0; if (keep[i]) for (let j = at; j < at + n; j++) ft.push(frames[j]); at += n; });
      const total = ft.reduce((a, b) => a + b, 0);
      ft.sort((a, b) => a - b);
      const pc = (p) => ft[Math.min(ft.length - 1, Math.floor(ft.length * p))];
      out.avgFps = total > 0 ? Math.round((ft.length / total) * 1000) : null;
      out.low1 = ft.length ? Math.round(1000 / pc(0.99)) : null;
      out.low01 = ft.length ? Math.round(1000 / pc(0.999)) : null;
    } else {
      const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
      const lowsOf = (pick) => { const l = rows.filter((r, i) => pick(i) && r.low != null).map((r) => r.low).sort((a, b) => a - b); return l.length ? [l[Math.floor(l.length * 0.1)], l[Math.floor(l.length * 0.01)]] : [null, null]; };
      const allFps = rows.filter((r) => r.fps != null).map((r) => r.fps);
      // one steady ratio for both lows (the low end of each second's 1% low, with and without the parts): a loading screen's
      // near-zero seconds would make a ratio of the very lowest seconds jump wildly
      const [k1] = lowsOf((i) => keep[i]), [a1] = lowsOf(() => true);
      const scale = (b, kept, all) => (b != null && kept != null && all ? Math.round((b * kept) / all) : kept != null ? Math.round(kept) : null);
      out.avgFps = scale(base?.avgFps, mean(fps), mean(allFps));
      out.low1 = scale(base?.low1, k1, a1);
      out.low01 = base?.low01 != null && k1 != null && a1 ? Math.round((base.low01 * k1) / a1) : null;
      out.approx = true;
    }
    return out;
  }

  const NAMES = { away: 'Alt+Tab', menu: 'Menu', load: 'Loading' };
  const api = { detect, play, inAny, NAMES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Menus = api;
})(typeof window !== 'undefined' ? window : globalThis);
