// Gaming performance of processors and graphics cards, for the Bottleneck page.
// ESTIMATES from benchmark averages (modern games, high settings, no ray tracing), as known in mid-2026:
//   CPU fps = about how many FPS the processor can feed in a typical modern game (when the card isn't the limit)
//   GPU fps = about how many FPS the graphics card gives at 1440p (2560 x 1440)
// They are only used where your own sessions can't tell (see app.js → Bottleneck page).
// Order matters: more specific names first (5800X3D before 5800X, 4070 Ti Super before 4070 Ti before 4070).
(function () {
  // [pattern, display name, fps, socket]
  const CPUS = [
    // AMD desktop
    [/9950X3D/i, 'Ryzen 9 9950X3D', 195, 'AM5'], [/9900X3D/i, 'Ryzen 9 9900X3D', 185, 'AM5'], [/9800X3D/i, 'Ryzen 7 9800X3D', 200, 'AM5'],
    [/7950X3D/i, 'Ryzen 9 7950X3D', 175, 'AM5'], [/7900X3D/i, 'Ryzen 9 7900X3D', 165, 'AM5'], [/7800X3D/i, 'Ryzen 7 7800X3D', 180, 'AM5'], [/7600X3D/i, 'Ryzen 5 7600X3D', 165, 'AM5'],
    [/99[05]0X\b/i, 'Ryzen 9 9900X / 9950X', 162, 'AM5'], [/9700X/i, 'Ryzen 7 9700X', 160, 'AM5'], [/9600X?\b/i, 'Ryzen 5 9600(X)', 155, 'AM5'],
    [/79[05]0X\b/i, 'Ryzen 9 7900X / 7950X', 152, 'AM5'], [/7900\b/i, 'Ryzen 9 7900', 148, 'AM5'], [/7700X?\b/i, 'Ryzen 7 7700(X)', 150, 'AM5'],
    [/7600X\b/i, 'Ryzen 5 7600X', 145, 'AM5'], [/7600\b/i, 'Ryzen 5 7600', 140, 'AM5'], [/7500F/i, 'Ryzen 5 7500F', 138, 'AM5'], [/8700G/i, 'Ryzen 7 8700G', 118, 'AM5'], [/8600G/i, 'Ryzen 5 8600G', 112, 'AM5'],
    [/5800X3D/i, 'Ryzen 7 5800X3D', 135, 'AM4'], [/5700X3D/i, 'Ryzen 7 5700X3D', 128, 'AM4'], [/5600X3D/i, 'Ryzen 5 5600X3D', 125, 'AM4'],
    [/59[05]0X/i, 'Ryzen 9 5900X / 5950X', 114, 'AM4'], [/5800XT/i, 'Ryzen 7 5800XT', 112, 'AM4'], [/5800X\b/i, 'Ryzen 7 5800X', 112, 'AM4'], [/5700X\b/i, 'Ryzen 7 5700X', 108, 'AM4'],
    [/5600XT|5600X\b/i, 'Ryzen 5 5600X', 104, 'AM4'], [/5600\b/i, 'Ryzen 5 5600', 100, 'AM4'], [/5700G/i, 'Ryzen 7 5700G', 92, 'AM4'], [/5600G/i, 'Ryzen 5 5600G', 88, 'AM4'], [/5500\b/i, 'Ryzen 5 5500', 85, 'AM4'],
    [/3900X|3950X/i, 'Ryzen 9 3900X', 85, 'AM4'], [/3800X|3700X/i, 'Ryzen 7 3700X', 82, 'AM4'], [/3600X?\b/i, 'Ryzen 5 3600', 78, 'AM4'], [/3300X|3100\b/i, 'Ryzen 3 3300X', 70, 'AM4'],
    [/2700X|2700\b/i, 'Ryzen 7 2700X', 65, 'AM4'], [/2600X?\b/i, 'Ryzen 5 2600', 62, 'AM4'], [/1[67]00X?\b|1800X/i, 'Ryzen 1000', 52, 'AM4'],
    // Intel desktop
    [/Ultra 9 285K/i, 'Core Ultra 9 285K', 160, 'LGA1851'], [/Ultra 7 265K/i, 'Core Ultra 7 265K', 152, 'LGA1851'], [/Ultra 5 245K/i, 'Core Ultra 5 245K', 145, 'LGA1851'],
    [/14900K/i, 'Core i9-14900K', 165, 'LGA1700'], [/14700K/i, 'Core i7-14700K', 160, 'LGA1700'], [/14600K/i, 'Core i5-14600K', 150, 'LGA1700'], [/14400F?\b/i, 'Core i5-14400', 124, 'LGA1700'],
    [/13900K/i, 'Core i9-13900K', 162, 'LGA1700'], [/13700K/i, 'Core i7-13700K', 155, 'LGA1700'], [/13600K/i, 'Core i5-13600K', 148, 'LGA1700'], [/13400F?\b/i, 'Core i5-13400', 122, 'LGA1700'],
    [/12900K/i, 'Core i9-12900K', 145, 'LGA1700'], [/12700K?F?\b/i, 'Core i7-12700', 140, 'LGA1700'], [/12600K/i, 'Core i5-12600K', 135, 'LGA1700'], [/12400F?\b/i, 'Core i5-12400', 118, 'LGA1700'], [/12100F?\b/i, 'Core i3-12100', 105, 'LGA1700'],
    [/11900K|11700K/i, 'Core i7-11700K', 112, 'LGA1200'], [/11600K|11400F?\b/i, 'Core i5-11400', 98, 'LGA1200'], [/10900K|10850K/i, 'Core i9-10900K', 105, 'LGA1200'],
    [/10700K?F?\b/i, 'Core i7-10700K', 100, 'LGA1200'], [/10600K|10400F?\b/i, 'Core i5-10400', 88, 'LGA1200'], [/9900K/i, 'Core i9-9900K', 95, 'LGA1151'], [/9700K/i, 'Core i7-9700K', 90, 'LGA1151'],
    [/9600K|9400F?\b/i, 'Core i5-9600K', 80, 'LGA1151'], [/8700K?\b/i, 'Core i7-8700K', 85, 'LGA1151'], [/8600K|8400\b/i, 'Core i5-8400', 74, 'LGA1151'], [/7700K|6700K/i, 'Core i7-7700K', 68, 'LGA1151'],
    // laptops (can't be changed)
    [/Ultra 9 275HX/i, 'Core Ultra 9 275HX', 150, 'laptop'], [/Ultra [79] 2\d\dH\b|Ultra [79] 1\d\dH\b/i, 'Core Ultra H', 108, 'laptop'], [/Ultra 5 1\d\dH/i, 'Core Ultra 5 H', 98, 'laptop'],
    [/14900HX|13980HX|13950HX/i, 'Core i9 HX', 145, 'laptop'], [/14[67]\d0HX|13[67]\d0HX/i, 'Core i7 HX', 132, 'laptop'], [/13[45]\d0HX|14450HX/i, 'Core i5 HX', 120, 'laptop'],
    [/12[789]\d0H|13[789]\d0H/i, 'Core i7/i9 H (12th/13th)', 112, 'laptop'], [/12[456]\d0H|13[456]\d0H/i, 'Core i5 H (12th/13th)', 102, 'laptop'], [/11[89]\d0H/i, 'Core i7 11th H', 92, 'laptop'],
    [/11[1-4]\d0H/i, 'Core i5 11th H', 85, 'laptop'], [/10[78]\d0H|10750H/i, 'Core i7 10th H', 72, 'laptop'], [/[89]750H/i, 'Core i7 9th H', 65, 'laptop'],
    [/9955HX|9945HX|7945HX/i, 'Ryzen 9 HX', 150, 'laptop'], [/7845HX|8945HX/i, 'Ryzen 7 HX', 140, 'laptop'], [/HX 3[67]0|AI 9/i, 'Ryzen AI 9', 125, 'laptop'],
    [/7[89]40HS|8[89]45HS|8[89]40HS|7840H\b/i, 'Ryzen 7/9 7840HS', 120, 'laptop'], [/7640HS|8645HS|7640H/i, 'Ryzen 5 7640HS', 110, 'laptop'],
    [/6[89]00H/i, 'Ryzen 7 6800H', 100, 'laptop'], [/7735H|7535H/i, 'Ryzen 7 7735H', 98, 'laptop'], [/5[89]00H/i, 'Ryzen 7 5800H', 90, 'laptop'], [/5600H/i, 'Ryzen 5 5600H', 85, 'laptop'],
    [/4[89]00H/i, 'Ryzen 7 4800H', 75, 'laptop'], [/4600H/i, 'Ryzen 5 4600H', 70, 'laptop'],
  ];
  // [pattern, display name, fps at 1440p]
  const GPUS = [
    // laptop graphics cards first (their names contain "Laptop")
    [/5090 Laptop/i, 'RTX 5090 Laptop', 130], [/4090 Laptop/i, 'RTX 4090 Laptop', 120], [/5080 Laptop/i, 'RTX 5080 Laptop', 115], [/4080 Laptop/i, 'RTX 4080 Laptop', 105],
    [/5070 Ti Laptop/i, 'RTX 5070 Ti Laptop', 90], [/3080 Ti Laptop/i, 'RTX 3080 Ti Laptop', 80], [/5070 Laptop/i, 'RTX 5070 Laptop', 75], [/4070 Laptop/i, 'RTX 4070 Laptop', 72],
    [/3080 Laptop/i, 'RTX 3080 Laptop', 72], [/5060 Laptop/i, 'RTX 5060 Laptop', 70], [/4060 Laptop/i, 'RTX 4060 Laptop', 66], [/3070 Ti Laptop/i, 'RTX 3070 Ti Laptop', 66],
    [/3070 Laptop/i, 'RTX 3070 Laptop', 62], [/5050.*Laptop/i, 'RTX 5050 Laptop', 56], [/4050 Laptop/i, 'RTX 4050 Laptop', 52], [/3060 Laptop/i, 'RTX 3060 Laptop', 52], [/2080.*(Laptop|Max-Q)/i, 'RTX 2080 Laptop', 50],
    [/2070.*(Laptop|Max-Q)/i, 'RTX 2070 Laptop', 44], [/2060.*(Laptop|Max-Q)/i, 'RTX 2060 Laptop', 38], [/3050 Ti Laptop/i, 'RTX 3050 Ti Laptop', 32], [/3050.*Laptop/i, 'RTX 3050 Laptop', 30],
    [/1660 Ti.*(Laptop|Max-Q)/i, 'GTX 1660 Ti Laptop', 30], [/1650.*(Laptop|Max-Q)/i, 'GTX 1650 Laptop', 20],
    [/RTX 2050/i, 'RTX 2050 Laptop', 22], [/MX570/i, 'MX570 Laptop', 20], [/MX550/i, 'MX550 Laptop', 13], [/MX450/i, 'MX450 Laptop', 12], [/MX[23][35]0|MX1[35]0/i, 'MX Laptop', 8],
    [/6850M|6800M/i, 'RX 6800M', 70], [/7700S/i, 'RX 7700S', 54], [/7600S|7600M/i, 'RX 7600S', 50], [/6700M|6650M|6600M/i, 'RX 6600M', 48], [/RX 5600M/i, 'RX 5600M', 38], [/6500M|6550M/i, 'RX 6500M', 26], [/RX 5500M/i, 'RX 5500M', 25],
    [/890M/i, 'Radeon 890M', 22], [/Radeon.* 880M/i, 'Radeon 880M', 20], [/Radeon.* 760M/i, 'Radeon 760M', 15], [/780M/i, 'Radeon 780M', 18], [/680M/i, 'Radeon 680M', 15],
    // NVIDIA desktop
    [/RTX 5090/i, 'RTX 5090', 230], [/RTX 4090/i, 'RTX 4090', 190], [/RTX 5080/i, 'RTX 5080', 160], [/4080 SUPER/i, 'RTX 4080 Super', 150], [/RTX 4080/i, 'RTX 4080', 145],
    [/5070 Ti/i, 'RTX 5070 Ti', 140], [/4070 Ti SUPER/i, 'RTX 4070 Ti Super', 128], [/4070 Ti/i, 'RTX 4070 Ti', 118], [/RTX 5070/i, 'RTX 5070', 112], [/4070 SUPER/i, 'RTX 4070 Super', 108],
    [/RTX 4070/i, 'RTX 4070', 95], [/3090 Ti/i, 'RTX 3090 Ti', 105], [/RTX 3090/i, 'RTX 3090', 95], [/3080 Ti/i, 'RTX 3080 Ti', 92], [/RTX 3080/i, 'RTX 3080', 88],
    [/5060 Ti/i, 'RTX 5060 Ti', 85], [/4060 Ti/i, 'RTX 4060 Ti', 75], [/3070 Ti/i, 'RTX 3070 Ti', 76], [/RTX 3070/i, 'RTX 3070', 72], [/RTX 5060/i, 'RTX 5060', 72],
    [/2080 Ti/i, 'RTX 2080 Ti', 70], [/3060 Ti/i, 'RTX 3060 Ti', 64], [/2080 SUPER|RTX 2080/i, 'RTX 2080', 60], [/RTX 4060/i, 'RTX 4060', 60], [/2070 SUPER/i, 'RTX 2070 Super', 55],
    [/RTX 2070/i, 'RTX 2070', 50], [/RTX 3060/i, 'RTX 3060', 50], [/1080 Ti/i, 'GTX 1080 Ti', 50], [/2060 SUPER/i, 'RTX 2060 Super', 48], [/RTX 2060/i, 'RTX 2060', 42],
    [/RTX 5050/i, 'RTX 5050', 54], [/RTX 3050/i, 'RTX 3050', 34], [/1660 (SUPER|Ti)/i, 'GTX 1660 Super', 35], [/GTX 1080/i, 'GTX 1080', 40], [/GTX 1660/i, 'GTX 1660', 31], [/GTX 1070/i, 'GTX 1070', 32], [/GTX 1650/i, 'GTX 1650', 22], [/GTX 1060/i, 'GTX 1060', 24], [/1050 Ti/i, 'GTX 1050 Ti', 15], [/GTX 1050/i, 'GTX 1050', 12],
    // AMD desktop
    [/9070 XT/i, 'RX 9070 XT', 140], [/RX 9070/i, 'RX 9070', 125], [/9060 XT/i, 'RX 9060 XT', 80], [/7900 XTX/i, 'RX 7900 XTX', 150], [/7900 XT\b/i, 'RX 7900 XT', 130], [/7900 GRE/i, 'RX 7900 GRE', 112],
    [/7800 XT/i, 'RX 7800 XT', 104], [/7700 XT/i, 'RX 7700 XT', 88], [/7600 XT/i, 'RX 7600 XT', 60], [/RX 7600/i, 'RX 7600', 58], [/6950 XT/i, 'RX 6950 XT', 108], [/6900 XT/i, 'RX 6900 XT', 100],
    [/6800 XT/i, 'RX 6800 XT', 96], [/RX 6800/i, 'RX 6800', 85], [/6750 XT/i, 'RX 6750 XT', 72], [/6700 XT/i, 'RX 6700 XT', 68], [/6650 XT/i, 'RX 6650 XT', 56], [/6600 XT/i, 'RX 6600 XT', 54],
    [/RX 6600/i, 'RX 6600', 48], [/5700 XT/i, 'RX 5700 XT', 45], [/RX 580|RX 590/i, 'RX 580', 22],
    // Intel
    [/B580/i, 'Arc B580', 62], [/B570/i, 'Arc B570', 54], [/A770/i, 'Arc A770', 52], [/A750/i, 'Arc A750', 47],
  ];

  // What you could buy (no prices: they change all the time — the page links to today's prices instead)
  const GPU_BUY = [
    { name: 'Intel Arc B580', fps: 62 }, { name: 'RTX 5060', fps: 72 }, { name: 'RX 9060 XT 16 GB', fps: 80 },
    { name: 'RTX 5060 Ti 16 GB', fps: 85 }, { name: 'RTX 5070', fps: 112 }, { name: 'RX 9070', fps: 125 },
    { name: 'RX 9070 XT', fps: 140 }, { name: 'RTX 5070 Ti', fps: 140 }, { name: 'RTX 5080', fps: 160 }, { name: 'RTX 5090', fps: 230 },
  ];
  // per socket: what fits, and what needs a new motherboard + memory
  const AM5_LINKS = (cpu) => [{ label: cpu, q: cpu }, { label: 'AM5 board', q: 'B650 motherboard' }, { label: '32 GB DDR5', q: 'DDR5 32GB 6000' }];
  const PLATFORM_AM5 = [
    // (three products: the processor, an AM5 motherboard and DDR5 memory — a price link for each)
    { name: 'Ryzen 5 7600 + AM5 board + 32 GB DDR5', fps: 140, note: 'also needs a new AM5 motherboard and DDR5 memory', links: AM5_LINKS('Ryzen 5 7600') },
    { name: 'Ryzen 7 7800X3D + AM5 board + 32 GB DDR5', fps: 180, note: 'also needs a new AM5 motherboard and DDR5 memory', links: AM5_LINKS('Ryzen 7 7800X3D') },
    { name: 'Ryzen 7 9800X3D + AM5 board + 32 GB DDR5', fps: 200, note: 'also needs a new AM5 motherboard and DDR5 memory', links: AM5_LINKS('Ryzen 7 9800X3D') },
  ];
  const CPU_BUY = {
    AM4: [{ name: 'Ryzen 7 5700X3D', fps: 128, note: 'fits your motherboard (AM4) — nothing else to change' }, ...PLATFORM_AM5],
    AM5: [{ name: 'Ryzen 5 7600X3D', fps: 165, note: 'fits your motherboard (AM5)' }, { name: 'Ryzen 7 7800X3D', fps: 180, note: 'fits your motherboard (AM5)' },
      { name: 'Ryzen 7 9800X3D', fps: 200, note: 'fits your motherboard (AM5)' }],
    LGA1700: [{ name: 'Core i5-14600KF', fps: 150, note: 'fits your motherboard (LGA1700)' }, { name: 'Core i7-14700KF', fps: 160, note: 'fits your motherboard (LGA1700)' }, PLATFORM_AM5[2]],
    LGA1851: [{ name: 'Core Ultra 7 265K', fps: 152, note: 'fits your motherboard (LGA1851)' }, PLATFORM_AM5[2]],
    other: PLATFORM_AM5,
  };

  const find = (list, name) => {
    const n = String(name || '');
    for (const x of list) if (x[0].test(n)) return x;
    return null;
  };
  // Graphics built into the processor, by name (same test as builtInGpu in src/sensors.js)
  const builtIn = (name) => { const n = String(name || '').trim(); return /Radeon(\(TM\))?(\s+(RX )?Vega ([3-9]|1[01])|\s+R[2-7])?\s+Graphics$|Radeon(\(TM\))?\s+([6-8]\d0M|80[456]0S)\b/i.test(n) || (/Intel/i.test(n) && !/Arc.*\b[AB]\d{2,3}/i.test(n)); };
  const HWDB = {
    builtIn,
    cpu: (name) => { const x = find(CPUS, name); return x ? { name: x[1], fps: x[2], socket: x[3], laptop: x[3] === 'laptop' } : null; },
    gpu: (name) => { const x = find(GPUS, name); return x ? { name: x[1], fps: x[2], laptop: /Laptop|M$|S$|\d{3}M/.test(x[1]) } : null; },
    gpuBuy: GPU_BUY,
    cpuBuy: (socket) => CPU_BUY[socket] || CPU_BUY.other,
  };
  if (typeof module === 'undefined') window.HWDB = HWDB; else module.exports = HWDB;
})();
