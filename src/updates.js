// Is there a newer SysPulse on GitHub? Reads the public list of releases of the SysPulse page on GitHub.
// No account is needed and nothing about you or your PC is sent — only "give me the list of versions".
// (It works once the GitHub page is public; while it is private GitHub answers "not found" and nothing is shown.)
const https = require('https');

const REPO = process.env.SYSPULSE_UPDATE_REPO || 'nikolaosarvelakis/SysPulse';

function getJson(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': 'SysPulse-update-check', Accept: 'application/vnd.github+json' }, timeout: 10000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve({ status: res.statusCode }); }
      let d = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { d += c; if (d.length > 2e6) req.destroy(); });
      res.on('end', () => { try { resolve({ status: 200, data: JSON.parse(d) }); } catch { resolve({ status: 0 }); } });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve({ status: 0 }));
  });
}

// "0.1.10" > "0.1.9"
const parts = (v) => String(v || '').trim().replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((n) => parseInt(n, 10) || 0);
function newer(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

// Every version newer than yours, newest first, each with its own list of changes (the release notes)
async function check(current) {
  const r = await getJson(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
  if (r.status !== 200 || !Array.isArray(r.data)) {
    return { ok: false, current, checkedAt: Date.now(), why: r.status === 404 ? 'private' : 'offline' };
  }
  const rel = r.data
    .filter((x) => !x.draft && !x.prerelease && newer(x.tag_name, current))
    .sort((a, b) => (newer(a.tag_name, b.tag_name) ? -1 : 1));
  return {
    ok: true,
    current,
    checkedAt: Date.now(),
    latest: rel[0] ? rel[0].tag_name.replace(/^v/i, '') : current,
    url: rel[0] ? rel[0].html_url : `https://github.com/${REPO}/releases/latest`,
    releases: rel.slice(0, 10).map((x) => ({ version: x.tag_name.replace(/^v/i, ''), name: x.name || x.tag_name, date: x.published_at, notes: String(x.body || '').slice(0, 5000), url: x.html_url })),
  };
}

module.exports = { check, newer, REPO };
