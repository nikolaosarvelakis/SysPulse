// Min, max and average of the last hour (Temperatures, FPS and Fans pages). The live history has every second but only
// 10 minutes of it; an hour of whole samples would be too heavy, so each minute keeps just min / max / sum / count.
const MIN = 60000, KEEP = 60;

class HourStats {
  constructor() { this.minutes = []; } // [{ m: minute number, v: { key: [min, max, sum, count] } }], oldest first

  // values = { key: number }: anything that isn't a real number is left out
  add(t, values) {
    const m = Math.floor(t / MIN);
    let cur = this.minutes[this.minutes.length - 1];
    if (cur && m < cur.m) { this.minutes = []; cur = null; } // (the PC's clock went back)
    if (!cur || cur.m !== m) this.minutes.push((cur = { m, v: {} }));
    while (this.minutes[0].m <= m - KEEP) this.minutes.shift();
    for (const k in values) {
      const x = values[k];
      if (typeof x !== 'number' || !Number.isFinite(x)) continue;
      const a = cur.v[k];
      if (!a) cur.v[k] = [x, x, x, 1];
      else { if (x < a[0]) a[0] = x; if (x > a[1]) a[1] = x; a[2] += x; a[3] += 1; }
    }
  }

  // { key: [min, max, average] }
  get() {
    const all = {};
    for (const { v } of this.minutes) for (const k in v) {
      const [lo, hi, sum, n] = v[k], a = all[k];
      if (!a) all[k] = [lo, hi, sum, n];
      else { if (lo < a[0]) a[0] = lo; if (hi > a[1]) a[1] = hi; a[2] += sum; a[3] += n; }
    }
    for (const k in all) all[k] = [all[k][0], all[k][1], all[k][2] / all[k][3]];
    return all;
  }
}

// what is kept from one sample
function valuesOf(s) {
  const out = { cpu: s.cpu?.temp, gpu: s.gpu?.temp, hot: s.gpu?.hotspot, mem: s.gpu?.memTemp, ram: s.ram?.temp, fps: s.fps?.fps };
  for (const t of s.board?.temps || []) out['mb:' + t.name] = t.v;
  for (const f of [...(s.board?.fans || []), ...(s.gpu?.fans || [])]) out['fan:' + f.key] = f.rpm;
  return out;
}

module.exports = { HourStats, valuesOf };
