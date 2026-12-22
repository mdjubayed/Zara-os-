// Zara OS Browser Bridge — Draggable Floating Over-Display Bubble (Shadow DOM)
(() => {
  if (window.__zaraOverlayInjected) return;
  window.__zaraOverlayInjected = true;

  const BRIDGE_URL = 'http://127.0.0.1:3847';
  const host = document.createElement('div');
  host.id = 'zara-os-over-display-host';
  host.style.cssText = 'position:fixed;z-index:2147483647;right:20px;bottom:24px;pointer-events:auto;';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = `
    .wrap { position: relative; font-family: system-ui, -apple-system, sans-serif; }
    .orb {
      width: 50px; height: 50px; border-radius: 9999px;
      background: #070C18; border: 2px solid #0EA5E9; color: #38BDF8;
      font-weight: 700; font-size: 11px; letter-spacing: 0.04em;
      cursor: pointer; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 8px 24px rgba(0,0,0,0.55); user-select: none; touch-action: none;
    }
    .orb.listening { border-color: #10B981; box-shadow: 0 0 18px rgba(16,185,129,0.65); }
    .panel {
      position: absolute; right: 0; bottom: 60px; width: 290px;
      background: #070C18; color: #F8FAFC; border: 1px solid rgba(56,189,248,0.35);
      border-radius: 14px; padding: 10px; box-shadow: 0 12px 32px rgba(0,0,0,0.65);
      display: none; flex-direction: column; gap: 8px;
    }
    .panel.open { display: flex; }
    .top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 700; color: #38BDF8; }
    .close { background: none; border: none; color: #94A3B8; cursor: pointer; font-size: 14px; }
    .row { display: flex; gap: 6px; }
    .btn {
      flex: 1; padding: 6px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15);
      background: #0F172A; color: #E2E8F0; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .btn.active { background: #059669; border-color: #10B981; color: #fff; }
    input {
      flex: 1; padding: 7px 9px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.15);
      background: #050811; color: #fff; font-size: 12px; outline: none;
    }
    .send {
      padding: 7px 10px; border-radius: 8px; border: none;
      background: #0EA5E9; color: #fff; font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .status { font-size: 11px; color: #94A3B8; line-height: 1.4; max-height: 68px; overflow: auto; }
  `;

  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.innerHTML = `
    <div class="panel" id="panel">
      <div class="top">
        <span>Zara Over-Display</span>
        <button class="close" id="closeBtn" type="button">✕</button>
      </div>
      <div class="row">
        <button class="btn" id="micBtn" type="button">Voice Mic</button>
        <button class="btn" id="ytBtn" type="button">YouTube ⏯</button>
      </div>
      <div class="row">
        <input id="cmdInput" type="text" placeholder="Run PC command or app..." />
        <button class="send" id="sendBtn" type="button">Go</button>
      </div>
      <div class="status" id="status">Floating on top of this tab · Ready</div>
    </div>
    <button class="orb" id="orb" type="button" title="Zara Floating Over-Display">ZARA</button>
  `;

  shadow.appendChild(style);
  shadow.appendChild(wrap);
  (document.body || document.documentElement).appendChild(host);

  const orb = shadow.getElementById('orb');
  const panel = shadow.getElementById('panel');
  const closeBtn = shadow.getElementById('closeBtn');
  const micBtn = shadow.getElementById('micBtn');
  const ytBtn = shadow.getElementById('ytBtn');
  const cmdInput = shadow.getElementById('cmdInput');
  const sendBtn = shadow.getElementById('sendBtn');
  const statusEl = shadow.getElementById('status');

  let dragging = false;
  let moved = false;
  let sx = 0;
  let sy = 0;
  let ox = 0;
  let oy = 0;

  orb.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    const rect = host.getBoundingClientRect();
    sx = e.clientX;
    sy = e.clientY;
    ox = rect.left;
    oy = rect.top;
    orb.setPointerCapture(e.pointerId);
  });

  orb.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
    if (moved) {
      host.style.right = 'auto';
      host.style.bottom = 'auto';
      host.style.left = `${Math.min(Math.max(8, ox + dx), window.innerWidth - 58)}px`;
      host.style.top = `${Math.min(Math.max(8, oy + dy), window.innerHeight - 58)}px`;
    }
  });

  orb.addEventListener('pointerup', () => {
    dragging = false;
    if (!moved) panel.classList.toggle('open');
  });

  closeBtn.addEventListener('click', () => panel.classList.remove('open'));

  async function runQuick(text) {
    const clean = (text || '').trim();
    if (!clean) return;
    statusEl.textContent = `Running: ${clean}...`;
    try {
      const r = await fetch(`${BRIDGE_URL}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cmd', cmd: clean }),
      });
      const data = await r.json();
      statusEl.textContent = data.output || (data.ok ? 'Done.' : 'Failed.');
    } catch {
      statusEl.textContent = 'PC Host offline. Start Zara-OS-Assistant.bat or zara_pc_agent.py on port 3847.';
    }
  }

  sendBtn.addEventListener('click', () => {
    const v = cmdInput.value;
    cmdInput.value = '';
    void runQuick(v);
  });

  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = cmdInput.value;
      cmdInput.value = '';
      void runQuick(v);
    }
  });

  ytBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'YOUTUBE_TOGGLE' }, (res) => {
      statusEl.textContent = res?.ok ? `YouTube: ${res.result}` : (res?.error || 'No YouTube tab found');
    });
  });

  let rec = null;
  let micOn = false;
  micBtn.addEventListener('click', () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      statusEl.textContent = 'Speech recognition unavailable on this page.';
      return;
    }
    if (micOn && rec) {
      micOn = false;
      rec.stop();
      micBtn.classList.remove('active');
      orb.classList.remove('listening');
      statusEl.textContent = 'Voice listening paused.';
      return;
    }
    rec = new SpeechRec();
    rec.continuous = true;
    rec.lang = 'en-US';
    rec.onresult = (evt) => {
      const last = evt.results[evt.results.length - 1];
      if (last && last.isFinal) {
        const spoken = last[0].transcript.trim();
        statusEl.textContent = `Heard: "${spoken}"`;
        void runQuick(spoken);
      }
    };
    rec.onend = () => {
      if (micOn) {
        try { rec.start(); } catch {}
      }
    };
    micOn = true;
    micBtn.classList.add('active');
    orb.classList.add('listening');
    statusEl.textContent = 'Listening over display...';
    rec.start();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'TOGGLE_FLOATING_ORB') {
      host.style.display = host.style.display === 'none' ? 'block' : 'none';
    }
  });
})();
