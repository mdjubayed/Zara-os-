import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Pause,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import { SPECIALIST_AGENTS } from '../config/personas';
import type {
  AgentSpecialty,
  AgentTaskItem,
  GeneratedFileItem,
  LanguageCode,
  TaskStatus,
} from '../types/maya';

interface TasksAndFilesProps {
  lang: LanguageCode;
  tasks: AgentTaskItem[];
  files: GeneratedFileItem[];
  onCreateTask: (input: {
    title: string;
    prompt: string;
    assignedAgent: AgentSpecialty;
    runNow: boolean;
  }) => Promise<void>;
  onUpdateTaskStatus: (id: string, status: TaskStatus) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onCreateExcel: (title: string, columnsCsv: string, rowsText: string) => Promise<void>;
  onDeleteFile: (id: string) => Promise<void>;
}

export const TasksManagerView: React.FC<{
  lang: LanguageCode;
  tasks: AgentTaskItem[];
  onCreateTask: TasksAndFilesProps['onCreateTask'];
  onUpdateTaskStatus: TasksAndFilesProps['onUpdateTaskStatus'];
  onAnswerTaskQuestion?: (id: string, answer: string) => Promise<void>;
  onDeleteTask: TasksAndFilesProps['onDeleteTask'];
}> = ({ lang, tasks, onCreateTask, onUpdateTaskStatus, onAnswerTaskQuestion, onDeleteTask }) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'waiting' | 'completed' | 'failed'>('all');
  const [showNew, setShowNew] = useState(false);
  const [title, setTitle] = useState('');
  const [prompt, setPrompt] = useState('');
  const [agent, setAgent] = useState<AgentSpecialty>('research');
  const [runNow, setRunNow] = useState(true);
  const [creating, setCreating] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});

  const visibleTasks = useMemo(() => {
    return tasks.filter((tk) => {
      if (filter === 'active') return tk.status === 'queued' || tk.status === 'in_progress';
      if (filter === 'waiting') return tk.status === 'paused' || tk.status === 'waiting_user';
      if (filter === 'completed') return tk.status === 'completed';
      if (filter === 'failed') return tk.status === 'failed';
      return true;
    });
  }, [tasks, filter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    try {
      await onCreateTask({
        title: title.trim(),
        prompt: prompt.trim() || title.trim(),
        assignedAgent: agent,
        runNow,
      });
      setTitle('');
      setPrompt('');
      setShowNew(false);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">
            {lang === 'bn' ? 'টাস্ক ম্যানেজার' : 'Task Manager'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tasks.length} tasks tracked across specialist agents
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5 text-xs">
            {(['all', 'active', 'waiting', 'completed', 'failed'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 rounded capitalize font-medium ${
                  filter === tab
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {tab === 'active' ? 'In Progress' : tab === 'waiting' ? 'Paused / Q&A' : tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNew((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            New Task
          </button>
        </div>
      </div>

      {showNew && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-black/10 dark:border-sky-500/20 bg-black/[0.02] dark:bg-[#050811] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Task title (e.g., Research Q2 competitor pricing)"
              className="px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-sm"
            />
            <select
              value={agent}
              onChange={(e) => setAgent(e.target.value as AgentSpecialty)}
              className="px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-sm"
            >
              {SPECIALIST_AGENTS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Task instructions for the agent..."
            className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-sm"
          />
          <div className="flex items-center justify-between">
            <label className="inline-flex items-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={runNow}
                onChange={(e) => setRunNow(e.target.checked)}
              />
              Run immediately with Active AI Engine
            </label>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium"
            >
              {creating ? 'Dispatching...' : 'Create Task'}
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-black/10 dark:divide-white/10">
        {visibleTasks.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-400">
            No tasks yet — ask Zara for something big and it lands here.
          </div>
        ) : (
          visibleTasks.map((tk) => (
            <div key={tk.id} className="py-3 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{tk.title}</span>
                    <span className="text-xs font-mono text-slate-400 capitalize">
                      · {tk.assignedAgent} · {tk.status.replace('_', ' ')}
                    </span>
                    {typeof tk.progressPct === 'number' && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400">
                        {tk.progressPct}%
                      </span>
                    )}
                  </div>
                  {tk.currentStep && (
                    <div className="text-[11px] font-mono text-amber-400">
                      Step: {tk.currentStep}
                    </div>
                  )}
                  {tk.resultSummary && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {tk.resultSummary}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {(tk.status === 'in_progress' || tk.status === 'queued') && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(tk.id, 'paused')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-amber-500/30 text-amber-400 text-xs hover:bg-amber-500/10"
                    >
                      <Pause className="w-3 h-3" />
                      Pause
                    </button>
                  )}
                  {tk.status === 'paused' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(tk.id, 'in_progress')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-sky-500/30 text-sky-400 text-xs hover:bg-sky-500/10"
                    >
                      <Play className="w-3 h-3" />
                      Resume
                    </button>
                  )}
                  {tk.status !== 'completed' && tk.status !== 'failed' && (
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(tk.id, 'completed')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/30 text-emerald-400 text-xs hover:bg-emerald-500/10"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Complete
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteTask(tk.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-400"
                    aria-label="Delete task"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {tk.status === 'waiting_user' && tk.questionForUser && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2 text-xs">
                  <div className="font-semibold text-amber-300">
                    Job Paused · Agent Question: {tk.questionForUser}
                  </div>
                  {onAnswerTaskQuestion && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const ans = (answerDrafts[tk.id] || '').trim();
                        if (!ans) return;
                        void onAnswerTaskQuestion(tk.id, ans);
                        setAnswerDrafts((prev) => ({ ...prev, [tk.id]: '' }));
                      }}
                      className="flex gap-2"
                    >
                      <input
                        type="text"
                        value={answerDrafts[tk.id] || ''}
                        onChange={(e) => setAnswerDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                        placeholder="Type your answer to resume job..."
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#050811] text-white text-xs"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs"
                      >
                        Answer & Resume
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const FilesManagerView: React.FC<{
  lang: LanguageCode;
  files: GeneratedFileItem[];
  onCreateExcel: TasksAndFilesProps['onCreateExcel'];
  onDeleteFile: TasksAndFilesProps['onDeleteFile'];
  onOpenPcControl?: () => void;
}> = ({ lang, files, onCreateExcel, onDeleteFile, onOpenPcControl }) => {
  const [showBuilder, setShowBuilder] = useState(false);
  const [folderFilter, setFolderFilter] = useState<'all' | 'docs' | 'sheets' | 'code'>('all');
  const [sheetTitle, setSheetTitle] = useState('Monthly_Report.xlsx');
  const [colsInput, setColsInput] = useState('Item, Category, Amount, Status');
  const [rowsInput, setRowsInput] = useState('Cloud Hosting, Ops, 4500, Paid\nAds Budget, Growth, 12000, Active');
  const [building, setBuilding] = useState(false);

  const visibleFiles = useMemo(() => {
    return files.filter((f) => {
      if (folderFilter === 'sheets') return f.fileType === 'xlsx' || f.fileType === 'csv';
      if (folderFilter === 'docs') return f.fileType === 'md';
      if (folderFilter === 'code') return f.fileType === 'html' || f.fileType === 'json';
      return true;
    });
  }, [files, folderFilter]);

  const handleDownload = async (file: GeneratedFileItem) => {
    if (file.fileType === 'xlsx') {
      try {
        const parsed = JSON.parse(file.contentText) as {
          sheetName?: string;
          headers: string[];
          rows: Array<Array<string | number>>;
        };
        const res = await fetch('/api/ai/excel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed),
        });
        const data = (await res.json()) as { base64?: string };
        if (data.base64) {
          const byteChars = atob(data.base64);
          const byteNums = new Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
          const blob = new Blob([new Uint8Array(byteNums)], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = file.name.endsWith('.xlsx') ? file.name : `${file.name}.xlsx`;
          a.click();
          URL.revokeObjectURL(url);
          return;
        }
      } catch {
        // fallback text download below
      }
    }
    const blob = new Blob([file.contentText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBuildExcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetTitle.trim() || building) return;
    setBuilding(true);
    try {
      await onCreateExcel(sheetTitle.trim(), colsInput, rowsInput);
      setShowBuilder(false);
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold">
            {lang === 'bn' ? 'ফাইল ম্যানেজার' : 'File Manager'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Zara Office · {files.length} items
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenPcControl && (
            <button
              type="button"
              onClick={onOpenPcControl}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-xs font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              PC Folder
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowBuilder((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            New Excel
          </button>
        </div>
      </div>

      {/* Visual Folder Cards (matching ref_maya_os_8.webp) */}
      <div className="grid grid-cols-4 gap-2">
        {(
          [
            { id: 'all', label: 'All', count: files.length, color: 'text-amber-400' },
            {
              id: 'docs',
              label: 'docs',
              count: files.filter((f) => f.fileType === 'md').length,
              color: 'text-sky-400',
            },
            {
              id: 'sheets',
              label: 'sheets',
              count: files.filter((f) => f.fileType === 'xlsx' || f.fileType === 'csv').length,
              color: 'text-emerald-400',
            },
            {
              id: 'code',
              label: 'code',
              count: files.filter((f) => f.fileType === 'html' || f.fileType === 'json').length,
              color: 'text-purple-400',
            },
          ] as const
        ).map((fld) => (
          <button
            key={fld.id}
            type="button"
            onClick={() => setFolderFilter(fld.id)}
            className={`p-2 rounded-xl border text-center transition-all ${
              folderFilter === fld.id
                ? 'border-sky-400/50 bg-sky-500/10'
                : 'border-black/5 dark:border-white/5 bg-black/[0.02] dark:bg-[#050811] hover:border-white/20'
            }`}
          >
            <Folder className={`w-6 h-6 mx-auto ${fld.color}`} fill="currentColor" fillOpacity={0.25} />
            <div className="text-[11px] font-medium mt-1 truncate">{fld.label}</div>
            <div className="text-[10px] font-mono text-slate-400">{fld.count} items</div>
          </button>
        ))}
      </div>

      {showBuilder && (
        <form
          onSubmit={handleBuildExcel}
          className="rounded-xl border border-black/10 dark:border-sky-500/20 bg-black/[0.02] dark:bg-[#050811] p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={sheetTitle}
              onChange={(e) => setSheetTitle(e.target.value)}
              placeholder="Filename (.xlsx)"
              className="px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-sm"
            />
            <input
              type="text"
              value={colsInput}
              onChange={(e) => setColsInput(e.target.value)}
              placeholder="Comma-separated headers"
              className="px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-sm"
            />
          </div>
          <textarea
            rows={3}
            value={rowsInput}
            onChange={(e) => setRowsInput(e.target.value)}
            placeholder="One comma-separated row per line"
            className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs font-mono"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={building}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium"
            >
              {building ? 'Generating...' : 'Build .xlsx File'}
            </button>
          </div>
        </form>
      )}

      {visibleFiles.length === 0 ? (
        <div className="py-5 text-center text-xs text-slate-400">
          No deliverables in this folder yet. Ask Zara to create a report or connect a PC folder.
        </div>
      ) : (
        <div className="divide-y divide-black/10 dark:divide-white/10 max-h-44 overflow-y-auto pr-1">
          {visibleFiles.map((f) => (
            <div key={f.id} className="py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 font-mono text-[10px] font-bold uppercase shrink-0">
                  {f.fileType}
                </span>
                {f.fileType === 'xlsx' || f.fileType === 'csv' ? (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-sky-400 shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-medium truncate">{f.name}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {Math.max(1, Math.round(f.sizeBytes / 1024))} KB
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownload(f)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-[11px] font-medium"
                >
                  <Download className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteFile(f.id)}
                  className="p-1 text-slate-400 hover:text-rose-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
