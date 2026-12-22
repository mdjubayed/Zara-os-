"""
Zara OS v3.0 - Universal Python PC System Control Agent (zara_pc_agent.py)
--------------------------------------------------------------------------
Runs a local automation bridge on http://127.0.0.1:3847
Connects Zara, Jarvis, Friday, Venom & Ultron directly to your computer:
- App Launching & Process Control (open apps, tasklist, kill by PID)
- Full GUI Automation (mouse move/click, type text, hotkeys, press key, scroll) [optional: pyautogui]
- Desktop Screenshot & Screen Resolution [optional: pillow / pyautogui]
- File System Control (list_dir, read_file, write_file)
- Shell / PowerShell / Bash & Python Eval execution
- System Controls (open_url, clipboard get/set, volume up/down/mute, lock_screen, sys_info)

Usage:
  python zara_pc_agent.py
Optional enhancements:
  pip install pyautogui psutil pillow pyperclip
"""
import base64
import getpass
import http.server
import io
import json
import os
import platform
import subprocess
import sys
import tempfile
import threading
import webbrowser
from contextlib import redirect_stderr, redirect_stdout

PORT = 3847

try:
    import tkinter as tk
    HAS_TK = True
except ImportError:
    HAS_TK = False

try:
    import pyautogui
    pyautogui.FAILSAFE = True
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

try:
    import pyperclip
    HAS_CLIP = True
except ImportError:
    HAS_CLIP = False


def take_screenshot_base64():
    if HAS_PIL:
        try:
            img = ImageGrab.grab()
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=80)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
        except Exception:
            pass
    if HAS_PYAUTOGUI:
        try:
            img = pyautogui.screenshot()
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=80)
            return base64.b64encode(buf.getvalue()).decode("utf-8")
        except Exception:
            pass

    sys_name = platform.system()
    temp_path = os.path.join(tempfile.gettempdir(), "zara_screen.jpg")
    if sys_name == "Windows":
        ps_cmd = (
            "Add-Type -AssemblyName System.Windows.Forms;"
            "Add-Type -AssemblyName System.Drawing;"
            "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds;"
            "$bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height;"
            "$g=[System.Drawing.Graphics]::FromImage($bmp);"
            "$g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size);"
            f"$bmp.Save('{temp_path}',[System.Drawing.Imaging.ImageFormat]::Jpeg);"
            "$g.Dispose();$bmp.Dispose();"
        )
        try:
            flags = 0x08000000 if os.name == "nt" else 0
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
    t = target.lower().strip()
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
    }
    try:
        if sys_name == "Windows":
            subprocess.Popen(app_map_win.get(t, target), shell=True)
            return True, f"Launched '{target}' on Windows."
        elif sys_name == "Darwin":
            subprocess.Popen(["open", "-a", target])
            return True, f"Launched '{target}' on macOS."
        else:
            subprocess.Popen(["xdg-open", target])
            return True, f"Launched '{target}' on Linux."
    except Exception as e:
        return False, str(e)


def run_cmd(command):
    try:
        proc = subprocess.run(command, shell=True, capture_output=True, text=True, timeout=30)
        out = (proc.stdout or "") + ("\nSTDERR:\n" + proc.stderr if proc.stderr else "")
        return proc.returncode == 0, out.strip() or f"Exit code {proc.returncode}"
    except subprocess.TimeoutExpired:
        return False, "Command timed out after 30s."
    except Exception as e:
        return False, str(e)


def run_python_eval(code):
    try:
        f_out, f_err = io.StringIO(), io.StringIO()
        scope = {"os": os, "sys": sys, "platform": platform}
        if HAS_PYAUTOGUI:
            scope["pyautogui"] = pyautogui
        if HAS_PSUTIL:
            scope["psutil"] = psutil
        with redirect_stdout(f_out), redirect_stderr(f_err):
            try:
                res = eval(code, scope)
                if res is not None:
                    print(res)
            except SyntaxError:
                exec(code, scope)
        out = f_out.getvalue() + f_err.getvalue()
        return True, out.strip() or "Executed with no output."
    except Exception as e:
        return False, f"Python error: {e}"


