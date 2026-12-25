import React, { useEffect, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  Fan,
  HardDrive,
  Home,
  Keyboard,
  Lightbulb,
  ListChecks,
  Loader2,
  Mail,
  OctagonX,
  Play,
  Plus,
  Power,
  RefreshCw,
  ScrollText,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  Wind,
  X,
} from 'lucide-react';
import type { AuditCategory, AuditLogEntry } from '../lib/auditLog';
import { exportAuditLogCsv, exportAuditLogJson } from '../lib/auditLog';
import type {
  GoalPlanRun,
  ScheduledReminder,
  SmartHomeDevice,
  SystemHealthSnapshot,
} from '../lib/commandData';
import { buildMorningBriefingText, exportReminderIcs } from '../lib/commandData';
import type { AgentTaskItem, LanguageCode, MemoryItem } from '../types/maya';

export type CommandCenterTab =
  | 'log'
  | 'planner'
  | 'briefing'
  | 'calendar'
  | 'vision'
  | 'smarthome';

interface CommandCenterDrawerProps {
  open: boolean;
  initialTab?: CommandCenterTab;
  lang: LanguageCode;
  userName: string;
  personaName: string;
  auditEntries: AuditLogEntry[];
  onClearAudit: () => void;
  health: SystemHealthSnapshot;
  tasks: AgentTaskItem[];
  memories: MemoryItem[];
  reminders: ScheduledReminder[];
  onAddReminder: (item: Omit<ScheduledReminder, 'id' | 'completed' | 'createdAtMs'>) => void;
  onToggleReminder: (id: string) => void;
  onDeleteReminder: (id: string) => void;
  smartDevices: SmartHomeDevice[];
  onAddSmartDevice: (dev: Omit<SmartHomeDevice, 'id' | 'createdAtMs' | 'lastKnownState'>) => void;
  onDeleteSmartDevice: (id: string) => void;
  onToggleSmartDevice: (dev: SmartHomeDevice, action: 'turn_on' | 'turn_off') => Promise<void>;
  goalRun: GoalPlanRun | null;
  goalRunning: boolean;
  onStartGoalPlan: (goal: string) => Promise<void>;
  onEmergencyStop: () => void;
  onSpeakText: (text: string) => void;
  onAnalyzeScreen: (question: string) => Promise<{ ok: boolean; analysis?: string; previewUrl?: string; error?: string }>;
  onQuickChat: (prompt: string) => void;
  onClose: () => void;
}

