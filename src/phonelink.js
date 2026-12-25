// SysPulse on your phone: this PC answers the phone over your own Wi-Fi, always through https. Off until you turn it on in Setup.
// The QR code carries a code that works once and for ten minutes. With it the phone gets a key of its own, which you can take
// back at any time; only a fingerprint of that key is kept here. The phone can only READ: there is no request that changes anything.
const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dgram = require('dgram');
const crypto = require('crypto');
const makeCert = require('./phonecert');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const FIRST_PORT = 5297, CODE_LIFE = 10 * 60000, HOST = process.env.SYSPULSE_PHONE_HOST || '0.0.0.0';
const LEVEL = 1; // what the Android app must be able to do for these pages (Pages.LEVEL there)
const UI = path.join(__dirname, 'ui'), ASSETS = path.join(__dirname, '..', 'assets');
const APK = process.env.SYSPULSE_APK || path.join(ASSETS, 'phone', 'SysPulse.apk'); // (the other one is for tests)
// { version, size, sha256, notes } of the Android app this PC has, so an older one on the phone can update itself. null: none, or not whole
function apkInfo() { try { const a = JSON.parse(fs.readFileSync(APK.replace(/\.apk$/, '.json'), 'utf8')); return fs.statSync(APK).size === a.size ? { version: a.version, size: a.size, sha256: a.sha256, notes: a.notes } : null; } catch { return null; } }

// The pages of the phone: name -> file. Nothing outside this list can be asked for.
function pageFiles() {
  const out = new Map();
  for (const n of fs.readdirSync(path.join(UI, 'phone'))) if (TYPES[path.extname(n)]) out.set(n, path.join(UI, 'phone', n));
  for (const n of ['theme-boot.js', 'colors.css', 'wrap.js', 'wrap.css']) out.set(n, path.join(UI, n));
  for (const n of fs.readdirSync(path.join(UI, 'fonts'))) if (/\.(css|woff2)$/.test(n)) out.set('fonts/' + n, path.join(UI, 'fonts', n));
  out.set('icon.png', path.join(ASSETS, 'icon-256.png'));
  return out;
}
const pagesVersion = () => JSON.parse(fs.readFileSync(path.join(UI, 'phone', 'version.json'), 'utf8')).version;

