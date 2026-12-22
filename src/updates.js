// Is there a newer SysPulse on GitHub? Reads the public list of releases of the SysPulse page on GitHub.
// No account is needed and nothing about you or your PC is sent — only "give me the list of versions".
// (It works once the GitHub page is public; while it is private GitHub answers "not found" and nothing is shown.)
//
// "Update now" (only in the portable SysPulse, not when run from the source):
//   each release has, next to the full zip, two small files —
//     SysPulse-update-e<N>.zip     the app itself (resources\app without the tools), for Electron version N
//     SysPulse-tools-<hash>.zip    the tools (LibreHardwareMonitor, PresentMon) — only downloaded when they changed
//   1. download them (only from GitHub), check each one against the SHA-256 GitHub lists for it
//   2. unzip into resources\app-new and check it is the right version
//   3. a small script waits for SysPulse to close, swaps app-new in (the old one back if anything fails)
//      and opens SysPulse again. Settings and sessions are in %APPDATA%\SysPulse and are not touched.
//
// A newer Electron (the engine SysPulse runs on) can't come with the small files. Then the same button downloads the full
// zip and swaps everything in SysPulse's folder ("full"). A version from before this can only do the small update: it gets
// the app first (SysPulse-update-e<its Electron>.zip), and the app then offers the engine as one last step ("engine").
const https = require('https');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const REPO = process.env.SYSPULSE_UPDATE_REPO || 'nikolaosarvelakis/SysPulse';
const UA = 'SysPulse-update-check';

