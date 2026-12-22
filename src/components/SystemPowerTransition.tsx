import React, { useEffect, useRef, useState } from 'react';
import { Power, Sparkles, Volume2 } from 'lucide-react';
import { PERSONAS } from '../config/personas';
import type { LanguageCode, PersonaId } from '../types/maya';
import { PersonaAvatar } from './PersonaAvatar';

export type PowerState = 'booting' | 'online' | 'shutting_down' | 'standby';

export function getFemaleWelcomePersona(activePersona: PersonaId): PersonaId {
  // Opening welcome & shutdown greeting always use a warm female voice (Zara or Friday)
  return activePersona === 'friday' ? 'friday' : 'maya';
}

function cleanGreetingName(displayName: string): string {
  const trimmed = (displayName || '').trim();
  if (!trimmed || /^commander$/i.test(trimmed)) return '';
  return trimmed;
}

export function buildWelcomeGreeting(
  lang: LanguageCode,
  personaId: PersonaId,
  displayName: string
): { headline: string; spoken: string; subtitle: string; voicePersonaId: PersonaId } {
  const voicePersonaId = getFemaleWelcomePersona(personaId);
  const hostName = voicePersonaId === 'friday' ? 'Friday' : 'Zara';
  const hostNameBn = voicePersonaId === 'friday' ? 'ফ্রাইডে' : 'জারা';
  const name = cleanGreetingName(displayName);
  const hr = new Date().getHours();

  if (lang === 'bn') {
    const salutation =
      hr < 12 ? 'সুপ্রভাত' : hr < 17 ? 'শুভ অপরাহ্ন' : hr < 20 ? 'শুভ সন্ধ্যা' : 'শুভ রাত্রি';
    return {
      headline: name ? `${salutation}, ${name}` : salutation,
      subtitle: `${hostName} অটোমেশন কোর সক্রিয়`,
      spoken: `${name ? `${salutation}, ${name}` : salutation}! আমি ${hostNameBn}। সিস্টেম অটোমেশন চালু হয়েছে এবং সব মডিউল প্রস্তুত আছে।`,
      voicePersonaId,
    };
  }

  const salutation =
    hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : hr < 20 ? 'Good evening' : 'Welcome back';
  return {
    headline: name ? `${salutation}, ${name}` : salutation,
    subtitle: `${hostName} Automation Core Active`,
    spoken: `${name ? `${salutation}, ${name}` : salutation}. I am ${hostName}. Automated systems are online and standing by.`,
    voicePersonaId,
  };
}

export function buildFarewellMessage(
  lang: LanguageCode,
  personaId: PersonaId,
  displayName: string
): { headline: string; spoken: string; voicePersonaId: PersonaId } {
  const voicePersonaId = getFemaleWelcomePersona(personaId);
  const hostNameBn = voicePersonaId === 'friday' ? 'ফ্রাইডে' : 'জারা';
  const hostNameEn = voicePersonaId === 'friday' ? 'Friday' : 'Zara';
  const name = cleanGreetingName(displayName);
  if (lang === 'bn') {
    return {
      headline: name ? `বিদায়, ${name}` : 'বিদায়',
      spoken: `${name ? `বিদায়, ${name}` : 'বিদায়'}! আমি ${hostNameBn}, সিস্টেম নিরাপদে স্ট্যান্ডবাই মোডে নিচ্ছি।`,
      voicePersonaId,
    };
  }
  return {
    headline: name ? `Going Standby, ${name}` : 'Going Standby',
    spoken: `${name ? `Goodnight, ${name}` : 'Goodnight'}. ${hostNameEn} is putting all systems into standby.`,
    voicePersonaId,
  };
}

export function playPowerChime(kind: 'on' | 'off'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const now = ctx.currentTime;
    const freqs =
      kind === 'on' ? [329.63, 440.0, 523.25, 659.25] : [523.25, 392.0, 261.63];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'on' ? 'sine' : 'triangle';
      const start = now + idx * (kind === 'on' ? 0.08 : 0.11);
      const end = start + (kind === 'on' ? 0.65 : 0.45);
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(kind === 'on' ? 0.042 : 0.032, start + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.05);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 1500);
  } catch {
    // Ignore autoplay restriction silently
  }
}

interface AutomationCheckState {
  serverOk: boolean | null;
  latencyMs: number | null;
  pcBridgeOk: boolean | null;
}

