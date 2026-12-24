import type { SavedAiApiKey, SavedVoiceApiKey, UserSettings } from '../types/maya';

const POOL_STORAGE_KEY = 'zara_ai_api_key_pool_v1';
const ACTIVE_ID_STORAGE_KEY = 'zara_active_api_key_id_v1';
const ELEVENLABS_KEY_STORAGE = 'zara_elevenlabs_api_key_v1';
const VOICE_POOL_STORAGE_KEY = 'zara_voice_api_key_pool_v1';

export function loadElevenLabsApiKey(): string {
  try {
    const pool = loadVoiceApiKeyPool();
    const firstEnabled = pool.find((k) => k.enabled && k.apiKey.trim());
    if (firstEnabled) return firstEnabled.apiKey.trim();
    return localStorage.getItem(ELEVENLABS_KEY_STORAGE) || '';
  } catch {
    return '';
  }
}

export function saveElevenLabsApiKey(key: string): void {
  try {
    const clean = (key || '').trim();
    if (clean) localStorage.setItem(ELEVENLABS_KEY_STORAGE, clean);
    else localStorage.removeItem(ELEVENLABS_KEY_STORAGE);
  } catch {
    // ignore
  }
}

export function loadVoiceApiKeyPool(): SavedVoiceApiKey[] {
  try {
    const raw = localStorage.getItem(VOICE_POOL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((k): k is SavedVoiceApiKey => Boolean(k && typeof k === 'object' && k.id && k.apiKey))
          .map((k, idx) => ({
            id: String(k.id),
            label: String(k.label || `Voice Key #${idx + 1}`),
            apiKey: String(k.apiKey || '').trim(),
            enabled: k.enabled !== false,
            addedAtMs: typeof k.addedAtMs === 'number' ? k.addedAtMs : Date.now(),
          }));
      }
    }
    const legacy = (localStorage.getItem(ELEVENLABS_KEY_STORAGE) || '').trim();
    if (legacy) {
      return [
        {
          id: 'legacy_elevenlabs',
          label: 'ElevenLabs Voice #1',
          apiKey: legacy,
          enabled: true,
          addedAtMs: Date.now(),
        },
      ];
    }
    return [];
  } catch {
    return [];
  }
}

export function saveVoiceApiKeyPool(keys: SavedVoiceApiKey[]): void {
  try {
    localStorage.setItem(VOICE_POOL_STORAGE_KEY, JSON.stringify(keys));
    const firstEnabled = keys.find((k) => k.enabled && k.apiKey.trim());
    saveElevenLabsApiKey(firstEnabled ? firstEnabled.apiKey : '');
  } catch {
    // ignore
  }
}

export function getEnabledVoiceApiKeys(fallbackKey?: string): string[] {
  const pool = loadVoiceApiKeyPool();
  const keys = pool.filter((k) => k.enabled && k.apiKey.trim()).map((k) => k.apiKey.trim());
  const cleanFallback = (fallbackKey || '').trim();
  if (cleanFallback && !keys.includes(cleanFallback)) {
    keys.push(cleanFallback);
  }
  return Array.from(new Set(keys));
}

export function getEnabledGeminiApiKeys(fallbackKey?: string): string[] {
  const pool = loadApiKeyPool();
  const keys = pool
    .filter((k) => k.enabled && k.slot === 'gemini' && k.apiKey.trim())
    .map((k) => k.apiKey.trim());
  const cleanFallback = (fallbackKey || '').trim();
  if (cleanFallback && !keys.includes(cleanFallback)) {
    keys.push(cleanFallback);
  }
  return Array.from(new Set(keys));
}

export function getEnabledOpenAiTtsKeys(): Array<{ apiKey: string; baseUrl: string }> {
  const pool = loadApiKeyPool();
  const seen = new Set<string>();
  const out: Array<{ apiKey: string; baseUrl: string }> = [];
  for (const k of pool) {
    if (!k.enabled || !k.apiKey.trim()) continue;
    const url = (k.baseUrl || '').toLowerCase();
    if (!url.includes('api.openai.com')) continue;
    const cleanKey = k.apiKey.trim();
    if (seen.has(cleanKey)) continue;
    seen.add(cleanKey);
    out.push({ apiKey: cleanKey, baseUrl: k.baseUrl.trim() });
  }
  return out;
}

