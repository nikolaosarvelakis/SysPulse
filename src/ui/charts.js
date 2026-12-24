// Small wrapper around Chart.js so every chart looks the same.
(function () {
  const css = getComputedStyle(document.documentElement);
  const v = (n) => css.getPropertyValue(n).trim();
  const C = { s: [] };
  // reads the colours of the app again (also after you change the App color)
  function recolor() {
    for (let i = 0; i < 8; i++) C.s[i] = v(`--s${i + 1}`);
    Object.assign(C, { ink: v('--ink'), ink2: v('--ink-2'), muted: v('--muted'), grid: v('--grid'), axis: v('--axis'), surface: document.documentElement.dataset.glass ? v('--solid') : v('--surface'), pop: v('--pop'), w: v('--w') });
    Chart.defaults.color = C.muted;
    Chart.defaults.font.family = window.cpFont.family; // (Setup → Customize → Font)
    Chart.defaults.font.size = Math.round(11 * window.cpFont.k * 10) / 10;
  }
  recolor();
  Chart.defaults.animation = false;

  function fmtDur(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }
  function fmtClock(ms) {
    return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  // Vertical line that follows the mouse (crosshair)
  const crosshair = {
    id: 'crosshair',
    afterDatasetsDraw(chart) {
      const a = chart.tooltip && chart.tooltip.getActiveElements();
      if (!a || !a.length || chart.config.type === 'scatter') return;
      const x = a[0].element.x;
      const { top, bottom } = chart.chartArea;
      const ctx = chart.ctx;
      ctx.save();
      ctx.strokeStyle = `rgba(${C.w}, 0.35)`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke();
      ctx.restore();
    },
  };

  /**
   * opts: { series: [{label, color, dash}], unit, min, max, xMode: 'clock' | 'duration', type: 'line'|'scatter', xUnit }
   */
  function make(canvas, opts) {
    const isScatter = opts.type === 'scatter';
    const T = window.cpTemp, degY = !!T && T.f() && /^\s?°/.test(opts.unit || ''), degX = !!T && T.f() && /°/.test(opts.xUnit || '');
    const cv = (v) => (v == null ? v : T.v(v));
    if (degY) opts = { ...opts, min: cv(opts.min), max: cv(opts.max), suggestedMin: cv(opts.suggestedMin), suggestedMax: cv(opts.suggestedMax) };
    if (degX) opts = { ...opts, xMin: cv(opts.xMin), xMax: cv(opts.xMax) };
    // °F: every new list of points is changed once, just before it is drawn
    const toF = { id: 'toF', beforeUpdate: (ch) => ch.data.datasets.forEach((ds) => {
      if (ds.data === ds.$f) return;
      ds.data = ds.data.map((p) => ({ ...p, x: degX ? cv(p.x) : p.x, y: degY ? cv(p.y) : p.y }));
      ds.$f = ds.data;
    }) };
    const datasets = opts.series.map((s) => ({
      label: s.label,
      data: [],
      borderColor: s.color,
      backgroundColor: s.fill ? s.color + '22' : s.color,
      fill: !!s.fill,
      borderWidth: 2,
      borderDash: s.dash ? [5, 4] : undefined,
      pointRadius: isScatter ? 4 : 0,
      pointHoverRadius: isScatter ? 6 : 4,
      pointBorderColor: C.surface,
      pointBorderWidth: isScatter ? 2 : 0,
      pointHitRadius: 8,
      showLine: true,
      tension: isScatter ? 0.25 : 0.15,
      spanGaps: false,
      parsing: false,
      normalized: true,
    }));
    const xTick = (val) =>
      opts.xMode === 'clock' ? fmtClock(val) : opts.xMode === 'duration' ? fmtDur(val) : `${val}${opts.xUnit || ''}`;
    const chart = new Chart(canvas, {
      type: isScatter ? 'scatter' : 'line',
      data: { datasets },
      plugins: [crosshair, ...(degX || degY ? [toF] : []), ...(opts.plugins || [])],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: isScatter ? { mode: 'nearest', intersect: false } : { mode: 'index', intersect: false, axis: 'x' },
        layout: { padding: { top: 4, right: 6 } },
        scales: {
          x: {
            type: 'linear',
            min: opts.xMin, max: opts.xMax,
            grid: { display: false },
            border: { color: C.axis },
            // live charts: no clock times under the chart
            ticks: { display: opts.xMode !== 'clock', maxTicksLimit: 7, callback: xTick, maxRotation: 0, color: C.muted },
            title: opts.xTitle ? { display: true, text: opts.xTitle, color: C.muted } : undefined,
          },
          y: {
            min: opts.min, max: opts.max, suggestedMin: opts.suggestedMin, suggestedMax: opts.suggestedMax,
            grid: { color: C.grid, drawTicks: false },
            border: { display: false },
            ticks: { maxTicksLimit: 6, padding: 8, color: C.muted, callback: (val) => `${val}${opts.unit || ''}` },
          },
        },
        plugins: {
          legend: { display: false },
          decimation: { enabled: !isScatter, algorithm: 'lttb', samples: 900 },
          tooltip: {
            backgroundColor: C.pop, borderColor: `rgba(${C.w}, 0.12)`, borderWidth: 1,
            titleColor: C.ink, bodyColor: C.ink2, padding: 10, boxWidth: 10, boxHeight: 3, usePointStyle: false,
            callbacks: {
              title: (items) =>
                !items.length || opts.xMode === 'clock' ? '' : isScatter ? `${items[0].parsed.x}${opts.xUnit || ''}` : xTick(items[0].parsed.x),
              label: (it) => ` ${it.dataset.label}: ${it.parsed.y == null ? '--' : Math.round(it.parsed.y * 10) / 10}${opts.unit || ''}`,
            },
          },
        },
      },
    });
    return chart;
  }

  // Sets the data of every series. rows = array, getX(row), getters = [row => y]
  function setData(chart, rows, getX, getters) {
    chart.data.datasets.forEach((ds, i) => {
      ds.data = rows.map((r) => ({ x: getX(r), y: getters[i](r) ?? null }));
    });
    chart.update('none');
  }

  function legend(series) {
    if (series.length < 2) return '';
    return `<div class="legend">${series
      .map((s) => `<span><i class="${s.dash ? 'dash' : ''}" style="background:${s.color};color:${s.color}"></i>${s.label}</span>`)
      .join('')}</div>`;
  }

  window.Charts = { make, setData, legend, colors: C, recolor, fmtDur, fmtClock };
})();
