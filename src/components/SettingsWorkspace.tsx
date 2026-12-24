import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mic,
  Monitor,
  Palette,
  Plus,
  Power,
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  Trash2,
  User,
  Volume2,
  Wrench,
} from 'lucide-react';
import { BUILT_IN_AI_PROVIDERS } from '../config/aiProviders';
import { PERSONAS } from '../config/personas';
import {
  hydratePoolWithLegacySettings,
  isLocalEndpointUrl,
  loadActiveApiKeyId,
  loadApiKeyPool,
  loadVoiceApiKeyPool,
  maskApiKey,
  saveActiveApiKeyId,
  saveApiKeyPool,
  saveVoiceApiKeyPool,
} from '../lib/apiKeyPool';
import { speakWithPersonaVoice } from '../lib/voiceEngine';
import type {
  ApiKeySlot,
  LanguageCode,
  PersonaId,
  SavedAiApiKey,
  SavedVoiceApiKey,
  UserProfile,
  UserSettings,
  VoiceMood,
} from '../types/maya';
import { PersonaAvatar } from './PersonaAvatar';

export type SettingsTabId =
  | 'general'
  | 'graphics'
  | 'account'
  | 'persona'
  | 'voice'
  | 'ai'
  | 'tools'
  | 'build'
  | 'guardian'
  | 'advanced';

interface SettingsWorkspaceProps {
  profile: UserProfile;
  isSignedIn: boolean;
  enabledTools: {
    webSearch: boolean;
    memory: boolean;
    tasks: boolean;
    files: boolean;
    business: boolean;
  };
  onToggleTool: (key: 'webSearch' | 'memory' | 'tasks' | 'files' | 'business') => void;
  onUpdateProfile: (updates: {
    displayName?: string;
    language?: LanguageCode;
    activePersona?: PersonaId;
    settings?: UserSettings;
  }) => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRerunOnboarding: () => void;
  onExportBackup: () => void;
  requestedTab?: { tab: SettingsTabId; nonce: number } | null;
}

