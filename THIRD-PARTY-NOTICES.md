# Third-party software

SysPulse includes or uses the following software. Each one keeps its own license.

| Software | Where | License | Source |
|---|---|---|---|
| LibreHardwareMonitor (and the libraries that come with it) | `tools/lhm/` | Mozilla Public License 2.0 | https://github.com/LibreHardwareMonitor/LibreHardwareMonitor |
| Intel PresentMon | `tools/presentmon/` | MIT License, © Intel Corporation | https://github.com/GameTechDev/PresentMon |
| Electron | installed by `npm install`, bundled in the portable zip | MIT License | https://github.com/electron/electron |
| Chart.js | installed by `npm install` | MIT License | https://github.com/chartjs/Chart.js |

PawnIO (the driver LibreHardwareMonitor uses for CPU temperature and motherboard fans) is **not** included:
you install it yourself from https://pawnio.eu.

The files in `tools/` are the unmodified releases of those projects. Their full source code and license texts are
available at the links above.
