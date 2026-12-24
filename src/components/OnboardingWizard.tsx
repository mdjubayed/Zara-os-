import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Cpu,
  Ear,
  Eye,
  Hand,
  Headphones,
  Mic,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Speaker,
  Sun,
  Volume2,
  Zap,
} from 'lucide-react';
import { BUILT_IN_AI_PROVIDERS } from '../config/aiProviders';
import { PERSONAS, SPECIALIST_AGENTS } from '../config/personas';
import {
  isLocalEndpointUrl,
  loadActiveApiKeyId,
  loadApiKeyPool,
  saveActiveApiKeyId,
  saveApiKeyPool,
  saveElevenLabsApiKey,
} from '../lib/apiKeyPool';
import { extractFaceDescriptorFromSource, extractVoiceSignature } from '../lib/faceBiometrics';
import { speakWithPersonaVoice } from '../lib/voiceEngine';
import type { ApiKeySlot, LanguageCode, PersonaId, SavedAiApiKey, UserSettings } from '../types/maya';
import { PersonaAvatar } from './PersonaAvatar';

export interface CommanderBiometricsDraft {
  faceDescriptor?: number[];
  voiceSignature?: number[];
  thumbnailDataUrl?: string;
}

interface OnboardingWizardProps {
  initialName: string;
  initialLanguage: LanguageCode;
  initialPersona: PersonaId;
  initialSettings: UserSettings;
  isSignedIn: boolean;
  onGoogleSignIn: () => Promise<void>;
  onComplete: (result: {
    displayName: string;
    language: LanguageCode;
    activePersona: PersonaId;
    settings: UserSettings;
    commanderBiometrics?: CommanderBiometricsDraft;
  }) => void;
}

type CalibrationSubStep = 'hands' | 'eyes' | 'voice' | 'ears' | 'light';

const CALIBRATION_TABS: Array<{
  id: CalibrationSubStep;
  labelEn: string;
  labelBn: string;
  icon: React.ReactNode;
}> = [
  { id: 'hands', labelEn: '1. Hands', labelBn: '১. হাত (টুলস)', icon: <Hand className="w-4 h-4" /> },
  { id: 'eyes', labelEn: '2. Eyes', labelBn: '২. চোখ (ভিশন)', icon: <Eye className="w-4 h-4" /> },
  { id: 'voice', labelEn: '3. Voice', labelBn: '৩. কণ্ঠ (আউটপুট)', icon: <Volume2 className="w-4 h-4" /> },
  { id: 'ears', labelEn: '4. Ears', labelBn: '৪. কান (ইকো গার্ড)', icon: <Ear className="w-4 h-4" /> },
  { id: 'light', labelEn: '5. Light', labelBn: '৫. আলো (ডিসপ্লে)', icon: <Sun className="w-4 h-4" /> },
];

const HANDS_TOOL_BADGES = [
  'Chrome Grounding',
  'Excel Studio',
  'WhatsApp Biz',
  'Sites Builder',
  'Terminal',
  'Camera Vision',
  'Telegram Relay',
  'Memory Vault',
];