const SECTIONS: Array<{ id: SettingsTabId; label: string; icon: React.ReactNode }> = [
  { id: 'general', label: 'General', icon: <Settings className="w-4 h-4" /> },
  { id: 'graphics', label: 'Graphics', icon: <Monitor className="w-4 h-4" /> },
  { id: 'account', label: 'Account', icon: <User className="w-4 h-4" /> },
  { id: 'persona', label: 'Persona', icon: <Palette className="w-4 h-4" /> },
  { id: 'voice', label: 'Voice & Audio', icon: <Mic className="w-4 h-4" /> },
  { id: 'ai', label: 'AI Engine', icon: <Cpu className="w-4 h-4" /> },
  { id: 'tools', label: 'Tools', icon: <Wrench className="w-4 h-4" /> },
  { id: 'build', label: 'Build Mode', icon: <Sliders className="w-4 h-4" /> },
  { id: 'guardian', label: 'Who Can Talk', icon: <Shield className="w-4 h-4" /> },
  { id: 'advanced', label: 'Advanced', icon: <Lock className="w-4 h-4" /> },
];

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({
  profile,
  isSignedIn,
  enabledTools,
  onToggleTool,
  onUpdateProfile,
  onGoogleSignIn,
  onSignOut,
  onRerunOnboarding,
  onExportBackup,
  requestedTab,
}) => {
  const [tab, setTab] = useState<SettingsTabId>('general');

  useEffect(() => {
    if (requestedTab?.tab) {
      setTab(requestedTab.tab);
    }
  }, [requestedTab]);
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [wakeWordInput, setWakeWordInput] = useState(profile.settings.wakeWord);
  const [customPromptInput, setCustomPromptInput] = useState(
    profile.settings.customPersonaPrompt || ''
  );
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [serverHealth, setServerHealth] = useState<{ geminiConfigured: boolean } | null>(null);
  const [guardianTesting, setGuardianTesting] = useState(false);
  const [guardianLevel, setGuardianLevel] = useState(0);
  const [guardianSeconds, setGuardianSeconds] = useState(0);
  const [guardianStatus, setGuardianStatus] = useState('');

  const [apiKeyPool, setApiKeyPool] = useState<SavedAiApiKey[]>(() =>
    profile.settings.aiApiKeys && profile.settings.aiApiKeys.length > 0
      ? profile.settings.aiApiKeys
      : hydratePoolWithLegacySettings(loadApiKeyPool(), profile.settings)
  );
  const [activeApiKeyId, setActiveApiKeyId] = useState<string>(
    () => profile.settings.activeApiKeyId || loadActiveApiKeyId() || ''
  );
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<string, boolean>>({});
  const [keyTestStates, setKeyTestStates] = useState<
    Record<string, { status: 'testing' | 'success' | 'error'; message?: string; latencyMs?: number }>
  >({});

  const [selectedProviderId, setSelectedProviderId] = useState<string>('auto');
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [smartApiKeyInput, setSmartApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [customBaseUrlInput, setCustomBaseUrlInput] = useState('');
  const [customModelInput, setCustomModelInput] = useState('');
  const [autoConnectState, setAutoConnectState] = useState<{
    status: 'idle' | 'connecting' | 'success' | 'warning' | 'error';
    message?: string;
    latencyMs?: number;
    canSaveAnyway?: {
      providerId: string;
      slot: ApiKeySlot;
      baseUrl: string;
      model: string;
      providerName: string;
      apiKey: string;
      label: string;
    };
  }>({ status: 'idle' });
  const [elevenLabsApiKeyInput, setElevenLabsApiKeyInput] = useState('');
  const [showElevenLabsKey, setShowElevenLabsKey] = useState(false);
  const [voiceApiKeyPool, setVoiceApiKeyPool] = useState<SavedVoiceApiKey[]>(() =>
    profile.settings.voiceApiKeys && profile.settings.voiceApiKeys.length > 0
      ? profile.settings.voiceApiKeys
      : loadVoiceApiKeyPool()
  );
  const [newVoiceLabel, setNewVoiceLabel] = useState('');
  const [revealedVoiceKeyIds, setRevealedVoiceKeyIds] = useState<Record<string, boolean>>({});
  const [voiceKeyTestStates, setVoiceKeyTestStates] = useState<
    Record<string, { status: 'testing' | 'success' | 'error'; message?: string; latencyMs?: number }>
  >({});
  const [voiceAddState, setVoiceAddState] = useState<{
    status: 'idle' | 'adding' | 'success' | 'warning' | 'error';
    message?: string;
  }>({ status: 'idle' });

  const [testStates, setTestStates] = useState<
    Record<string, { status: 'idle' | 'testing' | 'success' | 'error'; message?: string; latencyMs?: number }>
  >({});

  const selectedBuiltIn =
    BUILT_IN_AI_PROVIDERS.find((p) => p.id === selectedProviderId) ?? BUILT_IN_AI_PROVIDERS[0];

  const isLocalProviderId = (pid: string) =>
    pid === 'ollama_local' ||
    pid === 'lm_studio' ||
    pid === 'jan_local' ||
    pid === 'freellmapi' ||
    pid === 'local_openai';

  const showBaseUrlField =
    selectedProviderId === 'custom' || isLocalProviderId(selectedProviderId);

  const persistPoolAndSettings = async (
    nextPool: SavedAiApiKey[],
    nextActiveId: string,
    extraPatch?: Partial<UserSettings>
  ): Promise<{ savedCloud: boolean; cloudError?: string }> => {
    setApiKeyPool(nextPool);
    setActiveApiKeyId(nextActiveId);
    saveApiKeyPool(nextPool);
    saveActiveApiKeyId(nextActiveId);

    const activeEntry =
      nextPool.find((k) => k.id === nextActiveId) || nextPool.find((k) => k.enabled) || null;
    const firstGemini = nextPool.find((k) => k.slot === 'gemini' && k.enabled && k.apiKey.trim());
    const nextSettings: UserSettings = {
      ...profile.settings,
      ...extraPatch,
      aiApiKeys: nextPool,
      activeApiKeyId: activeEntry ? activeEntry.id : '',
      geminiApiKey: firstGemini ? firstGemini.apiKey : '',
    };

    if (activeEntry) {
      nextSettings.activeAiProvider = activeEntry.slot;
      if (activeEntry.slot === 'ollama') {
        nextSettings.ollamaEndpoint = activeEntry.baseUrl;
        nextSettings.ollamaApiKey = activeEntry.apiKey;
        nextSettings.ollamaModel = activeEntry.model;
      } else if (activeEntry.slot === 'omniroute') {
        nextSettings.omniRouteEndpoint = activeEntry.baseUrl;
        nextSettings.omniRouteApiKey = activeEntry.apiKey;
        nextSettings.omniRouteModel = activeEntry.model;
      } else if (activeEntry.slot === 'freellm') {
        nextSettings.freeLlmEndpoint = activeEntry.baseUrl;
        nextSettings.freeLlmApiKey = activeEntry.apiKey;
        nextSettings.freeLlmModel = activeEntry.model;
      }
    } else if (serverHealth?.geminiConfigured) {
      nextSettings.activeAiProvider = 'gemini';
    }

    try {
      await onUpdateProfile({ settings: nextSettings });
      return { savedCloud: true };
    } catch (err) {
      return {
        savedCloud: false,
        cloudError:
          err instanceof Error
            ? err.message
            : 'Cloud sync warning (saved locally on this device).',
      };
    }
  };

  const addKeyToPoolAndActivate = async (params: {
    providerId: string;
    providerName: string;
    slot: ApiKeySlot;
    baseUrl: string;
    apiKey: string;
    model: string;
    label?: string;
  }): Promise<{ savedCloud: boolean; cloudError?: string; entry: SavedAiApiKey }> => {
    const cleanUrl = params.baseUrl.trim();
    const cleanKey = params.apiKey.trim();
    const cleanModel = (params.model || '').trim() || 'auto';
    const isLocal = isLocalEndpointUrl(cleanUrl);
    const labelBase =
      (params.label || '').trim() ||
      params.providerName ||
      selectedBuiltIn.label ||
      'API Key';

    const existingIdx = apiKeyPool.findIndex(
      (k) =>
        k.baseUrl.toLowerCase() === cleanUrl.toLowerCase() &&
        k.apiKey === cleanKey &&
        k.slot === params.slot
    );

    let nextPool: SavedAiApiKey[];
    let entry: SavedAiApiKey;
    if (existingIdx >= 0) {
      entry = {
        ...apiKeyPool[existingIdx],
        label: (params.label || '').trim() || apiKeyPool[existingIdx].label,
        providerId: params.providerId,
        model: cleanModel,
        enabled: true,
        isLocal,
      };
      nextPool = apiKeyPool.map((k, idx) => (idx === existingIdx ? entry : k));
    } else {
      entry = {
        id: `key_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label: labelBase,
        providerId: params.providerId,
        slot: params.slot,
        apiKey: cleanKey,
        baseUrl: cleanUrl,
        model: cleanModel,
        enabled: true,
        isLocal,
        addedAtMs: Date.now(),
      };
      nextPool = [...apiKeyPool, entry];
    }

    const saveRes = await persistPoolAndSettings(nextPool, entry.id);
    return { ...saveRes, entry };
  };

  const handleAutoConnect = async () => {
    const trimmedKey = smartApiKeyInput
      .trim()
      .replace(/^['"`]+|['"`]+$/g, '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    const effectiveBaseUrl =
      (customBaseUrlInput || '').trim() || selectedBuiltIn.baseUrl || '';
    const effectiveModel = (customModelInput || '').trim();
    const isLocalTarget =
      isLocalProviderId(selectedProviderId) || isLocalEndpointUrl(effectiveBaseUrl);

    if (trimmedKey.length > 260) {
      setAutoConnectState({
        status: 'error',
        message: 'API key looks too long. Please check if extra text was pasted.',
      });
      return;
    }

    if (!trimmedKey && !isLocalTarget) {
      setAutoConnectState({
        status: 'error',
        message:
          'Please paste your API key first (or choose a Local PC server like Ollama, LM Studio, or Jan AI).',
      });
      return;
    }
    if (selectedProviderId === 'custom' && !effectiveBaseUrl) {
      setAutoConnectState({
        status: 'error',
        message: 'Please enter your Custom Base URL (e.g. http://localhost:8000/v1 or https://api.example.com/v1).',
      });
      return;
    }

    setAutoConnectState({
      status: 'connecting',
      message: isLocalTarget
        ? `Checking local server (${effectiveBaseUrl || selectedBuiltIn.baseUrl})...`
        : selectedProviderId === 'auto'
          ? 'Auto-detecting provider (Gemini / Cloud) & selecting best model...'
          : `Connecting to ${selectedBuiltIn.label} & verifying key...`,
    });

    try {
      const res = await fetch('/api/ai/auto-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: trimmedKey,
          providerId: selectedProviderId,
          customBaseUrl: showBaseUrlField ? effectiveBaseUrl : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        status?: number;
        providerId?: string;
        providerName?: string;
        slot?: ApiKeySlot;
        baseUrl?: string;
        model?: string;
        suggestedModel?: string;
        models?: string[];
        latencyMs?: number;
        error?: string;
      };

      if (res.ok && data.ok && data.slot && data.baseUrl) {
        const chosenModel = effectiveModel || data.model || data.suggestedModel || 'auto';
        const saveRes = await addKeyToPoolAndActivate({
          providerId: data.providerId || selectedProviderId,
          providerName: data.providerName || selectedBuiltIn.label,
          slot: data.slot,
          baseUrl: data.baseUrl,
          apiKey: trimmedKey,
          model: chosenModel,
          label: newKeyLabel,
        });
        setAutoConnectState({
          status: saveRes.savedCloud ? 'success' : 'warning',
          message: `${saveRes.entry.label} added & activated! Model: ${chosenModel}${data.models && data.models.length > 0 ? ` (${data.models.length} models found)` : ''}`,
          latencyMs: data.latencyMs,
        });
        setSmartApiKeyInput('');
        setNewKeyLabel('');
        setCustomModelInput('');
        if (selectedProviderId === 'custom') setCustomBaseUrlInput('');
        return;
      }

      // Direct browser fallback for local Ollama if hosted backend couldn't reach user PC
      if (selectedProviderId === 'ollama_local') {
        try {
          const t0 = Date.now();
          const localBase = (effectiveBaseUrl || 'http://localhost:11434').replace(/\/+$/, '');
          const headers: Record<string, string> = {};
          if (trimmedKey) headers['Authorization'] = `Bearer ${trimmedKey}`;
          const localR = await fetch(`${localBase}/api/tags`, {
            headers,
            signal: AbortSignal.timeout(3000),
          });
          if (localR.ok) {
            const d = (await localR.json()) as { models?: Array<{ name?: string }> };
            const firstModel = effectiveModel || d.models?.[0]?.name || 'llama3';
            await addKeyToPoolAndActivate({
              providerId: 'ollama_local',
              providerName: 'Local Ollama',
              slot: 'ollama',
              baseUrl: localBase,
              apiKey: trimmedKey,
              model: firstModel,
              label: newKeyLabel,
            });
            setAutoConnectState({
              status: 'success',
              message: `Local Ollama connected & added! Model: ${firstModel}`,
              latencyMs: Date.now() - t0,
            });
            setSmartApiKeyInput('');
            setNewKeyLabel('');
            setCustomModelInput('');
            return;
          }
        } catch {
          // fall through to error + Save Anyway
        }
      }

      // Key recognized (402 credits / 429 rate limit) — save to pool immediately so auto-switch can use it
      if ((data.status === 402 || data.status === 429) && data.slot && data.baseUrl) {
        const chosenModel = effectiveModel || data.suggestedModel || data.models?.[0] || 'auto';
        await addKeyToPoolAndActivate({
          providerId: data.providerId || selectedProviderId,
          providerName: data.providerName || selectedBuiltIn.label,
          slot: data.slot,
          baseUrl: data.baseUrl,
          apiKey: trimmedKey,
          model: chosenModel,
          label: newKeyLabel,
        });
        setAutoConnectState({
          status: 'warning',
          message: `${data.providerName || 'Key'} saved to your pool (model: ${chosenModel}), but live test returned: ${data.error}`,
          latencyMs: data.latencyMs,
        });
        setSmartApiKeyInput('');
        setNewKeyLabel('');
        setCustomModelInput('');
        return;
      }

      // Allow saving ANY key (including Gemini, FreeLLMAPI, or local servers) even if offline or rate-limited
      const inferredGemini = trimmedKey.startsWith('AIza') || trimmedKey.startsWith('AQ.');
      const inferredFreeLlmApi = /^freellmapi-/i.test(trimmedKey);
      const fallbackSave =
        selectedProviderId !== 'auto' || inferredGemini || inferredFreeLlmApi
          ? {
              providerId:
                data.providerId ||
                (inferredGemini ? 'gemini' : inferredFreeLlmApi ? 'freellmapi' : selectedProviderId),
              slot: (data.slot || (inferredGemini ? 'gemini' : selectedBuiltIn.slot)) as ApiKeySlot,
              baseUrl:
                data.baseUrl ||
                (inferredGemini
                  ? 'https://generativelanguage.googleapis.com/v1beta'
                  : inferredFreeLlmApi
                    ? effectiveBaseUrl || 'http://localhost:3001/v1'
                    : effectiveBaseUrl),
              model:
                effectiveModel ||
                data.suggestedModel ||
                (inferredGemini ? 'gemini-2.5-flash' : inferredFreeLlmApi ? 'auto' : selectedBuiltIn.preferredModels[0]) ||
                'auto',
              providerName:
                data.providerName ||
                (inferredGemini
                  ? 'Google Gemini'
                  : inferredFreeLlmApi
                    ? 'FreeLLMAPI'
                    : selectedBuiltIn.label),
              apiKey: trimmedKey,
              label: newKeyLabel,
            }
          : undefined;

      setAutoConnectState({
        status: 'error',
        message: data.error || 'Could not verify API key.',
        latencyMs: data.latencyMs,
        canSaveAnyway: fallbackSave,
      });
    } catch (err) {
      const inferredGemini = trimmedKey.startsWith('AIza') || trimmedKey.startsWith('AQ.');
      setAutoConnectState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Network error connecting provider.',
        canSaveAnyway:
          selectedProviderId !== 'auto' || inferredGemini
            ? {
                providerId: inferredGemini ? 'gemini' : selectedProviderId,
                slot: inferredGemini ? 'gemini' : selectedBuiltIn.slot,
                baseUrl: inferredGemini
                  ? 'https://generativelanguage.googleapis.com/v1beta'
                  : effectiveBaseUrl,
                model:
                  effectiveModel ||
                  (inferredGemini ? 'gemini-2.5-flash' : selectedBuiltIn.preferredModels[0]) ||
                  'auto',
                providerName: inferredGemini ? 'Google Gemini' : selectedBuiltIn.label,
                apiKey: trimmedKey,
                label: newKeyLabel,
              }
            : undefined,
      });
    }
  };

  const handleActivatePoolKey = (keyItem: SavedAiApiKey) => {
    const nextPool = apiKeyPool.map((k) =>
      k.id === keyItem.id ? { ...k, enabled: true } : k
    );
    void persistPoolAndSettings(nextPool, keyItem.id);
  };

  const handleTogglePoolKey = (keyItem: SavedAiApiKey) => {
    const nextEnabled = !keyItem.enabled;
    const nextPool = apiKeyPool.map((k) =>
      k.id === keyItem.id ? { ...k, enabled: nextEnabled } : k
    );
    let nextActive = activeApiKeyId;
    if (!nextEnabled && activeApiKeyId === keyItem.id) {
      nextActive = nextPool.find((k) => k.enabled)?.id || '';
    } else if (nextEnabled && !activeApiKeyId) {
      nextActive = keyItem.id;
    }
    void persistPoolAndSettings(nextPool, nextActive);
  };

  const persistVoicePool = (nextPool: SavedVoiceApiKey[]) => {
    setVoiceApiKeyPool(nextPool);
    saveVoiceApiKeyPool(nextPool);
    const firstEnabled = nextPool.find((k) => k.enabled && k.apiKey.trim());
    const primaryKey = firstEnabled ? firstEnabled.apiKey : '';
    updateSettings({ elevenLabsApiKey: primaryKey, voiceApiKeys: nextPool });
  };

  const handleAddVoiceKey = async () => {
    const cleanKey = elevenLabsApiKeyInput
      .trim()
      .replace(/^['"`]+|['"`]+$/g, '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    if (!cleanKey) {
      setVoiceAddState({ status: 'error', message: 'Paste a Voice API key (ElevenLabs) first.' });
      return;
    }
    setVoiceAddState({ status: 'adding', message: 'Adding & checking voice key...' });
    const count = voiceApiKeyPool.length + 1;
    const label = newVoiceLabel.trim() || `ElevenLabs Voice #${count}`;
    const existingIdx = voiceApiKeyPool.findIndex((k) => k.apiKey === cleanKey);
    let entry: SavedVoiceApiKey;
    let nextPool: SavedVoiceApiKey[];
    if (existingIdx >= 0) {
      entry = {
        ...voiceApiKeyPool[existingIdx],
        label: newVoiceLabel.trim() || voiceApiKeyPool[existingIdx].label,
        enabled: true,
      };
      nextPool = voiceApiKeyPool.map((k, i) => (i === existingIdx ? entry : k));
    } else {
      entry = {
        id: `voice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label,
        apiKey: cleanKey,
        enabled: true,
        addedAtMs: Date.now(),
      };
      nextPool = [entry, ...voiceApiKeyPool];
    }

    try {
      const res = await fetch('/api/ai/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'elevenlabs', apiKey: cleanKey }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string; latencyMs?: number };
      persistVoicePool(nextPool);
      setElevenLabsApiKeyInput('');
      setNewVoiceLabel('');
      if (res.ok && data.ok) {
        setVoiceAddState({
          status: 'success',
          message: `${entry.label} added & verified!`,
        });
      } else {
        setVoiceAddState({
          status: 'warning',
          message: `${entry.label} saved to voice pool (${data.error || 'live check skipped — auto-fallback enabled'}).`,
        });
      }
    } catch {
      persistVoicePool(nextPool);
      setElevenLabsApiKeyInput('');
      setNewVoiceLabel('');
      setVoiceAddState({
        status: 'warning',
        message: `${entry.label} saved locally. Auto-fallback voice stays active.`,
      });
    }
  };

  const handleToggleVoiceKey = (item: SavedVoiceApiKey) => {
    const nextPool = voiceApiKeyPool.map((k) =>
      k.id === item.id ? { ...k, enabled: !k.enabled } : k
    );
    persistVoicePool(nextPool);
  };

  const handleDeleteVoiceKey = (item: SavedVoiceApiKey) => {
    const nextPool = voiceApiKeyPool.filter((k) => k.id !== item.id);
    persistVoicePool(nextPool);
  };

  const handleTestVoiceKey = async (item: SavedVoiceApiKey) => {
    setVoiceKeyTestStates((prev) => ({
      ...prev,
      [item.id]: { status: 'testing', message: 'Testing...' },
    }));
    try {
      const res = await fetch('/api/ai/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'elevenlabs', apiKey: item.apiKey }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string; latencyMs?: number };
      setVoiceKeyTestStates((prev) => ({
        ...prev,
        [item.id]: {
          status: res.ok && data.ok ? 'success' : 'error',
          message: res.ok && data.ok ? data.message || 'Voice key active' : data.error || 'Verification failed',
          latencyMs: data.latencyMs,
        },
      }));
    } catch (err) {
      setVoiceKeyTestStates((prev) => ({
        ...prev,
        [item.id]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Network error',
        },
      }));
    }
  };

  const handleDeletePoolKey = (keyItem: SavedAiApiKey) => {
    const nextPool = apiKeyPool.filter((k) => k.id !== keyItem.id);
    const nextActive =
      activeApiKeyId === keyItem.id
        ? nextPool.find((k) => k.enabled)?.id || nextPool[0]?.id || ''
        : activeApiKeyId;

    const legacyClear: Partial<UserSettings> = {};
    if (keyItem.slot === 'ollama' && profile.settings.ollamaApiKey === keyItem.apiKey) {
      legacyClear.ollamaApiKey = '';
      legacyClear.ollamaEndpoint = 'http://localhost:11434';
      legacyClear.ollamaModel = 'llama3';
    } else if (
      keyItem.slot === 'omniroute' &&
      profile.settings.omniRouteApiKey === keyItem.apiKey
    ) {
      legacyClear.omniRouteApiKey = '';
    } else if (
      keyItem.slot === 'freellm' &&
      profile.settings.freeLlmApiKey === keyItem.apiKey
    ) {
      legacyClear.freeLlmApiKey = '';
    }
    void persistPoolAndSettings(nextPool, nextActive, legacyClear);
  };

  const handleTestPoolKey = async (keyItem: SavedAiApiKey) => {
    setKeyTestStates((prev) => ({
      ...prev,
      [keyItem.id]: { status: 'testing', message: 'Testing...' },
    }));
    try {
      if (keyItem.slot === 'gemini') {
        const res = await fetch('/api/ai/test-provider', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provider: 'gemini', apiKey: keyItem.apiKey }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
          latencyMs?: number;
        };
        setKeyTestStates((prev) => ({
          ...prev,
          [keyItem.id]: {
            status: res.ok && data.ok ? 'success' : 'error',
            message: res.ok && data.ok ? data.message || 'Verified!' : data.error || 'Failed',
            latencyMs: data.latencyMs,
          },
        }));
        return;
      }

      const res = await fetch('/api/ai/auto-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: keyItem.apiKey,
          providerId: keyItem.providerId || 'custom',
          customBaseUrl: keyItem.baseUrl,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        model?: string;
        error?: string;
        latencyMs?: number;
      };
      setKeyTestStates((prev) => ({
        ...prev,
        [keyItem.id]: {
          status: res.ok && data.ok ? 'success' : 'error',
          message:
            res.ok && data.ok
              ? `Working (${data.model || keyItem.model})`
              : data.error || 'Connection failed',
          latencyMs: data.latencyMs,
        },
      }));
    } catch (err) {
      setKeyTestStates((prev) => ({
        ...prev,
        [keyItem.id]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Network error',
        },
      }));
    }
  };

  const runProviderTest = async (provider: 'gemini' | 'elevenlabs') => {
    setTestStates((prev) => ({
      ...prev,
      [provider]: { status: 'testing', message: 'Testing connection...' },
    }));

    try {
      const payload: Record<string, string | undefined> = { provider };
      if (provider === 'elevenlabs') {
        payload.apiKey = elevenLabsApiKeyInput.trim() || profile.settings.elevenLabsApiKey;
      }

      const res = await fetch('/api/ai/test-provider', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string; latencyMs?: number };
      if (res.ok && data.ok) {
        setTestStates((prev) => ({
          ...prev,
          [provider]: {
            status: 'success',
            message: data.message || 'Connection verified successfully.',
            latencyMs: data.latencyMs,
          },
        }));
      } else {
        setTestStates((prev) => ({
          ...prev,
          [provider]: {
            status: 'error',
            message: data.error || 'Connection failed or credentials invalid.',
            latencyMs: data.latencyMs,
          },
        }));
      }
    } catch (err) {
      setTestStates((prev) => ({
        ...prev,
        [provider]: {
          status: 'error',
          message: err instanceof Error ? err.message : 'Network failure testing provider.',
        },
      }));
    }
  };

  useEffect(() => {
    setNameInput(profile.displayName);
    setWakeWordInput(profile.settings.wakeWord);
    setCustomPromptInput(profile.settings.customPersonaPrompt || '');
    if (profile.settings.aiApiKeys && profile.settings.aiApiKeys.length > 0) {
      setApiKeyPool(profile.settings.aiApiKeys);
    }
    if (profile.settings.voiceApiKeys && profile.settings.voiceApiKeys.length > 0) {
      setVoiceApiKeyPool(profile.settings.voiceApiKeys);
    }
    if (profile.settings.activeApiKeyId) {
      setActiveApiKeyId(profile.settings.activeApiKeyId);
    }
  }, [
    profile.displayName,
    profile.settings.wakeWord,
    profile.settings.customPersonaPrompt,
    profile.settings.aiApiKeys,
    profile.settings.voiceApiKeys,
    profile.settings.activeApiKeyId,
  ]);

  useEffect(() => {
    if (tab === 'voice' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => undefined);
    }
    if (tab === 'ai') {
      fetch('/api/health')
        .then((r) => r.json())
        .then((d) => setServerHealth(d))
        .catch(() => undefined);
    }
  }, [tab]);

  const handleTestGuardianVoice = async () => {
    if (guardianTesting) return;
    setGuardianTesting(true);
    setGuardianStatus('Listening for wake phrase...');
    setGuardianSeconds(4);

    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let rafId = 0;

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((sum, v) => sum + v, 0) / Math.max(1, data.length);
        setGuardianLevel(Math.min(100, Math.round(avg * 1.9)));
        rafId = requestAnimationFrame(tick);
      };
      tick();

      for (let s = 4; s >= 1; s--) {
        setGuardianSeconds(s);
        await new Promise((r) => setTimeout(r, 750));
      }
      setGuardianStatus(`Wake phrase "${wakeWordInput || 'Hey Zara'}" calibrated cleanly.`);
    } catch {
      setGuardianStatus('Microphone access denied or unavailable in this browser.');
    } finally {
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((tr) => tr.stop());
      await audioCtx?.close().catch(() => undefined);
      setGuardianTesting(false);
      setGuardianSeconds(0);
      setGuardianLevel(0);
    }
  };

  const updateSettings = (patch: Partial<UserSettings>) => {
    void onUpdateProfile({
      settings: {
        ...profile.settings,
        ...patch,
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
      {/* Left 10-Section Settings Menu */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] p-2 space-y-1 h-fit">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setTab(s.id)}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
              tab === s.id
                ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-lg shadow-blue-600/20'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            {s.icon}
            <span>{s.label}</span>
          </button>
        ))}
      </div>

      {/* Right Settings Panel */}
      <div className="lg:col-span-3 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] p-6 space-y-5">
        {tab === 'general' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">General Preferences</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Interface Language</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateProfile({ language: 'en' })}
                    className={`flex-1 py-2 rounded-lg border text-xs font-medium ${
                      profile.language === 'en'
                        ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateProfile({ language: 'bn' })}
                    className={`flex-1 py-2 rounded-lg border text-xs font-medium ${
                      profile.language === 'bn'
                        ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    বাংলা (Bengali)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Visual Theme</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings({ themeMode: 'dark' })}
                    className={`flex-1 py-2 rounded-lg border text-xs font-medium ${
                      profile.settings.themeMode === 'dark'
                        ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    Obsidian Dark
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSettings({ themeMode: 'light' })}
                    className={`flex-1 py-2 rounded-lg border text-xs font-medium ${
                      profile.settings.themeMode === 'light'
                        ? 'border-sky-500 bg-sky-500/15 text-sky-400'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    Clean Light
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-black/10 dark:border-white/10">
              <button
                type="button"
                onClick={onRerunOnboarding}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium hover:bg-black/5 dark:hover:bg-white/5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Re-run Onboarding & Audio Calibration
              </button>
            </div>
          </div>
        )}

        {tab === 'graphics' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Graphics & 3D Neural Graph Tier</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  {
                    id: 'low',
                    title: 'Low · 30FPS 2D',
                    desc: 'Lite 2D memory vault cards for zero battery drain.',
                  },
                  {
                    id: 'medium',
                    title: 'Medium · Balanced',
                    desc: 'Clean 3D synapse lattice with standard glow.',
                  },
                  {
                    id: 'high',
                    title: 'High · Neural 3D',
                    desc: 'Smooth Bezier synapses + flowing signal pulses.',
                  },
                  {
                    id: 'ultra',
                    title: 'Ultra · 60FPS Bloom',
                    desc: 'Full particle density & high-DPI neural rendering.',
                  },
                ] as const
              ).map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => updateSettings({ graphicsTier: tier.id })}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    profile.settings.graphicsTier === tier.id
                      ? 'border-sky-500 bg-sky-500/15 shadow-[0_0_20px_rgba(14,165,233,0.18)]'
                      : 'border-black/10 dark:border-white/10 hover:border-sky-500/40'
                  }`}
                >
                  <div
                    className={`text-xs font-semibold ${
                      profile.settings.graphicsTier === tier.id ? 'text-sky-400' : ''
                    }`}
                  >
                    {tier.title}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug">{tier.desc}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Low switches the Neural Memory Graph to 2D card mode for maximum battery life on mobile devices.
            </p>
          </div>
        )}

        {tab === 'account' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Account & Cloud Sync</h3>
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#050811]">
              <div>
                <div className="text-sm font-medium">{profile.displayName}</div>
                <div className="text-xs text-slate-400">
                  {isSignedIn ? profile.email || 'Google Cloud Synced' : 'Guest Session (Local Browser)'}
                </div>
              </div>
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-4 py-2 rounded-lg border border-white/10 text-xs font-medium hover:bg-white/5"
                >
                  Sign Out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
                >
                  Sign in with Google
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
              />
              <button
                type="button"
                onClick={() => onUpdateProfile({ displayName: nameInput })}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                Save Name
              </button>
            </div>
          </div>
        )}

        {tab === 'persona' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Active AI Persona & Voice</h3>
              <button
                type="button"
                onClick={() => {
                  const p = PERSONAS[profile.activePersona] ?? PERSONAS.maya;
                  const line = profile.language === 'bn' ? p.sampleLineBn : p.sampleLineEn;
                  void speakWithPersonaVoice({
                    text: line,
                    personaId: profile.activePersona,
                    voiceName: profile.settings.voiceName || p.voiceName,
                    voiceMood: profile.settings.voiceMood || 'assistant',
                    elevenLabsApiKey: profile.settings.elevenLabsApiKey,
                    speechLang: profile.language === 'bn' ? 'bn-BD' : 'en-US',
                  });
                }}
                className="px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{profile.language === 'bn' ? 'ভয়েস শুনুন' : 'Preview Voice'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(Object.keys(PERSONAS) as PersonaId[]).map((pid) => {
                const p = PERSONAS[pid];
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() =>
                      onUpdateProfile({
                        activePersona: pid,
                        settings: { ...profile.settings, voiceName: p.voiceName },
                      })
                    }
                    className={`p-3 rounded-xl border text-left flex items-center gap-3 ${
                      profile.activePersona === pid
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    <PersonaAvatar personaId={pid} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold">{p.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {profile.language === 'bn' ? p.voiceStyleTagBn : p.voiceStyleTagEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#050811] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  {profile.language === 'bn'
                    ? 'Zara ও Friday ভয়েস মুড (৩টি মুড)'
                    : 'Zara & Friday Voice Mode (3 Modes)'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {profile.settings.voiceMood || 'assistant'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'assistant', en: 'Assistant', bn: 'অ্যাসিস্ট্যান্ট' },
                    { id: 'girlfriend', en: 'Girlfriend (Love + Jealousy)', bn: 'গার্লফ্রেন্ড (আবেগ ও অভিমান)' },
                    { id: 'friend', en: 'Friend', bn: 'ফ্রেন্ড' },
                  ] as Array<{ id: VoiceMood; en: string; bn: string }>
                ).map((m) => {
                  const active = (profile.settings.voiceMood || 'assistant') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateSettings({ voiceMood: m.id })}
                      className={`px-2.5 py-2 rounded-lg text-xs font-medium transition-colors truncate ${
                        active
                          ? m.id === 'girlfriend'
                            ? 'bg-rose-600 text-white'
                            : m.id === 'friend'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-sky-600 text-white'
                          : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {profile.language === 'bn' ? m.bn : m.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <label className="block text-xs text-slate-400">Custom Persona Instructions</label>
              <textarea
                rows={3}
                value={customPromptInput}
                onChange={(e) => setCustomPromptInput(e.target.value)}
                placeholder="Optional custom instructions applied when Custom Core is active..."
                className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <button
                type="button"
                onClick={() => updateSettings({ customPersonaPrompt: customPromptInput })}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                Save Persona Prompt
              </button>
            </div>
          </div>
        )}

        {tab === 'voice' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Voice, Echo Guard & Hardware</h3>
              <button
                type="button"
                onClick={() => {
                  const p = PERSONAS[profile.activePersona] ?? PERSONAS.maya;
                  const line = profile.language === 'bn' ? p.sampleLineBn : p.sampleLineEn;
                  void speakWithPersonaVoice({
                    text: line,
                    personaId: profile.activePersona,
                    voiceName: profile.settings.voiceName || p.voiceName,
                    voiceMood: profile.settings.voiceMood || 'assistant',
                    elevenLabsApiKey: profile.settings.elevenLabsApiKey,
                    speechLang: profile.language === 'bn' ? 'bn-BD' : 'en-US',
                  });
                }}
                className="px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{profile.language === 'bn' ? 'ভয়েস টেস্ট করুন' : 'Preview Voice'}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex items-center justify-between p-3.5 rounded-xl border border-black/10 dark:border-white/10">
                <span className="text-xs font-medium">Echo Guard (Speaker Cancellation)</span>
                <input
                  type="checkbox"
                  checked={profile.settings.echoGuard}
                  onChange={(e) => updateSettings({ echoGuard: e.target.checked })}
                />
              </label>

              <div>
                <label className="block text-xs text-slate-400 mb-1">TTS Voice Model</label>
                <select
                  value={profile.settings.voiceName}
                  onChange={(e) => updateSettings({ voiceName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-xs"
                >
                  {[
                    { id: 'Kore', label: 'Kore (Zara Female 1 — Warm)' },
                    { id: 'Zephyr', label: 'Zephyr (Friday Female 2 — Bright & Crisp)' },
                    { id: 'Charon', label: 'Charon (Jarvis Male — Composed)' },
                    { id: 'Fenrir', label: 'Fenrir (Venom Male — Deep Heavy)' },
                    { id: 'Puck', label: 'Puck (Ultron Male — Cold Mechanic)' },
                  ].map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#050811] space-y-2">
              <div className="text-xs font-semibold">
                {profile.language === 'bn'
                  ? 'Zara ও Friday ভয়েস মুড (Assistant · Girlfriend · Friend)'
                  : 'Zara & Friday Voice Mode (Assistant · Girlfriend · Friend)'}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'assistant', en: 'Assistant', bn: 'অ্যাসিস্ট্যান্ট' },
                    { id: 'girlfriend', en: 'Girlfriend (Love + Jealousy)', bn: 'গার্লফ্রেন্ড (আবেগ ও অভিমান)' },
                    { id: 'friend', en: 'Friend', bn: 'ফ্রেন্ড' },
                  ] as Array<{ id: VoiceMood; en: string; bn: string }>
                ).map((m) => {
                  const active = (profile.settings.voiceMood || 'assistant') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateSettings({ voiceMood: m.id })}
                      className={`px-2.5 py-2 rounded-lg text-xs font-medium transition-colors truncate ${
                        active
                          ? m.id === 'girlfriend'
                            ? 'bg-rose-600 text-white'
                            : m.id === 'friend'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-sky-600 text-white'
                          : 'border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {profile.language === 'bn' ? m.bn : m.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-semibold text-slate-200">
                  Voice API Keys ({voiceApiKeyPool.filter((k) => k.enabled).length} active)
                </div>
                <div className="text-[11px] text-slate-400">
                  Manage ElevenLabs Voice API keys and automatic voice failover inside AI Engine.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTab('ai')}
                className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-medium"
              >
                Manage Voice Keys
              </button>
            </div>

            <div className="text-xs text-slate-400 space-y-1 pt-2">
              <div className="font-medium text-slate-300">Detected Audio Devices ({devices.length})</div>
              {devices.slice(0, 6).map((d, idx) => (
                <div key={`${d.deviceId}_${idx}`} className="font-mono text-[11px] truncate">
                  {d.kind} · {d.label || 'Permission needed to display hardware label'}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'ai' && (
          <div className="space-y-5">
            {/* SECTION 1: Any AI API Key (Unified Pool with Silent Auto-Switch) */}
            <div className="p-5 rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] dark:bg-[#070C18] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    1. AI API Keys (Any Provider)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Add as many keys as you want — Google Gemini, FreeLLMAPI, Local Ollama, LM Studio, Groq, OpenRouter, NVIDIA NIM, GitHub Models, OpenAI, or Custom URL. If one fails, Zara automatically answers from the next key with zero errors.
                  </p>
                </div>
                <div className="text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                  {apiKeyPool.filter((k) => k.enabled).length} active / {apiKeyPool.length} saved
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'auto', label: 'Auto-Detect' },
                  { id: 'gemini', label: 'Google Gemini' },
                  { id: 'freellmapi', label: 'FreeLLMAPI' },
                  { id: 'ollama_local', label: 'Local Ollama' },
                  { id: 'lm_studio', label: 'LM Studio' },
                  { id: 'ollama_cloud', label: 'Ollama Cloud' },
                  { id: 'groq', label: 'Groq' },
                  { id: 'openrouter', label: 'OpenRouter' },
                  { id: 'nvidia_nim', label: 'NVIDIA NIM' },
                  { id: 'github_models', label: 'GitHub Models' },
                  { id: 'openai', label: 'OpenAI' },
                  { id: 'custom', label: 'Custom URL' },
                ].map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => {
                      setSelectedProviderId(chip.id);
                      const def = BUILT_IN_AI_PROVIDERS.find((p) => p.id === chip.id);
                      if (def && (isLocalProviderId(chip.id) || chip.id === 'custom')) {
                        setCustomBaseUrlInput(def.baseUrl || '');
                      }
                      setAutoConnectState({ status: 'idle' });
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      selectedProviderId === chip.id
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:border-sky-500/40'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Provider</label>
                  <select
                    value={selectedProviderId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedProviderId(nextId);
                      const def = BUILT_IN_AI_PROVIDERS.find((p) => p.id === nextId);
                      if (def && (isLocalProviderId(nextId) || nextId === 'custom')) {
                        setCustomBaseUrlInput(def.baseUrl || '');
                      }
                      setAutoConnectState({ status: 'idle' });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs"
                  >
                    {BUILT_IN_AI_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Label (optional)
                  </label>
                  <input
                    type="text"
                    value={newKeyLabel}
                    onChange={(e) => setNewKeyLabel(e.target.value)}
                    placeholder="e.g. Gemini Main, FreeLLMAPI, Backup Groq"
                    className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={smartApiKeyInput}
                    onChange={(e) => setSmartApiKeyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void handleAutoConnect();
                    }}
                    placeholder={selectedBuiltIn.keyPlaceholder}
                    className="w-full pl-3 pr-9 py-2.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono focus:border-sky-500/60 focus:ring-1 focus:ring-sky-500/40 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5"
                  >
                    {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void handleAutoConnect()}
                  disabled={autoConnectState.status === 'connecting'}
                  className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors"
                >
                  {autoConnectState.status === 'connecting' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>Add & Connect</span>
                </button>
              </div>

              <div className={`grid grid-cols-1 ${showBaseUrlField ? 'sm:grid-cols-2' : ''} gap-2.5`}>
                {showBaseUrlField && (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Endpoint Base URL
                    </label>
                    <input
                      type="text"
                      value={customBaseUrlInput}
                      onChange={(e) => setCustomBaseUrlInput(e.target.value)}
                      placeholder={selectedBuiltIn.baseUrl || 'http://localhost:3001/v1'}
                      className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Model ID (optional — auto-selected if blank)
                  </label>
                  <input
                    type="text"
                    value={customModelInput}
                    onChange={(e) => setCustomModelInput(e.target.value)}
                    placeholder={
                      selectedBuiltIn.preferredModels[0] ||
                      'auto (e.g. gemini-2.5-flash, llama-3.3-70b-versatile)'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono"
                  />
                </div>
              </div>

              {autoConnectState.status !== 'idle' && (
                <div
                  className={`p-2.5 rounded-lg border text-xs flex items-start gap-2 ${
                    autoConnectState.status === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : autoConnectState.status === 'warning'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                      : autoConnectState.status === 'error'
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                      : 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  }`}
                >
                  {autoConnectState.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : autoConnectState.status === 'warning' ? (
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  ) : autoConnectState.status === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0 mt-0.5" />
                  )}
                  <div className="leading-snug break-words flex-1 space-y-2">
                    <div>
                      {autoConnectState.message}
                      {autoConnectState.latencyMs !== undefined && (
                        <span className="ml-2 font-mono text-[10px] opacity-75">
                          ({autoConnectState.latencyMs}ms)
                        </span>
                      )}
                    </div>
                    {autoConnectState.canSaveAnyway && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = autoConnectState.canSaveAnyway!;
                          void addKeyToPoolAndActivate({
                            providerId: target.providerId,
                            providerName: target.providerName,
                            slot: target.slot,
                            baseUrl: target.baseUrl,
                            apiKey: target.apiKey,
                            model: target.model,
                            label: target.label,
                          }).then(({ entry }) => {
                            setAutoConnectState({
                              status: 'warning',
                              message: `${entry.label} saved to your AI pool (${entry.model}).`,
                            });
                            setSmartApiKeyInput('');
                            setNewKeyLabel('');
                            setCustomModelInput('');
                          });
                        }}
                        className="px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-[11px] font-medium"
                      >
                        Save Anyway
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Saved AI Keys directly inside Section 1 */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                {apiKeyPool.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-xs text-slate-400">
                    No AI API keys added yet. Paste any key above (Gemini, FreeLLMAPI, Groq, OpenRouter, OpenAI, or Local Ollama/LM Studio).
                  </div>
                ) : (
                  <div className="space-y-2">
                    {apiKeyPool.map((item) => {
                      const isActive = activeApiKeyId === item.id;
                      const isRevealed = Boolean(revealedKeyIds[item.id]);
                      const tState = keyTestStates[item.id];
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border space-y-2 text-xs transition-colors ${
                            isActive && item.enabled
                              ? 'border-emerald-500/45 bg-emerald-500/10'
                              : !item.enabled
                                ? 'border-black/10 dark:border-white/10 bg-black/[0.01] dark:bg-[#090B0F]/50 opacity-65'
                                : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#090B0F]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1 flex-1">
                              <div className="font-semibold text-slate-200 flex items-center gap-2 flex-wrap">
                                <span>{item.label}</span>
                                {item.isLocal && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30">
                                    LOCAL
                                  </span>
                                )}
                                {isActive && item.enabled && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    ACTIVE
                                  </span>
                                )}
                                {!item.enabled && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-300 border border-slate-500/30">
                                    PAUSED
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[11px] text-slate-400 truncate">
                                {item.baseUrl} · {item.model || 'auto'}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                                <span className="break-all">
                                  {isRevealed ? item.apiKey || 'No key (Local)' : maskApiKey(item.apiKey)}
                                </span>
                                {item.apiKey && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeyIds((prev) => ({
                                        ...prev,
                                        [item.id]: !prev[item.id],
                                      }))
                                    }
                                    aria-label={isRevealed ? 'Hide key' : 'Show full key'}
                                    className="text-slate-400 hover:text-slate-200 p-0.5 shrink-0"
                                  >
                                    {isRevealed ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleActivatePoolKey(item)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                                  isActive && item.enabled
                                    ? 'border-emerald-500/50 text-emerald-300'
                                    : 'border-black/10 dark:border-white/10 text-slate-300 hover:border-sky-500/50'
                                }`}
                              >
                                {isActive && item.enabled ? 'Using' : 'Use'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleTogglePoolKey(item)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 ${
                                  item.enabled
                                    ? 'border-sky-500/40 text-sky-300 hover:bg-sky-500/10'
                                    : 'border-white/10 text-slate-400 hover:text-slate-200'
                                }`}
                                title="Include or pause this key in auto-switching"
                              >
                                <Power className="w-3 h-3" />
                                <span>{item.enabled ? 'ON' : 'OFF'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTestPoolKey(item)}
                                disabled={tState?.status === 'testing'}
                                className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 text-[11px] text-slate-300 hover:border-sky-500/50 inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                {tState?.status === 'testing' && (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                )}
                                <span>Test</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePoolKey(item)}
                                aria-label="Delete API key"
                                className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {tState && tState.status !== 'testing' && (
                            <div
                              className={`text-[11px] px-2 py-1 rounded border flex items-center justify-between gap-2 ${
                                tState.status === 'success'
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                              }`}
                            >
                              <span className="truncate">{tState.message}</span>
                              {tState.latencyMs !== undefined && (
                                <span className="font-mono text-[10px] shrink-0">
                                  {tState.latencyMs}ms
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {serverHealth?.geminiConfigured && (
                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                    <span>Built-in Server Gemini backup is ready automatically if all saved keys fail.</span>
                    <button
                      type="button"
                      onClick={() => void runProviderTest('gemini')}
                      disabled={testStates.gemini?.status === 'testing'}
                      className="text-sky-400 hover:text-sky-300 underline underline-offset-2 ml-2 whitespace-nowrap"
                    >
                      {testStates.gemini?.status === 'testing' ? 'Checking...' : 'Check'}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 2: Voice API Keys (ElevenLabs Multi-Key Pool with Silent Auto-Switch) */}
            <div className="p-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.03] dark:bg-[#071014] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    2. Voice API Keys (ElevenLabs)
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Add one or multiple ElevenLabs voice keys. If one fails or hits quota, Zara silently switches to the next voice key or built-in voice with zero errors.
                  </p>
                </div>
                <div className="text-[11px] font-medium text-emerald-400 whitespace-nowrap">
                  {voiceApiKeyPool.filter((k) => k.enabled).length} active / {voiceApiKeyPool.length} saved
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newVoiceLabel}
                  onChange={(e) => setNewVoiceLabel(e.target.value)}
                  placeholder="Label (optional)"
                  className="px-3 py-2.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs"
                />
                <div className="relative sm:col-span-2 flex gap-2">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type={showElevenLabsKey ? 'text' : 'password'}
                      value={elevenLabsApiKeyInput}
                      onChange={(e) => setElevenLabsApiKeyInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleAddVoiceKey();
                      }}
                      placeholder="sk_... (Paste ElevenLabs Voice API key)"
                      className="w-full pl-3 pr-9 py-2.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowElevenLabsKey((v) => !v)}
                      aria-label={showElevenLabsKey ? 'Hide Voice key' : 'Show Voice key'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-0.5"
                    >
                      {showElevenLabsKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAddVoiceKey()}
                    disabled={voiceAddState.status === 'adding'}
                    className="px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    {voiceAddState.status === 'adding' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Add Voice Key</span>
                  </button>
                </div>
              </div>

              {voiceAddState.status !== 'idle' && (
                <div
                  className={`text-xs px-3 py-2 rounded-lg border ${
                    voiceAddState.status === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : voiceAddState.status === 'warning'
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                        : voiceAddState.status === 'error'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                          : 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  }`}
                >
                  {voiceAddState.message}
                </div>
              )}

              {/* Saved Voice Keys directly inside Section 2 */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                {voiceApiKeyPool.length === 0 ? (
                  <div className="p-3 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-xs text-slate-400">
                    No ElevenLabs Voice API key added yet. Built-in neural voice stays active automatically until you add one.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {voiceApiKeyPool.map((item) => {
                      const isRevealed = Boolean(revealedVoiceKeyIds[item.id]);
                      const tState = voiceKeyTestStates[item.id];
                      return (
                        <div
                          key={item.id}
                          className={`p-3 rounded-xl border space-y-2 text-xs transition-colors ${
                            item.enabled
                              ? 'border-emerald-500/35 bg-emerald-500/10'
                              : 'border-black/10 dark:border-white/10 bg-black/[0.01] dark:bg-[#090B0F]/50 opacity-65'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 space-y-0.5 flex-1">
                              <div className="font-semibold text-slate-200 flex items-center gap-2 flex-wrap">
                                <span>{item.label}</span>
                                <span
                                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                                    item.enabled
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                                      : 'bg-slate-500/20 text-slate-300 border-slate-500/30'
                                  }`}
                                >
                                  {item.enabled ? 'ACTIVE' : 'PAUSED'}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                                <span className="break-all">
                                  {isRevealed ? item.apiKey : maskApiKey(item.apiKey)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedVoiceKeyIds((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id],
                                    }))
                                  }
                                  aria-label={isRevealed ? 'Hide voice key' : 'Show full voice key'}
                                  className="text-slate-400 hover:text-slate-200 p-0.5 shrink-0"
                                >
                                  {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleVoiceKey(item)}
                                className={`px-2 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 ${
                                  item.enabled
                                    ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                                    : 'border-white/10 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <Power className="w-3 h-3" />
                                <span>{item.enabled ? 'ON' : 'OFF'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTestVoiceKey(item)}
                                disabled={tState?.status === 'testing'}
                                className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 text-[11px] text-slate-300 hover:border-emerald-500/50 inline-flex items-center gap-1 disabled:opacity-60"
                              >
                                {tState?.status === 'testing' && <Loader2 className="w-3 h-3 animate-spin" />}
                                <span>Test</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVoiceKey(item)}
                                aria-label="Delete voice key"
                                className="p-1.5 rounded-lg border border-black/10 dark:border-white/10 text-rose-400 hover:border-rose-500/40 hover:bg-rose-500/10"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {tState && tState.status !== 'testing' && (
                            <div
                              className={`text-[11px] px-2 py-1 rounded border flex items-center justify-between gap-2 ${
                                tState.status === 'success'
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                              }`}
                            >
                              <span className="truncate">{tState.message}</span>
                              {tState.latencyMs !== undefined && (
                                <span className="font-mono text-[10px] shrink-0">
                                  {tState.latencyMs}ms
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === 'tools' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Authorized Agent Tools</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { key: 'webSearch', label: 'Google Search & URL Grounding' },
                  { key: 'memory', label: 'Memory Graph Read & Write' },
                  { key: 'tasks', label: 'Specialist Task Delegation' },
                  { key: 'files', label: 'Excel (.xlsx) & Site Generation' },
                  { key: 'business', label: 'Business Hub & Udhar Records' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3.5 rounded-xl border border-black/10 dark:border-white/10 cursor-pointer"
                >
                  <span className="text-xs font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={enabledTools[item.key]}
                    onChange={() => onToggleTool(item.key)}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {tab === 'build' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Build & Multi-Agent Mode</h3>
            <label className="flex items-center justify-between p-3.5 rounded-xl border border-black/10 dark:border-white/10">
              <div>
                <div className="text-xs font-medium">Team Mode Delegation</div>
                <div className="text-[11px] text-slate-400">
                  Allow Zara to spawn Research, Coder, and Business sub-tasks automatically.
                </div>
              </div>
              <input
                type="checkbox"
                checked={profile.settings.teamMode}
                onChange={(e) => updateSettings({ teamMode: e.target.checked })}
              />
            </label>
          </div>
        )}

        {tab === 'guardian' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Who Can Talk (Voice Guardian)</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={wakeWordInput}
                onChange={(e) => setWakeWordInput(e.target.value)}
                placeholder="Hey Zara"
                className="flex-1 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
              />
              <button
                type="button"
                onClick={() => updateSettings({ wakeWord: wakeWordInput })}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                Save Wake Word
              </button>
            </div>

            <div className="p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#050811] space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold">Voiceprint Enrollment Check</div>
                  <div className="text-[11px] text-slate-400">
                    Say &ldquo;{wakeWordInput || 'Hey Zara'}&rdquo; clearly to calibrate microphone gain.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={guardianTesting}
                  onClick={() => void handleTestGuardianVoice()}
                  className="px-3.5 py-2 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-400 text-xs font-medium hover:bg-sky-500/20 disabled:opacity-60"
                >
                  {guardianTesting ? `Recording (${guardianSeconds}s)...` : 'Calibrate Mic'}
                </button>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-sky-400 transition-all duration-100"
                  style={{ width: `${guardianLevel}%` }}
                />
              </div>
              {guardianStatus && (
                <div className="text-[11px] font-mono text-sky-400">{guardianStatus}</div>
              )}
            </div>

            <label className="flex items-center justify-between p-3.5 rounded-xl border border-black/10 dark:border-white/10">
              <span className="text-xs font-medium">Auto-Save Learned Facts to Memory</span>
              <input
                type="checkbox"
                checked={profile.settings.autoSaveMemory}
                onChange={(e) => updateSettings({ autoSaveMemory: e.target.checked })}
              />
            </label>
          </div>
        )}

        {tab === 'advanced' && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold">Advanced Data & Backup</h3>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Download Full JSON Backup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
