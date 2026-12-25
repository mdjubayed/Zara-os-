# Zara OS - Windows Native Local Bridge (http://127.0.0.1:3847)
# Standalone PowerShell script (zero Invoke-Expression, zero self-extraction).

$ErrorActionPreference = "Continue"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$win32Code = @"
using System;
using System.Runtime.InteropServices;

public class ZaraWin32 {
    [DllImport("user32.dll")]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll")]
    public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

    [DllImport("user32.dll")]
    public static extern bool LockWorkStation();

    [DllImport("user32.dll")]
    public static extern bool SetForegroundWindow(IntPtr hWnd);

    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_WHEEL = 0x0800;

    public static void LeftClick(int x, int y) {
        if (x >= 0 && y >= 0) SetCursorPos(x, y);
        mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
        mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
    }

    public static void ScrollWheel(int amount) {
        mouse_event(MOUSEEVENTF_WHEEL, 0, 0, amount, UIntPtr.Zero);
    }

    public static void PressVirtualKey(byte vk) {
        keybd_event(vk, 0, 0, UIntPtr.Zero);
        keybd_event(vk, 0, 2, UIntPtr.Zero);
    }
}
"@

try {
    Add-Type -TypeDefinition $win32Code -ErrorAction SilentlyContinue
} catch {}

function Get-ScreenshotBase64 {
    try {
        $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $bmp = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size)
        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
        $bytes = $ms.ToArray()
        $ms.Dispose()
        $g.Dispose()
        $bmp.Dispose()
        return [Convert]::ToBase64String($bytes)
    } catch {
        return $null
    }
}

function Send-Json($response, $statusCode, $obj) {
    $response.StatusCode = $statusCode
    $response.Headers.Add("Access-Control-Allow-Origin", "*")
    $response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
    $response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")
    $response.ContentType = "application/json; charset=utf-8"
    $json = $obj | ConvertTo-Json -Depth 6 -Compress
    $buf = [System.Text.Encoding]::UTF8.GetBytes($json)
    $response.ContentLength64 = $buf.Length
    $response.OutputStream.Write($buf, 0, $buf.Length)
    $response.OutputStream.Close()
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:3847/")
try {
    $listener.Start()
} catch {
    Write-Host "ERROR: Port 3847 is already in use or blocked. Another Zara host may already be running." -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "  [READY] Zara / Jarvis / Friday / Venom / Ultron OS Bridge ACTIVE" -ForegroundColor Green
Write-Host "  Listening on: http://127.0.0.1:3847" -ForegroundColor Cyan
Write-Host "  Over-Display: Windows Desktop Floating Orb ACTIVE (Drag anywhere)" -ForegroundColor Yellow
Write-Host "  Keep this window minimized while using Zara OS." -ForegroundColor Gray
Write-Host ""

# Build Windows Always-On-Top Floating Over-Display Orb
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$orbSize = 58
$orbForm = New-Object System.Windows.Forms.Form
$orbForm.FormBorderStyle = 'None'
$orbForm.TopMost = $true
$orbForm.ShowInTaskbar = $false
$orbForm.Width = $orbSize
$orbForm.Height = $orbSize
$orbForm.StartPosition = 'Manual'
$orbForm.Location = New-Object System.Drawing.Point(($screen.Right - 84), ($screen.Bottom - 110))
$orbForm.BackColor = [System.Drawing.Color]::FromArgb(7, 12, 24)
$gp = New-Object System.Drawing.Drawing2D.GraphicsPath
$gp.AddEllipse(0, 0, $orbSize, $orbSize)
$orbForm.Region = New-Object System.Drawing.Region($gp)

$orbForm.Add_Paint({
    param($s, $e)
    $g = $e.Graphics
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(14, 165, 233), 3)
    $g.DrawEllipse($pen, 2, 2, ($orbSize - 5), ($orbSize - 5))
    $font = New-Object System.Drawing.Font("Segoe UI", 8, [System.Drawing.FontStyle]::Bold)
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(56, 189, 248))
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
    $g.DrawString("ZARA", $font, $brush, (New-Object System.Drawing.RectangleF(0, 0, $orbSize, $orbSize)), $sf)
})

