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
window.CP_APP_COLORS = [['standard', 'Standard'], ['white', 'White'], ['reverse', 'Reverse'], ['black', 'Black'], ['glass', 'Glass'], ['darkglass', 'Dark glass']];
window.cpAppColor = 'standard'; // the one that is on
window.cpApplyAppColor = function (id) {
  const on = id !== 'standard' && window.CP_APP_COLORS.some((x) => x[0] === id);
  const root = document.documentElement.dataset, glass = on && /glass$/.test(id);
  window.cpAppColor = on ? id : 'standard';
  // the two glass ones are Black with see-through boxes (data-glass). Behind them: the blur of Windows 11 (data-glass-win), or one of our own.
  // The small overlay panel over a game stays plain black.
  if (on) root.app = glass ? 'black' : id; else delete root.app;
  if (glass && !new URLSearchParams(location.search).get('panel')) root.glass = id; else delete root.glass;
  if (root.glass && window.cp?.winGlass) root.glassWin = ''; else delete root.glassWin;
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
// The bars of a widget: does colour c show on its background? (black on black or on dark grey does not, nor red on orange-red)
// a = how solid the background is. Under 40 you mostly see the wallpaper: then what counts is that the bars are not of the other kind than the text.
const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const tint = (c) => { // (OKLab without its lightness: how far apart two hues are)
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
};
const barBase = (bg, a, ink) => rgbOf(a >= 40 ? bg : lum(rgbOf(ink)) > 0.4 ? '#17191d' : '#f5f4f1');
window.cpBarShows = (bg, a, ink, c) => { const x = barBase(bg, a, ink), y = rgbOf(c), p = tint(x), q = tint(y); return contrast(x, y) >= 1.8 || Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.1; };
// the first one that shows, or else white or black
window.cpBar = (bg, a, ink, ...want) => want.find((c) => c && window.cpBarShows(bg, a, ink, c)) || (contrast(barBase(bg, a, ink), [237, 237, 237]) > contrast(barBase(bg, a, ink), [0, 0, 0]) ? '#ededed' : '#000000');

// Glass over a light wallpaper: made paler by the rule above, orange-red, red and purple would all end up as the same pink.
// So there each has its own pair, picked by eye: [lines, borders and icons, text]
const ON_GLASS = {
  ember: ['#ff7a3d', '#ffa262'], orange: ['#ffa033', '#ffbd5c'], red: ['#ff5f6d', '#ff95a3'], yellow: ['#ffd23d', '#ffdf70'], green: ['#46d985', '#74eba8'],
  purple: ['#ab86ff', '#cbb6ff'], sky: ['#5cc8ff', '#96daff'], grey: ['#b4b8c1', '#d6d9df'], black: ['#cdd0d6', '#e4e6ea'],
};
window.cpApplyAccent = function (id) {
  const a = window.CP_ACCENTS.find((x) => x[0] === id) || window.CP_ACCENTS[0];
  accentNow = a[0];
  const hex = a[2].slice(1);
  const fill = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const light = document.documentElement.dataset.app === 'white';
  const clear = document.documentElement.dataset.glass === 'glass' && 'glassWin' in document.documentElement.dataset; // (a light wallpaper may shine through)
  const box = light ? [255, 255, 255] : clear ? [84, 100, 118] : [48, 49, 53], to = light ? 0 : 255;
  let ink = fill;
  if (contrast(fill, box) < 2.5) for (let k = 1; k <= 20 && contrast(ink, box) < 4.5; k++) ink = fill.map((v) => Math.round(v + (to - v) * k / 20));
  const own = clear && ON_GLASS[a[0]];
  if (own) ink = [1, 3, 5].map((i) => parseInt(own[0].slice(i, i + 2), 16));
  const st = document.documentElement.style;
  if (own) st.setProperty('--accent-ink', own[1]); else st.removeProperty('--accent-ink');
  st.setProperty('--accent', `rgb(${ink.join(', ')})`);
  st.setProperty('--accent-rgb', ink.join(', '));
  st.setProperty('--accent-fill', a[2]);
  st.setProperty('--accent-edge', contrast(fill, box) < 1.8 ? `rgba(${ink.join(', ')}, 0.75)` : 'transparent');
  st.setProperty('--on-accent', a[3]);
  // the light behind the glass: this colour, never brighter than the purple one (white text stands on it); grey for the black one
  const l = lum(fill), glow = l < 0.02 ? [130, 130, 136] : fill.map((v) => Math.round(v * Math.min(1, (0.2 / l) ** 0.45)));
  st.setProperty('--glow', glow.join(', '));
  document.documentElement.dataset.accentId = a[0]; // (the sliders look at it, see colors.css)
  try { localStorage.setItem('coolpulse:accent', a[0]); } catch {}
};
try {
  const q = new URLSearchParams(location.search).get('accent');
  window.cpApplyAccent(q || localStorage.getItem('coolpulse:accent') || 'ember');
} catch {}