function getJson(url) {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' }, timeout: 10000 }, (res) => {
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

// The files a quick update needs from a release, or null (then: download the full zip by hand).
//   here = { electronMajor, toolsHash } of the SysPulse that is running
function quickFiles(release, here) {
  if (!here) return null;
  const asset = (re) => (release.assets || []).find((a) => re.test(a.name));
  const app = asset(new RegExp(`^SysPulse-update-e${here.electronMajor}\\.zip$`));
  const tools = asset(/^SysPulse-tools-([0-9a-f]{12})\.zip$/);
  if (!app || !tools) return null;
  const sha = (a) => (/^sha256:([0-9a-f]{64})$/.exec(a.digest || '') || [])[1];
  if (!sha(app) || !sha(tools)) return null; // never install a file we can't check
  const toolsHash = /^SysPulse-tools-([0-9a-f]{12})\.zip$/.exec(tools.name)[1];
  const needTools = !here.toolsHash || !here.toolsHash.startsWith(toolsHash);
  const f = (a) => ({ name: a.name, url: a.browser_download_url, size: a.size, sha256: sha(a) });
  const files = [f(app)];
  if (needTools) files.push(f(tools));
  return { files, toolsHash, needTools, size: files.reduce((s, x) => s + x.size, 0) };
}

// The Electron version a release is built with: the highest N of its SysPulse-update-e<N>.zip files
const engineOf = (release) => Math.max(0, ...(release.assets || []).map((a) => Number((/^SysPulse-update-e(\d+)\.zip$/.exec(a.name) || [])[1] || 0)));
// The full zip, for a newer Electron — or null when this SysPulse already has it, or the file can't be checked
function fullFiles(release, here) {
  if (!here?.canFull || !(engineOf(release) > here.electronMajor)) return null;
  const a = (release.assets || []).find((x) => x.name === 'SysPulse-portable.zip');
  const sha256 = (/^sha256:([0-9a-f]{64})$/.exec(a?.digest || '') || [])[1];
  if (!sha256) return null;
  return { full: true, electron: engineOf(release), files: [{ name: a.name, url: a.browser_download_url, size: a.size, sha256 }], size: a.size };
}

// Every version newer than yours, newest first, each with its own list of changes (the release notes)
async function check(current, here) {
  const r = await getJson(`https://api.github.com/repos/${REPO}/releases?per_page=30`);
  if (r.status !== 200 || !Array.isArray(r.data)) {
    return { ok: false, current, checkedAt: Date.now(), why: r.status === 404 ? 'private' : 'offline' };
  }
  const pub = r.data.filter((x) => !x.draft && !x.prerelease).sort((a, b) => (newer(a.tag_name, b.tag_name) ? -1 : 1));
  const rel = pub.filter((x) => newer(x.tag_name, current));
  const mine = pub.find((x) => !newer(x.tag_name, current) && !newer(current, x.tag_name));
  // (+ how big each version is: the quick update for this SysPulse, and the full zip)
  const sizeOf = (x, re) => (x.assets || []).find((a) => re.test(a.name))?.size || null;
  const one = (x) => ({ version: x.tag_name.replace(/^v/i, ''), name: x.name || x.tag_name, date: x.published_at, notes: String(x.body || '').slice(0, 5000), url: x.html_url,
    upd: sizeOf(x, new RegExp(`^SysPulse-update-e${here?.electronMajor || 0}\\.zip$`)), zip: sizeOf(x, /^SysPulse-portable\.zip$/) });
  return {
    ok: true,
    current,
    checkedAt: Date.now(),
    latest: rel[0] ? rel[0].tag_name.replace(/^v/i, '') : current,
    url: rel[0] ? rel[0].html_url : `https://github.com/${REPO}/releases/latest`,
    quick: rel[0] ? fullFiles(rel[0], here) || quickFiles(rel[0], here) : null,
    // you have the latest app, but still on the older Electron
    engine: !rel[0] && mine ? fullFiles(mine, here) : null,
    releases: rel.slice(0, 10).map(one).map((x) => (fullFiles(rel[0], here) ? { ...x, upd: null } : x)), // (with a newer Electron it is the full zip)
    // the version you have and the ones before it (newest first), for "What changed" after updating
    history: pub.filter((x) => !newer(x.tag_name, current)).slice(0, 15).map(one),
  };
}

// ---------- download one file from GitHub (it redirects to its file servers), checking its SHA-256 on the way
const okHost = (u) => { try { const h = new URL(u); return h.protocol === 'https:' && /(^|\.)github\.com$|(^|\.)githubusercontent\.com$/i.test(h.hostname); } catch { return false; } };
function download(file, dest, onBytes) {
  return new Promise((resolve, reject) => {
    const get = (url, hops) => {
      if (!okHost(url)) return reject(new Error('not a GitHub address'));
      const req = https.get(url, { headers: { 'User-Agent': UA, Accept: 'application/octet-stream' }, timeout: 30000 }, (res) => {
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 5) {
          res.resume();
          return get(new URL(res.headers.location, url).toString(), hops + 1);
        }
        if (res.statusCode !== 200) { res.resume(); return reject(new Error(`GitHub answered ${res.statusCode}`)); }
        const hash = crypto.createHash('sha256');
        const out = fs.createWriteStream(dest);
        let got = 0;
        res.on('data', (c) => {
          got += c.length;
          hash.update(c);
          if (got > file.size + 1024) req.destroy(new Error('the file is bigger than GitHub said'));
          onBytes?.(c.length);
        });
        res.pipe(out);
        out.on('finish', () => {
          if (got !== file.size) return reject(new Error('the download was cut off'));
          if (hash.digest('hex') !== file.sha256) return reject(new Error("the file doesn't match GitHub's checksum"));
          resolve();
        });
        res.on('error', reject);
        out.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new Error('no answer from GitHub')));
      req.on('error', reject);
    };
    get(file.url, 0);
  });
}

// Unzip with Windows' own Expand-Archive (the paths go in environment variables, so no quoting problems)
function unzip(zip, dir) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
      '$ErrorActionPreference="Stop"; Expand-Archive -LiteralPath $env:SP_ZIP -DestinationPath $env:SP_DST -Force'],
    { env: { ...process.env, SP_ZIP: zip, SP_DST: dir }, windowsHide: true, timeout: 120000 },
    (err) => (err ? reject(new Error("couldn't unzip the update")) : resolve()));
  });
}

