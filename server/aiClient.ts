import { GoogleGenAI } from '@google/genai';

function cleanKey(val?: string): string {
  const raw = (val || '').trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') return '';
  return raw;
}

function ensureApiKey(overrideKey?: string): string {
  const key = cleanKey(overrideKey) || cleanKey(process.env.GEMINI_API_KEY);
  if (!key) {
    throw new Error(
      'No Gemini API key configured. Open Settings → AI Engine and add a Gemini key (or any local/public AI key).'
    );
  }
  return key;
}

let _ai: GoogleGenAI | null = null;
let _audioAi: GoogleGenAI | null = null;
let _liveAi: GoogleGenAI | null = null;

export function getAiClient(overrideKey?: string): GoogleGenAI {
  const custom = cleanKey(overrideKey);
  if (custom) {
    return new GoogleGenAI({
      apiKey: custom,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  const apiKey = ensureApiKey();
  if (!_ai) {
    _ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _ai;
}

export function getAudioAiClient(overrideKey?: string): GoogleGenAI {
  const custom = cleanKey(overrideKey);
  if (custom) {
    return new GoogleGenAI({
      apiKey: custom,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  const apiKey = ensureApiKey();
  if (!_audioAi) {
    _audioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _audioAi;
}

export function getLiveAiClient(overrideKey?: string): GoogleGenAI {
  const custom = cleanKey(overrideKey);
  if (custom) {
    return new GoogleGenAI({
      apiKey: custom,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  const apiKey = ensureApiKey();
  if (!_liveAi) {
    _liveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _liveAi;
}

export function hasConfiguredGeminiKey(overrideKey?: string): boolean {
  const key = cleanKey(overrideKey) || cleanKey(process.env.GEMINI_API_KEY);
  return Boolean(key && key.length > 10);
}
