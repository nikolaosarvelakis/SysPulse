// Menus, loading screens and Alt+Tab in a session: the parts that are not real play.
// Games don't tell Windows "I'm in a menu", so it is worked out from what each second recorded:
//   away = the game was not the window in front (Alt+Tab, SysPulse or another app on top) — certain
//   menu = the mouse pointer was showing while the game was in front. Games that always show the pointer
//          (strategy games, MOBAs) are recognised: then the pointer is not used.
//          Also FPS far above the usual with the graphics card half idle: pause menus run uncapped and light. Some games
//          (Red Dead Redemption 2) draw their own pointer, so for Windows it never shows and this is the only sign.
//   load = graphics card almost idle, very low FPS and the drives reading a lot
// Sessions recorded before the pointer was saved: no FPS between game seconds = another app in front (away).
// Used by the recorder (main) and by the window (sessions), so both work out the same parts.
(function (root) {
  const RULE = 2; // goes up when the menu rules change: store.js works the menus of earlier sessions out again (2: high FPS, short menu at the end)
  const MIN_LEN = 3; // s: shorter parts are ignored (a quick look at the map is not a menu)
  const GAP = 2; // s: two parts this close are one
  const EDGE = 3; // seconds at most added to each side of a menu (the climb into it and out of it)
  const POINTER_GAME = 0.6; // pointer showing in more than 60% of the game's seconds = the game uses the pointer to play

  function kindOf(r, usePointer, old) {
    if (r.fg === 0 || (r.fps == null && r.t >= old.from && r.t <= old.to)) return 'away';
    if (r.fps != null && r.fps >= old.med * 1.8 && r.gl != null && r.gl < 70) return 'menu';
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
    const old = { from: fpsRows[0].t, to: fpsRows[fpsRows.length - 1].t, med: sorted[sorted.length >> 1] };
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
    // long enough, or the very end: opening the menu (or leaving the game) to stop the recording takes only a second or two
    const lastT = rows[rows.length - 1].t, counts = (p) => p.b - p.a >= MIN_LEN || (p.k !== 'load' && p.b > lastT);
    for (const p of out) {
      if (p.k !== 'menu' || !counts(p)) continue;
      let i = rows.findIndex((r) => r.t >= p.a);
      for (let n = 0; n < EDGE && high(rows[i - 1]); n++, i--) p.a = rows[i - 1].t;
      let j = rows.findIndex((r) => r.t >= p.b);
      for (let n = 0; j >= 0 && n < EDGE && high(rows[j]); n++, j++) p.b = rows[j].t + 1;
    }
    return out.filter(counts).map((p) => ({ a: Math.round(p.a * 10) / 10, b: Math.round(p.b * 10) / 10, k: p.k }));
  }

  // Scenes: the game is in front and drawing, but it is not you playing (cutscenes, corners, replays, films).
  // Games don't announce these either. Three signs, each used only where it can be trusted:
  //   cut   = sports games (EA FC, PES, NBA 2K…): the match runs at one steady FPS, and the close-ups (corners, replays,
  //           celebrations) fall far below it with the graphics card at full. Only when the match itself is that steady.
  //   idle  = no key, mouse or controller touched for a while. Only if this session saw you using them most of the time
  //           (a controller SysPulse can't see would make everything look like a scene).
  //   still = the graphics card has almost nothing to draw although the game normally works it hard: a film, or a loading screen
  const SPORTS = /^(fc\d{2}|fifa|pes\d|efootball|nba2k|madden|nhl)/i;
  const IDLE_MIN = 8; // s without touching anything
  const STILL_MIN = 5;

  // parts = the menus found by detect(): a second is only ever one of the two
  function scenes(rows, parts) {
    if (!rows?.length) return [];
    const game = rows.filter((r) => r.fps != null && r.fg !== 0 && !inAny(r.t, parts || []));
    if (game.length < 20) return [];
    const mid = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
    const med = mid(game.map((r) => r.fps));
    const steady = SPORTS.test(game[game.length >> 1].app || '') && game.filter((r) => Math.abs(r.fps - med) <= med * 0.04).length >= game.length * 0.55;
    const gls = game.filter((r) => r.gl != null).map((r) => r.gl);
    const works = gls.length > 0 && mid(gls) >= 60;
    // seconds since the last key / mouse / controller input (kept since this version)
    const inp = game.filter((r) => r.id != null);
    const seen = inp.length >= game.length * 0.9 && inp.filter((r) => r.id <= 2).length >= inp.length * 0.4;
    // the pointer always showing = strategy, card or menu games: waiting there is part of playing
    const ptr = game.filter((r) => r.cur != null);
    const useIdle = seen && !(ptr.length && ptr.filter((r) => r.cur === 1).length > ptr.length * POINTER_GAME);

    const out = [];
    const add = (a, b, k, gap) => {
      const last = out[out.length - 1];
      if (last && last.k === k && a - last.b <= gap) last.b = Math.max(last.b, b);
      else out.push({ a, b, k });
    };
    const low = (r) => r && r.fps < med * 0.75 && (r.gl == null || r.gl >= 80);
    if (steady) {
      // from the first second that leaves the match's FPS to the last one before it is back
      const off = (r) => r && r.fps < med * 0.93;
      for (let i = 0; i < game.length; i++) {
        if (!low(game[i])) continue;
        let a = i, b = i;
        while (off(game[a - 1]) && i - a < EDGE) a--;
        while (off(game[b + 1])) b++;
        add(game[a].t, game[b].t + 1, 'cut', GAP + 1);
        i = b;
      }
    }
    const cuts = out.filter((p) => p.b - p.a >= 2);
    out.length = 0;
    if (works) for (const r of game) if (r.gl != null && r.gl < 25) add(r.t, r.t + 1, 'still', GAP);
    const stills = out.filter((p) => p.b - p.a >= STILL_MIN);
    out.length = 0;
    if (useIdle) for (const r of game) if (r.id >= IDLE_MIN) add(Math.max(0, r.t - r.id), r.t + 1, 'idle', GAP);
    const idles = [...out];

    // one list, in order, without the menus and without overlaps
    const all = [];
    let t0 = null, k0 = null, end = 0;
    const kindAt = (r) => (r.fps == null || r.fg === 0 || inAny(r.t, parts || []) ? null : inAny(r.t, cuts) ? 'cut' : inAny(r.t, stills) ? 'still' : inAny(r.t, idles) ? 'idle' : null);
    for (const r of rows) {
      const k = kindAt(r);
      if (k !== k0) { if (k0) all.push({ a: t0, b: Math.min(end, r.t), k: k0 }); t0 = r.t; k0 = k; }
      end = r.t + 1;
    }
    if (k0) all.push({ a: t0, b: end, k: k0 });
    const r1 = (v) => Math.round(v * 10) / 10;
    return all.filter((p) => p.b - p.a >= 1).map((p) => ({ a: r1(p.a), b: r1(p.b), k: p.k }));
  }

  // Everything a session's summary keeps about both: the parts, and the FPS without the menus (play), without the scenes
  // (playScenes) and without either (playBoth)
  function summary(rows, frames, fcount, base, pauses) {
    const parts = pauses || detect(rows), sc = scenes(rows, parts);
    const out = { scenes: sc, menusRule: RULE };
    if (parts.length && !pauses) { out.pauses = parts; out.play = play(rows, parts, frames, fcount, base); }
    if (sc.length) {
      out.playScenes = play(rows, sc, frames, fcount, base);
      if (parts.length) out.playBoth = play(rows, [...parts, ...sc], frames, fcount, base);
    }
    return out;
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
      // each second's 1% low covers the last 2000 frames (fps.js), so it still carries a part that ended a few seconds ago.
      // Enough seconds clear of that: their lower quarter is the session's 1% low (typically within 3%, checked on 24 sessions
      // where every frame was known)
      const clean = [];
      let since = Infinity;
      rows.forEach((r, i) => {
        if (r.fps == null) since = Infinity; // (no game: the 2000 frames start again)
        else if (!keep[i]) since = 0;
        else { since += r.fps; if (since >= 2000 && r.low != null) clean.push(r.low); }
      });
      if (clean.length >= 20) {
        clean.sort((a, b) => a - b);
        out.low1 = Math.min(Math.round(clean[Math.floor(clean.length * 0.25)]), out.avgFps ?? Infinity);
        out.low01 = base?.low01 != null && base?.low1 ? Math.round((base.low01 * out.low1) / base.low1) : null;
      }
      out.approx = true;
    }
    return out;
  }

  const NAMES = { away: 'Alt+Tab', menu: 'Menu', load: 'Loading', cut: 'Scene', idle: 'Scene', still: 'Video / loading' };
  const api = { detect, scenes, summary, play, inAny, NAMES, RULE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Menus = api;
})(typeof window !== 'undefined' ? window : globalThis);