const rmrf = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch {} };

// Steps 1 + 2: download and unzip into resources\app-new. Returns what step 3 needs.
//   info = the result of check(); resDir = SysPulse's resources folder; onProgress({ stage, pct })
async function prepare(info, resDir, onProgress) {
  const q = info?.quick || info?.engine;
  if (!q) throw new Error('no quick update for this version');
  if (q.full) return prepareFull(info, q, resDir, onProgress);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syspulse-update-'));
  const stage = path.join(resDir, 'app-new');
  try {
    let done = 0;
    for (const f of q.files) {
      await download(f, path.join(tmp, f.name), (n) => {
        done += n;
        onProgress?.({ stage: 'download', pct: Math.min(100, Math.round((done / q.size) * 100)) });
      });
    }
    onProgress?.({ stage: 'unzip', pct: 100 });
    rmrf(stage);
    fs.mkdirSync(stage, { recursive: true }); // (fails here if SysPulse's folder can't be written to)
    await unzip(path.join(tmp, q.files[0].name), stage);
    if (q.needTools) await unzip(path.join(tmp, q.files[1].name), stage);
    // is it really the version we wanted, and complete?
    const pkg = JSON.parse(fs.readFileSync(path.join(stage, 'package.json'), 'utf8'));
    if (pkg.version !== info.latest) throw new Error(`the update is version ${pkg.version}, not ${info.latest}`);
    if (!fs.existsSync(path.join(stage, pkg.main || 'src/main.js'))) throw new Error('the update is incomplete');
    if (q.needTools && !fs.existsSync(path.join(stage, 'tools'))) throw new Error('the tools are missing from the update');
    return { stage, keepTools: !q.needTools, version: pkg.version };
  } catch (e) {
    rmrf(stage);
    throw e;
  } finally {
    rmrf(tmp);
  }
}

// The same for the full zip: unpacked in SysPulse's own folder (syspulse-new), so the swap is only renaming.
const NEW = 'syspulse-new', OLD = 'syspulse-old';
const freeMB = (dir) => { try { const s = fs.statfsSync(dir); return (s.bavail * s.bsize) / 1048576; } catch { return Infinity; } };
function unzipFull(zip, dir) { // (.NET: much faster than Expand-Archive for the ~150 MB zip)
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
      '$ErrorActionPreference="Stop"; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:SP_ZIP, $env:SP_DST)'],
    { env: { ...process.env, SP_ZIP: zip, SP_DST: dir }, windowsHide: true, timeout: 600000 },
    (err) => (err ? reject(new Error("couldn't unpack the update")) : resolve()));
  });
}
async function prepareFull(info, q, resDir, onProgress) {
  const dir = path.dirname(resDir), stage = path.join(dir, NEW), f = q.files[0], mb = f.size / 1048576;
  // (unpacked it is a little over twice the zip)
  if (freeMB(dir) < mb * 3) throw new Error(`not enough free space on the disk SysPulse is on (it needs about ${Math.ceil(mb * 3)} MB for a moment)`);
  if (freeMB(os.tmpdir()) < mb * 1.5) throw new Error(`not enough free space for the download (it needs about ${Math.ceil(mb * 1.5)} MB)`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'syspulse-update-'));
  try {
    rmrf(stage);
    fs.mkdirSync(stage, { recursive: true }); // (fails here, before the download, if the folder can't be written to)
    let done = 0;
    await download(f, path.join(tmp, f.name), (n) => { done += n; onProgress?.({ stage: 'download', pct: Math.min(100, Math.round((done / q.size) * 100)) }); });
    onProgress?.({ stage: 'unzip', pct: 100 });
    await unzipFull(path.join(tmp, f.name), stage);
    const root = path.join(stage, 'SysPulse'), appDir = path.join(root, 'resources', 'app');
    const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
    if (pkg.version !== info.latest) throw new Error(`the update is version ${pkg.version}, not ${info.latest}`);
    for (const x of [path.join(root, 'SysPulse.exe'), path.join(root, 'icudtl.dat'), path.join(appDir, pkg.main || 'src/main.js'), path.join(appDir, 'tools')]) if (!fs.existsSync(x)) throw new Error('the update is incomplete');
    return { stage, full: true, root, version: pkg.version };
  } catch (e) {
    rmrf(stage);
    throw e;
  } finally {
    rmrf(tmp);
  }
}

