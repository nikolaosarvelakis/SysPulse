# SysPulse

**A PC monitor for Windows, made for gaming.** See your temperatures, usage, power, fans, drives and FPS live,
put an overlay on top of your game, record your gaming sessions and compare them — and find out whether your
processor or your graphics card is holding your games back.

**[⬇ Download the latest version for PC](../../releases/latest)** — unzip it and open `SysPulse.exe`. No installer needed.

**[⬇ Download the latest version for your phone](../../releases/latest/download/SysPulse-phone.apk)** — an app for Android 10 or newer. On an iPhone there is nothing to download: on the PC open **Setup → SysPulse on your phone → iPhone**, scan the code, press **Connect**, then **Share → Add to Home Screen**. It gets its own icon and works while the PC is on.

**[Website](https://syspulse.pages.dev)** — a short tour of what SysPulse does.

## What it offers

- **Live readings** — CPU / GPU temperatures, usage, clocks, power, RAM and VRAM, every second.
- **FPS** — FPS, 1% low and frame time of the game you're playing.
- **In-game overlay** — FPS, temperatures, latency… on your game, in 4 styles (Boxes, Line, Panel, Cards), on the screen and in the corner you want, moved a little with the arrows if you like. On a laptop it can show the battery too.
- **Sessions** — record a game session with one key, then read its charts and its graphics settings, zoom in on its charts, leave menus, loading screens and cutscenes out of the average FPS, find a game with the search box, or compare two sessions and make a **comparison card** to share (copy it, or save it as a picture or a PDF), and keep your cards in the app to change them later.
- **Bottleneck** — is the processor or the graphics card the limit, and by how much, at 1080p, 1440p and 4K: as a hardware balance, or measured against your screen's Hz and the game's FPS limit.
- **Fans, Drives, Laptop** — every fan, SSD health and temperature, how full each drive is, battery charge and health, and about how much battery each app used.
- **On your phone** — averages and records, sessions, screen time, fans, parts and your Wrapped, over your own Wi-Fi, with widgets for the home screen. With more than one PC you choose which one it shows. An Android app, or a page with its own icon on an iPhone. It only reads, and your numbers never go to the internet.
- **Wrapped** — your most played games, highest FPS, temperatures and hours of a month, a year or the dates you pick, in cards you can keep or copy as a picture.
- **Screen time** — how long the screen is on each day, with sleep apart, and which apps and games you had in front, week by week, or jump to any date.
- **Desktop widget** — screen time, apps and temperatures on your Windows desktop, behind your windows.
- **Setup** — shows what works on your PC and how to fix what doesn't.
- **Your look** — six app colors (Standard, White, Reverse, Black, Glass, Dark glass), ten accent colours and five fonts, °C or °F, and help texts you can hide. Drag the boxes and the charts where you want them.
- **Updates** — tells you when a new version is out and what changed, and updates itself with one click (only what changed is downloaded). You can read what changed in every version, also after updating.

It only **reads** sensors. It never changes fan speeds, clocks or BIOS settings.

## Games whose graphics settings it reads

When you record a session, SysPulse also saves the game's graphics settings (quality, upscaling like DLSS,
ray tracing, frame generation, resolution), so you can see what changed between two sessions.

**Tested — checked against the game's own menus:**

- Fortnite
- GTA V Enhanced
- Battlefield 6
- Apex Legends
- Rocket League
- STAR WARS Battlefront
- STAR WARS Battlefront II
- EA SPORTS FC 26

**Read the same way, not tested in-game yet:** GTA V (Legacy), Red Dead Redemption 2, Cyberpunk 2077,
Call of Duty, Battlefield 2042, Battlefield V, Battlefield 1, Battlefield 4, NBA 2K27, NBA 2K26, NBA 2K25, Minecraft (Java), EA SPORTS FC 25,
EA SPORTS FC 24, League of Legends, Rainbow Six Siege, Forza Horizon 6, Forza Horizon 5, Forza Horizon 4.

Other Unreal Engine games: partly (resolution, display mode, FPS limit, quality levels).
Any other game: FPS, 1% low, latency and bottleneck still work — the graphics settings can be filled in by hand.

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
![Place fans](docs/screenshots/06b-place-fans.png)

### Drives
![Drives](docs/screenshots/07-drives.png)

