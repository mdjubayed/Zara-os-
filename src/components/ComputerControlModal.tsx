import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FolderOpen,
  HardDrive,
  Laptop,
  Monitor,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { LanguageCode } from '../types/maya';

interface ComputerControlModalProps {
  open: boolean;
  lang: LanguageCode;
  onClose: () => void;
  onAnalyzeWithZara: (
    prompt: string,
    image?: { base64: string; mimeType: string; previewUrl: string }
  ) => void;
}

interface LocalEntry {
  name: string;
  kind: 'file' | 'directory';
  size?: number;
  handle: FileSystemHandle;
}

interface BridgeInfo {
  ok: boolean;
  engine?: string;
  version?: string;
  python?: string;
  hostname?: string;
  platform?: string;
  user?: string;
  cpus?: number;
  freeMemMb?: number;
  totalMemMb?: number;
  hasPyAutoGui?: boolean;
  hasPsutil?: boolean;
  hasPil?: boolean;
}

const LOCAL_BRIDGE_URL = 'http://127.0.0.1:3847';

export const PYTHON_AGENT_SCRIPT = `"""
Zara Hybrid AI OS - Universal Python PC Companion Agent (zara_pc_agent.py)
--------------------------------------------------------------------------
Runs a high-performance local automation bridge on http://127.0.0.1:3847
Provides Zara OS with complete execution powers:
- App Launching (Notepad, Calc, Chrome, VS Code, Explorer, Terminal, etc.)
- Shell / PowerShell / Bash command execution & streaming output
- Desktop screenshot capture (returns base64 JPEG directly to Zara)
- Python code evaluation on the local machine
- Process monitoring and system hardware telemetry

Usage:
  python zara_pc_agent.py
  (or: python3 zara_pc_agent.py)
Requires ONLY standard Python 3! No pip packages required.
Optional enhancements: pip install pyautogui psutil pillow
"""
import http.server
import json
import os
import platform
import subprocess
import sys
import getpass
import base64
import tempfile
from io import BytesIO

PORT = 3847

try:
    import pyautogui
    HAS_PYAUTOGUI = True
except ImportError:
    HAS_PYAUTOGUI = False

try:
    import psutil
    HAS_PSUTIL = True
except ImportError:
    HAS_PSUTIL = False

try:
    from PIL import ImageGrab
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

def take_screenshot_base64():
    """Takes a full desktop screenshot and returns base64 JPEG string"""
    if HAS_PIL:
        try:
            img = ImageGrab.grab()
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=80)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
        except Exception:
            pass

    if HAS_PYAUTOGUI:
        try:
            img = pyautogui.screenshot()
            buf = BytesIO()
            img.save(buf, format="JPEG", quality=80)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
        except Exception:
            pass

    sys_name = platform.system()
    temp_path = os.path.join(tempfile.gettempdir(), "zara_screen.jpg")

    if sys_name == "Windows":
        ps_cmd = f"""
        Add-Type -AssemblyName System.Windows.Forms;
        Add-Type -AssemblyName System.Drawing;
        $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;
        $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height;
        $g = [System.Drawing.Graphics]::FromImage($bmp);
        $g.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size);
        $bmp.Save('{temp_path}', [System.Drawing.Imaging.ImageFormat]::Jpeg);
        $g.Dispose();
        $bmp.Dispose();
        """
        try:
            flags = 0x08000000 if os.name == 'nt' else 0
            subprocess.run(["powershell", "-NoProfile", "-Command", ps_cmd], check=True, timeout=6, creationflags=flags)
            if os.path.exists(temp_path):
                with open(temp_path, "rb") as f:
                    data = base64.b64encode(f.read()).decode("utf-8")
                os.remove(temp_path)
                return data
        except Exception:
            pass

    elif sys_name == "Darwin":
        try:
            subprocess.run(["screencapture", "-x", "-t", "jpg", temp_path], check=True, timeout=5)
            if os.path.exists(temp_path):
                with open(temp_path, "rb") as f:
                    data = base64.b64encode(f.read()).decode("utf-8")
                os.remove(temp_path)
                return data
        except Exception:
            pass

    elif sys_name == "Linux":
        for tool in [["scrot", temp_path], ["import", "-window", "root", temp_path]]:
            try:
                subprocess.run(tool, check=True, timeout=5)
                if os.path.exists(temp_path):
                    with open(temp_path, "rb") as f:
                        data = base64.b64encode(f.read()).decode("utf-8")
                    os.remove(temp_path)
                    return data
            except Exception:
                continue

    return None

def launch_app(target):
    sys_name = platform.system()
    target_lower = target.lower().strip()
    
    app_map_win = {
        "notepad": "notepad.exe",
        "calc": "calc.exe",
        "calculator": "calc.exe",
        "explorer": "explorer.exe",
        "cmd": "cmd.exe",
        "terminal": "wt.exe",
        "chrome": "start chrome",
        "code": "code",
        "vscode": "code",
        "taskmgr": "taskmgr.exe",
        "tasklist": "tasklist"
    }

    if sys_name == "Windows":
        cmd = app_map_win.get(target_lower, target)
        try:
            subprocess.Popen(cmd, shell=True)
            return True, f"Launched '{target}' on Windows."
        except Exception as e:
            return False, str(e)
    elif sys_name == "Darwin":
        try:
            subprocess.Popen(["open", "-a", target])
            return True, f"Launched '{target}' on macOS."
        except Exception:
            try:
                subprocess.Popen([target])
                return True, f"Executed '{target}' on macOS."
            except Exception as e:
                return False, str(e)
    else:
        try:
            subprocess.Popen(["xdg-open", target])
            return True, f"Launched '{target}' on Linux."
        except Exception:
            try:
                subprocess.Popen([target])
                return True, f"Executed '{target}' on Linux."
            except Exception as e:
                return False, str(e)

def run_cmd(command):
    try:
        proc = subprocess.run(
            command,
            shell=True,
            capture_output=True,
            text=True,
            timeout=30
        )
        output = (proc.stdout or "") + ("\\nSTDERR:\\n" + proc.stderr if proc.stderr else "")
        return True, output.strip() or f"Command finished with exit code {proc.returncode}."
    except subprocess.TimeoutExpired:
        return False, "Command execution timed out after 30 seconds."
    except Exception as e:
        return False, str(e)

def run_python_eval(code):
    try:
        import io
        from contextlib import redirect_stdout, redirect_stderr
        f_out = io.StringIO()
        f_err = io.StringIO()
        local_scope = {"os": os, "sys": sys, "platform": platform}
        with redirect_stdout(f_out), redirect_stderr(f_err):
            try:
                res = eval(code, local_scope)
                if res is not None:
                    print(res)
            except SyntaxError:
                exec(code, local_scope)
        out = f_out.getvalue() + f_err.getvalue()
        return True, out.strip() or "Executed successfully with no printed output."
    except Exception as e:
        return False, f"Python execution error: {e}"

class ZaraHandler(http.server.BaseHTTPRequestHandler):
    def _send_cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    def do_OPTIONS(self):
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self):
        if self.path.startswith('/health'):
            self.send_response(200)
            self._send_cors()
            self.send_header('Content-Type', 'application/json')
            self.end_headers()

            total_mb = 0
            free_mb = 0
            if HAS_PSUTIL:
                try:
                    vm = psutil.virtual_memory()
                    total_mb = int(vm.total / (1024 * 1024))
                    free_mb = int(vm.available / (1024 * 1024))
                except Exception:
                    pass

            resp = {
                "ok": True,
                "engine": "python",
                "version": "2.0.0",
                "python": platform.python_version(),
                "platform": f"{platform.system()} {platform.release()}",
                "hostname": platform.node(),
                "user": getpass.getuser(),
                "cpus": os.cpu_count() or 1,
                "totalMemMb": total_mb,
                "freeMemMb": free_mb,
                "hasPyAutoGui": HAS_PYAUTOGUI,
                "hasPsutil": HAS_PSUTIL,
                "hasPil": HAS_PIL
            }
            self.wfile.write(json.dumps(resp).encode('utf-8'))
            return

        elif self.path.startswith('/screenshot'):
            b64 = take_screenshot_base64()
            if b64:
                self.send_response(200)
                self._send_cors()
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"ok": True, "screenshotBase64": b64}).encode('utf-8'))
            else:
                self.send_response(500)
                self._send_cors()
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps({"ok": False, "error": "Could not capture screenshot"}).encode('utf-8'))
            return

        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        if self.path.startswith('/action'):
            content_len = int(self.headers.get('Content-Length', 0))
            body_bytes = self.rfile.read(content_len) if content_len > 0 else b'{}'
            try:
                data = json.loads(body_bytes.decode('utf-8') or '{}')
            except Exception:
                data = {}

            action = data.get('action', '')
            cmd_arg = data.get('cmd', '') or data.get('target', '') or action
            code_arg = data.get('code', '')

            self.send_response(200)
            self._send_cors()
            self.send_header('Content-Type', 'application/json')
            self.end_headers()

            if action == 'screenshot':
                b64 = take_screenshot_base64()
                if b64:
                    self.wfile.write(json.dumps({"ok": True, "screenshotBase64": b64, "output": "Screenshot captured successfully."}).encode('utf-8'))
                else:
                    self.wfile.write(json.dumps({"ok": False, "error": "Unable to capture desktop screen."}).encode('utf-8'))
                return

            elif action in ['cmd', 'terminal', 'powershell', 'bash']:
                ok, out = run_cmd(cmd_arg)
                self.wfile.write(json.dumps({"ok": ok, "output": out}).encode('utf-8'))
                return

            elif action in ['eval', 'python', 'python_eval']:
                ok, out = run_python_eval(code_arg or cmd_arg)
                self.wfile.write(json.dumps({"ok": ok, "output": out}).encode('utf-8'))
                return

            elif action in ['tasklist', 'processes']:
                if platform.system() == 'Windows':
                    ok, out = run_cmd("tasklist /fo table")
                else:
                    ok, out = run_cmd("ps aux | head -n 35")
                self.wfile.write(json.dumps({"ok": ok, "output": out}).encode('utf-8'))
                return

            else:
                target = cmd_arg or action
                ok, out = launch_app(target)
                self.wfile.write(json.dumps({"ok": ok, "output": out}).encode('utf-8'))
                return

        self.send_response(404)
        self.end_headers()

    def log_message(self, format, *args):
        sys.stderr.write(f"[Zara PC Agent] {args[0]} {args[1]}\\n")

if __name__ == '__main__':
    print("=" * 60)
    print("  ZARA HYBRID AI OS - UNIVERSAL PYTHON PC CONTROLLER")
    print(f"  Running on: http://127.0.0.1:{PORT}")
    print(f"  Platform:   {platform.system()} {platform.release()}")
    print("  Status:     Ready to receive computer control directives")
    print("=" * 60)
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), ZaraHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\n[Zara PC Agent] Stopped.")
        server.server_close()
`;

