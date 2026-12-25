// node android/build.js [--test]: makes assets/phone/SysPulse.apk with Google's own tools, no other libraries inside.
// --test makes a copy for the virtual phone that can be looked into (its own name, never for the real phone).
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const here = __dirname, root = path.join(here, '..'), test = process.argv.includes('--test');
const sdk = process.env.ANDROID_SDK || path.join(require('os').homedir(), 'android-sdk'), tools = path.join(sdk, 'build-tools', '36.0.0'), platform = path.join(sdk, 'platforms', 'android-35', 'android.jar');
const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin') : '', { pageFiles, pagesVersion } = require('../src/phonelink');
const version = test && process.env.VERSION || pagesVersion(); // src/ui/phone/version.json: raise it when the pages change, and phones take them from the PC
const run = (file, args) => execFileSync(file, args, { stdio: ['ignore', 'pipe', 'inherit'] });
const jar = (name, args) => run(path.join(java, 'java'), ['-cp', path.join(tools, 'lib', name), ...args]);
const work = path.join(here, test ? 'work-test' : 'work'), at = (...p) => path.join(work, ...p);
fs.rmSync(work, { recursive: true, force: true }); for (const d of ['res', 'classes', 'dex', 'assets/web']) fs.mkdirSync(at(d), { recursive: true });

// The key that says "this is the same app". Without it a new APK cannot go over the old one, so it is never made again if it exists.
const keyFile = path.join(here, 'key', 'syspulse.p12'), wordFile = path.join(here, 'key', 'password.txt');
if (!fs.existsSync(keyFile)) {
  fs.mkdirSync(path.dirname(keyFile), { recursive: true }); fs.writeFileSync(wordFile, crypto.randomBytes(24).toString('base64url'), { flag: 'wx' });
  run(path.join(java, 'keytool'), ['-genkeypair', '-keystore', keyFile, '-storetype', 'PKCS12', '-storepass:file', wordFile, '-alias', 'syspulse', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '14600', '-dname', 'CN=SysPulse']);
}
// the pages, the same ones the PC shows
for (const [name, file] of pageFiles()) { fs.mkdirSync(path.dirname(at('assets/web', name)), { recursive: true }); fs.copyFileSync(file, at('assets/web', name)); }
fs.writeFileSync(at('assets/pages.json'), JSON.stringify({ version: test && process.env.PAGES || version, ...(test && process.env.UPDATE_HOME ? { home: process.env.UPDATE_HOME } : {}) }));
// (a test build may read its updates from this PC, without https)
const manifest = at('AndroidManifest.xml'); fs.writeFileSync(manifest, fs.readFileSync(path.join(here, 'AndroidManifest.xml'), 'utf8').replace('usesCleartextTraffic="false"', `usesCleartextTraffic="${!!(test && process.env.UPDATE_HOME)}"`));
const [a, b, c] = version.split('.').map(Number); // (+ 100000: the versions before the first release counted up to 1.14.0, and Android takes only a higher number)
run(path.join(tools, 'aapt2'), ['compile', '--dir', path.join(here, 'res'), '-o', at('res')]);
run(path.join(tools, 'aapt2'), ['link', '-o', at('a.apk'), '-I', platform, '--manifest', manifest, '--java', at('gen'), '--min-sdk-version', '29', '--target-sdk-version', '35',
  '--version-code', String(100000 + a * 10000 + b * 100 + c), '--version-name', version, ...(test ? ['--debug-mode', '--rename-manifest-package', 'io.syspulse.test'] : []), ...fs.readdirSync(at('res')).map(f => at('res', f))]);
const src = path.join(here, 'src/io/syspulse/phone');
run(path.join(java, 'javac'), ['--release', '11', '-Xlint:-options', '-cp', platform, '-d', at('classes'), at('gen', 'io/syspulse/phone/R.java'), ...fs.readdirSync(src).map(f => path.join(src, f))]);
const classes = path.join(at('classes'), 'io/syspulse/phone');
jar('d8.jar', ['com.android.tools.r8.D8', '--release', '--min-api', '29', '--lib', platform, '--output', at('dex'), ...fs.readdirSync(classes).map(f => path.join(classes, f))]);
// jar and not aapt2 for the pages: on Windows aapt2 writes web\\app.js, which Android does not find
run(path.join(java, 'jar'), ['--update', '--no-manifest', '--file', at('a.apk'), '-C', at('dex'), 'classes.dex', '-C', work, 'assets']);
run(path.join(tools, 'zipalign'), ['-f', '4', at('a.apk'), at('b.apk')]);
const out = test ? path.join(root, 'dist', 'SysPulse-phone-test.apk') : path.join(root, 'assets', 'phone', 'SysPulse.apk'); fs.mkdirSync(path.dirname(out), { recursive: true });
jar('apksigner.jar', ['com.android.apksigner.ApkSignerTool', 'sign', '--ks', keyFile, '--ks-pass', 'file:' + wordFile, '--ks-key-alias', 'syspulse', '--out', at('c.apk'), at('b.apk')]);
jar('apksigner.jar', ['com.android.apksigner.ApkSignerTool', 'verify', at('c.apk')]);
fs.copyFileSync(at('c.apk'), out); fs.rmSync(work, { recursive: true, force: true });
// what the PC tells the phones about it, so they can update themselves (+ what the last versions brought)
const whole = fs.readFileSync(out); fs.writeFileSync(out.replace(/\.apk$/, '.json'), JSON.stringify({ version, size: whole.length, sha256: crypto.createHash('sha256').update(whole).digest('hex'), notes: require('../src/ui/phone/changes').CHANGES.slice(0, 5) }));
console.log(out, version, Math.round(fs.statSync(out).size / 1024) + ' KB');
