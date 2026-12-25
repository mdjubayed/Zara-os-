import { PERSONAS } from '../config/personas';
import {
  getEnabledGeminiApiKeys,
  getEnabledOpenAiTtsKeys,
  getEnabledVoiceApiKeys,
} from './apiKeyPool';
import type { PersonaId, VoiceMood } from '../types/maya';

const FEMALE_NAME_HINTS = [
  'female',
  'woman',
  'girl',
  'lady',
  'zira',
  'aria',
  'sonia',
  'hazel',
  'libby',
  'jenny',
  'samantha',
  'victoria',
  'ava',
  'susan',
  'eva',
  'natasha',
  'clara',
  'emma',
  'olivia',
  'emily',
  'karen',
  'moira',
  'tessa',
  'serena',
  'fiona',
  'kate',
  'linda',
  'catherine',
  'allison',
  'sara',
  'sarah',
  'siri female',
  'google uk english female',
  'google us english',
  'nabanita',
  'tanisha',
  'tanishaa',
  'kalpana',
  'aditi',
  'raveena',
  'priya',
  'heera',
  'swara',
  'neerja',
  'shreya',
  'meera',
  'ananya',
  'kavya',
  'rekha',
  'veena',
  'lekha',
  'kanya',
  'nira',
  'mira',
  'rupa',
  'lata',
];

const MALE_NAME_HINTS = [
  'male',
  'man',
  'boy',
  'david',
  'mark',
  'george',
  'ryan',
  'daniel',
  'guy',
  'christopher',
  'eric',
  'richard',
  'alex',
  'fred',
  'thomas',
  'bashkar',
  'prabhat',
  'pradeep',
  'nabin',
  'rishi',
  'madhur',
  'hemant',
  'ravi',
  'kunal',
  'aarav',
  'arjun',
  'rohan',
  'rajesh',
  'andrew',
  'brian',
  'roger',
  'steffan',
  'adam',
  'james',
  'john',
  'michael',
  'paul',
  'peter',
  'sam',
  'tom',
  'oliver',
  'william',
  'uk english male',
  'bengali male',
  'google uk english male',
];

let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeCleanupFn: (() => void) | null = null;
let activeSpeechWatchdog: number | null = null;
let activeSpeakTimer: number | null = null;
let activeTtsFetchAbort: AbortController | null = null;
let speechGenId = 0;
let multiSeqGenId = 0;
let serverTtsCooldownUntil = 0;
let unlockBound = false;

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

export function unlockAudioPlayback(): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined);
  }
  try {
    // Silent 1-sample pulse permanently unlocks AudioContext across async awaits on Android/iOS
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // ignore if already unlocked
  }
}

if (typeof window !== 'undefined' && !unlockBound) {
  unlockBound = true;
  const handler = () => unlockAudioPlayback();
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('touchstart', handler, { passive: true });
  window.addEventListener('keydown', handler, { passive: true });
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      window.speechSynthesis.getVoices();
    });
  }
}

function makeDistortionCurve(amount = 16): Float32Array<ArrayBuffer> {
  const n = 2048;
  const buf = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < n; ++i) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Routes any AudioBufferSourceNode (WAV playback or Live PCM chunks) through a
 * real-time Web Audio DSP vocal chain so Zara, Friday, Jarvis, Venom, and Ultron
 * each have an unmistakably distinct timbre, pitch, and resonance.
 */