interface ZaraBootOverlayProps {
  lang: LanguageCode;
  personaId: PersonaId;
  displayName: string;
  memoriesCount: number;
  pendingTasksCount: number;
  activeWorkflowsCount: number;
  activeEngineLabel: string;
  onSpeakWelcome: (spoken: string, voicePersonaId: PersonaId, fromGesture?: boolean) => void;
  onComplete: (summary: {
    serverOk: boolean;
    latencyMs: number | null;
    pcBridgeOk: boolean;
    headline: string;
    subtitle: string;
    spoken: string;
  }) => void;
}

export const ZaraBootOverlay: React.FC<ZaraBootOverlayProps> = ({
  lang,
  personaId,
  displayName,
  memoriesCount,
  pendingTasksCount,
  activeWorkflowsCount,
  activeEngineLabel,
  onSpeakWelcome,
  onComplete,
}) => {
  const hostPersonaId = getFemaleWelcomePersona(personaId);
  const hostPersona = PERSONAS[hostPersonaId] ?? PERSONAS.maya;
  const accent = hostPersona.accentHex || '#0EA5E9';
  const greeting = buildWelcomeGreeting(lang, personaId, displayName);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<'gather' | 'lock' | 'exit'>('gather');
  const [checks, setChecks] = useState<AutomationCheckState>({
    serverOk: null,
    latencyMs: null,
    pcBridgeOk: null,
  });
  const checksRef = useRef<AutomationCheckState>({
    serverOk: null,
    latencyMs: null,
    pcBridgeOk: null,
  });
  const phaseRef = useRef<'gather' | 'lock' | 'exit'>('gather');
  const doneRef = useRef(false);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Real living 60fps holographic aperture canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let w = (canvas.width = window.innerWidth * dpr);
    let h = (canvas.height = window.innerHeight * dpr);

    const onResize = () => {
      w = canvas.width = window.innerWidth * dpr;
      h = canvas.height = window.innerHeight * dpr;
    };
    window.addEventListener('resize', onResize);

    const particles = Array.from({ length: 84 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 84 + Math.random() * 0.25;
      const dist = 260 + Math.random() * 560;
      return {
        angle,
        dist,
        targetDist: 92 + (i % 5) * 26,
        speed: 0.004 + Math.random() * 0.006,
        size: 1.1 + Math.random() * 2.1,
        alpha: 0.25 + Math.random() * 0.65,
      };
    });

    const startTime = performance.now();
    let raf = 0;

    const render = (now: number) => {
      const elapsed = Math.max(0, (now - startTime) / 1000);
      const cx = w / 2;
      const cy = h * 0.43;
      const curPhase = phaseRef.current;

      ctx.clearRect(0, 0, w, h);

      // Soft breathing radial bloom
      const bloomR = Math.max(
        1,
        Math.min(w, h) * (curPhase === 'exit' ? 0.92 : 0.44 + Math.sin(elapsed * 2.6) * 0.03)
      );
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, bloomR);
      grad.addColorStop(0, `${accent}42`);
      grad.addColorStop(0.35, `${accent}16`);
      grad.addColorStop(1, 'rgba(3,6,14,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const converge = Math.max(0, Math.min(1, elapsed / 1.05));
      const eased = Math.max(0, 1 - Math.pow(1 - converge, 3));
      const expandExit = curPhase === 'exit' ? 1.8 : 1;

      // Rotating precision degree ring
      const outerR = Math.max(
        4,
        Math.min(w, h) * 0.21 * (0.45 + eased * 0.55) * expandExit
      );
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(elapsed * 0.35);
      ctx.strokeStyle = `${accent}55`;
      ctx.lineWidth = 1.2 * dpr;
      for (let t = 0; t < 48; t++) {
        const a = (Math.PI * 2 * t) / 48;
        const inner = outerR * (t % 4 === 0 ? 0.90 : 0.95);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
        ctx.stroke();
      }
      ctx.restore();

      // Dual counter-rotating neural arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-elapsed * 0.72);
      ctx.strokeStyle = `${accent}CC`;
      ctx.lineWidth = 2.4 * dpr;
      for (let k = 0; k < 3; k++) {
        const startA = k * ((Math.PI * 2) / 3);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, outerR * 0.79), startA, startA + 1.05);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(elapsed * 1.15);
      ctx.strokeStyle = `rgba(255,255,255,0.55)`;
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, outerR * 0.67), 0, Math.PI * 0.68);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1, outerR * 0.67), Math.PI, Math.PI * 1.68);
      ctx.stroke();
      ctx.restore();

      // Expanding pulse wave ring
      const pulseT = ((elapsed * 0.85) % 1 + 1) % 1;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, outerR * (0.62 + pulseT * 0.95)), 0, Math.PI * 2);
      ctx.strokeStyle = `${accent}${Math.round((1 - pulseT) * 110)
        .toString(16)
        .padStart(2, '0')}`;
      ctx.lineWidth = 1.5 * dpr;
      ctx.stroke();

      // Converging orbital particle field
      for (const p of particles) {
        p.angle += p.speed * (curPhase === 'lock' ? 0.65 : 1.35);
        const radius = Math.max(
          0,
          (p.dist + (p.targetDist - p.dist) * eased) * dpr * 0.72 * expandExit
        );
        const px = cx + Math.cos(p.angle) * radius;
        const py = cy + Math.sin(p.angle) * radius;
        ctx.fillStyle = accent;
        ctx.globalAlpha = p.alpha * (curPhase === 'exit' ? 0.35 : 0.85);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(0.5, p.size * dpr * 0.8), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [accent]);

  // Real startup automation probes + automatic female welcome speech + auto-enter
  useEffect(() => {
    playPowerChime('on');

    const tLock = window.setTimeout(() => {
      setPhase('lock');
      onSpeakWelcome(greeting.spoken, greeting.voicePersonaId);
    }, 520);

    // Probe real backend health
    const t0 = performance.now();
    fetch('/api/health', { signal: AbortSignal.timeout(2500) })
      .then((res) => {
        const ms = Math.max(1, Math.round(performance.now() - t0));
        const next: AutomationCheckState = {
          ...checksRef.current,
          serverOk: res.ok,
          latencyMs: ms,
        };
        checksRef.current = next;
        setChecks(next);
      })
      .catch(() => {
        const next: AutomationCheckState = {
          ...checksRef.current,
          serverOk: false,
          latencyMs: null,
        };
        checksRef.current = next;
        setChecks(next);
      });

    // Silently probe local Desktop PC Bridge
    fetch('http://127.0.0.1:3847/health', { signal: AbortSignal.timeout(950) })
      .then((res) => {
        const next: AutomationCheckState = {
          ...checksRef.current,
          pcBridgeOk: res.ok,
        };
        checksRef.current = next;
        setChecks(next);
      })
      .catch(() => {
        const next: AutomationCheckState = {
          ...checksRef.current,
          pcBridgeOk: false,
        };
        checksRef.current = next;
        setChecks(next);
      });

    const finish = () => {
      if (doneRef.current) return;
      doneRef.current = true;
      setPhase('exit');
      window.setTimeout(() => {
        onComplete({
          serverOk: checksRef.current.serverOk !== false,
          latencyMs: checksRef.current.latencyMs,
          pcBridgeOk: checksRef.current.pcBridgeOk === true,
          headline: greeting.headline,
          subtitle: greeting.subtitle,
          spoken: greeting.spoken,
        });
      }, 520);
    };

    const tAutoFinish = window.setTimeout(finish, 3300);

    return () => {
      window.clearTimeout(tLock);
      window.clearTimeout(tAutoFinish);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTapToProceed = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onSpeakWelcome(greeting.spoken, greeting.voicePersonaId, true);
    setPhase('exit');
    window.setTimeout(() => {
      onComplete({
        serverOk: checksRef.current.serverOk !== false,
        latencyMs: checksRef.current.latencyMs,
        pcBridgeOk: checksRef.current.pcBridgeOk === true,
        headline: greeting.headline,
        subtitle: greeting.subtitle,
        spoken: greeting.spoken,
      });
    }, 420);
  };

  return (
    <div
      onClick={handleTapToProceed}
      className={`fixed inset-0 z-[100] bg-[#03060E] text-white overflow-hidden select-none cursor-pointer transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        phase === 'exit' ? 'opacity-0 scale-110 pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="status"
      aria-label="Zara OS Automated Boot Sequence"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />

      {/* Center Neural Core Emblem + Seamless Greeting */}
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-center px-6 pb-10 text-center">
        <div
          className={`relative transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            phase === 'gather' ? 'scale-50 opacity-0' : 'scale-100 opacity-100'
          }`}
          style={{ marginTop: '-6vh' }}
        >
          <div
            className="p-1.5 rounded-full"
            style={{
              boxShadow: `0 0 55px ${accent}66`,
              border: `1.5px solid ${accent}AA`,
            }}
          >
            <PersonaAvatar
              personaId={hostPersonaId}
              size="xl"
              className="rounded-full border border-white/25"
            />
          </div>
        </div>

        <div
          className={`mt-10 space-y-2 transition-all duration-700 delay-100 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            phase === 'gather' ? 'opacity-0 translate-y-5' : 'opacity-100 translate-y-0'
          }`}
        >
          <div
            className="text-[11px] font-mono tracking-[0.26em] uppercase"
            style={{ color: accent }}
          >
            {hostPersona.name} · Zara OS
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-white">
            {greeting.headline}
          </h1>
          <p className="text-sm sm:text-base text-slate-300 max-w-lg mx-auto leading-relaxed">
            {greeting.subtitle}
          </p>
        </div>

        {/* Live Unboxed Automation Telemetry Strip */}
        <div
          className={`fixed bottom-8 left-0 right-0 px-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] sm:text-xs font-mono text-slate-400 transition-opacity duration-500 ${
            phase === 'gather' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <span className={checks.serverOk ? 'text-emerald-300' : 'text-slate-400'}>
            {checks.serverOk === null
              ? lang === 'bn'
                ? 'সার্ভার যাচাই...'
                : 'Checking server...'
              : checks.serverOk
                ? lang === 'bn'
                  ? `সার্ভার সচল (${checks.latencyMs ?? 0}ms)`
                  : `Server OK (${checks.latencyMs ?? 0}ms)`
                : lang === 'bn'
                  ? 'অফলাইন মোড'
                  : 'Offline mode'}
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="text-slate-200">{activeEngineLabel}</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="tabular-nums">
            {lang === 'bn' ? `${memoriesCount} মেমোরি` : `${memoriesCount} Memories`}
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="tabular-nums">
            {lang === 'bn' ? `${pendingTasksCount} টাস্ক` : `${pendingTasksCount} Pending`}
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="tabular-nums">
            {lang === 'bn'
              ? `${activeWorkflowsCount} অটো-ফ্লো`
              : `${activeWorkflowsCount} Workflows`}
          </span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className={checks.pcBridgeOk ? 'text-sky-300' : 'text-slate-500'}>
            {checks.pcBridgeOk === null
              ? 'PC Bridge...'
              : checks.pcBridgeOk
                ? lang === 'bn'
                  ? 'PC সংযুক্ত'
                  : 'PC Connected'
                : lang === 'bn'
                  ? 'PC স্ট্যান্ডবাই'
                  : 'PC Standby'}
          </span>
        </div>

        <div className="fixed bottom-2.5 left-0 right-0 text-center text-[10px] text-slate-600 flex items-center justify-center gap-1.5">
          <Volume2 className="w-3 h-3" style={{ color: accent }} />
          <span>
            {lang === 'bn'
              ? 'স্বয়ংক্রিয়ভাবে চালু হচ্ছে · যেকোনো জায়গায় ট্যাপ করলে সাথে সাথে সাউন্ডসহ প্রবেশ করবে'
              : 'Auto-launching · Tap anywhere to play voice & enter immediately'}
          </span>
        </div>
      </div>
    </div>
  );
};