def get_sys_info():
    total_mb = free_mb = cpu_pct = 0
    if HAS_PSUTIL:
        try:
            vm = psutil.virtual_memory()
            total_mb = int(vm.total / (1024 * 1024))
            free_mb = int(vm.available / (1024 * 1024))
            cpu_pct = psutil.cpu_percent(interval=0.2)
        except Exception:
            pass
    return {
        "ok": True,
        "engine": "python",
        "version": "3.0.0",
        "python": platform.python_version(),
        "platform": f"{platform.system()} {platform.release()}",
        "hostname": platform.node(),
        "user": getpass.getuser(),
        "cpus": os.cpu_count() or 1,
        "cpuPercent": cpu_pct,
        "totalMemMb": total_mb,
        "freeMemMb": free_mb,
        "hasPyAutoGui": HAS_PYAUTOGUI,
        "hasPsutil": HAS_PSUTIL,
        "hasPil": HAS_PIL,
        "hasClipboard": HAS_CLIP,
        "hasOverlay": HAS_TK,
    }


def adjust_volume(kind):
    sys_name = platform.system()
    if HAS_PYAUTOGUI:
        key_map = {"volume_up": "volumeup", "volume_down": "volumedown", "volume_mute": "volumemute"}
        pyautogui.press(key_map[kind])
        return True, f"Volume action '{kind}' executed."
    if sys_name == "Windows":
        code_map = {"volume_up": 175, "volume_down": 174, "volume_mute": 173}
        return run_cmd(
            f'powershell -c "(New-Object -ComObject WScript.Shell).SendKeys([char]{code_map[kind]})"'
        )
    if sys_name == "Darwin":
        cmd_map = {
            "volume_up": "osascript -e 'set volume output volume ((output volume of (get volume settings)) + 10)'",
            "volume_down": "osascript -e 'set volume output volume ((output volume of (get volume settings)) - 10)'",
            "volume_mute": "osascript -e 'set volume with output muted'",
        }
        return run_cmd(cmd_map[kind])
    cmd_map = {
        "volume_up": "amixer -D pulse sset Master 10%+",
        "volume_down": "amixer -D pulse sset Master 10%-",
        "volume_mute": "amixer -D pulse sset Master toggle",
    }
    return run_cmd(cmd_map[kind])


