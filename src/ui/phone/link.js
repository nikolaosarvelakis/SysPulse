// The way to the PC. In the Android app (window.SysPulseApp) the phone's own code asks, and only the PC whose certificate was in the QR code
// can answer. In a browser the page came from the PC itself, so it asks the same address.
const native = window.SysPulseApp || null;
const calls = new Map();
let callNo = Date.now() * 100; // (never the numbers of the page before a reload: a late answer of the other PC must not fit here)
window.nativeDone = (id, status, text) => { if (Link.leaving) return; const f = calls.get(id); calls.delete(id); f?.({ status, text }); };
const Link = {
  leaving: false, // another PC was chosen and the page is about to start again: nothing of the old one may be kept as the new one's
  // On an iPhone the key stays in the address too: an icon on the Home Screen keeps the address, but nothing that Safari saved
  door: !native && location.protocol === 'http:', own: (!native && location.protocol === 'http:' && /^#k=([\w-]{32})$/.exec(location.hash)?.[1]) || null,
  key: () => { if (Link.own) return Link.own; try { return localStorage.getItem('syspulse:key'); } catch { return null; } },
  noKey() { Link.own = null; try { localStorage.removeItem('syspulse:key'); } catch {} if (Link.door) history.replaceState(history.state, '', '/'); },
  ready: () => (native ? native.linked() : !!Link.key()),
  // { status, text }; status 0 = the PC was not found
  ask(path, body = null) {
    if (native) return new Promise((ok) => { const id = String(++callNo); calls.set(id, ok); native.ask(id, path, body); });
    return fetch(path, { method: body == null ? 'GET' : 'POST', body, headers: Link.key() ? { authorization: 'Bearer ' + Link.key() } : {}, signal: AbortSignal.timeout(12000) })
      .then(async (r) => ({ status: r.status, text: await r.text() }), () => ({ status: 0, text: '' }));
  },
  async json(path) { const r = await Link.ask(path); try { return { status: r.status, body: r.status === 200 ? JSON.parse(r.text) : null }; } catch { return { status: 0, body: null }; } },
  load() { try { return JSON.parse(native ? native.load() : localStorage.getItem('syspulse:data')) || {}; } catch { return {}; } },
  // The PCs this phone knows: [{ id, name, on }]. In a browser there is one, the PC the page came from.
  devices() { try { return native?.devices ? JSON.parse(native.devices()) : []; } catch { return []; } },
  choose(id) { if (!native.choose(id)) return false; Link.leaving = true; return true; },
  named(name, hosts = []) { native?.name?.(name || (hosts.find((h) => h.endsWith('.local')) || '').replace(/\.local$/, '')); }, // (an older SysPulse on the PC says it only this way)
  // what the phone brought from the PC by itself after that moment (while the app was closed), or null
  fresh(after) { if (!native?.fresh || Link.leaving) return null; try { return JSON.parse(native.fresh(String(after))); } catch { return null; } },
  save(o) { if (Link.leaving) return; try { const s = JSON.stringify(o); if (native) native.save(s); else localStorage.setItem('syspulse:data', s); } catch {} },
  // The QR is a link: #p is the code, c the fingerprint of the PC's certificate, h its other addresses
  read(text) {
    if (Link.door) { const c = /^#i=([\w-]{20,60})$/.exec(location.hash)?.[1]; return c ? { code: c, door: true } : null; }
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
    if (r.status === 200) { const { key, name: pc } = JSON.parse(r.text); if (native) { native.accepted(key); if (native.devices) { Link.leaving = true; if (pc) Link.named(pc); } } else { const k = key || Link.key(); if (Link.door) { Link.own = k; history.replaceState(null, '', '/#k=' + k); } localStorage.setItem('syspulse:key', k); localStorage.setItem('syspulse:pc', JSON.stringify(pc || '')); } return ''; }
    return r.status === 403 ? 'This code was used or is older than ten minutes. On the PC press "New code" and scan again.'
      : r.status === 429 ? 'Too many tries. Wait a minute and scan again.'
      : 'The PC was not found. Put the phone on the same Wi-Fi as the PC, keep SysPulse open there and try again.';
  },
  forget() { if (!native) Link.noKey(); try { localStorage.removeItem('syspulse:data'); } catch {} if (native) { native.save('{}'); native.forget(); } },
};