interface ZaraShutdownOverlayProps {
  mode: 'shutting_down' | 'standby';
  lang: LanguageCode;
  personaId: PersonaId;
  displayName: string;
  onPowerOn: () => void;
}

export const ZaraShutdownOverlay: React.FC<ZaraShutdownOverlayProps> = ({
  mode,
  lang,
  personaId,
  displayName,
  onPowerOn,
}) => {
  const hostPersonaId = getFemaleWelcomePersona(personaId);
  const hostPersona = PERSONAS[hostPersonaId] ?? PERSONAS.maya;
  const accent = hostPersona.accentHex || '#0EA5E9';
  const farewell = buildFarewellMessage(lang, personaId, displayName);
  const [clock, setClock] = useState(() => new Date());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mode === 'shutting_down') {
      playPowerChime('off');
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== 'standby') return;
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  // Smooth closing implosion canvas
  useEffect(() => {
    if (mode !== 'shutting_down') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = (canvas.width = window.innerWidth * dpr);
    const h = (canvas.height = window.innerHeight * dpr);
    const cx = w / 2;
    const cy = h / 2;
    const start = performance.now();
    let raf = 0;

    const sparks = Array.from({ length: 64 }, (_, i) => ({
      angle: (Math.PI * 2 * i) / 64,
      dist: 120 + Math.random() * 440,
      size: 1.2 + Math.random() * 2,
    }));

    const draw = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - start) / 1450));
      const easeIn = Math.pow(p, 2.2);
      ctx.clearRect(0, 0, w, h);

      // Contracting rings
      const r = Math.max(4, Math.min(w, h) * 0.36 * (1 - easeIn));
      ctx.strokeStyle = `${accent}${Math.round((1 - p * 0.65) * 180)
        .toString(16)
        .padStart(2, '0')}`;
      ctx.lineWidth = 2.2 * dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Particles pulled back into core
      for (const s of sparks) {
        const d = Math.max(0, s.dist * (1 - easeIn) * dpr);
        ctx.fillStyle = accent;
        ctx.globalAlpha = 0.85 * (1 - p * 0.4);
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(s.angle + p * 2.4) * d,
          cy + Math.sin(s.angle + p * 2.4) * d,
          Math.max(0.5, s.size * dpr),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Optical shutdown beam closing to dot
      if (p > 0.55) {
        const beamP = (p - 0.55) / 0.45;
        const halfW = Math.max(0, (w / 2) * (1 - beamP));
        ctx.fillStyle = `rgba(255,255,255,${0.95 - beamP * 0.35})`;
        ctx.fillRect(cx - halfW, cy - 1.5 * dpr, halfW * 2, 3 * dpr);
      }

      if (p < 1) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mode, accent]);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-[#02040A] text-white overflow-hidden select-none"
      role="dialog"
      aria-label={mode === 'shutting_down' ? 'Zara OS Closing' : 'Zara OS Standby'}
    >
      {mode === 'shutting_down' ? (
        <div className="relative w-full h-full flex items-center justify-center">
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
          <div className="relative z-10 flex flex-col items-center text-center px-6 animate-zara-shrink-fade">
            <div
              className="w-28 h-28 rounded-full flex items-center justify-center border mb-5"
              style={{
                borderColor: `${accent}88`,
                boxShadow: `0 0 48px ${accent}44`,
              }}
            >
              <PersonaAvatar personaId={hostPersonaId} size="lg" className="rounded-full" />
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
              {farewell.headline}
            </h2>
            <p className="mt-2 text-sm text-slate-400 max-w-md">{farewell.spoken}</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center px-6 animate-zara-fade-in">
          <div className="font-mono text-5xl sm:text-6xl font-light tracking-wider tabular-nums text-slate-100">
            {clock.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {clock.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
          </div>

          <button
            type="button"
            onClick={onPowerOn}
            className="group relative mt-10 w-32 h-32 rounded-full flex flex-col items-center justify-center gap-2 border transition-all duration-300 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            style={{
              borderColor: `${accent}99`,
              background: `radial-gradient(circle, ${accent}26 0%, rgba(3,6,14,0.92) 74%)`,
              boxShadow: `0 0 48px ${accent}44`,
            }}
            aria-label={lang === 'bn' ? 'জারা ওএস চালু করুন' : 'Power On Zara OS'}
          >
            <div
              className="absolute inset-0 rounded-full animate-zara-pulse-ring pointer-events-none"
              style={{ border: `1.5px solid ${accent}77` }}
            />
            <Power className="w-9 h-9 transition-transform duration-300 group-hover:scale-110" style={{ color: accent }} />
            <span className="text-xs font-medium tracking-wide text-slate-100">
              {lang === 'bn' ? 'চালু করুন' : 'Power On'}
            </span>
          </button>

          <p className="mt-6 text-xs text-slate-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" style={{ color: accent }} />
            <span>
              {lang === 'bn'
                ? `${hostPersona.name} স্ট্যান্ডবাই মোডে আছে — চালু করতে চাপুন`
                : `${hostPersona.name} is in standby — tap to launch automation`}
            </span>
          </p>
        </div>
      )}
    </div>
  );
};
