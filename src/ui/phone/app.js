/* SysPulse on the phone: Overview (All time, Now), Sessions, Screen time, Specs. It only shows; nothing here changes anything on the PC. */
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ICONS = {
  now: '<path d="M4 13h7V4H4zm9 7h7V11h-7zM4 20h7v-5H4zm9-16v5h7V4z"/>', sessions: '<path d="M5 4h14v16H5zM9 8h6m-6 4h6m-6 4h4"/>',
  screen: '<path d="M12 4a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 8v4.5l3 2"/>', specs: '<path d="M7 7h10v10H7zM9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  fans: '<circle cx="12" cy="12" r="2"/><path d="M12 10c0-4 1-7 4-7s2 5-2 7m0 4c4 0 7 1 7 4s-5 2-7-2m-4 0c0 4-1 7-4 7s-2-5 2-7m0-4c-4 0-7-1-7-4s5-2 7 2"/>',
  pc: '<path d="M4 5h16v11H4zM9 20h6m-3-4v4"/>', lap: '<path d="M6 6h12v9H6zM3 18.5h18"/>', plus: '<path d="M12 6v12M6 12h12"/>',
  wifi: '<path d="M3 9.5a13 13 0 0 1 18 0M6.3 13a8.3 8.3 0 0 1 11.4 0M9.5 16.4a3.7 3.7 0 0 1 5 0M12 19.6v.1"/>', gear: '<path d="M4 7h9m5 0h2M4 17h2m5 0h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>', back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
  undo: '<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', edit: '<path d="M4 20h4L19.5 8.5l-4-4L4 16zM13 7l4 4"/>',
  x: '<path d="M7 7l10 10M17 7 7 17"/>', down: '<path d="M12 5v14m-5-5 5 5 5-5"/>', open: '<path d="m6 9 6 6 6-6"/>',
  find: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', ok: '<path d="m5 13 4.5 4.5L19 7"/>', warn: '<path d="M12 5v9m0 4.5v.1"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[{ home: 'now', settings: 'gear' }[n] || n]}</svg>`;
const mem = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('syspulse:' + k)); localStorage.setItem('syspulse:' + k, JSON.stringify(v)); } catch {} return null; };
const TABS = [['home', 'Overview'], ['sessions', 'Sessions'], ['screen', 'Screen time'], ['specs', 'Specs'], ['settings', 'Settings']];

const kept = Link.load();
let data = kept.data || null; // the last answer of the PC (kept on the phone: the app opens with the PC off too)
let details = kept.details || {}; // sessions with their charts
let bat = kept.bat || null; // the battery of the laptop, when the phone last saw it: { pct, ac, t }
let view = mem('view') === 'now' ? 'now' : 'all', sort = { by: 'date', up: false, games: false, ...mem('sort') }, openGame = null;
let live = null, online = null, trail = [], page = 0, find = '', week = 0, day = null, allGames = false, allApps = false, appsOf = 'day', allRecords = false, sheet = null;
let told = '';
const keep = () => { Link.save({ data, details, bat }); if (!native?.known || !data || Link.leaving) return; const k = JSON.stringify(Object.fromEntries(Object.entries(details).map(([id, d]) => [id, d.mark]))); if (k !== told) native.known((told = k)); };

// ---------- words and numbers
const isF = () => data?.unit === 'F', tv = (c) => (isF() ? (c * 9) / 5 + 32 : c), TU = () => (isF() ? '°F' : '°C');
const T = (c) => (c == null ? '--' : Math.round(tv(c)));
const dur = (s) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)}h ${String(Math.round((s % 3600) / 60) % 60).padStart(2, '0')}m`);
const hm = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
const bigHm = (m) => (m >= 60 ? `<i>${Math.floor(m / 60)}<small>h</small></i>` : '') + `${m >= 60 ? String(m % 60).padStart(2, '0') : m}<small>m</small>`;
const pad2 = (n) => String(n).padStart(2, '0'), keyOf = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const date = (t, o = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('en-GB', { ...o, ...(new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
const time = (t) => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const when = (t) => { const k = keyOf(new Date(t)), n = new Date(); return k === keyOf(n) ? 'Today' : k === keyOf(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)) ? 'Yesterday' : date(t); };
const clock = (s) => `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;
const clean = (n) => String(n || '').replace(/\((R|TM)\)/gi, '').replace(/\s+\d+-Core Processor$/i, '').replace(/\s+/g, ' ').trim();
const chip = (t, kind) => { const L = data?.limits?.[kind] || { cpu: { warm: 80, hot: 90 }, gpu: { warm: 80, hot: 88 } }[kind]; return t == null ? '' : t >= L.warm ? `<span class="chip ${t >= L.hot ? 'hot' : 'warm'}" aria-label="${t >= L.hot ? 'Hot' : 'Warm'}">${icon('warn')}</span>` : `<span class="chip" aria-label="OK">${icon('ok')}</span>`; };
const boxW = () => Math.min(640, innerWidth - 28) - 34; // the inside of a card
function toast(text, act, go) {
  const t = $('#toast'); toast.upd = false; t.innerHTML = `<span>${esc(text)}</span>${act ? `<button>${esc(act)}</button>` : ''}`; if (act) $('button', t).onclick = go;
  t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), act ? 9000 : 2600);
}

// ---------- the look: the PC's, or the one you chose on this phone
const myLook = () => { try { return JSON.parse(localStorage.getItem('syspulse:look')); } catch { return null; } };
function applyLook() {
  const l = { app: 'standard', accent: 'ember', font: 'bahnschrift', ...(data?.look || {}), ...(myLook() || {}) };
  cpApplyAppColor(l.app); cpApplyAccent(l.accent); cpApplyFont(l.font);
  const side = document.documentElement.dataset.glass ? '#0b0b0d' : getComputedStyle(document.documentElement).getPropertyValue('--side').trim();
  $('meta[name="theme-color"]').content = side; native?.bars(side, l.app === 'white');
  return l;
}

// ---------- boxes: every page is made of them. Hold one to swap it with another, x hides it; kept on this phone, for each page apart
let boxes = mem('boxes') || {}; // page -> { order: [ids], hidden: { id: name } }
const mine = (v) => (boxes[v] = { order: [], hidden: {}, ...boxes[v] });
const hiddenOf = (v) => boxes[v]?.hidden || {};
function orderOf(v, ids) { // the saved order; a box that was not there before goes to its usual place
  const o = [...(boxes[v]?.order || [])];
  ids.forEach((id, i) => { if (!o.includes(id)) o.splice(i ? o.indexOf(ids[i - 1]) + 1 : 0, 0, id); });
  return o;
}
const tile = (id, name, html) => ({ id, name, html: `<div class="tile">${html}</div>` });
const card = (id, name, html) => ({ id, name, big: true, html: `<div class="card">${html}</div>` });
const boxHtml = (b, big) => `<div class="box${big ? ' big-box' : ''}${b.big ? ' own' : ''}" data-box="${esc(b.id)}" data-name="${esc(b.name)}">${b.html}<button class="x" data-hide aria-label="Hide ${esc(b.name)}">${icon('x')}</button></div>`;
function grid(v, list) {
  const by = new Map(list.map((b) => [b.id, b])), hid = hiddenOf(v), show = orderOf(v, list.map((b) => b.id)).filter((id) => by.has(id) && !hid[id]).map((id) => by.get(id));
  const small = show.filter((b) => !b.big), alone = small.length % 2 ? small.at(-1) : null; // (a small box without a partner gets the whole row)
  return `<div class="boxes" data-view="${v}">${show.map((b) => boxHtml(b, b.big || b === alone)).join('')}</div>${show.length ? '' : '<div class="card empty">Every box here is hidden. Press the pencil at the top right to bring them back.</div>'}`;
}

// ---------- Overview: all time
const lohi = (lo, hi, u = '') => `<span>Min <b>${lo}${u}</b></span><span>Max <b>${hi}${u}</b></span>`;
const stat = (id, name, v, u, s) => tile(id, name, `<div class="l">${name}</div><div class="v"><span>${v}<small>${u}</small></span><span class="avg">avg</span></div><div class="s two">${s}</div>`);
const mean = (l, f) => { let a = 0, n = 0; for (const s of l) { const v = f(s), w = s.secs || 1; if (v != null) { a += v * w; n += w; } } return n ? a / n : null; };
const done = () => data.sessions.filter((s) => !s.live);
// which apps and games were in front, in the week or on the day you see
function appsCard(keys, dayName) {
  const { days, since } = data.screen; if (!keys.some((k) => days[k]?.a?.length) && !since) return []; // (a SysPulse on the PC from before this)
  const sum = new Map(); for (const k of appsOf === 'day' ? [day] : keys) for (const [n, m, g] of days[k]?.a || []) { const r = sum.get(n) || [n, 0, 0]; r[1] += m; r[2] ||= g; sum.set(n, r); }
  const l = [...sum.values()].sort((a, b) => b[1] - a[1]).filter((r) => r[1] >= 1), total = (g) => Math.round(l.filter((r) => !r[2] === !g).reduce((a, r) => a + r[1], 0)), show = allApps ? l : l.slice(0, 6);
  const first = new Date((appsOf === 'day' ? day : keys[0]) + 'T00:00').getTime(), end = new Date((appsOf === 'day' ? day : keys[6]) + 'T23:59').getTime();
  const note = since > end ? 'Only the games of your recorded sessions. Everything else is counted since ' + date(since) + '.' : since > first ? `Everything is counted since ${date(since)}, ${time(since)}. Before that, only the games of your recorded sessions.` : '';
  return [card('apps', 'Apps and games', `<h2>Apps and games</h2><p class="sub">What you had in front while the screen was on</p>
    <div class="seg" role="group" aria-label="Which days">${[['day', dayName], ['week', week ? 'Week' : 'This week']].map(([v, n]) => `<button data-apps="${v}" aria-pressed="${appsOf === v}">${n}</button>`).join('')}</div>
    ${l.length ? `<div class="key apk">${total(1) ? `<span><i></i>Games<b>${hm(total(1))}</b></span>` : ''}${total(0) ? `<span><i class="ap"></i>Other apps<b>${hm(total(0))}</b></span>` : ''}</div>
    <div class="bars">${show.map(([n, m, g], i) => `<div class="bar" style="--i:${i}"><div class="n"><span>${esc(n)}</span><b>${hm(Math.round(m))}</b></div><div class="track${g ? '' : ' ap'}"><i style="width:${(m / l[0][1]) * 100}%"></i></div></div>`).join('')}</div>${l.length > 6 ? `<button class="btn" data-act="apps">${allApps ? 'Show fewer' : `Show all ${l.length}`}</button>` : ''}` : '<p class="foot">Nothing here yet.</p>'}
    ${note ? `<p class="sub" style="margin-top:12px">${note}</p>` : ''}`)];
}
function bestGames() {
  const by = new Map();
  for (const s of done()) if (s.game && s.fps?.avg && !(by.get(s.game)?.fps.avg >= s.fps.avg)) by.set(s.game, s);
  return [...by.values()].sort((a, b) => b.fps.avg - a.fps.avg);
}
const COLORS = ['s1', 's2', 's3', 's4', 's6', 's5'], col = (i) => `var(--${COLORS[i % COLORS.length]})`;
const boardFans = () => data.fans.list.map((f, i) => ({ ...f, c: col(i) })).filter((f) => f.src !== 'gpu' && f.curve.length > 2);
const at = (f, t) => { const p = f.curve.find((x) => x[0] === t) || f.curve.find((x) => Math.abs(x[0] - t) === 1); return p ? p[1] : null; };
function biosCard() {
  const l = boardFans(), cols = [40, 50, 60, 70, 80, 90].filter((t) => l.some((f) => at(f, t) != null)).slice(-5);
  if (!l.length) return data.laptop ? null : card('bios', 'Fans in the BIOS', '<h2>Fans in the BIOS</h2><p class="sub">Nothing measured yet. On the PC, SysPulse needs administrator rights and PawnIO to read the fans.</p>');
  return card('bios', 'Fans in the BIOS', `<div class="head"><h2>Fans in the BIOS</h2><span class="sub at"></span></div><p class="sub">Measured speed at each CPU temperature</p><div class="scrub" data-plot="bios"></div>
    <table class="ft"><thead><tr><th></th>${cols.map((t) => `<th>${T(t)}°</th>`).join('')}<th class="sc"></th></tr></thead><tbody>${l.map((f) => `<tr><th><i style="--c:${f.c}"></i>${esc(f.name)}</th>${cols.map((t) => `<td>${at(f, t) == null ? '' : at(f, t) + '%'}</td>`).join('')}<td class="sc" data-f="${esc(f.key)}"></td></tr>`).join('')}</tbody></table>`);
}
function allBoxes() {
  const p = data.peaks, a = p.all || {}, top = p.top, out = [], l = done().filter((s) => s.fps?.avg);
  if (l.length) out.push(stat('fps', 'FPS in games', Math.round(mean(l, (s) => s.fps.avg)), '', lohi(Math.min(...l.map((s) => s.fps.avg)), Math.max(...l.map((s) => s.fps.avg)))));
  const add = (id, k, name, f, u, su, k2) => { if (a[k] && (top[k] || su === '%')) out.push(stat(id, name, f(a[k].avg), u, su === '%' ? (a[k2] && top[k2] ? `<span>Avg <b>${Math.round(a[k2].avg)}</b></span><span>Max <b>${Math.round(top[k2].v)} W</b></span>` : '') : lohi(f(a[k].lo), f(top[k].v), su))); };
  add('ct', 'cpu', 'CPU temperature', T, TU(), '°'); add('gt', 'gpu', 'GPU temperature', T, TU(), '°'); add('w', 'pcW', 'Power usage', Math.round, 'W', '');
  add('cl', 'cl', 'CPU usage', Math.round, '%', '%', 'cpuW'); add('gl', 'gl', 'GPU usage', Math.round, '%', '%', 'gpuW');
  const told = { cpu: a.cpu, gpu: a.gpu, pcW: a.pcW, cpuW: a.cl && a.cpuW, gpuW: a.gl && a.gpuW }; // their highest is in the small boxes above
  const bios = biosCard(); if (bios) out.push(bios);
  const g = bestGames(), b = g[0], show = allGames ? g : g.slice(0, 3);
  if (b) out.push(card('best', 'Most FPS', `<h2>Most FPS</h2><div class="best"><div class="t"><div class="g">${esc(b.game)}</div><div class="sub">Average of a session, ${when(b.at)}</div></div><div class="big">${b.fps.avg}</div></div>
    ${g.length > 1 ? `<div class="bars">${show.map((s, i) => `<div class="bar" style="--i:${i}"><div class="n"><span>${esc(s.game)}</span><b>${s.fps.avg}</b></div><div class="track"><i style="width:${(s.fps.avg / b.fps.avg) * 100}%"></i></div></div>`).join('')}</div>${g.length > 3 ? `<button class="btn" data-act="games">${allGames ? 'Show fewer' : `Show all ${g.length} games`}</button>` : ''}` : ''}`));
  const names = { cpu: 'Processor', gpu: 'Graphics card', hot: 'Graphics card, hottest spot', mem: 'Graphics card memory', ram: 'RAM' }, watts = { pcW: 'Whole PC (estimated)', gpuW: 'Graphics card', cpuW: 'Processor' };
  for (const k in top) if (k.startsWith('drive:')) names[k] = clean(k.slice(6));
  const rows = [...Object.keys(names).map((k) => [k, names[k], TU(), T]), ...Object.keys(watts).map((k) => [k, watts[k], 'W', Math.round])].filter(([k]) => top[k] && !told[k]), some = allRecords ? rows : rows.slice(0, 3);
  if (rows.length) out.push(card('records', 'Records', `<h2>Highest ever</h2>${some.map(([k, n, u, f]) => `<div class="row"><div class="t"><b>${esc(n)}</b><span>${esc([when(top[k].t), top[k].app, p.first?.[k] - p.since > 864e5 ? `counted since ${date(p.first[k])}` : ''].filter(Boolean).join(', '))}</span></div><div class="n">${f(top[k].v)}<small>${u}</small></div></div>`).join('')}${rows.length > 3 ? `<button class="btn" data-act="records">${allRecords ? 'Show fewer' : `Show all ${rows.length}`}</button>` : ''}`));
  return out;
}

// ---------- Overview: now
const LIVE = [ // id, name, unit, value, small line, mark
  ['fps', 'FPS', () => '', (L) => L.fps?.fps, (L) => [L.fps.app, L.fps.low1 ? `1% low ${L.fps.low1}` : ''].filter(Boolean).join(', ')],
  ['ct', 'CPU temperature', () => TU(), (L) => L.cpu.temp != null ? T(L.cpu.temp) : null, (L) => ends('cpu', L.cpu.temp), (L) => chip(L.cpu.temp, 'cpu')],
  ['gt', 'GPU temperature', () => TU(), (L) => L.gpu.temp != null ? T(L.gpu.temp) : null, (L) => ends('gpu', L.gpu.temp), (L) => chip(L.gpu.temp, 'gpu')],
  ['cl', 'CPU usage', () => '%', (L) => L.cpu.load, (L) => [L.cpu.w ? `${L.cpu.w} W` : '', L.cpu.mhz ? `${L.cpu.mhz} MHz` : ''].filter(Boolean).join(', ')],
  ['gl', 'GPU usage', () => '%', (L) => L.gpu.load, (L) => [L.gpu.w ? `${L.gpu.w} W` : '', L.gpu.vram && L.gpu.vramMax ? `${(L.gpu.vram / 1024).toFixed(1)} GB memory` : ''].filter(Boolean).join(', ')],
  ['ram', 'RAM', () => 'GB', (L) => L.ram.used?.toFixed(1), (L) => `${L.ram.load}% of ${Math.round(L.ram.total)} GB`],
  ['w', 'Power usage', () => 'W', (L) => L.w, () => 'Whole PC, estimated'],
  ['bat', 'Battery', () => '%', (L) => (data.laptop ? L.battery?.pct : null), (L) => (L.battery.ac ? 'Plugged in' : 'On battery')],
];
// the lowest and highest of all time, like on All time (what it shows right now counts too)
const ends = (k, now) => { const p = data?.peaks, lo = p?.all?.[k]?.lo, hi = p?.top?.[k]?.v; return lo == null || hi == null ? '' : [T(Math.min(lo, now)), T(Math.max(hi, now))]; };
function nowBoxes() {
  const out = LIVE.filter((x) => x[3](live) != null).map(([id, name, u]) => tile(id, name, `<div data-t="${id}"><div class="l">${name}</div><div class="v"><span><span class="x"></span><small>${u()}</small></span><span class="e"></span></div><div class="s"></div></div>`));
  const fans = data.fans.list.map((f, i) => ({ ...f, c: col(i) }));
  if (fans.length) out.push(card('fans', 'Fans', `<h2>Fans</h2><p class="sub">Speed at each temperature${fans.some((f) => f.src === 'gpu') ? ' of its own part' : ''}. The dots show right now.</p><div data-plot="fans"></div><div class="fl">${fans.map((f) => `<div class="fr" data-fan="${esc(f.key)}"><span class="wheel" style="--c:${f.c}">${icon('fans')}</span><span class="t"><b>${esc(f.name)}</b>${f.src === 'gpu' || /^BIOS/.test(f.by) ? '' : `<span>${esc(f.by)}</span>`}</span><span class="n"><b></b><span></span></span></div>`).join('')}</div>`));
  if (trail.length > 4) out.push(card('trail', 'Temperatures', '<div class="head"><h2>Temperatures</h2><span class="sub at"></span></div><div class="key"><span><i style="--c:var(--s1)"></i>CPU<b data-k="c"></b></span><span><i style="--c:var(--s2)"></i>GPU<b data-k="g"></b></span></div><div class="scrub" data-plot="trail"></div>'));
  return out;
}
// the values go into boxes that are already there, so nothing blinks every two seconds
function fillNow() {
  const home = $('#p-home'); if (!home || view !== 'now' || !live) return;
  for (const [id, , , v, s, e] of LIVE) { const b = $(`[data-t="${id}"]`, home); if (!b || v(live) == null) continue; const mark = e ? e(live) : ''; $('.x', b).textContent = v(live); const low = s(live), sm = $('.s', b), two = Array.isArray(low), h = two ? lohi(low[0], low[1], '°') : esc(low); sm.classList.toggle('two', two); if (sm.dataset.h !== h) { sm.dataset.h = h; sm.innerHTML = h; } if ($('.e', b).innerHTML !== mark) $('.e', b).innerHTML = mark; }
  $$('[data-fan]', home).forEach((el) => {
    const [rpm, pct] = live.fans?.[el.dataset.fan] || [null, null], w = $('.wheel', el);
    $('.n b', el).textContent = rpm == null ? '' : rpm ? `${rpm} RPM` : 'Stopped'; $('.n span', el).textContent = rpm && pct != null ? `${Math.round(pct)}%` : '';
    w.classList.toggle('spin', !!rpm); if (rpm) w.style.setProperty('--d', Math.max(0.4, 900 / rpm).toFixed(1) + 's');
  });
}
function plots() { // the charts of the Overview, at the width their box has now
  const home = $('#p-home'); if (!home || scrubbing) return;
  const el = (n) => $(`[data-plot="${n}"]`, home), put = (e, o) => { const k = JSON.stringify(o) + boxW(); if (e.dataset.k !== k) { e.dataset.k = k; e.innerHTML = Charts.line({ ...o, xl: (v) => (o.time ? (v >= o.x[1] - 500 ? 'now' : `${Math.round((o.x[1] - v) / 1000)}s ago`) : Math.round(v) + '°'), yl: (v) => v + (o.time ? '°' : '%'), w: boxW() }); } };
  const curves = (l) => { const lines = l.filter((f) => f.curve.length > 2).map((f) => ({ v: f.curve.map((p) => p[1]), xs: f.curve.map((p) => tv(p[0])), c: f.c })); return lines.length ? { lines, x: [Math.min(...lines.map((q) => q.xs[0])), Math.max(...lines.map((q) => q.xs.at(-1)))], lo: 0, hi: 100, h: 160 } : null; };
  const b = el('bios'); if (b) { const l = boardFans(), o = curves(l); put(b, o); scrub(b, (k, end) => { const card = b.closest('.card'), t = Math.round(o.x[0] + k * (o.x[1] - o.x[0])); card.classList.toggle('scrubs', !end); $('.at', card).textContent = ''; $('th.sc', card).textContent = t + '°'; l.forEach((f) => { const p = f.curve.reduce((m, q) => (Math.abs(tv(q[0]) - t) < Math.abs(tv(m[0]) - t) ? q : m)); $(`[data-f="${CSS.escape(f.key)}"]`, card).textContent = Math.abs(tv(p[0]) - t) <= 3 ? p[1] + '%' : ''; }); }); }
  const f = el('fans'); if (f) { const l = data.fans.list.map((x, i) => ({ ...x, c: col(i) })), o = curves(l); if (o) { o.dots = l.map((x) => { const [rpm, pct] = live?.fans?.[x.key] || [], t = x.src === 'gpu' ? live?.gpu.temp : live?.cpu.temp; return rpm && pct != null && t != null && x.curve.length > 2 && tv(t) >= o.x[0] && tv(t) <= o.x[1] ? [tv(t), pct, x.c] : null; }).filter(Boolean); put(f, o); } }
  const tr = el('trail'); if (tr && trail.length > 1) { put(tr, { time: 1, lines: [{ v: trail.map((p) => p.c && tv(p.c)), c: 'var(--s1)' }, { v: trail.map((p) => p.g && tv(p.g)), c: 'var(--s2)' }], xs: trail.map((p) => p.t), x: [trail[0].t, trail.at(-1).t], h: 150, pad: 12 });
    scrub(tr, (k, end) => { const c = tr.closest('.card'), p = trail[Math.round(k * (trail.length - 1))]; for (const q of ['c', 'g']) $(`[data-k="${q}"]`, c).textContent = end || p[q] == null ? '' : T(p[q]) + '°'; $('.at', c).textContent = end ? '' : time(p.t); }); }
}
// a finger on a chart goes back and forth on it (and never moves the box or the page)
let scrubbing = false;
function scrub(el, tell) {
  const line = (k) => { const s = $('svg', el); let c = $('.cur', s); if (!c) { c = document.createElementNS('http://www.w3.org/2000/svg', 'line'); c.setAttribute('class', 'cur'); c.setAttribute('stroke', 'var(--ink)'); c.setAttribute('stroke-opacity', '0.55'); s.append(c); } const x = +s.dataset.l + k * (s.width.baseVal.value - s.dataset.l - s.dataset.r); for (const [a, v] of [['x1', x], ['x2', x], ['y1', +s.dataset.t], ['y2', s.height.baseVal.value - s.dataset.b]]) c.setAttribute(a, v); };
  const to = (e) => { const s = $('svg', el); if (!s) return; const q = s.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - q.left - s.dataset.l) / (q.width - s.dataset.l - s.dataset.r))); scrubbing = true; line(k); tell(k, false); };
  const end = () => { if (!scrubbing) return; scrubbing = false; $('.cur', el)?.remove(); tell(0, true); };
  el.onpointerdown = to; el.onpointermove = (e) => { if (scrubbing) to(e); }; el.onpointerup = el.onpointercancel = el.onpointerleave = end;
}
const pages = {
  settings: () => settingsHtml(),
  home() {
    const p = data.peaks, sw = `<div class="seg" role="group" aria-label="What to show">${[['all', 'All time'], ['now', 'Now']].map(([v, n]) => `<button data-view-to="${v}" aria-pressed="${view === v}">${n}</button>`).join('')}</div>`;
    if (view === 'now') return `${sw}<p class="sub" id="nowSub"></p>${live ? grid('now', nowBoxes()) : `<div class="card empty">${online ? 'Waiting for the first reading.' : 'What the PC does right now shows up here when it is on and on the same Wi-Fi.'}</div>`}`;
    const l = allBoxes();
    return `${sw}<p class="sub">${p.mins ? `Averages of ${hm(p.mins)} of use` : 'Averages of all your use'}${p.since ? ` since ${date(p.since, { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}</p>${l.length ? grid('all', l) : '<div class="card empty">Nothing counted yet. Keep SysPulse open on the PC and it shows up here.</div>'}`;
  },
  sessions() {
    const l = data.sessions; if (!l.length) return '<h1>Sessions</h1><p class="sub">None recorded</p><div class="card empty">No sessions yet. Press Start recording on the PC while you play.</div>';
    return `<h1>Sessions</h1><p class="sub">${l.length} recorded, ${dur(l.reduce((a, s) => a + (s.secs || 0), 0))} in total</p>
      ${l.length > 4 ? `<label class="find">${icon('find')}<input type="search" id="find" placeholder="Search a game or a date" value="${esc(find)}" enterkeyhint="search" autocomplete="off"></label>` : ''}
      <div class="seg" role="group" aria-label="Grouping">${[[0, 'All sessions'], [1, 'By game']].map(([v, n]) => `<button data-games="${v}" aria-pressed="${!!v === sort.games}">${n}</button>`).join('')}</div>
      <div class="sorts" role="group" aria-label="Sort by">${SORTS.map(([id, n]) => `<button data-sort="${id}"${id === 'hot' ? ' aria-label="Temperature"' : ''} aria-pressed="${sort.by === id}">${n}${sort.by === id ? `<span class="${sort.up ? 'up' : ''}">${icon('down')}</span>` : ''}</button>`).join('')}</div>
      <div id="list">${list()}</div>`;
  },
  screen() {
    const { days, first } = data.screen, now = new Date(), mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) - 7 * week), today = keyOf(now);
    if (!first) return '<h1>Screen time</h1><p class="sub">How long the screen of the PC is on each day.</p><div class="card empty">Nothing counted yet. SysPulse counts while it is open.</div>';
    const wk = Array.from({ length: 7 }, (_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i)), keys = wk.map(keyOf);
    if (!keys.includes(day)) day = keys.includes(today) ? today : [...keys].reverse().find((k) => days[k]) || keys[6];
    const past = Object.keys(days).filter((k) => k !== today && days[k].on), sum = past.reduce((a, k) => a + days[k].on, 0), top = past.reduce((m, k) => (!m || days[k].on > days[m].on ? k : m), null), low = past.reduce((m, k) => (!m || days[k].on < days[m].on ? k : m), null);
    const d = days[day] || { on: 0, sleep: 0, h: [] }, most = Math.max(120, ...keys.map((k) => days[k]?.on || 0)), on = keys.filter((k) => days[k]?.on), D = new Date(day + 'T12:00');
    const avg = on.length ? Math.round(on.reduce((a, k) => a + days[k].on, 0) / on.length) : 0, name = day === today ? 'Today' : D.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
    const small = (id, n, m, sub) => tile(id, n, `<div class="l">${n}</div><div class="v hm"><span>${bigHm(m)}</span></div><div class="s">${sub}</div>`), dayOf = (k) => date(new Date(k + 'T12:00'), { weekday: 'short', day: 'numeric', month: 'short' });
    return `<h1>Screen time</h1><p class="sub">How long the screen of the PC is on each day.</p>${grid('screen', [
      card('day', 'Day', `<h2>${name}</h2><div class="big" id="onBig" style="margin-top:8px">${bigHm(d.on)}</div>
        ${d.h ? `<div class="day24">${d.h.map(([a, b]) => `<i style="left:${a / 14.4}%;width:${(b - a) / 14.4}%"></i>`).join('')}</div><div class="hours">${['00', '06', '12', '18', '24'].map((h) => `<span>${h}:00</span>`).join('')}</div>` : ''}
        ${d.sleep ? `<p class="foot">Asleep for <b>${hm(d.sleep)}</b></p>` : ''}`),
      card('week', 'Week', `<div class="head"><div><h2>${week ? 'Week' : 'This week'}</h2><p class="sub">${date(wk[0])} to ${date(wk[6])}</p></div><div class="step"><button data-act="weekBack" aria-label="Earlier week" ${first < keys[0] ? '' : 'disabled'}>${icon('back')}</button><button data-act="weekNext" aria-label="Later week" ${week ? '' : 'disabled'}>${icon('next')}</button></div></div>
        <div class="week">${wk.map((x, i) => { const k = keys[i], m = days[k]?.on || 0; return `<button data-day="${k}" class="${k === day ? 'on' : ''}" ${k > today || !days[k] ? 'disabled' : ''} aria-label="${x.toLocaleDateString('en-GB', { weekday: 'long' })}, ${hm(m)}"><span class="h">${m ? (m < 60 ? m + 'm' : `${Math.floor(m / 60)}:${pad2(m % 60)}`) : ''}</span><span class="c" style="--i:${i}">${m ? `<i style="height:${Math.max(3, (m / most) * 100)}%"></i>` : ''}</span><span>${x.toLocaleDateString('en-GB', { weekday: 'short' })}</span></button>`; }).join('')}</div>
        ${avg ? `<p class="foot">Average <b>${hm(avg)}</b> a day${on.length < 7 ? `, on ${on.length} day${on.length > 1 ? 's' : ''}` : ''}</p>` : ''}`),
      ...appsCard(keys, day === today ? 'Today' : dayOf(day)),
      ...(past.length > 1 ? [small('avg', 'Average a day', Math.round(sum / past.length), `All time, ${past.length} days`), small('most', 'Most in a day', days[top].on, dayOf(top)), small('least', 'Least in a day', days[low].on, dayOf(low)), small('sum', 'In total', sum, 'All time')] : []),
    ])}`;
  },
  specs() {
    const s = data.specs, kv = (o) => { const r = Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false); return r.length ? `<dl class="kv">${r.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''; };
    const R = (mem('rate') && data.rate) || {}, DOTS = { good: 'Fits the rest', mid: 'A bit behind', bad: 'Holds the rest back' };
    const one1 = (n, body, r) => (body ? [card(n, n, r ? `<h2>${n}<i class="rd ${r.lvl}"></i></h2><p class="why ${r.lvl}">${esc(r.why)}</p>${body}` : `<h2>${n}</h2>${body}`)] : []);
    if (!s) return '<h1>Specs</h1><div class="card empty">The PC is still reading its parts. Look again in a moment.</div>';
    const gb = (n) => (n >= 1000 ? `${(n / 1024).toFixed(1)} TB` : `${Math.round(n)} GB`), ghz = (m) => (m ? `${(m / 1000).toFixed(1)} GHz` : null), known = (x) => (x && !/unknown|to be filled|default string|o\.e\.m/i.test(x) ? x : null);
    const mods = s.ram?.modules || [], one = mods[0] || {};
    const on = !!mem('rate'), can = data.rate && Object.keys(data.rate).length > 0; // (a SysPulse on the PC from before this does not send it)
    return `<div class="ptop"><div><h1>Specs</h1><p class="sub">${esc([known(s.board?.model), s.os?.name?.replace('Microsoft ', '')].filter(Boolean).join(', '))}</p></div>${can ? `<label class="sw"><input type="checkbox" id="rate"${on ? ' checked' : ''}><span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="12" r="2.3"/><circle cx="17" cy="7" r="2.3"/><circle cx="17" cy="17" r="2.3"/></svg>Rate my parts</span></label>` : ''}</div>${can && on ? `<p class="dots3">${Object.entries(DOTS).map(([k, n]) => `<span><i class="rd ${k}"></i>${n}</span>`).join('')}</p>` : ''}` + grid('specs', [
      ...one1('Processor', kv({ Name: clean(s.cpu?.name), Cores: s.cpu?.cores && `${s.cpu.cores}${s.cpu.threads ? `, ${s.cpu.threads} threads` : ''}`, 'Base speed': ghz(s.cpu?.baseMHz), Cache: s.cpu?.l3KB && `${Math.round(s.cpu.l3KB / 1024)} MB L3`, Socket: s.cpu?.socket }), R.cpu),
      ...one1('Graphics card', (s.gpus || []).map((g) => kv({ Name: clean(g.name), Memory: g.vramGB && `${Math.round(g.vramGB)} GB`, Driver: /nvidia/i.test(g.name) && /^\d+\.\d+\.\d+\.\d+$/.test(g.driver || '') ? g.driver.replace(/\./g, '').slice(-5).replace(/(\d{3})(\d{2})/, '$1.$2') : g.driver, 'Driver date': g.driverDate && date(g.driverDate, { day: 'numeric', month: 'short', year: 'numeric' }) })).join('<h3></h3>'), R.gpu),
      ...one1('RAM', kv({ Size: s.ram?.totalGB && `${s.ram.totalGB} GB`, Type: known(s.ram?.type), Speed: (one.configured || one.speed) && `${one.configured || one.speed} MT/s`, Sticks: mods.length && (new Set(mods.map((m) => m.sizeGB)).size === 1 ? `${mods.length} × ${one.sizeGB} GB` : mods.map((m) => m.sizeGB + ' GB').join(' + ')), Model: known(one.part?.trim()) }), R.ram),
      ...one1('Motherboard', kv({ Maker: known(s.board?.maker), Model: known(s.board?.model), BIOS: s.board?.bios, 'BIOS date': s.board?.biosDate && date(s.board.biosDate, { day: 'numeric', month: 'short', year: 'numeric' }) }), R.board),
      ...one1('Drives', kv(Object.fromEntries((s.drives || []).map((d, i) => [esc(clean(d.name)) + '​'.repeat(i), [gb(d.sizeGB), d.bus, d.type].filter(Boolean).join(', ')]))), R.drives),
      ...one1((s.displays || []).length > 1 ? 'Screens' : 'Screen', kv(Object.fromEntries((s.displays || []).map((d, i) => [esc(d.label || `Screen ${i + 1}`) + '​'.repeat(i), `${d.width} × ${d.height}${d.hz ? `, ${d.hz} Hz` : ''}`]))), R.screen),
      ...one1('Windows', kv({ Version: s.os?.name?.replace('Microsoft ', ''), Update: s.os?.version, Build: s.os?.build, Installed: s.os?.installed && date(s.os.installed, { day: 'numeric', month: 'short', year: 'numeric' }) })),
    ]);
  },
};
const SORTS = [['date', 'Date'], ['fps', 'FPS'], ['hot', 'Temp'], ['long', 'Length'], ['name', 'Name']];
const hottest = (s) => Math.max(s.ct?.[0] ?? -1, s.gt?.[0] ?? -1), nameOf = (s) => s.name || s.game || 'Session';
const KEY = { date: (s) => s.at, fps: (s) => s.fps?.avg ?? -1, hot: hottest, long: (s) => s.secs || 0, name: (s) => nameOf(s).toLowerCase() };
function sorted(l) {
  const f = KEY[sort.by], dir = (sort.by === 'name') === sort.up ? -1 : 1; // (names start from A, everything else from the most)
  return [...l].sort((a, b) => { const x = f(a), y = f(b); if ((x === -1) !== (y === -1)) return x === -1 ? 1 : -1; return (x < y ? -1 : x > y ? 1 : 0) * dir || b.at - a.at; });
}
const numbers = (s, extra = '') => `<span class="m">${extra}${s.fps?.low1 ? `<span>1% low ${s.fps.low1}</span>` : ''}${s.ct ? `<span>CPU ${T(s.ct[0])}°</span>` : ''}${s.gt ? `<span>GPU ${T(s.gt[0])}°</span>` : ''}${s.w ? `<span>${Math.round(s.w[0])} W</span>` : ''}</span>`;
const sessBox = (s) => boxHtml({ id: 's:' + s.id, name: `${nameOf(s)}, ${date(s.at)}`, html: `<button class="tile sess" data-open="${esc(s.id)}"><span class="a"><span class="t"><b>${esc(nameOf(s))}</b><span>${s.live ? 'Recording now' : `${when(s.at)}, ${time(s.at)}`}, ${dur(s.secs || 0)}</span></span>${s.fps?.avg ? `<span class="f">${s.fps.avg}<small>avg FPS</small></span>` : ''}</span>${numbers(s)}</button>` }, true);
function list() {
  const q = find.trim().toLowerCase().split(/\s+/).filter(Boolean), hid = hiddenOf('sessions'), gid = (s) => 'g:' + (s.game || '');
  const l = data.sessions.filter((s) => { if (hid['s:' + s.id] || hid[gid(s)]) return false; const t = `${s.game || ''} ${s.name || ''} ${new Date(s.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} ${when(s.at)}`.toLowerCase(); return q.every((w) => t.includes(w)); });
  if (!l.length) return `<div class="empty">${q.length ? `Nothing found for "${esc(find)}".` : 'Every session is hidden.'}</div>`;
  if (sort.games) {
    const by = new Map(); for (const s of l) { if (!by.has(gid(s))) by.set(gid(s), []); by.get(gid(s)).push(s); }
    const games = [...by].map(([id, ss]) => { const m = (f) => mean(ss, f), pair = (k) => { const v = m((s) => s[k]?.[0]); return v == null ? null : [v]; }, f = m((s) => s.fps?.avg); return { id, ss, name: ss[0].game || 'Without a game', at: Math.max(...ss.map((s) => s.at)), secs: ss.reduce((a, s) => a + (s.secs || 0), 0), fps: f == null ? null : { avg: Math.round(f), low1: Math.round(m((s) => s.fps?.low1) || 0) }, ct: pair('ct'), gt: pair('gt'), w: pair('w') }; });
    return `<div class="stack">${sorted(games).map((g) => { const on = openGame === g.id, best = Math.max(...g.ss.map((s) => s.fps?.avg || 0)), least = Math.min(...g.ss.map((s) => s.fps?.avg || 1e9));
      return boxHtml({ id: g.id, name: g.name, html: `<div class="tile gm"><button class="sess" data-game="${esc(g.id)}" aria-expanded="${on}"><span class="a"><span class="t"><b>${esc(g.name)}</b><span>${g.ss.length} session${g.ss.length > 1 ? 's' : ''}, ${dur(g.secs)}, last ${when(g.at).toLowerCase().replace(/[a-z]+$/, (x) => (/day/.test(x) ? x : x[0].toUpperCase() + x.slice(1)))}</span></span>${g.fps ? `<span class="f">${g.fps.avg}<small>avg FPS</small></span>` : ''}<span class="chev">${icon('open')}</span></span>${numbers(g, g.fps && g.ss.length > 1 ? `<span>Min ${least}</span><span>Max ${best}</span>` : '')}</button>
        ${on ? `<div class="under">${sorted(g.ss).map((s) => `<button class="row" data-open="${esc(s.id)}"><span class="t"><b>${esc(s.name || `${when(s.at)}, ${time(s.at)}`)}</b><span>${s.name ? `${when(s.at)}, ` : ''}${dur(s.secs || 0)}${s.ct ? `, CPU ${T(s.ct[0])}°` : ''}${s.gt ? `, GPU ${T(s.gt[0])}°` : ''}</span></span>${s.fps?.avg ? `<span class="n">${s.fps.avg}<small>FPS</small></span>` : ''}</button>`).join('')}</div>` : ''}</div>` }, true); }).join('')}</div>`;
  }
  let m = '';
  return `<div class="stack">${sorted(l).map((s) => { const mo = new Date(s.at).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), h = sort.by !== 'date' || mo === m ? '' : `<div class="month">${(m = mo)}</div>`; return h + sessBox(s); }).join('')}</div>`;
}

// ---------- drawing
function paint(all, only) {
  if (!data || !$('.page') || drag) return; // (the PC may answer while the app is still opening, or while a box is in your hand)
  TABS.forEach(([id], i) => { if (only && only !== id) return; const el = $('#p-' + id), h = id === 'settings' && sliding ? el.dataset.h : pages[id](); if (!all && el.dataset.h === h) return; if (id === 'sessions' && document.activeElement?.id === 'find') { $('#list').innerHTML = list(); return; } el.dataset.h = h; el.innerHTML = h; if (all && i === page) grow(el); });
  fillNow(); plots(); if (editing) editBar(); editBtn(); says();
}
const updAt = () => { const d = new Date(data.at); return (keyOf(d) === keyOf(new Date()) ? '' : `${d.getDate()}/${d.getMonth() + 1} `) + time(data.at); };
const batWords = () => !(data?.laptop && bat) ? `Your PC last answered ${when(data.at).replace(/^[TY]/, (c) => c.toLowerCase())} at ${time(data.at)}.` : `Your laptop had ${bat.pct}% on ${date(bat.t)} at ${time(bat.t)}, ${bat.ac ? 'plugged in' : 'on battery'}.`;
const grow = (el) => { el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); setTimeout(() => el.classList.remove('go'), 1500); };
function says() {
  const on = online === true, l = $('#link');
  const word = online == null ? 'Looking for the PC' : on ? (live?.rec ? 'Recording' : 'Connected') : 'PC not found'; if (l.textContent !== word) l.innerHTML = `<span>${word}</span>`; l.className = 'link' + (on ? ' on' : online === false ? ' off' : ''); // (a dot: green, red without the PC, grey while it looks for it)
  const s = $('#nowSub'); if (s) s.textContent = on && live ? (live.rec ? 'Live from your PC, recording now' : 'Live from your PC') : on ? 'Waiting for the first reading' : online == null ? 'Looking for the PC' : 'The PC is off or on another network';
  // when the numbers are from. A laptop: how much battery it had then
  const b = $('#bat'), has = !!(data?.laptop && bat); b.hidden = !data?.at; $('.top').classList.toggle('lap', has);
  if (!has && data?.at) { const h = `<span class="ago"><small>Updated</small><b>${updAt()}</b></span>`; if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; } b.classList.remove('low'); b.setAttribute('aria-label', batWords()); }
  if (has) { const d = new Date(bat.t), h = `<svg viewBox="0 0 26 14" width="24" height="13" aria-hidden="true"><rect x="1" y="1" width="21" height="12" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3.4" y="3.4" width="${(16.2 * bat.pct) / 100}" height="7.2" rx="1.4" fill="currentColor"/><path d="M24 5v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><span><b>${bat.pct}%</b><small>${d.getDate()}/${d.getMonth() + 1} ${time(bat.t)}</small></span>`; if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; } b.classList.toggle('low', bat.pct <= 20 && !bat.ac); b.setAttribute('aria-label', batWords()); }
}

// ---------- talking to the PC: the readings every 2 seconds while you look at Now, everything else every 20
let asked2 = 0, busyLive = false, busyAll = false, lastAll = 0, asked = 0;
async function askLive() {
  if (busyLive || document.hidden || !Link.ready()) return; asked2 = Date.now();
  busyLive = true; const r = await Link.json('/api/live' + (page === 0 && view === 'now' ? '' : '?calm=1')); busyLive = false;
  if (r.status === 401) return locked();
  const was = online; online = r.status === 200; if (was != null && was !== online) openLook(); // (Settings says if the PC is there)
  if (online && r.body.t) {
    live = r.body; if (trail.length && live.t - trail.at(-1).t > 15000) trail = [];
    if (trail.at(-1)?.t !== live.t) trail.push({ t: live.t, c: live.cpu.temp, g: live.gpu.temp }); trail = trail.slice(-60);
    if (live.on && data?.screen?.days[live.on.day] && data.screen.days[live.on.day].on !== live.on.min) { data.screen.days[live.on.day].on = live.on.min; if (day === live.on.day && $('#onBig')) $('#onBig').innerHTML = bigHm(live.on.min); }
    if (live.battery && live.battery.pct != null && live.laptop !== false) bat = { ...live.battery, t: live.t };
  } else if (!online) { live = null; trail = []; }
  if (view === 'now') paint(false, 'home'); says();
  if (online && (was !== true || Date.now() - lastAll > 20000)) askAll();
}
async function askAll() {
  if (busyAll) return; busyAll = true;
  const r = await Link.json('/api/all' + (data?.rev ? '?rev=' + data.rev : '')); busyAll = false;
  if (r.status !== 200) return; lastAll = Date.now();
  const first = !data;
  if (r.body.pc) { mem('pc', r.body.pc); devBtn(); } // (an icon on an iPhone starts without anything Safari knew)
  if (r.body.same) { data.at = r.body.at; says(); } else { take(r.body); applyLook(); first ? start() : paint(); }
  aboutDevice(); keep(); if (sheet?.id && !details[sheet.id]) openSession(sheet.id, true);
  bring(); news(); homeBoxes();
}
function take(all) {
  const had = data; data = all;
  if (had && data.up < 90) { if (!data.specs && had.specs) { data.specs = had.specs; data.rate = had.rate; data.rev = ''; } if (had.fans.list.length > data.fans.list.length) { data.fans = had.fans; data.rev = ''; } }
  const ids = new Set(data.sessions.map((s) => s.id)); for (const k in details) if (!ids.has(k)) delete details[k];
}
// what the phone brought by itself while the app was closed (Fresh.java)
let brought = 0;
function takeFresh() {
  const f = Link.fresh(brought); if (!f) return false; brought = f.at;
  const newest = !!f.all && !(data?.at >= f.all.at); if (newest) take(f.all); if (!data) return false;
  const b = f.live?.battery; if (b?.pct != null && f.live.laptop !== false && !(bat?.t >= f.live.t)) bat = { ...b, t: f.live.t };
  for (const s of data.sessions) { const d = f.got?.[s.id]; if (d && d.mark === mark(s) && details[s.id]?.mark !== d.mark) details[s.id] = d; }
  keep(); return newest;
}
// the widgets on the home screen get what is new right away, in the colours of the app
async function homeBoxes() {
  if (!native?.widget) return; const r = await Link.ask('/api/widget'); if (r.status !== 200 || Link.leaving) return;
  native.widget(r.text, JSON.stringify(widgetLooks()));
}
// how the widgets look: like the app, or your own choice for each one. bg: background, a: how solid it is (0 to 100), text: auto, light or dark
const wl = { own: false, kinds: {}, appsOf: 'day', ...mem('widgets') }; let wk = 'screen';
const themeLook = () => { const c = getComputedStyle(document.documentElement), v = (n) => hex(c.getPropertyValue(n).trim()), g = document.documentElement.dataset.glass; if (g) return { bg: g === 'glass' ? '#101114' : '#000000', ink: '#f5f4f1', soft: '#c4f5f4f1', accent: v('--accent'), a: g === 'glass' ? 60 : 80 }; return { bg: v('--card-b'), ink: v('--ink'), soft: v('--muted'), accent: v('--accent'), a: 100 }; };
const light = (h) => { const f = (i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
const apart = (x, y) => { const [p, q] = [light(x), light(y)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
const myKind = (k) => ({ bg: '#303135', a: 100, text: 'auto', accent: themeLook().accent, ...wl.kinds[k] });
function widgetLook(k) {
  if (!wl.own) return themeLook();
  const m = myKind(k), ink = m.text === 'light' || (m.text === 'auto' && (m.a < 40 || apart(m.bg, '#ffffff') > apart(m.bg, '#17191d'))) ? '#f5f4f1' : '#17191d';
  return { bg: m.bg, a: m.a, ink, soft: '#c4' + ink.slice(1), accent: cpBar(m.bg, m.a, ink, m.accent, themeLook().accent) }; // (a bar in the colour of its background would not be seen)
}
const widgetLooks = () => ({ ...widgetLook('screen'), screen: widgetLook('screen'), apps: widgetLook('apps'), cpu: widgetLook('cpu'), gpu: widgetLook('gpu'), appsOf: wl.appsOf });
const pushLook = () => native?.widgetLook?.(JSON.stringify(widgetLooks()));
const hex = (c) => { const g = document.createElement('canvas').getContext('2d'); g.fillStyle = c; return g.fillStyle; };
// the charts of the newest sessions are kept on the phone, for when the PC is off
let bringing = false;
async function bring() {
  if (bringing) return; bringing = true;
  try { for (const s of data.sessions.slice(0, 40)) { if (s.live || (details[s.id] && details[s.id].mark === mark(s)) || document.hidden || !online) continue; await getSession(s.id); await new Promise((r) => setTimeout(r, 120)); } keep(); } finally { bringing = false; }
}
const mark = (s) => [s.name, s.secs, s.fps?.avg, s.fps?.low1].join('|') + (data.charts ? `|c${data.charts}` : ''); // (Fresh.java writes the same words)
async function getSession(id) { const r = await Link.json('/api/session?id=' + encodeURIComponent(id)); if (r.status !== 200) return null; const s = data.sessions.find((x) => x.id === id); details[id] = { ...r.body, mark: s && mark(s) }; return details[id]; }
async function news(now) { // the PC may have newer pages than this app, or a newer app
  if (!native || (!now && Date.now() - asked < 3 * 36e5)) return; asked = Date.now();
  const r = await Link.ask('/api/app'); if (r.status !== 200) { asked = 0; return; }
  const info = JSON.parse(r.text); if (Link.leaving) return; native.hosts(JSON.stringify(info.hosts)); Link.named(info.name, info.hosts); devBtn();
  offer('pc', info.apk); openLook();
  const got = await new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.fetchPages(id, r.text); });
  if (upd) { // (you went to the settings of Android to allow it, and it closed the app: go on from there)
    if (Date.now() - (mem('upd') || 0) < 6e5 && native.canUpdate()) return update();
    return ready();
  }
  if (got.status === 200) toast('A new version came from the PC.', 'Open now', () => native.restart()); else if (got.status === 0) asked = 0;
}
// ---------- the app updates itself, with the one on GitHub or the one the PC has. Android installs it over this one: nothing is lost
const offers = {}; let gitBad = false; // offers: { github, pc }, each only when it is newer than this app
function offer(from, apk) {
  if (!native.update) return; offers[from] = apk && newer(apk.version, native.app()) ? { ...apk, from } : null;
  const { github: g, pc: p } = offers; upd = g && p ? (newer(g.version, p.version) ? g : p) : g || p || null;
  $('#nav').classList.toggle('new', !!upd); mem('checked', { t: Date.now(), v: apk?.version || native.app() });
}
function ready() { if (Math.round($('#pager').scrollLeft / innerWidth) !== 4) { toast(`SysPulse ${upd.version} is ready for your phone.`, 'Update', () => { go(4); update(); }); toast.upd = true; } }
async function askGitHub(now) { // straight from the phone, also when the PC is off
  if (!native?.newest || !data || (!now && Date.now() - (mem('git') || 0) < 6e5)) return;
  const r = await new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.newest(id); });
  let apk = null; if (r.status === 200) try { apk = JSON.parse(r.text); } catch { r.status = 0; }
  gitBad = r.status !== 200 && r.status !== 404; if (gitBad) return openLook();
  mem('git', Date.now()); offer('github', apk); openLook();
  // (it looks every time you open the app, but says it once for each version, and again after six hours)
  const said = mem('said'); if (upd && !now && !(said?.v === upd.version && Date.now() - said.t < 6 * 36e5)) { mem('said', { v: upd.version, t: Date.now() }); ready(); }
}
let upd = null, updSay = '', updBusy = false, updAsked = false; // updAsked: Android's own question is open
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
const updTell = (text, busy = false) => { updSay = text; updBusy = busy; openLook(); };
async function update() {
  if (!upd || updBusy) return;
  if (!native.canUpdate()) { mem('upd', Date.now()); updTell('Turn on the switch for SysPulse, then come back here.'); if (!native.allowUpdate()) updTell('Allow SysPulse to install apps in the settings of the phone, then press Update again.'); return; }
  let u = !online && offers.github ? offers.github : upd; const git = u.from === 'github'; // (the PC is off: the one on GitHub)
  mem('upd', 0); updTell(git ? 'Getting it from GitHub…' : 'Getting it from the PC…', true);
  if (git) { // (an even newer one may be there since the last look, and GitHub gives only the newest)
    const n = await new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.newest(id); });
    try { const a = n.status === 200 && JSON.parse(n.text); if (a && newer(a.version, u.version)) u = upd = offers.github = { ...a, from: 'github' }; } catch {}
  }
  const r = await new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.update(id, JSON.stringify(u)); });
  if (r.status !== 200) updTell(git ? (/whole|newer/.test(r.text) ? r.text : 'GitHub did not answer. Check the internet of the phone and try again.') : online ? r.text || 'It did not work. Try again.' : 'The PC is not found. Try again when it is on.'); else if (updBusy) updTell('Installing. SysPulse closes by itself: open it again.', true);
}
window.nativeUpdate = (status, text) => {
  if (status === 102) { updAsked = true; updTell('Press Update in the question of Android.', true); }
  else updTell(status === 499 ? '' : status === 507 ? 'There is not enough free space on the phone.' : `Android did not install it.${text ? ' ' + text : ''}`);
};
// which versions you have and if there is a newer one, always there
let looking = false;
async function lookNow() {
  if (looking) return; looking = true; openLook();
  const pc = Promise.all([news(true).catch(() => {}), askAll()]), git = askGitHub(true).catch(() => {});
  await Promise.all([native?.newest && !online ? 0 : pc, git, new Promise((r) => setTimeout(r, 500))]); // (the PC is off: no need to wait for it)
  looking = false; openLook();
}
function verCard() {
  const last = mem('checked'), at = last?.t, own = native?.app?.() || native?.version(), ago = at ? `Checked ${when(at).toLowerCase()}, ${time(at)}.` : '', out = data?.newest && newer(data.newest, data.version);
  const row = (n, v, say, more = '') => `<div class="row"><span class="t"><b>${n} ${esc(v)}</b><span>${say}</span></span>${more}</div>`;
  const app = !native || upd ? '' : row('Phone app', own, looking ? 'Looking for a newer one…' : !native.update ? 'Cannot see if there is a newer one. Update it once by hand.' : native.newest ? (gitBad ? `GitHub did not answer. ${ago}` : at ? `Up to date. ${ago}` : 'Not checked yet.') : !online ? `The PC is not found, so it cannot look for a newer one. ${!at ? '' : newer(last.v, own) ? `${esc(last.v)} was ready the last time. ${ago}` : `Up to date the last time. ${ago}`}` : at ? `Up to date. ${ago}` : 'Not checked yet.', native.update ? `<button class="pill" data-act="lookNow" ${looking || (!online && !native.newest) ? 'disabled' : ''}>Check</button>` : '');
  const what = `<button class="btn" data-act="changes">What changed in each version</button>`;
  return `<div class="card vers">${app}${data?.version ? row('SysPulse on the PC', data.version, out ? `${esc(data.newest)} is out. Update it on the PC, in Setup.` : data.newest ? 'Up to date.' : 'The PC has not checked for a newer one.') : ''}${what}</div>`;
}
// what each version of the phone app brought: those this app knows, and the newer ones that came with the update
const noteLine = (t) => `<li>${esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}</li>`;
function changeList() {
  const more = (Array.isArray(upd?.notes) ? upd.notes : []).filter((c) => c && /^\d+\.\d+\.\d+$/.test(c.v) && Array.isArray(c.items) && !CHANGES.some((x) => x.v === c.v));
  return [...more, ...CHANGES].sort((a, b) => (newer(a.v, b.v) ? -1 : 1));
}
const notesHtml = (c) => `<ul class="notes">${c.items.slice(0, 12).map(noteLine).join('')}</ul>`;
function openChanges() {
  const own = native?.app?.() || CHANGES[0].v, l = changeList(), at = l.findIndex((c) => !newer(c.v, own)); // (the version you have, or the last one before it)
  openSheet('What changed', `<p class="sub">You have version ${esc(own)} of the phone app.</p>${l.map((c, i) => `<div class="card"><div class="head"><h2>${esc(c.v)}${i < at || at < 0 ? '<span class="vtag new">New</span>' : c.v === own ? '<span class="vtag">You have this</span>' : ''}</h2><span class="sub">${/^\d{4}-\d\d-\d\d$/.test(c.d) ? date(c.d + 'T12:00') : ''}</span></div>${notesHtml(c)}</div>`).join('')}`);
}
const updNotes = () => { const c = changeList().find((x) => x.v === upd.version); return c ? notesHtml(c) : ''; };
function updCard() {
  if (!native) return '';
  if (!native.update) return '<div class="card upd"><h2>Update the app once by hand</h2><p>From then on it updates itself, with a button here.</p><p>On the PC open <b>Setup</b>, <b>SysPulse on your phone</b>. Scan the code with the camera of the phone and press <b>Get the Android app</b>. Do not delete this one: the new one goes over it, and your widgets stay.</p></div>';
  return upd ? `<div class="card upd"><h2>SysPulse ${esc(upd.version)} is ready</h2><p>You have ${esc(native.app())}. The new one comes from ${(!online && offers.github ? offers.github : upd).from === 'github' ? 'GitHub' : 'your PC'} and goes over this one. Your widgets and settings stay.</p>${updNotes()}${updSay ? `<p role="status"><b>${esc(updSay)}</b></p>` : ''}<button class="btn go" data-act="update" ${updBusy ? 'disabled' : ''}>${updBusy ? 'Updating…' : 'Update'}</button></div>` : '';
}

// ---------- over the page: a session, the look
function openSheet(title, html, id = null) {
  const s = $('#sheet'), fresh = !sheet; sheet = { id };
  s.innerHTML = `<div class="bar"><button class="round" data-act="close" aria-label="Back">${icon('back')}</button><b>${esc(title)}</b></div><div class="body">${html}</div>`; s.setAttribute('aria-label', title);
  if (fresh) { s.hidden = false; s.classList.remove('out'); history.pushState({ sheet: 1 }, ''); for (const q of ['.top', 'main', 'nav']) $(q).inert = true; $('button', s).focus({ preventScroll: true }); }
}
function closeSheet() { if (!sheet) return; sheet = null; const s = $('#sheet'); s.classList.add('out'); for (const q of ['.top', 'main', 'nav']) $(q).inert = false; setTimeout(() => { if (!sheet) { s.hidden = true; s.classList.remove('out'); s.innerHTML = ''; } }, 210); }
addEventListener('popstate', closeSheet);
addEventListener('hashchange', () => { if (Link.door && location.hash.startsWith('#i=')) location.reload(); }); // (a new code in the same tab)

async function openSession(id, again) {
  const s = data.sessions.find((x) => x.id === id); if (!s) return;
  let d = details[id]; const name = s.name || s.game || 'Session';
  if (!again) openSheet(name, sessionHtml(s, d), id);
  if (!d || s.live) { d = online ? await getSession(id) : d; if (sheet?.id !== id) return; if (d) keep(); else { const w = $('#sheet .wait'); if (w) w.textContent = 'The charts of this session are not on the phone yet. They come by themselves when the PC is on.'; return; } const b = $('#sheet .body'); b.innerHTML = sessionHtml(s, d); }
  if (d) { charts(d); grow($('#sheet .body')); }
}
function sessionHtml(s, d) {
  const t = (l, v, u, sub) => (v == null ? '' : `<div class="tile"><div class="l">${l}</div><div class="v"><span>${v}<small>${u}</small></span></div><div class="s">${sub || ''}</div></div>`), f = s.fps || {}, tg = s.tags || {}, r = Math.round;
  const tags = [tg.quality?.length ? [].concat(tg.quality).join(' / ') : 0, tg.upscaling ? (tg.upscaling === 'Off' ? 'Upscaling off' : tg.upscaling) : 0, tg.rt ? (tg.rt === 'Off' ? 'RT off' : tg.rt === 'On' ? 'RT on' : tg.rt === 'Path tracing' ? tg.rt : `RT ${tg.rt}`) : 0, tg.fg && tg.fg !== 'Off' ? `Frame gen ${tg.fg === 'On' ? 'on' : tg.fg}` : 0, tg.res].filter(Boolean);
  const b = s.bn && (s.bn.gpu >= 50 ? `The graphics card was the limit ${s.bn.gpu}% of the time.` : s.bn.cpu >= 50 ? `The processor was the limit ${s.bn.cpu}% of the time.` : s.bn.limit >= 50 ? `An FPS limit held it ${s.bn.limit}% of the time.` : '');
  return `<h1>${esc(s.game || 'Session')}</h1><p class="sub">${new Date(s.at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${time(s.at)}, ${dur(s.secs || 0)}</p>
    <div class="tiles">${t('Average FPS', f.avg, '', f.min != null && f.max ? `From ${f.min} to ${f.max}` : '')}${t('1% low', f.low1, 'FPS', f.low01 ? `0.1% low ${f.low01}` : '')}${s.ct ? t('CPU temperature', T(s.ct[0]), TU(), `Highest ${T(s.ct[1])}°`) : ''}${s.gt ? t('GPU temperature', T(s.gt[0]), TU(), `Highest ${T(s.gt[1])}°`) : ''}${s.w ? t('Power usage', r(s.w[0]), 'W', `Highest ${r(s.w[1])} W`) : ''}${s.lat ? t('Latency', r(s.lat[0]), 'ms', 'Average') : ''}</div>
    ${tags.length ? `<div class="tags">${tags.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}${b ? `<p class="say">${b}</p>` : ''}
    ${d ? `<div id="charts"></div>${d.fans.length ? `<div class="card"><h2>Fans</h2>${d.fans.map((x) => `<div class="row"><div class="t"><b>${esc(x.name)}</b><span>Highest ${x.max} RPM</span></div><div class="n">${x.rpm}<small>RPM</small></div></div>`).join('')}</div>` : ''}${d.settings.length ? `<div class="card"><h2>Graphics settings</h2><dl class="kv">${d.settings.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>` : ''}`
      : '<div class="card empty wait">Getting the charts from the PC</div>'}`;
}
const SETS = [['FPS', [['fps', 'FPS', 's1']], '', 0, 20], ['Temperatures', [['ct', 'CPU', 's1'], ['gt', 'GPU', 's2']], '°', null, 12], ['Usage', [['cl', 'CPU', 's1'], ['gl', 'GPU', 's2']], '%', 0, 100]];
// the fourth one is yours to choose, from what this session has
const FOURTH = { power: ['Power', [['w', 'Whole PC (estimated)', 's3']], ' W', null, 40], parts: ['CPU and GPU power', [['cp', 'CPU', 's1'], ['gp', 'GPU', 's2']], ' W', null, 40], low: ['1% low FPS', [['low', '1% low', 's3']], '', 0, 20], clock: ['Clock speed', [['cc', 'CPU', 's1'], ['gc', 'GPU', 's2']], ' GHz', null, 0.5],
  vram: ['Video memory', [['vr', 'Used', 's3']], ' GB', 0, 4], ram: ['RAM usage', [['rl', 'Used', 's3']], '%', 0, 100], hot: ['GPU hottest spot', [['gh', 'GPU hottest spot', 's2']], '°', null, 12], lat: ['Latency', [['lat', 'Latency', 's3']], ' ms', 0, 10] };
const fourths = (d) => Object.keys(FOURTH).filter((id) => FOURTH[id][1].some(([k]) => d.lines[k]));
const fourth = (d) => { const l = fourths(d), id = mem('chart4'); return l.includes(id) ? id : l[0]; };
// how a line is shown: [the value in the unit of the chart, digits]
const LINE = { ct: [tv, 0], gt: [tv, 0], gh: [tv, 0], cc: [(v) => v / 1000, 2], gc: [(v) => v / 1000, 2], vr: [(v) => v / 1024, 1] }, inUnit = (k, v) => (v == null ? null : (LINE[k]?.[0] || Number)(v));
function chartMenu(on) {
  const h = $('.c4'), m = $('.c4menu'); m?.remove(); if (!h) return; $('.c4b', h).setAttribute('aria-expanded', !!on); if (!on) return;
  const d = details[sheet.id], now = fourth(d); h.insertAdjacentHTML('beforeend', `<div class="c4menu">${fourths(d).map((id) => `<button data-c4="${id}" aria-pressed="${id === now}">${FOURTH[id][0]}${id === now ? icon('ok') : ''}</button>`).join('')}</div>`); $('.c4menu').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function charts(d) {
  const box = $('#charts'); if (!box) return; const more = fourths(d);
  box.innerHTML = [...SETS, ...(more.length ? [FOURTH[fourth(d)]] : [])].map(([name, ls, u, lo, pad], n) => {
    const have = ls.filter(([k]) => d.lines[k]); if (!have.length) return '';
    const left = d.parts || [], ax = u.length > 2 ? '' : u; // (a long unit has no room next to the lines)
    return `<div class="card" data-n="${n}"><div class="head">${n === 3 && more.length > 1 ? `<div class="c4"><button class="c4b" data-act="c4" aria-expanded="false" aria-label="${name}, choose another chart"><h2>${name}</h2>${icon('open')}</button>${ax === u ? '' : `<span class="sub">${u.trim()}</span>`}</div>` : `<h2>${name}</h2>`}<span class="sub at"></span></div><div class="key">${have.map(([k, l, c]) => `<span><i style="--c:var(--${c})"></i>${l}<b data-k="${k}" data-u="${u}"></b></span>`).join('')}${n === 0 && left.some((p) => p.k === 'menu') ? '<span><i class="sq" style="--c:rgba(var(--w),0.2)"></i>Menu, not counted</span>' : ''}${n === 0 && left.some((p) => p.k === 'scene') ? '<span><i class="sq" style="--c:rgba(var(--w),0.12)"></i>Scene, not counted</span>' : ''}</div>
      <div class="scrub">${Charts.line({ lines: have.map(([k, , c]) => ({ v: d.lines[k].map((v) => inUnit(k, v)), c: `var(--${c})` })), x: [0, d.end], xl: clock, yl: (v) => +v.toFixed(2) + ax, w: boxW(), h: 180, lo: lo ?? undefined, hi: u === '%' ? 100 : name === 'Video memory' && d.vramMax ? Math.round(d.vramMax / 1024) : undefined, pad, off: n === 0 ? left : [] })}</div></div>`;
  }).join('');
  // a finger on a chart shows the values at that moment, on all of them
  $$('.scrub', box).forEach((el) => {
    const svg = $('svg', el), L = +svg.dataset.l, R = +svg.dataset.r;
    const at = (e) => { const q = svg.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - q.left - L) / (q.width - L - R))), n = Math.round(k * ((d.lines.fps || Object.values(d.lines).find(Boolean)).length - 1));
      $$('.scrub svg', box).forEach((s) => { let c = $('.cur', s); if (!c) { c = document.createElementNS('http://www.w3.org/2000/svg', 'line'); c.setAttribute('class', 'cur'); c.setAttribute('stroke', 'var(--ink)'); c.setAttribute('stroke-opacity', '0.55'); s.append(c); } const x = L + k * (s.width.baseVal.value - L - R); for (const [a, v] of [['x1', x], ['x2', x], ['y1', +s.dataset.t], ['y2', s.height.baseVal.value - s.dataset.b]]) c.setAttribute(a, v); });
      $$('[data-k]', box).forEach((b) => { const k2 = b.dataset.k, v = d.lines[k2][n]; b.textContent = v == null ? '' : inUnit(k2, v).toFixed(LINE[k2]?.[1] || 0) + b.dataset.u; });
      $$('.at', box).forEach((a) => (a.textContent = clock(k * d.end))); };
    const end = () => { $$('.cur', box).forEach((c) => c.remove()); $$('[data-k], .at', box).forEach((b) => (b.textContent = '')); };
    el.onpointerdown = at; el.onpointermove = (e) => { if (e.pointerType !== 'mouse' || e.buttons || el.matches(':hover')) at(e); }; el.onpointerup = el.onpointercancel = el.onpointerleave = end;
  });
}
const WIDGETS = [['screen', 'Screen time', 'Today, the last seven days and their average'], ['apps', 'Apps and games', 'Those you had in front the most'], ['cpu', 'CPU temperature', 'Average, lowest and highest of all time'], ['gpu', 'GPU temperature', 'Average, lowest and highest of all time']];
function widgetsHtml() {
  const every = native.pin ? native.every() : 0, have = native.added ? native.added().split(',') : []; // (those already on the home screen)
  const can = native.kinds ? native.kinds().split(',') : ['screen', 'cpu', 'gpu'];
  return `<h1 style="margin-top:28px">Home screen widgets</h1><p class="sub">Small boxes next to your apps. Each one moves and changes size on its own.</p>${native.pin ? `<div class="card" style="margin-top:0">${WIDGETS.map(([id, name, d]) => { const no = !can.includes(id); return `<div class="row"><span class="t"><b>${name}</b><span>${no ? 'Needs the newer app. Scan the code on the PC with the camera of the phone.' : d}</span></span>${have.includes(id) ? `<span class="has">${icon('ok')}Added</span>` : no ? '' : `<button class="pill" data-pin="${id}" aria-label="Add ${name}">Add</button>`}</div>`; }).join('')}
    ${native.fresh ? '<p class="sub" style="margin-top:12px">How often they refresh is below, under Connection.</p></div>' : `<h3>Refresh them</h3>${everySeg(every)}<p class="sub">Only while the PC is on and on the same Wi-Fi. Otherwise they keep the last numbers and say when they are from. Android may wait a little to save battery.</p></div>`}${widgetLookHtml()}`
    : '<div class="card" style="margin-top:0"><p>Widgets need the newer app. Scan the code on the PC with the camera of the phone and press <b>Get the Android app</b>. It goes over this one.</p></div>'}`;
}
const BACKS = [['Dark grey', '#303135'], ['Black', '#000000'], ['Night blue', '#16233f'], ['Light grey', '#dfe2e7'], ['White', '#ffffff'], ['Orange-red', '#ff5a1f'], ['Yellow', '#f2c230'], ['Green', '#2fbf6a'], ['Light blue', '#4cb8f0'], ['Purple', '#9566ff']];
function widgetPreview() {
  const l = widgetLook(wk), scr = data?.screen?.days || {}, p = data?.peaks, now = new Date(), wkd = [6, 5, 4, 3, 2, 1, 0].map((i) => scr[keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i))]?.on || 0), most = Math.max(1, ...wkd), used = wkd.filter((m) => m > 0), t = p?.all?.[wk], hi = p?.top?.[wk]?.v;
  const body = wk === 'screen' ? ['Screen today', hm(wkd[6]), used.length ? `7 day average ${hm(Math.round(used.reduce((a, m) => a + m, 0) / used.length))}` : 'Today', `<span class="wb">${wkd.map((m, i) => `<i style="height:${Math.max(6, (m / most) * 100)}%;opacity:${i === 6 ? 1 : 0.5}"></i>`).join('')}</span>`]
    : [wk === 'cpu' ? 'CPU average' : 'GPU average', t ? T(t.avg) + '°' : '--', t && hi ? `Min ${T(t.lo)}°  Max ${T(hi)}°` : 'Not measured yet', `<span class="wr"><i style="width:${t && hi > t.lo ? ((t.avg - t.lo) / (hi - t.lo)) * 100 : 50}%"></i></span>`];
  if (wk === 'apps') {
    const mon = keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))), sum = new Map(), of = wl.appsOf === 'week';
    for (const k of Object.keys(scr)) if (of ? k >= mon : k === keyOf(now)) for (const [n, m, g] of scr[k].a || []) { const r = sum.get(n) || [n, 0, g]; r[1] += m; sum.set(n, r); }
    const l4 = [...sum.values()].filter((r) => r[1] >= 0.5).sort((x, y) => y[1] - x[1]).slice(0, 4);
    body.splice(0, 4, of ? 'Apps this week' : 'Apps today', '', l4.length ? '' : 'Nothing counted yet', l4.map(([n, m, g]) => `<span class="wa${g ? ' g' : ''}"><span>${esc(n)}</span><em>${hm(Math.round(m))}</em><i><u style="width:${(m / l4[0][1]) * 100}%"></u></i></span>`).join(''));
  }
  return `<div class="wall"><div class="wd" style="--bg:${l.bg};--a:${l.a / 100};--ink:${l.ink};--acc:${l.accent}"><small>${body[0]}<span>${time(data?.at || Date.now())}</span></small>${body[1] ? `<b>${body[1]}</b>` : ''}${body[2] ? `<small>${body[2]}</small>` : ''}${body[3]}</div></div>`;
}
const wDots = (key, list, on) => `<div class="dots">${list.map(([n, c]) => `<button data-w="${key}" data-v="${c}" aria-pressed="${on === c}" aria-label="${n}"><i style="--c:${c}"></i></button>`).join('')}</div>`;
const wBars = () => { const m = myKind(wk), l = widgetLook(wk); return wDots('accent', CP_ACCENTS.map(([, n, c]) => [n, c]).filter(([, c]) => cpBarShows(m.bg, m.a, l.ink, c)), l.accent); }; // (only those that show on this background)
function widgetLookHtml() {
  if (!native.widgetLook) return '<div class="card"><h2>Colors of the widgets</h2><p class="sub">Your own colors need the newer app. Scan the code on the PC with the camera of the phone and press <b>Get the Android app</b>. It goes over this one.</p></div>';
  const m = myKind(wk), seg = (key, list, on, name) => `<div class="seg" role="group" aria-label="${name}">${list.map(([v, n]) => `<button data-w="${key}" data-v="${v}" aria-pressed="${on === v}">${n}</button>`).join('')}</div>`;
  return `<div class="card wlook"><h2>How they look</h2>${seg('own', [['', 'Like the app'], ['1', 'My own']], wl.own ? '1' : '', 'Colors of the widgets')}
    ${seg('kind', [['screen', 'Screen'], ...(native.kinds ? [['apps', 'Apps']] : []), ['cpu', 'CPU'], ['gpu', 'GPU']], wk, 'Which widget')}<div id="wprev">${widgetPreview()}</div>${wk === 'apps' ? seg('appsOf', [['day', 'Today'], ['week', 'This week']], wl.appsOf, 'Which days') : ''}
    ${wl.own ? `<h3>Background</h3>${wDots('bg', BACKS, m.bg)}<h3>How solid<span id="solid">${m.a}%</span></h3><input type="range" id="wa" min="0" max="100" step="5" value="${m.a}" aria-label="How solid the background is">
    <h3>Bars</h3><div id="wbars">${wBars()}</div><h3>Text</h3>${seg('text', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], m.text, 'Text')}<button class="btn" data-act="wAll">Use this on all of them</button>` : ''}</div>`;
}
const setKind = (o) => { wl.kinds[wk] = { ...myKind(wk), ...o }; mem('widgets', wl); };
const openLook = () => paint(false, 'settings');
function settingsHtml() {
  const l = applyLook(), mine = myLook();
  return `${updCard()}${verCard()}<h1>Look</h1><p class="sub">${mine ? 'Your own, only on this phone.' : 'The same as on the PC. It changes when you change it there.'}</p>
    <div class="card" style="margin-top:0"><h2>App color</h2><div class="pick">${CP_APP_COLORS.map(([id, n]) => `<button data-look="app" data-v="${id}" aria-pressed="${l.app === id}"><span class="mini ${id}"><i></i><i></i></span>${n}</button>`).join('')}</div></div>
    <div class="card"><h2>Accent color</h2><div class="dots">${CP_ACCENTS.map(([id, n, c]) => `<button data-look="accent" data-v="${id}" aria-pressed="${l.accent === id}" aria-label="${n}"><i style="--c:${c}"></i></button>`).join('')}</div></div>
    <div class="card"><h2>Font</h2><div class="pick">${CP_FONTS.map(([id, n, fam, , small]) => `<button data-look="font" data-v="${id}" aria-pressed="${l.font === id}" style="font-family:${fam || 'system-ui'}">${fam ? n : "The phone's own"}<span>${fam ? small : 'Default'}</span></button>`).join('')}</div></div>
    ${mine ? '<button class="btn" data-act="pcLook">Use the look of the PC</button>' : ''}
    ${native ? widgetsHtml() : ''}
    ${ios && Link.door && !alone ? `<h1 style="margin-top:28px">On your Home Screen</h1><div class="card" style="margin-top:10px">${HOME_STEPS}</div>` : ''}
    <h1 style="margin-top:28px">Connection</h1><p class="sub">${online ? 'Connected to your PC.' : 'The PC is not found right now.'}</p>
    ${native?.devices ? `<div class="card devs" style="margin-top:0"><h2>Choose device</h2><p class="sub">The app and the widgets show the PC you choose.</p>${deviceRows(!!native.remove)}<button class="btn" data-act="scan">Add another PC</button></div>` : ''}${native?.fresh ? refreshCard() : ''}
    <div class="card"${native?.devices ? '' : ' style="margin-top:0"'}><p>The phone reads from SysPulse on your PC over your own Wi-Fi. It cannot change anything there, and your numbers never go to the internet.${native?.newest ? ' The app only asks GitHub if there is a newer version of itself.' : ''}</p>${native && !native.devices ? '<button class="btn" data-act="scan">Scan a new code</button>' : ''}${Link.door ? '<p style="margin-top:10px">On an iPhone this connection is not encrypted, so use it only on your home Wi-Fi. To disconnect, remove this iPhone on the PC and delete its icon.</p>' : native?.remove ? '' : `<button class="btn" data-act="forget">${forgetWords()}</button>`}</div>`;
}
const forgetWords = () => { const l = Link.devices(); return l.length > 1 ? `Remove ${esc(devName(l.find((d) => d.on) || l[0]))} from this phone` : 'Disconnect this phone'; };

