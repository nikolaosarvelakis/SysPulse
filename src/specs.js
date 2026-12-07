// Reads the PC's hardware specs once (helpers/specs.ps1) and keeps a copy in specs.json.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

function loadSpecs(dataDir) {
  const cache = path.join(dataDir, 'specs.json');
  const script = path.join(__dirname, '..', 'helpers', 'specs.ps1');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], { windowsHide: true, timeout: 60000, maxBuffer: 1 << 20 }, (err, stdout) => {
      try {
        const specs = JSON.parse(String(stdout).trim().replace(/^﻿/, ''));
        specs.readAt = Date.now();
        fs.writeFileSync(cache, JSON.stringify(specs));
        resolve(specs);
      } catch {
        try {
          resolve(JSON.parse(fs.readFileSync(cache, 'utf8'))); // last good copy
        } catch {
          resolve(null);
        }
      }
    });
  });
}

module.exports = { loadSpecs };
