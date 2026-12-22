import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Eraser,
  HardDrive,
  PenTool,
  Play,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { PERSONAS, SPECIALIST_AGENTS } from '../config/personas';
import type { AgentTaskItem, LanguageCode, MemoryItem, PersonaId } from '../types/maya';

/* -------------------------------------------------------------------------- */
/* 1. Interactive Zara Command Terminal Modal                                 */
/* -------------------------------------------------------------------------- */
interface TerminalModalProps {
  open: boolean;
  lang: LanguageCode;
  userName: string;
  personaId: PersonaId;
  memories: MemoryItem[];
  tasks: AgentTaskItem[];
  onClose: () => void;
  onRunPrompt: (prompt: string) => void;
}

interface TerminalLine {
  id: string;
  kind: 'sys' | 'cmd' | 'out';
  text: string;
}

export const TerminalModal: React.FC<TerminalModalProps> = ({
  open,
  lang,
  userName,
  personaId,
  memories,
  tasks,
  onClose,
  onRunPrompt,
}) => {
  const persona = PERSONAS[personaId] ?? PERSONAS.maya;
  const [input, setInput] = useState('');
  const [lines, setLines] = useState<TerminalLine[]>([
    {
      id: 'init_1',
      kind: 'sys',
      text: `ZARA OS TERMINAL v8.0.0 · CORE: ${persona.name.toUpperCase()} · USER: ${userName}`,
    },
    {
      id: 'init_2',
      kind: 'out',
      text: 'Type "help" for built-in commands or enter any natural-language prompt to dispatch to Zara.',
    },
  ]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [lines, open]);

  if (!open) return null;

  const pushLines = (newLines: Omit<TerminalLine, 'id'>[]) => {
    const base = Date.now();
    setLines((prev) => [
      ...prev,
      ...newLines.map((l, idx) => ({ ...l, id: `tl_${base}_${idx}` })),
    ]);
  };

  const executeCommand = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    const lower = cmd.toLowerCase();

    if (lower === 'clear' || lower === 'cls') {
      setLines([
        {
          id: `clr_${Date.now()}`,
          kind: 'sys',
          text: `ZARA OS TERMINAL · BUFFER CLEARED`,
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'help') {
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text: [
            'Available Commands:',
            '  zara --status   Show OS telemetry, active persona, and node counts',
            '  ls / dir        Inspect workspace files via server backend',
            '  sysinfo         Read live host OS, CPU cores, and RAM telemetry',
            '  memory          List top stored neural memories',
            '  tasks           List active & queued specialist tasks',
            '  agents          Show the 8 specialist stations',
            '  whoami          Print current operator & persona profile',
            '  clear           Clear terminal buffer',
            '  <any prompt>    Send directly to Zara AI core',
          ].join('\n'),
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'ls' || lower === 'dir' || lower === 'pwd' || lower === 'sysinfo') {
      pushLines([{ kind: 'cmd', text: `> ${cmd}` }]);
      setInput('');
      try {
        const res = await fetch('/api/pc/workspace');
        const d = (await res.json()) as {
          platform: string;
          arch: string;
          nodeVersion: string;
          uptimeSec: number;
          totalMemMb: number;
          freeMemMb: number;
          cpuCount: number;
          workspaceName: string;
          entries: Array<{ name: string; kind: string }>;
        };
        if (lower === 'pwd') {
          pushLines([{ kind: 'out', text: `/workspace/${d.workspaceName} (${d.platform})` }]);
        } else if (lower === 'sysinfo') {
          pushLines([
            {
              kind: 'out',
              text: [
                `Host OS     : ${d.platform} (${d.arch})`,
                `Runtime     : Node ${d.nodeVersion}`,
                `CPU Cores   : ${d.cpuCount} logical cores`,
                `Host Memory : ${d.freeMemMb} MB free / ${d.totalMemMb} MB total`,
                `Host Uptime : ${d.uptimeSec}s`,
              ].join('\n'),
            },
          ]);
        } else {
          pushLines([
            {
              kind: 'out',
              text: d.entries
                .map((e) => `${e.kind === 'dir' ? '[DIR] ' : '      '}${e.name}`)
                .join('\n'),
            },
          ]);
        }
      } catch {
        pushLines([{ kind: 'out', text: 'Unable to probe server workspace telemetry.' }]);
      }
      return;
    }

    if (lower === 'zara --status' || lower === 'status') {
      const activeCount = tasks.filter((t) => t.status === 'in_progress' || t.status === 'queued').length;
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text: [
            `OS Kernel   : Zara OS v8.0.0 (Online)`,
            `Head Manager: ${persona.name} (${persona.voiceName})`,
            `Memories    : ${memories.length} nodes indexed`,
            `Tasks       : ${tasks.length} total (${activeCount} active/queued)`,
            `Agents      : ${SPECIALIST_AGENTS.length}/8 stations online`,
          ].join('\n'),
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'memory' || lower === 'memories') {
      const top = memories.slice(0, 6);
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text:
            top.length === 0
              ? 'No memories recorded yet.'
              : top
                  .map((m, i) => `[${i + 1}] (${m.category}) ${m.topic}: ${m.content}`)
                  .join('\n'),
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'tasks') {
      const top = tasks.slice(0, 6);
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text:
            top.length === 0
              ? 'Task queue is empty.'
              : top
                  .map((tk) => `[${tk.status.toUpperCase()}] (${tk.assignedAgent}) ${tk.title}`)
                  .join('\n'),
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'agents') {
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text: SPECIALIST_AGENTS.map(
            (ag) => `• ${lang === 'bn' ? ag.nameBn : ag.name} — ${ag.station} [READY]`
          ).join('\n'),
        },
      ]);
      setInput('');
      return;
    }

    if (lower === 'whoami') {
      pushLines([
        { kind: 'cmd', text: `> ${cmd}` },
        {
          kind: 'out',
          text: `Operator: ${userName} | Active Core: ${persona.name} | Language: ${lang.toUpperCase()}`,
        },
      ]);
      setInput('');
      return;
    }

    // Dispatch arbitrary prompt to Zara AI chat
    pushLines([
      { kind: 'cmd', text: `> ${cmd}` },
      { kind: 'sys', text: `Dispatching to ${persona.name} AI Assistant Panel...` },
    ]);
    setInput('');
    onRunPrompt(cmd);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-2xl border border-sky-500/30 bg-[#050811] shadow-[0_0_50px_rgba(14,165,233,0.2)] overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 bg-[#0A101F] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Terminal className="w-4 h-4 text-sky-400" />
            <span className="text-xs font-mono font-semibold text-sky-100 tracking-wider">
              ZARA COMMAND TERMINAL
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => executeCommand('zara --status')}
              className="px-2 py-1 rounded border border-sky-500/30 text-[10px] font-mono text-sky-300 hover:bg-sky-500/10"
            >
              zara --status
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Close terminal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-2.5 bg-[#03050A] min-h-[300px]"
        >
          {lines.map((l) => (
            <pre
              key={l.id}
              className={`whitespace-pre-wrap break-words leading-relaxed ${
                l.kind === 'sys'
                  ? 'text-sky-400'
                  : l.kind === 'cmd'
                  ? 'text-emerald-300 font-semibold'
                  : 'text-slate-300'
              }`}
            >
              {l.text}
            </pre>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeCommand(input);
          }}
          className="p-3 border-t border-white/10 bg-[#0A101F] flex items-center gap-2"
        >
          <span className="text-sky-400 font-mono text-xs font-bold pl-1">zara:~$</span>
          <input
            type="text"
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="zara --status, memory, tasks, or ask Zara anything..."
            className="flex-1 bg-transparent text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium"
          >
            <Play className="w-3 h-3" />
            Run
          </button>
        </form>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Interactive Whiteboard + Vision Analysis Modal                          */
/* -------------------------------------------------------------------------- */
interface WhiteboardModalProps {
  open: boolean;
  lang: LanguageCode;
  onClose: () => void;
  onAnalyzeSketch: (
    prompt: string,
    image: { base64: string; mimeType: string; previewUrl: string }
  ) => void;
}

const PEN_COLORS = ['#38BDF8', '#F59E0B', '#F43F5E', '#10B981', '#FFFFFF'];

export const WhiteboardModal: React.FC<WhiteboardModalProps> = ({
  open,
  lang,
  onClose,
  onAnalyzeSketch,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const [penColor, setPenColor] = useState('#38BDF8');
  const [brushSize, setBrushSize] = useState(4);
  const [eraser, setEraser] = useState(false);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle coordinate grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= canvas.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }
  };

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => resetCanvas());
      return () => cancelAnimationFrame(id);
    }
  }, [open]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPosRef.current = getPoint(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPosRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPosRef.current.x, lastPosRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.strokeStyle = eraser ? '#050811' : penColor;
    ctx.lineWidth = eraser ? brushSize * 3 : brushSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPosRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPosRef.current = null;
  };

  const handleAskZaraVision = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    const prompt =
      lang === 'bn'
        ? 'এই হোয়াইটবোর্ডের ডায়াগ্রাম বা স্কেচটি বিশ্লেষণ করো এবং মূল বিষয়গুলো ব্যাখ্যা করো।'
        : 'Analyze this whiteboard diagram or sketch and explain or implement the key ideas.';
    onAnalyzeSketch(prompt, {
      base64,
      mimeType: 'image/png',
      previewUrl: dataUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-sky-500/30 bg-[#0A101F] shadow-[0_0_50px_rgba(14,165,233,0.2)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <PenTool className="w-4 h-4 text-sky-400" />
            <span className="text-xs font-semibold text-white">
              {lang === 'bn' ? 'জারা ভিশন হোয়াইটবোর্ড' : 'Zara Vision Whiteboard'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setEraser(false);
                  setPenColor(c);
                }}
                className={`w-6 h-6 rounded-full border-2 transition-transform ${
                  !eraser && penColor === c ? 'border-white scale-110' : 'border-white/20'
                }`}
                style={{ backgroundColor: c }}
                aria-label={`Color ${c}`}
              />
            ))}

            <input
              type="range"
              min={2}
              max={16}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-20 accent-sky-500"
              aria-label="Brush size"
            />

            <button
              type="button"
              onClick={() => setEraser((v) => !v)}
              className={`px-2.5 py-1 rounded-lg border text-xs inline-flex items-center gap-1 ${
                eraser
                  ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                  : 'border-white/10 text-slate-300 hover:bg-white/5'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              Eraser
            </button>

            <button
              type="button"
              onClick={resetCanvas}
              className="px-2.5 py-1 rounded-lg border border-white/10 text-xs text-slate-300 hover:bg-white/5 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>

            <button
              type="button"
              onClick={handleAskZaraVision}
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-lg shadow-blue-600/20"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'জারা ভিশনে পাঠান' : 'Ask Zara Vision'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Close whiteboard"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3 bg-[#03050A]">
          <canvas
            ref={canvasRef}
            width={1024}
            height={520}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="w-full h-[360px] sm:h-[420px] rounded-xl border border-white/10 touch-none cursor-crosshair"
          />
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. System Monitor Card (Bottom Row 3rd Column)                             */
/* -------------------------------------------------------------------------- */
interface SystemMonitorCardProps {
  lang: LanguageCode;
  tasks: AgentTaskItem[];
  memoriesCount: number;
  filesCount: number;
  isSending: boolean;
}

export const SystemMonitorCard: React.FC<SystemMonitorCardProps> = ({
  lang,
  tasks,
  memoriesCount,
  filesCount,
  isSending,
}) => {
  const [subTab, setSubTab] = useState<'overview' | 'agents' | 'resources'>('overview');
  const [cpuSeries, setCpuSeries] = useState<number[]>(() => [24, 28, 22, 31, 27, 35, 29, 26, 33, 28, 30, 27]);
  const [memPercent, setMemPercent] = useState<number>(38);

  const hasActiveJobs = tasks.some((tk) => tk.status === 'in_progress' || tk.status === 'queued');

  useEffect(() => {
    if (!isSending && !hasActiveJobs) return;
    const id = window.setInterval(() => {
      const perf = (performance as unknown as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (perf && perf.jsHeapSizeLimit > 0) {
        setMemPercent(Math.min(92, Math.max(18, Math.round((perf.usedJSHeapSize / perf.jsHeapSizeLimit) * 100))));
      } else {
        setMemPercent((prev) => {
          const delta = Math.round((Math.random() - 0.5) * 4);
          return Math.min(72, Math.max(28, prev + delta));
        });
      }

      setCpuSeries((prev) => {
        const base = isSending ? 54 : 34;
        const nextVal = Math.min(95, Math.max(10, Math.round(base + (Math.random() - 0.35) * 18)));
        return [...prev.slice(1), nextVal];
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [isSending, hasActiveJobs]);

  const currentCpu = cpuSeries[cpuSeries.length - 1] ?? 26;
  const activeAgents = useMemo(() => {
    const busy = new Set(
      tasks
        .filter((tk) => tk.status === 'in_progress' || tk.status === 'queued')
        .map((tk) => tk.assignedAgent)
    );
    return Math.max(isSending ? 2 : 1, busy.size + 1);
  }, [tasks, isSending]);

  const sparklinePath = useMemo(() => {
    const w = 220;
    const h = 44;
    const step = w / Math.max(1, cpuSeries.length - 1);
    return cpuSeries
      .map((v, idx) => {
        const x = idx * step;
        const y = h - (v / 100) * (h - 6) - 3;
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [cpuSeries]);

  return (
    <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] p-4 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold">
            {lang === 'bn' ? 'সিস্টেম মনিটর' : 'System Monitor'}
          </h3>
        </div>
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-black/5 dark:bg-[#050811] border border-black/5 dark:border-white/10">
          {(['overview', 'agents', 'resources'] as const).map((tKey) => (
            <button
              key={tKey}
              type="button"
              onClick={() => setSubTab(tKey)}
              className={`px-2 py-1 rounded-md text-[10px] font-medium capitalize transition-colors ${
                subTab === tKey
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-200'
              }`}
            >
              {tKey}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'overview' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">CPU</div>
              <div className="text-sm font-bold font-mono text-sky-400 tabular-nums">{currentCpu}%</div>
              <svg viewBox="0 0 220 44" className="w-full h-6 mt-1 overflow-visible">
                <path d={sparklinePath} fill="none" stroke="#38BDF8" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">RAM</div>
              <div className="text-sm font-bold font-mono text-purple-400 tabular-nums">{memPercent}%</div>
              <svg viewBox="0 0 100 24" className="w-full h-6 mt-1">
                <path d="M0,16 L20,14 L40,15 L60,12 L80,13 L100,11" fill="none" stroke="#A855F7" strokeWidth="2.2" />
              </svg>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">DISK</div>
              <div className="text-sm font-bold font-mono text-emerald-400 tabular-nums">
                {Math.min(94, 42 + filesCount * 2)}%
              </div>
              <svg viewBox="0 0 100 24" className="w-full h-6 mt-1">
                <path d="M0,14 L35,14 L65,12 L100,12" fill="none" stroke="#10B981" strokeWidth="2.2" />
              </svg>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">NET MB/S</div>
              <div className="text-sm font-bold font-mono text-amber-400 tabular-nums">
                {isSending ? '2.4' : '0.4'}
              </div>
              <svg viewBox="0 0 100 24" className="w-full h-6 mt-1">
                <path d="M0,20 L30,20 L45,8 L60,20 L100,20" fill="none" stroke="#F59E0B" strokeWidth="2.2" />
              </svg>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">AGENTS</div>
              <div className="text-xs font-bold font-mono text-white tabular-nums mt-0.5">
                {Math.min(8, activeAgents)}/8
              </div>
              <div className="h-1 mt-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-sky-400" style={{ width: `${(Math.min(8, activeAgents) / 8) * 100}%` }} />
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">VAULT</div>
              <div className="text-xs font-bold font-mono text-emerald-400 tabular-nums mt-0.5">
                {memoriesCount} Mem · {filesCount} Files
              </div>
              <div className="h-1 mt-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-emerald-400 w-3/5" />
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
              <div className="text-[10px] text-slate-400">NEURAL GPU</div>
              <div className="text-xs font-bold font-mono text-sky-300 tabular-nums mt-0.5">
                WebGL2 · {isSending ? 'BUSY' : 'READY'}
              </div>
              <div className="h-1 mt-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className="h-full bg-blue-500 w-1/2" />
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'agents' && (
        <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
          {SPECIALIST_AGENTS.map((ag) => {
            const count = tasks.filter(
              (tk) => tk.assignedAgent === ag.id && tk.status !== 'completed'
            ).length;
            return (
              <div
                key={ag.id}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      count > 0 || ag.id === 'maya' ? 'bg-emerald-400 animate-pulse' : 'bg-sky-500/50'
                    }`}
                  />
                  <span className="truncate font-medium">
                    {lang === 'bn' ? ag.nameBn : ag.name}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {count > 0 ? `${count} busy` : 'ready'}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'resources' && (
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
            <span className="flex items-center gap-2 text-slate-400">
              <Cpu className="w-3.5 h-3.5 text-sky-400" />
              Cores / Engine
            </span>
            <span className="font-mono text-slate-200">
              {typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4} Threads
            </span>
          </div>
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-[#050811] border border-black/5 dark:border-white/10">
            <span className="flex items-center gap-2 text-slate-400">
              <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
              Vault Objects
            </span>
            <span className="font-mono text-slate-200">
              {memoriesCount} Mem · {filesCount} Files
            </span>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 pt-1 border-t border-black/5 dark:border-white/5">
        <span>LATENCY: ~18ms</span>
        <span>SYNC: {navigator.onLine ? 'ONLINE' : 'OFFLINE'}</span>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Persona Switch Cinematic Overlay                                        */
/* -------------------------------------------------------------------------- */
interface PersonaSwitchOverlayProps {
  personaId: PersonaId | null;
  onDismiss: () => void;
}

const PERSONA_TAGLINE: Record<PersonaId, string> = {
  maya: 'Zara — Always Here',
  friday: 'FRIDAY · TACTICAL OPERATIONS',
  venom: 'VENOM · HIGH VELOCITY CORE',
  jarvis: 'SYSTEMS ARCHITECT ONLINE',
  ultron: 'ULTRON · STRATEGIC COMMANDER',
  custom: 'CUSTOM NEURAL CORE ACTIVE',
};

export const PersonaSwitchOverlay: React.FC<PersonaSwitchOverlayProps> = ({
  personaId,
  onDismiss,
}) => {
  if (!personaId) return null;
  const persona = PERSONAS[personaId] ?? PERSONAS.maya;
  const accent = persona.accentHex || '#0EA5E9';

  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#03050A]/85 backdrop-blur-md cursor-pointer animate-fade-in"
    >
      <div className="relative flex flex-col items-center text-center px-6">
        {/* Expanding celestial reticle rings */}
        <div
          className="relative w-40 h-40 rounded-full flex items-center justify-center"
          style={{
            boxShadow: `0 0 70px ${accent}55, inset 0 0 36px ${accent}33`,
            border: `2px solid ${accent}88`,
          }}
        >
          <div
            className="absolute inset-2 rounded-full border border-dashed animate-spin"
            style={{ borderColor: `${accent}AA`, animationDuration: '6s' }}
          />
          <div
            className="w-20 h-20 rounded-full animate-pulse"
            style={{
              background: `radial-gradient(circle, #ffffff 0%, ${accent} 45%, transparent 78%)`,
            }}
          />
        </div>

        <div
          className="mt-6 text-2xl font-display font-bold tracking-[0.18em] uppercase"
          style={{ color: accent }}
        >
          {persona.name}
        </div>
        <div className="mt-1.5 text-xs font-mono tracking-[0.22em] text-slate-300 uppercase">
          {PERSONA_TAGLINE[personaId]}
        </div>
        <div className="mt-4 text-[10px] font-mono text-slate-500">Click anywhere to continue</div>
      </div>
    </div>
  );
};