// ---------- more than one PC: which one the phone shows. The widgets follow it (the app does that part)
const devName = (d) => d.name || 'My PC';
function aboutDevice() { // its parts, so you know which is which
  const d = Link.devices().find((x) => x.on), s = data?.specs; if (!d) return;
  const all = mem('devices') || {}, about = { parts: [s?.cpu?.name, s?.gpus?.[0]?.name].filter(Boolean).map((n) => clean(n).replace(/^(AMD|Intel|NVIDIA)\s+/i, '').replace(/^GeForce\s+/i, '')).join(', ') || all[d.id]?.parts || '', lap: !!data?.laptop };
  if (JSON.stringify(all[d.id]) !== JSON.stringify(about)) { const known = Link.devices().map((x) => x.id); all[d.id] = about; for (const k in all) if (!known.includes(k)) delete all[k]; mem('devices', all); }
}
let removing = null; // the PC you pressed the x of: it asks first
function deviceRows(x) { // x: each one can be removed (Settings)
  const about = mem('devices') || {};
  return Link.devices().map((d) => { const row = deviceRow(d, about); return !x ? row : removing === d.id ? `<div class="row rmask"><span class="t"><b>Remove ${esc(devName(d))}?</b><span>Its numbers leave this phone. Nothing changes on the PC.</span></span><span class="do"><button class="pill" data-remove="">Keep</button><button class="pill bad" data-gone="${esc(d.id)}">Remove</button></span></div>` : `<div class="devline">${row}<button class="round" data-remove="${esc(d.id)}" aria-label="Remove ${esc(devName(d))} from this phone">${icon('x')}</button></div>`; }).join('');
}
function removeDevice(id) {
  const d = Link.devices().find((q) => q.id === id); removing = null; if (!d) return openLook();
  if (d.on) { Link.forget(); const next = Link.devices()[0]; if (next) showDevice(next.id); else location.reload(); return; }
  native.remove(id); toast(`${devName(d)} is removed from this phone.`); devBtn(); openLook();
}
function refreshCard() {
  const every = native.every();
  return `<div class="card again"><h2>Refresh by itself</h2><p class="sub">The phone asks your PC also while the app is closed, so the app and the widgets have new numbers.</p>${everySeg(every)}<p class="sub">Only while you use the phone, so it costs almost no battery. The PC has to be on and on the same Wi-Fi. If the time at the top stays old, allow Autostart for SysPulse in the settings of the phone.</p></div>`;
}
const everySeg = (every) => `<div class="seg" role="group" aria-label="Refresh">${[[10, 'Every 10 min'], [60, 'Every hour']].map(([m, n]) => `<button data-every="${m}" aria-pressed="${every === m}">${n}</button>`).join('')}</div>`;
const deviceRow = (d, about) => `<button class="row devrow" data-dev="${esc(d.id)}" aria-pressed="${d.on}"><span class="devic">${icon(about[d.id]?.lap ? 'lap' : 'pc')}</span><span class="t"><b>${esc(devName(d))}</b>${about[d.id]?.parts ? `<span>${esc(about[d.id].parts)}</span>` : ''}</span>${d.on ? icon('ok') : ''}</button>`;
// the name at the top is the PC you see. It opens the list, when there is something to choose
function devBtn() {
  const l = Link.devices(), d = l.find((x) => x.on), b = $('#dev'), on = l.length > 1 && !!d; b.disabled = !on; $('.top').classList.toggle('many', on);
  const name = d ? devName(d) : mem('pc') || 'My PC'; $('b', b).textContent = name; b.classList.toggle('long', name.length > 10); b.classList.toggle('mid', name.length > 7); if (on) { b.setAttribute('aria-label', `Choose device, now ${devName(d)}`); b.setAttribute('aria-expanded', !$('#devs').hidden); } else { b.removeAttribute('aria-label'); b.removeAttribute('aria-expanded'); devMenu(false); }
}
function devMenu(on) {
  const m = $('#devs'); if (on === !m.hidden) return; m.hidden = !on; $('#dev').setAttribute('aria-expanded', on);
  if (on) m.innerHTML = `<div><h2>Choose device</h2>${deviceRows()}<button class="row devrow" data-act="scan"><span class="devic">${icon('plus')}</span><span class="t"><b>Add another PC</b></span></button></div>`;
}
function showDevice(id) {
  const d = Link.devices().find((x) => x.id === id); if (!d) return; devMenu(false); if (d.on && $('.page')) return;
  keep(); if (!Link.choose(id)) return; stopCamera(); try { sessionStorage.setItem('syspulse:now', `This is ${devName(d)} now.`); } catch {} location.reload();
}

