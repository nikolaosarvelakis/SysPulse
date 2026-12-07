# SysPulse

**A PC monitor for Windows, made for gaming.** See your temperatures, usage, power, fans, drives and FPS live,
put an overlay on top of your game, record your gaming sessions and compare them — and find out whether your
processor or your graphics card is holding your games back.

**[⬇ Download the latest version](../../releases/latest)** — unzip it and open `SysPulse.exe`. Nothing is installed.

## What it offers

- **Live readings** — CPU / GPU temperatures, usage, clocks, power, RAM and VRAM, every second.
- **FPS** — FPS, 1% low and frame time of the game you're playing.
- **In-game overlay** — small boxes on your game (FPS, temperatures, latency…), placed where you want.
- **Sessions** — record a game session with one key, then read its charts and its graphics settings, or compare two sessions.
- **Bottleneck** — is the processor or the graphics card the limit, at 1080p, 1440p and 4K, measured against your screen's Hz or the game's FPS limit.
- **Fans, Drives, Laptop** — every fan, SSD health and temperature, battery charge and health.
- **Setup** — shows what works on your PC and how to fix what doesn't.

It only **reads** sensors. It never changes fan speeds, clocks or BIOS settings.

## Screenshots

### Dashboard
![Dashboard](docs/screenshots/01-dashboard.png)

### Temperatures
![Temperatures](docs/screenshots/02-temperatures.png)

### Usage
![Usage](docs/screenshots/03-usage.png)

### FPS
![FPS](docs/screenshots/04-fps.png)

### Bottleneck
![Bottleneck](docs/screenshots/05-bottleneck.png)

### Fans
![Fans](docs/screenshots/06-fans.png)

### Drives
![Drives](docs/screenshots/07-drives.png)

### Sessions
![Sessions](docs/screenshots/08-sessions.png)

### A recorded session
![A recorded session](docs/screenshots/09-session.png)

### Specs
![Specs](docs/screenshots/10-specs.png)

### In-game overlay
![Overlay](docs/screenshots/11-overlay.png)

### Setup
![Setup](docs/screenshots/12-setup.png)

### On a laptop — battery
![Laptop](docs/screenshots/13-laptop.png)

### On a laptop — Setup
![Laptop setup](docs/screenshots/14-laptop-setup.png)

## Good to know

- Windows 10 / 11, 64-bit.
- SysPulse asks for **administrator rights** when it starts: FPS, CPU temperature, fans and drives need them.
- CPU temperature and motherboard fans also need the free **[PawnIO](https://pawnio.eu)** driver — the Setup page shows how.
- The app isn't code-signed, so Windows may warn the first time: **More info → Run anyway**.
- Your settings and sessions stay on your PC, in `%APPDATA%\SysPulse`.

## Run from the source

You need [Node.js](https://nodejs.org) (LTS).

```powershell
npm install
npm start
```

For FPS and the sensors, start it as administrator: double-click **Start SysPulse.bat**.
Build the portable zip with `powershell -ExecutionPolicy Bypass -File helpers\build-portable.ps1`.

## Built with

[Electron](https://www.electronjs.org), [Chart.js](https://www.chartjs.org),
[LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) (sensors) and
[Intel PresentMon](https://github.com/GameTechDev/PresentMon) (FPS). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
