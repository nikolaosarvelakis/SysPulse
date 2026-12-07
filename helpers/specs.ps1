# SysPulse: reads the PC's hardware specs once (no temperatures) and prints them as one JSON line.
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

function Get-Gb($bytes) { if ($bytes) { [math]::Round($bytes / 1GB, 1) } else { $null } }
$out = [ordered]@{}

# ---- Windows
$os = Get-CimInstance Win32_OperatingSystem
$cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$out.os = [ordered]@{
  name = $os.Caption
  version = $cv.DisplayVersion
  build = "$($cv.CurrentBuild).$($cv.UBR)"
  installed = if ($os.InstallDate) { $os.InstallDate.ToString('yyyy-MM-dd') } else { $null }
}

# ---- CPU
$c = Get-CimInstance Win32_Processor | Select-Object -First 1
$out.cpu = [ordered]@{
  name = ($c.Name).Trim()
  cores = $c.NumberOfCores
  threads = $c.NumberOfLogicalProcessors
  baseMHz = $c.MaxClockSpeed
  l2KB = $c.L2CacheSize
  l3KB = $c.L3CacheSize
  socket = $c.SocketDesignation
}

# ---- GPUs (VRAM from the driver registry: Win32_VideoController can't show more than 4 GB)
$vram = @{}; $vbios = @{}
Get-ChildItem 'HKLM:\SYSTEM\ControlSet001\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' | ForEach-Object {
  $p = Get-ItemProperty $_.PSPath
  if ($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize') { $vram[$p.DriverDesc] = [double]$p.'HardwareInformation.qwMemorySize' }
  if ($p.DriverDesc -and $p.'HardwareInformation.BiosString') { $vbios[$p.DriverDesc] = ([string]$p.'HardwareInformation.BiosString') -replace '^Version', '' }
}
$out.gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object {
  # PCI\VEN_10DE&DEV_2F04&SUBSYS_8A231043: the last 4 digits of SUBSYS = who built the card (1043 = ASUS)
  $sub = [regex]::Match([string]$_.PNPDeviceID, 'SUBSYS_([0-9A-F]{4})([0-9A-F]{4})')
  [ordered]@{
    name = $_.Name
    cardVendorId = if ($sub.Success) { $sub.Groups[2].Value } else { $null }
    cardModelId = if ($sub.Success) { $sub.Groups[1].Value } else { $null }
    vbios = $vbios[$_.Name]
    vramGB = Get-Gb ($(if ($vram[$_.Name]) { $vram[$_.Name] } else { [double]$_.AdapterRAM }))
    driver = $_.DriverVersion
    driverDate = if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { $null }
    resolution = if ($_.CurrentHorizontalResolution) { "$($_.CurrentHorizontalResolution) x $($_.CurrentVerticalResolution)" } else { $null }
    refreshHz = $_.CurrentRefreshRate
  }
})

