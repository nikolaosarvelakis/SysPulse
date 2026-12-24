// The desktop widget (Setup → Desktop widget): what it shows and its colours. Used by widget.html and by the preview in Setup.
(() => {
  const KINDS = [['screen', 'Screen time'], ['apps', 'Apps and games'], ['cpu', 'CPU'], ['gpu', 'GPU']];
  const DEF = { on: false, show: ['screen', 'cpu', 'gpu'], dir: 'row', size: 1, apps: 'day', small: {}, together: false, own: false, bg: '#303135', a: 100, text: 'auto', accent: null };
  const BACKS = [['Dark grey', '#303135'], ['Black', '#000000'], ['Night blue', '#16233f'], ['Light grey', '#dfe2e7'], ['White', '#ffffff'], ['Orange-red', '#ff5a1f'], ['Yellow', '#f2c230'], ['Green', '#2fbf6a'], ['Light blue', '#4cb8f0'], ['Purple', '#9566ff']];
  const conf = (s) => { const c = { ...DEF, ...(s?.deskWidget || {}) }; c.show = [...new Set(c.show || [])].filter((k) => KINDS.some((x) => x[0] === k)); c.small ||= {}; return c; };

  const light = (h) => { const f = (i) => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(1) + 0.7152 * f(3) + 0.0722 * f(5); };
  const apart = (x, y) => { const [p, q] = [light(x), light(y)].sort((m, n) => n - m); return (p + 0.05) / (q + 0.05); };
  // the colours: those of the app (App color + Accent colour), or your own
  function look(c, s) {
    const accent = (window.CP_ACCENTS.find((x) => x[0] === (s?.accent || 'ember')) || window.CP_ACCENTS[0])[2];
    const own = c.own ? c : { bg: { white: '#ffffff', black: '#000000', reverse: '#1b1c20', glass: '#101114', darkglass: '#000000' }[s?.appColor] || '#303135', a: { glass: 60, darkglass: 80 }[s?.appColor] || 100, text: 'auto', accent };
    const bar = own.accent || accent, ink = own.text === 'light' || (own.text === 'auto' && (own.a < 40 || apart(own.bg, '#ffffff') > apart(own.bg, '#17191d'))) ? '#f5f4f1' : '#17191d';
    return { bg: own.bg, a: own.a, ink, accent: window.cpBar(own.bg, own.a, ink, bar, accent) }; // (a bar in the colour of its background would not be seen)
  }

  const hm = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
  const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // d = { day, week: [7 minutes], avg, apps: { day / week: [[name, minutes, 1 = a game]] }, cpu / gpu: { avg, lo, hi } | null }
  function html(c, d, s) {
    const l = look(c, s), last = d ? new Date(d.day + 'T12:00').getDay() : 0, most = Math.max(1, ...(d?.week || [0]));
    const box = (k) => {
      if (k === 'screen') return `<div class="dw-l">Screen today</div><div class="dw-v">${d ? hm(d.week[6]) : '--'}</div><div class="dw-s">${d?.avg ? `7 day average ${hm(d.avg)}` : '&nbsp;'}</div>
        ${c.small.screen ? '' : `<div class="dw-bars">${(d?.week || Array(7).fill(0)).map((m, i) => `<span title="${hm(m)}"><i class="${i === 6 ? 'on' : ''}" style="height:${m ? Math.max(6, (m / most) * 100) : 3}%"></i><em>${DAYS[(last + i + 1) % 7][0]}</em></span>`).join('')}</div>`}`;
      if (k === 'apps') {
        const a = (d?.apps?.[c.apps === 'week' ? 'week' : 'day'] || []).slice(0, c.small.apps ? 2 : 4);
        return `<div class="dw-l">${c.apps === 'week' ? 'Apps this week' : 'Apps today'}</div>${a.length ? `<div class="dw-apps">${a.map(([n, m, g]) => `<div title="${esc(n)}, ${hm(m)}"><p><span>${esc(n)}</span><b>${hm(m)}</b></p><u><i class="${g ? 'on' : ''}" style="width:${(m / a[0][1]) * 100}%"></i></u></div>`).join('')}</div>` : '<div class="dw-s">Nothing counted yet</div>'}`;
      }
      const t = d?.[k];
      return `<div class="dw-l">${k.toUpperCase()} average</div><div class="dw-v">${t ? t.avg + '°' : '--'}</div><div class="dw-s">${t ? `Min ${t.lo}°<span></span>Max ${t.hi}°` : 'Not measured yet'}</div>
        ${c.small[k] ? '' : `<div class="dw-line"><i style="width:${t && t.hi > t.lo ? ((t.avg - t.lo) / (t.hi - t.lo)) * 100 : 50}%"></i></div>`}`;
    };
    return `<div class="dw ${c.dir === 'col' ? 'col' : ''}" style="--dbg:${l.bg};--da:${l.a / 100};--dink:${l.ink};--dacc:${l.accent};--dz:${c.size || 1}">${c.show.map((k) => `<div class="dw-box ${k}${c.small[k] ? ' sm' : ''}">${box(k)}</div>`).join('')}</div>`;
  }
  window.DeskWidget = { KINDS, BACKS, conf, look, html, hm };
})();