// ---------- the first time: connecting
let camera = null;
const stopCamera = () => { camera?.getTracks().forEach((t) => t.stop()); camera = null; };
function first(html, look = '') {
  const f = $('#first'); f.hidden = false; f.className = 'first ' + look; f.innerHTML = `<div>${html}</div>`; off();
  const c = hex(getComputedStyle(f).backgroundColor); if (c[0] === '#') native?.bars(c, document.documentElement.dataset.app === 'white'); // (one colour up to the edges; applyLook() brings the bars back)
}
const joining = () => !!(camera || arrived.qr); // a new code is being scanned or waits for an answer: nothing else may cover it
function locked() { // this phone was removed on the PC, or its key is gone
  if (joining()) return; // (that was the old connection; after Cancel it is asked again)
  online = false; if (native) native.unlink(); else Link.noKey(); welcome('This phone was removed on the PC. Scan a new code to connect it again.');
}
// the PC with its code, the phone that reads it, and the waves of our mark from one to the other
const HELLO = `<svg class="hello" viewBox="0 0 349 372" fill="none" aria-hidden="true"><defs><path id="hq" stroke="#101114" stroke-width="1.04" d="M0 0.5h7M9 0.5h3M13 0.5h1M18 0.5h7M0 1.5h1M6 1.5h1M11 1.5h2M18 1.5h1M24 1.5h1M0 2.5h1M2 2.5h3M6 2.5h1M9 2.5h3M16 2.5h1M18 2.5h1M20 2.5h3M24 2.5h1M0 3.5h1M2 3.5h3M6 3.5h1M8 3.5h1M10 3.5h2M13 3.5h1M15 3.5h2M18 3.5h1M20 3.5h3M24 3.5h1M0 4.5h1M2 4.5h3M6 4.5h1M8 4.5h1M10 4.5h1M12 4.5h1M18 4.5h1M20 4.5h3M24 4.5h1M0 5.5h1M6 5.5h1M9 5.5h2M16 5.5h1M18 5.5h1M24 5.5h1M0 6.5h7M8 6.5h1M10 6.5h1M12 6.5h1M14 6.5h1M16 6.5h1M18 6.5h7M9 7.5h1M12 7.5h1M14 7.5h1M16 7.5h1M0 8.5h2M5 8.5h3M9 8.5h2M12 8.5h4M20 8.5h2M2 9.5h1M4 9.5h1M8 9.5h1M10 9.5h1M14 9.5h2M17 9.5h1M19 9.5h5M1 10.5h2M4 10.5h4M9 10.5h1M11 10.5h6M19 10.5h3M23 10.5h2M1 11.5h4M10 11.5h2M14 11.5h2M17 11.5h2M21 11.5h1M24 11.5h1M5 12.5h2M8 12.5h3M12 12.5h1M15 12.5h1M18 12.5h1M24 12.5h1M0 13.5h2M7 13.5h2M10 13.5h1M12 13.5h1M15 13.5h3M19 13.5h1M23 13.5h1M0 14.5h1M4 14.5h1M6 14.5h2M9 14.5h2M12 14.5h1M14 14.5h2M18 14.5h4M23 14.5h2M0 15.5h1M2 15.5h4M9 15.5h3M17 15.5h1M19 15.5h1M21 15.5h2M24 15.5h1M0 16.5h1M3 16.5h2M6 16.5h2M10 16.5h1M13 16.5h2M16 16.5h5M22 16.5h1M8 17.5h2M11 17.5h1M14 17.5h1M16 17.5h1M20 17.5h1M0 18.5h7M8 18.5h1M10 18.5h2M14 18.5h1M16 18.5h1M18 18.5h1M20 18.5h1M24 18.5h1M0 19.5h1M6 19.5h1M8 19.5h3M14 19.5h3M20 19.5h1M0 20.5h1M2 20.5h3M6 20.5h1M12 20.5h2M15 20.5h6M22 20.5h1M0 21.5h1M2 21.5h3M6 21.5h1M9 21.5h3M13 21.5h6M23 21.5h2M0 22.5h1M2 22.5h3M6 22.5h1M12 22.5h3M17 22.5h1M21 22.5h2M24 22.5h1M0 23.5h1M6 23.5h1M8 23.5h1M15 23.5h2M18 23.5h3M24 23.5h1M0 24.5h7M8 24.5h2M11 24.5h2M16 24.5h3M21 24.5h1M24 24.5h1"/></defs>
  <rect x="6" y="8" width="262" height="172" rx="16" fill="#0c0d0f" stroke="#5b5d64" stroke-width="2"/><rect x="18" y="20" width="238" height="148" rx="7" fill="#26272b"/><path d="M63 20v148H25a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7z" fill="#000"/><rect x="27" y="34" width="22" height="5" rx="2.5" fill="#4a4c53"/><rect x="27" y="48" width="22" height="5" rx="2.5" fill="#4a4c53"/><rect x="27" y="62" width="22" height="5" rx="2.5" fill="#4a4c53"/><rect x="27" y="76" width="22" height="5" rx="2.5" fill="#4a4c53"/><rect x="27" y="90" width="26" height="5" rx="2.5" fill="var(--accent)"/>
  <rect x="76" y="32" width="74" height="7" rx="3.5" fill="#d9d8d3"/><g transform="translate(76 52)"><rect width="96" height="96" rx="8.6" fill="#f4f3ef"/><g transform="translate(11.52 11.52) scale(2.9184)"><use href="#hq"/></g></g><path d="M187 60.5h53M187 72.5h41M187 84.5h47" stroke="#777980" stroke-width="5" stroke-linecap="round"/><path d="M112 180h50l6 26h-62z" fill="#1c1d21"/><rect x="88" y="204" width="98" height="7" rx="3.5" fill="#5b5d64"/>
  <g class="waves" stroke-width="7" stroke-linecap="round"><path pathLength="1" d="M18 296c36 0 40-58 76-58s42 92 78 92 26-34 42-34" stroke="#b15cff"/><path pathLength="1" d="M18 304h204" stroke="#ffd21f"/><path pathLength="1" d="M18 296c30 0 34-82 70-82s44 82 78 82h56" stroke="#6fd3ff"/></g>
  <rect x="214" y="118" width="124" height="246" rx="25" fill="#0c0d0f" stroke="#8b8d95" stroke-width="2.5"/><rect x="221" y="125" width="110" height="232" rx="19" fill="#17181b"/><rect x="258" y="132" width="36" height="8" rx="4" fill="#000"/><g transform="translate(247 206)"><rect width="58" height="58" rx="5.2" fill="#f4f3ef"/><g transform="translate(6.96 6.96) scale(1.7632)"><use href="#hq"/></g></g>
  <path class="aim" d="M236 214v-9a10 10 0 0 1 10-10h9M297 195h9a10 10 0 0 1 10 10v9M316 256v9a10 10 0 0 1-10 10h-9M255 275h-9a10 10 0 0 1-10-10v-9" stroke="var(--accent)" stroke-width="4.5" stroke-linecap="round"/></svg>`;