### Sessions
![Sessions](docs/screenshots/08-sessions.png)

### A recorded session
![A recorded session](docs/screenshots/09-session.png)

### Comparison card
![Comparison card](docs/screenshots/09b-comparison-card.png)
![Saved cards](docs/screenshots/09c-saved-cards.png)

### Screen time
![Screen time](docs/screenshots/09d-screen-time.png)

### Wrapped
![Wrapped](docs/screenshots/09e-wrapped.png)

### On your phone
![Averages, widgets and sessions on a phone](docs/screenshots/30-phone.png)
![The first screen of the phone app, and choosing between two PCs](docs/screenshots/31-phone-devices.png)

### Specs
![Specs](docs/screenshots/10-specs.png)

### In-game overlay
![Overlay](docs/screenshots/11-overlay.png)

### Setup
![Setup](docs/screenshots/12-setup.png)
![Customize](docs/screenshots/12b-customize.png)

### On a laptop — battery
![Laptop](docs/screenshots/13-laptop.png)
![Where the battery went](docs/screenshots/13b-battery-apps.png)

### On a laptop — Setup
![Laptop setup](docs/screenshots/14-laptop-setup.png)

## App colors

The pictures above show **Standard**. In **Setup → Customize → App color** you can also pick White, Reverse, Black, Glass or Dark glass.
With the last two your desktop shows through on Windows 11, blurred by Windows (in these pictures a soft picture stands in for it).

### White
![White: Dashboard](docs/screenshots/15-white-dashboard.png)
![White: Fans](docs/screenshots/16-white-fans.png)
![White: Bottleneck](docs/screenshots/17-white-bottleneck.png)

### Reverse
![Reverse: Dashboard](docs/screenshots/18-reverse-dashboard.png)
![Reverse: Fans](docs/screenshots/19-reverse-fans.png)
![Reverse: Bottleneck](docs/screenshots/20-reverse-bottleneck.png)

### Black
![Black: Dashboard](docs/screenshots/21-black-dashboard.png)
![Black: Fans](docs/screenshots/22-black-fans.png)
![Black: Bottleneck](docs/screenshots/23-black-bottleneck.png)

### Glass
![Glass: Dashboard](docs/screenshots/24-glass-dashboard.png)
![Glass: Fans](docs/screenshots/25-glass-fans.png)
![Glass: Bottleneck](docs/screenshots/26-glass-bottleneck.png)

### Dark glass
![Dark glass: Dashboard](docs/screenshots/27-darkglass-dashboard.png)
![Dark glass: Fans](docs/screenshots/28-darkglass-fans.png)
![Dark glass: Bottleneck](docs/screenshots/29-darkglass-bottleneck.png)

## Good to know

- Windows 10 / 11, 64-bit.
- SysPulse asks for **administrator rights** when it starts: FPS, CPU temperature, fans and drives need them. To be asked only once, turn on **Setup → Ask for administrator rights only once**.
- The processor's temperature, watts and clock speed, the RAM temperature and the motherboard sensors (fans, temperatures) also need the free **[PawnIO](https://pawnio.eu)** driver — the Setup page shows how. Everything else works without it.
- The app isn't code-signed, so Windows may warn the first time: **More info → Run anyway**.
- Your settings and sessions stay on your PC, in `%APPDATA%\SysPulse`. A phone sees them only after it scanned the code in Setup, on the same Wi-Fi. The connection to an Android phone is encrypted. The one to an iPhone is not, so it stays off until you turn it on, and is only for your home Wi-Fi.
- SysPulse, on the PC and on the phone, asks GitHub if there is a newer version. It sends nothing about you.

## Run from the source

You need [Node.js](https://nodejs.org) (LTS).

```powershell
npm install
npm start
```

For FPS and the sensors, start it as administrator: double-click **Start SysPulse.bat**.
Build the portable zip with `powershell -ExecutionPolicy Bypass -File helpers\build-portable.ps1`.
The Android app is in `android/`: `node android/build.js` makes it, with the Android SDK in `ANDROID_SDK` and your own signing key in `android/key/` (not in this repository).

## Built with

[Electron](https://www.electronjs.org), [Chart.js](https://www.chartjs.org),
[LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor) (sensors) and
[Intel PresentMon](https://github.com/GameTechDev/PresentMon) (FPS). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
