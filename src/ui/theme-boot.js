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
    // left menu style: default "card" = boxes like the rest of the app, the selected one white (?nav=box / box-sel / off for others)
    const nav = new URLSearchParams(location.search).get('nav') || 'card';
    if (nav !== 'off') document.documentElement.dataset.nav = nav;
  } catch {}
})();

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
];
window.cpApplyAccent = function (id) {
  const a = window.CP_ACCENTS.find((x) => x[0] === id) || window.CP_ACCENTS[0];
  const hex = a[2].slice(1);
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ');
  const st = document.documentElement.style;
  st.setProperty('--accent', a[2]);
  st.setProperty('--accent-rgb', rgb);
  st.setProperty('--on-accent', a[3]);
  try { localStorage.setItem('coolpulse:accent', a[0]); } catch {}
};
try {
  const q = new URLSearchParams(location.search).get('accent');
  window.cpApplyAccent(q || localStorage.getItem('coolpulse:accent') || 'ember');
} catch {}