// iPhone: it comes through a door of its own, without the certificate (Link.door, phonelink.js), so its icon on the Home Screen opens like an app
const ios = !native && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)), alone = ios && navigator.standalone === true; if (alone) document.documentElement.classList.add('icon');
const HOME_STEPS = '<ol class="steps"><li>Press <b>Share</b>. If you do not see it, press the <b>three dots</b> first.</li><li>Press <b>Add to Home Screen</b>. It may be lower in the list.</li><li>If you see <b>Open as Web App</b>, leave it on. Press <b>Add</b>.</li></ol>';
const homeSheet = () => openSheet('On your Home Screen', `<p class="sub">You are connected. Give SysPulse its own icon and it opens like an app.</p><div class="card">${HOME_STEPS}</div><button class="btn go" data-act="close">OK</button>`);
function welcome(note = '') {
  if (alone) return first(`<img src="icon.png" width="76" height="76" alt=""><h1>Connect again</h1><p>The PC does not know this icon any more. Delete it, then on the PC open <b>Setup</b>, <b>SysPulse on your phone</b>, <b>iPhone</b>, and scan the new code with the camera.</p>`);
  const where = '<b>Setup</b> and turn on <b>SysPulse on your phone</b>.';
  first(`${HELLO}<h1>${note ? 'Connect again' : 'See your PC on your phone'}</h1><p>${note || `Open SysPulse on the PC, go to ${where} ${native ? 'A code appears there.' : 'Scan the code you see there with the camera of the phone.'}`}</p>${note ? `<p>On the PC go to ${where}</p>` : ''}${others()}
    <div class="foot"><p class="say" role="status"></p>${native ? '<button class="btn go" data-act="scan">Scan the code</button>' : ''}<p class="wifi">${icon('wifi')}Phone and PC on the same Wi-Fi</p></div>`, 'hi');
}
const others = () => { const l = Link.devices(); return l.length > (Link.ready() ? 1 : 0) ? `<div class="card devs"><h2>Choose device</h2>${deviceRows()}</div>` : ''; };
// opened from the QR code in a browser: the Android app, or right here
async function arrived(qr) {
  arrived.qr = qr;
  if (qr.door) return first(`<img src="icon.png" width="76" height="76" alt=""><h1>SysPulse on your iPhone</h1><p>It shows your PC while the PC is on and on the same Wi-Fi.</p><button class="btn go" data-act="here">Connect</button><p class="say" role="status"></p>`);
  const droid = /Android/.test(navigator.userAgent), apk = droid && await fetch('/SysPulse.apk', { method: 'HEAD' }).then((r) => r.ok, () => false);
  first(`<img src="icon.png" width="76" height="76" alt=""><h1>SysPulse on your phone</h1><p>${apk ? 'The Android app also opens with the PC off, with what it saw last. Or use it here in the browser, while the PC is on.' : 'Use it here in the browser while the PC is on and on the same Wi-Fi.'}</p>
    ${apk ? `<a class="btn go" href="/SysPulse.apk" download>Get the Android app</a><a class="btn" href="syspulse://pair?u=${encodeURIComponent(location.origin + '/#' + new URLSearchParams({ p: qr.code, c: qr.pin, h: qr.hosts.filter((h) => h !== location.hostname).join(',') }))}">I have it: open the app</a>` : ''}
    <button class="btn ${apk ? '' : 'go'}" data-act="here">Use it in the browser</button><p class="say" role="status"></p>${ios ? '<p>For an iPhone there is a code of its own: on the PC press <b>iPhone</b> and scan that one. It opens without the warning and can have its own icon.</p>' : ''}`);
}
const firstSays = (t) => { const s = $('#first .say'); if (s) s.textContent = t; };
async function connect(qr) { firstSays('Connecting'); const bad = await Link.pair(qr); if (bad) { firstSays(bad); return false; } stopCamera(); data = null; details = {}; Link.save({}); if (qr.door && !alone) try { sessionStorage.setItem('syspulse:icon', '1'); } catch {} location.reload(); return true; }
async function scan() {
  first(`<h1>Scan the code</h1><p>On the PC: SysPulse, Setup, SysPulse on your phone.</p><div class="cam"><span>Opening the camera</span><video playsinline muted poster="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"></video></div><p class="say" role="status"></p><button class="btn" data-act="noScan">Cancel</button>`);
  try {
    if (!window.jsQR) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'jsqr.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
    const t = camera.getVideoTracks()[0]; if (t.getCapabilities?.().focusMode?.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  } catch { return firstSays('The camera did not open. Allow the camera for SysPulse in the settings of the phone and try again.'); }
  const mine = camera, v = $('#first video'); if (!v) return stopCamera();
  v.onplaying = () => $('.cam')?.classList.add('on'); v.srcObject = mine; await v.play().catch(() => {});
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); let last = '', turn = 0;
  while (camera === mine) {
    if (v.videoWidth) { // what the square on the screen shows: all of it, then only its middle, so a code that is far away gets bigger
      const all = Math.min(v.videoWidth, v.videoHeight), part = Math.round(all * [1, 0.55][turn++ % 2]); c.width = c.height = Math.min(part, 800);
      g.drawImage(v, (v.videoWidth - part) / 2, (v.videoHeight - part) / 2, part, part, 0, 0, c.width, c.height);
      const got = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
      if (got?.data && got.data !== last) { last = got.data; const qr = Link.read(got.data); if (!qr) firstSays('This code is not from SysPulse.'); else if (await connect(qr)) return; else setTimeout(() => (last = ''), 4000); }
    }
    await new Promise((r) => setTimeout(r, 40));
  }
}
// "Open the app" in the browser brings the same link here. You are asked first: any page could send one.
window.nativeLink = (url) => {
  let qr = null; try { qr = Link.read(new URL(url).searchParams.get('u') || ''); } catch {}
  if (!qr) return; arrived.qr = qr;
  first(`<img src="icon.png" width="76" height="76" alt=""><h1>Connect to this PC?</h1><p>SysPulse on the PC at ${esc(qr.hosts[0])}. Connect only if this is the code of your own PC.</p><button class="btn go" data-act="here">Connect</button><button class="btn" data-act="noScan">Cancel</button><p class="say" role="status"></p>`);
};

