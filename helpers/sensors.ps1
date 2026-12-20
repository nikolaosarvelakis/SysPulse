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
  [StructLayout(LayoutKind.Sequential)] public struct CI { public int cbSize; public int flags; public IntPtr hCursor; public int x; public int y; }
  [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CI p);
  // 1 = the mouse pointer is showing, 0 = hidden (most games hide it while you play and show it in their menus)
  public static int Cursor() { CI c = new CI(); c.cbSize = Marshal.SizeOf(typeof(CI)); if (!GetCursorInfo(ref c)) return -1; return (c.flags & 1) != 0 ? 1 : 0; }
}
'@

# Light watcher: is the screen on (Windows tells us, nothing is polled), the app in front,
# what each app uses on battery, and the pace SysPulse asks for (slower in the background). If it can't start, everything else still works.
try {
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
public static class CpMon {
  // ---- pace: "i 5000" on our input = one reading every 5 s, "now" = read right away
  static volatile int interval = 1000;
  static readonly AutoResetEvent wake = new AutoResetEvent(false);
  public static void Start(int ms) {
    interval = ms;
    var t = new Thread(() => {
      try {
        var r = new StreamReader(Console.OpenStandardInput());
        string l;
        while ((l = r.ReadLine()) != null) {
          l = l.Trim();
          int v;
          if (l.StartsWith("i ") && int.TryParse(l.Substring(2), out v) && v >= 250 && v <= 60000) {
            bool faster = v < interval; interval = v;
            if (faster) wake.Set();
          } else if (l == "now") wake.Set();
        }
      } catch {}
    });
    t.IsBackground = true; t.Start();
    try {
      cb = OnPower;
      var p = new SubParams { Callback = Marshal.GetFunctionPointerForDelegate(cb), Context = IntPtr.Zero };
      var g = new Guid("6fe69556-704a-47a0-8f24-c28d936fda47"); // GUID_CONSOLE_DISPLAY_STATE
      IntPtr h; PowerSettingRegisterNotification(ref g, 2, ref p, out h);
    } catch {}
  }
  public static void Wait() { wake.WaitOne(interval); }

  // ---- screen: 0 off, 1 on, 2 dimmed, -1 not known
  public static volatile int Screen = -1;
  delegate int PowerCb(IntPtr ctx, int type, IntPtr setting);
  static PowerCb cb;
  [StructLayout(LayoutKind.Sequential)] struct SubParams { public IntPtr Callback; public IntPtr Context; }
  [DllImport("powrprof.dll")] static extern uint PowerSettingRegisterNotification(ref Guid g, uint flags, ref SubParams p, out IntPtr h);
  static int OnPower(IntPtr ctx, int type, IntPtr s) {
    try { if (type == 0x8013 && s != IntPtr.Zero) { Screen = Marshal.ReadInt32(s, 20); wake.Set(); } } catch {}
    return 0;
  }

  // ---- names: "Google Chrome" instead of chrome.exe
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint a, bool i, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint f, StringBuilder s, ref int n);
  static readonly string win = Environment.GetFolderPath(Environment.SpecialFolder.Windows).ToLowerInvariant() + "\\";
  static readonly Dictionary<string, string> names = new Dictionary<string, string>();
  static readonly int me = Process.GetCurrentProcess().Id;
  static string PathOf(int pid) {
    IntPtr h = OpenProcess(0x1000, false, pid);
    if (h == IntPtr.Zero) return null;
    try { var sb = new StringBuilder(1024); int n = sb.Capacity; return QueryFullProcessImageName(h, 0, sb, ref n) ? sb.ToString() : null; }
    finally { CloseHandle(h); }
  }
  static string NameOf(string path) {
    string n;
    if (names.TryGetValue(path, out n)) return n;
    try { n = FileVersionInfo.GetVersionInfo(path).FileDescription; } catch {}
    n = n == null ? "" : n.Trim();
    if (n.Length < 2 || n.Length > 40 || n.IndexOf("BootstrapPackagedGame") >= 0) n = Path.GetFileNameWithoutExtension(path);
    if (n == "PresentMon") n = "SysPulse";
    names[path] = n;
    return n;
  }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr w, out uint pid);
  delegate bool EnumCb(IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr w, EnumCb cb, IntPtr l);
  // Store apps sit inside a frame window that belongs to Windows: look inside it for the real one
  public static string Front() {
    IntPtr w = GetForegroundWindow(); uint pid;
    GetWindowThreadProcessId(w, out pid);
    if (pid == 0) return null;
    string p = PathOf((int)pid);
    if (p == null) return null;
    if (p.EndsWith("ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) {
      uint real = 0;
      EnumChildWindows(w, (c, l) => { uint q; GetWindowThreadProcessId(c, out q); if (q != pid && q != 0) { real = q; return false; } return true; }, IntPtr.Zero);
      if (real != 0) p = PathOf((int)real) ?? p;
    }
    return NameOf(p);
  }

  // ---- what each app used since the last time: one Windows call for the processor, one for the graphics
  [DllImport("ntdll.dll")] static extern int NtQuerySystemInformation(int c, IntPtr b, int n, out int r);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhOpenQuery(string s, IntPtr u, out IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr q, string p, IntPtr u, out IntPtr c);
  [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
  [DllImport("pdh.dll", CharSet = CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr c, uint f, ref int n, ref int k, IntPtr b);
  [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr q);
  static IntPtr gq = IntPtr.Zero, gc = IntPtr.Zero;
  static Dictionary<long, long> last; static DateTime lastAt;
  public class App { public string n; public double c; public double g; public bool s; }
  public static double Seconds;
  static Dictionary<int, double> Gpu() {
    var d = new Dictionary<int, double>();
    try {
      bool first = gq == IntPtr.Zero;
      if (first) { if (PdhOpenQuery(null, IntPtr.Zero, out gq) != 0) return d; PdhAddEnglishCounter(gq, @"\GPU Engine(*)\Utilization Percentage", IntPtr.Zero, out gc); }
      if (PdhCollectQueryData(gq) != 0 || first) return d;
      int n = 0, k = 0;
      PdhGetFormattedCounterArray(gc, 0x200, ref n, ref k, IntPtr.Zero);
      if (n == 0) return d;
      IntPtr b = Marshal.AllocHGlobal(n);
      try {
        if (PdhGetFormattedCounterArray(gc, 0x200, ref n, ref k, b) != 0) return d;
        for (int i = 0; i < k; i++) {
          IntPtr it = IntPtr.Add(b, i * 24);
          if (Marshal.ReadInt32(it, 8) > 1) continue; // (no valid value)
          double v = BitConverter.Int64BitsToDouble(Marshal.ReadInt64(it, 16));
          if (!(v > 0.05)) continue;
          string s = Marshal.PtrToStringUni(Marshal.ReadIntPtr(it)); int pid;
          var f = s.Split('_');
          if (f.Length < 2 || !int.TryParse(f[1], out pid)) continue;
          double o; d.TryGetValue(pid, out o); d[pid] = Math.Min(100, o + v);
        }
      } finally { Marshal.FreeHGlobal(b); }
    } catch {}
    return d;
  }
  public static void Reset() { last = null; if (gq != IntPtr.Zero) { try { PdhCloseQuery(gq); } catch {} gq = IntPtr.Zero; } }
  // null the first time (nothing to compare with yet)
  public static App[] Apps() {
    if (IntPtr.Size != 8) return null;
    int size = 1 << 20, need; IntPtr b = Marshal.AllocHGlobal(size);
    try {
      while (NtQuerySystemInformation(5, b, size, out need) == unchecked((int)0xC0000004)) { Marshal.FreeHGlobal(b); size = Math.Max(size * 2, need + 65536); b = Marshal.AllocHGlobal(size); }
      var now = new Dictionary<long, long>(); var used = new List<KeyValuePair<int, long>>(); var sess = new Dictionary<int, int>();
      DateTime at = DateTime.UtcNow; IntPtr p = b;
      while (true) {
        int pid = (int)Marshal.ReadInt64(p, 80); long cpu = Marshal.ReadInt64(p, 40) + Marshal.ReadInt64(p, 48), key = Marshal.ReadInt64(p, 32) ^ ((long)pid << 40);
        if (pid != 0) {
          now[key] = cpu; sess[pid] = Marshal.ReadInt32(p, 100);
          long o; if (last != null) { if (!last.TryGetValue(key, out o)) o = 0; used.Add(new KeyValuePair<int, long>(pid, cpu - o)); }
        }
        int nx = Marshal.ReadInt32(p); if (nx == 0) break; p = IntPtr.Add(p, nx);
      }
      bool first = last == null; Seconds = (at - lastAt).TotalSeconds; last = now; lastAt = at;
      var gpu = Gpu();
      if (first || Seconds < 1) return null;
      var by = new Dictionary<string, App>(); double all = Seconds * 1e7 * Environment.ProcessorCount;
      foreach (var u in used) {
        double c = Math.Max(0, 100.0 * u.Value / all), g; gpu.TryGetValue(u.Key, out g);
        if (c < 0.02 && g < 0.1) continue;
        string path = PathOf(u.Key), n = path == null ? "System" : u.Key == me ? "SysPulse" : NameOf(path);
        bool sys = path == null || (sess[u.Key] == 0 && n != "SysPulse") || (path.ToLowerInvariant().StartsWith(win) && u.Key != me);
        App a; if (!by.TryGetValue(n, out a)) by[n] = a = new App { n = n, s = sys };
        a.c += c; a.g = Math.Min(100, a.g + g); a.s = a.s && sys;
      }
      var l = new List<App>(by.Values);
      l.Sort((x, y) => (y.c + y.g).CompareTo(x.c + x.g));
      if (l.Count > 30) l.RemoveRange(30, l.Count - 30);
      foreach (var a in l) { a.c = Math.Round(a.c, 2); a.g = Math.Round(a.g, 2); }
      return l.ToArray();
    } finally { Marshal.FreeHGlobal(b); }
  }
}
'@
} catch {}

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

$mon = $false
if (-not $Once) { try { [CpMon]::Start($IntervalMs); $mon = $true } catch {} }
$appsAt = [DateTime]::MinValue
$onBat = $false
while ($true) {
  $list = New-Object System.Collections.Generic.List[object]
  if ($ok) {
    try { foreach ($hw in $computer.Hardware) { Read-HwNode $hw $list } } catch { $err = $_.Exception.Message }
  }
  $fg = 0
  try { $fg = [CpFg]::Pid() } catch {}
  $cur = -1
  try { $cur = [CpFg]::Cursor() } catch {}
  $out = [ordered]@{ ok = $ok; admin = $isAdmin; err = $err; fg = $fg; cur = $cur; scr = $(if ($mon) { [CpMon]::Screen } else { -1 }); sensors = $list }
  # plugged in or on battery, charge %, time left (Windows, every second — almost free)
  if ($hasBattery) {
    try {
      $ps = [System.Windows.Forms.SystemInformation]::PowerStatus
      $out.pw = [ordered]@{ ac = ([string]$ps.PowerLineStatus -eq 'Online'); pct = [math]::Round($ps.BatteryLifePercent * 100); sec = [int]$ps.BatteryLifeRemaining; state = [string]$ps.BatteryChargeStatus }
      # on battery: the app in front, and every 30 s what each app used (plugged in: nothing of this runs)
      if ($mon -and -not $out.pw.ac) {
        $out.fgn = [CpMon]::Front()
        if (-not $onBat) { $onBat = $true; $appsAt = [DateTime]::MinValue }
        if (([DateTime]::UtcNow - $appsAt).TotalSeconds -ge 30) {
          $appsAt = [DateTime]::UtcNow
          $u = [CpMon]::Apps()
          if ($null -ne $u) {
            $out.apps = [ordered]@{ dt = [math]::Round([CpMon]::Seconds, 1); list = @($u | ForEach-Object { [ordered]@{ n = $_.n; c = $_.c; g = $_.g; s = $_.s } }) }
          }
        }
      } elseif ($onBat) { $onBat = $false; [CpMon]::Reset() }
    } catch {}
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
  if ($Once) { break }
  if ($mon) { [CpMon]::Wait() } else { Start-Sleep -Milliseconds $IntervalMs }
}
