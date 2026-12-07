// Packs assets/icon-16/32/64/256.png into assets/icon.ico (an .ico file may hold PNG images directly).
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets');
const sizes = [16, 32, 64, 256];
const pngs = sizes.map((s) => fs.readFileSync(path.join(dir, `icon-${s}.png`)));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((s, i) => {
  const e = Buffer.alloc(16);
  e.writeUInt8(s >= 256 ? 0 : s, 0); // width (0 = 256)
  e.writeUInt8(s >= 256 ? 0 : s, 1); // height
  e.writeUInt8(0, 2); // colours
  e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4); // planes
  e.writeUInt16LE(32, 6); // bits per pixel
  e.writeUInt32LE(pngs[i].length, 8);
  e.writeUInt32LE(offset, 12);
  offset += pngs[i].length;
  return e;
});
// syspulse.ico = the one the app and its shortcuts use. (A new file name, because Windows kept showing
// the old CoolPulse fan from its icon cache for "icon.ico".) icon.ico is kept the same, for old shortcuts.
const ico = Buffer.concat([header, ...entries, ...pngs]);
fs.writeFileSync(path.join(dir, 'syspulse.ico'), ico);
fs.writeFileSync(path.join(dir, 'icon.ico'), ico);
console.log('syspulse.ico + icon.ico written');
