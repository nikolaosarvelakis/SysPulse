# SysPulse sensor helper
# Reads hardware sensors with LibreHardwareMonitorLib and prints one JSON line per second.
# It also reports which program is in the foreground (used to pick the game for FPS).
param(
  [string]$LhmDir = (Join-Path $PSScriptRoot '..\tools\lhm'),
  [int]$IntervalMs = 1000,
  [switch]$Once
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CpFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  public static uint Pid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
}
'@

$ok = $true
$err = $null
try {
  # Files unzipped from a download carry a "came from the internet" mark, and .NET refuses to load
  # such DLLs with LoadFrom. Remove the mark (best effort) and use UnsafeLoadFrom, which ignores it.
  try { Get-ChildItem $LhmDir -Recurse | Unblock-File -ErrorAction SilentlyContinue } catch {}
  Get-ChildItem (Join-Path $LhmDir '*.dll') | ForEach-Object {
    try { [void][System.Reflection.Assembly]::UnsafeLoadFrom($_.FullName) } catch {}
  }
  $computer = New-Object LibreHardwareMonitor.Hardware.Computer
  $computer.IsCpuEnabled = $true
  $computer.IsGpuEnabled = $true
  $computer.IsMotherboardEnabled = $true
  $computer.IsControllerEnabled = $true
  $computer.IsMemoryEnabled = $true
  # drives (SSD / NVMe: temperature, health, data written, speed) and the laptop battery
  $computer.IsStorageEnabled = $true
  try { $computer.IsBatteryEnabled = $true } catch {}
  $computer.Open()
} catch {
  $ok = $false
  $err = $_.Exception.Message
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$wanted = @('Temperature','Load','Fan','Control','Clock','Power','Data','SmallData','Throughput','Level')
$batteryOnly = @('Energy','Current','Voltage','TimeSpan') # (the motherboard has dozens of voltages: not needed)

function Read-HwNode($hw, $list) {
  $type = [string]$hw.HardwareType
  # Hard disks (spinning) are NOT read: asking them for their health can wake them up when they sleep.
  # SSD / NVMe are read (their health data is only refreshed about once a minute by the library).
  if ($type -eq 'Storage' -and ([string]$hw.Identifier -like '/hdd/*' -or $hw.GetType().Name -match 'HardDisk|HDD')) { return }
  $hw.Update()
  foreach ($s in $hw.Sensors) {
    $t = [string]$s.SensorType
    if ($wanted -notcontains $t -and -not ($type -eq 'Battery' -and $batteryOnly -contains $t)) { continue }
    if ($null -eq $s.Value) { continue }
    $v = [double]$s.Value
    if ([double]::IsNaN($v)) { continue }
    $item = [ordered]@{
      hw   = [string]$hw.HardwareType
      hn   = $hw.Name
      n    = $s.Name
      t    = $t
      v    = [math]::Round($v, 2)
      id   = [string]$s.Identifier
    }
    if ($t -eq 'Control' -and $null -ne $s.Control) {
      try { $item.m = [string]$s.Control.ControlMode } catch {}
    }
    $list.Add($item)
  }
  foreach ($sub in $hw.SubHardware) { Read-HwNode $sub $list }
}

# One "static" line first: BIOS, motherboard, CPU and GPU names (they don't change)
$static = [ordered]@{}
try {
  $b = Get-CimInstance Win32_BIOS
  $static.bios = [string]$b.SMBIOSBIOSVersion
  $static.biosVendor = [string]$b.Manufacturer
  if ($b.ReleaseDate) { $static.biosDate = $b.ReleaseDate.ToString('yyyy-MM-dd') }
} catch {}
try { $mb = Get-CimInstance Win32_BaseBoard; $static.board = ("{0} {1}" -f $mb.Manufacturer, $mb.Product).Trim() } catch {}
try { $static.cpu = ((Get-CimInstance Win32_Processor | Select-Object -First 1).Name).Trim() } catch {}
try { $static.gpu = ((Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name) -join ', ') } catch {}
try { $static.ramGB = [math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB, 1) } catch {}
# RAM speed (it doesn't change while you play): MT/s as Windows reports it; the real clock is half (DDR = 2 transfers per tick)
try {
  $mods = @(Get-CimInstance Win32_PhysicalMemory)
  $static.ramSticks = $mods.Count
  $m1 = $mods | Select-Object -First 1
  $static.ramMTs = $(if ([int]$m1.ConfiguredClockSpeed -gt 0) { [int]$m1.ConfiguredClockSpeed } else { $null }) # (0 = not reported, e.g. some laptops)
  $static.ramRatedMTs = $(if ([int]$m1.Speed -gt 0) { [int]$m1.Speed } else { $null })
  # RAM type: SMBIOS numbers (laptops often have soldered LPDDR4 / LPDDR5); older PCs only fill the old MemoryType field
  $static.ramType = @{ 18 = 'DDR'; 19 = 'DDR2'; 20 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 27 = 'LPDDR'; 28 = 'LPDDR2'; 29 = 'LPDDR3'; 30 = 'LPDDR4'; 34 = 'DDR5'; 35 = 'LPDDR5' }[[int]$m1.SMBIOSMemoryType]
  if (-not $static.ramType) { $static.ramType = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4' }[[int]$m1.MemoryType] }
} catch {}
# Drives (for the whole-PC power estimate): how many SSDs / NVMe / hard disks
try {
  $pd = @(Get-CimInstance -Namespace root\Microsoft\Windows\Storage -ClassName MSFT_PhysicalDisk)
  # (MediaType 3 = HDD, 4 = SSD; when Windows doesn't know (0), a SATA drive without "SSD" in its name is a hard disk)
  $static.drives = @($pd | ForEach-Object {
    if ([int]$_.BusType -eq 17) { 'nvme' } elseif ([int]$_.MediaType -eq 3) { 'hdd' } elseif ([int]$_.MediaType -eq 4 -or $_.FriendlyName -match 'SSD|NVMe') { 'ssd' } else { 'hdd' }
  })
  # the names Windows gives the drives (used when the sensor library only knows "NVMe SSD")
  $static.driveNames = @($pd | ForEach-Object {
    $nv = [int]$_.BusType -eq 17
    [ordered]@{ name = ([string]$_.FriendlyName).Trim(); bus = $(if ($nv) { 'nvme' } else { 'sata' }); ssd = ($nv -or [int]$_.MediaType -eq 4 -or $_.FriendlyName -match 'SSD|NVMe') }
  })
} catch {}
# Laptop or desktop? (PCSystemType 2 = mobile; chassis types 8-14, 18, 21, 30-32 = portable / laptop / notebook / tablet)
try {
  $cs = Get-CimInstance Win32_ComputerSystem
  $static.pcMaker = ([string]$cs.Manufacturer).Trim()
  $static.pcModel = ([string]$cs.Model).Trim()
  # Lenovo: the model field is a code (e.g. 83DG); the real name is in the product "version"
  $ver = ([string](Get-CimInstance Win32_ComputerSystemProduct).Version).Trim()
  if ($static.pcMaker -match 'lenovo' -and $ver -and $ver -notmatch '^(none|to be filled|default)') { $static.pcModel = $ver }
  $chassis = @((Get-CimInstance Win32_SystemEnclosure).ChassisTypes)
  $static.laptop = ($cs.PCSystemType -eq 2) -or [bool]($chassis | Where-Object { @(8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32) -contains [int]$_ })
} catch {}
# Laptop battery (once): its design capacity, today's full capacity and charge cycles, from Windows
Add-Type -AssemblyName System.Windows.Forms
$hasBattery = [string][System.Windows.Forms.SystemInformation]::PowerStatus.BatteryChargeStatus -notmatch 'NoSystemBattery|Unknown'
if ($hasBattery) {
  $bat = [ordered]@{}
  try { $b = Get-CimInstance Win32_Battery | Select-Object -First 1; $bat.name = ([string]$b.Name).Trim(); $bat.chemistry = [int]$b.Chemistry } catch {}
  try { $bat.designWh = [math]::Round(((Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData | Select-Object -First 1).DesignedCapacity) / 1000, 1) } catch {}
  try { $bat.fullWh = [math]::Round(((Get-CimInstance -Namespace root\wmi -ClassName BatteryFullChargedCapacity | Select-Object -First 1).FullChargedCapacity) / 1000, 1) } catch {}
  try { $bat.cycles = [int](Get-CimInstance -Namespace root\wmi -ClassName BatteryCycleCount | Select-Object -First 1).CycleCount } catch {}
  try { $bat.maker = ([string](Get-CimInstance -Namespace root\wmi -ClassName BatteryStaticData | Select-Object -First 1).ManufactureName).Trim() } catch {}
  $static.battery = $bat
}
[Console]::Out.WriteLine((@{ static = $static } | ConvertTo-Json -Compress -Depth 3))
[Console]::Out.Flush()

while ($true) {
  $list = New-Object System.Collections.Generic.List[object]
  if ($ok) {
    try { foreach ($hw in $computer.Hardware) { Read-HwNode $hw $list } } catch { $err = $_.Exception.Message }
  }
  $fg = 0
  try { $fg = [CpFg]::Pid() } catch {}
  $out = [ordered]@{ ok = $ok; admin = $isAdmin; err = $err; fg = $fg; sensors = $list }
  # plugged in or on battery, charge %, time left (Windows, every second — almost free)
  if ($hasBattery) {
    try {
      $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
      $out.pw = [ordered]@{ ac = ([string]$ps.PowerLineStatus -eq 'Online'); pct = [math]::Round($ps.BatteryLifePercent * 100); sec = [int]$ps.BatteryLifeRemaining; state = [string]$ps.BatteryChargeStatus }
    } catch {}
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
  if ($Once) { break }
  Start-Sleep -Milliseconds $IntervalMs
}