// data = PhoneData; onLook = called when a phone asks for the live readings
function createPhoneLink({ dir, data, onLook = () => {}, clock = Date.now }) {
  const file = path.join(dir, 'phone.json');
  let server = null, port = 0, code = null, tries = [];
  let conf = { on: false, phones: [], tls: null, port: 0 };
  try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); conf = { on: !!c.on, phones: Array.isArray(c.phones) ? c.phones : [], tls: c.tls || null, port: c.port || 0 }; } catch {}
  const keep = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(conf)); fs.renameSync(file + '.tmp', file); };
  const secret = () => crypto.randomBytes(24).toString('base64url');
  const print = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  const equal = (a, b) => crypto.timingSafeEqual(Buffer.from(print(a)), Buffer.from(print(b)));
  const sockets = new Set();

  const phoneOf = (req) => { const p = print(String(req.headers.authorization || '').replace(/^Bearer /, '')); return conf.phones.find((x) => x.print === p); };
  const newCode = () => { code = { value: crypto.randomBytes(15).toString('base64url'), until: clock() + CODE_LIFE }; };
  const goodCode = () => { if (code && clock() > code.until) code = null; return code; };
  const pinOf = () => crypto.createHash('sha256').update(new crypto.X509Certificate(conf.tls.cert).raw).digest('hex');
  const homeOf = async () => { const main = await mainAddress(), l = localAddresses(main), real = l.filter((a) => a.score >= 0 || a.address === main); return (real.length ? real : l).map((a) => a.address); }; // (without those of virtual machines: the phone would only lose time there)
  const hostsOf = async () => { const own = os.hostname(), home = (await homeOf()).slice(0, 3); return [...home, ...(/^[A-Za-z0-9-]{1,63}$/.test(own) ? [`${own}.local`] : [])]; };
  const pcName = () => os.hostname().replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 40);
  let files = null, prints = null;
  const pages = () => (files ||= pageFiles());
  const listPages = () => (prints ||= Object.fromEntries([...pages()].map(([n, f]) => [n, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')])));
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req, max) => new Promise((ok, no) => {
    const parts = []; let size = 0;
    req.on('data', (d) => { size += d.length; if (size > max) { no(new Error('too big')); req.destroy(); } else parts.push(d); });
    req.on('end', () => ok(Buffer.concat(parts))); req.on('error', no);
  });

  async function handle(req, res) {
    const url = new URL(req.url, 'http://phone');
    res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'no-referrer'); res.setHeader('x-frame-options', 'DENY');
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && !(req.method === 'HEAD' && url.pathname === '/SysPulse.apk')) { res.writeHead(405); return res.end(); }
      if (url.pathname === '/SysPulse.apk' && fs.existsSync(APK)) {
        res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-disposition': 'attachment; filename="SysPulse.apk"', 'content-length': fs.statSync(APK).size });
        return req.method === 'HEAD' ? res.end() : fs.createReadStream(APK).pipe(res);
      }
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1), full = pages().get(name);
      if (!full) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(name)], 'cache-control': 'no-cache' });
      return res.end(fs.readFileSync(full));
    }
    const known = phoneOf(req);
    if (req.method === 'POST' && url.pathname === '/api/pair') {
      tries = tries.filter((t) => clock() - t < 60000);
      if (tries.length >= 10) return json(res, 429, {});
      tries.push(clock());
      const b = JSON.parse(await readBody(req, 1000));
      if (!goodCode() || typeof b.code !== 'string' || !equal(b.code, code.value)) return json(res, 403, {});
      code = null;
      const key = secret();
      // (the same phone scanning again replaces its old key)
      conf.phones = conf.phones.filter((p) => p !== known).concat({ id: crypto.randomUUID(), name: String(b.name || '').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 40), print: print(key), since: clock(), seen: clock() });
      keep();
      return json(res, 200, { key, name: pcName() });
    }
    if (!known) { res.setHeader('www-authenticate', 'Bearer'); return json(res, 401, {}); } // (Android can't read a 401 without this line)
    known.seen = clock();
    if (req.method !== 'GET') return json(res, 405, {});
    // (calm: the phone is not on the live page, no need to read faster for it)
    if (url.pathname === '/api/live') { if (!url.searchParams.has('calm')) onLook(); return json(res, 200, data.live()); }
    if (url.pathname === '/api/widget') return json(res, 200, data.widget());
    if (url.pathname === '/api/all') { const a = await data.all(); return json(res, 200, url.searchParams.get('rev') === a.rev ? { same: true, at: a.at } : a); }
    if (url.pathname === '/api/session') { const s = data.session(url.searchParams.get('id')); return json(res, s ? 200 : 404, s || {}); }
    if (url.pathname === '/api/app') return json(res, 200, { version: pagesVersion(), level: LEVEL, name: pcName(), hosts: await hostsOf(), files: listPages(), apk: apkInfo() });
    if (url.pathname === '/api/apk') {
      if (!apkInfo()) return json(res, 404, {});
      res.writeHead(200, { 'content-type': 'application/vnd.android.package-archive', 'content-length': fs.statSync(APK).size, 'cache-control': 'no-store' });
      return fs.createReadStream(APK).pipe(res);
    }
    if (url.pathname === '/api/file') {
      const full = pages().get(String(url.searchParams.get('name')));
      if (!full) return json(res, 404, {});
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(fs.readFileSync(full));
    }
    json(res, 404, {});
  }

  function start() {
    if (server) return Promise.resolve(true);
    let old; try { old = conf.tls && new crypto.X509Certificate(conf.tls.cert).validToDate; } catch {}
    // (a new certificate means every phone has to scan again, so it is made only when there is none or it is about to end)
    if (!old || old - Date.now() < 30 * 864e5) { conf.tls = makeCert([...new Set(['127.0.0.1', ...localAddresses().map((a) => a.address)])]); conf.phones = []; }
    return new Promise((done) => {
      const safe = https.createServer({ ...conf.tls, minVersion: 'TLSv1.2' }, (req, res) => handle(req, res).catch(() => { if (!res.headersSent) res.writeHead(400); res.end(); }));
      safe.on('tlsClientError', () => {});
      // Plain http gets nothing but the way to https.
      const plain = http.createServer((req, res) => {
        const host = /^(localhost|\d+(\.\d+){3}):\d+$/.exec(req.headers.host || '');
        res.writeHead(host ? 307 : 400, host ? { location: `https://${host[0]}/`, 'cache-control': 'no-store', connection: 'close' } : { connection: 'close' }); res.end();
      });
      // Both use the same port: the first byte of an encrypted connection is always 0x16.
      const s = net.createServer((c) => {
        sockets.add(c); c.on('close', () => sockets.delete(c)); c.on('error', () => {}); c.setTimeout(60000, () => c.destroy());
        c.once('readable', () => { const first = c.read(1); if (!first) return; c.unshift(first); (first[0] === 0x16 ? safe : plain).emit('connection', c); });
      });
      s.maxConnections = 40;
      // the port of last time first: the phones remember it
      const ports = [...new Set([conf.port || FIRST_PORT, ...Array.from({ length: 10 }, (_, i) => FIRST_PORT + i)])];
      let i = 0, again = conf.phones.length ? 8 : 0; // (an older copy of SysPulse may still be closing: phones only know this port, so wait for it a little)
      s.on('error', () => { if (i === 0 && again-- > 0) setTimeout(() => s.listen(ports[0], HOST), 700); else if (++i < ports.length) s.listen(ports[i], HOST); else done(false); });
      s.on('listening', () => { server = s; port = conf.port = ports[i]; done(true); });
      s.listen(ports[0], HOST);
    });
  }
  const cut = () => { for (const c of sockets) c.destroy(); };
  function stop() { code = null; if (server) { server.close(); cut(); server = null; } }

  // The address Windows itself would use to go out; no data is sent.
  const mainAddress = () => new Promise((ok) => {
    const s = dgram.createSocket('udp4'), end = (v) => { try { s.close(); } catch {} ok(v); };
    s.on('error', () => end('')); s.connect(53, '192.0.2.1', () => end(s.address().address));
  });
  function localAddresses(main) {
    const list = [];
    for (const [name, all] of Object.entries(os.networkInterfaces())) for (const a of all) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const score = (/wi-?fi|wlan|wireless/i.test(name) ? 4 : 0) + (a.address === main ? 6 : 0) + (a.address.startsWith('192.168.') ? 1 : 0) - (/vethernet|virtual|vmware|vpn|tailscale|docker|hamachi|zerotier/i.test(name) || /^(0a:00:27|00:50:56|00:15:5d)/i.test(a.mac || '') ? 9 : 0);
      list.push({ address: a.address, name, score });
    }
    return list.sort((a, b) => b.score - a.score);
  }
  async function status() {
    const c = server && goodCode(), pin = c ? pinOf() : '', all = server ? await homeOf() : [];
    return { on: !!server, phones: conf.phones.map(({ id, name, since, seen }) => ({ id, name, since, seen })), until: c ? c.until : null, network: all.length > 0, apk: fs.existsSync(APK),
      // (short, so the squares of the code are big: one more address at most, the phone learns the others once it is connected)
      url: c && all.length ? `https://${all[0]}:${port}/#p=${c.value}&c=${pin}${all[1] ? '&h=' + all[1] : ''}` : null };
  }
  return {
    status,
    async set(on) {
      if (on) { const ok = await start(); conf.on = ok; if (ok && !goodCode()) newCode(); keep(); return { ...(await status()), failed: !ok }; }
      stop(); conf.on = false; keep(); return status();
    },
    pair() { if (server) newCode(); return status(); }, // a new QR code
    drop(id) { conf.phones = conf.phones.filter((p) => p.id !== id); keep(); cut(); return status(); }, // this phone is locked out at once
    begin() { return conf.on ? start().then((ok) => { if (ok) keep(); return ok; }) : Promise.resolve(false); },
    stop() { try { if (conf.phones.length) keep(); } catch {} stop(); },
  };
}

module.exports = { createPhoneLink, pageFiles, pagesVersion };
