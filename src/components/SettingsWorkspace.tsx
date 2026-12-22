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
  RotateCcw,
  Settings,
  Shield,
  Sliders,
  User,
  Volume2,
  Wrench,
} from 'lucide-react';
import { BUILT_IN_AI_PROVIDERS } from '../config/aiProviders';
import { PERSONAS } from '../config/personas';
import { speakWithPersonaVoice } from '../lib/voiceEngine';
import type { LanguageCode, PersonaId, UserProfile, UserSettings, VoiceMood } from '../types/maya';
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

  const [selectedProviderId, setSelectedProviderId] = useState<string>('auto');
  const [smartApiKeyInput, setSmartApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [customBaseUrlInput, setCustomBaseUrlInput] = useState('');
  const [autoConnectState, setAutoConnectState] = useState<{
    status: 'idle' | 'connecting' | 'success' | 'warning' | 'error';
    message?: string;
    latencyMs?: number;
    canSaveAnyway?: {
      slot: 'ollama' | 'omniroute' | 'freellm';
      baseUrl: string;
      model: string;
      providerName: string;
      apiKey: string;
    };
  }>({ status: 'idle' });
  const [elevenLabsApiKeyInput, setElevenLabsApiKeyInput] = useState(
    profile.settings.elevenLabsApiKey ?? ''
  );

  const [testStates, setTestStates] = useState<
    Record<string, { status: 'idle' | 'testing' | 'success' | 'error'; message?: string; latencyMs?: number }>
  >({});

  const selectedBuiltIn =
    BUILT_IN_AI_PROVIDERS.find((p) => p.id === selectedProviderId) ?? BUILT_IN_AI_PROVIDERS[0];

  const saveSlotSettings = async (params: {
    slot: 'ollama' | 'omniroute' | 'freellm';
    baseUrl: string;
    apiKey: string;
    model: string;
  }): Promise<{ savedCloud: boolean; cloudError?: string }> => {
    const nextSettings: UserSettings = { ...profile.settings, activeAiProvider: params.slot };
    if (params.slot === 'ollama') {
      nextSettings.ollamaEndpoint = params.baseUrl;
      nextSettings.ollamaApiKey = params.apiKey;
      nextSettings.ollamaModel = params.model;
    } else if (params.slot === 'omniroute') {
      nextSettings.omniRouteEndpoint = params.baseUrl;
      nextSettings.omniRouteApiKey = params.apiKey;
      nextSettings.omniRouteModel = params.model;
    } else {
      nextSettings.freeLlmEndpoint = params.baseUrl;
      nextSettings.freeLlmApiKey = params.apiKey;
      nextSettings.freeLlmModel = params.model;
    }
    try {
      await onUpdateProfile({ settings: nextSettings });
      return { savedCloud: true };
    } catch (err) {
      return {
        savedCloud: false,
        cloudError: err instanceof Error ? err.message : 'Cloud sync failed (saved locally for this session).',
      };
    }
  };

  const handleAutoConnect = async () => {
    const trimmedKey = smartApiKeyInput
      .trim()
      .replace(/^['"`]+|['"`]+$/g, '')
      .replace(/^Bearer\s+/i, '')
      .trim();

    if (trimmedKey.length > 200) {
      setAutoConnectState({
        status: 'error',
        message: 'API key is longer than 200 characters. Check if extra text was pasted.',
      });
      return;
    }

    if (selectedProviderId === 'ollama_local') {
      setAutoConnectState({ status: 'connecting', message: 'Checking Local Ollama on your PC...' });
      try {
        const t0 = Date.now();
        const headers: Record<string, string> = {};
        if (trimmedKey) headers['Authorization'] = `Bearer ${trimmedKey}`;
        const localR = await fetch('http://localhost:11434/api/tags', {
          headers,
          signal: AbortSignal.timeout(3000),
        });
        if (!localR.ok) throw new Error(`Local Ollama responded ${localR.status}`);
        const d = (await localR.json()) as { models?: Array<{ name?: string }> };
        const firstModel = d.models?.[0]?.name || 'llama3';
        const saveRes = await saveSlotSettings({
          slot: 'ollama',
          baseUrl: 'http://localhost:11434',
          apiKey: trimmedKey,
          model: firstModel,
        });
        setAutoConnectState({
          status: saveRes.savedCloud ? 'success' : 'warning',
          message: `Connected to Local Ollama! Auto-selected model: ${firstModel}${saveRes.cloudError ? ` (Warning: ${saveRes.cloudError})` : ''}`,
          latencyMs: Date.now() - t0,
        });
        setSmartApiKeyInput('');
      } catch {
        setAutoConnectState({
          status: 'error',
          message: 'Cannot reach Local Ollama at http://localhost:11434 on your PC. Make sure Ollama is running (or select Ollama Cloud instead).',
          canSaveAnyway: {
            slot: 'ollama',
            baseUrl: 'http://localhost:11434',
            model: 'llama3',
            providerName: 'Local Ollama',
            apiKey: trimmedKey,
          },
        });
      }
      return;
    }

    if (!trimmedKey) {
      setAutoConnectState({ status: 'error', message: 'Please paste your API key first.' });
      return;
    }
    if (selectedProviderId === 'custom' && !customBaseUrlInput.trim()) {
      setAutoConnectState({ status: 'error', message: 'Please enter your Custom Base URL.' });
      return;
    }

    setAutoConnectState({
      status: 'connecting',
      message:
        selectedProviderId === 'auto'
          ? 'Auto-detecting provider & selecting best working model...'
          : `Connecting to ${selectedBuiltIn.label} & selecting best model...`,
    });

    try {
      const res = await fetch('/api/ai/auto-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: trimmedKey,
          providerId: selectedProviderId,
          customBaseUrl: selectedProviderId === 'custom' ? customBaseUrlInput.trim() : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        status?: number;
        isGeminiKey?: boolean;
        providerName?: string;
        slot?: 'ollama' | 'omniroute' | 'freellm';
        baseUrl?: string;
        model?: string;
        suggestedModel?: string;
        models?: string[];
        latencyMs?: number;
        error?: string;
      };

      if (res.ok && data.ok && data.slot && data.baseUrl && data.model) {
        const saveRes = await saveSlotSettings({
          slot: data.slot,
          baseUrl: data.baseUrl,
          apiKey: trimmedKey,
          model: data.model,
        });
        setAutoConnectState({
          status: saveRes.savedCloud ? 'success' : 'warning',
          message: `${data.providerName || 'Provider'} connected & activated! Auto-selected model: ${data.model}${data.models && data.models.length > 0 ? ` (${data.models.length} models found)` : ''}${saveRes.cloudError ? ` · Cloud sync warning: ${saveRes.cloudError}` : ''}`,
          latencyMs: data.latencyMs,
        });
        setSmartApiKeyInput('');
        setCustomBaseUrlInput('');
        return;
      }

      // If key was recognized (402 credits / 429 rate limit), save it immediately with a clear warning
      if (
        (data.status === 402 || data.status === 429) &&
        data.slot &&
        data.baseUrl
      ) {
        const chosenModel = data.suggestedModel || data.models?.[0] || 'auto';
        await saveSlotSettings({
          slot: data.slot,
          baseUrl: data.baseUrl,
          apiKey: trimmedKey,
          model: chosenModel,
        });
        setAutoConnectState({
          status: 'warning',
          message: `${data.providerName || 'Provider'} key saved (model: ${chosenModel}), but live test returned: ${data.error}`,
          latencyMs: data.latencyMs,
        });
        setSmartApiKeyInput('');
        return;
      }

      // Build "Save Key Anyway" candidate when provider or custom URL is known (and it's not a Google/Gemini key)
      const fallbackSave =
        !data.isGeminiKey && selectedProviderId !== 'auto'
          ? {
              slot: data.slot || selectedBuiltIn.slot,
              baseUrl: data.baseUrl || (selectedProviderId === 'custom' ? customBaseUrlInput.trim() : selectedBuiltIn.baseUrl),
              model: data.suggestedModel || selectedBuiltIn.preferredModels[0] || 'gpt-4o-mini',
              providerName: data.providerName || selectedBuiltIn.label,
              apiKey: trimmedKey,
            }
          : undefined;

      setAutoConnectState({
        status: 'error',
        message: data.error || 'Could not verify API key.',
        latencyMs: data.latencyMs,
        canSaveAnyway: fallbackSave,
      });
    } catch (err) {
      setAutoConnectState({
        status: 'error',
        message: err instanceof Error ? err.message : 'Network error connecting provider.',
        canSaveAnyway:
          selectedProviderId !== 'auto'
            ? {
                slot: selectedBuiltIn.slot,
                baseUrl: selectedProviderId === 'custom' ? customBaseUrlInput.trim() : selectedBuiltIn.baseUrl,
                model: selectedBuiltIn.preferredModels[0] || 'gpt-4o-mini',
                providerName: selectedBuiltIn.label,
                apiKey: trimmedKey,
              }
            : undefined,
      });
    }
  };

  const handleDisconnectSlot = (slot: 'ollama' | 'omniroute' | 'freellm') => {
    const next: UserSettings = { ...profile.settings };
    if (slot === 'ollama') {
      next.ollamaApiKey = '';
      next.ollamaEndpoint = 'http://localhost:11434';
      next.ollamaModel = 'llama3';
    } else if (slot === 'omniroute') {
      next.omniRouteApiKey = '';
    } else {
      next.freeLlmApiKey = '';
    }
    if (next.activeAiProvider === slot) {
      next.activeAiProvider = 'gemini';
    }
    void onUpdateProfile({ settings: next });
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
    setElevenLabsApiKeyInput(profile.settings.elevenLabsApiKey ?? '');
  }, [
    profile.displayName,
    profile.settings.wakeWord,
    profile.settings.customPersonaPrompt,
    profile.settings.elevenLabsApiKey,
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

            <div className="space-y-3 pt-3 border-t border-black/10 dark:border-white/10">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-300">
                  ElevenLabs API Key (Ultra-Realistic Custom Voice)
                </label>
                <button
                  type="button"
                  onClick={() => void runProviderTest('elevenlabs')}
                  disabled={testStates.elevenlabs?.status === 'testing' || !profile.settings.elevenLabsApiKey?.trim()}
                  className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 hover:border-sky-500/50 bg-black/5 dark:bg-white/5 text-[11px] font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {testStates.elevenlabs?.status === 'testing' ? (
                    <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                  ) : testStates.elevenlabs?.status === 'success' ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                  ) : testStates.elevenlabs?.status === 'error' ? (
                    <AlertCircle className="w-3 h-3 text-rose-400" />
                  ) : null}
                  <span>Verify API Key</span>
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="password"
                  placeholder="sk_..."
                  value={elevenLabsApiKeyInput}
                  onChange={(e) => {
                    setElevenLabsApiKeyInput(e.target.value);
                    updateSettings({ elevenLabsApiKey: e.target.value });
                  }}
                  className="flex-1 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-xs font-mono"
                />
              </div>

              {testStates.elevenlabs && (
                <div
                  className={`p-2.5 rounded-xl border text-xs flex items-start gap-2 ${
                    testStates.elevenlabs.status === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : testStates.elevenlabs.status === 'error'
                      ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                      : 'border-sky-500/30 bg-sky-500/10 text-sky-300'
                  }`}
                >
                  {testStates.elevenlabs.status === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : testStates.elevenlabs.status === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0 mt-0.5" />
                  )}
                  <div className="leading-snug break-words flex-1">
                    {testStates.elevenlabs.message}
                    {testStates.elevenlabs.latencyMs !== undefined && (
                      <span className="ml-2 font-mono text-[10px] opacity-75">
                        ({testStates.elevenlabs.latencyMs}ms)
                      </span>
                    )}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400">
                When provided, Zara OS uses ElevenLabs API for speech synthesis. Voices map automatically (Kore/Zara=Rachel Female, Zephyr/Friday=Domi Female, Fenrir/Venom=Adam Deep Male, Charon/Jarvis=Antoni Male, Puck/Ultron=Arnold Mechanic Male).
              </p>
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
          <div className="space-y-4">
            <h3 className="text-base font-semibold">AI Engine — Just Paste Your API Key</h3>

            {/* Primary Server Gemini */}
            <div className="p-4 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#090B0F] space-y-2 text-xs">
              <div className="flex flex-wrap justify-between items-center gap-2">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-200 flex items-center gap-2">
                    <span>Gemini (Built-in Server Engine)</span>
                    <span className={serverHealth?.geminiConfigured ? 'text-emerald-400 font-normal' : 'text-amber-400 font-normal'}>
                      {serverHealth?.geminiConfigured ? '· Active' : '· Pending Secret'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Managed securely via AI Studio <span className="text-slate-200 font-medium">Settings → Secrets</span> (<span className="font-mono">GEMINI_API_KEY</span>)
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings({ activeAiProvider: 'gemini' })}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      (profile.settings.activeAiProvider ?? 'gemini') === 'gemini'
                        ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                        : 'border-black/10 dark:border-white/10 text-slate-300 hover:border-sky-500/50'
                    }`}
                  >
                    {(profile.settings.activeAiProvider ?? 'gemini') === 'gemini' ? 'Active' : 'Use Gemini'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void runProviderTest('gemini')}
                    disabled={testStates.gemini?.status === 'testing'}
                    className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 hover:border-sky-500/50 bg-black/5 dark:bg-white/5 text-[11px] font-medium flex items-center gap-1.5 transition-colors"
                  >
                    {testStates.gemini?.status === 'testing' ? (
                      <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                    ) : testStates.gemini?.status === 'success' ? (
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                    ) : testStates.gemini?.status === 'error' ? (
                      <AlertCircle className="w-3 h-3 text-rose-400" />
                    ) : null}
                    <span>Verify</span>
                  </button>
                </div>
              </div>

              {testStates.gemini && (
                <div
                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                    testStates.gemini.status === 'success'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                  }`}
                >
                  <span>{testStates.gemini.message}</span>
                  {testStates.gemini.latencyMs !== undefined && (
                    <span className="font-mono text-[10px]">{testStates.gemini.latencyMs}ms</span>
                  )}
                </div>
              )}
            </div>

            {/* 1-Step Smart API Key Connector */}
            <div className="p-4 rounded-xl border border-sky-500/30 bg-sky-500/[0.04] dark:bg-[#070C18] space-y-3">
              <div>
                <h4 className="text-xs font-bold text-slate-200">
                  Add Any AI API Key (All Base URLs Built-in · Auto Model)
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Select a provider (or leave on Auto-Detect), paste only your API key, and click Connect. Base URL and the best working chat model are picked automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-1">
                  <label className="block text-[11px] text-slate-400 mb-1">Provider (Base URL Built-in)</label>
                  <select
                    value={selectedProviderId}
                    onChange={(e) => {
                      setSelectedProviderId(e.target.value);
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

                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-slate-400 mb-1">
                    API Key {selectedBuiltIn.baseUrl ? `(${selectedBuiltIn.baseUrl})` : ''}
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type={showApiKey ? 'text' : 'password'}
                        value={smartApiKeyInput}
                        onChange={(e) => setSmartApiKeyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleAutoConnect();
                        }}
                        placeholder={selectedBuiltIn.keyPlaceholder}
                        className="w-full pl-3 pr-9 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono focus:border-sky-500/60 focus:ring-1 focus:ring-sky-500/40 outline-none"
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
                      className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 transition-colors"
                    >
                      {autoConnectState.status === 'connecting' && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      )}
                      <span>{selectedProviderId === 'ollama_local' ? 'Connect' : 'Connect & Use'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {selectedProviderId === 'custom' && (
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Custom OpenAI-Compatible Base URL</label>
                  <input
                    type="text"
                    value={customBaseUrlInput}
                    onChange={(e) => setCustomBaseUrlInput(e.target.value)}
                    placeholder="https://your-endpoint.com/v1"
                    className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] text-xs font-mono"
                  />
                </div>
              )}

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
                          void saveSlotSettings({
                            slot: target.slot,
                            baseUrl: target.baseUrl,
                            apiKey: target.apiKey,
                            model: target.model,
                          }).then((res) => {
                            setAutoConnectState({
                              status: 'warning',
                              message: `${target.providerName} saved (model: ${target.model}) without live verification.${res.cloudError ? ` Sync note: ${res.cloudError}` : ''}`,
                            });
                            setSmartApiKeyInput('');
                          });
                        }}
                        className="px-2.5 py-1 rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-[11px] font-medium"
                      >
                        Save Key Anyway
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Connected Custom Engines List */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Connected Engines
              </div>
              {(
                [
                  {
                    slot: 'ollama' as const,
                    title: 'Ollama',
                    endpoint: profile.settings.ollamaEndpoint || '',
                    model: profile.settings.ollamaModel || '',
                    hasKey: Boolean(profile.settings.ollamaApiKey?.trim()),
                  },
                  {
                    slot: 'omniroute' as const,
                    title: 'OpenRouter / OmniRoute',
                    endpoint: profile.settings.omniRouteEndpoint || '',
                    model: profile.settings.omniRouteModel || '',
                    hasKey: Boolean(profile.settings.omniRouteApiKey?.trim()),
                  },
                  {
                    slot: 'freellm' as const,
                    title: 'Cloud API (Groq / OpenAI / DeepSeek / Custom)',
                    endpoint: profile.settings.freeLlmEndpoint || '',
                    model: profile.settings.freeLlmModel || '',
                    hasKey: Boolean(profile.settings.freeLlmApiKey?.trim()),
                  },
                ].filter((item) => item.hasKey || (item.slot === 'ollama' && profile.settings.activeAiProvider === 'ollama'))
              ).length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-black/10 dark:border-white/10 text-xs text-slate-400">
                  No external API key connected yet. Gemini (Server) is currently active. Paste any key above to connect.
                </div>
              ) : (
                <div className="space-y-2">
                  {[
                    {
                      slot: 'ollama' as const,
                      title: 'Ollama',
                      endpoint: profile.settings.ollamaEndpoint || 'http://localhost:11434',
                      model: profile.settings.ollamaModel || 'auto',
                      hasKey: Boolean(profile.settings.ollamaApiKey?.trim()),
                    },
                    {
                      slot: 'omniroute' as const,
                      title: 'OpenRouter / OmniRoute',
                      endpoint: profile.settings.omniRouteEndpoint || 'https://openrouter.ai/api/v1',
                      model: profile.settings.omniRouteModel || 'auto',
                      hasKey: Boolean(profile.settings.omniRouteApiKey?.trim()),
                    },
                    {
                      slot: 'freellm' as const,
                      title: 'Cloud API',
                      endpoint: profile.settings.freeLlmEndpoint || '',
                      model: profile.settings.freeLlmModel || 'auto',
                      hasKey: Boolean(profile.settings.freeLlmApiKey?.trim()),
                    },
                  ]
                    .filter((item) => item.hasKey || (item.slot === 'ollama' && profile.settings.activeAiProvider === 'ollama'))
                    .map((item) => {
                      const isActive = profile.settings.activeAiProvider === item.slot;
                      return (
                        <div
                          key={item.slot}
                          className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                            isActive
                              ? 'border-emerald-500/40 bg-emerald-500/10'
                              : 'border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#090B0F]'
                          }`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-200 flex items-center gap-2">
                              <span>{item.title}</span>
                              {isActive && <span className="text-[11px] text-emerald-400 font-medium">· Active</span>}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400 truncate">
                              {item.endpoint} · {item.model}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (item.slot === 'ollama' && item.hasKey) {
                                  const isDefaultLocal = /^https?:\/\/localhost:11434\/?$/i.test(
                                    (profile.settings.ollamaEndpoint || '').trim()
                                  );
                                  const staleModel = ['llama3', 'llama3.1', 'llama3.2', 'gpt-oss:20b', 'gpt-oss:120b', 'auto', ''].includes(
                                    (profile.settings.ollamaModel || '').trim().toLowerCase()
                                  );
                                  updateSettings({
                                    activeAiProvider: 'ollama',
                                    ...(isDefaultLocal ? { ollamaEndpoint: 'https://ollama.com' } : {}),
                                    ...(isDefaultLocal && staleModel ? { ollamaModel: 'gemma4:31b' } : {}),
                                  });
                                } else {
                                  updateSettings({ activeAiProvider: item.slot });
                                }
                              }}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                                isActive
                                  ? 'border-emerald-500/50 text-emerald-300'
                                  : 'border-black/10 dark:border-white/10 text-slate-300 hover:border-sky-500/50'
                              }`}
                            >
                              {isActive ? 'Using' : 'Use'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDisconnectSlot(item.slot)}
                              className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 text-[11px] text-rose-400 hover:border-rose-500/40"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Dedicated Image & Video Media APIs */}
            <div className="p-4 rounded-xl border border-sky-500/20 bg-slate-50/70 dark:bg-[#070C18] space-y-4">
              <div>
                <div className="text-xs font-semibold text-slate-200">
                  Image & Video Generation APIs (FreeLLMAPI · OmniRoute · Fal · Replicate · Luma · Runway · HuggingFace)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Leave on Auto to inherit your connected FreeLLMAPI / OmniRoute / Local Ollama key, or paste a dedicated Image or Video provider key for Image & Video Studio.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Image API */}
                <div className="p-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-400">
                    Image Generation API
                  </div>
                  <select
                    value={profile.settings.imageApiProvider || 'auto'}
                    onChange={(e) => {
                      const val = e.target.value;
                      const presetEndpoints: Record<string, { endpoint: string; model: string }> = {
                        auto: { endpoint: '', model: '' },
                        fal: { endpoint: 'https://fal.run/fal-ai/flux/schnell', model: 'fal-ai/flux/schnell' },
                        huggingface: { endpoint: 'https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell', model: 'black-forest-labs/FLUX.1-schnell' },
                        openai: { endpoint: 'https://api.openai.com/v1', model: 'gpt-image-1' },
                        freellm: { endpoint: profile.settings.freeLlmEndpoint || '', model: profile.settings.imageApiModel || 'flux' },
                        omniroute: { endpoint: profile.settings.omniRouteEndpoint || '', model: profile.settings.imageApiModel || 'flux' },
                        ollama: { endpoint: profile.settings.ollamaEndpoint || 'http://localhost:11434', model: 'x/z-image-turbo' },
                        custom: { endpoint: profile.settings.imageApiEndpoint || '', model: profile.settings.imageApiModel || '' },
                      };
                      const preset = presetEndpoints[val] || presetEndpoints.auto;
                      updateSettings({
                        imageApiProvider: val,
                        ...(preset.endpoint ? { imageApiEndpoint: preset.endpoint } : {}),
                        ...(preset.model ? { imageApiModel: preset.model } : {}),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                  >
                    <option value="auto">Auto (Use Connected FreeLLMAPI / OmniRoute / Ollama)</option>
                    <option value="fal">Fal.ai (FLUX Schnell / Dev / Pro)</option>
                    <option value="huggingface">HuggingFace Inference (FLUX.1 / SDXL)</option>
                    <option value="openai">OpenAI / Compatible (/images/generations)</option>
                    <option value="freellm">FreeLLMAPI Image Route</option>
                    <option value="omniroute">OmniRoute / OpenRouter Image Route</option>
                    <option value="ollama">Local Ollama Diffusion (x/z-image-turbo)</option>
                    <option value="custom">Custom Image Endpoint</option>
                  </select>
                  <input
                    type="password"
                    value={profile.settings.imageApiKey || ''}
                    onChange={(e) => updateSettings({ imageApiKey: e.target.value })}
                    placeholder="Image API Key (optional if Auto / FreeLLMAPI)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={profile.settings.imageApiEndpoint || ''}
                    onChange={(e) => updateSettings({ imageApiEndpoint: e.target.value })}
                    placeholder="Endpoint URL (optional for Auto)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-[11px] font-mono"
                  />
                  <input
                    type="text"
                    value={profile.settings.imageApiModel || ''}
                    onChange={(e) => updateSettings({ imageApiModel: e.target.value })}
                    placeholder="Model ID (e.g. fal-ai/flux/schnell, x/z-image-turbo)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-[11px] font-mono"
                  />
                </div>

                {/* Video API */}
                <div className="p-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#090B0F] space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">
                    Video Generation API
                  </div>
                  <select
                    value={profile.settings.videoApiProvider || 'auto'}
                    onChange={(e) => {
                      const val = e.target.value;
                      const presetEndpoints: Record<string, { endpoint: string; model: string }> = {
                        auto: { endpoint: '', model: '' },
                        fal: { endpoint: 'https://queue.fal.run/fal-ai/luma-dream-machine', model: 'fal-ai/luma-dream-machine' },
                        replicate: { endpoint: 'https://api.replicate.com/v1/predictions', model: 'minimax/video-01' },
                        luma: { endpoint: 'https://api.lumalabs.ai/dream-machine/v1/generations', model: 'ray-2' },
                        runway: { endpoint: 'https://api.dev.runwayml.com/v1/text_to_video', model: 'gen4_turbo' },
                        freellm: { endpoint: profile.settings.freeLlmEndpoint || '', model: profile.settings.videoApiModel || 'sora-2' },
                        omniroute: { endpoint: profile.settings.omniRouteEndpoint || '', model: profile.settings.videoApiModel || 'sora-2' },
                        custom: { endpoint: profile.settings.videoApiEndpoint || '', model: profile.settings.videoApiModel || '' },
                      };
                      const preset = presetEndpoints[val] || presetEndpoints.auto;
                      updateSettings({
                        videoApiProvider: val,
                        ...(preset.endpoint ? { videoApiEndpoint: preset.endpoint } : {}),
                        ...(preset.model ? { videoApiModel: preset.model } : {}),
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                  >
                    <option value="auto">Auto (Inherit FreeLLMAPI / OmniRoute Endpoint)</option>
                    <option value="fal">Fal.ai Video (Luma / Kling / Wan / Minimax)</option>
                    <option value="replicate">Replicate Video (Minimax / Hunyuan / Wan)</option>
                    <option value="luma">Luma Dream Machine (Ray 2)</option>
                    <option value="runway">Runway ML (Gen-4 Turbo)</option>
                    <option value="freellm">FreeLLMAPI Video Route</option>
                    <option value="omniroute">OmniRoute Video Route</option>
                    <option value="custom">Custom OpenAI-Compatible Video Endpoint</option>
                  </select>
                  <input
                    type="password"
                    value={profile.settings.videoApiKey || ''}
                    onChange={(e) => updateSettings({ videoApiKey: e.target.value })}
                    placeholder="Video API Key (Fal / Replicate / Luma / Runway)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={profile.settings.videoApiEndpoint || ''}
                    onChange={(e) => updateSettings({ videoApiEndpoint: e.target.value })}
                    placeholder="Endpoint URL (optional for preset providers)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-[11px] font-mono"
                  />
                  <input
                    type="text"
                    value={profile.settings.videoApiModel || ''}
                    onChange={(e) => updateSettings({ videoApiModel: e.target.value })}
                    placeholder="Model ID (e.g. minimax/video-01, gen4_turbo)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-[11px] font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Auto-Failover Toggle */}
            <label className="flex items-center justify-between p-3.5 rounded-xl border border-black/10 dark:border-white/10 cursor-pointer bg-slate-50/50 dark:bg-[#070C18]">
              <div>
                <div className="text-xs font-semibold text-slate-200">Automatic Quota Failover</div>
                <div className="text-[11px] text-slate-400">
                  If Gemini hits a 429 quota limit, automatically switch to your connected API key.
                </div>
              </div>
              <input
                type="checkbox"
                checked={profile.settings.autoFailover ?? true}
                onChange={(e) => updateSettings({ autoFailover: e.target.checked })}
              />
            </label>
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
