// "Rate my parts": each part compared with the REST of this PC (not with the best you can buy). For the Specs page of the PC and of the phone.
//   Processor vs graphics card: what each can do in games (parts list, hwdb.js) at your main screen's resolution.
//   Memory: size, two sticks or one, running at its rated speed. Storage: NVMe / SATA SSD / hard disk only.
//   Screen: its Hz next to the FPS this PC can make. Green = fits the rest, yellow = a bit behind, red = holds the rest back.
(function () {
  const HWDB = typeof module === 'undefined' ? window.HWDB : require('./hwdb');
  const igpu = (n) => /intel.*(uhd|iris|graphics)|radeon\(tm\) graphics$|radeon graphics$/i.test(n || '') && !/arc a\d|arc b\d/i.test(n || '');
  // sp = the parts (specs.js); -> { cpu, gpu, board, ram, drives, screen }, each { lvl: 'good' | 'mid' | 'bad', why }, only those it can tell
  function rate(sp, laptop) {
    const R = {}, c = sp.cpu || {}, b = sp.board || {}, ram = sp.ram || {}, mods = ram.modules || [];
    const realGpus = (sp.gpus || []).filter((g) => !igpu(g.name));
    const gMain = realGpus[0] || (sp.gpus || [])[0];
    const hc = HWDB?.cpu(c.name), hg = HWDB?.gpu(gMain?.name);
    const mainScr = (sp.displays || []).find((d) => d.primary) || (sp.displays || [])[0] || {};
    const px = mainScr.width && mainScr.height ? mainScr.width * mainScr.height : 2560 * 1440;
    const resTxt = mainScr.width ? `${mainScr.width} x ${mainScr.height}` : '1440p';
    const gAt = hg ? hg.fps / Math.pow(px / (2560 * 1440), 0.85) : null; // the card at your screen's resolution
    const worst = (...xs) => xs.filter(Boolean).sort((a, b) => ['bad', 'mid', 'good'].indexOf(a.lvl) - ['bad', 'mid', 'good'].indexOf(b.lvl))[0];
    if (hc && gAt) {
      const r = hc.fps / gAt;
      R.cpu = r >= 0.85 ? { lvl: 'good', why: `Keeps up with your graphics card at ${resTxt}.` }
        : r >= 0.65 ? { lvl: 'mid', why: `A bit slower than your graphics card at ${resTxt} — it holds it back in processor-heavy games.` }
        : { lvl: 'bad', why: `Much slower than your graphics card at ${resTxt} — the card often waits for it.` };
      const r2 = gAt / hc.fps;
      R.gpu = r2 >= 0.65 ? { lvl: 'good', why: `Fits your processor at ${resTxt}${r2 < 0.85 ? ' (the card is the limit — that is normal)' : ''}.` }
        : r2 >= 0.45 ? { lvl: 'mid', why: `Slower than your processor could use at ${resTxt}.` }
        : { lvl: 'bad', why: `Much slower than your processor at ${resTxt} — the card holds the PC back.` };
    } else {
      if (!hc && c.name) R.cpu = null;
    }
    const vram = gMain?.vramGB ? Math.round(gMain.vramGB) : null;
    if (vram && R.gpu !== undefined) {
      const v = vram < 8 ? { lvl: 'bad', why: `${vram} GB of video memory is too little for today's games.` } : vram < 10 && px >= 2560 * 1440 ? { lvl: 'mid', why: `${vram} GB of video memory can run short at ${resTxt} in new games (lower the textures).` } : null;
      R.gpu = worst(R.gpu, v) || R.gpu;
    }
    // motherboard (desktops): its chipset — read from the model name, e.g. "MPG X570 GAMING PRO" → X570 — decides
    // the graphics card slot's speed (PCIe 3.0 / 4.0 / 5.0) and roughly how strong its power delivery is
    const chip = (/\b([ABXHZ]\d{3}E?)\b/i.exec(b.model || '') || [])[1]?.toUpperCase();
    const CHIPS = {
      A320: [3, 'basic'], A520: [3, 'basic'], B350: [3, 'mid'], B450: [3, 'mid'], X370: [3, 'high'], X470: [3, 'high'], B550: [4, 'mid'], X570: [4, 'high'],
      A620: [4, 'basic'], B650: [4, 'mid'], B650E: [5, 'mid'], X670: [4, 'high'], X670E: [5, 'high'], B840: [4, 'basic'], B850: [4, 'mid'], X870: [5, 'high'], X870E: [5, 'high'],
      H310: [3, 'basic'], B360: [3, 'mid'], B365: [3, 'mid'], H370: [3, 'mid'], Z370: [3, 'high'], Z390: [3, 'high'], H410: [3, 'basic'], B460: [3, 'mid'], H470: [3, 'mid'], Z490: [3, 'high'],
      H510: [3, 'basic'], B560: [4, 'mid'], H570: [4, 'mid'], Z590: [4, 'high'], H610: [4, 'basic'], B660: [4, 'mid'], H670: [5, 'mid'], Z690: [5, 'high'],
      B760: [4, 'mid'], H770: [5, 'mid'], Z790: [5, 'high'], H810: [4, 'basic'], B860: [5, 'mid'], Z890: [5, 'high'],
    };
    const ci = chip && CHIPS[chip];
    if (ci && !laptop) {
      const [pcie, tier] = ci;
      const gname = gMain?.name || '';
      const lanes = /6500|6400/i.test(gname) ? 4 : /4060|5060|6600|6650|7600|9060|B580|B570|A580|3050/i.test(gname) ? 8 : 16;
      const highCpu = (hc && hc.fps >= 140) || /ryzen 9|core\(tm\) i9|ultra 9/i.test(c.name || '');
      const oldSocket = /AM4|LGA1200|LGA1151/i.test(c.socket || hc?.socket || '');
      const checks = [
        lanes === 4 && pcie === 3 ? { lvl: 'bad', why: `Your graphics card uses only 4 PCIe lanes: in this ${chip} board's PCIe 3.0 slot it loses a lot of speed.` } : null,
        lanes === 8 && pcie === 3 ? { lvl: 'mid', why: `Your graphics card uses 8 PCIe lanes: in this ${chip} board's PCIe 3.0 slot it loses a few % FPS.` } : null,
        tier === 'basic' && highCpu ? { lvl: 'mid', why: `${chip} is a basic board: its power delivery can hold back a high-end processor under long, heavy load.` } : null,
      ];
      R.board = worst(...checks) || { lvl: 'good', why: `${chip} board (PCIe ${pcie}.0) — fits this processor and graphics card.${oldSocket ? ' No newer processors fit its socket, so a big processor upgrade would need a new board too.' : ''}` };
    }
    // memory
    const strong = (hc && hc.fps >= 110) || (gAt && gAt >= 90);
    const tot = ram.totalGB || 0, m0 = mods[0] || {};
    const memIssues = [
      tot && tot < 16 ? { lvl: 'bad', why: `${Math.round(tot)} GB is too little for today's games — 16 GB at least, 32 GB is better.` } : null,
      tot && tot >= 16 && tot < 32 && strong ? { lvl: 'mid', why: `16 GB is enough for most games; for a PC this fast, some new games run better with 32 GB.` } : null,
      mods.length === 1 ? { lvl: 'mid', why: 'One memory stick: it runs in "single channel", which costs FPS. Two sticks are faster.' } : null,
      m0.speed && m0.configured && m0.configured < m0.speed - 100 ? { lvl: 'mid', why: `Runs at ${m0.configured} instead of its rated ${m0.speed} MT/s — turn on XMP / EXPO in the BIOS.` } : null,
      ram.type === 'DDR4' && m0.configured && m0.configured < 3000 ? { lvl: 'mid', why: `DDR4 at ${m0.configured} MT/s is slow for gaming (3200–3600 is normal).` } : null,
    ];
    R.ram = worst(...memIssues) || (tot ? { lvl: 'good', why: `${Math.round(tot)} GB ${ram.type || ''}${m0.configured ? ' at ' + m0.configured + ' MT/s' : ''}, ${mods.length || 2} sticks — fits this PC.` } : undefined);
    // storage: the best drive this PC has (games and Windows should be on it)
    const ds = sp.drives || [];
    const kind = (d) => (/nvme/i.test(d.bus || '') ? 'nvme' : d.type === 'SSD' || /ssd/i.test(d.name) ? 'ssd' : 'hdd');
    const kinds = ds.map(kind);
    if (ds.length) R.drives = kinds.includes('nvme') ? { lvl: 'good', why: 'Has a fast NVMe SSD — keep your games on it.' }
      : kinds.includes('ssd') ? { lvl: strong ? 'mid' : 'good', why: strong ? 'SATA SSD only: fine, but an NVMe SSD loads big games faster.' : 'Has an SSD — keep your games on it.' }
      : { lvl: 'bad', why: 'Hard disks only: long loading and stutters in new games. An SSD is the biggest upgrade for this PC.' };
    // the main screen
    const pcFps = Math.min(hc ? hc.fps : Infinity, gAt || Infinity);
    if (mainScr.hz && isFinite(pcFps)) R.screen = pcFps >= mainScr.hz * 1.6 && mainScr.hz <= 75 ? { lvl: 'bad', why: `This PC makes far more FPS than a ${mainScr.hz} Hz screen can show — a 144 Hz+ screen would show it.` }
      : pcFps >= mainScr.hz * 1.4 ? { lvl: 'mid', why: `This PC often makes more FPS than your ${mainScr.hz} Hz screen shows.` }
      : { lvl: 'good', why: `${mainScr.hz} Hz fits what this PC can make.` };
    for (const k of Object.keys(R)) if (!R[k]) delete R[k];
    return R;
  }
  const PartRate = { rate, igpu };
  if (typeof module === 'undefined') window.PartRate = PartRate; else module.exports = PartRate;
})();
