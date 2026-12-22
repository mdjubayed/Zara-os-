import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  ExternalLink,
  Film,
  Gamepad2,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Plus,
  Receipt,
  Scissors,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  Wand2,
  Youtube,
} from 'lucide-react';
import { PERSONAS } from '../config/personas';
import type { ExpenseItem, LanguageCode, PersonaId } from '../types/maya';
import { ImageStudioPanel } from './ImageStudioPanel';
import { VideoStudioPanel, type ExternalStudioImage } from './VideoStudioPanel';

interface CreatorAndStudioHubProps {
  lang: LanguageCode;
  answerLang?: LanguageCode;
  activePersona: PersonaId;
  aiEngineConfig: Record<string, unknown>;
  expenses: ExpenseItem[];
  onAddExpense: (exp: Omit<ExpenseItem, 'id' | 'createdAtMs'>) => void;
  onDeleteExpense: (id: string) => void;
  onSpeakText: (text: string, personaOverride?: PersonaId) => Promise<void>;
  initialTab?: StudioTab;
  initialSubTab?: 'generate' | 'edit';
  navNonce?: number;
}

export type StudioTab = 'image-studio' | 'video-studio' | 'creator' | 'gaming' | 'expenses' | 'photo';

export const CreatorAndStudioHub: React.FC<CreatorAndStudioHubProps> = ({
  lang,
  answerLang = 'bn',
  activePersona,
  aiEngineConfig,
  expenses,
  onAddExpense,
  onDeleteExpense,
  onSpeakText,
  initialTab = 'image-studio',
  initialSubTab = 'generate',
  navNonce = 0,
}) => {
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [sharedStudioImages, setSharedStudioImages] = useState<ExternalStudioImage[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, navNonce]);

  // Screen Recorder & YouTube Packager State
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);

  const [ytTopic, setYtTopic] = useState('');
  const [ytGenerating, setYtGenerating] = useState(false);
  const [ytPack, setYtPack] = useState('');

  // Live Game Commentary State
  const [gameName, setGameName] = useState('BGMI / Free Fire');
  const [castPersona, setCastPersona] = useState<PersonaId>('venom');
  const [gameStreamActive, setGameStreamActive] = useState(false);
  const [autoCommentary, setAutoCommentary] = useState(false);
  const [commentating, setCommentating] = useState(false);
  const [lastCommentary, setLastCommentary] = useState('');
  const gameVideoRef = useRef<HTMLVideoElement | null>(null);
  const gameStreamRef = useRef<MediaStream | null>(null);

  // Expenses & Receipt Scanner State
  const [merchant, setMerchant] = useState('');
  const [expCategory, setExpCategory] = useState('Food');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState('BDT');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scanningReceipt, setScanningReceipt] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // Photo Studio & Social Post State
  const [posterTitle, setPosterTitle] = useState('ZARA OS HYBRID AI');
  const [posterSub, setPosterSub] = useState('Autonomous Digital Assistant');
  const [brightness, setBrightness] = useState(105);
  const [contrast, setContrast] = useState(108);
  const [saturation, setSaturation] = useState(115);
  const [photoBgUrl, setPhotoBgUrl] = useState<string | null>(null);
  const [socialCaption, setSocialCaption] = useState('');
  const [generatingCaption, setGeneratingCaption] = useState(false);
  const studioCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoUploadRef = useRef<HTMLInputElement | null>(null);

  // Screen recording timer
  useEffect(() => {
    if (!recording) return;
    const t = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [recording]);

  // Cleanup streams on unmount
  useEffect(() => {
    return () => {
      recStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      gameStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // Auto-commentary loop when game screen capture + auto mode are enabled
  useEffect(() => {
    if (!gameStreamActive || !autoCommentary) return;
    const timer = window.setInterval(() => {
      void triggerGameCommentary();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [gameStreamActive, autoCommentary, castPersona, gameName]);

  // Render Photo Studio Canvas live
  useEffect(() => {
    if (tab !== 'photo') return;
    const canvas = studioCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawPoster = (img?: HTMLImageElement) => {
      const w = 1080;
      const h = 608;
      canvas.width = w;
      canvas.height = h;
      ctx.save();
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;

      if (img) {
        const scale = Math.max(w / img.width, h / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#050811');
        g.addColorStop(0.5, '#0F172A');
        g.addColorStop(1, PERSONAS[activePersona]?.accentHex || '#0EA5E9');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      ctx.restore();

      // Dark bottom vignette for crisp text readability
      const ov = ctx.createLinearGradient(0, h * 0.35, 0, h);
      ov.addColorStop(0, 'rgba(5,8,17,0.05)');
      ov.addColorStop(1, 'rgba(5,8,17,0.88)');
      ctx.fillStyle = ov;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 54px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(posterTitle.slice(0, 40), 54, h - 108);

      ctx.fillStyle = '#38BDF8';
      ctx.font = '600 26px "DM Sans", sans-serif';
      ctx.fillText(posterSub.slice(0, 68), 54, h - 56);
    };

    if (photoBgUrl) {
      const img = new Image();
      img.onload = () => drawPoster(img);
      img.src = photoBgUrl;
    } else {
      drawPoster();
    }
  }, [tab, posterTitle, posterSub, brightness, contrast, saturation, photoBgUrl, activePersona]);

  const startScreenRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      recStreamRef.current = stream;
      recChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(recChunksRef.current, { type: mr.mimeType || 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedVideoUrl(url);
        setRecording(false);
      };
      stream.getVideoTracks()[0].onended = () => {
        if (mr.state === 'recording') mr.stop();
      };

      setRecSeconds(0);
      setRecordedVideoUrl(null);
      mr.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const stopScreenRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const generateYouTubePack = async () => {
    if (!ytTopic.trim() || ytGenerating) return;
    setYtGenerating(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Prepare a complete YouTube upload pack for a video about: "${ytTopic.trim()}". Include: 1) High-CTR Title, 2) Thumbnail Text Hook, 3) SEO Description with timestamps, 4) 12 comma-separated YouTube tags. Respond in ${answerLang === 'bn' ? 'Bengali' : 'English'}.`,
          personaId: activePersona,
          language: answerLang,
          ...aiEngineConfig,
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      setYtPack(data.reply || data.error || 'Could not generate metadata.');
    } finally {
      setYtGenerating(false);
    }
  };

  const startGameCapture = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      gameStreamRef.current = stream;
      setGameStreamActive(true);
      setTimeout(() => {
        if (gameVideoRef.current) {
          gameVideoRef.current.srcObject = stream;
          void gameVideoRef.current.play();
        }
      }, 60);
      stream.getVideoTracks()[0].onended = () => {
        setGameStreamActive(false);
        setAutoCommentary(false);
      };
    } catch {
      setGameStreamActive(false);
    }
  };

  const triggerGameCommentary = async () => {
    const vid = gameVideoRef.current;
    if (!vid || !vid.videoWidth || commentating) return;
    setCommentating(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(960, vid.videoWidth);
      canvas.height = Math.round((canvas.width / vid.videoWidth) * vid.videoHeight);
      canvas.getContext('2d')?.drawImage(vid, 0, 0, canvas.width, canvas.height);
      const b64 = canvas.toDataURL('image/jpeg', 0.78).split(',')[1];
      const castP = PERSONAS[castPersona];
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `You are live esports commentator ${castP.name} casting ${gameName}. Give 1-2 hyped, crisp sentences reacting directly to this live gameplay frame in ${answerLang === 'bn' ? 'Bengali' : 'English'}.`,
          imageBase64: b64,
          imageMimeType: 'image/jpeg',
          personaId: castPersona,
          personaPrompt: castP.systemPrompt,
          language: answerLang,
          ...aiEngineConfig,
        }),
      });
      const data = (await res.json()) as { reply?: string };
      if (data.reply) {
        setLastCommentary(data.reply);
        await onSpeakText(data.reply, castPersona);
      }
    } finally {
      setCommentating(false);
    }
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanningReceipt(true);
    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        const url = String(reader.result || '');
        const b64 = url.split(',')[1];
        if (!b64) return;
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message:
              'Read this receipt image carefully. Call record_expense with merchant, category, amount (number), currency, and date (YYYY-MM-DD), and reply in one crisp sentence confirming the logged amount.',
            imageBase64: b64,
            imageMimeType: file.type || 'image/jpeg',
            personaId: activePersona,
            language: answerLang,
            enabledTools: { webSearch: false, memory: false, tasks: false, files: false, business: true },
            ...aiEngineConfig,
          }),
        });
        const data = (await res.json()) as {
          actions?: Array<{ type: string; payload: Record<string, unknown> }>;
          reply?: string;
        };
        const expAction = data.actions?.find((a) => a.type === 'expense');
        if (expAction) {
          onAddExpense({
            merchant: String(expAction.payload.merchant || 'Receipt Item'),
            category: String(expAction.payload.category || 'Other'),
            amount: Number(expAction.payload.amount || 0),
            currency: String(expAction.payload.currency || 'BDT'),
            date: String(expAction.payload.date || new Date().toISOString().slice(0, 10)),
            notes: 'Extracted from receipt image',
          });
        } else if (data.reply) {
          setMerchant('Scanned Receipt');
        }
      } finally {
        setScanningReceipt(false);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const expenseTotals = useMemo(() => {
    const total = expenses.reduce((s, item) => s + (Number(item.amount) || 0), 0);
    return { count: expenses.length, total };
  }, [expenses]);

  const exportExpensesCsv = () => {
    const rows = [
      ['Date', 'Merchant', 'Category', 'Amount', 'Currency', 'Notes'],
      ...expenses.map((x) => [x.date, x.merchant, x.category, String(x.amount), x.currency, x.notes || '']),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zara-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPosterPng = () => {
    const canvas = studioCanvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `zara-studio-${Date.now()}.png`;
    a.click();
  };

  const generateSocialPost = async () => {
    if (generatingCaption) return;
    setGeneratingCaption(true);
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Write a catchy social media caption + 6 hashtags for a post titled "${posterTitle}" (${posterSub}) in ${answerLang === 'bn' ? 'Bengali' : 'English'}.`,
          personaId: activePersona,
          language: answerLang,
          ...aiEngineConfig,
        }),
      });
      const data = (await res.json()) as { reply?: string };
      setSocialCaption(data.reply || '');
    } finally {
      setGeneratingCaption(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F]">
        {(
          [
            { id: 'image-studio', icon: <Wand2 className="w-4 h-4 text-sky-400" />, label: lang === 'bn' ? 'ইমেজ জেনারেটর ও এডিটর' : 'Image Gen & Editor' },
            { id: 'video-studio', icon: <Film className="w-4 h-4 text-indigo-400" />, label: lang === 'bn' ? 'ভিডিও জেনারেটর ও এডিটর' : 'Video Gen & Editor' },
            { id: 'creator', icon: <Youtube className="w-4 h-4 text-rose-400" />, label: lang === 'bn' ? 'ক্রিয়েটর ও স্ক্রিন রেকর্ডার' : 'Creator & Screen Recorder' },
            { id: 'gaming', icon: <Gamepad2 className="w-4 h-4 text-emerald-400" />, label: lang === 'bn' ? 'লাইভ গেম কমেন্ট্রি' : 'Live Game Commentary' },
            { id: 'expenses', icon: <Receipt className="w-4 h-4 text-amber-400" />, label: lang === 'bn' ? 'খরচ ও রিসিপ্ট স্ক্যানার' : 'Expenses & Receipts' },
            { id: 'photo', icon: <ImageIcon className="w-4 h-4 text-teal-400" />, label: lang === 'bn' ? 'সোশ্যাল পোস্টার' : 'Social Poster' },
          ] as Array<{ id: StudioTab; icon: React.ReactNode; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
              tab === item.id
                ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-md'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {/* TAB: IMAGE GENERATOR & EDITOR */}
      {tab === 'image-studio' && (
        <ImageStudioPanel
          lang={lang}
          answerLang={answerLang}
          aiEngineConfig={aiEngineConfig}
          initialSubTab={initialTab === 'image-studio' ? initialSubTab : 'generate'}
          subTabNonce={navNonce}
          onSendToVideoStudio={(url, label) => {
            setSharedStudioImages((prev) => [{ id: `ext_${Date.now()}`, url, label: label || 'Studio Image' }, ...prev].slice(0, 8));
            setTab('video-studio');
          }}
        />
      )}

      {/* TAB: VIDEO GENERATOR & EDITOR */}
      {tab === 'video-studio' && (
        <VideoStudioPanel
          lang={lang}
          answerLang={answerLang}
          aiEngineConfig={aiEngineConfig}
          externalImages={sharedStudioImages}
          recordedVideoUrl={recordedVideoUrl}
          initialSubTab={initialTab === 'video-studio' ? initialSubTab : 'generate'}
          subTabNonce={navNonce}
        />
      )}

      {/* TAB 1: CREATOR SUITE & SCREEN RECORDER */}
      {tab === 'creator' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Video className="w-5 h-5 text-rose-400" />
                <h3 className="text-base font-semibold">Screen & Audio Recorder</h3>
              </div>
              {recording && (
                <span className="px-2.5 py-1 rounded-full bg-rose-500/20 text-rose-400 font-mono text-xs animate-pulse">
                  REC {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, '0')}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Capture gameplay, tutorials, or workflows directly from your screen and download as WebM video.
            </p>
            <div className="flex flex-wrap gap-2">
              {!recording ? (
                <button
                  type="button"
                  onClick={() => void startScreenRecording()}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Monitor className="w-4 h-4" />
                  Start Screen Recording
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopScreenRecording}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
                >
                  Stop Recording
                </button>
              )}
              {recordedVideoUrl && (
                <>
                  <a
                    href={recordedVideoUrl}
                    download={`zara-recording-${Date.now()}.webm`}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    Download Video (.webm)
                  </a>
                  <button
                    type="button"
                    onClick={() => setTab('video-studio')}
                    className="px-4 py-2 rounded-xl border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Scissors className="w-4 h-4" />
                    Edit in Video Studio
                  </button>
                </>
              )}
            </div>
            {recordedVideoUrl && (
              <video src={recordedVideoUrl} controls className="w-full rounded-xl border border-white/10 max-h-56 bg-black" />
            )}
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Youtube className="w-5 h-5 text-red-500" />
                <h3 className="text-base font-semibold">YouTube Upload & SEO Packager</h3>
              </div>
              <a
                href="https://studio.youtube.com"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-sky-400 hover:underline inline-flex items-center gap-1"
              >
                Open YT Studio <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={ytTopic}
                onChange={(e) => setYtTopic(e.target.value)}
                placeholder="Video topic (e.g. BGMI 20 Kills Clutch or AI Tutorial)"
                className="flex-1 px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <button
                type="button"
                disabled={ytGenerating || !ytTopic.trim()}
                onClick={() => void generateYouTubePack()}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {ytGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Generate SEO Pack
              </button>
            </div>
            <pre className="h-48 overflow-auto rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] p-3 text-xs whitespace-pre-wrap font-sans">
              {ytPack || 'Enter your video topic to generate CTR titles, description timestamps, and ranking tags.'}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE GAME COMMENTARY */}
      {tab === 'gaming' && (
        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Gamepad2 className="w-5 h-5 text-emerald-400" />
              <div>
                <h3 className="text-base font-semibold">Live AI Game Commentary</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stream your game window (BGMI, Free Fire, Valorant, PC games) and hear real-time voice casting.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={gameName}
                onChange={(e) => setGameName(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs w-36"
              />
              <select
                value={castPersona}
                onChange={(e) => setCastPersona(e.target.value as PersonaId)}
                className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              >
                {(['venom', 'jarvis', 'friday', 'ultron', 'maya'] as PersonaId[]).map((pid) => (
                  <option key={pid} value={pid}>{PERSONAS[pid].name} Caster</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void startGameCapture()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {gameStreamActive ? 'Reconnect Screen' : 'Capture Game Screen'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-black aspect-video overflow-hidden flex items-center justify-center">
              <video ref={gameVideoRef} autoPlay muted playsInline className={`w-full h-full object-contain ${gameStreamActive ? 'block' : 'hidden'}`} />
              {!gameStreamActive && (
                <div className="text-xs text-slate-500 text-center px-6">
                  Click "Capture Game Screen" to share your game window for live AI commentary.
                </div>
              )}
            </div>

            <div className="space-y-3 flex flex-col justify-between">
              <div className="rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] p-4 space-y-2 flex-1">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-400">
                  <span>{PERSONAS[castPersona].name} Live Call</span>
                  <Volume2 className="w-4 h-4" />
                </div>
                <p className="text-sm leading-relaxed">
                  {lastCommentary || 'Live voice commentary will appear and speak automatically once game capture starts.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!gameStreamActive || commentating}
                  onClick={() => void triggerGameCommentary()}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
                >
                  {commentating ? 'Analyzing Frame...' : 'Commentate Now'}
                </button>
                <button
                  type="button"
                  disabled={!gameStreamActive}
                  onClick={() => setAutoCommentary((a) => !a)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-40 ${
                    autoCommentary ? 'bg-rose-600 text-white' : 'border border-white/15 bg-white/5 text-slate-300'
                  }`}
                >
                  {autoCommentary ? 'Stop Auto-Cast (8s)' : 'Start Auto-Cast (8s)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXPENSES & RECEIPT SCANNER */}
      {tab === 'expenses' && (
        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">Expense Ledger & AI Receipt Scanner</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {expenseTotals.count} entries · Total logged: {expenseTotals.total.toLocaleString()}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={receiptInputRef}
                type="file"
                accept="image/*"
                onChange={handleReceiptUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={scanningReceipt}
                onClick={() => receiptInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {scanningReceipt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                {scanningReceipt ? 'Scanning Receipt...' : 'Scan Receipt Photo'}
              </button>
              <button
                type="button"
                onClick={exportExpensesCsv}
                className="px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/15 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!merchant.trim() || !expAmount) return;
              onAddExpense({
                merchant: merchant.trim(),
                category: expCategory,
                amount: Number(expAmount) || 0,
                currency: expCurrency,
                date: expDate,
              });
              setMerchant('');
              setExpAmount('');
            }}
            className="grid grid-cols-2 md:grid-cols-6 gap-2"
          >
            <input
              type="text"
              required
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="Merchant / Item"
              className="col-span-2 px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            />
            <select
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            >
              {['Food', 'Transport', 'Software', 'Utilities', 'Supplies', 'Other'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="number"
              required
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
              placeholder="Amount"
              className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            />
            <div className="flex gap-1">
              <input
                type="text"
                value={expCurrency}
                onChange={(e) => setExpCurrency(e.target.value)}
                className="w-16 px-2 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="flex-1 min-w-0 px-2 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>

          <div className="divide-y divide-black/10 dark:divide-white/10 max-h-64 overflow-y-auto">
            {expenses.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No expenses recorded yet. Upload a receipt or add an entry above.
              </div>
            ) : (
              expenses.map((ex) => (
                <div key={ex.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-semibold">{ex.merchant}</div>
                    <div className="text-slate-400">{ex.category} · {ex.date}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-amber-400">
                      {ex.currency} {ex.amount.toLocaleString()}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteExpense(ex.id)}
                      className="text-slate-400 hover:text-rose-400"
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

      {/* TAB 4: PHOTO & SOCIAL STUDIO */}
      {tab === 'photo' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3">
            <canvas ref={studioCanvasRef} className="w-full rounded-xl border border-white/10 bg-[#050811]" />
            <div className="flex flex-wrap gap-2">
              <input
                ref={photoUploadRef}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const r = new FileReader();
                  r.onload = () => setPhotoBgUrl(String(r.result || ''));
                  r.readAsDataURL(f);
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => photoUploadRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs font-medium"
              >
                Upload Photo Layer
              </button>
              <button
                type="button"
                onClick={exportPosterPng}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" /> Export Poster (.png)
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3">
            <h3 className="text-base font-semibold">Studio Editor & Social Caption AI</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={posterTitle}
                onChange={(e) => setPosterTitle(e.target.value)}
                placeholder="Poster Headline"
                className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <input
                type="text"
                value={posterSub}
                onChange={(e) => setPosterSub(e.target.value)}
                placeholder="Subtitle"
                className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <label className="space-y-1">
                <span>Brightness {brightness}%</span>
                <input type="range" min={50} max={160} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
              </label>
              <label className="space-y-1">
                <span>Contrast {contrast}%</span>
                <input type="range" min={50} max={160} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
              </label>
              <label className="space-y-1">
                <span>Saturate {saturation}%</span>
                <input type="range" min={0} max={200} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full" />
              </label>
            </div>
            <button
              type="button"
              disabled={generatingCaption}
              onClick={() => void generateSocialPost()}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {generatingCaption ? 'Writing Caption...' : 'Generate Social Post Caption'}
            </button>
            <textarea
              rows={4}
              value={socialCaption}
              onChange={(e) => setSocialCaption(e.target.value)}
              placeholder="AI-generated social media caption and hashtags appear here..."
              className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
};
