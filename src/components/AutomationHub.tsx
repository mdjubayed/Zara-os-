import React, { useState } from 'react';
import {
  Activity,
  CircleDot,
  Cpu,
  Layers,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AgentSpecialty,
  AgentTaskItem,
  AgentTraceStep,
  LanguageCode,
  MacroItem,
  PersonaId,
} from '../types/maya';
import { SPECIALIST_AGENTS } from '../config/personas';

export interface AutomationWorkflow {
  id: string;
  title: string;
  description: string;
  agent: AgentSpecialty;
  prompt: string;
  intervalSec: number;
  active: boolean;
  runCount: number;
  lastStatus: 'Idle' | 'Running' | 'Success' | 'Error';
  lastRunTime?: string;
}

export const DEFAULT_AUTOMATION_WORKFLOWS: AutomationWorkflow[] = [
  {
    id: 'wf_growth',
    title: 'Growth & Lead Strategy',
    description: 'Uses @market to analyze acquisition opportunities and log an actionable lead or task.',
    agent: 'market',
    prompt: 'Analyze current workspace state and propose 1 concrete lead-generation action. Log a real task or business lead if appropriate.',
    intervalSec: 60,
    active: false,
    runCount: 0,
    lastStatus: 'Idle',
  },
  {
    id: 'wf_sentinel',
    title: 'Automation & Code Audit',
    description: 'Uses @coder to review pending automation tasks and suggest working Python/Node improvements.',
    agent: 'coder',
    prompt: 'Review active workspace tasks and provide one concrete automation script improvement or checklist.',
    intervalSec: 90,
    active: false,
    runCount: 0,
    lastStatus: 'Idle',
  },
  {
    id: 'wf_memory',
    title: 'Memory Cluster Organizer',
    description: 'Uses @memory to organize stored user memories and highlight priority goals.',
    agent: 'memory',
    prompt: 'Summarize the key themes in stored memories and create a prioritized focus note.',
    intervalSec: 120,
    active: false,
    runCount: 0,
    lastStatus: 'Idle',
  },
  {
    id: 'wf_diagnostics',
    title: 'Multi-Agent OS Check',
    description: 'Uses @maya to verify workspace health, pending tasks, and active tools.',
    agent: 'maya',
    prompt: 'Inspect current Zara OS workspace counts (tasks, files, sites, business records, memories) and give a concise status briefing.',
    intervalSec: 60,
    active: false,
    runCount: 0,
    lastStatus: 'Idle',
  },
];

interface AutomationHubProps {
  lang: LanguageCode;
  personaId: PersonaId;
  activeEngineLabel: string;
  workflows: AutomationWorkflow[];
  tasks: AgentTaskItem[];
  traces: AgentTraceStep[];
  memoriesCount: number;
  filesCount: number;
  sitesCount: number;
  businessCount: number;
  pluginsCount: number;
  macros?: MacroItem[];
  isRecordingMacro?: boolean;
  recordedStepsCount?: number;
  onToggleRecordMacro?: () => void;
  onSaveMacro?: (name: string) => void;
  onRunMacro?: (macroId: string) => Promise<void>;
  onDeleteMacro?: (macroId: string) => void;
  onToggleWorkflow: (id: string) => void;
  onCreateWorkflow: (input: {
    title: string;
    description: string;
    agent: AgentSpecialty;
    prompt: string;
    intervalSec: number;
  }) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: AutomationWorkflow) => Promise<void>;
  onQuickPrompt: (prompt: string) => void;
  autoPilot?: boolean;
  onToggleAutoPilot?: () => void;
}