class ZaraHandler(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def _json(self, payload, status=200):
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode("utf-8"))

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path.startswith("/health") or self.path.startswith("/sys_info"):
            self._json(get_sys_info())
            return
        if self.path.startswith("/screenshot"):
            b64 = take_screenshot_base64()
            if b64:
                self._json({"ok": True, "screenshotBase64": b64})
            else:
                self._json({"ok": False, "error": "Could not capture screenshot"}, 500)
            return
        self._json({"ok": False, "error": "Not found"}, 404)

    def do_POST(self):
        if not self.path.startswith("/action"):
            self._json({"ok": False, "error": "Not found"}, 404)
            return

        length = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            data = {}

        action = str(data.get("action", "")).strip()
        cmd = str(data.get("cmd", "") or data.get("target", "")).strip()
        content = str(data.get("content", ""))
        x = data.get("x")
        y = data.get("y")
        keys = data.get("keys") or []

        if action == "screenshot":
            b64 = take_screenshot_base64()
            self._json({"ok": bool(b64), "screenshotBase64": b64, "output": "Screenshot captured." if b64 else "Screenshot failed."})
            return

        if action == "sys_info":
            info = get_sys_info()
            self._json({"ok": True, "output": json.dumps(info, indent=2), "info": info})
            return

        if action == "screen_size":
            if not HAS_PYAUTOGUI:
                self._json({"ok": False, "output": "Install pyautogui: pip install pyautogui"})
                return
            w, h = pyautogui.size()
            self._json({"ok": True, "output": f"Screen size: {w}x{h}", "width": w, "height": h})
            return

        if action in ("cmd", "terminal", "powershell", "bash"):
            ok, out = run_cmd(cmd)
            self._json({"ok": ok, "output": out})
            return

        if action in ("eval", "python", "python_eval"):
            ok, out = run_python_eval(str(data.get("code") or cmd))
            self._json({"ok": ok, "output": out})
            return

        if action in ("tasklist", "processes"):
            ok, out = run_cmd("tasklist /fo table" if platform.system() == "Windows" else "ps aux | head -n 40")
            self._json({"ok": ok, "output": out})
            return

        if action == "kill_pid":
            pid = cmd
            if not pid.isdigit():
                self._json({"ok": False, "output": "Provide a numeric PID in cmd."})
                return
            ok, out = run_cmd(f"taskkill /PID {pid} /F" if platform.system() == "Windows" else f"kill -9 {pid}")
            self._json({"ok": ok, "output": out})
            return

        if action == "open_url":
            url = cmd if cmd.startswith(("http://", "https://")) else f"https://{cmd}"
            webbrowser.open(url)
            self._json({"ok": True, "output": f"Opened URL: {url}"})
            return

        if action in ("volume_up", "volume_down", "volume_mute"):
            ok, out = adjust_volume(action)
            self._json({"ok": ok, "output": out})
            return

        if action == "lock_screen":
            s = platform.system()
            if s == "Windows":
                ok, out = run_cmd("rundll32.exe user32.dll,LockWorkStation")
            elif s == "Darwin":
                ok, out = run_cmd("pmset displaysleepnow")
            else:
                ok, out = run_cmd("loginctl lock-session || xdg-screensaver lock")
            self._json({"ok": ok, "output": out or "Screen locked."})
            return

        if action == "list_windows":
            if platform.system() == "Windows":
                ok, out = run_cmd('powershell -c "Get-Process | Where-Object {$_.MainWindowTitle} | Select-Object Id,Name,MainWindowTitle | Format-Table -AutoSize"')
            else:
                ok, out = run_cmd("wmctrl -l 2>/dev/null || ps aux | head -n 25")
            self._json({"ok": ok, "output": out})
            return

        if action == "clipboard_get":
            if not HAS_CLIP:
                self._json({"ok": False, "output": "Install pyperclip: pip install pyperclip"})
                return
            self._json({"ok": True, "output": pyperclip.paste()})
            return

        if action == "clipboard_set":
            if not HAS_CLIP:
                self._json({"ok": False, "output": "Install pyperclip: pip install pyperclip"})
                return
            pyperclip.copy(content or cmd)
            self._json({"ok": True, "output": "Clipboard updated."})
            return

        if action == "list_dir":
            target_dir = os.path.expanduser(cmd or ".")
            try:
                items = os.listdir(target_dir)[:80]
                self._json({"ok": True, "output": "\n".join(items)})
            except Exception as e:
                self._json({"ok": False, "output": str(e)})
            return

        if action == "read_file":
            try:
                with open(os.path.expanduser(cmd), "r", encoding="utf-8", errors="replace") as f:
                    self._json({"ok": True, "output": f.read(16000)})
            except Exception as e:
                self._json({"ok": False, "output": str(e)})
            return

        if action == "write_file":
            try:
                p = os.path.expanduser(cmd)
                with open(p, "w", encoding="utf-8") as f:
                    f.write(content)
                self._json({"ok": True, "output": f"Wrote {len(content)} chars to {p}"})
            except Exception as e:
                self._json({"ok": False, "output": str(e)})
            return

        if action in ("mouse_click", "mouse_move", "type_text", "hotkey", "press_key", "scroll"):
            if not HAS_PYAUTOGUI:
                self._json({"ok": False, "output": "GUI automation requires pyautogui: pip install pyautogui"})
                return
            try:
                if action == "mouse_move" and x is not None and y is not None:
                    pyautogui.moveTo(int(x), int(y), duration=0.2)
                    self._json({"ok": True, "output": f"Moved mouse to ({x}, {y})"})
                elif action == "mouse_click":
                    if x is not None and y is not None:
                        pyautogui.click(int(x), int(y))
                    else:
                        pyautogui.click()
                    self._json({"ok": True, "output": f"Clicked mouse at ({x}, {y})" if x is not None else "Clicked mouse"})
                elif action == "type_text":
                    pyautogui.write(cmd or content, interval=0.02)
                    self._json({"ok": True, "output": f"Typed {(cmd or content)[:80]}"})
                elif action == "hotkey":
                    combo = keys if isinstance(keys, list) and keys else [k.strip() for k in cmd.split("+") if k.strip()]
                    pyautogui.hotkey(*combo)
                    self._json({"ok": True, "output": f"Pressed hotkey: {'+'.join(combo)}"})
                elif action == "press_key":
                    pyautogui.press(cmd)
                    self._json({"ok": True, "output": f"Pressed key: {cmd}"})
                elif action == "scroll":
                    amt = int(cmd) if cmd.lstrip("-").isdigit() else -300
                    pyautogui.scroll(amt)
                    self._json({"ok": True, "output": f"Scrolled {amt}"})
                return
            except Exception as e:
                self._json({"ok": False, "output": str(e)})
                return

        if action == "show_overlay":
            if overlay_ctl.get("show"):
                overlay_ctl["show"]()
                self._json({"ok": True, "output": "Desktop Floating Over-Display Orb shown."})
            else:
                self._json({"ok": False, "output": "Tkinter GUI overlay unavailable on this system."})
            return

        if action == "hide_overlay":
            if overlay_ctl.get("hide"):
                overlay_ctl["hide"]()
                self._json({"ok": True, "output": "Desktop Floating Over-Display Orb hidden."})
            else:
                self._json({"ok": True, "output": "Overlay not active."})
            return

        ok, out = launch_app(cmd or action)
        self._json({"ok": ok, "output": out})

    def log_message(self, format, *args):
        sys.stderr.write(f"[Zara Python Agent] {args[0]} {args[1]}\n")