export function routeNodeThroughPersonaDsp(
  ctx: AudioContext,
  source: AudioBufferSourceNode,
  personaId: PersonaId,
  voiceMood: VoiceMood = 'assistant',
  destination: AudioNode = ctx.destination,
  mode: 'studio' | 'raw-fallback' = 'studio'
): () => void {
  const cleanups: Array<() => void> = [];

  // Studio neural voices (ElevenLabs, Gemini, OpenAI, or ffmpeg-mastered audio)
  // are already human-pitched and cleanly voiced. Apply ONLY subtle transparent EQ
  // so we never introduce distortion, buzzing, chipmunk pitch, or comb artifacts.
  if (mode === 'studio') {
    if ((personaId === 'maya' || personaId === 'friday') && voiceMood === 'girlfriend') {
      source.playbackRate.value = 0.99;
    } else if ((personaId === 'maya' || personaId === 'friday') && voiceMood === 'friend') {
      source.playbackRate.value = 1.02;
    } else {
      source.playbackRate.value = 1.0;
    }

    if (personaId === 'venom') {
      const warmBass = ctx.createBiquadFilter();
      warmBass.type = 'lowshelf';
      warmBass.frequency.value = 140;
      warmBass.gain.value = 3.2;

      const smoothTop = ctx.createBiquadFilter();
      smoothTop.type = 'lowpass';
      smoothTop.frequency.value = 6500;

      source.connect(warmBass);
      warmBass.connect(smoothTop);
      smoothTop.connect(destination);
      cleanups.push(() => {
        try {
          smoothTop.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (personaId === 'ultron') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 140;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2100;
      presence.Q.value = 1.2;
      presence.gain.value = 2.0;

      source.connect(hp);
      hp.connect(presence);
      presence.connect(destination);
      cleanups.push(() => {
        try {
          presence.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (personaId === 'jarvis') {
      const warmChest = ctx.createBiquadFilter();
      warmChest.type = 'peaking';
      warmChest.frequency.value = 190;
      warmChest.Q.value = 0.9;
      warmChest.gain.value = 1.8;

      const clarity = ctx.createBiquadFilter();
      clarity.type = 'peaking';
      clarity.frequency.value = 2600;
      clarity.Q.value = 1.0;
      clarity.gain.value = 1.2;

      source.connect(warmChest);
      warmChest.connect(clarity);
      clarity.connect(destination);
      cleanups.push(() => {
        try {
          clarity.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (personaId === 'friday') {
      const bright = ctx.createBiquadFilter();
      bright.type = 'highshelf';
      bright.frequency.value = 3400;
      bright.gain.value = 1.4;

      source.connect(bright);
      bright.connect(destination);
      cleanups.push(() => {
        try {
          bright.disconnect();
        } catch {
          // ignore
        }
      });
    } else {
      // Zara (maya) / custom — clean, warm, silk-like natural playback
      const cleanGain = ctx.createGain();
      cleanGain.gain.value = 1.0;
      source.connect(cleanGain);
      cleanGain.connect(destination);
      cleanups.push(() => {
        try {
          cleanGain.disconnect();
        } catch {
          // ignore
        }
      });
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }

  // Raw unshifted fallback MP3 (e.g. Windows desktop .exe without ffmpeg or API key).
  // Shape cleanly WITHOUT heavy distortion so voices stay clear and pleasant.
  if (personaId === 'venom') {
    if ('detune' in source) source.detune.value = -420;
    source.playbackRate.value = 0.94;

    const mainLowShelf = ctx.createBiquadFilter();
    mainLowShelf.type = 'lowshelf';
    mainLowShelf.frequency.value = 140;
    mainLowShelf.gain.value = 5.0;

    const mainLowPass = ctx.createBiquadFilter();
    mainLowPass.type = 'lowpass';
    mainLowPass.frequency.value = 3400;

    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.95;

    source.connect(mainLowShelf);
    mainLowShelf.connect(mainLowPass);
    mainLowPass.connect(mainGain);
    mainGain.connect(destination);

    // Subtle secondary chest-resonance doubling (clean, no harsh clipping)
    const growlDelay = ctx.createDelay(0.05);
    growlDelay.delayTime.value = 0.013;

    const growlFilter = ctx.createBiquadFilter();
    growlFilter.type = 'lowpass';
    growlFilter.frequency.value = 520;

    const growlShape = ctx.createWaveShaper();
    growlShape.curve = makeDistortionCurve(3);
    growlShape.oversample = '2x';

    const growlGain = ctx.createGain();
    growlGain.gain.value = 0.12;

    source.connect(growlDelay);
    growlDelay.connect(growlFilter);
    growlFilter.connect(growlShape);
    growlShape.connect(growlGain);
    growlGain.connect(destination);

    cleanups.push(() => {
      try {
        mainGain.disconnect();
        growlGain.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (personaId === 'ultron') {
    if ('detune' in source) source.detune.value = -290;
    source.playbackRate.value = 0.98;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 140;

    const midPeak = ctx.createBiquadFilter();
    midPeak.type = 'peaking';
    midPeak.frequency.value = 1850;
    midPeak.Q.value = 1.2;
    midPeak.gain.value = 2.6;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.86;

    source.connect(hp);
    hp.connect(midPeak);
    midPeak.connect(dryGain);
    dryGain.connect(destination);

    // Subtle cybernetic sheen (clean and intelligible)
    const combDelay = ctx.createDelay(0.05);
    combDelay.delayTime.value = 0.0068;

    const combFeedback = ctx.createGain();
    combFeedback.gain.value = 0.28;

    const combBand = ctx.createBiquadFilter();
    combBand.type = 'bandpass';
    combBand.frequency.value = 1750;
    combBand.Q.value = 1.1;

    const combOutGain = ctx.createGain();
    combOutGain.gain.value = 0.16;

    source.connect(combDelay);
    combDelay.connect(combFeedback);
    combFeedback.connect(combDelay);
    combDelay.connect(combBand);
    combBand.connect(combOutGain);
    combOutGain.connect(destination);

    cleanups.push(() => {
      try {
        dryGain.disconnect();
        combOutGain.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (personaId === 'jarvis') {
    if ('detune' in source) source.detune.value = -320;
    source.playbackRate.value = 0.97;

    const warmChest = ctx.createBiquadFilter();
    warmChest.type = 'peaking';
    warmChest.frequency.value = 180;
    warmChest.Q.value = 1.0;
    warmChest.gain.value = 3.2;

    const smoothTop = ctx.createBiquadFilter();
    smoothTop.type = 'lowpass';
    smoothTop.frequency.value = 5600;

    source.connect(warmChest);
    warmChest.connect(smoothTop);
    smoothTop.connect(destination);

    cleanups.push(() => {
      try {
        smoothTop.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (personaId === 'friday') {
    if ('detune' in source) source.detune.value = 0;
    source.playbackRate.value = voiceMood === 'girlfriend' ? 0.99 : 1.02;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 115;

    const smoothPresence = ctx.createBiquadFilter();
    smoothPresence.type = 'lowpass';
    smoothPresence.frequency.value = 7800;

    source.connect(hp);
    hp.connect(smoothPresence);
    smoothPresence.connect(destination);

    cleanups.push(() => {
      try {
        smoothPresence.disconnect();
      } catch {
        // ignore
      }
    });
  } else {
    // Zara (maya) / custom — soften shrill ~262Hz Google Translate Bengali reader tone cleanly
    if ('detune' in source) {
      source.detune.value = voiceMood === 'girlfriend' ? -45 : -25;
    }
    source.playbackRate.value = voiceMood === 'girlfriend' ? 0.96 : 0.99;

    const warmLow = ctx.createBiquadFilter();
    warmLow.type = 'lowshelf';
    warmLow.frequency.value = 210;
    warmLow.gain.value = 2.4;

    const tameHarsh = ctx.createBiquadFilter();
    tameHarsh.type = 'peaking';
    tameHarsh.frequency.value = 3200;
    tameHarsh.Q.value = 1.0;
    tameHarsh.gain.value = -2.2;

    const smoothTop = ctx.createBiquadFilter();
    smoothTop.type = 'lowpass';
    smoothTop.frequency.value = 7200;

    source.connect(warmLow);
    warmLow.connect(tameHarsh);
    tameHarsh.connect(smoothTop);
    smoothTop.connect(destination);

    cleanups.push(() => {
      try {
        smoothTop.disconnect();
      } catch {
        // ignore
      }
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

function classifyVoiceGender(v: SpeechSynthesisVoice): 'female' | 'male' | 'unknown' {
  const n = `${v.name} ${v.voiceURI}`.toLowerCase();
  if (/\bfemale\b/.test(n) || FEMALE_NAME_HINTS.some((h) => n.includes(h))) return 'female';
  if (/\bmale\b/.test(n) || MALE_NAME_HINTS.some((h) => (h === 'male' ? /\bmale\b/.test(n) : n.includes(h)))) {
    return 'male';
  }
  return 'unknown';
}

function waitForBrowserVoices(timeoutMs = 550): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', onChange);
      resolve(window.speechSynthesis.getVoices());
    };
    const onChange = () => finish();
    window.speechSynthesis.addEventListener?.('voiceschanged', onChange);
    window.setTimeout(finish, timeoutMs);
  });
}

export function pickBrowserVoiceForPersona(
  personaId: PersonaId,
  langHint: string
): { voice: SpeechSynthesisVoice | null; pitch: number; rate: number } {
  const isBn = langHint.toLowerCase().startsWith('bn') || /[\u0980-\u09FF]/.test(langHint);
  const allVoices =
    typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis.getVoices()
      : [];

  const langPrefix = isBn ? 'bn' : 'en';
  const langMatches = allVoices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));
  const pool = langMatches.length > 0 ? langMatches : allVoices;

  const femalePool = pool.filter((v) => classifyVoiceGender(v) === 'female');
  const unknownPool = pool.filter((v) => classifyVoiceGender(v) === 'unknown');
  const malePool = pool.filter((v) => classifyVoiceGender(v) === 'male');
  const allFemalePool = allVoices.filter((v) => classifyVoiceGender(v) === 'female');
  const allNonMalePool = allVoices.filter((v) => classifyVoiceGender(v) !== 'male');

  // If a persona is female, prefer confirmed female -> unknown (never male!) -> any global female voice
  const pickFemaleVoice = (preferSecond = false): { voice: SpeechSynthesisVoice | null; confirmedFemale: boolean } => {
    if (femalePool.length > 0) {
      const idx = preferSecond && femalePool.length > 1 ? 1 : 0;
      return { voice: femalePool[idx], confirmedFemale: true };
    }
    if (unknownPool.length > 0) {
      const idx = preferSecond && unknownPool.length > 1 ? 1 : 0;
      return { voice: unknownPool[idx], confirmedFemale: false };
    }
    if (!isBn && allFemalePool.length > 0) {
      const idx = preferSecond && allFemalePool.length > 1 ? 1 : 0;
      return { voice: allFemalePool[idx], confirmedFemale: true };
    }
    if (!isBn && allNonMalePool.length > 0) {
      const idx = preferSecond && allNonMalePool.length > 1 ? 1 : 0;
      return { voice: allNonMalePool[idx], confirmedFemale: false };
    }
    // Never pick a confirmed male voice for a female persona — prefer any global female voice over a Bengali male voice
    if (allFemalePool.length > 0) {
      const idx = preferSecond && allFemalePool.length > 1 ? 1 : 0;
      return { voice: allFemalePool[idx], confirmedFemale: true };
    }
    const nonMalePool = pool.filter((v) => classifyVoiceGender(v) !== 'male');
    return { voice: nonMalePool[0] || allNonMalePool[0] || null, confirmedFemale: false };
  };

  if (personaId === 'maya' || personaId === 'custom') {
    const picked = pickFemaleVoice(false);
    const pitch = picked.confirmedFemale ? 1.02 : 1.12;
    const rate = isBn ? 0.97 : 0.99;
    return { voice: picked.voice, pitch, rate };
  }

  if (personaId === 'friday') {
    const picked = pickFemaleVoice(true);
    const pitch = picked.confirmedFemale ? 1.08 : 1.18;
    const rate = isBn ? 1.01 : 1.03;
    return { voice: picked.voice, pitch, rate };
  }

  const maleCurve =
    personaId === 'venom'
      ? { pitch: 0.72, rate: 0.9 }
      : personaId === 'ultron'
        ? { pitch: 0.8, rate: 1.0 }
        : { pitch: 0.88, rate: 0.96 };

  if (isBn && langMatches.length === 0) {
    return { voice: null, pitch: maleCurve.pitch, rate: maleCurve.rate };
  }

  if (personaId === 'venom') {
    const chosen = malePool[0] || (pool.length > 1 ? pool[pool.length - 1] : pool[0]) || allVoices[0] || null;
    return { voice: chosen, ...maleCurve };
  }

  if (personaId === 'ultron') {
    const chosen =
      (malePool.length > 1 ? malePool[1] : malePool[0]) ||
      (pool.length > 2 ? pool[2] : pool[pool.length - 1]) ||
      pool[0] ||
      allVoices[0] ||
      null;
    return { voice: chosen, ...maleCurve };
  }

  // Jarvis
  const chosen = malePool[0] || (pool.length > 1 ? pool[1] : pool[0]) || allVoices[0] || null;
  return { voice: chosen, ...maleCurve };
}

export function stopAllPersonaVoice(audioRef?: React.MutableRefObject<HTMLAudioElement | null>): void {
  speechGenId += 1;
  multiSeqGenId += 1;
  if (activeTtsFetchAbort) {
    try {
      activeTtsFetchAbort.abort();
    } catch {
      // ignore
    }
    activeTtsFetchAbort = null;
  }
  if (activeSpeakTimer) {
    window.clearTimeout(activeSpeakTimer);
    activeSpeakTimer = null;
  }
  if (activeSpeechWatchdog) {
    window.clearTimeout(activeSpeechWatchdog);
    activeSpeechWatchdog = null;
  }
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // ignore already stopped
    }
    activeBufferSource = null;
  }
  if (activeCleanupFn) {
    activeCleanupFn();
    activeCleanupFn = null;
  }
  if (audioRef?.current) {
    try {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.pause();
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export async function speakWithPersonaVoice(params: {
  text: string;
  personaId: PersonaId;
  voiceName?: string;
  voiceMood?: VoiceMood;
  elevenLabsApiKey?: string;
  speechLang?: string;
  audioRef?: React.MutableRefObject<HTMLAudioElement | null>;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<void> {
  const cleanText = params.text.replace(/[*#_`>]/g, '').trim();
  if (!cleanText) {
    params.onEnd?.();
    return;
  }

  const pDef = PERSONAS[params.personaId] ?? PERSONAS.maya;
  const targetVoice =
    params.personaId === 'custom'
      ? params.voiceName || pDef.voiceName
      : pDef.voiceName;
  const mood: VoiceMood = params.voiceMood || 'assistant';

  stopAllPersonaVoice(params.audioRef);
  const myGen = speechGenId;
  unlockAudioPlayback();
  params.onStart?.();

  let ended = false;
  const finishOnce = () => {
    if (ended) return;
    ended = true;
    if (activeSpeechWatchdog) {
      window.clearTimeout(activeSpeechWatchdog);
      activeSpeechWatchdog = null;
    }
    params.onEnd?.();
  };

  const elevenLabsApiKeys = getEnabledVoiceApiKeys(params.elevenLabsApiKey);
  const geminiApiKeys = getEnabledGeminiApiKeys();
  const openAiTtsKeys = getEnabledOpenAiTtsKeys();
  const hasCustomTtsKey =
    elevenLabsApiKeys.length > 0 || geminiApiKeys.length > 0 || openAiTtsKeys.length > 0;
  const skipServerTts = !hasCustomTtsKey && Date.now() < serverTtsCooldownUntil;

  if (!skipServerTts) {
    try {
      let res: Response | null = null;
      try {
        const controller = new AbortController();
        activeTtsFetchAbort = controller;
        const timeoutId = window.setTimeout(() => controller.abort(), 14000);
        res = await fetch('/api/ai/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: cleanText.slice(0, 900),
            voice: targetVoice,
            personaId: params.personaId,
            voiceMood: mood,
            elevenLabsApiKey: elevenLabsApiKeys[0] || params.elevenLabsApiKey,
            elevenLabsApiKeys,
            geminiApiKeys,
            openAiTtsKeys,
          }),
          signal: controller.signal,
        }).finally(() => window.clearTimeout(timeoutId));
      } catch {
        res = null;
      }

      // Fast direct neural MP3 retry if primary TTS timed out or errored
      if ((!res || !res.ok) && myGen === speechGenId) {
        try {
          const retryCtrl = new AbortController();
          const retryTimeout = window.setTimeout(() => retryCtrl.abort(), 7000);
          res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: cleanText.slice(0, 900),
              voice: targetVoice,
              personaId: params.personaId,
              voiceMood: mood,
              forceNeuralFallback: true,
            }),
            signal: retryCtrl.signal,
          }).finally(() => window.clearTimeout(retryTimeout));
        } catch {
          res = null;
        }
      }

      if (myGen !== speechGenId) {
        finishOnce();
        return;
      }

      if (!res || res.status === 502 || res.status === 500) {
        if (!hasCustomTtsKey) {
          serverTtsCooldownUntil = Date.now() + 15 * 1000;
        }
      }

      if (res && res.ok) {
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          voiceUsed?: string;
          gender?: string;
          provider?: string;
          dspApplied?: boolean;
        };
        if (data.audioBase64) {
          const isStudioProcessed =
            data.dspApplied === true ||
            data.provider === 'elevenlabs' ||
            data.provider === 'gemini' ||
            data.provider === 'openai';
          const dspMode: 'studio' | 'raw-fallback' = isStudioProcessed ? 'studio' : 'raw-fallback';
          const ctx = getSharedAudioContext();
          if (ctx) {
            try {
              if (ctx.state === 'suspended') {
                await ctx.resume();
              }
              const raw = atob(data.audioBase64);
              const bytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) {
                bytes[i] = raw.charCodeAt(i);
              }
              const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
              if (myGen !== speechGenId) {
                finishOnce();
                return;
              }
              const src = ctx.createBufferSource();
              src.buffer = decoded;
              const cleanupDsp = routeNodeThroughPersonaDsp(
                ctx,
                src,
                params.personaId,
                mood,
                ctx.destination,
                dspMode
              );
              activeBufferSource = src;
              activeCleanupFn = cleanupDsp;
              src.onended = () => {
                if (activeBufferSource === src) {
                  activeBufferSource = null;
                }
                cleanupDsp();
                activeCleanupFn = null;
                finishOnce();
              };
              src.start(0);
              return;
            } catch {
              // Fall through to HTMLAudioElement if decodeAudioData fails
            }
          }

          const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
          if (!isStudioProcessed) {
            const el = audio as HTMLAudioElement & { preservesPitch?: boolean };
            el.preservesPitch = false;
            if (params.personaId === 'venom') audio.playbackRate = 0.86;
            else if (params.personaId === 'ultron') audio.playbackRate = 0.92;
            else if (params.personaId === 'jarvis') audio.playbackRate = 0.93;
          }
          if (params.audioRef) {
            params.audioRef.current = audio;
          }
          audio.onended = finishOnce;
          audio.onerror = finishOnce;
          await audio.play();
          return;
        }
      }
    } catch {
      if (!hasCustomTtsKey) {
        serverTtsCooldownUntil = Date.now() + 15 * 1000;
      }
    }
  }

  if (myGen !== speechGenId) {
    finishOnce();
    return;
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    await waitForBrowserVoices(550);
    if (myGen !== speechGenId) {
      finishOnce();
      return;
    }
    const speakText = cleanText.slice(0, 500);
    const hasBengali = /[\u0980-\u09FF]/.test(speakText);
    const langHint = hasBengali ? 'bn-BD' : params.speechLang || 'en-US';
    const utter = new SpeechSynthesisUtterance(speakText);
    utter.lang = langHint;

    const picked = pickBrowserVoiceForPersona(params.personaId, hasBengali ? 'bn' : langHint);
    if (picked.voice) utter.voice = picked.voice;
    console.info(
      `[Zara Voice] persona=${params.personaId} provider=browser-fallback voice=${picked.voice?.name || 'default'} pitch=${picked.pitch}`
    );

    let pitch = picked.pitch;
    let rate = picked.rate;
    if (params.personaId === 'maya' || params.personaId === 'friday') {
      if (mood === 'girlfriend') {
        pitch = params.personaId === 'maya' ? 1.02 : 1.08;
        rate = params.personaId === 'maya' ? 0.95 : 1.0;
      } else if (mood === 'friend') {
        pitch = params.personaId === 'maya' ? 1.04 : 1.1;
        rate = 1.03;
      }
    }
    utter.pitch = Math.max(0.65, Math.min(1.25, pitch));
    utter.rate = Math.max(0.8, Math.min(1.2, rate));
    utter.onend = finishOnce;
    utter.onerror = finishOnce;

    // Watchdog so Chrome speechSynthesis never leaves Auto Voice muted if onend is dropped
    const estMs = Math.min(45000, Math.max(4500, speakText.length * 95));
    activeSpeechWatchdog = window.setTimeout(finishOnce, estMs);

    // Wait 45ms after cancel() so Chrome does not swallow utter immediately
    await new Promise<void>((resolve) => {
      activeSpeakTimer = window.setTimeout(() => {
        activeSpeakTimer = null;
        if (myGen !== speechGenId) {
          finishOnce();
          resolve();
          return;
        }
        try {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume();
          window.speechSynthesis.speak(utter);
        } catch {
          finishOnce();
        }
        resolve();
      }, 45);
    });
  } else {
    finishOnce();
  }
}

/**
 * Plays a sequence of multi-assistant voice turns one after another so Zara, Jarvis,
 * Friday, Venom, and Ultron speak in their own distinct voices sequentially.
 */
export async function speakMultiVoiceSequence(params: {
  items: Array<{ personaId: PersonaId; text: string }>;
  voiceName?: string;
  voiceMood?: VoiceMood;
  elevenLabsApiKey?: string;
  speechLang?: string;
  audioRef?: React.MutableRefObject<HTMLAudioElement | null>;
  onPersonaStart?: (personaId: PersonaId) => void;
  onAllEnd?: () => void;
}): Promise<void> {
  const valid = params.items.filter((i) => i.text.trim().length > 0);
  if (valid.length === 0) {
    params.onAllEnd?.();
    return;
  }
  const myMultiGen = multiSeqGenId + 1;
  multiSeqGenId = myMultiGen;
  for (let idx = 0; idx < valid.length; idx++) {
    const item = valid[idx];
    if (multiSeqGenId !== myMultiGen) {
      // Interrupted by user or another voice call
      params.onAllEnd?.();
      return;
    }
    await new Promise<void>((resolve) => {
      void speakWithPersonaVoice({
        text: item.text,
        personaId: item.personaId,
        voiceName: params.voiceName,
        voiceMood: params.voiceMood,
        elevenLabsApiKey: params.elevenLabsApiKey,
        speechLang: params.speechLang,
        audioRef: params.audioRef,
        onStart: () => params.onPersonaStart?.(item.personaId),
        onEnd: resolve,
      });
    });
  }
  params.onAllEnd?.();
}

