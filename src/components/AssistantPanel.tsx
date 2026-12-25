import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  ExternalLink,
  EyeOff,
  ImagePlus,
  Laptop,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  Plus,
  Radio,
  Send,
  Sparkles,
  Square,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { PERSONAS } from '../config/personas';
import { t } from '../lib/i18n';
import { speakWithPersonaVoice, stopAllPersonaVoice } from '../lib/voiceEngine';
import { detectAddressedPersona } from '../utils/personaRouter';
import type {
  AgentTaskItem,
  AgentTraceStep,
  ChatTurnMessage,
  ConversationSummary,
  LanguageCode,
  PersonaId,
  VoiceMood,
} from '../types/maya';
import { PersonaAvatar } from './PersonaAvatar';

interface AssistantPanelProps {
  lang: LanguageCode;
  personaId: PersonaId;
  voiceName: string;
  voiceMood?: VoiceMood;
  onChangeVoiceMood?: (mood: VoiceMood) => void;
  echoGuard: boolean;
  teamMode: boolean;
  incognitoMode: boolean;
  elevenLabsApiKey?: string;
  conversations: ConversationSummary[];
  activeConversationId: string;
  messages: ChatTurnMessage[];
  agentTraces: AgentTraceStep[];
  activeTasks: AgentTaskItem[];
  isSending: boolean;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onClearChat: () => void;
  onToggleTeamMode: () => void;
  onToggleIncognito: () => void;
  onSendMessage: (text: string, image?: { base64: string; mimeType: string; previewUrl: string }) => Promise<void>;
  onAppendLiveTurn: (role: 'user' | 'assistant', text: string) => void;
  onOpenPcControl?: () => void;
  globalVoiceEnabled: boolean;
  onToggleGlobalVoice: () => void;
  isSpeechListening: boolean;
  speechLang: 'bn-BD' | 'en-US';
  onToggleSpeechLang: () => void;
  liveSpeechInterim: string;
  autoSendCountdown: number | null;
  voiceStatusError?: string;
  liveConnected: boolean;
  liveConnecting: boolean;
  liveTranscript: string;
  liveError: string;
  onClearLiveError: () => void;
  recordingNote: boolean;
  globalAnalyserRef: React.RefObject<AnalyserNode | null>;
  onToggleLiveSession: () => void;
  onToggleVoiceNote: (
    attachedImage?: { base64: string; mimeType: string; previewUrl: string },
    onImageSent?: () => void
  ) => void;
  onSendLiveVideoFrame: (base64: string) => void;
  globalSpeakingName?: string | null;
  onStopSpeaking?: () => void;
  fullAutomationEnabled?: boolean;
}

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  lang,
  personaId,
  voiceName,
  voiceMood = 'assistant',
  onChangeVoiceMood,
  echoGuard: _echoGuard,
  teamMode,
  incognitoMode,
  elevenLabsApiKey,
  conversations,
  activeConversationId,
  messages,
  agentTraces,
  activeTasks,
  isSending,
  onSelectConversation,
  onNewConversation,
  onClearChat,
  onToggleTeamMode,
  onToggleIncognito,
  onSendMessage,
  onAppendLiveTurn: _onAppendLiveTurn,
  onOpenPcControl,
  globalVoiceEnabled,
  onToggleGlobalVoice,
  isSpeechListening,
  speechLang,
  onToggleSpeechLang,
  liveSpeechInterim,
  autoSendCountdown,
  voiceStatusError = '',
  liveConnected,
  liveConnecting,
  liveTranscript,
  liveError,
  onClearLiveError,
  recordingNote,
  globalAnalyserRef,
  onToggleLiveSession,
  onToggleVoiceNote,
  onSendLiveVideoFrame,
  globalSpeakingName = null,
  onStopSpeaking,
  fullAutomationEnabled = false,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'activity' | 'active'>('chat');
  const [inputText, setInputText] = useState('');
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastSpokenIdRef = useRef<string>('');
  const activeAudioElRef = useRef<HTMLAudioElement | null>(null);

  const persona = PERSONAS[personaId] ?? PERSONAS.maya;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, liveTranscript]);

  // Auto-speak only when manual autoSpeak is enabled (globalVoiceEnabled & fullAutomationEnabled auto-speak inside App.tsx globally)
  useEffect(() => {
    if (!autoSpeak || globalVoiceEnabled || fullAutomationEnabled || liveConnected) return;
    const latest = messages[messages.length - 1];
    if (latest && latest.role !== 'user' && latest.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = latest.id;
      void speakMessage(latest.id, latest.text, latest.agentName);
    }
  }, [messages, autoSpeak, globalVoiceEnabled, fullAutomationEnabled, liveConnected]);

  // Stream camera frames <= 1 FPS when camera & Live Voice are active
  useEffect(() => {
    if (!liveConnected || !cameraOpen) return;
    const timer = window.setInterval(() => {
      const frame = captureVideoFrameBase64();
      if (frame) onSendLiveVideoFrame(frame.base64);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveConnected, cameraOpen]);

  // Futuristic animated real-time voice waveform (Cyberpunk neon spectrum synced to global analyser)
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let phase = 0;
    const freqData = new Uint8Array(64);

    const draw = () => {
      const w = (canvas.width = canvas.clientWidth || 320);
      const h = (canvas.height = 46);
      ctx.clearRect(0, 0, w, h);

      let energy = 0;
      if (globalAnalyserRef.current) {
        globalAnalyserRef.current.getByteFrequencyData(freqData);
        for (let i = 0; i < freqData.length; i++) energy += freqData[i];
        energy = energy / (freqData.length * 255);
      } else if (isSpeechListening || liveSpeechInterim || liveConnected) {
        energy = liveSpeechInterim ? 0.45 : 0.22;
      } else if (speakingMsgId || globalSpeakingName || isSending) {
        energy = 0.35;
      } else if (globalVoiceEnabled) {
        energy = 0.12;
      }

      phase += 0.08 + energy * 0.14;
      const bars = 42;
      const barW = Math.max(2.5, (w - (bars - 1) * 2.5) / bars);

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#06B6D4');
      grad.addColorStop(0.5, '#0EA5E9');
      grad.addColorStop(1, '#8B5CF6');

      for (let i = 0; i < bars; i++) {
        const idx = Math.floor((i / bars) * freqData.length);
        const fftAmp = globalAnalyserRef.current ? freqData[idx] / 255 : 0;
        const synthAmp =
          energy > 0
            ? (Math.sin(phase + i * 0.38) * 0.5 + 0.5) * energy
            : 0.05;
        const amp = Math.max(0.08, Math.min(1, fftAmp || synthAmp));
        const barH = Math.max(4, amp * (h - 10));
        const x = i * (barW + 2.5);
        const y = (h - barH) / 2;

        ctx.fillStyle =
          liveConnected || recordingNote || isSpeechListening || speakingMsgId || globalSpeakingName
            ? grad
            : 'rgba(148, 163, 184, 0.28)';

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, [2]);
        ctx.fill();

        if (amp > 0.4) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(x, y, barW, 2);
        }
      }

      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [
    liveConnected,
    recordingNote,
    speakingMsgId,
    globalSpeakingName,
    isSending,
    isSpeechListening,
    liveSpeechInterim,
    globalVoiceEnabled,
  ]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const resolveMsgPersona = (agentName?: string): PersonaId => {
    if (!agentName) return personaId;
    const lower = agentName.toLowerCase();
    const matched = (Object.keys(PERSONAS) as PersonaId[]).find((k) => {
      const n = PERSONAS[k].name.toLowerCase();
      return lower === n || lower.startsWith(`${n} `) || lower.startsWith(`${n}(`) || lower.includes(n);
    });
    return matched || personaId;
  };

  const stopSpeakingNow = () => {
    stopAllPersonaVoice(activeAudioElRef);
    setSpeakingMsgId(null);
    onStopSpeaking?.();
  };

  const speakMessage = async (msgId: string, text: string, agentName?: string) => {
    if (speakingMsgId === msgId) {
      stopSpeakingNow();
      return;
    }
    const targetPid = resolveMsgPersona(agentName);
    const targetDef = PERSONAS[targetPid] ?? persona;
    const targetVoice =
      targetPid === 'custom'
        ? voiceName || targetDef.voiceName
        : targetDef.voiceName;

    await speakWithPersonaVoice({
      text,
      personaId: targetPid,
      voiceName: targetVoice,
      voiceMood,
      elevenLabsApiKey,
      speechLang,
      audioRef: activeAudioElRef,
      onStart: () => setSpeakingMsgId(msgId),
      onEnd: () => setSpeakingMsgId(null),
    });
  };

  const stopCamera = () => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    setCameraOpen(false);
  };

  const toggleCamera = async () => {
    if (cameraOpen) {
      stopCamera();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      camStreamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);
    } catch {
      // Camera permission denied
    }
  };

  const captureVideoFrameBase64 = (): { base64: string; mimeType: string; previewUrl: string } | null => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(960, vid.videoWidth);
    canvas.height = Math.round((canvas.width / vid.videoWidth) * vid.videoHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return {
      base64: dataUrl.split(',')[1],
      mimeType: 'image/jpeg',
      previewUrl: dataUrl,
    };
  };

  const captureScreenShare = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(1280, video.videoWidth || 1280);
      canvas.height = Math.round((canvas.width / (video.videoWidth || 1280)) * (video.videoHeight || 720));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      track.stop();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      setAttachedImage({
        base64: dataUrl.split(',')[1],
        mimeType: 'image/jpeg',
        previewUrl: dataUrl,
      });
    } catch {
      // Screen capture cancelled
    }
  };

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      const url = String(reader.result || '');
      const base64 = url.split(',')[1];
      if (base64) {
        setAttachedImage({
          base64,
          mimeType: file.type || 'image/jpeg',
          previewUrl: url,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!inputText.trim() && !attachedImage && !cameraOpen) || isSending) return;
    let img = attachedImage;
    if (!img && cameraOpen) {
      img = captureVideoFrameBase64();
    }
    const textToSend = inputText.trim() || (lang === 'bn' ? 'এই ছবিটি বিশ্লেষণ করো' : 'Analyze this image');
    setInputText('');
    setAttachedImage(null);
    await onSendMessage(textToSend, img || undefined);
  };

  return (
    <aside className="w-full lg:w-[360px] xl:w-[390px] shrink-0 border-l border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#070C18] flex flex-col h-full">
      {/* Header + Sub-tabs */}
      <div className="p-3 border-b border-black/10 dark:border-sky-500/15 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <PersonaAvatar personaId={personaId} size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">
                {lang === 'bn' ? 'এজেন্ট চ্যাট ও অ্যাক্টিভিটি' : 'Agent Chat & Activity'}
              </div>
              <div className="text-[11px] text-sky-400 truncate">
                {persona.name} ·{' '}
                {liveConnected
                  ? 'Live Audio Session'
                  : teamMode
                    ? 'Multi-Agent Team'
                    : lang === 'bn'
                      ? persona.voiceStyleTagBn
                      : persona.voiceStyleTagEn}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTeamMode}
              title={t(lang, 'teamMode')}
              className={`px-2 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors ${
                teamMode
                  ? 'bg-blue-600 text-white'
                  : 'bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'টিম' : 'Team'}
            </button>
            <button
              type="button"
              onClick={onToggleIncognito}
              title={t(lang, 'incognito')}
              className={`p-1.5 rounded-lg transition-colors ${
                incognitoMode
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
            {(speakingMsgId || globalSpeakingName) && (
              <button
                type="button"
                onClick={stopSpeakingNow}
                title={lang === 'bn' ? 'কথা বলা এখনই থামান' : 'Stop speaking immediately'}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold animate-pulse shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>{lang === 'bn' ? 'থামাও' : 'Stop'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeakingNow();
                setAutoSpeak((v) => !v);
              }}
              title="Auto Voice Reply"
              className={`p-1.5 rounded-lg transition-colors ${
                autoSpeak
                  ? 'bg-sky-500/20 text-sky-400'
                  : 'bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400'
              }`}
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Thread History Switcher + New Chat */}
        <div className="flex items-center gap-1.5">
          <select
            value={activeConversationId}
            onChange={(e) => onSelectConversation(e.target.value)}
            aria-label={lang === 'bn' ? 'চ্যাট ইতিহাস' : 'Chat Thread'}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-[#11151C] text-xs truncate"
          >
            {conversations.length === 0 ? (
              <option value={activeConversationId || 'default'}>
                {lang === 'bn' ? 'প্রধান সেশন' : 'Primary Session'}
              </option>
            ) : (
              conversations.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={onNewConversation}
            className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-sky-500/20 bg-black/5 dark:bg-white/5 hover:border-sky-400/50 text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'নতুন' : 'New'}
          </button>
          <button
            type="button"
            onClick={onClearChat}
            title={lang === 'bn' ? 'চ্যাট হিস্ট্রি মুছুন' : 'Clear Chat History'}
            aria-label={lang === 'bn' ? 'চ্যাট হিস্ট্রি মুছুন' : 'Clear Chat History'}
            className="px-2 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-medium inline-flex items-center gap-1 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'bn' ? 'মুছুন' : 'Clear'}</span>
          </button>
        </div>

        {/* Sub-Tabs: Team Chat | Activity | Worker (matches ref_maya_os_8.webp) */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/5 dark:bg-[#050811]">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === 'chat'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t(lang, 'teamChat')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('activity')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === 'activity'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t(lang, 'activity')} · {agentTraces.length}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('active')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors ${
              subTab === 'active'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {lang === 'bn' ? 'ওয়ার্কার' : 'Worker'} · {activeTasks.filter((tk) => tk.status === 'in_progress' || tk.status === 'queued').length}
          </button>
        </div>
      </div>

      {/* Animated Waveform & Auto Voice Bar */}
      <div className="px-3 py-2 border-b border-black/10 dark:border-sky-500/15 bg-black/[0.03] dark:bg-[#050811]/90 space-y-2">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Auto Voice Mode Toggle */}
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onToggleGlobalVoice}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all shrink-0 ${
                globalVoiceEnabled
                  ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_0_14px_rgba(14,165,233,0.45)]'
                  : 'bg-black/5 dark:bg-white/5 border border-black/10 dark:border-white/10 text-slate-500 dark:text-slate-400 hover:text-white'
              }`}
              title="Global continuous voice wake across all OS screens"
            >
              <Waves className={`w-3.5 h-3.5 ${globalVoiceEnabled ? 'animate-pulse' : ''}`} />
              <span>{globalVoiceEnabled ? (lang === 'bn' ? 'অটো ভয়েস চালু' : 'Auto Voice ON') : (lang === 'bn' ? 'অটো ভয়েস' : 'Auto Voice')}</span>
            </button>

            {/* Speech Language Switcher */}
            <button
              type="button"
              onClick={onToggleSpeechLang}
              className="px-2 py-0.5 rounded text-[11px] font-mono border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 text-sky-400 hover:border-sky-400/50"
              title="Toggle Auto Speech recognition language (Bangla / English)"
            >
              {speechLang === 'bn-BD' ? 'বাংলা' : 'EN'}
            </button>
          </div>

          {/* Right: Live Audio / Call Button */}
          <button
            type="button"
            onClick={onToggleLiveSession}
            disabled={liveConnecting}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors shrink-0 ${
              liveConnected
                ? 'bg-rose-600 text-white animate-pulse'
                : 'border border-sky-500/40 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20'
            }`}
          >
            {liveConnecting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : liveConnected ? (
              <PhoneOff className="w-3.5 h-3.5" />
            ) : (
              <Radio className="w-3.5 h-3.5" />
            )}
            {liveConnected ? t(lang, 'stopLive') : t(lang, 'liveVoice')}
          </button>
        </div>

        {/* Live Audio Spectrum Canvas + Real-Time Status */}
        <div className="relative flex items-center justify-between rounded-lg bg-black/40 border border-sky-500/20 px-2.5 py-1">
          <canvas ref={waveCanvasRef} className="w-full h-[36px]" />
          <div className="absolute right-3 text-[10px] font-mono text-sky-300 pointer-events-none drop-shadow">
            {autoSendCountdown !== null ? (
              <span className="text-amber-400 font-bold animate-pulse">
                Auto-send in {autoSendCountdown}s
              </span>
            ) : isSpeechListening ? (
              <span className="text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Listening...
              </span>
            ) : liveConnected ? (
              <span className="text-rose-400">Live Voice Connected</span>
            ) : globalVoiceEnabled ? (
              <span className="text-sky-400">Hands-Free Armed</span>
            ) : (
              <span className="text-slate-500">Standby</span>
            )}
          </div>
        </div>

        {/* 3-Mode Female Voice Personality Selector (Zara & Friday) */}
        {(personaId === 'maya' || personaId === 'friday' || personaId === 'custom') && onChangeVoiceMood && (
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-black/25 border border-white/10">
            {(
              [
                { id: 'assistant', en: 'Assistant', bn: 'অ্যাসিস্ট্যান্ট' },
                { id: 'girlfriend', en: 'Girlfriend', bn: 'গার্লফ্রেন্ড' },
                { id: 'friend', en: 'Friend', bn: 'ফ্রেন্ড' },
              ] as const
            ).map((m) => {
              const active = voiceMood === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeVoiceMood(m.id)}
                  className={`py-1 px-1.5 rounded-md text-[11px] font-medium transition-colors truncate ${
                    active
                      ? m.id === 'girlfriend'
                        ? 'bg-rose-600 text-white shadow-sm'
                        : m.id === 'friend'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {lang === 'bn' ? m.bn : m.en}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Camera Live Feed if active */}
      {cameraOpen && (
        <div className="relative bg-black border-b border-white/10">
          <video ref={videoRef} autoPlay muted playsInline className="w-full h-36 object-cover" />
          <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const f = captureVideoFrameBase64();
                if (f) setAttachedImage(f);
              }}
              className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium"
            >
              Snap Frame
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="p-1 rounded bg-black/70 text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {subTab === 'chat' && (
          <>
            {messages.length === 0 && (
              <div className="rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#11151C] p-4 space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {lang === 'bn'
                    ? `${persona.name} প্রস্তুত — নাম ধরে ডাকুন বা কমান্ড দিন`
                    : `${persona.name} Ready — Call Any Assistant by Name`}
                </div>
                <p>
                  {lang === 'bn'
                    ? 'ক্লিক ছাড়াই "Hey Jarvis...", "Friday...", "Venom...", "Ultron..." বা "Zara..." বলুন বা লিখুন — সঙ্গে সঙ্গে সেই অ্যাসিস্ট্যান্ট উত্তর দেবে।'
                    : 'Say or type "Hey Jarvis...", "Friday...", "Venom...", "Ultron..." — switches & answers instantly with zero clicks.'}
                </p>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[94%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed space-y-2 ${
                    m.role === 'user'
                      ? 'border border-sky-500/35 bg-[#10203B] text-white'
                      : 'border border-black/10 dark:border-sky-500/20 bg-slate-100 dark:bg-[#0B1222] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div
                    className={`text-[10px] font-mono font-bold tracking-wider uppercase ${
                      m.role === 'user' ? 'text-sky-300' : 'text-sky-400'
                    }`}
                  >
                    &gt; {m.role === 'user' ? 'YOU' : (m.agentName || persona.name).toUpperCase()}:
                  </div>

                  {m.imagePreviewUrl && (
                    <img
                      src={m.imagePreviewUrl}
                      alt="Attached frame"
                      className="rounded-lg max-h-40 object-cover border border-white/10"
                    />
                  )}
                  <div className="whitespace-pre-wrap break-words text-[13px]">{m.text}</div>

                  {m.toolSummary && (
                    <div className="text-xs font-mono text-emerald-500 dark:text-emerald-400 pt-1 border-t border-black/10 dark:border-white/10">
                      {m.toolSummary}
                    </div>
                  )}

                  {m.citations && m.citations.length > 0 && (
                    <div className="pt-1.5 border-t border-black/10 dark:border-white/10 space-y-1">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Sources</div>
                      {m.citations.slice(0, 4).map((c) => (
                        <a
                          key={c.url}
                          href={c.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-xs text-sky-400 hover:underline truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{c.title || c.url}</span>
                        </a>
                      ))}
                    </div>
                  )}

                  {m.role !== 'user' && (
                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>{m.agentName || persona.name}</span>
                      <button
                        type="button"
                        onClick={() => void speakMessage(m.id, m.text, m.agentName)}
                        className={`inline-flex items-center gap-1 ${
                          speakingMsgId === m.id ? 'text-rose-400 font-semibold' : 'hover:text-sky-400'
                        }`}
                      >
                        {speakingMsgId === m.id ? (
                          <Square className="w-3 h-3 fill-current" />
                        ) : (
                          <Volume2 className="w-3 h-3" />
                        )}
                        {speakingMsgId === m.id ? (lang === 'bn' ? 'থামাও' : 'Stop') : 'Listen'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {liveTranscript && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
                {liveTranscript}
              </div>
            )}

            {isSending && (
              <div className="flex items-center gap-2 text-xs text-slate-400 px-2 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                <span>{lang === 'bn' ? 'চিন্তা করছে ও টুল চালাচ্ছে...' : 'Processing & running tools...'}</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </>
        )}

        {subTab === 'activity' && (
          <div className="space-y-2">
            {agentTraces.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No tool executions logged in this session yet.
              </p>
            ) : (
              agentTraces.map((tr, idx) => (
                <div
                  key={`${tr.timestamp}_${idx}`}
                  className="rounded-xl border border-black/10 dark:border-sky-500/20 bg-black/[0.02] dark:bg-[#0B1222] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-sky-400 capitalize">{tr.agent} Agent</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {new Date(tr.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="text-xs font-medium">{tr.action}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 break-words">
                    {tr.detail}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {subTab === 'active' && (
          <div className="space-y-2">
            {activeTasks.filter((tk) => tk.status !== 'completed').length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                All delegated tasks are clear.
              </p>
            ) : (
              activeTasks
                .filter((tk) => tk.status !== 'completed')
                .map((tk) => (
                  <div
                    key={tk.id}
                    className="rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#11151C] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{tk.title}</span>
                      <span className="text-amber-400 font-mono">{tk.status}</span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                      Assigned · {tk.assignedAgent}
                    </div>
                  </div>
                ))
            )}
          </div>
        )}
      </div>

      {/* Bottom Input Dock */}
      <div className="p-3 border-t border-black/10 dark:border-white/10 space-y-2">
        {(liveError || voiceStatusError) && (
          <div className="flex items-center justify-between gap-2 text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
            <span className="truncate">{liveError || voiceStatusError}</span>
            <button type="button" onClick={onClearLiveError}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {attachedImage && (
          <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 p-1.5">
            <img
              src={attachedImage.previewUrl}
              alt="Preview"
              className="w-10 h-10 rounded object-cover"
            />
            <span className="text-xs text-slate-400 flex-1 truncate">Visual frame attached</span>
            <button
              type="button"
              onClick={() => setAttachedImage(null)}
              className="p-1 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2">
          {/* Instant name-call detection banner while speaking or typing */}
          {(() => {
            const liveHit = detectAddressedPersona(liveSpeechInterim || inputText);
            if (!liveHit || liveHit.personaId === personaId) return null;
            const targetP = PERSONAS[liveHit.personaId];
            return (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] text-emerald-300">
                <Zap className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {lang === 'bn'
                    ? `${targetP.name}-কে ডাকা হচ্ছে — পাঠালেই অটো সুইচ ও উত্তর দেবে`
                    : `Addressing ${targetP.name} — auto-switches & answers on send`}
                </span>
              </div>
            );
          })()}

          {/* Real-time live speech feedback bubble */}
          {liveSpeechInterim && (
            <div className="flex items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200 animate-pulse shadow-[0_0_15px_rgba(14,165,233,0.2)]">
              <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-mono text-[10px] text-sky-400 uppercase tracking-wide">Hearing:</span>
              <span className="truncate italic font-medium text-white">{liveSpeechInterim}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                globalVoiceEnabled
                  ? lang === 'bn'
                    ? 'নাম ধরে বলুন (Jarvis / Friday / Venom / Ultron)...'
                    : 'Say "Hey Jarvis...", "Friday...", "Venom..." (auto-sends)'
                  : lang === 'bn'
                    ? 'Jarvis, Friday, Venom, Ultron বা Zara-কে লিখুন...'
                    : 'Call Jarvis, Friday, Venom, Ultron or Zara...'
              }
              className={`flex-1 min-w-0 px-3 py-2.5 rounded-xl border bg-slate-100 dark:bg-[#0B1222] text-sm focus:outline-none transition-colors ${
                isSpeechListening
                  ? 'border-sky-400 shadow-[0_0_12px_rgba(14,165,233,0.3)]'
                  : 'border-black/10 dark:border-sky-500/25 focus:border-sky-400'
              }`}
            />
            <button
              type="submit"
              disabled={isSending}
              aria-label={t(lang, 'send')}
              className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white transition-colors min-h-[42px] shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-1 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => onToggleVoiceNote(attachedImage || undefined, () => setAttachedImage(null))}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors min-h-[34px] ${
                  recordingNote
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-white'
                }`}
                title="Single-turn Voice Note (Auto silence detection)"
              >
                {recordingNote ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {recordingNote ? 'Stop' : t(lang, 'voiceNote')}
              </button>

              {onOpenPcControl && (
                <button
                  type="button"
                  onClick={onOpenPcControl}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-xs font-medium transition-colors min-h-[34px]"
                  title="Open Computer Control & Python Bridge"
                >
                  <Laptop className="w-3.5 h-3.5" />
                  <span>PC Control</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleCamera}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs transition-colors min-h-[34px] ${
                  cameraOpen
                    ? 'bg-blue-600 text-white'
                    : 'bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                {t(lang, 'camera')}
              </button>

              <button
                type="button"
                onClick={captureScreenShare}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-white text-xs transition-colors min-h-[34px]"
              >
                <Monitor className="w-3.5 h-3.5" />
                {t(lang, 'screenShare')}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/5 text-slate-500 dark:text-slate-400 hover:text-white text-xs transition-colors min-h-[34px]"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {t(lang, 'uploadImage')}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageFile}
                className="hidden"
              />
            </div>
            <Activity className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </div>
        </form>
      </div>
    </aside>
  );
};