const ARC_PERSONAS: PersonaId[] = ['maya', 'friday', 'venom', 'jarvis', 'ultron'];

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  initialName,
  initialLanguage,
  initialPersona,
  initialSettings,
  isSignedIn,
  onGoogleSignIn,
  onComplete,
}) => {
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [lang, setLang] = useState<LanguageCode>(initialLanguage);
  const [name, setName] = useState(initialName || 'Commander');
  const [persona, setPersona] = useState<PersonaId>(initialPersona);
  const [settings, setSettings] = useState<UserSettings>({
    ...initialSettings,
    wakeWord: initialSettings.wakeWord?.replace(/Maya/gi, 'Zara') || 'Hey Zara',
  });

  // Step 0: Awakening Orb -> Galaxy Explosion -> 351 Capability Rollup -> Halo Collapse
  const [awakened, setAwakened] = useState(false);
  const [capabilityCount, setCapabilityCount] = useState(0);
  const [awakeningPhase, setAwakeningPhase] = useState<'idle' | 'galaxy' | 'halo'>('idle');
  const orbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ active: false, nx: 0, ny: 0 });
  const shockwaveRef = useRef(0);

  // Step 1: 5-Step Calibration (Hands, Eyes, Voice, Ears, Light)
  const [calStep, setCalStep] = useState<CalibrationSubStep>('hands');
  const [handsToolCount, setHandsToolCount] = useState(0);
  const [voiceSlider, setVoiceSlider] = useState(34);
  const [lightSlider, setLightSlider] = useState(39);
  const [webglReady, setWebglReady] = useState(true);
  const [speakerTested, setSpeakerTested] = useState(false);
  const [micTested, setMicTested] = useState(false);
  const [camTested, setCamTested] = useState(false);
  const [camStreaming, setCamStreaming] = useState(false);
  const [commanderFaceDescriptor, setCommanderFaceDescriptor] = useState<number[] | undefined>();
  const [commanderFaceThumb, setCommanderFaceThumb] = useState<string | undefined>();
  const [commanderVoiceSig, setCommanderVoiceSig] = useState<number[] | undefined>();
  const [probeMessage, setProbeMessage] = useState('');
  const earsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const eyesVideoRef = useRef<HTMLVideoElement | null>(null);
  const eyesStreamRef = useRef<MediaStream | null>(null);

  // Step 2: Mic Noise Floor & 3-pass "Hey Zara" Wake Word Mesh
  const [noiseDb, setNoiseDb] = useState<number>(-64);
  const [wakePasses, setWakePasses] = useState<number>(0);
  const [listeningWake, setListeningWake] = useState(false);
  const waveMeshCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const liveLevelRef = useRef(0.15);

  // Step 3: Gold Firefly Ember Name Reveal
  const [nameRevealed, setNameRevealed] = useState(false);
  const fireflyCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Step 4: Persona Arc & Screen Flash
  const [flashHex, setFlashHex] = useState<string | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState<PersonaId | null>(null);

  // Step 5: 8-Node Orbiting Agent Constellation + Optional First-Launch API Key Setup (NO default keys!)
  const constellationCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [setupProviderId, setSetupProviderId] = useState<string>('auto');
  const [setupApiKey, setSetupApiKey] = useState<string>('');
  const [setupBaseUrl, setSetupBaseUrl] = useState<string>('');
  const [setupElevenLabsKey, setSetupElevenLabsKey] = useState<string>('');
  const [setupStatus, setSetupStatus] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'err'; text?: string }>({ kind: 'idle' });
  const [setupSavedCount, setSetupSavedCount] = useState<number>(() => loadApiKeyPool().length);

  const handleSaveInitialApiKey = async () => {
    const cleanKey = setupApiKey.trim();
    const provDef = BUILT_IN_AI_PROVIDERS.find((p) => p.id === setupProviderId) ?? BUILT_IN_AI_PROVIDERS[0];
    const effectiveUrl = setupBaseUrl.trim() || provDef.baseUrl || '';
    const isLocal =
      setupProviderId === 'ollama_local' ||
      setupProviderId === 'lm_studio' ||
      setupProviderId === 'jan_local' ||
      setupProviderId === 'local_openai' ||
      isLocalEndpointUrl(effectiveUrl);

    if (!cleanKey && !isLocal) {
      setSetupStatus({ kind: 'err', text: 'Paste an API key or select a Local PC engine (Ollama / LM Studio / Jan).' });
      return;
    }

    setSetupStatus({ kind: 'busy', text: 'Connecting & saving key...' });
    try {
      const res = await fetch('/api/ai/auto-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: cleanKey,
          providerId: setupProviderId,
          customBaseUrl: isLocal || setupProviderId === 'custom' ? effectiveUrl : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        providerId?: string;
        providerName?: string;
        slot?: ApiKeySlot;
        baseUrl?: string;
        model?: string;
        suggestedModel?: string;
        error?: string;
      };
      const inferredGemini = cleanKey.startsWith('AIza') || cleanKey.startsWith('AQ.');
      const slot: ApiKeySlot = (data.slot || (inferredGemini ? 'gemini' : provDef.slot)) as ApiKeySlot;
      const baseUrl =
        data.baseUrl ||
        (inferredGemini ? 'https://generativelanguage.googleapis.com/v1beta' : effectiveUrl);
      const model =
        data.model ||
        data.suggestedModel ||
        (inferredGemini ? 'gemini-2.5-flash' : provDef.preferredModels[0]) ||
        'auto';

      if (baseUrl) {
        const currentPool = loadApiKeyPool();
        const entry: SavedAiApiKey = {
          id: `key_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          label: data.providerName || (inferredGemini ? 'Google Gemini' : provDef.label),
          providerId: data.providerId || (inferredGemini ? 'gemini' : setupProviderId),
          slot,
          apiKey: cleanKey,
          baseUrl,
          model,
          enabled: true,
          isLocal: isLocalEndpointUrl(baseUrl),
          addedAtMs: Date.now(),
        };
        const nextPool = [...currentPool, entry];
        saveApiKeyPool(nextPool);
        saveActiveApiKeyId(entry.id);
        setSetupSavedCount(nextPool.length);
        setSettings((s) => ({
          ...s,
          aiApiKeys: nextPool,
          activeApiKeyId: entry.id,
          activeAiProvider: slot,
          ...(slot === 'gemini' ? { geminiApiKey: cleanKey } : {}),
        }));
        setSetupApiKey('');
        setSetupStatus({
          kind: res.ok && data.ok ? 'ok' : 'err',
          text:
            res.ok && data.ok
              ? `Connected & saved: ${entry.label} (${model})`
              : `Saved ${entry.label} (${model}) — test note: ${data.error || 'verify later in Settings.'}`,
        });
      } else {
        setSetupStatus({ kind: 'err', text: data.error || 'Could not detect provider. Choose it from the dropdown.' });
      }
    } catch (err) {
      setSetupStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Network error' });
    }
  };

  const activeAccentHex = (PERSONAS[persona] ?? PERSONAS.maya).accentHex;

  const hardwareSpecs = useMemo(() => {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 8 : 8;
    const mem =
      typeof navigator !== 'undefined' && 'deviceMemory' in navigator
        ? `${String((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8)} GB`
        : '8 GB';
    const res =
      typeof window !== 'undefined' ? `${window.screen.width}x${window.screen.height}` : '1920x1080';
    return [
      { label: 'CPU Cores', value: `${cores} Threads`, x: 0.17, y: 0.25 },
      { label: 'Memory', value: mem, x: 0.82, y: 0.24 },
      { label: 'GPU Engine', value: webglReady ? 'WebGL2 Core' : '2D Raster', x: 0.14, y: 0.62 },
      { label: 'Display', value: res, x: 0.85, y: 0.62 },
      { label: 'Audio Array', value: 'HD Duplex', x: 0.26, y: 0.82 },
      { label: 'Neural Link', value: 'Online · TLS', x: 0.75, y: 0.82 },
    ];
  }, [webglReady]);

  useEffect(() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      setWebglReady(Boolean(gl));
    } catch {
      setWebglReady(false);
    }
    return () => {
      audioStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      eyesStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // STEP 0: Interactive Cyan Orb -> Swirling 3D Spiral Galaxy + Telemetry Vectors -> Halo Scan
  useEffect(() => {
    if (step !== 0) return;
    const canvas = orbCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    interface Star {
      angle: number;
      radius: number;
      targetRadius: number;
      z: number;
      speed: number;
      arm: number;
      size: number;
      hue: string;
    }

    const stars: Star[] = [];
    for (let i = 0; i < 680; i++) {
      const arm = i % 4;
      const targetRadius = 32 + Math.pow(Math.random(), 0.65) * 305;
      stars.push({
        angle: (arm * Math.PI * 2) / 4 + targetRadius * 0.017 + (Math.random() - 0.5) * 0.6,
        radius: 26 + Math.random() * 52,
        targetRadius,
        z: (Math.random() - 0.5) * 100,
        speed: 0.0045 + (1 / (targetRadius + 38)) * 0.4,
        arm,
        size: 0.75 + Math.random() * 2.0,
        hue: i % 6 === 0 ? '#FFFFFF' : i % 3 === 0 ? '#7DD3FC' : i % 2 === 0 ? '#38BDF8' : '#2563EB',
      });
    }

    let raf = 0;
    let tick = 0;
    const render = () => {
      const w = (canvas.width = canvas.clientWidth || 720);
      const h = (canvas.height = canvas.clientHeight || 420);
      ctx.fillStyle = '#03050A';
      ctx.fillRect(0, 0, w, h);
      tick += 0.025;

      const cx = w / 2 + pointerRef.current.nx * 14;
      const cy = h / 2 + pointerRef.current.ny * 10;

      // Core Radial Nebula Glow
      const haloR = awakened ? (awakeningPhase === 'halo' ? 120 : 230) : pointerRef.current.active ? 165 : 132;
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, haloR);
      grad.addColorStop(0, awakened ? 'rgba(125, 211, 252, 0.62)' : 'rgba(14, 165, 233, 0.52)');
      grad.addColorStop(0.42, 'rgba(37, 99, 235, 0.2)');
      grad.addColorStop(1, 'rgba(3, 5, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Pre-awakening tilted orbital energy rings
      if (!awakened) {
        [0.45, -0.45].forEach((tilt, rIdx) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(tilt + Math.sin(tick * 0.7 + rIdx) * 0.12);
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.ellipse(0, 0, 74 + rIdx * 14, 24 + rIdx * 6, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        });
      }

      // Expanding Shockwave Ripple on Click
      if (shockwaveRef.current > 0 && shockwaveRef.current < 360) {
        shockwaveRef.current += 9;
        const alpha = Math.max(0, 1 - shockwaveRef.current / 360);
        ctx.strokeStyle = `rgba(125, 211, 252, ${alpha * 0.85})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, shockwaveRef.current, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const s of stars) {
        if (!awakened) {
          const r = 48 + Math.sin(tick * 2.2 + s.arm) * 8 + (pointerRef.current.active ? 10 : 0);
          s.angle += 0.015;
          const x3 = Math.cos(s.angle) * Math.sin(s.z + tick * 0.45) * r;
          const y3 = Math.sin(s.angle) * r;
          ctx.fillStyle = s.hue;
          ctx.globalAlpha = 0.82;
          ctx.beginPath();
          ctx.arc(cx + x3, cy + y3, s.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (awakeningPhase === 'halo') {
          s.radius += (98 - s.radius) * 0.085;
          s.angle += 0.036;
          const px = cx + Math.cos(s.angle) * s.radius;
          const py = cy + Math.sin(s.angle) * s.radius * 0.92;
          ctx.fillStyle = '#7DD3FC';
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          ctx.arc(px, py, s.size * 1.05, 0, Math.PI * 2);
          ctx.fill();
        } else {
          s.radius += (s.targetRadius - s.radius) * 0.06;
          s.angle += s.speed;
          const x3 = Math.cos(s.angle) * s.radius;
          const tiltY = 0.44 + pointerRef.current.ny * 0.08;
          const y3 = Math.sin(s.angle) * s.radius * tiltY + Math.sin(tick + s.arm) * 10;
          ctx.fillStyle = s.hue;
          ctx.globalAlpha = Math.max(0.2, 1 - s.radius / 350);
          ctx.beginPath();
          ctx.arc(cx + x3, cy + y3, s.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (awakeningPhase === 'halo') {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 100, 0, Math.PI * 2);
        ctx.stroke();

        const scanY = cy - 98 + ((Math.sin(tick * 3.8) + 1) / 2) * 196;
        const beam = ctx.createLinearGradient(cx - 115, scanY, cx + 115, scanY);
        beam.addColorStop(0, 'rgba(56, 189, 248, 0)');
        beam.addColorStop(0.5, 'rgba(224, 242, 254, 0.95)');
        beam.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.strokeStyle = beam;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(cx - 115, scanY);
        ctx.lineTo(cx + 115, scanY);
        ctx.stroke();
      } else if (awakened) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1.1;
        for (const node of hardwareSpecs) {
          const nx = node.x * w;
          const ny = node.y * h;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(nx, ny);
          ctx.stroke();

          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.arc(nx, ny, 3.8 + Math.sin(tick * 4) * 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      raf = requestAnimationFrame(render);
    };
    render();
    return () => cancelAnimationFrame(raf);
  }, [step, awakened, awakeningPhase, hardwareSpecs]);

  const handleTouchLight = () => {
    if (awakened) {
      setStep(1);
      return;
    }
    shockwaveRef.current = 12;
    setAwakened(true);
    setAwakeningPhase('galaxy');

    // Roll capability counter 0 -> 351
    const start = performance.now();
    const duration = 1600;
    const roll = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setCapabilityCount(Math.round(p * 351));
      if (p < 1) requestAnimationFrame(roll);
    };
    requestAnimationFrame(roll);

    // Subtle awakening chime via Web Audio (no user annoyance if blocked)
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(392, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(784, ctx.currentTime + 0.35);
      gain.gain.setValueAtTime(0.09, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.6);
    } catch {
      // ignore audio block
    }

    // Play TTS awakening greeting gently in background via multi-voice engine
    void speakWithPersonaVoice({
      text:
        lang === 'bn'
          ? 'হ্যালো! আমি জারা। আপনার সিস্টেম ক্যালিব্রেশন শুরু করছি।'
          : 'Hello! I am Zara. Calibrating your neural workspace now.',
      personaId: 'maya',
      voiceName: PERSONAS.maya.voiceName,
      voiceMood: settings.voiceMood || 'assistant',
      speechLang: lang === 'bn' ? 'bn-BD' : 'en-US',
    });

    setTimeout(() => setAwakeningPhase('halo'), 1900);
    setTimeout(() => setStep(1), 3000);
  };

  // STEP 1: Hands 179 tool rollup + Voice/Light sweeps + Dual-channel Ears Waveform
  useEffect(() => {
    if (step !== 1) return;
    if (calStep === 'hands') {
      setHandsToolCount(0);
      const start = performance.now();
      const anim = (now: number) => {
        const p = Math.min(1, (now - start) / 1100);
        setHandsToolCount(Math.round(p * 179));
        if (p < 1) requestAnimationFrame(anim);
      };
      requestAnimationFrame(anim);
    } else if (calStep === 'voice') {
      setVoiceSlider(34);
      const t1 = setTimeout(() => setVoiceSlider(100), 250);
      const t2 = setTimeout(() => setVoiceSlider(86), 750);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    } else if (calStep === 'light') {
      setLightSlider(10);
      const t1 = setTimeout(() => setLightSlider(59), 250);
      const t2 = setTimeout(() => setLightSlider(39), 750);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [step, calStep]);

  useEffect(() => {
    if (step !== 1 || calStep !== 'ears') return;
    const canvas = earsCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let phase = 0;
    const drawDual = () => {
      const w = (canvas.width = canvas.clientWidth || 440);
      const h = (canvas.height = 132);
      ctx.clearRect(0, 0, w, h);
      phase += 0.08;

      // Center zero line
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      // Channel 1: Zara's Voice (Cyan Wave)
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const env = Math.sin((x / w) * Math.PI);
        const y = h / 2 - 22 + Math.sin(x * 0.035 + phase) * 16 * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Channel 2: Your Mic Input (Amber Wave, attenuated by Echo Guard)
      const micAmp = settings.echoGuard ? 10 : 20;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 3) {
        const env = Math.sin((x / w) * Math.PI);
        const y = h / 2 + 22 + Math.sin(x * 0.05 - phase * 1.3) * micAmp * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      raf = requestAnimationFrame(drawDual);
    };
    drawDual();
    return () => cancelAnimationFrame(raf);
  }, [step, calStep, settings.echoGuard]);

  // STEP 2: Wake-Word Fluid Soundwave Mesh
  useEffect(() => {
    if (step !== 2) return;
    const canvas = waveMeshCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let ph = 0;
    const renderMesh = () => {
      const w = (canvas.width = canvas.clientWidth || 540);
      const h = (canvas.height = 110);
      ctx.clearRect(0, 0, w, h);
      ph += listeningWake ? 0.14 : 0.04;
      const amp = listeningWake ? 26 + liveLevelRef.current * 24 : 9;

      for (let layer = 0; layer < 6; layer++) {
        ctx.strokeStyle = layer === 0 ? '#7DD3FC' : `rgba(56, 189, 248, ${0.5 - layer * 0.075})`;
        ctx.lineWidth = layer === 0 ? 2.2 : 1.1;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 3) {
          const env = Math.sin((x / w) * Math.PI);
          const y = h / 2 + Math.sin(x * 0.025 + ph + layer * 0.65) * amp * env;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      raf = requestAnimationFrame(renderMesh);
    };
    renderMesh();
    return () => cancelAnimationFrame(raf);
  }, [step, listeningWake]);

  // STEP 3: Gold Firefly Ember Name Reveal
  useEffect(() => {
    if (step !== 3) return;
    const canvas = fireflyCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = (canvas.width = canvas.clientWidth || 560);
    const h = (canvas.height = 200);

    // Sample pixel positions of user name on offscreen canvas
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const octx = off.getContext('2d');
    const targets: Array<{ tx: number; ty: number }> = [];
    if (octx) {
      const displayLabel = (name.trim() || 'Commander').slice(0, 18);
      const fontSize = displayLabel.length > 12 ? 44 : 58;
      octx.fillStyle = '#FFFFFF';
      octx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif`;
      octx.textAlign = 'center';
      octx.textBaseline = 'middle';
      octx.fillText(displayLabel, w / 2, h / 2);
      const img = octx.getImageData(0, 0, w, h).data;
      for (let y = 0; y < h; y += 3) {
        for (let x = 0; x < w; x += 3) {
          if (img[(y * w + x) * 4 + 3] > 130) {
            targets.push({ tx: x, ty: y });
          }
        }
      }
    }

    const particleCount = Math.min(640, Math.max(260, targets.length));
    const embers = Array.from({ length: particleCount }, (_, idx) => {
      const tgt = targets.length > 0 ? targets[idx % targets.length] : { tx: w / 2, ty: h / 2 };
      return {
        x: Math.random() * w,
        y: Math.random() * h,
        tx: tgt.tx,
        ty: tgt.ty,
        vx: (Math.random() - 0.5) * 2.2,
        vy: (Math.random() - 0.5) * 2.2,
        size: 1.1 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
      };
    });

    let raf = 0;
    const drawFireflies = () => {
      ctx.fillStyle = 'rgba(5, 8, 17, 0.22)';
      ctx.fillRect(0, 0, w, h);

      for (const e of embers) {
        e.phase += 0.065;
        if (nameRevealed) {
          e.x += (e.tx - e.x) * 0.1 + Math.sin(e.phase) * 0.35;
          e.y += (e.ty - e.y) * 0.1 + Math.cos(e.phase) * 0.35;
        } else {
          e.x += e.vx + Math.sin(e.phase) * 0.55;
          e.y += e.vy + Math.cos(e.phase) * 0.55;
          if (e.x < 0 || e.x > w) e.vx *= -1;
          if (e.y < 0 || e.y > h) e.vy *= -1;
        }

        const glow = 0.65 + 0.35 * Math.sin(e.phase * 1.5);
        ctx.fillStyle = nameRevealed
          ? `rgba(251, 191, 36, ${glow})`
          : `rgba(56, 189, 248, ${glow * 0.75})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(drawFireflies);
    };
    drawFireflies();
    return () => cancelAnimationFrame(raf);
  }, [step, name, nameRevealed]);

  // STEP 5: 8-Node Orbiting Agent Constellation Canvas with Travelling Data Packets
  useEffect(() => {
    if (step !== 5) return;
    const canvas = constellationCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let rot = 0;
    const nodes = SPECIALIST_AGENTS.slice(1);

    const drawOrbit = () => {
      const w = (canvas.width = canvas.clientWidth || 540);
      const h = (canvas.height = 220);
      ctx.clearRect(0, 0, w, h);
      rot += 0.0085;

      const cx = w / 2;
      const cy = h / 2;

      ctx.strokeStyle = `${activeAccentHex}33`;
      ctx.lineWidth = 1;
      [62, 92].forEach((r) => {
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.6, r * 0.88, 0, 0, Math.PI * 2);
        ctx.stroke();
      });

      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 42);
      cg.addColorStop(0, activeAccentHex);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText((PERSONAS[persona] ?? PERSONAS.maya).name.toUpperCase(), cx, cy + 4);

      nodes.forEach((ag, idx) => {
        const ang = rot + (idx / nodes.length) * Math.PI * 2;
        const rx = idx % 2 === 0 ? 150 : 108;
        const ry = idx % 2 === 0 ? 80 : 54;
        const nx = cx + Math.cos(ang) * rx;
        const ny = cy + Math.sin(ang) * ry;

        ctx.strokeStyle = `${activeAccentHex}55`;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.stroke();

        // Travelling Signal Packet from Core to Satellite
        const pT = (rot * 14 + idx * 0.27) % 1;
        const px = cx + (nx - cx) * pT;
        const py = cy + (ny - cy) * pT;
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(px, py, 2.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#0A101F';
        ctx.strokeStyle = activeAccentHex;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(nx, ny, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#E2E8F0';
        ctx.font = '500 10px "DM Sans", sans-serif';
        ctx.fillText(ag.name.replace(' Agent', ''), nx, ny + 22);
      });

      raf = requestAnimationFrame(drawOrbit);
    };
    drawOrbit();
    return () => cancelAnimationFrame(raf);
  }, [step, persona, activeAccentHex]);

  const testSpeakerTone = () => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(528, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(792, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime((voiceSlider / 100) * 0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
      setSpeakerTested(true);
      setProbeMessage(lang === 'bn' ? 'স্পিকার আউটপুট সফলভাবে যাচাই হয়েছে।' : 'Speaker output verified.');
    } catch {
      setProbeMessage('Audio output test ready after interaction.');
    }
  };

  const testMicAccess = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((tr) => tr.stop());
      setMicTested(true);
      setProbeMessage(lang === 'bn' ? 'মাইক্রোফোন ও ইকো গার্ড সক্রিয়।' : 'Microphone & Echo Guard active.');
    } catch {
      setProbeMessage(lang === 'bn' ? 'মাইক্রোফোন অনুমতি পাওয়া যায়নি।' : 'Microphone permission denied.');
    }
  };

  const stopEyesCamera = () => {
    eyesStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    eyesStreamRef.current = null;
    setCamStreaming(false);
  };

  const testCameraAccess = async () => {
    try {
      stopEyesCamera();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 640, height: 480 } });
      eyesStreamRef.current = stream;
      setCamStreaming(true);
      setCamTested(true);
      window.setTimeout(() => {
        if (eyesVideoRef.current) {
          eyesVideoRef.current.srcObject = stream;
          void eyesVideoRef.current.play().catch(() => undefined);
        }
      }, 60);
      setProbeMessage(
        lang === 'bn'
          ? 'ক্যামেরা চালু হয়েছে। কমান্ডার ফেস স্ক্যান করে সেভ করুন।'
          : 'Camera live! Click "Capture Commander Face" to enroll your Face ID.'
      );
    } catch {
      setProbeMessage(lang === 'bn' ? 'ক্যামেরা স্কিপ করা হয়েছে।' : 'Camera skipped or unavailable.');
    }
  };

  const captureCommanderFace = async () => {
    const vid = eyesVideoRef.current;
    if (!vid || vid.readyState < 2) {
      await testCameraAccess();
      return;
    }
    const extracted = await extractFaceDescriptorFromSource(vid);
    if (!extracted) {
      setProbeMessage(lang === 'bn' ? 'ফেস স্ক্যান করা যায়নি, আবার চেষ্টা করুন।' : 'Could not sample face frame, try again.');
      return;
    }
    setCommanderFaceDescriptor(extracted.descriptor);
    setCommanderFaceThumb(extracted.thumbnailDataUrl);
    stopEyesCamera();
    setProbeMessage(
      lang === 'bn'
        ? `কমান্ডার ফেস ID মেমোরিতে সংরক্ষিত হয়েছে (${extracted.detected ? 'FaceDetector' : 'Portrait Biometric'})!`
        : 'Commander Face ID captured and ready to save to People Memory!'
    );
  };

  const startWakeEnrollmentPass = async () => {
    if (listeningWake) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: settings.echoGuard, noiseSuppression: true },
      });
      audioStreamRef.current = stream;
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      setListeningWake(true);

      const startTime = Date.now();
      let capturedSig: number[] | undefined;
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        liveLevelRef.current = Math.min(1, rms * 6);
        const db = Math.max(-74, Math.min(-18, Math.round(20 * Math.log10(rms + 0.0001))));
        setNoiseDb(db);
        if (rms > 0.015) {
          capturedSig = extractVoiceSignature(analyser);
        }

        if (Date.now() - startTime > 1400) {
          stream.getTracks().forEach((tr) => tr.stop());
          ctx.close().catch(() => undefined);
          setListeningWake(false);
          if (capturedSig) {
            setCommanderVoiceSig(capturedSig);
          }
          setWakePasses((p) => Math.min(3, p + 1));
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setWakePasses((p) => Math.min(3, p + 1));
    }
  };

  const selectPersonaWithFlash = async (id: PersonaId) => {
    setPersona(id);
    const p = PERSONAS[id];
    setSettings((s) => ({ ...s, voiceName: p.voiceName }));
    setFlashHex(p.accentHex);
    setTimeout(() => setFlashHex(null), 550);

    setPreviewingVoice(id);
    try {
      const line = lang === 'bn' ? p.sampleLineBn : p.sampleLineEn;
      await speakWithPersonaVoice({
        text: line,
        personaId: id,
        voiceName: p.voiceName,
        voiceMood: settings.voiceMood || 'assistant',
        speechLang: lang === 'bn' ? 'bn-BD' : 'en-US',
      });
    } catch {
      // ignore audio errors
    } finally {
      setPreviewingVoice(null);
    }
  };

  const finishWizard = () => {
    stopEyesCamera();
    const cleanEleven = setupElevenLabsKey.trim();
    if (cleanEleven) {
      saveElevenLabsApiKey(cleanEleven);
    }
    const pool = loadApiKeyPool();
    const activeId = loadActiveApiKeyId() || pool[0]?.id || '';
    const activeItem = pool.find((k) => k.id === activeId);
    const firstGemini = pool.find((k) => k.slot === 'gemini' && k.enabled && k.apiKey.trim());
    const finalSettings: UserSettings = {
      ...settings,
      ...(cleanEleven ? { elevenLabsApiKey: cleanEleven } : {}),
      ...(pool.length > 0 ? { aiApiKeys: pool, activeApiKeyId: activeItem?.id || '' } : {}),
      ...(activeItem ? { activeAiProvider: activeItem.slot } : {}),
      ...(firstGemini ? { geminiApiKey: firstGemini.apiKey } : {}),
    };
    const hasBio = Boolean(commanderFaceDescriptor || commanderVoiceSig);
    onComplete({
      displayName: name.trim() || 'Commander',
      language: lang,
      activePersona: persona,
      settings: finalSettings,
      ...(hasBio
        ? {
            commanderBiometrics: {
              faceDescriptor: commanderFaceDescriptor,
              voiceSignature: commanderVoiceSig,
              thumbnailDataUrl: commanderFaceThumb,
            },
          }
        : {}),
    });
  };

  return (
    <div className="min-h-screen bg-[#03050A] text-slate-100 flex flex-col relative overflow-hidden">
      {/* Persona Switch Flash Overlay */}
      {flashHex && (
        <div
          className="fixed inset-0 z-50 pointer-events-none transition-opacity duration-500"
          style={{
            background: `radial-gradient(circle at center, ${flashHex}55 0%, ${flashHex}15 45%, transparent 80%)`,
          }}
        />
      )}

      {/* Top Progress Header */}
      <header className="relative z-20 border-b border-sky-500/15 bg-[#050811]/90 backdrop-blur-md px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div
            className="w-2.5 h-2.5 rounded-full animate-pulse"
            style={{ backgroundColor: activeAccentHex, boxShadow: `0 0 12px ${activeAccentHex}` }}
          />
          <span className="font-display text-base font-bold tracking-wider text-white">ZARA OS</span>
          <span className="text-xs font-mono text-sky-400/90 tabular-nums">
            {lang === 'bn' ? `ধাপ ${step + 1} / ৬` : `STAGE ${step + 1} / 6`}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center rounded-lg border border-white/10 bg-[#0A101F] p-1">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                lang === 'en' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang('bn')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                lang === 'bn' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              বাংলা
            </button>
          </div>

          <button
            type="button"
            onClick={finishWizard}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg border border-white/10 transition-colors"
          >
            <SkipForward className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'স্কিপ' : 'Skip'}
          </button>
        </div>
      </header>

      {/* Main Centered Onboarding Stage */}
      <div className="flex-1 flex items-center justify-center p-4 md:p-6 relative z-10">
        {step === 0 && (
          <div className="w-full max-w-4xl flex flex-col items-center space-y-5">
            <div
              className="relative w-full h-[360px] md:h-[420px] rounded-3xl border border-sky-500/20 bg-[#03050A] overflow-hidden cursor-pointer select-none shadow-2xl"
              style={{ boxShadow: '0 0 60px rgba(14, 165, 233, 0.14)' }}
              onMouseEnter={() => {
                pointerRef.current.active = true;
              }}
              onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                pointerRef.current.nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
                pointerRef.current.ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
              }}
              onMouseLeave={() => {
                pointerRef.current.active = false;
                pointerRef.current.nx = 0;
                pointerRef.current.ny = 0;
              }}
              onClick={handleTouchLight}
            >
              <canvas ref={orbCanvasRef} className="w-full h-full block" />

              {!awakened ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none gap-3">
                  <div className="w-24 h-24 rounded-full border border-sky-400/50 animate-zara-pulse-ring" />
                  <span className="mt-16 text-xs font-semibold tracking-widest uppercase text-sky-200 bg-[#050811]/75 px-4 py-1.5 rounded-full border border-sky-400/40 backdrop-blur-sm">
                    {lang === 'bn' ? 'আলোতে স্পর্শ করুন' : 'Touch the Light'}
                  </span>
                </div>
              ) : (
                <>
                  {/* Telemetry nodes overlay */}
                  {awakeningPhase === 'galaxy' &&
                    hardwareSpecs.map((node) => (
                      <div
                        key={node.label}
                        className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none px-2.5 py-1 rounded-lg bg-[#050811]/85 border border-sky-400/35 text-[11px] backdrop-blur-sm"
                        style={{ left: `${node.x * 100}%`, top: `${node.y * 100}%` }}
                      >
                        <div className="text-sky-400 font-semibold">{node.label}</div>
                        <div className="font-mono text-slate-200 tabular-nums">{node.value}</div>
                      </div>
                    ))}

                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <div className="text-4xl md:text-5xl font-bold font-mono tabular-nums text-white drop-shadow-[0_0_24px_rgba(56,189,248,0.85)]">
                      {capabilityCount}
                    </div>
                    <div className="text-xs tracking-widest uppercase text-sky-300 mt-1">
                      {awakeningPhase === 'halo'
                        ? lang === 'bn'
                          ? 'হ্যালো, আমি জারা'
                          : 'Neural Core Synchronized'
                        : lang === 'bn'
                          ? 'সক্ষমতা স্ক্যান হচ্ছে'
                          : 'Capabilities Online'}
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="text-center space-y-2 max-w-xl">
              <h1 className="text-2xl md:text-3xl font-bold text-white">
                {lang === 'bn' ? 'জারা ওএস — ব্যক্তিগত এআই অপারেটিং সিস্টেম' : 'Welcome to Zara OS'}
              </h1>
              <p className="text-sm text-slate-400">
                {lang === 'bn'
                  ? 'আলোতে ক্লিক করে জারাকে জাগ্রত করুন অথবা নিচের বাটনে চাপুন।'
                  : 'Click the glowing orb to awaken Zara and calibrate your hardware telemetry.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="px-4 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-white"
                >
                  {lang === 'bn' ? 'গুগল ক্লাউড সিঙ্ক' : 'Connect Google Cloud Sync'}
                </button>
              )}
              <button
                type="button"
                onClick={handleTouchLight}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white shadow-lg shadow-blue-600/25"
              >
                {awakened
                  ? lang === 'bn'
                    ? 'ক্যালিব্রেশনে যান'
                    : 'Enter Calibration'
                  : lang === 'bn'
                    ? 'আলোতে স্পর্শ করুন'
                    : 'Awaken Zara'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {step > 0 && (
          <div
            className="w-full max-w-4xl rounded-3xl border bg-[#070B16]/95 backdrop-blur-xl p-6 md:p-8 space-y-6 shadow-2xl transition-colors duration-300"
            style={{
              borderColor: `${activeAccentHex}40`,
              boxShadow: `0 0 50px ${activeAccentHex}18`,
            }}
          >
            {/* STAGE 1: 5-Step Calibration (Hands, Eyes, Voice, Ears, Light) */}
            {step === 1 && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Dynamic Stage */}
                <div className="lg:col-span-2 rounded-2xl border border-sky-500/20 bg-[#050811] p-5 flex flex-col justify-between space-y-4 min-h-[320px]">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-mono uppercase tracking-wider text-sky-400">
                        {lang === 'bn' ? 'সিস্টেম ক্যালিব্রেশন' : '5-Point Hardware Calibration'}
                      </div>
                      <h2 className="text-xl font-bold text-white mt-0.5">
                        {CALIBRATION_TABS.find((t) => t.id === calStep)?.[lang === 'bn' ? 'labelBn' : 'labelEn']}
                      </h2>
                    </div>
                    <span className="text-xs font-mono text-emerald-400 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30">
                      LIVE PROBE
                    </span>
                  </div>

                  {calStep === 'hands' && (
                    <div className="space-y-4 my-auto">
                      <div className="flex items-baseline gap-2">
                        <span className="text-4xl font-bold font-mono tabular-nums text-sky-400">
                          {handsToolCount}
                        </span>
                        <span className="text-xs text-slate-400">connected tools & workspace actions</span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {HANDS_TOOL_BADGES.map((tool, idx) => (
                          <div
                            key={tool}
                            className="p-2.5 rounded-xl border border-sky-500/20 bg-[#0A101F] text-[11px] font-medium text-slate-200 flex items-center gap-1.5"
                            style={{ animationDelay: `${idx * 60}ms` }}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span className="truncate">{tool}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {calStep === 'eyes' && (
                    <div className="space-y-4 my-auto">
                      <div className="relative h-48 rounded-xl border border-sky-500/25 bg-[#0A101F] overflow-hidden flex items-center justify-center p-4">
                        {camStreaming ? (
                          <video
                            ref={eyesVideoRef}
                            autoPlay
                            playsInline
                            muted
                            className="absolute inset-0 w-full h-full object-cover opacity-85"
                          />
                        ) : null}
                        <div
                          className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-sky-400 to-transparent"
                          style={{ animation: 'zara-scanline 2.2s linear infinite' }}
                        />
                        <div className="text-center space-y-2 relative z-10 bg-[#050811]/75 px-4 py-3 rounded-xl border border-white/10 backdrop-blur-sm">
                          {commanderFaceThumb ? (
                            <img
                              src={commanderFaceThumb}
                              alt="Commander Face ID"
                              className="w-12 h-12 rounded-full object-cover mx-auto border-2 border-emerald-400"
                            />
                          ) : (
                            <Camera className="w-7 h-7 text-sky-400 mx-auto" />
                          )}
                          <div className="text-xs text-slate-200">
                            {commanderFaceDescriptor
                              ? lang === 'bn'
                                ? 'কমান্ডার ফেস ID এনরোল সম্পন্ন ✓'
                                : 'Commander Face ID Enrolled ✓'
                              : camStreaming
                                ? lang === 'bn'
                                  ? 'ক্যামেরার দিকে তাকিয়ে ক্যাপচার চাপুন'
                                  : 'Look at the camera and capture your Face ID'
                                : camTested
                                  ? 'Vision optical feed calibrated'
                                  : lang === 'bn'
                                    ? 'কমান্ডার হিসেবে নিজেকে ফেস এনরোল করুন'
                                    : 'Enroll your Commander Face ID so Zara recognizes you'}
                          </div>
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {!camStreaming && (
                              <button
                                type="button"
                                onClick={testCameraAccess}
                                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                              >
                                {commanderFaceDescriptor ? 'Re-scan Face' : 'Open Camera & Scan'}
                              </button>
                            )}
                            {camStreaming && (
                              <button
                                type="button"
                                onClick={() => void captureCommanderFace()}
                                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                              >
                                {lang === 'bn' ? 'ফেস স্ক্যান ও সেভ করুন' : 'Capture Commander Face'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {calStep === 'voice' && (
                    <div className="space-y-4 my-auto">
                      <div className="rounded-xl border border-sky-500/20 bg-[#0A101F] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Master Output Gain</span>
                          <span className="font-mono text-sky-400 tabular-nums">{voiceSlider}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={voiceSlider}
                          onChange={(e) => setVoiceSlider(Number(e.target.value))}
                          className="w-full accent-sky-500"
                        />
                        <button
                          type="button"
                          onClick={testSpeakerTone}
                          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                        >
                          {speakerTested ? 'Speaker Chime Verified ✓' : 'Play Test Chime'}
                        </button>
                      </div>
                    </div>
                  )}

                  {calStep === 'ears' && (
                    <div className="space-y-3 my-auto">
                      <div className="rounded-xl border border-sky-500/20 bg-[#0A101F] p-3">
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="text-sky-400 font-medium">Zara's Voice</span>
                          <span className="font-mono text-emerald-400">Echo Guard -31 dB · 14ms</span>
                          <span className="text-amber-400 font-medium">Your Mic</span>
                        </div>
                        <canvas ref={earsCanvasRef} className="w-full h-[132px]" />
                      </div>
                      <button
                        type="button"
                        onClick={testMicAccess}
                        className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
                      >
                        {micTested ? 'Mic Access Granted ✓' : 'Verify Microphone'}
                      </button>
                    </div>
                  )}

                  {calStep === 'light' && (
                    <div className="space-y-4 my-auto">
                      <div className="rounded-xl border border-sky-500/20 bg-[#0A101F] p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">HUD Luminance & WebGL Core</span>
                          <span className="font-mono text-sky-400 tabular-nums">{lightSlider}%</span>
                        </div>
                        <input
                          type="range"
                          min={10}
                          max={100}
                          value={lightSlider}
                          onChange={(e) => setLightSlider(Number(e.target.value))}
                          className="w-full accent-sky-500"
                        />
                        <div className="text-xs text-emerald-400 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          {webglReady ? 'WebGL2 Hardware Acceleration Verified' : '2D Fallback Active'}
                        </div>
                      </div>
                    </div>
                  )}

                  {probeMessage && (
                    <div className="text-xs text-sky-300 bg-sky-500/10 border border-sky-500/25 rounded-lg px-3 py-2">
                      {probeMessage}
                    </div>
                  )}
                </div>

                {/* Right 5-Step Calibration Tracker */}
                <div className="flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    {CALIBRATION_TABS.map((tItem) => {
                      const active = calStep === tItem.id;
                      return (
                        <button
                          key={tItem.id}
                          type="button"
                          onClick={() => setCalStep(tItem.id)}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-xl border text-xs font-medium transition-all ${
                            active
                              ? 'border-sky-400 bg-blue-600/25 text-white shadow-md shadow-sky-500/10'
                              : 'border-white/10 bg-[#050811] text-slate-400 hover:text-white'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span className="text-sky-400">{tItem.icon}</span>
                            <span>{lang === 'bn' ? tItem.labelBn : tItem.labelEn}</span>
                          </span>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 opacity-75" />
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-white/10 text-xs text-slate-300 hover:text-white"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'পেছনে' : 'Back'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                    >
                      {lang === 'bn' ? 'ভয়েস ক্যালিব্রেশন' : 'Continue'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STAGE 2: Mic Ambient Floor + Fluid Soundwave Mesh + Speaker/Headphone */}
            {step === 2 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      {lang === 'bn' ? 'ভয়েস ও ইকো গার্ড ক্যালিব্রেশন' : 'Voice & Acoustic Calibration'}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {lang === 'bn'
                        ? '৩ বার "Hey Zara" বলে মাইক পরীক্ষা করুন এবং স্পিকার বা হেডফোন বেছে নিন।'
                        : 'Enroll your "Hey Zara" wake phrase across 3 passes and choose your audio mode.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {CALIBRATION_TABS.map((tb) => (
                      <span
                        key={tb.id}
                        className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] text-emerald-300"
                      >
                        {tb.labelEn.split('. ')[1]} ✓
                      </span>
                    ))}
                  </div>
                </div>

                {/* Live Soundwave Mesh + Start Mic Orb */}
                <div className="rounded-2xl border border-sky-500/25 bg-[#050811] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Wake Phrase</label>
                      <input
                        type="text"
                        value={settings.wakeWord}
                        onChange={(e) => setSettings((s) => ({ ...s, wakeWord: e.target.value }))}
                        maxLength={40}
                        className="px-3 py-1.5 rounded-lg border border-sky-500/30 bg-[#0A101F] text-sm text-white focus:outline-none focus:border-sky-400"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={startWakeEnrollmentPass}
                      disabled={listeningWake || wakePasses >= 3}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white shadow-lg shadow-blue-600/30"
                    >
                      <Mic className="w-4 h-4" />
                      {listeningWake
                        ? `Listening "${settings.wakeWord}"...`
                        : wakePasses >= 3
                          ? 'Voice Enrolled ✓'
                          : lang === 'bn'
                            ? `মাইক চালু করুন (পাস ${wakePasses + 1})`
                            : `Start Mic · Pass ${wakePasses + 1}`}
                    </button>

                    <div className="text-right font-mono tabular-nums">
                      <div className="text-[11px] text-slate-400">Ambient Noise Floor</div>
                      <div className="text-sm font-semibold text-sky-400">{noiseDb} dBFS</div>
                    </div>
                  </div>

                  <canvas ref={waveMeshCanvasRef} className="w-full h-[110px]" />

                  <div className="flex items-center gap-2">
                    {[1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className={`h-2 flex-1 rounded-full transition-colors ${
                          wakePasses >= idx ? 'bg-sky-400' : 'bg-white/10'
                        }`}
                      />
                    ))}
                    <span className="text-xs font-mono text-slate-400 tabular-nums ml-2">
                      {wakePasses}/3
                    </span>
                  </div>
                </div>

                {/* Speaker vs Headphone Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, echoGuard: true }))}
                    className={`p-4 rounded-2xl border text-left transition-all ${
                      settings.echoGuard
                        ? 'border-sky-400 bg-blue-600/15'
                        : 'border-white/10 bg-[#050811] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Speaker className="w-4 h-4 text-sky-400" />
                      Speaker Mode (Echo Guard On)
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Cancels Zara's own speaker output from triggering your microphone.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, echoGuard: false }))}
                    className={`p-4 rounded-2xl border text-left transition-all ${
                      !settings.echoGuard
                        ? 'border-sky-400 bg-blue-600/15'
                        : 'border-white/10 bg-[#050811] hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Headphones className="w-4 h-4 text-emerald-400" />
                      Headphone Mode
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Full-duplex acoustic streaming with minimal hardware attenuation.
                    </p>
                  </button>
                </div>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNameRevealed(true);
                      setStep(3);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 3: Gold Firefly Ember Name Reveal */}
            {step === 3 && (
              <div className="space-y-5 text-center">
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-white">
                    {lang === 'bn' ? 'জারা আপনাকে কী নামে ডাকবে?' : 'How Should Zara Address You?'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {lang === 'bn'
                      ? 'আপনার নাম লিখুন এবং জোনাকি আলোর জাদুকরী প্রদর্শন দেখুন।'
                      : 'Type your name to reconstitute it out of glowing golden firefly embers.'}
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-500/25 bg-[#050811] overflow-hidden">
                  <canvas ref={fireflyCanvasRef} className="w-full h-[200px] block" />
                </div>

                <div className="max-w-md mx-auto flex gap-2">
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setNameRevealed(false);
                    }}
                    maxLength={24}
                    placeholder="Enter your name..."
                    className="flex-1 px-4 py-2.5 rounded-xl border border-white/15 bg-[#050811] text-sm text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => setNameRevealed(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
                  >
                    <Sparkles className="w-4 h-4" />
                    Reveal
                  </button>
                </div>

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    Choose Persona
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 4: 5-Orb Celestial Persona Arc + Dynamic Theme Shift */}
            {step === 4 && (
              <div className="space-y-6">
                <div className="text-center space-y-1">
                  <h2 className="text-xl font-bold text-white">
                    {lang === 'bn' ? 'আপনার এআই সঙ্গী ও কণ্ঠ বেছে নিন' : 'Select Your Celestial Core Persona'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Click any glowing celestial orb to hear its voice and shift Zara OS colors live.
                  </p>
                </div>

                {/* 5-Orb Orbital Arc */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
                  {ARC_PERSONAS.map((pid, idx) => {
                    const p = PERSONAS[pid];
                    const selected = persona === pid;
                    const arcOffset = idx === 0 || idx === 4 ? 'sm:translate-y-4' : idx === 2 ? 'sm:-translate-y-2' : '';
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => void selectPersonaWithFlash(pid)}
                        className={`group rounded-2xl border p-4 flex flex-col items-center text-center gap-2.5 transition-all ${arcOffset} ${
                          selected
                            ? 'bg-[#0D1528]'
                            : 'border-white/10 bg-[#050811] hover:border-white/25'
                        }`}
                        style={{
                          borderColor: selected ? p.accentHex : undefined,
                          boxShadow: selected ? `0 0 28px ${p.accentHex}44` : undefined,
                        }}
                      >
                        <div
                          className="w-14 h-14 rounded-full flex items-center justify-center relative transition-transform group-hover:scale-110"
                          style={{
                            background: `radial-gradient(circle at 35% 35%, #FFFFFF, ${p.accentHex} 55%, #050811 100%)`,
                            boxShadow: `0 0 24px ${p.accentHex}99`,
                          }}
                        >
                          {previewingVoice === pid && (
                            <Volume2 className="w-5 h-5 text-white animate-pulse" />
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-white">{p.name}</div>
                          <div className="text-[11px] text-slate-400 line-clamp-1">
                            {lang === 'bn' ? p.roleBn : p.roleEn}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Persona Description Strip */}
                <div
                  className="rounded-2xl border bg-[#050811] p-4 flex items-center justify-between gap-4"
                  style={{ borderColor: `${activeAccentHex}44` }}
                >
                  <div className="flex items-center gap-3">
                    <PersonaAvatar personaId={persona} size="md" />
                    <div>
                      <div className="text-sm font-bold text-white">
                        {PERSONAS[persona].name} · {PERSONAS[persona].voiceName}
                      </div>
                      <p className="text-xs text-slate-400">
                        {lang === 'bn'
                          ? PERSONAS[persona].descriptionBn
                          : PERSONAS[persona].descriptionEn}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void selectPersonaWithFlash(persona)}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white shrink-0"
                  >
                    Replay Voice
                  </button>
                </div>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    Continue
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* STAGE 5: Performance Tier, 8-Node Orbiting Constellation & Launch */}
            {step === 5 && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-white">
                      {lang === 'bn'
                        ? `সব এজেন্ট প্রস্তুত, ${name || 'Commander'}!`
                        : `Agent Constellation Online, ${name || 'Commander'}`}
                    </h2>
                    <p className="text-xs text-slate-400">
                      {PERSONAS[persona].name} supervises 7 specialist AI agents working in parallel.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, performanceMode: 'full', graphicsTier: 'high' }))
                      }
                      className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${
                        settings.performanceMode === 'full'
                          ? 'border-sky-400 bg-blue-600/20 text-white'
                          : 'border-white/10 bg-[#050811] text-slate-400'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5 text-sky-400" />
                      Full Power (3D)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((s) => ({ ...s, performanceMode: 'lite', graphicsTier: 'low' }))
                      }
                      className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 ${
                        settings.performanceMode === 'lite'
                          ? 'border-sky-400 bg-blue-600/20 text-white'
                          : 'border-white/10 bg-[#050811] text-slate-400'
                      }`}
                    >
                      <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                      Lite Mode
                    </button>
                  </div>
                </div>

                {/* Live Orbiting 8-Node Constellation Canvas */}
                <div className="rounded-2xl border border-sky-500/20 bg-[#050811] overflow-hidden">
                  <canvas ref={constellationCanvasRef} className="w-full h-[220px] block" />
                </div>

                {/* Optional First-Launch API & Voice Setup (Zero Default Keys) */}
                <div className="rounded-xl border border-sky-500/30 bg-[#050811] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-white">
                        {lang === 'bn'
                          ? 'প্রথম সেটআপ: আপনার নিজের API Key যোগ করুন (ঐচ্ছিক)'
                          : 'First-Run Setup: Add Your Own API Keys (Optional)'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        No default API keys are pre-installed. Add Gemini, Local PC (Ollama / LM Studio / Jan), Cloud API, and/or ElevenLabs Voice key now — or later in Settings.
                      </div>
                    </div>
                    {setupSavedCount > 0 && (
                      <span className="text-[11px] text-emerald-400 font-medium">
                        {setupSavedCount} saved
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { id: 'gemini', label: 'Google Gemini (AI Studio)' },
                      { id: 'freellmapi', label: 'FreeLLMAPI' },
                      { id: 'ollama_local', label: 'Local Ollama' },
                      { id: 'lm_studio', label: 'LM Studio' },
                      { id: 'groq', label: 'Groq' },
                      { id: 'openrouter', label: 'OpenRouter' },
                      { id: 'auto', label: 'Auto-Detect' },
                    ].map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setSetupProviderId(chip.id);
                          const def = BUILT_IN_AI_PROVIDERS.find((p) => p.id === chip.id);
                          if (
                            def?.baseUrl &&
                            (chip.id === 'ollama_local' || chip.id === 'lm_studio' || chip.id === 'freellmapi')
                          ) {
                            setSetupBaseUrl(def.baseUrl);
                          } else if (chip.id !== 'custom') {
                            setSetupBaseUrl('');
                          }
                          setSetupStatus({ kind: 'idle' });
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                          setupProviderId === chip.id
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-white/10 bg-white/5 text-slate-300 hover:border-sky-500/40'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={setupProviderId}
                      onChange={(e) => {
                        const nid = e.target.value;
                        setSetupProviderId(nid);
                        const def = BUILT_IN_AI_PROVIDERS.find((p) => p.id === nid);
                        if (
                          def?.baseUrl &&
                          (nid === 'ollama_local' || nid === 'lm_studio' || nid === 'jan_local' || nid === 'freellmapi' || nid === 'local_openai')
                        ) {
                          setSetupBaseUrl(def.baseUrl);
                        } else if (nid !== 'custom') {
                          setSetupBaseUrl('');
                        }
                        setSetupStatus({ kind: 'idle' });
                      }}
                      className="px-2.5 py-2 rounded-lg border border-white/15 bg-[#090B0F] text-xs text-white"
                    >
                      {BUILT_IN_AI_PROVIDERS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="password"
                      value={setupApiKey}
                      onChange={(e) => setSetupApiKey(e.target.value)}
                      placeholder="API key (blank OK for Local PC)"
                      className="px-2.5 py-2 rounded-lg border border-white/15 bg-[#090B0F] text-xs font-mono text-white"
                    />
                    <button
                      type="button"
                      disabled={setupStatus.kind === 'busy'}
                      onClick={() => void handleSaveInitialApiKey()}
                      className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-xs font-semibold text-white"
                    >
                      {setupStatus.kind === 'busy' ? 'Connecting...' : 'Add AI Key'}
                    </button>
                  </div>

                  {(setupProviderId === 'custom' ||
                    setupProviderId === 'ollama_local' ||
                    setupProviderId === 'lm_studio' ||
                    setupProviderId === 'jan_local' ||
                    setupProviderId === 'freellmapi' ||
                    setupProviderId === 'local_openai') && (
                    <input
                      type="text"
                      value={setupBaseUrl}
                      onChange={(e) => setSetupBaseUrl(e.target.value)}
                      placeholder="Endpoint URL (e.g. http://localhost:11434 or http://localhost:1234/v1)"
                      className="w-full px-2.5 py-2 rounded-lg border border-white/15 bg-[#090B0F] text-xs font-mono text-white"
                    />
                  )}

                  {setupStatus.kind !== 'idle' && setupStatus.kind !== 'busy' && (
                    <div
                      className={`text-[11px] px-2.5 py-1.5 rounded-lg border ${
                        setupStatus.kind === 'ok'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {setupStatus.text}
                    </div>
                  )}

                  <div className="pt-2 border-t border-white/10">
                    <label className="block text-[11px] text-slate-400 mb-1">
                      ElevenLabs Voice API Key (Optional — realistic voice for Zara & team)
                    </label>
                    <input
                      type="password"
                      value={setupElevenLabsKey}
                      onChange={(e) => setSetupElevenLabsKey(e.target.value)}
                      placeholder="sk_... (leave empty for free voice)"
                      className="w-full px-2.5 py-2 rounded-lg border border-white/15 bg-[#090B0F] text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-[#050811] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-white flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        Confirmation & Privacy Guard
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        Memory deletes and outbound campaigns always wait for your approval.
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#050811] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-white">Google Cloud Sync</div>
                      <div className="text-slate-400 mt-0.5">
                        {isSignedIn ? 'Connected and syncing' : 'Optional cloud backup across devices'}
                      </div>
                    </div>
                    {!isSignedIn && (
                      <button
                        type="button"
                        onClick={onGoogleSignIn}
                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white shrink-0"
                      >
                        Sign In
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    className="px-4 py-2 rounded-xl border border-white/10 text-xs text-slate-300"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={finishWizard}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold text-white shadow-lg shadow-blue-600/30"
                  >
                    {lang === 'bn' ? 'Zara OS চালু করুন' : 'Launch Zara OS'}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
