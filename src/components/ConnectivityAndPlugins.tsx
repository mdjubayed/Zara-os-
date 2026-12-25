import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Chrome,
  Download,
  Loader2,
  MessageCircle,
  Phone,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { LanguageCode, PluginSkillItem } from '../types/maya';

interface ConnectivityProps {
  mode: 'connectivity' | 'communication';
  lang: LanguageCode;
  answerLang?: LanguageCode;
  personaPrompt: string;
  aiEngineConfig?: Record<string, unknown>;
  onQuickChatPrompt: (prompt: string) => void;
}

export const ConnectivityAndCommsView: React.FC<ConnectivityProps> = ({
  mode,
  lang,
  answerLang = 'bn',
  personaPrompt,
  aiEngineConfig,
  onQuickChatPrompt,
}) => {
  const [botToken, setBotToken] = useState('');
  const [botInfo, setBotInfo] = useState<{ username: string; first_name: string } | null>(null);
  const [tgStatus, setTgStatus] = useState('');
  const [tgOffset, setTgOffset] = useState(0);
  const [autoReply, setAutoReply] = useState(true);
  const [tgMessages, setTgMessages] = useState<
    Array<{ updateId: number; sender: string; incomingText: string; replyText?: string }>
  >([]);
  const [polling, setPolling] = useState(false);

  const [draftRecipient, setDraftRecipient] = useState('');
  const [draftTopic, setDraftTopic] = useState('');

  const testTelegramBot = async () => {
    setTgStatus('');
    try {
      const res = await fetch('/api/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        bot?: { username: string; first_name: string };
        error?: string;
      };
      if (!res.ok || !data.ok || !data.bot) {
        setTgStatus(data.error || 'Failed to verify bot token.');
        setBotInfo(null);
        return;
      }
      setBotInfo(data.bot);
      setTgStatus(`Connected to @${data.bot.username}`);
    } catch {
      setTgStatus('Network error testing Telegram token.');
    }
  };

  const pollTelegram = async () => {
    if (!botToken.trim() || polling) return;
    setPolling(true);
    try {
      const res = await fetch('/api/telegram/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          botToken,
          offset: tgOffset,
          autoReply,
          personaPrompt,
          language: answerLang,
          ...(aiEngineConfig || {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        nextOffset?: number;
        messages?: Array<{
          updateId: number;
          sender: string;
          incomingText: string;
          replyText?: string;
        }>;
        error?: string;
      };
      if (data.error) {
        setTgStatus(data.error);
        return;
      }
      if (typeof data.nextOffset === 'number') setTgOffset(data.nextOffset);
      if (data.messages && data.messages.length > 0) {
        setTgMessages((prev) => [...data.messages!, ...prev].slice(0, 30));
      } else {
        setTgStatus('Polled — no new Telegram messages.');
      }
    } finally {
      setPolling(false);
    }
  };

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://zara-os.app';

  if (mode === 'communication') {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-sky-400" />
            <h2 className="text-lg font-semibold">
              {lang === 'bn' ? 'যোগাযোগ ও ড্রাফট কম্পোজার' : 'Communication & Message Drafter'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Draft bilingual WhatsApp, Email, or follow-up call scripts via Zara before sending manually.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={draftRecipient}
              onChange={(e) => setDraftRecipient(e.target.value)}
              placeholder="Recipient name, email, or phone (e.g., 8801XXXXXXXXX)"
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
            <input
              type="text"
              value={draftTopic}
              onChange={(e) => setDraftTopic(e.target.value)}
              placeholder="Message or purpose (e.g., Payment reminder, Meeting)"
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onQuickChatPrompt(
                  `Draft a polite ${lang === 'bn' ? 'Bengali' : 'English'} WhatsApp and email message for ${draftRecipient || 'a client'} regarding: ${draftTopic || 'project update'}.`
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
            >
              <Send className="w-3.5 h-3.5" />
              Generate Draft in Chat
            </button>
            <a
              href={`https://wa.me/${draftRecipient.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(draftTopic || 'Hello!')}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Open in WhatsApp
            </a>
            <a
              href={`mailto:${draftRecipient.includes('@') ? draftRecipient.trim() : ''}?subject=${encodeURIComponent(draftTopic || 'Hello')}&body=${encodeURIComponent(draftTopic || '')}`}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-black/10 dark:border-white/15 hover:bg-white/10 text-xs font-medium"
            >
              <Send className="w-3.5 h-3.5" />
              Open Email App
            </a>
          </div>
        </div>

        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Phone className="w-4 h-4 text-slate-400" />
            Hardware Call Relay Notice
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Direct cellular SIM call answering runs on a paired Android companion or dedicated GSM gateway. In this web PWA, Zara generates call scripts, logs business calls, and manages real-time voice conversations via WebRTC/WebSocket.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {/* Telegram Bot Bridge */}
      <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Telegram Remote Command Relay</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Connect your Telegram Bot Token to poll messages and auto-reply with your active Zara persona.
          </p>
        </div>

        <div className="flex gap-2">
          <input
            type="password"
            value={botToken}
            onChange={(e) => setBotToken(e.target.value)}
            placeholder="Paste Telegram Bot Token (from @BotFather)"
            className="flex-1 px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm font-mono"
          />
          <button
            type="button"
            onClick={testTelegramBot}
            className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium shrink-0"
          >
            Verify
          </button>
        </div>

        {tgStatus && (
          <div className="text-xs text-slate-300 bg-black/20 border border-white/10 rounded-lg px-3 py-2 flex items-center gap-2">
            {botInfo && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
            <span>{tgStatus}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={autoReply}
              onChange={(e) => setAutoReply(e.target.checked)}
            />
            Auto-reply with Active AI Engine
          </label>
          <button
            type="button"
            disabled={!botToken.trim() || polling}
            onClick={pollTelegram}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 text-xs font-medium disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${polling ? 'animate-spin' : ''}`} />
            Sync Updates
          </button>
        </div>

        <div className="space-y-2 max-h-56 overflow-y-auto pt-2 border-t border-black/10 dark:border-white/10">
          {tgMessages.length === 0 ? (
            <p className="text-xs text-slate-500">No polled messages yet.</p>
          ) : (
            tgMessages.map((m) => (
              <div
                key={m.updateId}
                className="rounded-lg border border-white/10 bg-[#050811] p-2.5 text-xs space-y-1"
              >
                <div className="font-semibold text-sky-400">{m.sender}</div>
                <div className="text-slate-200">{m.incomingText}</div>
                {m.replyText && <div className="text-emerald-400">Reply: {m.replyText}</div>}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Cross-Device QR Phone Link */}
      <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-sky-400" />
          <h2 className="text-base font-semibold">Android & Cross-Device QR Sync</h2>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Scan this QR code from your Android phone camera to launch Zara OS as an installable mobile PWA. Sign in with the same Google account to sync memories, chats, tasks, and business data automatically.
        </p>

        <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-[#050811] border border-white/10">
          <div className="p-3 bg-white rounded-xl shrink-0">
            <QRCodeSVG value={appUrl} size={136} />
          </div>
          <div className="space-y-2 text-xs">
            <div className="font-medium text-white">Direct Sync URL</div>
            <div className="font-mono text-slate-400 break-all">{appUrl}</div>
            <div className="text-slate-400">
              After opening on Android Chrome, tap Install App in the top header for full-screen native experience.
            </div>
          </div>
        </div>
      </div>

      {/* Chrome / Edge Manifest V3 Browser Bridge Extension */}
      <div className="xl:col-span-2 rounded-2xl border border-black/10 dark:border-sky-500/25 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Chrome className="w-5 h-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold">
                {lang === 'bn'
                  ? 'Chrome / Edge ব্রাউজার ব্রিজ এক্সটেনশন (Manifest V3)'
                  : 'Chrome / Edge Browser Bridge Extension (Manifest V3)'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bridges open tabs, YouTube play/pause control, and active URL automation directly with your local desktop host (127.0.0.1:3847).
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono">
            MV3 READY
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { name: 'manifest.json', href: '/zara-browser-extension/manifest.json' },
            { name: 'background.js', href: '/zara-browser-extension/background.js' },
            { name: 'popup.html', href: '/zara-browser-extension/popup.html' },
            { name: 'popup.js', href: '/zara-browser-extension/popup.js' },
          ].map((file) => (
            <a
              key={file.name}
              href={file.href}
              download={file.name}
              className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] hover:border-sky-500/40 text-xs font-mono text-slate-800 dark:text-sky-300"
            >
              <span className="truncate">{file.name}</span>
              <Download className="w-3.5 h-3.5 shrink-0" />
            </a>
          ))}
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10 rounded-xl p-3 font-mono leading-relaxed">
          Install once: Save these 4 files into a folder (e.g. <span className="text-sky-400">zara-browser-extension</span>) → open <span className="text-sky-400">chrome://extensions</span> → turn ON Developer Mode → click <span className="text-sky-400">Load unpacked</span> → select that folder.
        </div>
      </div>
    </div>
  );
};

export const PluginsWorkspace: React.FC<{
  lang: LanguageCode;
  plugins: PluginSkillItem[];
  onCreatePlugin: (
    input: Omit<PluginSkillItem, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<void>;
  onTogglePlugin: (id: string, enabled: boolean) => Promise<void>;
  onDeletePlugin: (id: string) => Promise<void>;
  onAiGenerateSkill?: (prompt: string) => Promise<void>;
  onTestSkill?: (id: string) => Promise<void>;
}> = ({
  lang,
  plugins,
  onCreatePlugin,
  onTogglePlugin,
  onDeletePlugin,
  onAiGenerateSkill,
  onTestSkill,
}) => {
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [triggerPrompt, setTriggerPrompt] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiSkillPrompt, setAiSkillPrompt] = useState('');
  const [generatingSkill, setGeneratingSkill] = useState(false);
  const [testingSkillId, setTestingSkillId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !desc.trim() || saving) return;
    setSaving(true);
    try {
      await onCreatePlugin({
        name: name.trim(),
        description: desc.trim(),
        triggerPrompt: triggerPrompt.trim() || undefined,
        category: 'custom',
        enabled: true,
      });
      setName('');
      setDesc('');
      setTriggerPrompt('');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiSkillPrompt.trim() || !onAiGenerateSkill || generatingSkill) return;
    setGeneratingSkill(true);
    try {
      await onAiGenerateSkill(aiSkillPrompt.trim());
      setAiSkillPrompt('');
    } finally {
      setGeneratingSkill(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Self-Writing Tools & Skills Generator */}
      {onAiGenerateSkill && (
        <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#0A101F] to-[#0D1A2B] p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                {lang === 'bn'
                  ? 'Self-Writing Skills (AI নিজে কোড লিখে টুল বানাবে)'
                  : 'Self-Writing Tools & Skills Engine'}
              </h2>
              <p className="text-xs text-slate-300">
                {lang === 'bn'
                  ? 'যেকোনো নতুন কাজের কথা বলুন — AI নিজে জাভাস্ক্রিপ্ট কোড লিখে, টেস্ট করে এবং স্কিল হিসেবে সেভ করবে।'
                  : 'Describe any capability that does not exist yet — AI writes the code, tests it in sandbox, and saves it as a live runnable skill.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleGenerateSkill} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={aiSkillPrompt}
              onChange={(e) => setAiSkillPrompt(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'যেমন: আমার জন্য একটি GST / VAT ক্যালকুলেটর ও ডিসকাউন্ট টুল বানাও...'
                  : 'e.g., Write a runnable EMI & compound interest calculator skill and test it...'
              }
              className="flex-1 min-w-[240px] px-3.5 py-2.5 rounded-xl border border-white/15 bg-[#050811] text-sm text-white"
            />
            <button
              type="submit"
              disabled={generatingSkill || !aiSkillPrompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold shrink-0"
            >
              {generatingSkill ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{generatingSkill ? 'Writing & Testing...' : 'AI Write & Test Skill'}</span>
            </button>
          </form>
        </div>
      )}

      <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Plug className="w-5 h-5 text-sky-400" />
          <h2 className="text-lg font-semibold">
            {lang === 'bn' ? 'প্লাগইন ও কাস্টম এআই স্কিল' : 'Plugins & Custom AI Skills'}
          </h2>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Skill Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Bengali Invoice Helper"
              className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Description</label>
            <input
              type="text"
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="What this skill does..."
              className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={triggerPrompt}
              onChange={(e) => setTriggerPrompt(e.target.value)}
              placeholder="System instruction rule..."
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Skill
            </button>
          </div>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {plugins.map((plg) => (
          <div
            key={plg.id}
            className="rounded-xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-4 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold truncate">{plg.name}</span>
                  {plg.testStatus && (
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                        plg.testStatus === 'passed'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : plg.testStatus === 'failed'
                            ? 'bg-rose-500/15 text-rose-400'
                            : 'bg-slate-500/15 text-slate-400'
                      }`}
                    >
                      {plg.testStatus.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{plg.description}</div>
                {plg.triggerPrompt && (
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    Rule: {plg.triggerPrompt}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {plg.code && onTestSkill && (
                  <button
                    type="button"
                    disabled={testingSkillId === plg.id}
                    onClick={async () => {
                      setTestingSkillId(plg.id);
                      try {
                        await onTestSkill(plg.id);
                      } finally {
                        setTestingSkillId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
                  >
                    <Play className="w-3 h-3" />
                    {testingSkillId === plg.id ? 'Testing...' : 'Run'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onTogglePlugin(plg.id, !plg.enabled)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    plg.enabled ? 'bg-emerald-600 text-white' : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {plg.enabled ? 'Enabled' : 'Paused'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePlugin(plg.id)}
                  className="p-1.5 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {plg.code && (
              <details className="text-[11px]">
                <summary className="cursor-pointer text-sky-400 font-mono">
                  View {plg.codeLang || 'js'} code{plg.lastOutput ? ` · Output: ${plg.lastOutput.slice(0, 40)}` : ''}
                </summary>
                <pre className="mt-1.5 p-2.5 rounded-lg bg-[#050811] border border-white/10 text-slate-300 overflow-x-auto max-h-40 font-mono">
                  {plg.code}
                </pre>
                {plg.lastOutput && (
                  <div className="mt-1.5 p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 font-mono">
                    Output: {plg.lastOutput}
                  </div>
                )}
              </details>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
