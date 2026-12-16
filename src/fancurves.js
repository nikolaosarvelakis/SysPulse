// Remembers, for every fan, the average duty % the BIOS / GPU sets at each temperature (2 °C steps).
// It keeps learning across app restarts, so the "fan curve" chart gets more complete over time.
const fs = require('fs');
const path = require('path');

class FanCurves {
  constructor(dir) {
    this.file = path.join(dir, 'fancurves.json');
    try {
      this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      this.data = {}; // key -> { "48": [sum, count], ... }
    }
    this.lastSave = Date.now();
  }

  add(sample) {
    const put = (fan, temp) => {
      if (fan.pct == null || temp == null) return;
      const bin = String(Math.round(temp / 2) * 2);
      const d = (this.data[fan.key] = this.data[fan.key] || {});
      const b = (d[bin] = d[bin] || [0, 0]);
      b[0] += fan.pct;
      b[1] += 1;
    };
    for (const f of sample.board.fans) put(f, sample.cpu.temp);
    for (const f of sample.gpu.fans) put(f, sample.gpu.temp);
    if (sample.t - this.lastSave > 60000) this.save();
  }

  // key -> [{ temp, pct, n }]
  // Motherboard fans: a BIOS curve never goes down as it gets hotter. But the BIOS changes the speed only every
  // few seconds, so at short hot moments the fan hasn't caught up yet and the average there comes out lower.
  // So each point is at least as high as the one before it (only points seen for 20+ seconds raise that floor).
  // Graphics card fans are left as they are: their "0 RPM mode" really does start and stop at different temperatures.
  points() {
    const out = {};
    for (const key in this.data) {
      let floor = 0;
      const gpu = key.startsWith('/gpu');
      out[key] = Object.keys(this.data[key])
        .map(Number)
        .sort((a, b) => a - b)
        .map((t) => {
          const [sum, n] = this.data[key][t];
          let pct = Math.round(sum / n);
          if (!gpu) {
            pct = Math.max(pct, floor);
            if (n >= 20) floor = pct;
          }
          return { temp: t, pct, n };
        });
    }
    return out;
  }

  save() {
    this.lastSave = Date.now();
    try {
      fs.writeFileSync(this.file, JSON.stringify(this.data));
    } catch {}
  }
}

module.exports = { FanCurves };
