// Makes this PC's own certificate, so the phone talks to it over https. The phone app knows it by its fingerprint (from the QR code).
const crypto = require('crypto');
const len = (n) => (n < 128 ? Buffer.from([n]) : n < 256 ? Buffer.from([0x81, n]) : Buffer.from([0x82, n >> 8, n & 255]));
const der = (tag, ...parts) => { const b = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(b.length), b]); };
const seq = (...p) => der(0x30, ...p), hex = (s) => Buffer.from(s, 'hex'), oid = (h) => der(6, hex(h));
const time = (d) => der(0x18, Buffer.from(d.toISOString().replace(/[-:T]|\.\d+/g, '')));
const ext = (id, value, critical) => seq(oid(id), ...(critical ? [hex('0101ff')] : []), der(4, value));

// (Apple allows at most 825 days)
module.exports = function makeCert(addresses, days = 820) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const algorithm = seq(oid('2a8648ce3d040302')); // ecdsa with sha256
  const name = seq(der(0x31, seq(oid('550403'), der(0x0c, Buffer.from('SysPulse')))));
  const serial = crypto.randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40;
  const alt = seq(der(0x82, Buffer.from('localhost')), ...addresses.map((a) => der(0x87, Buffer.from(a.split('.').map(Number)))));
  const body = seq(der(0xa0, hex('020102')), der(2, serial), algorithm, name, seq(time(new Date(Date.now() - 864e5)), time(new Date(Date.now() + days * 864e5))), name,
    publicKey.export({ type: 'spki', format: 'der' }),
    der(0xa3, seq(ext('551d13', seq(), true), ext('551d0f', hex('03020780'), true), ext('551d25', seq(oid('2b06010505070301'))), ext('551d11', alt))));
  const cert = seq(body, algorithm, der(3, Buffer.from([0]), crypto.sign('sha256', body, privateKey)));
  return { cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