export function loadApiKeyPool(): SavedAiApiKey[] {
  try {
    const raw = localStorage.getItem(POOL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is SavedAiApiKey => Boolean(k && typeof k === 'object' && k.id && k.baseUrl))
      .map((k) => ({
        id: String(k.id),
        label: String(k.label || k.providerId || 'API Key'),
        providerId: String(k.providerId || 'custom'),
        slot:
          k.slot === 'gemini' || k.slot === 'ollama' || k.slot === 'omniroute' || k.slot === 'freellm'
            ? k.slot
            : 'freellm',
        apiKey: String(k.apiKey || ''),
        baseUrl: String(k.baseUrl || ''),
        model: String(k.model || ''),
        enabled: k.enabled !== false,
        isLocal: Boolean(k.isLocal),
        addedAtMs: typeof k.addedAtMs === 'number' ? k.addedAtMs : Date.now(),
      }));
  } catch {
    return [];
  }
}

export function saveApiKeyPool(keys: SavedAiApiKey[]): void {
  try {
    localStorage.setItem(POOL_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // ignore storage quota errors
  }
}

export function loadActiveApiKeyId(): string {
  try {
    return localStorage.getItem(ACTIVE_ID_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function saveActiveApiKeyId(id: string): void {
  try {
    if (id) localStorage.setItem(ACTIVE_ID_STORAGE_KEY, id);
    else localStorage.removeItem(ACTIVE_ID_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isLocalEndpointUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    (url || '').trim()
  );
}

/**
 * Ensures any legacy single-slot keys stored in UserSettings are represented in the multi-key pool
 * without duplicating already-saved entries.
 */
export function hydratePoolWithLegacySettings(
  existingPool: SavedAiApiKey[],
  settings: Partial<UserSettings>
): SavedAiApiKey[] {
  const pool = [...existingPool];
  const hasEntry = (slot: SavedAiApiKey['slot'], apiKey: string, baseUrl: string) =>
    pool.some(
      (k) =>
        k.slot === slot &&
        (apiKey ? k.apiKey === apiKey : k.baseUrl.toLowerCase() === baseUrl.toLowerCase())
    );

  const ollamaKey = (settings.ollamaApiKey || '').trim();
  const ollamaUrl = (settings.ollamaEndpoint || (ollamaKey ? 'https://ollama.com' : '')).trim();
  if (ollamaKey && !hasEntry('ollama', ollamaKey, ollamaUrl)) {
    pool.push({
      id: 'legacy_ollama',
      label: ollamaUrl.includes('ollama.com') ? 'Ollama Cloud' : 'Ollama',
      providerId: ollamaUrl.includes('ollama.com') ? 'ollama_cloud' : 'ollama_local',
      slot: 'ollama',
      apiKey: ollamaKey,
      baseUrl: ollamaUrl || 'https://ollama.com',
      model: settings.ollamaModel || 'gemma4:31b',
      enabled: true,
      isLocal: isLocalEndpointUrl(ollamaUrl),
      addedAtMs: Date.now(),
    });
  }

  const omniKey = (settings.omniRouteApiKey || '').trim();
  if (omniKey && !hasEntry('omniroute', omniKey, settings.omniRouteEndpoint || '')) {
    pool.push({
      id: 'legacy_omniroute',
      label: 'OpenRouter / OmniRoute',
      providerId: 'openrouter',
      slot: 'omniroute',
      apiKey: omniKey,
      baseUrl: settings.omniRouteEndpoint || 'https://openrouter.ai/api/v1',
      model: settings.omniRouteModel || 'deepseek/deepseek-chat',
      enabled: true,
      isLocal: isLocalEndpointUrl(settings.omniRouteEndpoint || ''),
      addedAtMs: Date.now(),
    });
  }

  const freeKey = (settings.freeLlmApiKey || '').trim();
  if (freeKey && !hasEntry('freellm', freeKey, settings.freeLlmEndpoint || '')) {
    pool.push({
      id: 'legacy_freellm',
      label: 'Cloud API',
      providerId: 'custom',
      slot: 'freellm',
      apiKey: freeKey,
      baseUrl: settings.freeLlmEndpoint || 'https://api.groq.com/openai/v1',
      model: settings.freeLlmModel || 'llama-3.3-70b-versatile',
      enabled: true,
      isLocal: isLocalEndpointUrl(settings.freeLlmEndpoint || ''),
      addedAtMs: Date.now(),
    });
  }

  return pool;
}

export function maskApiKey(key: string): string {
  const clean = (key || '').trim();
  if (!clean) return 'No key (Local)';
  if (clean.length <= 10) return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  return `${clean.slice(0, 6)}••••••${clean.slice(-4)}`;
}