// Step 3 for the full zip. Everything of SysPulse is moved to syspulse-old and the new files take its place (only names that
// are in the new version, so other files in that folder stay as they are). If a move fails, all of it goes back. And if the new
// SysPulse doesn't start (it deletes update-result.txt when it does), the old one comes back too.
const GONE = ['libEGL.dll', 'libGLESv2.dll']; // files of Electron 33 that newer ones don't have
function launchSwapFull({ resDir, exe, args = [], pid, root }) {
  const dir = path.dirname(resDir);
  return runAfter(`
$ErrorActionPreference = 'Stop'
$dir = ${psq(dir)}; $exe = ${psq(exe)}; $new = ${psq(root)}; $old = Join-Path $dir '${OLD}'
$mark = Join-Path $dir 'resources\\update-result.txt'
try { Wait-Process -Id ${Number(pid)} -Timeout 30 -ErrorAction Stop } catch {}
function Move-One($from, $to) { if (Test-Path -LiteralPath $from -PathType Container) { [IO.Directory]::Move($from, $to) } else { [IO.File]::Move($from, $to) } }
$script:done = @()
function Undo-All {
  for ($i = $script:done.Count - 1; $i -ge 0; $i--) {
    $d = $script:done[$i]
    for ($k = 0; $k -lt 20; $k++) { try { Move-One $d[1] $d[0]; break } catch { Start-Sleep -Milliseconds 500 } }
  }
  $script:done = @()
}
# (SysPulse.exe first: it is the one still in use if SysPulse hasn't closed yet)
$names = @('SysPulse.exe') + @(Get-ChildItem -LiteralPath $new -Force | ForEach-Object { $_.Name } | Where-Object { $_ -ne 'SysPulse.exe' }) + @(${GONE.map(psq).join(',')})
$moved = $false
$until = (Get-Date).AddSeconds(60)
while (-not $moved -and (Get-Date) -lt $until) {
  try {
    if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
    [void][IO.Directory]::CreateDirectory($old)
    foreach ($n in $names) {
      $t = Join-Path $dir $n; $o = Join-Path $old $n; $s = Join-Path $new $n
      if (Test-Path -LiteralPath $t) { Move-One $t $o; $script:done += ,@($t, $o) }
      if (Test-Path -LiteralPath $s) { Move-One $s $t; $script:done += ,@($s, $t) }
    }
    $moved = $true
  } catch { Undo-All; Start-Sleep -Milliseconds 700 }
}
function Set-Mark($r) { try { Set-Content -LiteralPath $mark -Value $r -Encoding ascii } catch {} }
Set-Mark $(if ($moved) { 'ok' } else { 'failed' })
try { ${startLine(args)} } catch {} # (a broken file: the check below brings the old one back)
if ($moved) {
  $idle = 0
  for ($k = 0; $k -lt 90 -and $idle -lt 12; $k++) {
    Start-Sleep -Seconds 1
    if (-not (Test-Path -LiteralPath $mark)) { break }
    if (Get-Process -Name SysPulse -ErrorAction SilentlyContinue) { $idle = 0 } else { $idle++ }
  }
  if ($idle -ge 12) { # it never opened: back to the old one
    try { Remove-Item -LiteralPath $mark -Force } catch {}
    Undo-All
    Set-Mark 'failed'
    ${startLine(args)}
  }
}
`);
}

