# Third-party software

SysPulse includes or uses the following software. Each one keeps its own license.

| Software | Where | License | Source |
|---|---|---|---|
| LibreHardwareMonitor (and the libraries that come with it) | `tools/lhm/` | Mozilla Public License 2.0 | https://github.com/LibreHardwareMonitor/LibreHardwareMonitor |
| Intel PresentMon | `tools/presentmon/` | MIT License, © Intel Corporation | https://github.com/GameTechDev/PresentMon |
| Electron | installed by `npm install`, bundled in the portable zip | MIT License | https://github.com/electron/electron |
| Chart.js | installed by `npm install` | MIT License | https://github.com/chartjs/Chart.js |
| jsQR | `src/ui/phone/jsqr.js` | Apache License 2.0 | https://github.com/cozmo/jsQR |
| qrcode-generator | `src/ui/qrcode.js` | MIT License, © Kazuhiko Arase | https://github.com/kazuhikoarase/qrcode-generator |
| Figtree, Inter and Poppins (fonts) | `src/ui/fonts/` | SIL Open Font License 1.1 (texts next to the fonts) | https://fonts.google.com |
| MiSans (font, by Xiaomi) | bundled in the portable zip and the Android app, not in this repository | MiSans Font License | https://hyperos.mi.com/font |

PawnIO (the driver LibreHardwareMonitor uses for CPU temperature and motherboard fans) is **not** included:
you install it yourself from https://pawnio.eu.

The files in `tools/` are the unmodified releases of those projects. Their full source code and license texts are
available at the links above.
