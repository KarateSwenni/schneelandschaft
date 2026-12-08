# Listet sichtbare Fenster (Position/Groesse) als JSON-Zeilen.
# Wird von windows-watcher.js per -EncodedCommand gestartet.
# __EXCLUDE_PID__ und __INTERVAL_MS__ werden vor dem Start ersetzt.

$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class SnowWin
{
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr ctx);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, int flags);
    [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out RECT r, int size);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hWnd, int attr, out int val, int size);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    private static readonly string[] IgnoredClasses = new string[] {
        "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd",
        "DV2ControlHost", "Windows.UI.Core.CoreWindow", "ForegroundStaging",
        "MultitaskingViewFrame", "TaskListThumbnailWnd", "XamlExplorerHostIslandWindow"
    };

    public static bool EnableDpiAwareness()
    {
        try { return SetProcessDpiAwarenessContext(new IntPtr(-4)); }
        catch { return false; }
    }

    public static int ScreenWidth() { return GetSystemMetrics(0); }
    public static int ScreenHeight() { return GetSystemMetrics(1); }

    /// True, wenn das aktive Fenster den kompletten Monitor ausfuellt
    /// (Vollbildmodus). Maximierte Fenster decken nur den Arbeitsbereich ab
    /// und zaehlen deshalb nicht als Vollbild.
    public static bool IsForegroundFullscreen(int excludePid)
    {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return false;
        if (!IsWindowVisible(h) || IsIconic(h)) return false;
        if (IsIgnoredClass(h)) return false;

        uint pid;
        GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)excludePid) return false;

        int cloaked;
        if (DwmGetWindowAttribute(h, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return false;

        RECT r;
        if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0)
        {
            if (!GetWindowRect(h, out r)) return false;
        }

        IntPtr mon = MonitorFromWindow(h, 2); // MONITOR_DEFAULTTONEAREST
        MONITORINFO mi = new MONITORINFO();
        mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(mon, ref mi)) return false;
        RECT m = mi.rcMonitor;

        const int tol = 4;
        return r.Left <= m.Left + tol && r.Top <= m.Top + tol &&
               r.Right >= m.Right - tol && r.Bottom >= m.Bottom - tol;
    }

    /// ID des aktiven Vordergrundfensters. 0, wenn keins der beobachteten
    /// Fenster den Fokus hat (Desktop, Taskleiste oder das Overlay selbst).
    public static long ForegroundId(int excludePid)
    {
        IntPtr h = GetForegroundWindow();
        if (h == IntPtr.Zero) return 0;
        if (!IsWindowVisible(h) || IsIconic(h)) return 0;
        if (IsIgnoredClass(h)) return 0;

        uint pid;
        GetWindowThreadProcessId(h, out pid);
        if (pid == (uint)excludePid) return 0;

        int cloaked;
        if (DwmGetWindowAttribute(h, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return 0;

        return h.ToInt64();
    }

    private static bool IsIgnoredClass(IntPtr hWnd)
    {
        StringBuilder sb = new StringBuilder(256);
        if (GetClassName(hWnd, sb, sb.Capacity) <= 0) return false;
        string cls = sb.ToString();
        for (int i = 0; i < IgnoredClasses.Length; i++)
        {
            if (string.Equals(cls, IgnoredClasses[i], StringComparison.Ordinal)) return true;
        }
        return false;
    }

    public static string WindowsJson(int excludePid)
    {
        List<string> items = new List<string>();

        EnumWindows(delegate(IntPtr h, IntPtr l)
        {
            if (!IsWindowVisible(h) || IsIconic(h)) return true;
            if (GetWindowTextLength(h) <= 0) return true;
            if (IsIgnoredClass(h)) return true;

            uint pid;
            GetWindowThreadProcessId(h, out pid);
            if (pid == (uint)excludePid) return true;

            int cloaked;
            if (DwmGetWindowAttribute(h, 14, out cloaked, sizeof(int)) == 0 && cloaked != 0) return true;

            RECT r;
            if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0)
            {
                if (!GetWindowRect(h, out r)) return true;
            }

            int w = r.Right - r.Left;
            int hh = r.Bottom - r.Top;
            if (w < 140 || hh < 90) return true;

            items.Add("{\"id\":" + h.ToInt64() + ",\"x\":" + r.Left + ",\"y\":" + r.Top + ",\"w\":" + w + ",\"h\":" + hh + "}");
            return true;
        }, IntPtr.Zero);

        return "[" + String.Join(",", items.ToArray()) + "]";
    }
}
"@

[void][SnowWin]::EnableDpiAwareness()

$excludePid = __EXCLUDE_PID__
$interval = __INTERVAL_MS__

while ($true) {
    try {
        $wins = [SnowWin]::WindowsJson($excludePid)
        $sw = [SnowWin]::ScreenWidth()
        $sh = [SnowWin]::ScreenHeight()
        $full = 'false'
        if ([SnowWin]::IsForegroundFullscreen($excludePid)) { $full = 'true' }
        $active = [SnowWin]::ForegroundId($excludePid)
        [Console]::Out.WriteLine('{"sw":' + $sw + ',"sh":' + $sh + ',"fullscreen":' + $full + ',"active":' + $active + ',"wins":' + $wins + '}')
        [Console]::Out.Flush()
    }
    catch {
        [Console]::Error.WriteLine($_.Exception.Message)
    }
    Start-Sleep -Milliseconds $interval
}
