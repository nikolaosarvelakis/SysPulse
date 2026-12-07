# SysPulse

A PC monitor for Windows, made for gaming: live temperatures, usage, power, fans, drives and **FPS**, an
**in-game overlay**, recorded **gaming sessions** you can compare, and a **Bottleneck** page that tells you
whether your processor or your graphics card holds your games back.

![Dashboard](docs/screenshots/dashboard.png)

## What it does

- **Dashboard, Temperatures, Usage** — CPU / GPU temperatures, load, clocks, power, RAM and VRAM, updated every second.
- **FPS** — frames per second, 1% low and frame time of the game in the foreground (measured with Intel PresentMon).
- **In-game overlay** — small boxes on top of your game (FPS, temperatures, latency, …). Drag items into a 4×4 grid in the corner you like; mouse clicks go through it.
- **Sessions** — record a gaming session (button or hotkey) and read it later: charts, the game's graphics settings, screenshots, and side-by-side comparison of two sessions.
- **Bottleneck** — per resolution (1080p / 1440p / 4K): is the processor or the graphics card the limit, measured against *your* target (your screen's Hz or the game's FPS limit), with upgrade ideas for desktops.
- **Fans, Drives, Laptop** — motherboard fans, SSD temperature / health / data written, battery charge, wear and history.
- **Specs** — your parts, with an optional green / yellow / red rating.
- **Setup** — shows what works on this PC, what doesn't, and how to fix it. Includes a short guide.

| FPS | Bottleneck |
|---|---|
| ![FPS](docs/screenshots/fps.png) | ![Bottleneck](docs/screenshots/bottleneck.png) |
| **A recorded session** | **Overlay settings** |
| ![Session](docs/screenshots/session.png) | ![Overlay](docs/screenshots/overlay.png) |
| **Specs** | **Setup** |
| ![Specs](docs/screenshots/specs.png) | ![Setup](docs/screenshots/setup.png) |

## Download

Get **SysPulse-portable.zip** from the [Releases](../../releases) page, right-click it → **Extract All**, and open
**SysPulse.exe**. Nothing is installed.

- Windows 10 / 11, 64-bit.
- SysPulse asks for **administrator rights** every time it starts: FPS, CPU temperature, fans and drives need them.
- CPU temperature and motherboard fans also need the free **[PawnIO](https://pawnio.eu)** driver — the Setup page shows how.
- The app only **reads** sensors. It never changes fan speeds, clocks or BIOS settings.
- It isn't code-signed, so Windows SmartScreen may warn the first time ("More info" → "Run anyway").

Your settings and sessions are kept in `%APPDATA%\SysPulse`.

## Run from the source

You need [Node.js](https://nodejs.org) (LTS).

```powershell
npm install
npm start
```

For FPS and the sensors, start it as administrator: double-click **Start SysPulse.bat**.

Build the portable zip (→ `dist\SysPulse-portable.zip`):

```powershell
powershell -ExecutionPolicy Bypass -File helpers\build-portable.ps1
```

## Built with

[Electron](https://www.electronjs.org), [Chart.js](https://www.chartjs.org),
[LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) (sensors) and
[Intel PresentMon](https://github.com/GameTechDev/PresentMon) (FPS). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