// Step 3: a small PowerShell script that runs after SysPulse closes. It swaps the folders, keeps the old
// version if anything goes wrong, writes the result for the next start and opens SysPulse again.
function launchSwap({ resDir, exe, args = [], pid, keepTools }) {
  const q = psq;
  const ps = `
$ErrorActionPreference = 'Stop'
$res = ${q(resDir)}; $exe = ${q(exe)}; $keepTools = $${keepTools ? 'true' : 'false'}
$app = Join-Path $res 'app'; $old = Join-Path $res 'app-old'; $new = Join-Path $res 'app-new'
try { Wait-Process -Id ${Number(pid)} -Timeout 30 -ErrorAction Stop } catch {}
$result = 'failed'
$moved = $false
$until = (Get-Date).AddSeconds(60)
while (-not $moved -and (Get-Date) -lt $until) {
  try {
    if (Test-Path $old) { Remove-Item $old -Recurse -Force }
    Rename-Item $app 'app-old'
    $moved = $true
  } catch { Start-Sleep -Milliseconds 700 }
}
if ($moved) {
  try {
    Rename-Item $new 'app'
    if ($keepTools) { Move-Item (Join-Path $old 'tools') (Join-Path $app 'tools') }
    $result = 'ok'
  } catch {
    # put the old version back
    if (Test-Path $app) { Rename-Item $app 'app-failed' -ErrorAction SilentlyContinue }
    Rename-Item $old 'app' -ErrorAction SilentlyContinue
  }
}
try { Set-Content -LiteralPath (Join-Path $res 'update-result.txt') -Value $result -Encoding ascii } catch {}
${startLine(args)}
`;
  return runAfter(ps);
}

// ---------- both swaps: text for PowerShell, the line that opens SysPulse again, and running the script on its own
const psq = (s) => `'${String(s).replace(/'/g, "''")}'`;
const startLine = (args) => (args.length ? `Start-Process -FilePath $exe -ArgumentList ${args.map((a) => psq(`"${a}"`)).join(',')}` : 'Start-Process -FilePath $exe');
function runAfter(ps) {
  const file = path.join(os.tmpdir(), `syspulse-swap-${Date.now()}.ps1`);
  // (with a BOM, so Windows PowerShell reads folder names with Greek or other letters correctly)
  fs.writeFileSync(file, String.fromCharCode(0xfeff) + ps + 'Remove-Item -LiteralPath $PSCommandPath -ErrorAction SilentlyContinue' + String.fromCharCode(13, 10), 'utf8');
  // Started through Start-Process, so it is not SysPulse's child and keeps running after SysPulse closes.
  // Resolves once it has started (true) or couldn't (false).
  const argList = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', `"${file}"`].map(psq).join(',');
  return new Promise((resolve) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath powershell.exe -WindowStyle Hidden -ArgumentList ${argList}`],
      { stdio: 'ignore', windowsHide: true });
    p.on('error', () => resolve(false));
    p.on('exit', (code) => resolve(code === 0));
  });
}

// At start: tidy what an update left behind, and say how the last update went ('ok' / 'failed' / null)
function afterStart(resDir) {
  for (const d of ['app-old', 'app-failed', 'app-new']) rmrf(path.join(resDir, d));
  // (the old engine is big: deleted in the background, a little later)
  setTimeout(() => { for (const d of [OLD, NEW]) fs.rm(path.join(path.dirname(resDir), d), { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }, () => {}); }, 15000);
  const f = path.join(resDir, 'update-result.txt');
  try {
    const r = fs.readFileSync(f, 'utf8').trim();
    fs.unlinkSync(f);
    return r === 'ok' ? 'ok' : 'failed';
  } catch { return null; }
}

module.exports = { check, newer, prepare, launchSwap, launchSwapFull, afterStart, REPO };