export const NODE_AGENT_SCRIPT = `// Zara OS Local Node.js PC Bridge (zara-pc-bridge.mjs)
// Usage: node zara-pc-bridge.mjs
import http from 'node:http';
import os from 'node:os';
import { exec } from 'node:child_process';

const PORT = 3847;
const ALLOW_COMMANDS = {
  notepad: 'start notepad',
  calc: 'start calc',
  explorer: 'start explorer',
  tasklist: 'tasklist /fo table',
  chrome: 'start chrome',
  code: 'code',
  terminal: 'wt.exe || start cmd',
};

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      engine: 'nodejs',
      version: process.version,
      hostname: os.hostname(),
      platform: os.platform() + ' ' + os.release(),
      cpus: os.cpus().length,
      totalMemMb: Math.round(os.totalmem() / 1048576),
      freeMemMb: Math.round(os.freemem() / 1048576),
    }));
    return;
  }

  if (req.url === '/action' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        const { action, cmd: rawCmd } = JSON.parse(body || '{}');
        const cmdToRun = rawCmd || ALLOW_COMMANDS[action] || action;
        exec(cmdToRun, { windowsHide: true, timeout: 25000 }, (err, stdout, stderr) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            ok: !err,
            output: (stdout || '') + (stderr ? '\\nSTDERR:\\n' + stderr : '') || 'Executed ' + action,
          }));
        });
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: String(e) }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Zara Node.js Bridge active on http://127.0.0.1:' + PORT);
});
`;