export const AutomationHub: React.FC<AutomationHubProps> = ({
  lang,
  activeEngineLabel,
  workflows,
  tasks,
  traces,
  memoriesCount,
  filesCount,
  sitesCount,
  businessCount,
  pluginsCount,
  macros = [],
  isRecordingMacro = false,
  recordedStepsCount = 0,
  onToggleRecordMacro,
  onSaveMacro,
  onRunMacro,
  onDeleteMacro,
  onToggleWorkflow,
  onCreateWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onQuickPrompt,
  autoPilot: controlledAutoPilot,
  onToggleAutoPilot,
}) => {
  const [localAutoPilot, setLocalAutoPilot] = useState(false);
  const autoPilot = controlledAutoPilot ?? localAutoPilot;
  const toggleAutoPilot = onToggleAutoPilot ?? (() => setLocalAutoPilot((p) => !p));
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newAgent, setNewAgent] = useState<AgentSpecialty>('research');
  const [newPrompt, setNewPrompt] = useState('');
  const [newInterval, setNewInterval] = useState(60);
  const [macroNameDraft, setMacroNameDraft] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newPrompt.trim()) return;
    onCreateWorkflow({
      title: newTitle.trim(),
      description: newDesc.trim() || newPrompt.trim().slice(0, 100),
      agent: newAgent,
      prompt: newPrompt.trim(),
      intervalSec: Math.max(15, Number(newInterval) || 60),
    });
    setNewTitle('');
    setNewDesc('');
    setNewPrompt('');
    setNewInterval(60);
    setShowNew(false);
  };

  return (
    <div className="space-y-5">
      {/* Top Banner & Auto-Pilot Master Switch */}
      <div className="rounded-2xl border border-sky-500/30 bg-gradient-to-r from-[#0A101F] via-[#0D1528] to-[#050811] p-6 shadow-[0_0_30px_rgba(14,165,233,0.12)] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                autoPilot
                  ? 'bg-emerald-400 animate-pulse shadow-[0_0_12px_#34D399]'
                  : 'bg-sky-400'
              }`}
            />
            <h2 className="text-lg font-bold text-white tracking-tight">
              {lang === 'bn' ? 'জারা হাইব্রিড অটোমেশন ইঞ্জিন' : 'Zara Hybrid Automation Engine'}
            </h2>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            {lang === 'bn'
              ? `এখন সরাসরি আপনার অ্যাক্টিভ ইঞ্জিন (${activeEngineLabel}) দিয়ে রিয়েল মাল্টি-এজেন্ট ওয়ার্কফ্লো, টাস্ক, ফাইল, মেমোরি ও বিজনেস অ্যাকশন চলে।`
              : `Executes real multi-agent workflows via your active AI engine (${activeEngineLabel}) with full access to tasks, files, memories, sites, and Business Hub.`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="px-4 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4 text-sky-400" />
            <span>{lang === 'bn' ? 'নতুন ওয়ার্কফ্লো' : 'New Workflow'}</span>
          </button>
          <button
            type="button"
            onClick={toggleAutoPilot}
            className={`px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-lg ${
              autoPilot
                ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-emerald-600/30'
                : 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-blue-600/30'
            }`}
          >
            {autoPilot ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{autoPilot ? 'Stop Auto-Pilot' : 'Start Auto-Pilot'}</span>
          </button>
        </div>
      </div>

      {/* Real Live OS Telemetry Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { label: 'Engine', value: activeEngineLabel },
          { label: 'Tasks', value: String(tasks.length) },
          { label: 'Memories', value: String(memoriesCount) },
          { label: 'Files', value: String(filesCount) },
          { label: 'Sites', value: String(sitesCount) },
          { label: 'CRM / Skills', value: `${businessCount} / ${pluginsCount}` },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] px-3 py-2.5"
          >
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {stat.label}
            </div>
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5 flex items-center gap-1.5">
              {stat.label === 'Engine' && <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />}
              <span className="truncate">{stat.value}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Macro Recording & Voice Replay Studio */}
      {onToggleRecordMacro && (
        <div className="rounded-2xl border border-black/10 dark:border-violet-500/30 bg-white dark:bg-[#0A101F] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CircleDot className={`w-4 h-4 ${isRecordingMacro ? 'text-rose-500 animate-ping' : 'text-violet-400'}`} />
                {lang === 'bn' ? 'ম্যাক্রো রেকর্ডিং ও ভয়েস রিপ্লে' : 'Macro Recording & Voice Replay'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {lang === 'bn'
                  ? 'একবার কাজ করে দেখান (ট্যাব পরিবর্তন, কমান্ড, সেটিংস) — পরে ভয়েস বা ক্লিকে সাথে সাথে চলবে।'
                  : 'Record a sequence of OS clicks, tab switches, or commands once, then replay anytime by click or voice.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isRecordingMacro && onSaveMacro && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={macroNameDraft}
                    onChange={(e) => setMacroNameDraft(e.target.value)}
                    placeholder={lang === 'bn' ? 'ম্যাক্রোর নাম...' : 'Macro name...'}
                    className="px-3 py-1.5 rounded-lg border border-violet-500/30 bg-slate-50 dark:bg-[#050811] text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      onSaveMacro(macroNameDraft.trim() || `Macro ${macros.length + 1}`);
                      setMacroNameDraft('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    Save ({recordedStepsCount} steps)
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onToggleRecordMacro}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  isRecordingMacro
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-violet-600 hover:bg-violet-500 text-white'
                }`}
              >
                {isRecordingMacro ? <Square className="w-3.5 h-3.5" /> : <CircleDot className="w-3.5 h-3.5" />}
                <span>{isRecordingMacro ? `Recording (${recordedStepsCount})...` : 'Record Macro'}</span>
              </button>
            </div>
          </div>

          {macros.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-black/5 dark:border-white/10">
              {macros.map((mac) => (
                <div
                  key={mac.id}
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                      {mac.name}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {mac.steps.length} steps · Ran {mac.runCount}x
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onRunMacro && (
                      <button
                        type="button"
                        onClick={() => void onRunMacro(mac.id)}
                        className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        Run
                      </button>
                    )}
                    {onDeleteMacro && (
                      <button
                        type="button"
                        onClick={() => onDeleteMacro(mac.id)}
                        className="p-1 text-slate-400 hover:text-rose-400"
                        aria-label="Delete macro"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create Custom Workflow Form */}
      {showNew && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-sky-500/30 bg-white dark:bg-[#0A101F] p-5 space-y-3"
        >
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            Create Real Automation Workflow
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Workflow title (e.g. Daily Competitor Brief)"
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            />
            <select
              value={newAgent}
              onChange={(e) => setNewAgent(e.target.value as AgentSpecialty)}
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            >
              {SPECIALIST_AGENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} (@{a.id})
                </option>
              ))}
            </select>
            <input
              type="number"
              min={15}
              value={newInterval}
              onChange={(e) => setNewInterval(Number(e.target.value))}
              placeholder="Interval (sec)"
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            />
          </div>
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Short description..."
            className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
          />
          <textarea
            rows={2}
            required
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder="Exact AI instruction to execute when this workflow runs..."
            className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className="px-3 py-1.5 rounded-lg border border-white/10 text-xs text-slate-400"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              Save Workflow
            </button>
          </div>
        </form>
      )}

      {/* Grid: Real Workflows & Real Live Agent Trace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Automation Workflows ({workflows.length})
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {workflows.filter((w) => w.active).length} active for Auto-Pilot
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {workflows.map((wf) => (
              <div
                key={wf.id}
                className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-4 ${
                  wf.active
                    ? 'border-sky-500/40 bg-white dark:bg-[#0A101F]/90 shadow-[0_0_20px_rgba(14,165,233,0.08)]'
                    : 'border-black/10 dark:border-white/10 bg-slate-50 dark:bg-black/20 opacity-85'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          wf.lastStatus === 'Running'
                            ? 'bg-amber-400 animate-ping'
                            : wf.lastStatus === 'Error'
                              ? 'bg-rose-400'
                              : wf.active
                                ? 'bg-emerald-400'
                                : 'bg-slate-500'
                        }`}
                      />
                      <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {wf.title}
                      </h4>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-mono text-sky-400 uppercase shrink-0">
                      @{wf.agent}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                    {wf.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2 text-[11px]">
                  <div className="text-slate-500 dark:text-slate-400 font-mono truncate">
                    Runs: <strong className="text-slate-900 dark:text-white">{wf.runCount}</strong>
                    {wf.lastRunTime ? ` · ${wf.lastRunTime}` : ' · Never run'}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={wf.lastStatus === 'Running'}
                      onClick={() => void onRunWorkflow(wf)}
                      className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 hover:border-sky-500/50 bg-black/5 dark:bg-white/5 text-slate-800 dark:text-slate-200 font-medium disabled:opacity-50"
                    >
                      {wf.lastStatus === 'Running' ? 'Running...' : 'Run Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWorkflow(wf.id)}
                      className={`px-2.5 py-1 rounded-lg font-medium ${
                        wf.active
                          ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                          : 'bg-slate-200 dark:bg-slate-700/50 text-slate-700 dark:text-slate-300 border border-slate-400/30'
                      }`}
                    >
                      {wf.active ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteWorkflow(wf.id)}
                      className="p-1 text-slate-400 hover:text-rose-400"
                      aria-label="Delete workflow"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Col: REAL Agent Trace Stream */}
        <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] p-4 flex flex-col h-[520px]">
          <div className="flex items-center justify-between pb-3 border-b border-black/10 dark:border-white/10 shrink-0">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400" />
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                Real Agent Activity Log ({traces.length})
              </h3>
            </div>
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
          </div>

          <div className="flex-1 overflow-y-auto space-y-2.5 pt-3 font-mono text-[11px]">
            {traces.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                No agent executions yet. Run a workflow or ask Zara to delegate a task to specialist agents.
              </div>
            ) : (
              traces.map((tr, idx) => (
                <div
                  key={`${tr.timestamp}_${idx}`}
                  className="p-2.5 rounded-xl border border-black/5 dark:border-white/5 bg-slate-100 dark:bg-[#050811] space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-cyan-600 dark:text-cyan-400 font-bold uppercase">
                      @{tr.agent}
                    </span>
                    <span className="text-slate-500">{tr.timestamp}</span>
                  </div>
                  <div className="text-slate-900 dark:text-white font-semibold">{tr.action}</div>
                  <div className="text-slate-600 dark:text-slate-400 leading-snug break-words">
                    {tr.detail}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="pt-3 border-t border-black/10 dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => {
                onQuickPrompt(
                  'Coordinate @research and @market agents to review my current Zara OS state, save 1 summary task, and give me an actionable plan.'
                );
              }}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-md flex items-center justify-center gap-2"
            >
              <Zap className="w-3.5 h-3.5" />
              Run Multi-Agent Team Scan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
