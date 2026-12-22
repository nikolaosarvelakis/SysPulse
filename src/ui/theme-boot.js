// Picks the app's look before anything is drawn (so the charts get the right colours too).
// ?theme=carbon in the address wins (used for previews); otherwise the look you chose last time.
(function () {
  try {
    // default look = "ember": bigger menu, orange-red, 3D selection, purple / yellow / light-blue charts
    const t = new URLSearchParams(location.search).get('theme') || localStorage.getItem('coolpulse:theme') || 'ember';
    if (t && t !== 'midnight') document.documentElement.dataset.theme = t;
    // background option behind the boxes (data-bg)
    const bg = new URLSearchParams(location.search).get('bg') || localStorage.getItem('coolpulse:bg');
    if (bg) document.documentElement.dataset.bg = bg;
    const layout = new URLSearchParams(location.search).get('layout'); // preview of other layouts
    if (layout) document.documentElement.dataset.layout = layout;
    // box style: default "hyper" = rounded Xiaomi-style boxes (?tiles=flat for the old square ones)
    const tiles = new URLSearchParams(location.search).get('tiles') || localStorage.getItem('coolpulse:tiles') || 'hyper';
    if (tiles) document.documentElement.dataset.tiles = tiles;
    // left menu style: default "tab" = no boxes, the selected one runs into the page (?nav=card / plain / box / box-sel / off for others)
    const nav = new URLSearchParams(location.search).get('nav') || 'tab';
    if (nav !== 'off') document.documentElement.dataset.nav = nav;
  } catch {}
})();

// App color (Setup, colors.css). Saved in settings.appColor, and kept in localStorage too so the right colours show from the first frame.
let accentNow = null;
window.CP_APP_COLORS = [['standard', 'Standard'], ['white', 'White'], ['reverse', 'Reverse'], ['black', 'Black']];
window.cpApplyAppColor = function (id) {
  const on = id !== 'standard' && window.CP_APP_COLORS.some((x) => x[0] === id);
  if (on) document.documentElement.dataset.app = id;
  else delete document.documentElement.dataset.app;
  try { if (on) localStorage.setItem('coolpulse:app', id); else localStorage.removeItem('coolpulse:app'); } catch {}
  if (accentNow) window.cpApplyAccent(accentNow); // (its readable version depends on the background)
};
try { window.cpApplyAppColor(localStorage.getItem('coolpulse:app')); } catch {}

// Font (Setup → Customize): the app, its charts and the overlay. Saved in settings.font, and kept in localStorage too, like the colours.
// [id, name, family, height of its capitals, the small text on its button]. The sizes were drawn for Bahnschrift (0.71): every other font is scaled to look as big.
const CAP = 0.71, BASE_FONT = 'Bahnschrift, "Segoe UI", system-ui, sans-serif';
window.CP_FONTS = [
  ['bahnschrift', 'Bahnschrift', null, CAP, 'Default'],
  ['figtree', 'Figtree', 'Figtree', 0.7, 'Spotify style'],
  ['poppins', 'Poppins', 'Poppins', 0.7, 'Instagram style'],
  ['inter', 'Inter', 'Inter', 0.727, 'Apple style'],
  ['misans', 'MiSans', 'MiSans', 0.74, 'By Xiaomi'],
];
window.cpFont = { id: null, family: BASE_FONT, k: 1 };
window.cpApplyFont = function (id) {
  const f = window.CP_FONTS.find((x) => x[0] === id) || window.CP_FONTS[0];
  if (f[0] === window.cpFont.id) return false;
  window.cpFont = { id: f[0], family: f[2] ? f[2] + ', ' + BASE_FONT : BASE_FONT, k: CAP / f[3] };
  const st = document.documentElement.style;
  st.setProperty('--font', window.cpFont.family);
  st.setProperty('--font-adj', f[2] ? 'cap-height ' + CAP : 'none');
  try { localStorage.setItem('coolpulse:font', f[0]); } catch {}
  return true;
};
// for text drawn on a chart
window.cpCanvasFont = (weight, size) => `${weight} ${Math.round(size * window.cpFont.k * 10) / 10}px ${window.cpFont.family}`;
// the font's files are read (a chart drawn before that would use another font)
window.cpFontReady = () => Promise.race([Promise.all([400, 600, 700].map((w) => document.fonts.load(window.cpCanvasFont(w, 12)).catch(() => 0))), new Promise((r) => setTimeout(r, 600))]);
try { window.cpApplyFont(new URLSearchParams(location.search).get('font') || localStorage.getItem('coolpulse:font')); } catch {}

// Accent colour (switches, sliders, buttons… — not the left menu). Chosen in Setup, saved in settings.accent,
// and kept in localStorage too so the right colour shows from the first frame.
// [id, name, colour, text colour on top of it]
window.CP_ACCENTS = [
  ['ember', 'Orange-red', '#ff5a1f', '#fff'],
  ['orange', 'Orange', '#ff8c1a', '#1a1206'],
  ['red', 'Red', '#e53945', '#fff'],
  ['yellow', 'Yellow', '#f2c230', '#1a1606'],
  ['green', 'Green', '#2fbf6a', '#04140a'],
  ['purple', 'Purple', '#9566ff', '#fff'],
  ['sky', 'Light blue', '#4cb8f0', '#051420'],
  ['white', 'White', '#ededed', '#141416'],
  ['grey', 'Grey', '#8b8f98', '#101114'],
  ['black', 'Black', '#000000', '#fff'],
];
// How different two colours look: 1 = the same, 21 = black on white
const lum = (c) => c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// --accent-fill = exactly the colour you chose (buttons, switches). --accent = the same for text, lines and sliders,
// made darker / lighter only when it would hardly show on the boxes (e.g. white on White, black on Standard).
window.cpApplyAccent = function (id) {
  const a = window.CP_ACCENTS.find((x) => x[0] === id) || window.CP_ACCENTS[0];
  accentNow = a[0];
  const hex = a[2].slice(1);
  const fill = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = document.documentElement.dataset.app === 'white';
  const box = light ? [255, 255, 255] : [48, 49, 53], to = light ? 0 : 255;
  let ink = fill;
  if (contrast(fill, box) < 2.5) for (let k = 1; k <= 20 && contrast(ink, box) < 4.5; k++) ink = fill.map((v) => Math.round(v + (to - v) * k / 20));
  const st = document.documentElement.style;
  st.setProperty('--accent', `rgb(${ink.join(', ')})`);
  st.setProperty('--accent-rgb', ink.join(', '));
  st.setProperty('--accent-fill', a[2]);
  st.setProperty('--accent-edge', contrast(fill, box) < 1.8 ? `rgba(${ink.join(', ')}, 0.75)` : 'transparent');
  st.setProperty('--on-accent', a[3]);
  document.documentElement.dataset.accentId = a[0]; // (the sliders look at it, see colors.css)
  try { localStorage.setItem('coolpulse:accent', a[0]); } catch {}
};
try {
  const q = new URLSearchParams(location.search).get('accent');
  window.cpApplyAccent(q || localStorage.getItem('coolpulse:accent') || 'ember');
} catch {}
