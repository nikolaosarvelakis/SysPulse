# Starts SysPulse as administrator (needed for FPS, CPU temperature and motherboard fans).
$app = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $app 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $exe)) {
  Write-Host 'Electron is missing. Run "npm install" in the pc-monitor folder first.'
  Read-Host 'Press Enter to close'
  exit 1
}
try {
  Start-Process -FilePath $exe -ArgumentList "`"$app`"" -Verb RunAs -ErrorAction Stop
} catch {
  # You pressed "No" on the Windows prompt: start without administrator rights
  Start-Process -FilePath $exe -ArgumentList "`"$app`""
}
