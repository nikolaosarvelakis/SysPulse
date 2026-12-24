// The way to the PC. In the Android app (window.SysPulseApp) the phone's own code asks, and only the PC whose certificate was in the QR code
// can answer. In a browser the page came from the PC itself, so it asks the same address.
const native = window.SysPulseApp || null;
const calls = new Map();
let callNo = 0;
window.nativeDone = (id, status, text) => { const f = calls.get(id); calls.delete(id); f?.({ status, text }); };
const Link = {
  key: () => { try { return localStorage.getItem('syspulse:key'); } catch { return null; } },
  ready: () => (native ? native.linked() : !!Link.key()),
  // { status, text }; status 0 = the PC was not found
  ask(path, body = null) {
    if (native) return new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.ask(id, path, body); });
    return fetch(path, { method: body == null ? 'GET' : 'POST', body, headers: Link.key() ? { authorization: 'Bearer ' + Link.key() } : {}, signal: AbortSignal.timeout(12000) })
      .then(async (r) => ({ status: r.status, text: await r.text() }), () => ({ status: 0, text: '' }));
  },
  async json(path) { const r = await Link.ask(path); try { return { status: r.status, body: r.status === 200 ? JSON.parse(r.text) : null }; } catch { return { status: 0, body: null }; } },
  load() { try { return JSON.parse(native ? native.load() : localStorage.getItem('syspulse:data')) || {}; } catch { return {}; } },
  save(o) { try { const s = JSON.stringify(o); if (native) native.save(s); else localStorage.setItem('syspulse:data', s); } catch {} },
  // The QR is a link: #p is the code, c the fingerprint of the PC's certificate, h its other addresses
  read(text) {
    try {
      const u = new URL(text), q = new URLSearchParams(u.hash.slice(1)), code = q.get('p') || '', pin = q.get('c') || '';
      if (u.protocol !== 'https:' || !/^[\w-]{20,60}$/.test(code) || !/^[0-9a-f]{64}$/.test(pin)) return null;
      return { hosts: [...new Set([u.hostname, ...(q.get('h') || '').split(',')])].filter(Boolean), port: +u.port || 443, code, pin };
    } catch { return null; }
  },
  // '' when connected, or what went wrong
  async pair(qr) {
    if (native && !native.scanned(JSON.stringify(qr.hosts), qr.port, qr.pin)) return 'This code is not from SysPulse.';
    const name = native ? native.model() : (/Android[^;]*; ([^;)]+?)(?: Build|\))/.exec(navigator.userAgent)?.[1].replace(/^K$/, 'Android phone') || (/iPhone|iPad/.exec(navigator.userAgent) || ['Browser'])[0]);
    const r = await Link.ask('/api/pair', JSON.stringify({ code: qr.code, name }));
    if (r.status === 200) { const { key } = JSON.parse(r.text); if (native) native.accepted(key); else localStorage.setItem('syspulse:key', key); return ''; }
    return r.status === 403 ? 'This code was used or is older than ten minutes. On the PC press "New code" and scan again.'
      : r.status === 429 ? 'Too many tries. Wait a minute and scan again.'
      : 'The PC was not found. Put the phone on the same Wi-Fi as the PC, keep SysPulse open there and try again.';
  },
  forget() { try { localStorage.removeItem('syspulse:key'); localStorage.removeItem('syspulse:data'); } catch {} if (native) { native.save('{}'); native.forget(); } },
};
