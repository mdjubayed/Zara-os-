import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  EyeOff,
  Laptop,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  PictureInPicture2,
  Radio,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { PERSONAS } from '../config/personas';
import { PersonaAvatar } from './PersonaAvatar';
import type { ChatTurnMessage, LanguageCode, PersonaId, VoiceMood } from '../types/maya';

const CORE_PERSONA_IDS: PersonaId[] = ['maya', 'jarvis', 'friday', 'venom', 'ultron'];

interface FloatingOverDisplayOrbProps {
  lang: LanguageCode;
  personaId: PersonaId;
  voiceMood?: VoiceMood;
  onChangeVoiceMood?: (mood: VoiceMood) => void;
  visible: boolean;
  onToggleVisible: (next: boolean) => void;
  globalVoiceEnabled: boolean;
  onToggleGlobalVoice: () => void;
  liveConnected: boolean;
  liveConnecting: boolean;
  onToggleLiveSession: () => void;
  isSpeechListening: boolean;
  globalSpeakingName: string | null;
  onStopSpeaking?: () => void;
  liveSpeechInterim: string;
  liveTranscript: string;
  globalLastReply: string;
  isSending: boolean;
  messages: ChatTurnMessage[];
  onSendMessage: (text: string) => Promise<void>;
  onSwitchPersona: (personaId: PersonaId) => void;
  onOpenPcControl: () => void;
  pipRequestNonce?: number;
}

interface DocumentPiPApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

const POS_STORAGE_KEY = 'zara_over_display_pos_v1';

function clampPos(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 20, y: 200 };
  const maxX = Math.max(12, window.innerWidth - 64);
  const maxY = Math.max(68, window.innerHeight - 124);
  return {
    x: Math.min(Math.max(12, x), maxX),
    y: Math.min(Math.max(68, y), maxY),
  };
}