// ---------- arranging the boxes
let editing = false, sliding = false, drag = null, press = null, quiet = 0;
let before = null, past = []; // while you arrange: { v, was: how the page was } and one step for each change. Only Done keeps them
const viewNow = () => { const id = TABS[page][0]; return id === 'home' ? view : id; };
const boxesIn = (v) => (v === 'sessions' ? $$('#p-sessions .box') : $$(`.boxes[data-view="${v}"] > .box`));
const snap = (v) => JSON.stringify(boxes[v] || null), put = (v, s) => { const o = JSON.parse(s); if (o) boxes[v] = o; else delete boxes[v]; };
const step = (v) => { const s = snap(v); if (past.at(-1) !== s) past.push(s); };
function undo() { if (!past.length || drag) return; const v = before.v; put(v, past.pop()); glide(v, () => paint()); }
function setEdit(on, keep = false) {
  if (editing === on || !data || (on && viewNow() === 'settings')) return; editing = on;
  if (on) { before = { v: viewNow(), was: snap(viewNow()) }; past = []; }
  else { const { v, was } = before, same = snap(v) === was; past = []; if (keep) { if (!same) saveBoxes(); } else if (!same) { put(v, was); glide(v, () => paint()); toast('Back to how it was.'); } }
  editBtn();
  document.body.classList.toggle('editing', on); $('#nav').inert = on; const b = $('#editbar'); if (on) editBar(); b.classList.toggle('on', on); b.inert = !on;
}
// the pencil at the top right: the way in, and how many boxes are hidden on this page
function editBtn() {
  const v = viewNow(), b = $('#edit'), n = v === 'settings' ? 0 : Object.keys(hiddenOf(v)).length; b.hidden = v === 'settings';
  const w = $('#wrapb'); w.hidden = !data?.wrap || editing; if (!w.innerHTML) w.innerHTML = Wrapped.STAR;
  const h = editing ? icon('ok') : `${icon('edit')}${n ? `<i>${n}</i>` : ''}`; if (b.dataset.h !== h) { b.dataset.h = h; b.innerHTML = h; }
  b.setAttribute('aria-label', editing ? 'Done' : 'Edit the boxes of this page' + (n ? `, ${n} hidden` : ''));
}
function editBar() {
  const v = viewNow(), h = Object.entries(hiddenOf(v)), html = `<p>${v === 'sessions' ? 'Press the x to hide one on this phone. Nothing is deleted on the PC.' : 'Hold a box and move it onto another to swap them. Press the x to hide it.'}</p>${h.length ? `<div class="back"><b>Hidden</b>${h.map(([id, n]) => `<button data-show="${esc(id)}" aria-label="Bring back ${esc(n)}">${esc(n)}<span>+</span></button>`).join('')}</div>` : ''}<div class="editdo"><button class="btn" data-act="undo"${past.length ? '' : ' disabled'}>${icon('undo')}Undo</button><button class="btn" data-act="cancel">Cancel</button><button class="btn go" data-act="edit">Done</button></div>`;
  const b = $('#editbar'); if (b.dataset.h !== html) { b.dataset.h = html; b.innerHTML = html; }
}
// boxes that end up somewhere else glide there
function glide(v, change) {
  const was = new Map(boxesIn(v).map((b) => [b.dataset.box, [b.offsetLeft, b.offsetTop]])); change();
  for (const b of boxesIn(v)) { const o = was.get(b.dataset.box); if (b === drag?.el) continue; if (!o) { b.animate([{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE }); continue; }
    const x = o[0] - b.offsetLeft, y = o[1] - b.offsetTop; if ((x || y) && Math.abs(y) < 3000) b.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 320, easing: EASE }); }
}
const EASE = 'cubic-bezier(0.16, 1, 0.3, 1)', saveBoxes = () => mem('boxes', boxes);
function hideBox(b) {
  const v = viewNow(), go = () => { if (!editing || hiddenOf(v)[b.dataset.box]) return paint(); step(v); mine(v).hidden[b.dataset.box] = b.dataset.name; glide(v, () => paint()); };
  b.animate([{}, { opacity: 0, transform: 'scale(0.85)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).onfinish = go;
}
function showBox(id) { const v = viewNow(); step(v); delete mine(v).hidden[id]; glide(v, () => paint()); }
function layout(order) { // the same rules as grid(), on the boxes that are already there
  const l = boxesIn(drag.v).sort((a, b) => order.indexOf(a.dataset.box) - order.indexOf(b.dataset.box)), small = l.filter((b) => !b.classList.contains('own')), alone = small.length % 2 ? small.at(-1) : null;
  l.forEach((b, i) => { b.style.order = i; b.classList.toggle('big-box', b.classList.contains('own') || b === alone); });
}
function pick(el, e) {
  const v = viewNow(); setEdit(true); scrubbing = false;
  const page = el.closest('.page'); drag = { el, v, page, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, top: page.scrollTop, left0: el.offsetLeft, top0: el.offsetTop, over: null, base: orderOf(v, boxesIn(v).map((b) => b.dataset.box)) };
  drag.order = drag.base; el.classList.add('held'); native?.buzz?.(); follow();
}
function follow() { // the box stays under the finger, wherever its place is right now
  if (!drag) return; const d = drag, r = d.page.getBoundingClientRect(), bottom = innerHeight - $(editing ? '#editbar' : '#nav').offsetHeight, roof = $('.top').getBoundingClientRect().bottom;
  const push = d.py < roof + 70 ? d.py - roof - 70 : d.py > bottom - 70 ? d.py - bottom + 70 : 0; if (push) d.page.scrollTop += Math.max(-14, Math.min(14, push / 5));
  d.el.style.transform = `translate(${d.left0 + d.px - d.x - d.el.offsetLeft}px, ${d.top0 + d.py - d.y + d.page.scrollTop - d.top - d.el.offsetTop}px) scale(1.03)`;
  if (d.over && Math.hypot(d.px - d.sx, d.py - d.sy) < 12 && !push) return void (d.raf = requestAnimationFrame(follow));
  const g = d.el.parentElement.getBoundingClientRect(), x = d.px - g.left, y = d.py - g.top, base = d.el.offsetParent === d.el.parentElement ? [0, 0] : [d.el.parentElement.offsetLeft, d.el.parentElement.offsetTop];
  const hit = boxesIn(d.v).find((b) => { if (b === d.el) return false; const l = b.offsetLeft - base[0], t = b.offsetTop - base[1], mx = b.offsetWidth * 0.12, my = Math.min(b.offsetHeight * 0.2, 50); return x > l + mx && x < l + b.offsetWidth - mx && y > t + my && y < t + b.offsetHeight - my; });
  if (hit) {
    const a = d.el.dataset.box, b = hit.dataset.box, o = [...d.base], i = o.indexOf(a), j = o.indexOf(b); [o[i], o[j]] = [o[j], o[i]];
    d.over = b; d.sx = d.px; d.sy = d.py; d.order = o; glide(d.v, () => layout(o));
    d.el.style.transform = `translate(${d.left0 + d.px - d.x - d.el.offsetLeft}px, ${d.top0 + d.py - d.y + d.page.scrollTop - d.top - d.el.offsetTop}px) scale(1.03)`;
  }
  d.raf = requestAnimationFrame(follow);
}
function drop() {
  if (!drag) return; const d = drag; cancelAnimationFrame(d.raf); quiet = Date.now();
  if (d.order.join() !== d.base.join()) { step(d.v); mine(d.v).order = d.order; editBar(); } const from = d.el.style.transform; d.el.style.transform = ''; d.el.classList.add('lands');
  d.el.animate([{ transform: from }, { transform: 'none' }], { duration: 280, easing: EASE }).onfinish = () => { d.el.classList.remove('held', 'lands'); if (drag === d) { drag = null; paint(); } };
}
const pager0 = $('#pager'), noPress = () => { clearTimeout(press?.t); press = null; };
pager0.addEventListener('pointerdown', (e) => {
  noPress(); if (drag || !e.isPrimary || e.button || viewNow() === 'sessions') return;
  const el = e.target.closest('.boxes > .box'); if (!el || e.target.closest('.scrub, .x')) return; // (a finger on a chart moves along the chart)
  press = { el, x: e.clientX, y: e.clientY, e, t: setTimeout(() => { const p = press; press = null; if (p?.el.isConnected) pick(p.el, p.e); }, editing ? 180 : 420) };
});
addEventListener('pointermove', (e) => { if (drag && e.isPrimary) { drag.px = e.clientX; drag.py = e.clientY; } else if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) noPress(); });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { noPress(); drop(); });
pager0.addEventListener('scroll', noPress, { capture: true, passive: true });
pager0.addEventListener('touchmove', (e) => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false });
addEventListener('contextmenu', (e) => { if (e.target.closest('.box')) e.preventDefault(); });
addEventListener('click', (e) => { if (Date.now() - quiet < 350) { e.stopPropagation(); e.preventDefault(); } }, true);