overlay_ctl = {}


def run_desktop_overlay_loop(server):
    root = tk.Tk()
    root.title("Zara OS Over-Display")
    root.overrideredirect(True)
    root.attributes("-topmost", True)
    try:
        root.attributes("-alpha", 0.96)
    except Exception:
        pass

    sw = root.winfo_screenwidth()
    sh = root.winfo_screenheight()
    size = 58
    root.geometry(f"{size}x{size}+{sw - 86}+{sh - 150}")
    root.configure(bg="#070C18")

    canvas = tk.Canvas(root, width=size, height=size, bg="#070C18", highlightthickness=0, cursor="hand2")
    canvas.pack(fill="both", expand=True)
    canvas.create_oval(3, 3, size - 3, size - 3, fill="#0B1325", outline="#0EA5E9", width=2)
    canvas.create_oval(9, 9, size - 9, size - 9, fill="#0F172A", outline="#38BDF8", width=1)
    canvas.create_text(size // 2, size // 2, text="ZARA", fill="#38BDF8", font=("Segoe UI", 9, "bold"))

    panel = tk.Toplevel(root)
    panel.overrideredirect(True)
    panel.attributes("-topmost", True)
    panel.configure(bg="#070C18", highlightbackground="#0EA5E9", highlightthickness=1)
    panel.withdraw()
    panel_open = {"value": False}

    header = tk.Frame(panel, bg="#0A101F")
    header.pack(fill="x", padx=8, pady=(6, 4))
    tk.Label(header, text="Zara Over-Display · PC Ready", fg="#38BDF8", bg="#0A101F", font=("Segoe UI", 9, "bold")).pack(side="left")
    tk.Button(header, text="✕", command=lambda: toggle_panel(force=False), bg="#0A101F", fg="#94A3B8", bd=0, cursor="hand2").pack(side="right")

    status_var = tk.StringVar(value="Drag orb anywhere · Works over all folders & apps")
    tk.Label(panel, textvariable=status_var, fg="#CBD5E1", bg="#070C18", font=("Segoe UI", 8), wraplength=250, justify="left").pack(fill="x", padx=8, pady=(0, 6))

    entry = tk.Entry(panel, bg="#050811", fg="#F8FAFC", insertbackground="#38BDF8", relief="flat", font=("Segoe UI", 9))
    entry.pack(fill="x", padx=8, ipady=5)

    def exec_quick(_evt=None):
        q = entry.get().strip()
        if not q:
            return
        entry.delete(0, "end")
        ql = q.lower()
        if ql.startswith("cmd "):
            ok, out = run_cmd(q[4:])
            status_var.set(out[:180])
        elif ql in ("explorer", "notepad", "calc", "calculator", "chrome", "code", "terminal", "cmd"):
            ok, out = launch_app(ql)
            status_var.set(out)
        else:
            ok, out = run_cmd(q)
            if not ok:
                ok, out = launch_app(q)
            status_var.set(out[:180])

    entry.bind("<Return>", exec_quick)

    btn_row = tk.Frame(panel, bg="#070C18")
    btn_row.pack(fill="x", padx=8, pady=8)
    for label, act in [("Explorer", "explorer"), ("Notepad", "notepad"), ("Terminal", "terminal"), ("Run", None)]:
        b = tk.Button(
            btn_row,
            text=label,
            command=(exec_quick if act is None else (lambda a=act: status_var.set(launch_app(a)[1]))),
            bg="#0EA5E9" if act is None else "#0F172A",
            fg="#FFFFFF",
            bd=0,
            padx=7,
            pady=4,
            font=("Segoe UI", 8, "bold"),
            cursor="hand2",
        )
        b.pack(side="left", padx=(0, 4))

    def position_panel():
        px = min(max(12, root.winfo_x() - 220), sw - 290)
        py = max(12, root.winfo_y() - 155)
        panel.geometry(f"276x146+{px}+{py}")

    def toggle_panel(force=None):
        next_val = (not panel_open["value"]) if force is None else force
        panel_open["value"] = next_val
        if next_val:
            position_panel()
            panel.deiconify()
            entry.focus_set()
        else:
            panel.withdraw()

    drag_state = {"x": 0, "y": 0, "moved": False}

    def on_press(e):
        drag_state["x"] = e.x
        drag_state["y"] = e.y
        drag_state["moved"] = False

    def on_drag(e):
        dx = e.x - drag_state["x"]
        dy = e.y - drag_state["y"]
        if abs(dx) > 3 or abs(dy) > 3:
            drag_state["moved"] = True
        nx = root.winfo_x() + dx
        ny = root.winfo_y() + dy
        root.geometry(f"+{nx}+{ny}")
        if panel_open["value"]:
            position_panel()

    def on_release(_e):
        if not drag_state["moved"]:
            toggle_panel()

    canvas.bind("<ButtonPress-1>", on_press)
    canvas.bind("<B1-Motion>", on_drag)
    canvas.bind("<ButtonRelease-1>", on_release)

    overlay_ctl["show"] = lambda: root.after(0, root.deiconify)
    overlay_ctl["hide"] = lambda: root.after(0, lambda: (toggle_panel(False), root.withdraw()))

    def on_sig(_sig, _frame):
        root.after(0, root.destroy)

    t = threading.Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        root.mainloop()
    finally:
        server.server_close()


if __name__ == "__main__":
    print("=" * 64)
    print("  ZARA OS v3.0 — UNIVERSAL PYTHON PC SYSTEM CONTROLLER")
    print(f"  Listening on: http://127.0.0.1:{PORT}")
    print(f"  Platform:     {platform.system()} {platform.release()}")
    print(f"  GUI Control:  {'Enabled (pyautogui)' if HAS_PYAUTOGUI else 'Install pyautogui for mouse/keyboard'}")
    print(f"  Sys Monitor:  {'Enabled (psutil)' if HAS_PSUTIL else 'Install psutil for CPU/RAM stats'}")
    print(f"  Over-Display: {'Desktop Floating Orb Active' if HAS_TK else 'Tkinter not found'}")
    print("=" * 64)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), ZaraHandler)
    if HAS_TK and os.environ.get("ZARA_HEADLESS") != "1":
        try:
            run_desktop_overlay_loop(server)
        except Exception:
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                server.server_close()
    else:
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\n[Zara Python Agent] Stopped.")
            server.server_close()