export const ComputerControlModal: React.FC<ComputerControlModalProps> = ({
  open,
  lang,
  onClose,
  onAnalyzeWithZara,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<'native' | 'python' | 'node' | 'filesystem'>('native');
  const [bridge, setBridge] = useState<BridgeInfo | null>(null);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [bridgeLatency, setBridgeLatency] = useState<number | null>(null);

  // Command Runner State
  const [commandInput, setCommandInput] = useState('python --version');
  const [terminalOutput, setTerminalOutput] = useState('');
  const [runningAction, setRunningAction] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Native Filesystem Access State
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [dirName, setDirName] = useState('');
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [previewName, setPreviewName] = useState('');
  const [previewContent, setPreviewContent] = useState('');
  const [newFileName, setNewFileName] = useState('zara_automation_task.py');
  const [newFileBody, setNewFileBody] = useState('# Created from Zara Hybrid AI OS\nprint("Zara automation verified.")\n');
  const [pcStatus, setPcStatus] = useState('');

  const probeLocalBridge = async () => {
    setCheckingBridge(true);
    const start = performance.now();
    try {
      const ctrl = new AbortController();
      const tId = setTimeout(() => ctrl.abort(), 1800);
      const res = await fetch(`${LOCAL_BRIDGE_URL}/health`, { signal: ctrl.signal });
      clearTimeout(tId);
      const latency = Math.round(performance.now() - start);
      if (res.ok) {
        const data = (await res.json()) as BridgeInfo;
        setBridge(data);
        setBridgeLatency(latency);
        return;
      }
      setBridge(null);
      setBridgeLatency(null);
    } catch {
      setBridge(null);
      setBridgeLatency(null);
    } finally {
      setCheckingBridge(false);
    }
  };

  useEffect(() => {
    if (open) {
      void probeLocalBridge();
    }
  }, [open]);

  if (!open) return null;

  const fsApiSupported =
    typeof window !== 'undefined' && 'showDirectoryPicker' in window;

  const loadDirectoryEntries = async (handle: FileSystemDirectoryHandle) => {
    const list: LocalEntry[] = [];
    const iter = (handle as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    }).values();
    for await (const entry of iter) {
      let size: number | undefined;
      if (entry.kind === 'file') {
        try {
          const f = await (entry as FileSystemFileHandle).getFile();
          size = f.size;
        } catch {
          // ignore unreadable file metadata
        }
      }
      list.push({
        name: entry.name,
        kind: entry.kind,
        size,
        handle: entry,
      });
      if (list.length >= 60) break;
    }
    list.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1));
    setEntries(list);
  };

  const handlePickLocalFolder = async () => {
    setPcStatus('');
    if (!fsApiSupported) {
      setPcStatus(
        lang === 'bn'
          ? 'এই ব্রাউজারে সরাসরি ফোল্ডার অ্যাক্সেস সমর্থিত নয় (Chrome বা Edge ডেস্কটপ ব্যবহার করুন)।'
          : 'Directory Picker is supported in desktop Chrome / Edge. Use Upload File or Python Bridge below.'
      );
      return;
    }
    try {
      const picker = (window as unknown as {
        showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      const handle = await picker({ mode: 'readwrite' });
      setDirHandle(handle);
      setDirName(handle.name);
      await loadDirectoryEntries(handle);
      setPcStatus(
        lang === 'bn'
          ? `"${handle.name}" ফোল্ডারে রিড/রাইট অ্যাক্সেস চালু হয়েছে।`
          : `Connected to local PC folder "${handle.name}" with read/write access.`
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setPcStatus('Folder access was blocked or cancelled by the browser.');
      }
    }
  };

  const handleOpenEntry = async (item: LocalEntry) => {
    if (item.kind === 'directory') {
      const sub = item.handle as FileSystemDirectoryHandle;
      setDirHandle(sub);
      setDirName(sub.name);
      await loadDirectoryEntries(sub);
      return;
    }
    try {
      const file = await (item.handle as FileSystemFileHandle).getFile();
      setPreviewName(file.name);
      if (file.type.startsWith('image/')) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1] || '';
          onAnalyzeWithZara(`Inspect this local PC image file "${file.name}"`, {
            base64,
            mimeType: file.type,
            previewUrl: dataUrl,
          });
          onClose();
        };
        reader.readAsDataURL(file);
        return;
      }
      const txt = await file.text();
      setPreviewContent(txt.slice(0, 10000));
    } catch {
      setPcStatus(`Unable to read "${item.name}".`);
    }
  };

  const handleSaveToLocalFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirHandle || !newFileName.trim()) return;
    try {
      const fileHandle = await dirHandle.getFileHandle(newFileName.trim(), { create: true });
      const writable = await (fileHandle as unknown as {
        createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
      }).createWritable();
      await writable.write(newFileBody);
      await writable.close();
      await loadDirectoryEntries(dirHandle);
      setPcStatus(`Saved "${newFileName.trim()}" directly to your PC folder "${dirName}".`);
    } catch {
      setPcStatus('Could not write to this folder (check Chrome write permission).');
    }
  };

  const handleCaptureScreenBrowser = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((tr) => tr.stop());

      const dataUrl = canvas.toDataURL('image/png');
      const base64 = dataUrl.split(',')[1] || '';
      onAnalyzeWithZara(
        lang === 'bn'
          ? 'আমার কম্পিউটার স্ক্রিনের এই স্ক্রিনশটটি দেখে পরবর্তী ধাপে কী করতে হবে বলো।'
          : 'Analyze my live computer screen capture and help me with what is shown.',
        { base64, mimeType: 'image/png', previewUrl: dataUrl }
      );
      onClose();
    } catch {
      setPcStatus('Screen capture was cancelled or blocked by browser permissions.');
    }
  };

  const runBridgeAction = async (action: string, customCmd?: string) => {
    setRunningAction(true);
    try {
      const res = await fetch(`${LOCAL_BRIDGE_URL}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, cmd: customCmd }),
      });
      const data = (await res.json()) as { output?: string; error?: string; screenshotBase64?: string };
      if (res.ok) {
        if (data.screenshotBase64) {
          const preview = `data:image/jpeg;base64,${data.screenshotBase64}`;
          onAnalyzeWithZara(
            lang === 'bn'
              ? 'আমার পিসি ডেস্কটপ স্ক্রিনশটটি অ্যানালাইজ করো এবং পরবর্তী করণীয় বলো।'
              : 'Analyze this live PC desktop screenshot taken via Python agent.',
            { base64: data.screenshotBase64, mimeType: 'image/jpeg', previewUrl: preview }
          );
          onClose();
          return;
        }
        setTerminalOutput(data.output || `Executed: ${action}`);
      } else {
        setTerminalOutput(`Error: ${data.error || 'Action failed'}`);
      }
    } catch {
      setTerminalOutput('Bridge connection failed. Make sure zara_pc_agent.py is running on port 3847.');
    } finally {
      setRunningAction(false);
    }
  };

  const downloadNativeWindowsAssistant = () => {
    const files = [
      { href: '/Zara-OS-Assistant.ps1', name: 'Zara-OS-Assistant.ps1' },
      { href: '/Zara-OS-Assistant.bat', name: 'Zara-OS-Assistant.bat' },
    ];
    files.forEach((f, idx) => {
      window.setTimeout(() => {
        const a = document.createElement('a');
        a.href = f.href;
        a.download = f.name;
        a.click();
      }, idx * 250);
    });
  };

  const downloadPythonAgent = () => {
    const a = document.createElement('a');
    a.href = '/zara_pc_agent.py';
    a.download = 'zara_pc_agent.py';
    a.click();
  };

  const downloadNodeAgent = () => {
    const blob = new Blob([NODE_AGENT_SCRIPT], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zara-pc-bridge.mjs';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyScriptText = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl border border-sky-500/40 bg-[#060A14] shadow-[0_0_60px_rgba(14,165,233,0.25)] overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="px-5 py-3.5 border-b border-sky-500/20 bg-[#0A1020] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-1.5 rounded-lg bg-sky-500/20 text-sky-400">
              <Laptop className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>{lang === 'bn' ? 'অ্যাসিস্ট্যান্ট সিস্টেম ও পিসি কন্ট্রোল' : 'Assistant System & PC Control'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  ZERO EXTRA INSTALL
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {lang === 'bn'
                  ? 'আলাদা সফটওয়্যার ছাড়াই সরাসরি পিসি অটোমেশন, অ্যাপ চালু, উইন্ডোজ কন্ট্রোল ও স্ক্রিন ভিশন'
                  : 'Built-in Windows native assistant host + browser automation with zero extra software'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void probeLocalBridge()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:border-sky-400/40 bg-white/5 text-xs text-slate-300 hover:text-white transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingBridge ? 'animate-spin text-sky-400' : ''}`} />
              <span>{checkingBridge ? 'Checking...' : 'Check Connection'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close computer control"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Engine Tabs (1-Click Native / Python / Node / Filesystem) */}
        <div className="flex items-center gap-2 px-5 pt-3 border-b border-white/10 bg-[#080D1A] overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('native')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'native'
                ? 'border-emerald-400 text-emerald-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>{lang === 'bn' ? '১-ক্লিক অ্যাসিস্ট্যান্ট (কোনো সফটওয়্যার লাগবে না)' : '1-Click Assistant (No Extra Software)'}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">Auto</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('python')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'python'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-sky-400" />
            <span>Python (.py · Mac/Linux/Win)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('node')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'node'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-amber-400" />
            <span>Node.js (.mjs)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('filesystem')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === 'filesystem'
                ? 'border-sky-400 text-sky-300'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
            <span>Browser Files & Screen Vision</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Active Bridge Status Bar */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
              bridge?.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-sky-500/30 bg-sky-500/5 text-slate-300'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {bridge?.ok ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-sky-400 shrink-0" />
              )}
              <div className="min-w-0">
                {bridge?.ok ? (
                  <div className="font-semibold text-white truncate">
                    Assistant System Active: {bridge.hostname} ({bridge.platform} · {bridge.engine?.toUpperCase()})
                  </div>
                ) : (
                  <div className="font-semibold text-sky-200">
                    {lang === 'bn'
                      ? 'Windows-এ কোনো Python/আলাদা সফটওয়্যার ছাড়াই চালাতে শুধু নিচের 1-Click ফাইলটি ডাবল-ক্লিক করুন:'
                      : 'Run the built-in Windows Assistant launcher below — no Python, no Node.js, and no extra installs needed:'}
                  </div>
                )}
                <div className="text-[11px] text-slate-400 truncate">
                  {bridge?.ok
                    ? `User: ${bridge.user || 'local'} · CPUs: ${bridge.cpus} · RAM: ${bridge.totalMemMb ? `${Math.round(bridge.totalMemMb / 1024)}GB` : 'N/A'}`
                    : 'Runs locally on http://127.0.0.1:3847 using Windows built-in .NET engine.'}
                </div>
              </div>
            </div>

            {bridge?.ok && bridgeLatency !== null && (
              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0">
                {bridgeLatency} ms ping
              </span>
            )}
          </div>

          {/* TAB 1: 1-CLICK SELF-CONTAINED ASSISTANT OR PYTHON CONTROLLER */}
          {(activeTab === 'native' || activeTab === 'python') && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Left: Quick Actions & Command Runner */}
                <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" />
                      One-Click App Launchers
                    </h4>
                    <span className="text-[11px] text-slate-400">Desktop</span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'notepad', label: 'Notepad' },
                      { id: 'calc', label: 'Calculator' },
                      { id: 'explorer', label: 'File Explorer' },
                      { id: 'code', label: 'VS Code' },
                      { id: 'chrome', label: 'Chrome' },
                      { id: 'cmd', label: 'Terminal' },
                      { id: 'tasklist', label: 'Task List' },
                      { id: 'screenshot', label: 'Vision Shot' },
                      { id: 'list_windows', label: 'Open Windows' },
                      { id: 'sys_info', label: 'Sys Info' },
                      { id: 'volume_up', label: 'Volume +' },
                      { id: 'volume_down', label: 'Volume -' },
                      { id: 'show_overlay', label: 'Show Desktop Orb' },
                      { id: 'hide_overlay', label: 'Hide Desktop Orb' },
                    ].map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => void runBridgeAction(btn.id)}
                        disabled={runningAction}
                        className="p-2.5 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/25 hover:border-sky-400 text-xs font-medium text-white transition-all flex flex-col items-center justify-center gap-1 group text-center"
                      >
                        <Play className="w-3.5 h-3.5 text-sky-400 group-hover:scale-110 transition-transform" />
                        <span className="truncate w-full">{btn.label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Terminal Command Runner */}
                  <div className="space-y-2 pt-2 border-t border-white/10">
                    <label className="text-xs font-semibold text-slate-200 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                        Execute Any Shell / Python Command
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">Windows CMD / Bash</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commandInput}
                        onChange={(e) => setCommandInput(e.target.value)}
                        placeholder="e.g. dir, python --version, calc, ping google.com"
                        className="flex-1 px-3 py-2 rounded-xl border border-white/10 bg-[#050811] text-xs font-mono text-white focus:outline-none focus:border-sky-400"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void runBridgeAction('cmd', commandInput);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void runBridgeAction('cmd', commandInput)}
                        disabled={runningAction || !commandInput.trim()}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
                      >
                        {runningAction ? 'Running...' : 'Execute'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: 1-Click Self-Contained Launcher OR Python Setup */}
                {activeTab === 'native' ? (
                  <div className="rounded-2xl border border-emerald-500/25 bg-[#090F1E] p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                        {lang === 'bn' ? '১-ক্লিক উইন্ডোজ অ্যাসিস্ট্যান্ট হোস্ট' : '1-Click Windows Native Assistant'}
                      </h4>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        Zero Python · Zero pip
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {lang === 'bn'
                        ? 'আলাদা কোনো সফটওয়্যার ইনস্টল করতে হবে না। নিচের বাটনে ক্লিক করলে Zara-OS-Assistant.ps1 ও Zara-OS-Assistant.bat ডাউনলোড হবে। দুটি একই ফোল্ডারে রেখে .bat ফাইলটি ডাবল-ক্লিক করুন।'
                        : 'No Python or Node.js required. Downloads Zara-OS-Assistant.ps1 and Zara-OS-Assistant.bat — keep both in the same folder and double-click the .bat launcher.'}
                    </p>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={downloadNativeWindowsAssistant}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-emerald-600/20"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download Windows Host (.ps1 + .bat)</span>
                      </button>

                      {isInstallable && !isInstalled && (
                        <button
                          type="button"
                          onClick={() => void install()}
                          className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <Laptop className="w-3.5 h-3.5" />
                          <span>Install Zara OS Desktop App</span>
                        </button>
                      )}
                    </div>

                    <div className="p-3 rounded-xl bg-[#03060E] border border-white/10 space-y-1.5 text-[11px] text-slate-300">
                      <div className="font-mono text-emerald-400">Included Built-In Powers (Out-of-the-Box):</div>
                      <ul className="space-y-1 text-slate-400 list-disc list-inside">
                        <li>Launch & inspect Apps, Open Windows, and Kill PID</li>
                        <li>Real Mouse Click/Move, Typing, Hotkeys & Scroll</li>
                        <li>Instant Desktop Screenshot Vision & Screen Lock</li>
                        <li>Volume +/-/Mute, Clipboard, File Read/Write & Shell</li>
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">
                        Python Agent Setup (Cross-Platform)
                      </h4>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={downloadPythonAgent}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download .py</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyScriptText(PYTHON_AGENT_SCRIPT)}
                          className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300 text-xs inline-flex items-center gap-1"
                          title="Copy Python script code"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-[#03060E] border border-white/10 space-y-1.5 text-xs text-slate-300">
                      <div className="text-[11px] font-mono text-emerald-400"># Mac / Linux / Python Terminal</div>
                      <div className="font-mono text-white bg-black/40 p-2 rounded border border-white/5 select-all">
                        python zara_pc_agent.py
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Works on Windows, macOS, and Linux. Uses standard Python 3 library out of the box.
                      </div>
                    </div>

                    <pre className="h-44 overflow-auto rounded-xl bg-[#03060E] border border-white/5 p-2.5 font-mono text-[10px] text-slate-400 select-all">
                      {PYTHON_AGENT_SCRIPT.slice(0, 1500)}...
                    </pre>
                  </div>
                )}
              </div>

              {/* Live Terminal Output Console */}
              {terminalOutput && (
                <div className="rounded-2xl border border-sky-500/30 bg-[#03060E] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-sky-400 flex items-center gap-1.5">
                      <Terminal className="w-4 h-4 text-emerald-400" />
                      Live Terminal Execution Output
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onAnalyzeWithZara(
                          `Explain this terminal output from my PC:\n\n${terminalOutput.slice(0, 4000)}`
                        );
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-500/20 text-sky-300 text-[11px] font-medium"
                    >
                      <Sparkles className="w-3 h-3" />
                      Send to Zara AI
                    </button>
                  </div>
                  <pre className="max-h-52 overflow-auto font-mono text-xs text-emerald-300 whitespace-pre-wrap break-words bg-black/60 p-3 rounded-xl border border-white/5">
                    {terminalOutput}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: NODE.JS BRIDGE */}
          {activeTab === 'node' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-3.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  Node.js Companion Setup
                </h4>
                <p className="text-xs text-slate-300">
                  If you already have Node.js installed, download and run this lightweight .mjs script:
                </p>

                <div className="p-3 rounded-xl bg-[#03060E] border border-white/10 space-y-2 font-mono text-xs">
                  <div className="text-[11px] text-emerald-400"># Run in Terminal:</div>
                  <div className="text-white bg-black/40 p-2 rounded border border-white/5 select-all">
                    node zara-pc-bridge.mjs
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={downloadNodeAgent}
                    className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download zara-pc-bridge.mjs
                  </button>
                  <button
                    type="button"
                    onClick={() => copyScriptText(NODE_AGENT_SCRIPT)}
                    className="px-3 py-2 rounded-xl border border-white/10 text-slate-300 text-xs font-medium inline-flex items-center gap-1 hover:bg-white/10"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    Copy Code
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-200">Bridge Code Preview</h4>
                <pre className="h-56 overflow-auto rounded-xl bg-[#03060E] border border-white/5 p-3 font-mono text-[11px] text-slate-400 select-all">
                  {NODE_AGENT_SCRIPT}
                </pre>
              </div>
            </div>
          )}

          {/* TAB 3: BROWSER FILES & SCREEN VISION */}
          {activeTab === 'filesystem' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-amber-400" />
                    <h4 className="text-xs font-semibold text-white">Direct PC Folder Access</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handlePickLocalFolder()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    {dirName ? `Folder: ${dirName}` : 'Select PC Folder'}
                  </button>
                </div>

                {entries.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-white/10 rounded-xl">
                    Select a folder on your computer to browse and edit local files directly from Zara.
                  </div>
                ) : (
                  <div className="max-h-56 overflow-y-auto divide-y divide-white/5 border border-white/10 rounded-xl bg-[#050811]">
                    {entries.map((item) => (
                      <button
                        key={`${item.kind}_${item.name}`}
                        type="button"
                        onClick={() => void handleOpenEntry(item)}
                        className="w-full px-3 py-2 flex items-center justify-between text-xs text-left hover:bg-white/5"
                      >
                        <span className="flex items-center gap-2 truncate text-slate-200">
                          {item.kind === 'directory' ? (
                            <FolderOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <FileCode2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          )}
                          <span className="truncate">{item.name}</span>
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {item.kind === 'directory'
                            ? 'DIR'
                            : `${Math.max(1, Math.round((item.size || 0) / 1024))} KB`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {dirHandle && (
                  <form onSubmit={(e) => void handleSaveToLocalFolder(e)} className="space-y-2 pt-2 border-t border-white/10">
                    <div className="text-[11px] font-medium text-sky-300">
                      Write File Directly to PC ({dirName})
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newFileName}
                        onChange={(e) => setNewFileName(e.target.value)}
                        placeholder="filename.txt"
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#050811] text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                      >
                        Save to PC
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={newFileBody}
                      onChange={(e) => setNewFileBody(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#050811] text-xs font-mono text-slate-200"
                    />
                  </form>
                )}
              </div>

              {/* Screen Share & File Preview */}
              <div className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Monitor className="w-4 h-4 text-sky-400" />
                      <h4 className="text-xs font-semibold text-white">Zara Screen Vision</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCaptureScreenBrowser()}
                      className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 text-xs font-medium hover:bg-sky-500/20 inline-flex items-center gap-1.5"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      Share & Analyze Screen
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Share your active application window or complete desktop screen. Zara will inspect what is displayed and guide you through any task.
                  </p>
                </div>

                {/* File Preview */}
                <div className="rounded-2xl border border-white/10 bg-[#090F1E] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <Cpu className="w-4 h-4 text-sky-400" />
                      <span>{previewName || 'File Preview'}</span>
                    </div>
                    {previewContent && (
                      <button
                        type="button"
                        onClick={() => {
                          onAnalyzeWithZara(
                            `Review and explain this content from "${previewName}":\n\n${previewContent.slice(0, 4000)}`
                          );
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 text-white text-[11px] font-medium"
                      >
                        <Sparkles className="w-3 h-3" />
                        Send to Zara AI
                      </button>
                    )}
                  </div>
                  <pre className="h-36 overflow-auto rounded-xl bg-[#03060E] border border-white/5 p-3 font-mono text-[11px] text-slate-300 whitespace-pre-wrap break-words">
                    {previewContent || 'Select a file from your PC folder to preview and send to Zara.'}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {pcStatus && (
            <div className="px-3.5 py-2 rounded-xl border border-sky-500/30 bg-sky-500/10 text-xs text-sky-300">
              {pcStatus}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
