# Builds a portable SysPulse: dist\SysPulse\ (a folder) and dist\SysPulse-portable.zip.
# Another PC only needs to unzip it and double-click "Start SysPulse.bat" - no Node, no install.
# -Electron: another Electron folder to build with (default: the one in node_modules)
param([string]$Electron = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $Electron) { $Electron = Join-Path $root 'node_modules\electron' }
$dist = Join-Path $root 'dist'
$out = Join-Path $dist 'SysPulse'
$zip = Join-Path $dist 'SysPulse-portable.zip'

Write-Host 'Cleaning old build...'
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
if (Test-Path $zip) { Remove-Item $zip -Force }
Get-ChildItem $dist -Filter 'SysPulse-update-*.zip' -ErrorAction SilentlyContinue | Remove-Item -Force
Get-ChildItem $dist -Filter 'SysPulse-tools-*.zip' -ErrorAction SilentlyContinue | Remove-Item -Force
New-Item -ItemType Directory -Force $out | Out-Null

Write-Host 'Copying Electron (the app engine)...'
Copy-Item (Join-Path $Electron 'dist\*') $out -Recurse
Rename-Item (Join-Path $out 'electron.exe') 'SysPulse.exe'
# the SysPulse icon on SysPulse.exe itself (in Explorer, the taskbar, Alt+Tab) instead of Electron's
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'set-exe-icon.ps1') -Exe (Join-Path $out 'SysPulse.exe') -Ico (Join-Path $root 'assets\syspulse.ico')
$defaultApp = Join-Path $out 'resources\default_app.asar'
if (Test-Path $defaultApp) { Remove-Item $defaultApp -Force }
# Chromium's translations for 50+ languages (~40 MB): the app is in English, so keep only English (+ Greek)
Get-ChildItem (Join-Path $out 'locales') -Filter '*.pak' | Where-Object { $_.Name -notin 'en-US.pak', 'el.pak' } | Remove-Item -Force

Write-Host 'Copying SysPulse...'
$app = Join-Path $out 'resources\app'
New-Item -ItemType Directory -Force $app | Out-Null
$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
foreach ($dir in 'tools', 'assets') { Copy-Item (Join-Path $root $dir) $app -Recurse }
# src: everything except what the app doesn't use
$skip = 'appcolors.js', 'appcolors.json', 'previews'
New-Item -ItemType Directory -Force (Join-Path $app 'src\ui') | Out-Null
Get-ChildItem (Join-Path $root 'src') | Where-Object { $_.Name -notin ($skip + 'ui') } | Copy-Item -Destination (Join-Path $app 'src') -Recurse
Get-ChildItem (Join-Path $root 'src\ui') | Where-Object { $_.Name -notin $skip } | Copy-Item -Destination (Join-Path $app 'src\ui') -Recurse
New-Item -ItemType Directory -Force (Join-Path $app 'helpers') | Out-Null
foreach ($f in 'sensors.ps1', 'specs.ps1') { Copy-Item (Join-Path $root "helpers\$f") (Join-Path $app 'helpers') }
$chart = Join-Path $app 'node_modules\chart.js\dist'
New-Item -ItemType Directory -Force $chart | Out-Null
Copy-Item (Join-Path $root 'node_modules\chart.js\dist\chart.umd.js') $chart
Copy-Item (Join-Path $root 'node_modules\chart.js\LICENSE.md') (Join-Path $app 'node_modules\chart.js') -ErrorAction SilentlyContinue
# LibreHardwareMonitor: SysPulse only uses its library (LibreHardwareMonitorLib.dll + what it needs).
# Its own window app, charts, startup-task helper, translations and debug files are not needed.
$lhm = Join-Path $app 'tools\lhm'
foreach ($f in 'LibreHardwareMonitor.exe', 'LibreHardwareMonitor.exe.config', 'Aga.Controls.dll', 'OxyPlot.dll', 'OxyPlot.WindowsForms.dll', 'Microsoft.Win32.TaskScheduler.dll') {
  Remove-Item (Join-Path $lhm $f) -Force -ErrorAction SilentlyContinue
}
Get-ChildItem $lhm -Include '*.pdb', '*.xml' -Recurse | Remove-Item -Force
Get-ChildItem $lhm -Directory | Remove-Item -Recurse -Force
# the browser-preview mock data is not needed in the real app
Remove-Item (Join-Path $app 'src\ui\mock.js') -ErrorAction SilentlyContinue
Set-Content (Join-Path $app 'src\ui\mock.js') '// (empty in the portable build)' -Encoding ascii