# ---- RAM
$mods = @(Get-CimInstance Win32_PhysicalMemory)
# RAM type: SMBIOS numbers (incl. the LPDDR4 / LPDDR5 soldered in many laptops); older PCs only fill MemoryType
$ramTypes = @{ 18 = 'DDR'; 19 = 'DDR2'; 20 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4'; 27 = 'LPDDR'; 28 = 'LPDDR2'; 29 = 'LPDDR3'; 30 = 'LPDDR4'; 34 = 'DDR5'; 35 = 'LPDDR5' }
$oldTypes = @{ 20 = 'DDR'; 21 = 'DDR2'; 24 = 'DDR3'; 26 = 'DDR4' }
$m1 = $mods | Select-Object -First 1
$rt = $ramTypes[[int]$m1.SMBIOSMemoryType]
if (-not $rt) { $rt = $oldTypes[[int]$m1.MemoryType] }
$out.ram = [ordered]@{
  totalGB = Get-Gb (($mods | Measure-Object Capacity -Sum).Sum)
  type = $rt
  modules = @($mods | ForEach-Object {
    [ordered]@{
      slot = $_.DeviceLocator
      sizeGB = Get-Gb $_.Capacity
      speed = $_.Speed
      configured = $_.ConfiguredClockSpeed
      maker = ($_.Manufacturer).Trim()
      part = ($_.PartNumber).Trim()
    }
  })
}

# ---- Motherboard + BIOS
$mb = Get-CimInstance Win32_BaseBoard
$bios = Get-CimInstance Win32_BIOS
$out.board = [ordered]@{
  maker = $mb.Manufacturer
  model = $mb.Product
  version = $mb.Version
  bios = $bios.SMBIOSBIOSVersion
  biosVendor = $bios.Manufacturer
  biosDate = if ($bios.ReleaseDate) { $bios.ReleaseDate.ToString('yyyy-MM-dd') } else { $null }
}

# ---- The PC itself: maker, model, laptop or desktop
$cs = Get-CimInstance Win32_ComputerSystem
$csp = Get-CimInstance Win32_ComputerSystemProduct
$chassis = @((Get-CimInstance Win32_SystemEnclosure).ChassisTypes)
# Makers leave placeholders like "To be filled by O.E.M." in empty fields: treat them as empty
function Clean($v) {
  $s = ([string]$v).Trim()
  if (-not $s -or $s -match '^(to be filled.*|default string|system (product name|version|serial number|sku.*)|not applicable|none|n/?a|0+|0123456789|x+)$' ) { return $null }
  return $s
}
$out.system = [ordered]@{
  maker = Clean $cs.Manufacturer
  model = Clean $cs.Model               # Lenovo puts a code here (e.g. 83DG)...
  name = Clean $csp.Version             # ...and the real name here (e.g. Legion 5 16IRX9)
  family = Clean $cs.SystemFamily
  sku = Clean $cs.SystemSKUNumber       # exact version / product number (e.g. HP 8L4R5EA)
  serial = Clean $bios.SerialNumber     # Service Tag / serial: the maker's site finds the exact laptop with it
  laptop = ($cs.PCSystemType -eq 2) -or [bool]($chassis | Where-Object { @(8, 9, 10, 11, 12, 14, 18, 21, 30, 31, 32) -contains [int]$_ })
}

# ---- Drives
$media = @{ 3 = 'HDD'; 4 = 'SSD'; 5 = 'SCM' }
$bus = @{ 7 = 'USB'; 11 = 'SATA'; 17 = 'NVMe'; 8 = 'RAID' }
$diskDrives = @(Get-CimInstance Win32_DiskDrive)
# One query for all storage-controller drivers (asking per drive is very slow)
$ctrlDrivers = @(Get-CimInstance Win32_PnPSignedDriver -Filter "DeviceClass='SCSIADAPTER' OR DeviceClass='HDC'")
$out.drives = @(Get-CimInstance -Namespace root\Microsoft\Windows\Storage -ClassName MSFT_PhysicalDisk | ForEach-Object {
  # The driver that runs the drive = the driver of its controller (NVMe or SATA)
  $drv = $null
  $disk = $diskDrives | Where-Object Index -eq ([int]$_.DeviceId)
  if ($disk) {
    $parent = (Get-PnpDeviceProperty -InstanceId $disk.PNPDeviceID -KeyName DEVPKEY_Device_Parent).Data
    if ($parent) { $drv = $ctrlDrivers | Where-Object { $_.DeviceID -eq $parent } | Select-Object -First 1 }
  }
  [ordered]@{
    driver = if ($drv) { $drv.DeviceName } else { $null }
    driverBy = if ($drv) { $drv.DriverProviderName } else { $null }
    driverVersion = if ($drv) { $drv.DriverVersion } else { $null }
    driverDate = if ($drv -and $drv.DriverDate) { $drv.DriverDate.ToString('yyyy-MM-dd') } else { $null }
    name = $_.FriendlyName
    sizeGB = Get-Gb $_.Size
    type = $media[[int]$_.MediaType]
    bus = $bus[[int]$_.BusType]
    firmware = $_.FirmwareVersion
  }
})

# ---- Monitors
# (+ how it is connected and its physical size; a laptop's own screen shows as "internal" / "embedded")
$conn = @{}; $size = @{}
Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorConnectionParams | ForEach-Object { $conn[$_.InstanceName] = [int64]$_.VideoOutputTechnology }
Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorBasicDisplayParams | ForEach-Object { $size[$_.InstanceName] = @([int]$_.MaxHorizontalImageSize, [int]$_.MaxVerticalImageSize) }
$out.monitors = @(Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorID | ForEach-Object {
  $dec = { param($a) if ($a) { -join ($a | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ }) } }
  $sz = $size[$_.InstanceName]
  [ordered]@{
    name = (& $dec $_.UserFriendlyName)
    maker = (& $dec $_.ManufacturerName)
    product = (& $dec $_.ProductCodeID)
    year = $_.YearOfManufacture
    conn = $conn[$_.InstanceName]
    widthCm = if ($sz) { $sz[0] } else { $null }
    heightCm = if ($sz) { $sz[1] } else { $null }
  }
})

# ---- Network adapters (physical only)
$out.network = @(Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter=True' | Where-Object { $_.PNPDeviceID -notmatch '^ROOT|^SWD' } | ForEach-Object {
  [ordered]@{ name = $_.Name; speedMbps = if ($_.Speed -and $_.Speed -lt 1e12) { [math]::Round($_.Speed / 1e6) } else { $null } }
})

# ---- Corsair devices plugged in by USB (iCUE hub, AIO, keyboard, headset…)
$out.corsairUsb = [bool](Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE '%VID_1B1C%'" | Select-Object -First 1)

[Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 5))