export const CommandCenterDrawer: React.FC<CommandCenterDrawerProps> = ({
  open,
  initialTab = 'log',
  lang,
  userName,
  personaName,
  auditEntries,
  onClearAudit,
  health,
  tasks,
  memories,
  reminders,
  onAddReminder,
  onToggleReminder,
  onDeleteReminder,
  smartDevices,
  onAddSmartDevice,
  onDeleteSmartDevice,
  onToggleSmartDevice,
  goalRun,
  goalRunning,
  onStartGoalPlan,
  onEmergencyStop,
  onSpeakText,
  onAnalyzeScreen,
  onQuickChat,
  onClose,
}) => {
  const [tab, setTab] = useState<CommandCenterTab>(initialTab);
  const [logFilter, setLogFilter] = useState<'all' | AuditCategory>('all');
  const [goalInput, setGoalInput] = useState('');

  // Calendar / Reminder state
  const [remTitle, setRemTitle] = useState('');
  const [remTime, setRemTime] = useState(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [remDaily, setRemDaily] = useState(false);
  const [remNotes, setRemNotes] = useState('');

  // Screen Vision state
  const [visionQuestion, setVisionQuestion] = useState('');
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState('');
  const [visionPreview, setVisionPreview] = useState('');
  const [visionError, setVisionError] = useState('');

  // Smart Home state
  const [shName, setShName] = useState('');
  const [shKind, setShKind] = useState<SmartHomeDevice['kind']>('light');
  const [shProvider, setShProvider] = useState<SmartHomeDevice['provider']>('homeassistant');
  const [shBaseUrl, setShBaseUrl] = useState('');
  const [shEntityId, setShEntityId] = useState('');
  const [shToken, setShToken] = useState('');
  const [shWebhookUrl, setShWebhookUrl] = useState('');
  const [shBusyId, setShBusyId] = useState<string | null>(null);

  // Desktop Hotkey state
  const [hotkey, setHotkey] = useState('CommandOrControl+Shift+Space');
  const [hotkeyMsg, setHotkeyMsg] = useState('');
  const isElectron = typeof window !== 'undefined' && Boolean(window.zaraDesktop?.isElectron);

  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open || !window.zaraDesktop?.getVoiceHotkey) return;
    void window.zaraDesktop.getVoiceHotkey().then((hk) => {
      if (hk) setHotkey(hk);
    });
  }, [open]);

  if (!open) return null;

  const briefingText = buildMorningBriefingText({
    lang,
    userName,
    personaName,
    tasks,
    reminders,
    memories,
    health,
  });

  const filteredLogs =
    logFilter === 'all' ? auditEntries : auditEntries.filter((e) => e.category === logFilter);

  const tabs: Array<{ id: CommandCenterTab; label: string; icon: React.ReactNode }> = [
    { id: 'log', label: lang === 'bn' ? 'স্থায়ী লগ' : 'Audit Log', icon: <ScrollText className="w-3.5 h-3.5" /> },
    { id: 'planner', label: lang === 'bn' ? 'টাস্ক প্ল্যানার' : 'Goal Planner', icon: <ListChecks className="w-3.5 h-3.5" /> },
    { id: 'briefing', label: lang === 'bn' ? 'সকালের ব্রিফিং' : 'Briefing', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'calendar', label: lang === 'bn' ? 'ক্যালেন্ডার' : 'Calendar', icon: <Calendar className="w-3.5 h-3.5" /> },
    { id: 'vision', label: lang === 'bn' ? 'স্ক্রিন দেখা' : 'Screen Vision', icon: <Eye className="w-3.5 h-3.5" /> },
    { id: 'smarthome', label: lang === 'bn' ? 'স্মার্ট হোম ও কি' : 'Smart Home', icon: <Home className="w-3.5 h-3.5" /> },
  ];

  const handleRunVision = async () => {
    setVisionLoading(true);
    setVisionError('');
    try {
      const res = await onAnalyzeScreen(visionQuestion.trim());
      if (res.previewUrl) setVisionPreview(res.previewUrl);
      if (res.ok && res.analysis) {
        setVisionResult(res.analysis);
      } else {
        setVisionError(res.error || 'Could not analyze screen.');
      }
    } finally {
      setVisionLoading(false);
    }
  };

  const handleSaveHotkey = async () => {
    if (!window.zaraDesktop?.setVoiceHotkey) return;
    setHotkeyMsg('');
    const result = await window.zaraDesktop.setVoiceHotkey(hotkey.trim());
    setHotkeyMsg(
      result.ok
        ? `Saved global shortcut: ${result.accelerator}`
        : result.error || 'Failed to register hotkey.'
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl border border-sky-500/30 bg-[#070C18] shadow-2xl flex flex-col overflow-hidden text-slate-100">
        {/* Header */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#0A101F]">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold truncate">
              {lang === 'bn' ? 'Zara Command Center (JARVIS Suite)' : 'Zara Command Center'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onEmergencyStop}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              title="Stop all AI, voice, automation, and planner tasks immediately"
            >
              <OctagonX className="w-3.5 h-3.5" />
              <span>STOP ALL</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300"
              aria-label="Close Command Center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-3 pt-2 pb-1 border-b border-white/10 flex items-center gap-1.5 overflow-x-auto bg-[#050811]">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-sky-500/20 border border-sky-500/40 text-sky-300'
                  : 'border border-transparent text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'log' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'pc', 'ai', 'voice', 'vision', 'planner', 'reminder', 'alert', 'smarthome', 'security'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setLogFilter(cat)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono uppercase ${
                        logFilter === cat
                          ? 'bg-sky-600 text-white'
                          : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => exportAuditLogCsv(filteredLogs)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => exportAuditLogJson(filteredLogs)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" /> JSON
                  </button>
                  <button
                    type="button"
                    onClick={onClearAudit}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-[55vh] overflow-y-auto">
                {filteredLogs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">
                    {lang === 'bn'
                      ? 'এখনো কোনো লগ জমা হয়নি। যেকোনো কাজ করলে এখানে স্থায়ীভাবে সেভ থাকবে।'
                      : 'No logged actions yet. Every PC, AI, alert, and safety action is permanently recorded here.'}
                  </p>
                ) : (
                  filteredLogs.map((entry) => (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-white/10 bg-[#0A101F] px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3"
                    >
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {new Date(entry.ts).toLocaleString()}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] uppercase shrink-0 w-fit ${
                          entry.status === 'ok'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : entry.status === 'stopped' || entry.status === 'blocked'
                              ? 'bg-amber-500/15 text-amber-300'
                              : entry.status === 'error'
                                ? 'bg-rose-500/15 text-rose-400'
                                : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {entry.category} · {entry.status}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-white">{entry.action}</span>
                        {entry.detail && (
                          <span className="text-slate-400"> — {entry.detail}</span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'planner' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-500/25 bg-[#0A101F] p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">
                    {lang === 'bn'
                      ? 'মাল্টি-স্টেপ গোল প্ল্যানার (ভুল হলে অটো রিট্রাই)'
                      : 'Multi-Step Goal Planner with Auto-Retry'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {lang === 'bn'
                      ? 'যেকোনো বড় কাজ লিখুন — AI ধাপে ধাপে ভাগ করবে, একে একে শেষ করবে, কোনো ধাপ ব্যর্থ হলে আবার চেষ্টা করবে।'
                      : 'Give a large goal — Zara breaks it into steps, executes sequentially, retries failures automatically, and respects STOP ALL.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'যেমন: আমার নতুন প্রজেক্টের মার্কেটিং প্ল্যান, পোস্ট ড্রাফট ও চেকলিস্ট তৈরি করো'
                        : 'e.g., Build a launch plan, social post drafts, and checklist for my new product'
                    }
                    className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-white/15 bg-[#050811] text-sm"
                  />
                  <button
                    type="button"
                    disabled={goalRunning || !goalInput.trim()}
                    onClick={() => void onStartGoalPlan(goalInput.trim())}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {goalRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{goalRunning ? 'Running...' : lang === 'bn' ? 'প্ল্যান ও শুরু করুন' : 'Plan & Run'}</span>
                  </button>
                </div>
              </div>

              {goalRun && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">Goal: {goalRun.goal}</span>
                    <span className="font-mono uppercase text-sky-400">{goalRun.status}</span>
                  </div>
                  {goalRun.steps.map((step, idx) => (
                    <div
                      key={step.id}
                      className="rounded-xl border border-white/10 bg-[#0A101F] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="font-semibold flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center font-mono text-[10px]">
                            {idx + 1}
                          </span>
                          <span>{step.title}</span>
                        </div>
                        <span
                          className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded ${
                            step.status === 'done'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : step.status === 'running'
                                ? 'bg-sky-500/20 text-sky-300'
                                : step.status === 'failed'
                                  ? 'bg-rose-500/15 text-rose-400'
                                  : step.status === 'stopped'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-white/5 text-slate-400'
                          }`}
                        >
                          {step.status} · try {step.attempts}/{step.maxRetries}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">{step.prompt}</p>
                      {step.output && (
                        <div className="text-xs text-emerald-200 bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2 whitespace-pre-wrap max-h-36 overflow-y-auto">
                          {step.output}
                        </div>
                      )}
                      {step.error && (
                        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg p-2">
                          {step.error}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'briefing' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-white/10 bg-[#0A101F] p-3">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Activity className="w-3 h-3 text-sky-400" /> RAM
                  </div>
                  <div className="text-lg font-bold mt-0.5">
                    {health.ramUsedPct !== null ? `${health.ramUsedPct}%` : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0A101F] p-3">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <HardDrive className="w-3 h-3 text-emerald-400" /> Disk / Storage
                  </div>
                  <div className="text-lg font-bold mt-0.5">
                    {health.diskUsedPct !== null
                      ? `${health.diskUsedPct}%`
                      : health.browserStoragePct !== null
                        ? `${health.browserStoragePct}%`
                        : '—'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0A101F] p-3">
                  <div className="text-[10px] text-slate-400 flex items-center gap-1">
                    <BatteryCharging className="w-3 h-3 text-amber-400" /> Battery
                  </div>
                  <div className="text-lg font-bold mt-0.5">
                    {health.batteryPct !== null
                      ? `${health.batteryPct}%${health.isCharging ? ' ⚡' : ''}`
                      : 'AC / N/A'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#0A101F] p-3">
                  <div className="text-[10px] text-slate-400">Network</div>
                  <div className={`text-lg font-bold mt-0.5 ${health.online ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {health.online ? 'Online' : 'Offline'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-sky-500/30 bg-[#0A101F] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {lang === 'bn' ? 'আজকের সকালের ব্রিফিং' : "Today's Morning Briefing"}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSpeakText(briefingText)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'পড়ে শোনাও' : 'Speak Briefing'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onQuickChat(
                          lang === 'bn'
                            ? `এই ব্রিফিংয়ের ওপর ভিত্তি করে আজকের সেরা ৩টি অগ্রাধিকার বলে দাও:\n${briefingText}`
                            : `Based on this briefing, suggest my top 3 priorities today:\n${briefingText}`
                        );
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/10 text-xs"
                    >
                      <Sparkles className="w-3.5 h-3.5" /> AI Priority Plan
                    </button>
                  </div>
                </div>
                <pre className="whitespace-pre-wrap text-sm text-slate-200 font-sans leading-relaxed bg-[#050811] rounded-lg p-3 border border-white/10">
                  {briefingText}
                </pre>
              </div>
            </div>
          )}

          {tab === 'calendar' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#0A101F] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">
                    {lang === 'bn' ? 'নির্দিষ্ট সময়ের কাজ ও ইভেন্ট' : 'Scheduled Tasks, Reminders & Calendar'}
                  </h3>
                  <div className="flex items-center gap-2">
                    <a
                      href="https://mail.google.com/mail/u/0/#inbox?compose=new"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 hover:bg-white/10 text-xs"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-400" /> Gmail
                    </a>
                    <a
                      href="https://calendar.google.com/calendar/r/eventedit"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/15 hover:bg-white/10 text-xs"
                    >
                      <Calendar className="w-3.5 h-3.5 text-emerald-400" /> Google Calendar
                    </a>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={remTitle}
                    onChange={(e) => setRemTitle(e.target.value)}
                    placeholder={lang === 'bn' ? 'কাজের নাম (যেমন: ক্লায়েন্ট মিটিং)' : 'Event or reminder title...'}
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-sm"
                  />
                  <input
                    type="datetime-local"
                    value={remTime}
                    onChange={(e) => setRemTime(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    type="text"
                    value={remNotes}
                    onChange={(e) => setRemNotes(e.target.value)}
                    placeholder={lang === 'bn' ? 'নোট (ঐচ্ছিক)...' : 'Notes (optional)...'}
                    className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#050811] text-xs"
                  />
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={remDaily}
                      onChange={(e) => setRemDaily(e.target.checked)}
                    />
                    {lang === 'bn' ? 'প্রতিদিন' : 'Repeat daily'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (!remTitle.trim() || !remTime) return;
                      onAddReminder({
                        title: remTitle.trim(),
                        datetimeIso: remTime,
                        repeatDaily: remDaily,
                        notes: remNotes.trim() || undefined,
                      });
                      setRemTitle('');
                      setRemNotes('');
                    }}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {reminders.length === 0 ? (
                  <p className="text-xs text-slate-500 py-6 text-center">
                    {lang === 'bn'
                      ? 'কোনো রিমাইন্ডার বা ইভেন্ট নেই। সময় হলে Zara নিজে ভয়েস দিয়ে জানাবে।'
                      : 'No scheduled events yet. Zara speaks an alert when a reminder becomes due.'}
                  </p>
                ) : (
                  reminders.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-white/10 bg-[#0A101F] px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onToggleReminder(r.id)}
                          className={`p-1 rounded-full border ${
                            r.completed
                              ? 'border-emerald-500 text-emerald-400'
                              : 'border-white/20 text-slate-500 hover:text-white'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <div className={`font-semibold truncate ${r.completed ? 'line-through text-slate-500' : 'text-white'}`}>
                            {r.title}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {new Date(r.datetimeIso).toLocaleString()} {r.repeatDaily ? '· Daily' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => exportReminderIcs(r)}
                          className="px-2 py-1 rounded border border-white/10 hover:bg-white/10 text-[11px]"
                        >
                          .ics
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteReminder(r.id)}
                          className="p-1 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'vision' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-sky-500/25 bg-[#0A101F] p-4 space-y-3">
                <h3 className="text-sm font-semibold">
                  {lang === 'bn'
                    ? 'স্ক্রিন দেখে বোঝা (Screen Vision Analyzer)'
                    : 'Screen Vision Analyzer'}
                </h3>
                <p className="text-xs text-slate-400">
                  {lang === 'bn'
                    ? 'আপনার পিসির ডেস্কটপ (local host চালু থাকলে) অথবা ব্রাউজার স্ক্রিন ক্যাপচার করে কোথায় কী আছে, কোনো error আছে কিনা ও পরের কাজ কী তা বলে দেবে।'
                    : 'Captures your desktop (via local bridge) or browser tab/screen and identifies visible apps, UI elements, errors, and next actions.'}
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={visionQuestion}
                    onChange={(e) => setVisionQuestion(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'ঐচ্ছিক প্রশ্ন: যেমন "এই error-এর সমাধান কী?"'
                        : 'Optional question: e.g. "What button should I click?"'
                    }
                    className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-white/15 bg-[#050811] text-sm"
                  />
                  <button
                    type="button"
                    disabled={visionLoading}
                    onClick={() => void handleRunVision()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold"
                  >
                    {visionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{visionLoading ? 'Analyzing...' : lang === 'bn' ? 'স্ক্রিন দেখুন ও বুঝুন' : 'Capture & Analyze'}</span>
                  </button>
                </div>
              </div>

              {visionError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                  {visionError}
                </div>
              )}
              {visionPreview && (
                <img
                  src={visionPreview}
                  alt="Captured screen"
                  className="w-full max-h-64 object-contain rounded-xl border border-white/10 bg-black"
                />
              )}
              {visionResult && (
                <div className="rounded-xl border border-emerald-500/30 bg-[#0A101F] p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-400">Analysis</span>
                    <button
                      type="button"
                      onClick={() => onSpeakText(visionResult)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs"
                    >
                      <Volume2 className="w-3 h-3" /> Read Aloud
                    </button>
                  </div>
                  <div className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {visionResult}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'smarthome' && (
            <div className="space-y-4">
              {/* Global Desktop Push-to-Talk Hotkey */}
              <div className="rounded-xl border border-white/10 bg-[#0A101F] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Keyboard className="w-4 h-4 text-sky-400" />
                  <span>
                    {lang === 'bn'
                      ? 'যেকোনো অ্যাপ থেকে শর্টকাট কি দিয়ে কথা বলা (Desktop Hotkey)'
                      : 'System-Wide Global Push-to-Talk Hotkey'}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  {isElectron
                    ? 'Works from any Windows app! Press your shortcut to summon Zara & toggle voice, or Ctrl+Shift+X to trigger STOP ALL.'
                    : 'Active inside the installed Zara OS Desktop (.exe). Default shortcut: Ctrl+Shift+Space (Voice) and Ctrl+Shift+X (STOP ALL).'}
                </p>
                {isElectron && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={hotkey}
                      onChange={(e) => setHotkey(e.target.value)}
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveHotkey()}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                    >
                      Save Shortcut
                    </button>
                  </div>
                )}
                {hotkeyMsg && <div className="text-xs text-emerald-400">{hotkeyMsg}</div>}
              </div>

              {/* Real Smart Home Device Manager */}
              <div className="rounded-xl border border-white/10 bg-[#0A101F] p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-semibold">
                    {lang === 'bn'
                      ? 'স্মার্ট হোম কন্ট্রোল (Home Assistant / Webhook)'
                      : 'Smart Home Bridge (Home Assistant / Webhook)'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Connect real smart lights, fans, AC, or switches via your Home Assistant server or custom HTTP webhook.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={shName}
                    onChange={(e) => setShName(e.target.value)}
                    placeholder="Device name (e.g., Bedroom Light)"
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs"
                  />
                  <select
                    value={shKind}
                    onChange={(e) => setShKind(e.target.value as SmartHomeDevice['kind'])}
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs"
                  >
                    <option value="light">Light</option>
                    <option value="fan">Fan</option>
                    <option value="ac">AC</option>
                    <option value="switch">Switch / Plug</option>
                  </select>
                  <select
                    value={shProvider}
                    onChange={(e) => setShProvider(e.target.value as SmartHomeDevice['provider'])}
                    className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs"
                  >
                    <option value="homeassistant">Home Assistant REST</option>
                    <option value="webhook">Custom Webhook URL</option>
                  </select>
                </div>

                {shProvider === 'homeassistant' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={shBaseUrl}
                      onChange={(e) => setShBaseUrl(e.target.value)}
                      placeholder="http://homeassistant.local:8123"
                      className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={shEntityId}
                      onChange={(e) => setShEntityId(e.target.value)}
                      placeholder="light.bedroom"
                      className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                    <input
                      type="password"
                      value={shToken}
                      onChange={(e) => setShToken(e.target.value)}
                      placeholder="Long-lived access token"
                      className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={shWebhookUrl}
                      onChange={(e) => setShWebhookUrl(e.target.value)}
                      placeholder="https://your-webhook.example/toggle"
                      className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                    <input
                      type="password"
                      value={shToken}
                      onChange={(e) => setShToken(e.target.value)}
                      placeholder="Optional Bearer token"
                      className="px-3 py-2 rounded-lg border border-white/15 bg-[#050811] text-xs font-mono"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (!shName.trim()) return;
                    if (shProvider === 'homeassistant' && (!shBaseUrl.trim() || !shEntityId.trim())) return;
                    if (shProvider === 'webhook' && !shWebhookUrl.trim()) return;
                    onAddSmartDevice({
                      name: shName.trim(),
                      kind: shKind,
                      provider: shProvider,
                      baseUrl: shBaseUrl.trim() || undefined,
                      entityId: shEntityId.trim() || undefined,
                      token: shToken.trim() || undefined,
                      webhookUrl: shWebhookUrl.trim() || undefined,
                    });
                    setShName('');
                    setShEntityId('');
                    setShWebhookUrl('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Real Device
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {smartDevices.length === 0 ? (
                  <p className="sm:col-span-2 text-xs text-slate-500 py-5 text-center">
                    No smart devices added yet. Connect a Home Assistant entity or webhook to control lights, fans, or AC.
                  </p>
                ) : (
                  smartDevices.map((dev) => {
                    const icon =
                      dev.kind === 'light' ? (
                        <Lightbulb className="w-4 h-4 text-amber-400" />
                      ) : dev.kind === 'fan' ? (
                        <Fan className="w-4 h-4 text-sky-400" />
                      ) : dev.kind === 'ac' ? (
                        <Wind className="w-4 h-4 text-cyan-400" />
                      ) : (
                        <Power className="w-4 h-4 text-emerald-400" />
                      );
                    return (
                      <div
                        key={dev.id}
                        className="rounded-xl border border-white/10 bg-[#0A101F] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {icon}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{dev.name}</div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {dev.provider === 'homeassistant' ? dev.entityId : 'Webhook'}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={shBusyId === dev.id}
                            onClick={async () => {
                              setShBusyId(dev.id);
                              try {
                                await onToggleSmartDevice(dev, 'turn_on');
                              } finally {
                                setShBusyId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                          >
                            {shBusyId === dev.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : 'ON'}
                          </button>
                          <button
                            type="button"
                            disabled={shBusyId === dev.id}
                            onClick={async () => {
                              setShBusyId(dev.id);
                              try {
                                await onToggleSmartDevice(dev, 'turn_off');
                              } finally {
                                setShBusyId(null);
                              }
                            }}
                            className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-slate-200 text-[11px] font-semibold"
                          >
                            OFF
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteSmartDevice(dev.id)}
                            className="p-1 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