// a picture for a chat: the phone asks where to. The app gets it as soon as it is made, so Send only has to open the list
const base64 = (png) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(png); });
let given = null;
async function givePng(png) { if (!native?.shareReady || given === png) return; const s = await base64(png); given = native.shareReady(s) ? png : null; }
// (without https an iPhone gives a page no Share button: you hold the picture instead)
function holdPng(src) {
  const d = document.createElement('div'); d.className = 'holdpng'; d.innerHTML = `<p>Hold the picture to save or share it.</p><img src="${src}" alt="Your Wrapped"><button class="btn">Done</button>`;
  $('button', d).onclick = () => d.remove(); document.body.append(d); $('button', d).focus({ preventScroll: true });
}
async function sendPng(png) {
  if (native?.shareReady) { await givePng(png); if (given !== png || !native.shareNow()) { given = null; throw new Error('share'); } return ''; }
  if (native) { if (!native.share(await base64(png))) throw new Error('share'); return ''; }
  const f = new File([png], 'SysPulse Wrapped.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') throw e; } return ''; }
  if (ios) { holdPng(`data:image/png;base64,${await base64(png)}`); return ''; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(png); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); return 'Downloaded';
}
// ---------- the Wrapped (wrap.js, the same as on the PC). The ones you save here stay on this phone; those of the PC are shown too
function openWrap() {
  if (!data?.wrap || Wrapped.isOpen()) return; setEdit(false);
  const mine = () => mem('wraps') || [], all = () => { const l = mine(); return [...l, ...(data.wrap.saved || []).filter((w) => !l.some((x) => x.id === w.id)).map((w) => ({ ...w, pc: true }))]; };
  history.pushState({ wrap: 1 }, '');
  Wrapped.open({ data: { sessions: data.sessions, screen: data.screen, log: data.wrap.log, peaks: data.peaks.top }, saved: all(), themes: CP_APP_COLORS, accents: CP_ACCENTS, unit: data.unit, small: true, onReady: givePng, onCopy: native && !native.share ? null : sendPng, // (an older APK cannot send)
    onSave: (w) => { mem('wraps', [w, ...mine().filter((x) => x.id !== w.id)].slice(0, 20)); return all(); }, onDrop: (id) => { mem('wraps', mine().filter((x) => x.id !== id)); return all(); },
    onClose: () => { if (history.state?.wrap) history.back(); } });
}
addEventListener('popstate', () => { if (Wrapped.isOpen() && !history.state?.wrap) Wrapped.close(); });

