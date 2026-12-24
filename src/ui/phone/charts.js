// Small line charts, drawn as SVG at the exact width of their box.
const Charts = (() => {
  const nice = (span, parts) => { const raw = span / parts, p = 10 ** Math.floor(Math.log10(raw)), n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
  // lines: [{ v: [numbers or null], c: colour }], x: [from, to], xl: value -> text, yl: value -> text
  function line({ lines, x = [0, 1], xs, xl, yl = String, w, h = 170, off = [], lo, hi, pad = 0, dots = [] }) {
    const all = lines.flatMap((l) => l.v).filter((v) => v != null);
    if (!all.length) return '';
    let a = lo ?? Math.min(...all), b = hi ?? Math.max(...all);
    if (b - a < pad) { const m = (a + b) / 2; a = lo ?? m - pad / 2; b = hi ?? m + pad / 2; }
    const st = nice(b - a || 1, 3); a = Math.floor(a / st) * st; b = Math.max(a + st, Math.ceil(b / st) * st);
    const L = 38, R = 6, T = 8, B = xl ? 22 : 6, px = (v) => L + ((v - x[0]) / (x[1] - x[0] || 1)) * (w - L - R), py = (v) => T + (1 - (v - a) / (b - a)) * (h - T - B);
    let s = '';
    for (const o of off) s += `<rect class="off ${o.k}" x="${px(o.a).toFixed(1)}" y="${T}" width="${Math.max(1.5, px(o.b) - px(o.a)).toFixed(1)}" height="${h - T - B}"/>`;
    for (let v = a; v <= b + st / 2; v += st) s += `<line class="${v === a ? 'g0' : 'g'}" x1="${L}" x2="${w - R}" y1="${py(v).toFixed(1)}" y2="${py(v).toFixed(1)}"/><text x="${L - 7}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end">${yl(v)}</text>`;
    if (xl) { const n = w > 420 ? 5 : 4; for (let i = 0; i < n; i++) { const v = x[0] + ((x[1] - x[0]) * i) / (n - 1); s += `<text x="${px(v).toFixed(1)}" y="${h - 4}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${xl(v)}</text>`; } }
    for (const l of lines) {
      let d = '', pen = false;
      l.v.forEach((v, i) => { if (v == null) { pen = false; return; } const X = l.xs || xs, at = X ? X[i] : x[0] + ((i + 0.5) / l.v.length) * (x[1] - x[0]); d += `${pen ? 'L' : 'M'}${px(at).toFixed(1)} ${py(v).toFixed(1)}`; pen = true; });
      s += `<path class="ln" pathLength="1" stroke="${l.c}" d="${d}"/>`;
    }
    for (const dot of dots) s += `<circle cx="${px(dot[0]).toFixed(1)}" cy="${py(dot[1]).toFixed(1)}" r="5.5" fill="${dot[2]}" stroke="var(--card-b)" stroke-width="2.5"/>`;
    return `<svg class="ch" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" data-l="${L}" data-r="${R}" data-t="${T}" data-b="${B}">${s}</svg>`;
  }
  return { line };
})();
