import { GoogleGenAI } from '@google/genai';

function ensureApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in environment secrets. Set GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return key;
}

let _ai: GoogleGenAI | null = null;
let _audioAi: GoogleGenAI | null = null;
let _liveAi: GoogleGenAI | null = null;

export function getAiClient(): GoogleGenAI {
  const apiKey = ensureApiKey();
  if (!_ai) {
    _ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _ai;
}

export function getAudioAiClient(): GoogleGenAI {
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

export function getLiveAiClient(): GoogleGenAI {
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

export function hasConfiguredGeminiKey(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.trim().length > 10);
}