// ---------- moving around
const go = (i, smooth = true) => $('#pager').scrollTo({ left: i * innerWidth, behavior: smooth ? 'smooth' : 'instant' });
window.nativeBack = () => { if ($('.c4menu')) { chartMenu(false); return true; } if (!$('#devs').hidden) { devMenu(false); return true; } if (Wrapped.isOpen()) { history.back(); return true; } if (editing) { setEdit(false); return true; } if (!$('#first').hidden) { if (camera || arrived.qr) { act.noScan(); return true; } return false; } if (sheet) { history.back(); return true; } if (page) { go(0); return true; } return false; };
const act = {
  close: () => history.back(), games: () => { allGames = !allGames; paint(); }, apps: () => { allApps = !allApps; paint(); }, weekBack: () => { week++; day = null; paint(); }, weekNext: () => { week = Math.max(0, week - 1); day = null; paint(); },
  edit: () => setEdit(!editing, true), undo, cancel: () => setEdit(false), wrap: openWrap, records: () => { allRecords = !allRecords; paint(); }, bat: () => toast(batWords()),
  scan: () => { devMenu(false); scan(); }, devices: () => devMenu($('#devs').hidden), pcLook: () => { localStorage.removeItem('syspulse:look'); openLook(); paint(true); pushLook(); },
  update, lookNow, changes: openChanges, c4: () => chartMenu(!$('.c4menu')), wAll: () => { const m = myKind(wk); for (const [k] of WIDGETS) wl.kinds[k] = { ...m }; mem('widgets', wl); pushLook(); toast('All your widgets look like this now.'); }, here: async (b) => { b.disabled = true; if (!(await connect(arrived.qr))) b.disabled = false; },
  noScan: () => { stopCamera(); arrived.qr = null; if (Link.ready() && data) { if ($('.page')) { $('#first').hidden = true; applyLook(); } else start(); askLive(); } else welcome(); },
  forget: (b) => { if (b.dataset.sure) { Link.forget(); const next = Link.devices()[0]; if (next) showDevice(next.id); else location.reload(); } else { b.dataset.sure = 1; b.textContent = Link.devices().length > 1 ? 'Press again to remove it' : 'Press again to disconnect'; setTimeout(() => { delete b.dataset.sure; b.innerHTML = forgetWords(); }, 3500); } },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if ($('.c4menu') && !e.target.closest('.c4')) chartMenu(false); if (!$('#devs').hidden && !e.target.closest('#devs > div, #dev')) return devMenu(false); if (!b) return;
  if ('hide' in b.dataset) hideBox(b.closest('.box'));
  else if (b.dataset.dev) showDevice(b.dataset.dev);
  else if ('remove' in b.dataset) { removing = b.dataset.remove || null; openLook(); }
  else if (b.dataset.gone) removeDevice(b.dataset.gone);
  else if (b.dataset.c4) { mem('chart4', b.dataset.c4); chartMenu(false); charts(details[sheet.id]); }
  else if (editing && b.closest('.box')) return; // (while you arrange, a touch on a box opens nothing)
  else if (b.dataset.show) showBox(b.dataset.show);
  else if (b.dataset.viewTo) { if (view !== b.dataset.viewTo) { setEdit(false); view = b.dataset.viewTo; mem('view', view); paint(false, 'home'); $('#p-home').scrollTop = 0; grow($('#p-home')); if (view === 'now') askLive(); } }
  else if (b.dataset.sort) { sort = { ...sort, up: sort.by === b.dataset.sort ? !sort.up : false, by: b.dataset.sort }; mem('sort', sort); glide('sessions', () => paint(false, 'sessions')); }
  else if (b.dataset.games) { sort.games = b.dataset.games === '1'; mem('sort', sort); paint(false, 'sessions'); }
  else if (b.dataset.game) { openGame = openGame === b.dataset.game ? null : b.dataset.game; glide('sessions', () => paint(false, 'sessions')); }
  else if (b.dataset.pin) { if (!native.pin(b.dataset.pin)) toast('This phone adds widgets by itself: hold an empty spot of the home screen, then Widgets, SysPulse.', 'OK', () => $('#toast').classList.remove('on')); }
  else if (b.dataset.every) { native.setEvery(+b.dataset.every); openLook(); }
  else if (b.dataset.act) act[b.dataset.act](b);
  else if (b.dataset.open) openSession(b.dataset.open);
  else if (b.dataset.apps) { appsOf = b.dataset.apps; paint(false, 'screen'); }
  else if (b.dataset.day) { day = b.dataset.day; paint(); }
  else if (b.dataset.tab) { const i = +b.dataset.tab; if (i === page) $$('.page')[i].scrollTo({ top: 0, behavior: 'smooth' }); else go(i); }
  else if (b.dataset.look) { localStorage.setItem('syspulse:look', JSON.stringify({ ...applyLook(), [b.dataset.look]: b.dataset.v })); openLook(); pushLook(); }
  else if (b.dataset.w) { const { w, v } = b.dataset; if (w === 'kind') wk = v; else if (w === 'own') { wl.own = !!v; mem('widgets', wl); } else if (w === 'appsOf') { wl.appsOf = v; mem('widgets', wl); } else setKind({ [w]: v }); openLook(); if (w !== 'kind') pushLook(); }
});
document.addEventListener('change', (e) => { if (e.target.id === 'rate') { mem('rate', e.target.checked); paint(false, 'specs'); } if (e.target.id === 'wa') { $('#wbars').innerHTML = wBars(); pushLook(); } });
document.addEventListener('input', (e) => { if (e.target.id === 'wa') { setKind({ a: +e.target.value }); $('#solid').textContent = e.target.value + '%'; $('#wprev').innerHTML = widgetPreview(); } if (e.target.id === 'find') { find = e.target.value; $('#list').innerHTML = list(); } });
// the settings are not drawn again while a finger is on the slider
document.addEventListener('pointerdown', (e) => { sliding = e.target.id === 'wa'; }); for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { sliding = false; });
let wide = innerWidth;
addEventListener('resize', () => { if (innerWidth === wide) return; wide = innerWidth; go(page, false); paint(true); if (sheet?.id && details[sheet.id]) charts(details[sheet.id]); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { noPress(); drop(); } else { trail = []; if (takeFresh() && $('.page')) { applyLook(); paint(); } askLive(); setTimeout(openLook, 300); updBack(); askGitHub().catch(() => {}); } });
setTimeout(() => askGitHub().catch(() => {}), 4000);
// Back from the switch of Android: go on with the update. Back from its question without an answer: the button returns.
// (Android tells the page only one of the two, focus or visible, and not always the same one)
const updBack = () => {
  if (upd && !updBusy && Date.now() - (mem('upd') || 0) < 6e5 && native.canUpdate()) update();
  if (updAsked) { updAsked = false; setTimeout(() => { if (updBusy && !updAsked) updTell(''); }, 5000); }
};
addEventListener('focus', () => { setTimeout(openLook, 300); updBack(); }); // (back from the question "Add to home screen?")