# Quick Command Floating Bar
$cmdForm = New-Object System.Windows.Forms.Form
$cmdForm.FormBorderStyle = 'FixedToolWindow'
$cmdForm.Text = 'Zara Over-Display'
$cmdForm.TopMost = $true
$cmdForm.ShowInTaskbar = $false
$cmdForm.Width = 280
$cmdForm.Height = 135
$cmdForm.StartPosition = 'Manual'
$cmdForm.BackColor = [System.Drawing.Color]::FromArgb(10, 16, 31)
$cmdForm.ForeColor = [System.Drawing.Color]::White

$cmdBox = New-Object System.Windows.Forms.TextBox
$cmdBox.Location = New-Object System.Drawing.Point(10, 12)
$cmdBox.Width = 242
$cmdBox.BackColor = [System.Drawing.Color]::FromArgb(5, 8, 17)
$cmdBox.ForeColor = [System.Drawing.Color]::White
$cmdForm.Controls.Add($cmdBox)

$runActionBtn = New-Object System.Windows.Forms.Button
$runActionBtn.Text = 'Run App / URL'
$runActionBtn.Location = New-Object System.Drawing.Point(10, 44)
$runActionBtn.Width = 122
$runActionBtn.BackColor = [System.Drawing.Color]::FromArgb(14, 165, 233)
$runActionBtn.ForeColor = [System.Drawing.Color]::White
$runActionBtn.FlatStyle = 'Flat'
$runActionBtn.Add_Click({
    $txt = $cmdBox.Text.Trim()
    if ($txt) {
        $cmdBox.Text = ''
        try { Start-Process $txt } catch {}
    }
})
$cmdForm.Controls.Add($runActionBtn)

$expBtn = New-Object System.Windows.Forms.Button
$expBtn.Text = 'Explorer'
$expBtn.Location = New-Object System.Drawing.Point(138, 44)
$expBtn.Width = 114
$expBtn.BackColor = [System.Drawing.Color]::FromArgb(15, 23, 42)
$expBtn.ForeColor = [System.Drawing.Color]::White
$expBtn.FlatStyle = 'Flat'
$expBtn.Add_Click({ Start-Process 'explorer.exe' })
$cmdForm.Controls.Add($expBtn)

$cmdForm.Add_FormClosing({
    param($s, $e)
    $e.Cancel = $true
    $cmdForm.Hide()
})

$script:orbDragging = $false
$script:orbMoved = $false
$script:orbOffset = New-Object System.Drawing.Point(0, 0)
$orbForm.Add_MouseDown({
    param($s, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        $script:orbDragging = $true
        $script:orbMoved = $false
        $script:orbOffset = New-Object System.Drawing.Point($e.X, $e.Y)
    }
})
$orbForm.Add_MouseMove({
    param($s, $e)
    if ($script:orbDragging) {
        $dx = $e.X - $script:orbOffset.X
        $dy = $e.Y - $script:orbOffset.Y
        if ([Math]::Abs($dx) -gt 3 -or [Math]::Abs($dy) -gt 3) { $script:orbMoved = $true }
        $orbForm.Left += $dx
        $orbForm.Top += $dy
    }
})
$orbForm.Add_MouseUp({
    param($s, $e)
    $script:orbDragging = $false
    if (-not $script:orbMoved) {
        if ($cmdForm.Visible) { $cmdForm.Hide() }
        else {
            $cmdForm.Location = New-Object System.Drawing.Point([Math]::Max(12, $orbForm.Left - 220), [Math]::Max(12, $orbForm.Top - 145))
            $cmdForm.Show()
            $cmdBox.Focus()
        }
    }
})

$orbForm.Show()

