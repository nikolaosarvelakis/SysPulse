// What limits the FPS — the smarter part, used for every second (live) and to fix older sessions.
//
// fps.js already says, from PresentMon, how busy the GPU and the CPU were in each frame:
//   'gpu'   = the graphics card is the limit (normal, healthy)
//   'cpu'   = the processor is the limit
//   'limit' = neither is maxed (something else holds the FPS)
// Here that is checked against what we KNOW about the game and the screen:
//   1. The FPS sits at a limit — the game's own FPS limit, or V-Sync at the screen's Hz →
//      'limit'. (Some games, e.g. Rocket League, wait for V-Sync inside their own loop, and
//      PresentMon then counts that waiting as "CPU busy" — it isn't the processor.)
//   2. The processor is the limit, but at more FPS than the screen can show (85% of its Hz or more) →
//      'fast': no real loss, it doesn't count as a CPU bottleneck.

const AT_LIMIT = 0.9; // FPS within 10% of the limit = at the limit
const AT_LIMIT_GPU = 0.97; // …but when the graphics card is maxed, only within 3%
const FAST = 0.85; // CPU-bound at 85% of the screen's Hz or more = faster than the screen, fine

// The game's own FPS limit from its settings file ("Frame rate limit: 240 FPS"), or null (off / unknown)
function capFromItems(items) {
  const v = (items || []).find((x) => x.k === 'Frame rate limit')?.v;
  const n = v && !/off|unlimited|uncapped/i.test(v) ? parseInt(v, 10) : NaN;
  return n > 20 ? n : null;
}
// V-Sync from what PresentMon measured, or else from the game's settings file
function vsyncFrom(present, items, measured) {
  if (present && present.sync != null && present.sync !== '') return Number(present.sync) > 0;
  const m = (measured || []).find((x) => x.k === 'V-Sync (measured)')?.v || (items || []).find((x) => x.k === 'V-Sync')?.v;
  return m ? /^on/i.test(m) : false;
}

// ctx = { hz, vsync, cap } → { bound, why }
function refine(bound, fps, ctx) {
  if (!bound || !(fps > 0)) return { bound, why: null };
  const limits = [ctx.cap, ctx.vsync ? ctx.hz : null].filter((x) => x > 0);
  const at = limits.length ? Math.min(...limits) : null;
  // (the graphics card maxed out a bit under the limit is still the card holding the FPS: then only right AT the limit counts)
  if (at && fps >= at * (bound === 'gpu' ? AT_LIMIT_GPU : AT_LIMIT)) return { bound: 'limit', why: ctx.cap && at === ctx.cap ? `FPS limit ${at}` : `V-Sync ${ctx.hz} Hz` };
  if (bound === 'cpu' && ctx.hz && fps >= ctx.hz * FAST) return { bound: 'fast', why: `faster than your ${ctx.hz} Hz screen` };
  return { bound, why: null };
}

const median = (v) => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

// Share of the game seconds per kind (+ the most common reason for 'limit' / 'fast'), and for the Bottleneck page:
//   gpuMs    — how long the graphics card worked on each frame (median). Reliable in every second, also at a limit.
//   cpuFps   — the FPS where the PROCESSOR was the limit (median of those seconds), only if there were 20+ of them.
//              (The processor's own "busy" number can't be used on its own: in many games it also contains
//               its waiting for the graphics card or for V-Sync.)
//   limitFps — the FPS of the seconds at a limit (the game's FPS limit / V-Sync), if any
function share(rows, whyOf) {
  const b = rows.filter((r) => r.bn);
  if (b.length < 5) return null;
  const pc = (k) => Math.round((b.filter((r) => r.bn === k).length / b.length) * 100);
  const avg = (k) => { const v = b.map((r) => r[k]).filter((x) => x != null); return v.length ? Math.round(v.reduce((a, c) => a + c, 0) / v.length) : null; };
  const gpuMs = median(b.filter((r) => r.gb != null && r.ft > 0).map((r) => (r.gb * r.ft) / 100));
  const cpuRows = b.filter((r) => (r.bn === 'cpu' || r.bn === 'fast') && r.fps > 0);
  const limRows = b.filter((r) => r.bn === 'limit' && r.fps > 0);
  return { gpu: pc('gpu'), cpu: pc('cpu'), limit: pc('limit'), fast: pc('fast'), gpuBusy: avg('gb'), cpuBusy: avg('cb'), seconds: b.length, why: whyOf || null,
    gpuMs: gpuMs != null ? Math.round(gpuMs * 100) / 100 : null, cpuFps: cpuRows.length >= 20 ? Math.round(median(cpuRows.map((r) => r.fps))) : null,
    limitFps: limRows.length >= 20 ? Math.round(median(limRows.map((r) => r.fps))) : null, v: 3 };
}

// An older session (before these rules): work its seconds out again with what the session saved about
// each game (FPS limit, V-Sync) and the screen's Hz now. Returns true when something changed.
function fixSession(s, hz) {
  if (!s || !Array.isArray(s.samples) || !s.summary?.bottleneck || s.summary.bottleneck.v >= 3) return false;
  const oldWhy = s.summary.bottleneck.why || null; // (sessions fixed before keep their reason)
  const ctxOf = {};
  const whys = {};
  for (const r of s.samples) {
    if (!r.bn || r.bn === 'limit') continue;
    const g = s.games?.[r.app] || {};
    const ctx = ctxOf[r.app] || (ctxOf[r.app] = { hz, cap: capFromItems(g.items), vsync: vsyncFrom(null, g.items, g.measured) });
    const x = refine(r.bn, r.fps, ctx);
    r.bn = x.bound;
    if (x.why) whys[x.why] = (whys[x.why] || 0) + 1;
  }
  const why = Object.keys(whys).sort((a, b) => whys[b] - whys[a])[0] || oldWhy;
  s.summary.bottleneck = share(s.samples, why) || s.summary.bottleneck;
  s.summary.bottleneck.v = 3;
  return true;
}

module.exports = { refine, share, capFromItems, vsyncFrom, fixSession };