# Fingerprint of the tools: "Update now" only downloads the tools again when this changes
$toolsDir = Join-Path $app 'tools'
$sha = [Security.Cryptography.SHA256]::Create()
$list = Get-ChildItem $toolsDir -Recurse -File | ForEach-Object { $_.FullName.Substring($toolsDir.Length + 1).Replace('\', '/').ToLower() + ':' + (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() } | Sort-Object
$toolsHash = ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes(($list -join "`n"))) | ForEach-Object { $_.ToString('x2') }) -join ''
$electronVer = (Get-Content (Join-Path $Electron 'package.json') -Raw | ConvertFrom-Json).version
$min = [ordered]@{ name = $pkg.name; productName = $pkg.productName; version = $pkg.version; description = $pkg.description; main = $pkg.main; electron = $electronVer; toolsHash = $toolsHash }
[IO.File]::WriteAllText((Join-Path $app 'package.json'), ($min | ConvertTo-Json))

Write-Host 'Writing the start file and the read-me...'
$bat = @'
@echo off
rem Opens SysPulse. It asks Windows for administrator rights itself (needed for FPS, CPU temperature and fans).
start "" "%~dp0SysPulse.exe"
'@
[IO.File]::WriteAllText((Join-Path $out 'Start SysPulse.bat'), $bat.Replace("`n", "`r`n"))
$readme = @'
SysPulse - PC monitor with an in-game overlay
==============================================

How to start
1. First unzip it: right-click the zip file -> "Extract All..." -> "Extract".
   (Don't start it from inside the zip: it won't work there.)
2. In the new folder, double-click "Start SysPulse.bat" and press "Yes" when Windows asks for administrator rights.
   SysPulse asks for administrator rights every time it opens - press "Yes".
   (Without them the app still opens, but FPS, CPU temperature, fans and drives stay empty.)
3. Inside the app, open "Setup" and press "Create desktop shortcut" to get a SysPulse icon on your desktop.

CPU temperature and motherboard fans
- They need the free PawnIO driver (used by LibreHardwareMonitor).
- Setup -> "Open PawnIO page" -> download PawnIO_setup.exe -> install -> restart SysPulse.

Needs: Windows 10 or 11 (64-bit). Nothing else to install.

What is inside
- LibreHardwareMonitor (open source, MPL 2.0) reads temperatures and fans.
- Intel PresentMon (MIT) measures FPS.
- Electron runs the app.
SysPulse only READS sensors. It never changes fan speeds, clocks or BIOS settings.
Your settings and sessions are saved in %APPDATA%\SysPulse.
'@
[IO.File]::WriteAllText((Join-Path $out 'README.txt'), $readme.Replace("`n", "`r`n"))

Write-Host 'Zipping (this takes a minute)...'
Compress-Archive -Path $out -DestinationPath $zip -CompressionLevel Optimal
$size = [math]::Round((Get-Item $zip).Length / 1MB)
Write-Host "Done: $zip ($size MB)"

# The two small files for "Update now" (they go on the GitHub release next to the zip):
#   SysPulse-update-e<Electron major>.zip = resources\app without the tools;  SysPulse-tools-<fingerprint>.zip = the tools
Write-Host 'Making the update files...'
$stage = Join-Path $dist 'update-stage'
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
Get-ChildItem $app | Where-Object { $_.Name -ne 'tools' } | ForEach-Object { Copy-Item $_.FullName $stage -Recurse }
$major = $electronVer.Split('.')[0]
$upd = Join-Path $dist "SysPulse-update-e$major.zip"
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $upd -CompressionLevel Optimal
# The same file for people whose SysPulse still runs on an older Electron: they get the new app first, and it then
# offers the newer Electron itself (see src\updates.js). All of these files go on the release.
foreach ($old in 33) { if ($old -ne [int]$major) { Copy-Item $upd (Join-Path $dist "SysPulse-update-e$old.zip") } }
Remove-Item $stage -Recurse -Force
$tz = Join-Path $dist ('SysPulse-tools-' + $toolsHash.Substring(0, 12) + '.zip')
Compress-Archive -Path $toolsDir -DestinationPath $tz -CompressionLevel Optimal
Write-Host ("Update files: {0} ({1} KB), {2} ({3} KB)" -f (Split-Path $upd -Leaf), [math]::Round((Get-Item $upd).Length / 1KB), (Split-Path $tz -Leaf), [math]::Round((Get-Item $tz).Length / 1KB))
