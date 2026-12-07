# Puts an .ico inside an .exe (replaces the exe's own icon) with Windows' own functions — no extra tools.
# Used by build-portable.ps1 so SysPulse.exe shows the SysPulse icon instead of Electron's.
#   powershell -File helpers\set-exe-icon.ps1 -Exe dist\SysPulse\SysPulse.exe -Ico assets\syspulse.ico
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Ico)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static class ExeIcon {
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string path, IntPtr file, uint flags);
  [DllImport("kernel32.dll")] static extern bool FreeLibrary(IntPtr h);
  delegate bool EnumNameProc(IntPtr h, IntPtr type, IntPtr name, IntPtr param);
  delegate bool EnumLangProc(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr param);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool EnumResourceNames(IntPtr h, IntPtr type, EnumNameProc cb, IntPtr param);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool EnumResourceLanguages(IntPtr h, IntPtr type, IntPtr name, EnumLangProc cb, IntPtr param);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string file, bool deleteAll);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool UpdateResource(IntPtr h, IntPtr type, string name, ushort lang, byte[] data, uint size);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);

  const int RT_ICON = 3, RT_GROUP_ICON = 14;

  public static string Set(string exe, string ico) {
    // 1. which icon group the exe already has (its name / number and language), and which icon numbers are used
    IntPtr lib = LoadLibraryEx(exe, IntPtr.Zero, 0x2 /* as data file */);
    if (lib == IntPtr.Zero) throw new Exception("Cannot open " + exe);
    string groupName = null; int groupId = 1; ushort lang = 1033; bool found = false;
    int maxIconId = 0;
    EnumResourceNames(lib, (IntPtr)RT_GROUP_ICON, (h, t, n, p) => {
      if (found) return false;
      if (((long)n >> 16) == 0) groupId = (int)n; else groupName = Marshal.PtrToStringUni(n);
      EnumResourceLanguages(h, t, n, (h2, t2, n2, l, p2) => { lang = l; return false; }, IntPtr.Zero);
      found = true;
      return false;
    }, IntPtr.Zero);
    EnumResourceNames(lib, (IntPtr)RT_ICON, (h, t, n, p) => { if (((long)n >> 16) == 0) maxIconId = Math.Max(maxIconId, (int)n); return true; }, IntPtr.Zero);
    FreeLibrary(lib);

    // 2. read the .ico: a list of images (each becomes one RT_ICON) + the directory (becomes the RT_GROUP_ICON)
    byte[] f = File.ReadAllBytes(ico);
    int count = BitConverter.ToUInt16(f, 4);
    var group = new MemoryStream();
    var w = new BinaryWriter(group);
    w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)count);
    var images = new List<byte[]>();
    for (int i = 0; i < count; i++) {
      int e = 6 + i * 16;
      int size = BitConverter.ToInt32(f, e + 8), offset = BitConverter.ToInt32(f, e + 12);
      byte[] img = new byte[size];
      Array.Copy(f, offset, img, 0, size);
      images.Add(img);
      w.Write(f, e, 12);                              // width, height, colours, reserved, planes, bit count, size
      w.Write((ushort)(maxIconId + 1 + i));           // the RT_ICON number it is stored under
    }

    // 3. write: the new images under fresh numbers, then the icon group (same name / language as before)
    IntPtr u = BeginUpdateResource(exe, false);
    if (u == IntPtr.Zero) throw new Exception("BeginUpdateResource failed: " + Marshal.GetLastWin32Error());
    for (int i = 0; i < images.Count; i++)
      if (!UpdateResource(u, (IntPtr)RT_ICON, (IntPtr)(maxIconId + 1 + i), lang, images[i], (uint)images[i].Length))
        throw new Exception("UpdateResource (icon) failed: " + Marshal.GetLastWin32Error());
    byte[] g = group.ToArray();
    bool ok = groupName != null
      ? UpdateResource(u, (IntPtr)RT_GROUP_ICON, groupName, lang, g, (uint)g.Length)
      : UpdateResource(u, (IntPtr)RT_GROUP_ICON, (IntPtr)groupId, lang, g, (uint)g.Length);
    if (!ok) throw new Exception("UpdateResource (group) failed: " + Marshal.GetLastWin32Error());
    if (!EndUpdateResource(u, false)) throw new Exception("EndUpdateResource failed: " + Marshal.GetLastWin32Error());
    return string.Format("icon group {0} (language {1}): {2} images", groupName ?? groupId.ToString(), lang, count);
  }
}
'@

[ExeIcon]::Set((Resolve-Path $Exe).Path, (Resolve-Path $Ico).Path)