export const FloatingOverDisplayOrb: React.FC<FloatingOverDisplayOrbProps> = ({
  lang,
  personaId,
  voiceMood = 'assistant',
  onChangeVoiceMood,
  visible,
  onToggleVisible,
  globalVoiceEnabled,
  onToggleGlobalVoice,
  liveConnected,
  liveConnecting,
  onToggleLiveSession,
  isSpeechListening,
  globalSpeakingName,
  onStopSpeaking,
  liveSpeechInterim,
  liveTranscript,
  globalLastReply,
  isSending,
  messages,
  onSendMessage,
  onSwitchPersona,
  onOpenPcControl,
  pipRequestNonce,
}) => {
  const persona = PERSONAS[personaId] ?? PERSONAS.maya;
  const accent = persona.accentHex || '#0EA5E9';

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { x?: number; y?: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return clampPos(parsed.x, parsed.y);
        }
      }
    } catch {
      // ignore storage errors
    }
    if (typeof window !== 'undefined') {
      return clampPos(window.innerWidth - 76, window.innerHeight - 168);
    }
    return { x: 24, y: 240 };
  });

  const [expanded, setExpanded] = useState(false);
  const [quickInput, setQuickInput] = useState('');
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipHostEl, setPipHostEl] = useState<HTMLElement | null>(null);
  const [pipNotice, setPipNotice] = useState('');

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  useEffect(() => {
    const onResize = () => {
      setPos((cur) => clampPos(cur.x, cur.y));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    } catch {
      // ignore storage quota
    }
  }, [pos]);

  useEffect(() => {
    return () => {
      if (pipWindow && !pipWindow.closed) {
        pipWindow.close();
      }
    };
  }, [pipWindow]);

  const openDesktopPipWindow = async () => {
    setPipNotice('');
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      setPipWindow(null);
      setPipHostEl(null);
      return;
    }

    const docPip = (window as unknown as { documentPictureInPicture?: DocumentPiPApi })
      .documentPictureInPicture;

    if (!docPip?.requestWindow) {
      setPipNotice(
        lang === 'bn'
          ? 'অন্যান্য ফোল্ডার বা সফটওয়্যারের ওপর ভাসাতে Chrome/Edge ডেস্কটপ ব্যবহার করুন অথবা নিচে থেকে PC Floating Orb চালু করুন।'
          : 'Desktop Picture-in-Picture requires Chrome/Edge on PC. Use PC Hub below for native desktop floating orb.'
      );
      return;
    }

    try {
      const win = await docPip.requestWindow({ width: 340, height: 450 });
      win.document.documentElement.className = document.documentElement.className;

      // Copy existing styles so Tailwind + theme variables work inside the OS floating window
      Array.from(document.styleSheets).forEach((sheet) => {
        try {
          if (sheet.href) {
            const link = win.document.createElement('link');
            link.rel = 'stylesheet';
            link.href = sheet.href;
            win.document.head.appendChild(link);
          } else if (sheet.cssRules) {
            const style = win.document.createElement('style');
            style.textContent = Array.from(sheet.cssRules)
              .map((r) => r.cssText)
              .join('\n');
            win.document.head.appendChild(style);
          }
        } catch {
          // ignore cross-origin sheet read restrictions
        }
      });

      win.document.title = `${persona.name} · Over-Display`;
      win.document.body.style.margin = '0';
      win.document.body.style.background = '#050811';
      win.document.body.style.color = '#f8fafc';

      const container = win.document.createElement('div');
      container.id = 'zara-pip-root';
      container.style.height = '100vh';
      win.document.body.appendChild(container);

      win.addEventListener('pagehide', () => {
        setPipWindow(null);
        setPipHostEl(null);
      });

      setPipWindow(win);
      setPipHostEl(container);
    } catch {
      setPipNotice(
        lang === 'bn'
          ? 'পপ-আউট উইন্ডো খোলা যায়নি। ব্রাউজার পারমিশন দিন বা PC Agent চালু করুন।'
          : 'Could not open floating PiP window. Check popup/PiP permission or launch PC Agent.'
      );
    }
  };

  useEffect(() => {
    if (pipRequestNonce && pipRequestNonce > 0) {
      void openDesktopPipWindow();
    }
  }, [pipRequestNonce]);

  const handleSubmitQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = quickInput.trim();
    if (!text || isSending) return;
    setQuickInput('');
    await onSendMessage(text);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: pos.x,
      originY: pos.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      dragRef.current.moved = true;
    }
    if (dragRef.current.moved) {
      setPos(clampPos(dragRef.current.originX + dx, dragRef.current.originY + dy));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current.active) return;
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
    if (!wasMoved) {
      setExpanded((prev) => !prev);
    }
  };

  const isActiveAudio =
    liveConnected || isSpeechListening || Boolean(globalSpeakingName) || isSending;
  const openRightSide = typeof window !== 'undefined' ? pos.x < window.innerWidth / 2 : false;
  const openDownward = typeof window !== 'undefined' ? pos.y < window.innerHeight / 2 : false;

  const statusText = liveConnecting
    ? lang === 'bn'
      ? 'লাইভ ভয়েস যুক্ত হচ্ছে...'
      : 'Connecting Live Voice...'
    : liveConnected
      ? lang === 'bn'
        ? 'লাইভ ভয়েস চালু'
        : 'Live Voice Active'
      : globalSpeakingName
        ? `${globalSpeakingName} ${lang === 'bn' ? 'বলছে...' : 'speaking...'}`
        : isSpeechListening || globalVoiceEnabled
          ? lang === 'bn'
            ? 'সবসময় শুনছে (Voice Wake)'
            : 'Always Listening'
          : isSending
            ? lang === 'bn'
              ? 'প্রসেস হচ্ছে...'
              : 'Processing...'
            : lang === 'bn'
              ? 'অ্যাডজাস্টেবল ফ্লোটিং অ্যাসিস্ট্যান্ট'
              : 'Floating Assistant Ready';

  const recentTurns = messages.slice(-4);
  const liveDisplayText =
    liveTranscript ||
    (liveSpeechInterim ? `"${liveSpeechInterim}"` : '') ||
    globalLastReply;

  const pipContent = pipHostEl
    ? createPortal(
        <div
          className="h-screen flex flex-col bg-[#050811] text-slate-100 select-none overflow-hidden"
          style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
        >
          {/* Header */}
          <div className="px-3 py-2.5 border-b border-white/10 bg-[#0A101F] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <PersonaAvatar personaId={personaId} size="sm" className="!w-7 !h-7 !rounded-full" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {persona.name} · Over-Display
                </div>
                <div className="text-[10px] text-slate-400 truncate">{statusText}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (pipWindow && !pipWindow.closed) pipWindow.close();
                setPipWindow(null);
                setPipHostEl(null);
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="Close floating window"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Core Persona Quick Switcher */}
          <div className="px-2.5 py-2 border-b border-white/10 flex items-center gap-1 overflow-x-auto shrink-0 bg-[#070C18]">
            {CORE_PERSONA_IDS.map((pid) => {
              const p = PERSONAS[pid];
              const active = pid === personaId;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => onSwitchPersona(pid)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'text-white'
                      : 'text-slate-400 hover:text-white bg-white/5'
                  }`}
                  style={
                    active
                      ? { backgroundColor: p.accentHex }
                      : undefined
                  }
                >
                  {p.name}
                </button>
              );
            })}
          </div>

          {/* 3-Mode Voice Tone Switcher (Zara & Friday) */}
          {(personaId === 'maya' || personaId === 'friday' || personaId === 'custom') && onChangeVoiceMood && (
            <div className="px-2.5 py-1.5 border-b border-white/10 grid grid-cols-3 gap-1 shrink-0 bg-[#050811]">
              {(
                [
                  { id: 'assistant', en: 'Assistant', bn: 'অ্যাসিস্ট্যান্ট' },
                  { id: 'girlfriend', en: 'Girlfriend', bn: 'গার্লফ্রেন্ড' },
                  { id: 'friend', en: 'Friend', bn: 'ফ্রেন্ড' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeVoiceMood(m.id)}
                  className={`py-1 rounded text-[10px] font-medium transition-colors truncate ${
                    voiceMood === m.id
                      ? m.id === 'girlfriend'
                        ? 'bg-rose-600 text-white'
                        : m.id === 'friend'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-white bg-white/5'
                  }`}
                >
                  {lang === 'bn' ? m.bn : m.en}
                </button>
              ))}
            </div>
          )}

          {/* Quick Voice Controls */}
          <div className="px-3 py-2 border-b border-white/10 grid grid-cols-2 gap-1.5 shrink-0 bg-[#070C18]">
            <button
              type="button"
              onClick={onToggleGlobalVoice}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                globalVoiceEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
              }`}
            >
              {globalVoiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
              <span>{globalVoiceEnabled ? 'Voice ON' : 'Voice Wake'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLiveSession}
              disabled={liveConnecting}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                liveConnected
                  ? 'bg-rose-600 text-white'
                  : 'border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
              }`}
            >
              {liveConnected ? <PhoneOff className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
              <span>{liveConnected ? 'Stop Live' : 'Live Voice'}</span>
            </button>
          </div>

          {/* Transcript / Chat Feed */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
            {liveDisplayText && (
              <div className="p-2 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-200 text-[11px]">
                {liveDisplayText}
              </div>
            )}
            {recentTurns.length === 0 ? (
              <div className="text-center text-slate-400 py-8 text-[11px]">
                {lang === 'bn'
                  ? 'যেকোনো ফোল্ডার বা অ্যাপের ওপর রেখে কথা বলুন বা নিচে কমান্ড লিখুন।'
                  : 'Keep this window above any folder or app and talk or type commands anytime.'}
              </div>
            ) : (
              recentTurns.map((m) => (
                <div
                  key={m.id}
                  className={`p-2 rounded-lg ${
                    m.role === 'user'
                      ? 'bg-sky-600/20 border border-sky-500/30 text-white ml-4'
                      : 'bg-[#0A101F] border border-white/10 text-slate-200 mr-4'
                  }`}
                >
                  <div className="text-[10px] text-slate-400 mb-0.5">
                    {m.role === 'user' ? 'You' : m.agentName || persona.name}
                  </div>
                  <div className="whitespace-pre-wrap break-words leading-relaxed">{m.text}</div>
                </div>
              ))
            )}
          </div>

          {/* Quick Command Input */}
          <form
            onSubmit={handleSubmitQuick}
            className="p-2.5 border-t border-white/10 bg-[#0A101F] flex items-center gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'যেকোনো কাজের কমান্ড লিখুন...'
                  : `Command ${persona.name}...`
              }
              className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-[#050811] border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={!quickInput.trim() || isSending}
              className="p-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white shrink-0"
              aria-label="Send command"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>,
        pipHostEl
      )
    : null;

  if (!visible) {
    return pipContent;
  }

  return (
    <>
      {pipContent}

      {/* Floating Draggable Orb + Smart Popover Card */}
      <div
        className="fixed z-50"
        style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      >
        {/* Expanded Floating Mini-Assistant Panel */}
        {expanded && (
          <div
            className={`absolute ${openRightSide ? 'left-0' : 'right-0'} ${
              openDownward ? 'top-16' : 'bottom-16'
            } w-[min(340px,calc(100vw-24px))] rounded-2xl border border-white/15 bg-[#070C18]/95 backdrop-blur-md shadow-2xl overflow-hidden`}
          >
            {/* Card Header */}
            <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#0A101F] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PersonaAvatar personaId={personaId} size="sm" className="!w-7 !h-7 !rounded-full" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    {persona.name} · Over-Display
                  </div>
                  <div className="text-[11px] text-slate-400 truncate flex items-center gap-1">
                    {globalSpeakingName && <Volume2 className="w-3 h-3 text-sky-400 shrink-0" />}
                    <span className="truncate">{statusText}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {globalSpeakingName && onStopSpeaking && (
                  <button
                    type="button"
                    onClick={onStopSpeaking}
                    className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold animate-pulse"
                    title={lang === 'bn' ? 'কথা বলা থামাও' : 'Stop speaking'}
                  >
                    {lang === 'bn' ? 'থামাও' : 'STOP'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onToggleVisible(false);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  title={lang === 'bn' ? 'আইকন লুকান' : 'Hide floating icon'}
                  aria-label="Hide floating icon"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Minimize floating menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Instant Persona Switcher */}
            <div className="px-3 py-2 border-b border-white/10 flex items-center gap-1 overflow-x-auto bg-[#050811]">
              {CORE_PERSONA_IDS.map((pid) => {
                const p = PERSONAS[pid];
                const active = pid === personaId;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => onSwitchPersona(pid)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active ? 'text-white' : 'text-slate-400 hover:text-white bg-white/5'
                    }`}
                    style={active ? { backgroundColor: p.accentHex } : undefined}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            {/* 3-Mode Voice Tone Switcher (Zara & Friday) */}
            {(personaId === 'maya' || personaId === 'friday' || personaId === 'custom') && onChangeVoiceMood && (
              <div className="px-3 py-1.5 border-b border-white/10 grid grid-cols-3 gap-1 bg-[#070C18]">
                {(
                  [
                    { id: 'assistant', en: 'Assistant', bn: 'অ্যাসিস্ট্যান্ট' },
                    { id: 'girlfriend', en: 'Girlfriend', bn: 'গার্লফ্রেন্ড' },
                    { id: 'friend', en: 'Friend', bn: 'ফ্রেন্ড' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeVoiceMood(m.id)}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-medium transition-colors truncate ${
                      voiceMood === m.id
                        ? m.id === 'girlfriend'
                          ? 'bg-rose-600 text-white'
                          : m.id === 'friend'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white bg-white/5'
                    }`}
                  >
                    {lang === 'bn' ? m.bn : m.en}
                  </button>
                ))}
              </div>
            )}

            {/* Voice + Desktop Over-Display Action Row */}
            <div className="p-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onToggleGlobalVoice}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                    globalVoiceEnabled
                      ? 'bg-emerald-600 text-white'
                      : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {globalVoiceEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                  <span>{globalVoiceEnabled ? (lang === 'bn' ? 'ভয়েস চালু' : 'Voice ON') : 'Voice Wake'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleLiveSession}
                  disabled={liveConnecting}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                    liveConnected
                      ? 'bg-rose-600 text-white'
                      : 'border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                  }`}
                >
                  {liveConnected ? <PhoneOff className="w-3.5 h-3.5" /> : <Radio className="w-3.5 h-3.5" />}
                  <span>{liveConnected ? (lang === 'bn' ? 'লাইভ বন্ধ' : 'Stop Live') : 'Live Voice'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void openDesktopPipWindow()}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                    pipWindow && !pipWindow.closed
                      ? 'bg-sky-600 text-white'
                      : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <PictureInPicture2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{pipWindow && !pipWindow.closed ? 'Close PiP' : 'Float Over PC'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setExpanded(false);
                    onOpenPcControl();
                  }}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 text-xs font-medium whitespace-nowrap transition-colors"
                >
                  <Laptop className="w-3.5 h-3.5 shrink-0 text-sky-400" />
                  <span>{lang === 'bn' ? 'পিসি হাব / ওভারলে' : 'PC Host & Orb'}</span>
                </button>
              </div>

              {pipNotice && (
                <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-200 leading-relaxed">
                  {pipNotice}
                </div>
              )}

              {liveDisplayText && (
                <div className="p-2.5 rounded-xl border border-white/10 bg-[#050811] text-xs text-slate-200 max-h-24 overflow-y-auto leading-relaxed">
                  {liveDisplayText}
                </div>
              )}

              {/* Quick Command Bar */}
              <form onSubmit={handleSubmitQuick} className="flex items-center gap-2 pt-0.5">
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'যেকোনো জায়গা থেকে কমান্ড দিন...'
                      : `Ask ${persona.name} anything...`
                  }
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-white/15 bg-[#050811] text-xs text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={!quickInput.trim() || isSending}
                  className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white shrink-0"
                  aria-label="Send quick command"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Draggable Circular Floating Icon */}
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          aria-label={`${persona.name} floating assistant`}
          title={
            lang === 'bn'
              ? `${persona.name} ভাসমান অ্যাসিস্ট্যান্ট — ড্র্যাগ করুন বা ট্যাপ করে কমান্ড দিন`
              : `${persona.name} Over-Display Orb — drag anywhere or tap for voice & PC float`
          }
          className="relative w-[52px] h-[52px] rounded-full flex items-center justify-center bg-[#070C18] border-2 shadow-xl touch-none select-none transition-transform duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          style={{
            borderColor: accent,
            boxShadow: isActiveAudio
              ? `0 0 22px ${accent}75, 0 8px 24px rgba(0,0,0,0.55)`
              : `0 6px 20px rgba(0,0,0,0.55)`,
          }}
        >
          {isActiveAudio && (
            <span
              className="absolute inset-[-5px] rounded-full border animate-ping opacity-50 pointer-events-none"
              style={{ borderColor: accent }}
            />
          )}
          <PersonaAvatar
            personaId={personaId}
            size="md"
            className="!w-10 !h-10 !rounded-full !border-0 pointer-events-none"
          />
          <span
            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#0A101F] border border-white/20 flex items-center justify-center text-white pointer-events-none"
          >
            {liveConnected || isSpeechListening || globalVoiceEnabled ? (
              <Mic className="w-2.5 h-2.5 text-emerald-400" />
            ) : (
              <MonitorUp className="w-2.5 h-2.5 text-sky-400" />
            )}
          </span>
        </button>
      </div>
    </>
  );
};
