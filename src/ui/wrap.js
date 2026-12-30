// The Wrapped: what you did between two dates, from what SysPulse really counted. The same file on the PC and on the phone.
// build() only counts (main.js uses it too, for a year that ended); open() shows it over the app. What was not counted is not shown.
(function (root) {
  const DAY = 864e5;
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
  const add = (map, k, v) => map.set(k, (map.get(k) || 0) + v);
  // a line has room for this many points, so a saved one stays small
  const thin = (l, max = 60) => (l.length <= max ? l : Array.from({ length: max }, (_, i) => { const p = l.slice(Math.floor((i * l.length) / max), Math.max(Math.floor((i * l.length) / max) + 1, Math.floor(((i + 1) * l.length) / max))); return Math.max(...p); }));

  // "2560 x 1440 @ 150%" -> ['2K', '2560 x 1440']
  const NAMES = { '3840x2160': '4K', '2560x1440': '2K', '1920x1080': 'Full HD', '1280x720': 'HD', '3440x1440': 'Ultrawide 2K', '2560x1080': 'Ultrawide', '5120x1440': 'Super ultrawide', '7680x4320': '8K', '5120x2160': 'Ultrawide 5K' };
  const resOf = (s) => { const m = /(\d{3,5})\s*[x×]\s*(\d{3,5})/i.exec(String(s || '')); return m ? [NAMES[`${m[1]}x${m[2]}`] || `${m[1]} x ${m[2]}`, `${m[1]} x ${m[2]}`] : null; };

  const presets = (now = new Date()) => {
    const to = keyOf(now), back = (m) => { const last = new Date(now.getFullYear(), now.getMonth() - m + 1, 0).getDate(), d = new Date(now.getFullYear(), now.getMonth() - m, Math.min(now.getDate(), last), 12); d.setDate(d.getDate() + 1); return keyOf(d); }; // (31 May, one month back: 1 May)
    return { month: [back(1), to], three: [back(3), to], year: [`${now.getFullYear()}-01-01`, to] };
  };

  const STUB = /^fake$/i; // a program that only stands in for a game, not something you played
  // d = { sessions, screen: { first, since, days }, log: { since, days }, peaks: { cpu, gpu } }
  function build(d, from, to) {
    const a = dateOf(from).setHours(0, 0, 0, 0), z = dateOf(to).setHours(24, 0, 0, 0), days = d.screen?.days || {}, log = d.log?.days || {};
    const list = (d.sessions || []).filter((s) => !s.live && s.at >= a && s.at < z && s.secs > 0).sort((x, y) => x.at - y.at).map((s) => (STUB.test(s.game) ? { ...s, game: null } : s)), played = list.filter((s) => s.game);
    const R = { from, to };

    // the time at the PC
    const on = Object.keys(days).filter((k) => k >= from && k <= to && days[k].on > 0).sort();
    if (on.length) {
      const total = on.reduce((s, k) => s + days[k].on, 0), best = on.reduce((x, k) => (days[k].on > days[x].on ? k : x)), per = Array(7).fill(0), n = Array(7).fill(0);
      for (const k of on) { const w = dateOf(k).getDay(); per[w] += days[k].on; n[w]++; }
      const wd = per.map((m, i) => (n[i] >= 2 ? m / n[i] : 0)), top1 = wd.indexOf(Math.max(...wd));
      const all = []; for (let t = dateOf(on[0]); keyOf(t) <= on[on.length - 1]; t.setDate(t.getDate() + 1)) all.push(days[keyOf(t)]?.on || 0);
      R.time = { min: total, days: on.length, long: [best, days[best].on], line: thin(all), ...(on.length >= 14 && n.every(Boolean) ? { weekday: [top1, Math.round(wd[top1])] } : {}) };
    }
    // games and apps, by the time in front
    const games = new Map(), apps = new Map(), gameDays = new Set();
    for (const k of Object.keys(days)) if (k >= from && k <= to) for (const [n, m, g] of days[k].a || []) if (!STUB.test(n)) { add(g ? games : apps, n, m); if (g && m >= 5) gameDays.add(k); }
    for (const k of Object.keys(d.screen?.old || {})) if (k >= from && k <= to) for (const [n, m, g] of d.screen.old[k]) if (g && !STUB.test(n)) add(games, n, m);
    for (const s of played) gameDays.add(keyOf(new Date(s.at)));
    if (games.size) R.games = { list: top(games, 5), n: games.size };
    for (const n of ['Desktop', 'Lock screen', 'SysPulse']) apps.delete(n);
    if (apps.size) R.apps = top(apps, 5);
    let run = 0, most = 0, prev = 0; for (const k of [...gameDays].sort()) { const t = dateOf(k).getTime(); run = Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; prev = t; most = Math.max(most, run); }
    if (most > 1) R.streak = most;

    if (list.length) {
      const by = new Map(); for (const s of played) add(by, s.game, 1);
      const long = list.reduce((x, s) => (s.secs > x.secs ? s : x));
      R.sessions = { n: list.length, secs: list.reduce((s, x) => s + x.secs, 0), list: top(by, 5), long: [long.game || null, long.secs, long.at] };
    }
    const mean = (l, f) => { let s = 0, n = 0; for (const x of l) { const v = f(x); if (v != null) { s += v * x.secs; n += x.secs; } } return n ? s / n : null; };
    // FPS
    const f = played.filter((s) => s.fps?.avg);
    if (f.length) {
      const hi = f.reduce((x, s) => ((s.fps.max || 0) > (x.fps.max || 0) ? s : x)), by = new Map(); for (const s of f) by.set(s.game, [...(by.get(s.game) || []), s]);
      R.fps = { hi: hi.fps.max ? [hi.fps.max, hi.game, hi.at] : null, avg: Math.round(mean(f, (s) => s.fps.avg)), list: top(new Map([...by].map(([g, l]) => [g, Math.round(mean(l, (s) => s.fps.avg))])), 5), line: thin(f.map((s) => s.fps.avg)) };
    }
    // temperatures: every day since it is counted, and before that the sessions
    for (const [k, sk] of [['cpu', 'ct'], ['gpu', 'gt']]) {
      let hi = null, s = 0, n = 0; const up = (v, app, t) => { if (v != null && (!hi || v > hi[0])) hi = [v, app && !STUB.test(app) ? app : null, t]; };
      for (const x of list) if (x[sk]) { up(x[sk][1], x.game, x.at); if (!d.log?.since || x.at < d.log.since) { s += x[sk][0] * x.secs; n += x.secs; } }
      const each = []; // (the average of every day, for a PC with few sessions)
      for (const day of Object.keys(log).sort()) if (day >= from && day <= to && log[day][k]) { const [v, t, app, sum, secs] = log[day][k]; up(v, app, t); s += sum; n += secs; if (secs > 0) each.push(Math.round((sum / secs) * 10) / 10); }
      const p = d.peaks?.[k]; if (p && p.t >= a && p.t < z) up(p.v, p.app, p.t);
      if (hi) R[k] = { hi, avg: n ? Math.round((s / n) * 10) / 10 : null, line: thin(list.filter((x) => x[sk]).map((x) => x[sk][1])), mid: thin(list.filter((x) => x[sk]).map((x) => x[sk][0])), each: thin(each) };
    }
    { // the games that heat it the most, by their average (the graphics card; the processor if that one has no sensor)
      const sk = R.gpu ? 'gt' : 'ct', by = new Map(); for (const s of played) if (s[sk]) by.set(s.game, [...(by.get(s.game) || []), s]);
      if (by.size > 1) R.warm = { of: R.gpu ? 'GPU' : 'CPU', list: top(new Map([...by].map(([g, l]) => [g, Math.round(mean(l, (s) => s[sk][0]) * 10) / 10])), 3) };
    }
    // resolutions, by the time you played in each. most: those with the most sessions, which may be others
    const res = new Map(), sub = {}, times = new Map(); let known = 0;
    for (const s of played) { const r = resOf(s.tags?.res); if (r) { known++; add(times, r[0], 1); add(res, r[0], s.secs); sub[r[0]] = r[1]; } }
    if (res.size) R.res = { list: [...res].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([n, v]) => [n, v, sub[n], times.get(n)]), all: [...res.values()].reduce((x, y) => x + y, 0), known, of: played.length, most: [Math.max(...times.values()), [...times].filter((x) => x[1] === Math.max(...times.values())).map((x) => x[0])] };
    // how you play: what held the PC back, and the upscaling / frame generation you had on the longest
    const bn = played.filter((s) => s.bn);
    if (bn.length) R.held = { gpu: Math.round(mean(bn, (s) => s.bn.gpu || 0)), cpu: Math.round(mean(bn, (s) => s.bn.cpu || 0)), limit: Math.round(mean(bn, (s) => s.bn.limit || 0)) };
    for (const [k, id] of [['up', 'upscaling'], ['fg', 'fg']]) { const m = new Map(); for (const s of played) { const v = s.tags?.[id]; if (v && v !== 'Off') add(m, String(v), s.secs); } if (m.size) R[k] = top(m, 1)[0][0]; }
    // the look
    const look = new Map(); for (const k of Object.keys(log)) if (k >= from && k <= to) for (const [n, m] of Object.entries(log[k].look || {})) add(look, n, m);
    if (look.size) { const t = new Map(), c = new Map(); for (const [n, m] of look) { const [x, y] = n.split('|'); add(t, x, m); add(c, y, m); } R.look = { list: top(look, 4), all: [...look.values()].reduce((x, y) => x + y, 0), theme: top(t, 1)[0], accent: top(c, 1)[0] }; }
    const first = (d.sessions || []).reduce((x, s) => Math.min(x, s.at), Infinity);
    R.since = { sessions: Number.isFinite(first) ? first : null, screen: d.screen?.first ? dateOf(d.screen.first).getTime() : null, apps: d.screen?.since || null, look: d.log?.since || null };
    return R;
  }
  const empty = (R) => !R.time && !R.games && !R.sessions;

  // ---------- how it looks
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const hm = (m) => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)}h ${pad(m % 60)}m` : `${m}m`; };
  const say = (t, year) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
  const range = (R) => { const a = dateOf(R.from), b = dateOf(R.to), y = a.getFullYear() !== b.getFullYear(); return R.from === R.to ? say(b, true) : `${say(a, y)} to ${say(b, true)}`; };
  const KIND = { month: '1 month', three: '3 months', year: 'This year', own: 'Your dates' };
  const titleOf = (w) => (w.kind === 'year' ? w.from.slice(0, 4) : w.kind === 'own' ? 'Your dates' : KIND[w.kind]);
  const and = (l) => (l.length < 2 ? l[0] : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1]);
  const STAR = '<svg class="wr-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3.2c.7 4.7 2.6 6.6 7.3 7.3-4.7.7-6.6 2.6-7.3 7.3-.7-4.7-2.6-6.6-7.3-7.3 4.7-.7 6.6-2.6 7.3-7.3z"/><path d="M18.6 14.6c.3 2.2 1.200 3.100 3.400 3.400-2.200.3-3.100 1.200-3.400 3.400-.3-2.200-1.200-3.100-3.400-3.400 2.200-.3 3.100-1.200 3.400-3.400z"/></svg>';

  // The line: one line that runs through all the pages. On each page it is something of yours: your days, your FPS, the steps of the podium.
  // Points are 0-100 across and 0-100 up; it comes in and goes out on the ground, where the line of the whole Wrapped runs.
  const BASE = 0; // (under it: the strip with the arrows, the same height on every page)
  const path = (pts) => 'M' + pts.map(([x, y]) => `${x.toFixed(2)} ${(100 - y).toFixed(2)}`).join('L');
  const drawn = (pts, cls = '') => `<path class="wr-fill ${cls}" d="${path(pts)}L100 100L0 100Z"/><path class="wr-ln ${cls}" d="${path(pts.slice(1, -1))}"/>`; // (on the ground runs .wr-go, which fills up page by page)
  const chart = (inner) => `<svg class="wr-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${inner}</svg>`;
  const beat = () => chart(drawn([[0, BASE], ...Array.from({ length: 81 }, (_, i) => { const x = 14 + i * 0.9, g = (c, w, h) => h * Math.exp(-(((x - c) / w) ** 2)); return [x, BASE + g(33, 6.5, 40) + g(52, 6, 74) + g(70, 6.500, 52)]; }), [100, BASE]]));
  // values -> points between x0 and x1; lo-hi is what fits in the height
  const pts = (l, lo, hi, x0 = 7, x1 = 93) => { const v = l.length > 1 ? l : [l[0], l[0]]; return [[0, BASE], [x0 - 3, BASE], ...v.map((y, i) => [x0 + ((x1 - x0) * i) / (v.length - 1), 8 + (78 * (y - lo)) / (hi - lo || 1)]), [x1 + 3, BASE], [100, BASE]]; };

  // first, second and third: [name, how much, small text]. The same amount shares the place.
  function steps(l) {
    const p = l.slice(0, 3).map((x, i, a) => ({ x, place: 1 + a.filter((y) => y[3] > x[3]).length })), H = { 1: 56, 2: 38, 3: 22 };
    const cols = p.length === 1 ? [[35, 65, p[0]]] : p.length === 2 ? [[20, 50, p[0]], [50, 80, p[1]]] : [[5, 35, p[1]], [35, 65, p[0]], [65, 95, p[2]]];
    return [cols, H];
  }
  function podium(l) {
    const [cols, H] = steps(l);
    const line = [[0, BASE]]; let y = BASE;
    for (const [a, b, c] of cols) { const h = H[c.place]; line.push([a, y], [a, h], [b, h]); y = h; }
    line.push([cols[cols.length - 1][1], BASE], [100, BASE]);
    return chart(drawn(line)) + `<ol class="wr-pod">${cols.map(([a, b, c]) => `<li style="left:${a}%;width:${b - a}%;bottom:${H[c.place]}%;order:${c.place}" class="p${c.place}"><b>${esc(c.x[0])}</b><span>${esc(c.x[1])}</span>${c.x[2] ? `<small>${esc(c.x[2])}</small>` : ''}<i style="--h:${H[c.place]}" aria-label="Place ${c.place}">${c.place}</i></li>`).join('')}</ol>`;
  }
  const place = (l, i) => 1 + l.filter((y) => y[1] > l[i][1]).length;
  const byTime = (l) => [...l].sort((x, y) => y[1] - x[1]);
  // one under the other with a bar: [name, amount, words, small text]
  const bars = (l) => { const max = Math.max(...l.map((x) => x[1])); return `<div class="wr-bars">${l.map(([n, v, t, more], i) => `<div><span><em>${place(l, i)}</em>${esc(n)}${more ? `<small>${esc(more)}</small>` : ''}</span><b>${esc(t)}</b><i><u style="width:${Math.max(2, (v / max) * 100)}%"></u></i></div>`).join('')}</div>`; };
  // one under the other, the first the biggest: [name, words, amount]
  const ladder = (l) => `<ol class="wr-ladder">${l.slice(0, 3).map(([n, t], i, a) => `<li class="p${place(a.map((x) => [0, x[2]]), i)}"><em>${place(a.map((x) => [0, x[2]]), i)}</em><b>${esc(n)}</b><span>${esc(t)}</span></li>`).join('')}</ol>`;
  const degrees = (o) => (v) => Math.round(o.unit === 'F' ? (v * 9) / 5 + 32 : v) + '°';
  const names = (l, n) => (l.find((x) => x[0] === n) || [n, n])[1];

  // the last card: hours, games, FPS and temperatures, the rest
  function facts(R, o) {
    const T = degrees(o);
    const two = (a, b) => [a, b].filter(Boolean).join(', ');
    return [[R.time && ['At your PC', hm(R.time.min)], R.time && ['Longest day', `${hm(R.time.long[1])}, ${say(dateOf(R.time.long[0]))}`], R.sessions && ['Recorded', `${hm(R.sessions.secs / 60)} in ${R.sessions.n} session${R.sessions.n === 1 ? '' : 's'}`]],
      [R.games && ['Most played', R.games.list[0][0]], R.sessions?.list.length && ['Most sessions', and(R.sessions.list.filter((x) => x[1] === R.sessions.list[0][1]).slice(0, 2).map((x) => x[0]))]],
      [R.fps && ['FPS', two(`${R.fps.avg} average`, R.fps.hi && `${R.fps.hi[0]} highest`)], ...[['GPU', R.gpu], ['CPU', R.cpu]].map(([k, x]) => x && [k, two(x.avg != null && `${T(x.avg)} average`, `${T(x.hi[0])} highest`)])],
      [R.res && ['Resolution', ((x) => `${x[0]}, ${hm(x[1] / 60)}`)(byTime(R.res.list)[0])], R.look && ['Look', `${names(o.themes, R.look.theme[0])}, ${names(o.accents, R.look.accent[0]).toLowerCase()}`]]].map((g) => g.filter(Boolean)).filter((g) => g.length);
  }
  function slides(R, w, o) {
    const S = [], page = (cls, h, p, body) => S.push(`<section class="wr-page ${cls}"><div class="wr-txt"><h2>${h}</h2>${p ? `<p>${p}</p>` : ''}</div><div class="wr-art">${body}</div></section>`), T = degrees(o);
    const at = (game, t) => `${game ? esc(game) + ', ' : ''}${say(t)}`, first = (l) => l.filter((x) => x[1] === l[0][1]).map((x) => esc(x[0]));
    page('ac', w.kind === 'year' ? `Your ${R.from.slice(0, 4)} with SysPulse` : 'Your time with SysPulse', range(R), beat());
    if (R.time) {
      const t = R.time, hi = Math.max(...t.line), wd = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
      page('', `${hm(t.min)} at your PC`, `${t.days > 1 ? `That is ${hm(t.min / t.days)} a day, on ${t.days} days. ` : ''}The longest day was ${dateOf(t.long[0]).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}, with ${hm(t.long[1])}.${t.weekday ? ` ${wd[t.weekday[0]]} are your busiest.` : ''}`, chart(drawn(pts(t.line, 0, hi))) + (t.line.length > 2 ? '<span class="wr-cap">Every day, from the first to the last</span>' : ''));
    }
    if (R.games) page('', `You played ${first(R.games.list.slice(0, 1))[0]} the longest`, `${R.games.n > 1 ? `Out of ${R.games.n} games. ` : ''}${R.streak ? `Your longest run was ${R.streak} days in a row with a game.` : ''}`, podium(R.games.list.map(([n, m]) => [n, hm(m), '', Math.round(m)])));
    if (R.sessions?.list.length) {
      const s = R.sessions, f = first(s.list), n = s.list[0][1], long = `The longest took ${hm(s.long[1] / 60)}: ${at(s.long[0], s.long[2])}.`;
      page('', f.length > 3 ? `${s.n} sessions` : `${n} ${n === 1 ? 'session' : 'sessions'} of ${and(f)}${f.length > 1 ? ', each' : ''}`, `${s.n} ${s.n === 1 ? 'session' : 'sessions'} in all, ${hm(s.secs / 60)} recorded. ${long}`, ladder(s.list.map(([g, c]) => [g, `${c} ${c === 1 ? 'session' : 'sessions'}`, c])));
    }
    if (R.res) { // ranked by the time you played in it, and then which one had the most sessions (a Wrapped saved before that may know only the hours)
      const r = R.res, l = byTime(r.list), max = Math.max(...l.map((x) => x[3] || 0)), [c, most] = r.most || [max, max ? l.filter((x) => x[3] === max).map((x) => x[0]) : []], times = (n) => `${n} ${n === 1 ? 'session' : 'sessions'}`;
      page('', `You played mostly in ${esc(l[0][0])}`, `${!c || l.length < 2 || (c < 2 && most.length > 1) ? '' : most.length === 1 ? `The most sessions were ${most[0] === l[0][0] ? 'there too' : `in ${esc(most[0])}`}: ${c} of ${r.known}. ` : most.length < 4 ? `${and(most.map(esc))} had the most sessions, ${c} each. ` : ''}${r.known < r.of ? `The resolution is known for ${r.known} of ${r.of} sessions.` : ''}`, bars(l.map(([n, v, px, k]) => [n, v, hm(v / 60), k ? `${px === n ? '' : px + ', '}${times(k)}` : px])));
    }
    if (R.fps) {
      const f = R.fps, lo = Math.min(...f.line), hi = Math.max(...f.line);
      page('', f.hi ? `${f.hi[0]} FPS was your highest` : `${f.avg} FPS on average`, `${f.hi ? `${at(f.hi[1], f.hi[2])}. ` : ''}${f.hi ? `On average you played at ${f.avg} FPS.` : ''}`, (f.line.length > 2 ? chart(drawn(pts(f.line, lo * 0.8, hi))) + '<span class="wr-cap">Average FPS, session by session</span>' : '') + (f.list.length > 1 ? `<div class="wr-side"><h3>Highest average</h3>${f.list.slice(0, 3).map(([g, v], i, a) => `<div><span><em>${place(a, i)}</em>${esc(g)}</span><b>${v}</b></div>`).join('')}</div>` : ''));
    }
    if (R.cpu || R.gpu) {
      const both = [R.cpu, R.gpu].filter(Boolean), l = both.flatMap((x) => x.line), lo = Math.min(...l) - 6, hi = Math.max(...l), hot = both.reduce((x, y) => (y.hi[0] > x.hi[0] ? y : x)), avg = both.some((x) => x.avg != null && x.mid);
      const one = (n, x, c) => (x ? `<div class="${c}"><h3>${n}</h3><strong>${T(x.hi[0])}</strong><span>${at(x.hi[1], x.hi[2])}</span>${x.avg != null && !avg ? `<span>${T(x.avg)} on average</span>` : ''}</div>` : '');
      S.push(`<section class="wr-page wr-heat"><div class="wr-txt"><h2>${T(hot.hi[0])} was the hottest it got</h2><div class="wr-two">${one('CPU', R.cpu, 'c')}${one('GPU', R.gpu, 'g')}</div></div><div class="wr-art">${l.length > 3 ? chart((R.gpu?.line.length > 1 ? drawn(pts(R.gpu.line, lo, hi), 'g') : '') + (R.cpu?.line.length > 1 ? drawn(pts(R.cpu.line, lo, hi)) : '')) + '<span class="wr-cap">The highest of each session</span>' : ''}</div></section>`);
      if (avg) { // the averages have a page of their own (a Wrapped saved before that shows them above)
        // the line: every session, or every day when there are only a few sessions
        const day = !both.some((x) => x.mid?.length > 3), of = (x) => (day ? x?.each : x?.mid) || [], min = day ? 0 : 1, m = both.flatMap(of), a = Math.min(...m) - 6, z = Math.max(...m), num = (n, x, c) => (x?.avg != null ? `<div class="${c}"><h3>${n}</h3><strong>${T(x.avg)}</strong></div>` : '');
        S.push(`<section class="wr-page wr-mid"><div class="wr-txt"><h2>On average it was cooler</h2><div class="wr-two">${num('CPU', R.cpu, 'c')}${num('GPU', R.gpu, 'g')}</div></div><div class="wr-art">${R.warm ? `<div class="wr-side"><h3>Hottest games for the ${R.warm.of}</h3>${R.warm.list.map(([g, v], i, l) => `<div><span><em>${place(l.map(([n, x]) => [n, parseInt(T(x), 10)]), i)}</em>${esc(g)}</span><b>${T(v)}</b></div>`).join('')}</div>` : ''}${both.some((x) => of(x).length > min) ? chart((of(R.gpu).length > min ? drawn(pts(of(R.gpu), a, z), 'g') : '') + (of(R.cpu).length > min ? drawn(pts(of(R.cpu), a, z)) : '')) + `<span class="wr-cap">The average of each ${day ? 'day' : 'session'}</span>` : ''}</div></section>`);
      }
    }
    if (R.held) {
      const l = [['GPU', R.held.gpu], ['CPU', R.held.cpu], ['FPS limit', R.held.limit]].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]), more = [R.up ? `Your upscaling was mostly ${esc(R.up)}` : '', R.fg ? `your frame generation ${esc(R.fg === 'On' ? 'on' : R.fg)}` : ''].filter(Boolean).join(' and ');
      if (l.length) page('wr-flat', `The ${l[0][0]} set the pace`, more ? more[0].toUpperCase() + more.slice(1) + '.' : '', bars(l.map(([n, v]) => [n, v, v + '%'])));
    }
    if (R.apps) page('wr-flat', `Away from games: ${esc(R.apps[0][0])}`, `${hm(R.apps[0][1])} in front of you.`, podium(R.apps.map(([n, m]) => [n, hm(m), '', Math.round(m)])));
    if (R.look) {
      const [t, tm] = R.look.theme, [c] = R.look.accent, hex = (o.accents.find((x) => x[0] === c) || [])[2] || '#888';
      page('wr-flat wr-look', `${esc(names(o.themes, t))}, with ${esc(names(o.accents, c).toLowerCase())}`, `The colours you had on the most. Counted since ${say(R.since.look)}.`, `<div class="wr-app" data-t="${esc(t)}" style="--c:${hex}"><u></u><div><i></i><i></i><i></i><i class="on"></i></div></div>${R.look.list.length > 1 ? `<div class="wr-side"><h3>Your looks</h3>${R.look.list.slice(0, 3).map(([n, m], i, a) => { const [x, y] = n.split('|'); return `<div><span><em>${place(a, i)}</em>${esc(names(o.themes, x))}, ${esc(names(o.accents, y).toLowerCase())}</span><b>${hm(m)}</b></div>`; }).join('')}</div>` : ''}`);
    }
    const kv = facts(R, o);
    const n = R.since, since = [[n.sessions, 'sessions'], [n.screen, 'screen time'], [n.apps, 'apps'], [n.look, 'colours']].filter((x) => x[0]);
    S.push(`<section class="wr-page ac wr-sum"><div class="wr-txt"><h2>${range(R)}</h2><div class="wr-kv">${kv.map((g) => `<dl>${g.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`).join('')}</div>${since.length ? `<p class="wr-since">Counting began: ${since.map(([t, k]) => `${k} ${say(t, new Date(t).getFullYear() !== dateOf(R.to).getFullYear())}`).join(', ')}.</p>` : ''}<div class="wr-btns"><button class="wr-btn" data-wr="keep">${w.saved ? 'Saved' : o.small ? 'Save' : 'Save this Wrapped'}</button>${o.onCopy ? `<button class="wr-btn quiet" data-wr="copy">${o.small ? 'Send' : 'Copy'}</button>` : ''}<button class="wr-btn quiet" data-wr="pick">Other dates</button></div></div></section>`);
    return S;
  }

  // ---------- the picture for a chat: the last card and your three games, in the colours you see. -> a PNG
  async function picture(w, o, page) {
    const R = w.r, cs = getComputedStyle(page), W = 1080, M = 84, family = cs.fontFamily, ink = cs.color, groups = facts(R, o), kinds = R.games ? R.games.list.map(([n, m]) => [n, hm(m), '', Math.round(m)]) : R.sessions?.list.map(([n, c]) => [n, `${c} ${c === 1 ? 'session' : 'sessions'}`, '', c]) || [];
    const rows = groups.reduce((n, g) => n + g.length, 0), y0 = 262, yr = y0 + rows * 56 + (groups.length - 1) * 30, ground = kinds.length ? yr + 470 : yr + 30, H = ground + 104;
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H;
    const text = (t, px, py, size, weight = 700, max = W - M - px) => { t = String(t); do { x.font = `${weight} ${size}px ${family}`; } while (x.measureText(t).width > max && (size -= 1) > 20); while (x.measureText(t).width > max && t.length > 4) t = t.slice(0, -2).trimEnd() + '…'; x.fillText(t, px, py); };
    x.fillStyle = cs.backgroundColor; x.fillRect(0, 0, W, H); x.fillStyle = ink; x.strokeStyle = ink; x.textBaseline = 'alphabetic';
    text(w.kind === 'year' ? `My ${R.from.slice(0, 4)} with SysPulse` : 'My time with SysPulse', M, 138, 72); text(range(R), M, 192, 34, 400);
    let y = y0 + 34; for (const g of groups) { for (const [k, v] of g) { text(k, M, y, 32, 400, 270); text(v, M + 290, y, 34); y += 56; } y += 30; }
    if (kinds.length) { // the podium, on the ground
      const [cols, S] = steps(kinds), px = (v) => (v / 100) * W, up = (v) => ground - v * 5; x.lineWidth = 7; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(px(cols[0][0]), ground);
      for (const [a, b, z] of cols) { x.lineTo(px(a), up(S[z.place])); x.lineTo(px(b), up(S[z.place])); } x.lineTo(px(cols[cols.length - 1][1]), ground); x.globalAlpha = 0.14; x.fill(); x.globalAlpha = 1; x.stroke(); x.textAlign = 'center';
      for (const [a, b, z] of cols) { const mid = px((a + b) / 2), top = up(S[z.place]), wide = px(b - a) - 28; text(z.x[1], mid, top - 22, 28, 400, wide); text(z.place, mid, top + 66, 52);
        const L = [], size = z.place === 1 ? 36 : 30; x.font = `700 ${size}px ${family}`; for (const q of z.x[0].split(/\s+/)) { const l = L[L.length - 1]; if (l && x.measureText(`${l} ${q}`).width <= wide) L[L.length - 1] = `${l} ${q}`; else L.push(q); }
        if (L.length > 3) L.splice(3, L.length, L[2] + '…'), L.splice(3); L.forEach((l, i) => text(l, mid, top - 66 - (L.length - 1 - i) * size * 1.15, size, 700, wide)); }
      x.textAlign = 'left';
    }
    x.globalAlpha = 0.14; x.fillRect(0, ground, W, H - ground); x.globalAlpha = 1; x.fillRect(0, ground - 3.5, W, 7);
    const star = new Path2D([...STAR.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('')); x.save(); x.translate(M - 6, ground + 27); x.scale(2.1, 2.1); x.fill(star); x.restore(); text('SysPulse Wrapped', M + 56, ground + 64, 32);
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/png'));
  }

  // it is made while you look at the last card, so the button does not have to wait for it
  let made = null, soon = 0;
  function pictureOf(page) {
    const c = getComputedStyle(page), look = [c.backgroundColor, c.color, c.fontFamily].join('|');
    if (made?.w !== cur || made.look !== look) { const m = made = { w: cur, look, png: picture(cur, o, page) }; m.png.catch(() => { if (made === m) made = null; }); }
    return made.png;
  }
  function ahead(page) {
    clearTimeout(soon); if (!o.onCopy || !page.classList.contains('wr-sum')) return;
    soon = setTimeout(() => { if (box && cur && page.isConnected && !page.inert) pictureOf(page).then((png) => { if (box) return o.onReady?.(png); }).catch(() => {}); }, 650); // (after the card came in, so its movement stays smooth)
  }

  // ---------- open it. o = { data, saved: [], themes, accents, unit, onSave(w) -> list, onDrop(id) -> list, onCopy(png) -> what the button says then, onReady(png) when that picture is made, small: short words on the buttons, onClose() }
  let box = null, o = null, cur = null, at = 0, kind = 'year', dates = null, end = null, month = null; // end: which of the two dates the calendar changes (0 from, 1 to), month: the one it shows
  const $ = (s) => box.querySelector(s);
  const firstDay = () => { const n = [o.data.screen?.first && dateOf(o.data.screen.first).getTime(), ...(o.data.sessions || []).map((s) => s.at)].filter(Boolean); return n.length ? keyOf(new Date(Math.min(...n))) : null; };
  // our own calendar, so it has the colours of the app: the two dates and the days between them
  const nice = (k) => dateOf(k).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const CAL_IC = '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10.500h16M8.500 3v4M15.500 3v4"/></svg>';
  const datesHtml = () => ['From', 'To'].map((n, i) => `<button class="wr-date" data-wr-end="${i}" aria-expanded="${end === i}"><span>${n}</span><b>${nice(dates[i])}</b>${CAL_IC}</button>`).join('');
  const monthOf = (k) => k.slice(0, 7), moveMonth = (m, n) => { const [y, x] = m.split('-').map(Number); return monthOf(keyOf(new Date(y, x - 1 + n, 1, 12))); };
  function calHtml() {
    if (end == null) return '';
    const today = keyOf(new Date()), first = firstDay() || today, [y, m] = month.split('-').map(Number), lead = (new Date(y, m - 1, 1, 12).getDay() + 6) % 7, n = new Date(y, m, 0).getDate(), [a, b] = dates;
    const day = (i) => { const k = `${month}-${pad(i)}`, on = k === a || k === b, c = [k >= a && k <= b && 'in', k === a && 's', k === b && 'e', on && 'on', k === today && 'today'].filter(Boolean).join(' ');
      return `<button data-wr-day="${k}" class="${c}" ${k < first || k > today ? 'disabled' : ''} aria-pressed="${on}" aria-label="${dateOf(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}"><span>${i}</span></button>`; };
    return `<div class="wr-cal-h"><b>${new Date(y, m - 1, 1, 12).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button data-wr-month="-1" aria-label="The month before" ${month <= monthOf(first) ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="m14.500 6-6 6 6 6"/></svg></button><button data-wr-month="1" aria-label="The next month" ${month >= monthOf(today) ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="m9.500 6 6 6-6 6"/></svg></button></div>
      <div class="wr-cal-g">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<i>${d}</i>`).join('')}${'<em></em>'.repeat(lead)}${Array.from({ length: n }, (_, i) => day(i + 1)).join('')}</div>`;
  }
  const note = () => { const f = firstDay(); return f ? `SysPulse has something for you since ${say(dateOf(f), true)}.${kind === 'year' ? ' Every January it starts again, and the year that ended is saved here.' : ''}` : 'Nothing is counted yet. Use your PC with SysPulse open and come back.'; };
  function cal(focus) {
    const p = $('.wr-note'); p.hidden = end != null; p.textContent = note();
    $('.wr-dates').innerHTML = datesHtml(); const c = $('.wr-cal'); c.innerHTML = calHtml(); c.hidden = end == null;
    box.querySelectorAll('[data-wr-kind]').forEach((x) => x.setAttribute('aria-pressed', String(kind === x.dataset.wrKind)));
    if (focus) $(focus)?.focus({ preventScroll: true }); if (end != null) c.scrollIntoView({ block: 'nearest' });
  }
  function picker(msg = '') {
    cur = null; end = null; const P = presets(), f = firstDay(); dates = kind === 'own' && dates ? dates : P[kind] || P.year;
    box.className = 'wrapd';
    box.innerHTML = `<div class="wr-pick" role="dialog" aria-modal="true" aria-label="Wrapped"><button class="wr-x" data-wr="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <h2>${STAR}Wrapped</h2>
      ${o.saved.length ? `<div class="wr-saved"><h3>Saved</h3><ul>${o.saved.map((w) => `<li><button data-wr-open="${esc(w.id)}"><b>${esc(titleOf(w))}</b><span>${range(w)}</span></button>${w.pc ? '' : `<button class="wr-del" data-wr-drop="${esc(w.id)}" aria-label="Delete ${esc(titleOf(w))}, ${range(w)}"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7 7 17"/></svg></button>`}</li>`).join('')}</ul></div>` : ''}
      <h3>${o.saved.length ? 'A new one' : 'Which days?'}</h3>
      <div class="wr-kinds">${['month', 'three', 'year'].map((k) => `<button data-wr-kind="${k}" aria-pressed="${kind === k}">${KIND[k]}</button>`).join('')}</div>
      <div class="wr-dates">${datesHtml()}</div><div class="wr-cal" hidden></div>
      <p class="wr-note" role="status">${msg || note()}</p>
      <button class="wr-btn" data-wr="go" ${f ? '' : 'disabled'}>Open it</button></div>`;
  }
  function show(w) {
    cur = w; at = 0; const S = slides(w.r, w, o);
    box.className = 'wrapd on';
    box.innerHTML = `<div class="wr-stage" role="dialog" aria-modal="true" aria-label="Wrapped, ${range(w)}"><div class="wr-track">${S.join('')}</div><div class="wr-go" aria-hidden="true"><u></u></div>
      <div class="wr-bar"><button class="wr-nav" data-wr="prev" aria-label="Back"><svg viewBox="0 0 24 24"><path d="m14.500 5-7 7 7 7"/></svg></button><div class="wr-dots" aria-hidden="true">${S.map(() => '<i></i>').join('')}</div><button class="wr-nav" data-wr="next" aria-label="Next"><svg viewBox="0 0 24 24"><path d="m9.500 5 7 7-7 7"/></svg></button></div>
      <button class="wr-x" data-wr="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
    void box.offsetWidth; turn(0);
  }
  function turn(i) {
    const P = [...box.querySelectorAll('.wr-page')]; if (!P.length) return;
    at = Math.max(0, Math.min(P.length - 1, i));
    $('.wr-track').style.transform = `translateX(${-100 * at}%)`;
    P.forEach((p, k) => { p.inert = k !== at; if (k === at) p.classList.add('seen'); });
    box.querySelectorAll('.wr-dots i').forEach((d, k) => d.classList.toggle('on', k <= at)); $('.wr-go u').style.transform = `scaleX(${(at + 1) / P.length})`;
    $('.wr-stage').classList.toggle('onac', P[at].classList.contains('ac')); $('[data-wr=prev]').disabled = !at; $('[data-wr=next]').disabled = at === P.length - 1;
    ahead(P[at]);
  }
  async function click(e) {
    if (!box) return; // (it is fading away)
    if (e.target === box) return api.close();
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.wrKind) { kind = d.wrKind; dates = presets()[kind]; picker(); $(`[data-wr-kind=${kind}]`).focus({ preventScroll: true }); }
    else if (d.wrEnd) { const i = +d.wrEnd; if (end === i) end = null; else { end = i; const f = monthOf(firstDay() || keyOf(new Date())); month = monthOf(dates[i]); if (month < f) month = f; } cal(`[data-wr-end="${i}"]`); }
    else if (d.wrMonth) { month = moveMonth(month, +d.wrMonth); cal(`[data-wr-month="${d.wrMonth}"]:not(:disabled), [data-wr-month]:not(:disabled)`); }
    else if (d.wrDay) { const k = d.wrDay; kind = 'own'; dates = [...dates]; dates[end] = k; if (dates[0] > dates[1]) dates = [k, k]; const i = end; end = i ? null : 1; cal(i ? '[data-wr-end="1"]' : `[data-wr-day="${k}"]`); } // (the first day, then the last one, then it closes)
    else if (d.wrOpen) { const w = o.saved.find((x) => x.id === d.wrOpen); if (w) show({ ...w, saved: true }); }
    else if (d.wrDrop) { if (b.dataset.sure) { o.saved = await o.onDrop(d.wrDrop); if (box) picker(); } else { b.dataset.sure = 1; b.textContent = 'Delete'; setTimeout(() => { if (box && b.isConnected) picker(); }, 3500); } }
    else if (d.wr === 'close') api.close();
    else if (d.wr === 'prev') turn(at - 1);
    else if (d.wr === 'next') turn(at + 1);
    else if (d.wr === 'pick') picker();
    else if (d.wr === 'keep') { if (cur.saved) return; cur.saved = true; b.textContent = 'Saved'; const { saved, ...w } = cur; o.saved = await o.onSave({ ...w, id: `${w.kind}-${w.from}-${w.to}`, at: Date.now() }); }
    else if (d.wr === 'copy') {
      if (b.disabled) return; const was = b.textContent; b.disabled = true; let say = was;
      try { say = (await o.onCopy(await pictureOf(b.closest('.wr-page')))) || was; } catch { say = 'Not copied'; }
      b.disabled = false; if (say !== was) { b.textContent = say; setTimeout(() => { b.textContent = was; }, 2600); }
    }
    else if (d.wr === 'go') {
      const [x, y] = dates;
      const r = build(o.data, x, y); if (empty(r)) { dates = [x, y]; return picker('Nothing is counted between these two dates.'); }
      show({ kind, from: x, to: y, r });
    }
  }
  function key(e) {
    if (!box) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (!cur && end != null) { const i = end; end = null; cal(`[data-wr-end="${i}"]`); } else api.close(); }
    else if (cur && e.key === 'ArrowRight') turn(at + 1); else if (cur && e.key === 'ArrowLeft') turn(at - 1);
    else if (e.key === 'Tab') { const l = [...box.querySelectorAll('button:not(:disabled), input')].filter((x) => !x.closest('[inert]')), i = l.indexOf(document.activeElement); if (l.length && (i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1))) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } }
  }
  let down = null, wheel = 0;
  const api = {
    build, empty, presets, isOpen: () => !!box,
    open(opts) {
      if (box) return; o = opts; kind = 'year'; dates = null; at = 0;
      box = document.createElement('div'); document.body.append(box); picker();
      box.addEventListener('click', click); document.addEventListener('keydown', key, true);
      box.addEventListener('pointerdown', (e) => { down = cur && !e.button && e.target.closest('.wr-stage') && !e.target.closest('button') ? [e.clientX, e.clientY] : null; });
      box.addEventListener('pointerup', (e) => { if (!down || !cur) return; const x = e.clientX - down[0], y = e.clientY - down[1]; down = null; if (Math.abs(x) > 45 && Math.abs(x) > Math.abs(y) * 1.4) turn(at + (x < 0 ? 1 : -1)); else if (Math.hypot(x, y) < 10) { const r = $('.wr-stage').getBoundingClientRect(); turn(at + (e.clientX > r.left + r.width / 2 ? 1 : -1)); } }); // (a press on the right side: next, on the left: back)
      box.addEventListener('wheel', (e) => { if (!cur || Date.now() - wheel < 450) return; const v = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(v) < 12) return; wheel = Date.now(); turn(at + (v > 0 ? 1 : -1)); }, { passive: true });
      requestAnimationFrame(() => box?.querySelector('[data-wr=go]')?.focus({ preventScroll: true }));
    },
    close() { if (!box) return; const b = box, f = o.onClose; document.removeEventListener('keydown', key, true); box = null; cur = null; b.classList.add('out'); b.inert = true; setTimeout(() => b.remove(), 200); f?.(); },
    STAR,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Wrapped = api;
})(typeof window === 'undefined' ? globalThis : window);