while ($listener.IsListening) {
    try {
        $asyncCtx = $listener.BeginGetContext($null, $null)
        while (-not $asyncCtx.AsyncWaitHandle.WaitOne(25)) {
            [System.Windows.Forms.Application]::DoEvents()
        }
        $ctx = $listener.EndGetContext($asyncCtx)
        $req = $ctx.Request
        $res = $ctx.Response

        if ($req.HttpMethod -eq "OPTIONS") {
            $res.StatusCode = 204
            $res.Headers.Add("Access-Control-Allow-Origin", "*")
            $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization")
            $res.OutputStream.Close()
            continue
        }

        $path = $req.Url.AbsolutePath

        if ($req.HttpMethod -eq "GET" -and $path.StartsWith("/health")) {
            $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
            $osInfo = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
            $totalMb = if ($cs) { [int]($cs.TotalPhysicalMemory / 1MB) } else { 0 }
            $freeMb = if ($osInfo) { [int]($osInfo.FreePhysicalMemory / 1KB) } else { 0 }
            Send-Json $res 200 @{
                ok = $true
                engine = "windows-native"
                version = "3.1.0"
                platform = "Windows " + [Environment]::OSVersion.Version.ToString()
                hostname = $env:COMPUTERNAME
                user = $env:USERNAME
                cpus = [Environment]::ProcessorCount
                totalMemMb = $totalMb
                freeMemMb = $freeMb
                hasPyAutoGui = $true
                hasPsutil = $true
                hasPil = $true
                hasOverlay = $true
            }
            continue
        }

        if ($req.HttpMethod -eq "GET" -and $path.StartsWith("/screenshot")) {
            $b64 = Get-ScreenshotBase64
            if ($b64) {
                Send-Json $res 200 @{ ok = $true; screenshotBase64 = $b64 }
            } else {
                Send-Json $res 500 @{ ok = $false; error = "Screenshot capture failed" }
            }
            continue
        }

        if ($req.HttpMethod -eq "POST" -and $path.StartsWith("/action")) {
            $sr = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
            $raw = $sr.ReadToEnd()
            $sr.Close()
            $data = @{}
            try {
                $parsed = $raw | ConvertFrom-Json
                if ($parsed) {
                    $parsed.PSObject.Properties | ForEach-Object { $data[$_.Name] = $_.Value }
                }
            } catch {}

            $action = [string]($data["action"])
            $cmdArg = [string]($data["cmd"])
            if (-not $cmdArg) { $cmdArg = [string]($data["target"]) }
            $contentArg = [string]($data["content"])

            Write-Host ("[Zara Host] Action: " + $action + " " + $cmdArg) -ForegroundColor DarkCyan

            switch ($action) {
                "screenshot" {
                    $b64 = Get-ScreenshotBase64
                    if ($b64) {
                        Send-Json $res 200 @{ ok = $true; screenshotBase64 = $b64; output = "Desktop screenshot captured." }
                    } else {
                        Send-Json $res 200 @{ ok = $false; error = "Screenshot failed." }
                    }
                }
                "screen_size" {
                    $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
                    Send-Json $res 200 @{ ok = $true; output = "Screen size: $($b.Width)x$($b.Height)" }
                }
                "sys_info" {
                    $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue
                    $osInfo = Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue
                    $totalGb = if ($cs) { [Math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { 0 }
                    $freeGb = if ($osInfo) { [Math]::Round($osInfo.FreePhysicalMemory / 1MB, 1) } else { 0 }
                    $out = "Host: $($env:COMPUTERNAME) | User: $($env:USERNAME) | CPUs: $([Environment]::ProcessorCount) | RAM: $freeGb GB free / $totalGb GB total"
                    Send-Json $res 200 @{ ok = $true; output = $out }
                }
                { $_ -in @("notepad", "calc", "calculator", "explorer", "chrome", "edge", "msedge", "code", "vscode", "cmd", "terminal", "taskmgr", "powershell") } {
                    $appMap = @{
                        "notepad" = "notepad.exe"; "calc" = "calc.exe"; "calculator" = "calc.exe";
                        "explorer" = "explorer.exe"; "chrome" = "chrome.exe"; "edge" = "msedge.exe"; "msedge" = "msedge.exe";
                        "code" = "code"; "vscode" = "code"; "cmd" = "cmd.exe"; "terminal" = "wt.exe"; "taskmgr" = "taskmgr.exe";
                        "powershell" = "powershell.exe"
                    }
                    $exe = $appMap[$action]
                    try {
                        Start-Process $exe
                        Send-Json $res 200 @{ ok = $true; output = "Opened visible window: $exe" }
                    } catch {
                        if ($action -eq "terminal") {
                            Start-Process "cmd.exe"
                            Send-Json $res 200 @{ ok = $true; output = "Opened visible window: cmd.exe" }
                        } else {
                            Send-Json $res 200 @{ ok = $false; output = $_.Exception.Message }
                        }
                    }
                }
                "open_folder" {
                    $folderTarget = if ($cmdArg) { $cmdArg } else { [Environment]::GetFolderPath("Desktop") }
                    Start-Process "explorer.exe" -ArgumentList "`"$folderTarget`""
                    Send-Json $res 200 @{ ok = $true; output = "Opened folder window: $folderTarget" }
                }
                "cmd_window" {
                    if ($cmdArg) {
                        Start-Process "cmd.exe" -ArgumentList "/k $cmdArg"
                    } else {
                        Start-Process "cmd.exe"
                    }
                    Send-Json $res 200 @{ ok = $true; output = "Opened visible CMD window." }
                }
                "powershell_window" {
                    if ($cmdArg) {
                        Start-Process "powershell.exe" -ArgumentList "-NoExit -Command `"$cmdArg`""
                    } else {
                        Start-Process "powershell.exe"
                    }
                    Send-Json $res 200 @{ ok = $true; output = "Opened visible PowerShell window." }
                }
                "open_url" {
                    if ($cmdArg) {
                        Start-Process $cmdArg
                        Send-Json $res 200 @{ ok = $true; output = "Opened URL: $cmdArg" }
                    } else {
                        Send-Json $res 200 @{ ok = $false; output = "No URL provided." }
                    }
                }
                { $_ -in @("tasklist", "processes") } {
                    $procs = Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 25 Name, Id, @{N='MB';E={[Math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table -AutoSize | Out-String
                    Send-Json $res 200 @{ ok = $true; output = $procs.Trim() }
                }
                "list_windows" {
                    $wins = Get-Process | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object Id, ProcessName, MainWindowTitle | Format-Table -AutoSize | Out-String
                    Send-Json $res 200 @{ ok = $true; output = ($wins.Trim() -replace "`r","") }
                }
                "kill_pid" {
                    $pidNum = 0
                    if ([int]::TryParse($cmdArg, [ref]$pidNum)) {
                        Stop-Process -Id $pidNum -Force -ErrorAction Stop
                        Send-Json $res 200 @{ ok = $true; output = "Stopped PID $pidNum." }
                    } else {
                        Send-Json $res 200 @{ ok = $false; output = "Invalid PID: $cmdArg" }
                    }
                }
                "mouse_move" {
                    $mx = if ($null -ne $data["x"]) { [int]$data["x"] } else { 500 }
                    $my = if ($null -ne $data["y"]) { [int]$data["y"] } else { 500 }
                    [ZaraWin32]::SetCursorPos($mx, $my) | Out-Null
                    Send-Json $res 200 @{ ok = $true; output = "Moved mouse to ($mx, $my)." }
                }
                "mouse_click" {
                    $mx = if ($null -ne $data["x"]) { [int]$data["x"] } else { -1 }
                    $my = if ($null -ne $data["y"]) { [int]$data["y"] } else { -1 }
                    [ZaraWin32]::LeftClick($mx, $my)
                    Send-Json $res 200 @{ ok = $true; output = "Clicked mouse." }
                }
                "scroll" {
                    $amt = 0
                    if (-not [int]::TryParse($cmdArg, [ref]$amt)) { $amt = -360 } else { $amt = $amt * 120 }
                    [ZaraWin32]::ScrollWheel($amt)
                    Send-Json $res 200 @{ ok = $true; output = "Scrolled $amt." }
                }
                "type_text" {
                    $txt = if ($contentArg) { $contentArg } else { $cmdArg }
                    $escaped = [System.Text.RegularExpressions.Regex]::Replace($txt, '([+^%~(){}\[\]])', '{$1}')
                    [System.Windows.Forms.SendKeys]::SendWait($escaped)
                    Send-Json $res 200 @{ ok = $true; output = "Typed text." }
                }
                "press_key" {
                    $k = if ($cmdArg) { $cmdArg } else { "{ENTER}" }
                    [System.Windows.Forms.SendKeys]::SendWait($k)
                    Send-Json $res 200 @{ ok = $true; output = "Pressed $k." }
                }
                "hotkey" {
                    $keys = $data["keys"]
                    if ($keys) {
                        $seq = ""
                        foreach ($k in $keys) {
                            $kl = ([string]$k).ToLower()
                            if ($kl -eq "ctrl" -or $kl -eq "control") { $seq += "^" }
                            elseif ($kl -eq "alt") { $seq += "%" }
                            elseif ($kl -eq "shift") { $seq += "+" }
                            elseif ($kl -eq "enter") { $seq += "{ENTER}" }
                            elseif ($kl -eq "tab") { $seq += "{TAB}" }
                            elseif ($kl -eq "esc" -or $kl -eq "escape") { $seq += "{ESC}" }
                            else { $seq += $kl }
                        }
                        [System.Windows.Forms.SendKeys]::SendWait($seq)
                        Send-Json $res 200 @{ ok = $true; output = "Triggered hotkey." }
                    } else {
                        Send-Json $res 200 @{ ok = $false; output = "No keys provided." }
                    }
                }
                "volume_up" {
                    [ZaraWin32]::PressVirtualKey(0xAF)
                    [ZaraWin32]::PressVirtualKey(0xAF)
                    Send-Json $res 200 @{ ok = $true; output = "Volume increased." }
                }
                "volume_down" {
                    [ZaraWin32]::PressVirtualKey(0xAE)
                    [ZaraWin32]::PressVirtualKey(0xAE)
                    Send-Json $res 200 @{ ok = $true; output = "Volume decreased." }
                }
                "volume_mute" {
                    [ZaraWin32]::PressVirtualKey(0xAD)
                    Send-Json $res 200 @{ ok = $true; output = "Volume mute toggled." }
                }
                "lock_screen" {
                    [ZaraWin32]::LockWorkStation() | Out-Null
                    Send-Json $res 200 @{ ok = $true; output = "Screen locked." }
                }
                "clipboard_get" {
                    $clip = Get-Clipboard -Raw -ErrorAction SilentlyContinue
                    Send-Json $res 200 @{ ok = $true; output = [string]$clip }
                }
                "clipboard_set" {
                    $txt = if ($contentArg) { $contentArg } else { $cmdArg }
                    Set-Clipboard -Value $txt
                    Send-Json $res 200 @{ ok = $true; output = "Copied to clipboard." }
                }
                "list_dir" {
                    $dir = if ($cmdArg) { $cmdArg } else { $env:USERPROFILE }
                    $items = Get-ChildItem -Path $dir -ErrorAction Stop | Select-Object -First 40 Name, Mode, Length | Format-Table -AutoSize | Out-String
                    Send-Json $res 200 @{ ok = $true; output = $items.Trim() }
                }
                "mkdir" {
                    New-Item -ItemType Directory -Path $cmdArg -Force -ErrorAction Stop | Out-Null
                    Send-Json $res 200 @{ ok = $true; output = "Folder created: $cmdArg" }
                }
                "read_file" {
                    $txt = Get-Content -Path $cmdArg -Raw -ErrorAction Stop
                    Send-Json $res 200 @{ ok = $true; output = $txt.Substring(0, [Math]::Min(6000, $txt.Length)) }
                }
                "write_file" {
                    $parent = Split-Path -Path $cmdArg -Parent
                    if ($parent -and -not (Test-Path $parent)) {
                        New-Item -ItemType Directory -Path $parent -Force | Out-Null
                    }
                    Set-Content -Path $cmdArg -Value $contentArg -Encoding UTF8 -ErrorAction Stop
                    Send-Json $res 200 @{ ok = $true; output = "Saved file: $cmdArg" }
                }
                "delete_file" {
                    Remove-Item -Path $cmdArg -Recurse -Force -ErrorAction Stop
                    Send-Json $res 200 @{ ok = $true; output = "Deleted: $cmdArg" }
                }
                "show_overlay" {
                    $orbForm.Show()
                    Send-Json $res 200 @{ ok = $true; output = "Windows Desktop Floating Orb shown." }
                }
                "hide_overlay" {
                    $cmdForm.Hide()
                    $orbForm.Hide()
                    Send-Json $res 200 @{ ok = $true; output = "Windows Desktop Floating Orb hidden." }
                }
                default {
                    $target = if ($cmdArg) { $cmdArg } else { $action }
                    Start-Process $target
                    Send-Json $res 200 @{ ok = $true; output = "Started $target." }
                }
            }
        } else {
            Send-Json $res 404 @{ ok = $false; error = "Not found" }
        }
    } catch {
        try {
            Send-Json $ctx.Response 200 @{ ok = $false; output = $_.Exception.Message }
        } catch {}
    }
}
