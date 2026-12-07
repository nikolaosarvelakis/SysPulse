# Starts SysPulse (it needs administrator rights for FPS, CPU temperature and motherboard fans).
$app = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $app 'node_modules\electron\dist\electron.exe'
if (-not (Test-Path $exe)) {
  Write-Host 'Electron is missing. Run "npm install" in the pc-monitor folder first.'
  Read-Host 'Press Enter to close'
  exit 1
}
# SysPulse asks Windows for administrator rights itself when it starts
# (or, with Setup -> "Ask for administrator rights only once" on, starts with them without asking)
Start-Process -FilePath $exe -ArgumentList "`"$app`""
