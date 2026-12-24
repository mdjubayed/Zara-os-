import { PERSONAS } from '../config/personas';
import { getEnabledVoiceApiKeys } from './apiKeyPool';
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
let speechGenId = 0;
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
  preShiftedOnServer = false
): () => void {
  // Server-mastered studio fallback audio is already pitch, formant, EQ, and persona-processed.
  // Passing it cleanly avoids double comb-filtering, distortion, or pitch drift.
  if (preShiftedOnServer) {
    if ((personaId === 'maya' || personaId === 'friday') && voiceMood === 'girlfriend') {
      source.playbackRate.value = 0.98;
    } else if ((personaId === 'maya' || personaId === 'friday') && voiceMood === 'friend') {
      source.playbackRate.value = 1.03;
    } else {
      source.playbackRate.value = 1.0;
    }
    const cleanGain = ctx.createGain();
    cleanGain.gain.value = 1.0;
    source.connect(cleanGain);
    cleanGain.connect(destination);
    return () => {
      try {
        cleanGain.disconnect();
      } catch {
        // ignore
      }
    };
  }

  const cleanups: Array<() => void> = [];

  if (personaId === 'venom') {
    // Deep, heavy, dark, dual-layered symbiote bass ("গম্ভীর")
    if (!preShiftedOnServer) {
      if ('detune' in source) source.detune.value = -360;
      source.playbackRate.value = 0.93;
    } else {
      source.playbackRate.value = 0.98;
    }

    const mainLowShelf = ctx.createBiquadFilter();
    mainLowShelf.type = 'lowshelf';
    mainLowShelf.frequency.value = 140;
    mainLowShelf.gain.value = 8.5;

    const mainLowPass = ctx.createBiquadFilter();
    mainLowPass.type = 'lowpass';
    mainLowPass.frequency.value = 3200;

    const mainGain = ctx.createGain();
    mainGain.gain.value = 0.92;

    source.connect(mainLowShelf);
    mainLowShelf.connect(mainLowPass);
    mainLowPass.connect(mainGain);
    mainGain.connect(destination);

    // Symbiote secondary growl resonance layer (17ms doubled bass texture)
    const growlDelay = ctx.createDelay(0.05);
    growlDelay.delayTime.value = 0.017;

    const growlFilter = ctx.createBiquadFilter();
    growlFilter.type = 'lowpass';
    growlFilter.frequency.value = 620;

    const growlShape = ctx.createWaveShaper();
    growlShape.curve = makeDistortionCurve(14);
    growlShape.oversample = '2x';

    const growlGain = ctx.createGain();
    growlGain.gain.value = 0.36;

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
    // Cold, metallic, mechanistic robotic commander ("মেকানিক্যাল")
    if (!preShiftedOnServer) {
      if ('detune' in source) source.detune.value = -210;
      source.playbackRate.value = 0.98;
    }

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 175;

    const midPeak = ctx.createBiquadFilter();
    midPeak.type = 'peaking';
    midPeak.frequency.value = 1850;
    midPeak.Q.value = 1.4;
    midPeak.gain.value = 4.5;

    const dryGain = ctx.createGain();
    dryGain.gain.value = 0.72;

    source.connect(hp);
    hp.connect(midPeak);
    midPeak.connect(dryGain);
    dryGain.connect(destination);

    // Metallic comb filter branch (cybernetic machine timbre)
    const combDelay = ctx.createDelay(0.05);
    combDelay.delayTime.value = 0.0072;

    const combFeedback = ctx.createGain();
    combFeedback.gain.value = 0.54;

    const combBand = ctx.createBiquadFilter();
    combBand.type = 'bandpass';
    combBand.frequency.value = 1650;
    combBand.Q.value = 1.2;

    const combOutGain = ctx.createGain();
    combOutGain.gain.value = 0.42;

    // Subtle 58Hz robotic ring-tremolo on comb resonance
    const modOsc = ctx.createOscillator();
    modOsc.type = 'sine';
    modOsc.frequency.value = 58;
    const modDepth = ctx.createGain();
    modDepth.gain.value = 0.14;
    modOsc.connect(modDepth);
    modDepth.connect(combOutGain.gain);
    modOsc.start();

    source.connect(combDelay);
    combDelay.connect(combFeedback);
    combFeedback.connect(combDelay);
    combDelay.connect(combBand);
    combBand.connect(combOutGain);
    combOutGain.connect(destination);

    cleanups.push(() => {
      try {
        modOsc.stop();
        modOsc.disconnect();
        dryGain.disconnect();
        combOutGain.disconnect();
      } catch {
        // ignore
      }
    });
  } else if (personaId === 'jarvis') {
    // Composed, articulate gentlemanly male baritone
    if (!preShiftedOnServer) {
      if ('detune' in source) source.detune.value = -95;
      source.playbackRate.value = 0.99;
    }

    const warmChest = ctx.createBiquadFilter();
    warmChest.type = 'peaking';
    warmChest.frequency.value = 190;
    warmChest.Q.value = 1.0;
    warmChest.gain.value = 3.2;

    const clarity = ctx.createBiquadFilter();
    clarity.type = 'peaking';
    clarity.frequency.value = 2400;
    clarity.Q.value = 1.0;
    clarity.gain.value = 2.0;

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
    // Distinct Female Voice #2 — noticeably brighter, crisper, lighter than Zara
    if ('detune' in source) {
      source.detune.value = preShiftedOnServer
        ? voiceMood === 'girlfriend' ? 85 : 65
        : voiceMood === 'girlfriend' ? 145 : 125;
    }
    source.playbackRate.value = voiceMood === 'girlfriend' ? 1.01 : 1.03;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 145;

    const brightPresence = ctx.createBiquadFilter();
    brightPresence.type = 'peaking';
    brightPresence.frequency.value = 3100;
    brightPresence.Q.value = 1.1;
    brightPresence.gain.value = 4.0;

    source.connect(hp);
    hp.connect(brightPresence);
    brightPresence.connect(destination);

    cleanups.push(() => {
      try {
        brightPresence.disconnect();
      } catch {
        // ignore
      }
    });
  } else {
    // Zara (maya) / custom — Female Voice #1 (Natural Warm & Expressive)
    if ('detune' in source) {
      source.detune.value = preShiftedOnServer
        ? 0
        : voiceMood === 'girlfriend' ? 20 : voiceMood === 'friend' ? 10 : 0;
    }
    source.playbackRate.value = preShiftedOnServer ? 1.0 : voiceMood === 'girlfriend' ? 0.97 : 1.0;

    const warmLow = ctx.createBiquadFilter();
    warmLow.type = 'lowshelf';
    warmLow.frequency.value = 220;
    warmLow.gain.value = 2.2;

    const silkHigh = ctx.createBiquadFilter();
    silkHigh.type = 'highshelf';
    silkHigh.frequency.value = 3600;
    silkHigh.gain.value = 2.0;

    source.connect(warmLow);
    warmLow.connect(silkHigh);
    silkHigh.connect(destination);

    cleanups.push(() => {
      try {
        silkHigh.disconnect();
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
    // Boost pitch higher if the selected voice isn't confirmed female so it always reads clearly feminine
    const pitch = picked.confirmedFemale ? 1.12 : isBn ? 1.38 : 1.28;
    const rate = isBn ? 0.96 : 0.99;
    return { voice: picked.voice, pitch, rate };
  }

  if (personaId === 'friday') {
    const picked = pickFemaleVoice(true);
    const pitch = picked.confirmedFemale ? 1.24 : isBn ? 1.46 : 1.36;
    const rate = isBn ? 1.03 : 1.05;
    return { voice: picked.voice, pitch, rate };
  }

  const maleCurve =
    personaId === 'venom'
      ? { pitch: 0.60, rate: 0.87 }
      : personaId === 'ultron'
        ? { pitch: 0.72, rate: 1.06 }
        : { pitch: 0.84, rate: 0.95 };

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
  audioRef?.current?.pause();
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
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
  const hasCustomElevenLabs = elevenLabsApiKeys.length > 0;
  const skipServerTts = !hasCustomElevenLabs && Date.now() < serverTtsCooldownUntil;

  if (!skipServerTts) {
    try {
      let res: Response | null = null;
      try {
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 13000);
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
          }),
          signal: controller.signal,
        }).finally(() => window.clearTimeout(timeoutId));
      } catch {
        res = null;
      }

      // Fast direct neural MP3 retry if primary TTS timed out or errored (never fail silently or return error)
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
        if (!hasCustomElevenLabs) {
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
        };
        if (data.audioBase64) {
          const preShifted = data.provider === 'neural-fallback';
          console.info(
            `[Zara Voice] persona=${params.personaId} provider=${data.provider || 'server'} voice=${data.voiceUsed || targetVoice} gender=${data.gender || 'auto'}`
          );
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
                preShifted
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
          if (!preShifted) {
            if (params.personaId === 'venom') {
              (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
              audio.playbackRate = 0.84;
            } else if (params.personaId === 'ultron') {
              (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
              audio.playbackRate = 0.92;
            } else if (params.personaId === 'friday') {
              (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
              audio.playbackRate = 1.07;
            } else if (params.personaId === 'jarvis') {
              (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
              audio.playbackRate = 0.95;
            }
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
      if (!hasCustomElevenLabs) {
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
        pitch = params.personaId === 'maya' ? 1.18 : 1.32;
        rate = params.personaId === 'maya' ? 0.94 : 1.01;
      } else if (mood === 'friend') {
        pitch = params.personaId === 'maya' ? 1.14 : 1.28;
        rate = 1.05;
      }
    }
    utter.pitch = Math.max(0.5, Math.min(1.6, pitch));
    utter.rate = Math.max(0.75, Math.min(1.3, rate));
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
  const startGen = speechGenId;
  for (let idx = 0; idx < valid.length; idx++) {
    const item = valid[idx];
    if (idx > 0 && speechGenId !== startGen) {
      // Interrupted by user or another voice call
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