// ---------- start
const off = () => { const s = $('#splash'); if (s) { s.classList.add('off'); setTimeout(() => s.remove(), 350); } };
let switched = ''; try { switched = sessionStorage.getItem('syspulse:now') || ''; sessionStorage.removeItem('syspulse:now'); } catch {} // (another PC was just chosen: no opening again)
function start() {
  if (joining() || !Link.ready()) return; // (removed on the PC while the app was opening)
  const pager = $('#pager');
  pager.innerHTML = TABS.map(([id, n]) => `<section class="page" id="p-${id}" aria-label="${n}"></section>`).join('');
  $('#nav').innerHTML = '<div class="tab"><span></span></div>' + TABS.map(([id, n], i) => `<button data-tab="${i}">${icon(id)}<span>${n}</span></button>`).join('');
  const tab = $('#nav .tab'), btns = $$('#nav button'), seen = new Set([0]);
  const moved = () => { const x = pager.scrollLeft / innerWidth, i = Math.round(x); tab.style.transform = `translateX(${x * 100}%)`; btns.forEach((b, k) => { b.classList.toggle('on', k === i); if (k === i) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); if (i !== page) { page = i; if (i === 4 && toast.upd) $('#toast').classList.remove('on'); setEdit(false); editBtn(); document.activeElement?.blur?.(); if (!seen.has(i)) { seen.add(i); grow($$('.page')[i]); } } };
  pager.onscroll = moved; moved(); $('#first').hidden = true; devBtn(); paint(true); off();
  if (switched) { toast(switched); switched = ''; pushLook(); }
  try { if (ios && sessionStorage.getItem('syspulse:icon')) { sessionStorage.removeItem('syspulse:icon'); homeSheet(); } } catch {}
}
takeFresh(); applyLook();
if (Link.door && !Link.own && Link.key() && location.hash.length < 5) { Link.own = Link.key(); history.replaceState(null, '', '/#k=' + Link.own); } // (so an icon you make now has the key)
const qr = !native && location.hash.length > 20 ? Link.read(location.href) : null;
if (qr) { history.replaceState(null, '', '/'); setTimeout(() => arrived(qr), 700); }
else if (!Link.ready()) setTimeout(() => joining() || welcome(), native ? 1300 : 700);
else { if (data) setTimeout(start, switched ? 0 : 1150); else setTimeout(() => { if (!data && !joining()) first('<h1>Looking for the PC</h1><p>Keep SysPulse open on the PC and the phone on the same Wi-Fi.</p>' + (native ? '<button class="btn" data-act="scan">Scan a new code</button>' : '') + others()); }, 2500); askLive(); }
setInterval(() => { if (!online || (page === 0 && view === 'now') || Date.now() - asked2 > 19000) askLive(); }, 2000);
native?.started(); if (native) { const u = native.link(); if (u) setTimeout(() => nativeLink(u), 1400); }
