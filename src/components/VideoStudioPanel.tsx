import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCw,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import type { LanguageCode } from '../types/maya';

export interface ExternalStudioImage {
  id: string;
  url: string;
  label: string;
}

interface VideoStudioPanelProps {
  lang: LanguageCode;
  answerLang?: LanguageCode;
  aiEngineConfig: Record<string, unknown>;
  externalImages: ExternalStudioImage[];
  recordedVideoUrl?: string | null;
  initialSubTab?: VideoSubTab;
  subTabNonce?: number;
}

type VideoSubTab = 'generate' | 'edit';
type VideoAspect = '16:9' | '9:16' | '1:1';
type SlideMotion = 'zoom-in' | 'zoom-out' | 'pan-right' | 'pulse';

interface StorySlide {
  id: string;
  headline: string;
  caption: string;
  bgHex: string;
  accentHex: string;
  motion: SlideMotion;
  imageUrl?: string;
}

function getVideoDimensions(aspect: VideoAspect): { w: number; h: number } {
  if (aspect === '9:16') return { w: 720, h: 1280 };
  if (aspect === '1:1') return { w: 960, h: 960 };
  return { w: 1280, h: 720 };
}

function pickSupportedWebmMime(): string {
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return 'video/webm';
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export const VideoStudioPanel: React.FC<VideoStudioPanelProps> = ({
  lang,
  answerLang = 'bn',
  aiEngineConfig,
  externalImages,
  recordedVideoUrl,
  initialSubTab = 'generate',
  subTabNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<VideoSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, subTabNonce]);

  // --- Video Generator State ---
  const [genMode, setGenMode] = useState<'motion' | 'api'>('motion');
  const [storyPrompt, setStoryPrompt] = useState('Zara OS AI revolution: autonomous desktop control, real-time voice, and creative studio');
  const [slideCount, setSlideCount] = useState(4);
  const [secPerSlide, setSecPerSlide] = useState(3);
  const [aspect, setAspect] = useState<VideoAspect>('16:9');
  const [apiProvider, setApiProvider] = useState(String(aiEngineConfig.videoApiProvider || 'auto'));
  const [apiEndpoint, setApiEndpoint] = useState(String(aiEngineConfig.videoApiEndpoint || ''));
  const [apiKeyOverride, setApiKeyOverride] = useState('');
  const [apiModel, setApiModel] = useState(String(aiEngineConfig.videoApiModel || ''));
  const [apiSourceImageUrl, setApiSourceImageUrl] = useState('');
  const [apiGenerating, setApiGenerating] = useState(false);

  useEffect(() => {
    const p = String(aiEngineConfig.videoApiProvider || '');
    const ep = String(aiEngineConfig.videoApiEndpoint || '');
    const md = String(aiEngineConfig.videoApiModel || '');
    if (p && p !== 'auto') setApiProvider(p);
    if (ep) setApiEndpoint(ep);
    if (md) setApiModel(md);
  }, [aiEngineConfig.videoApiProvider, aiEngineConfig.videoApiEndpoint, aiEngineConfig.videoApiModel]);
  const [slides, setSlides] = useState<StorySlide[]>([
    {
      id: 'sl_1',
      headline: 'NEXT-GEN AI STUDIO',
      caption: 'Build visuals, stories, and motion clips directly inside your workspace.',
      bgHex: '#070b18',
      accentHex: '#38bdf8',
      motion: 'zoom-in',
    },
    {
      id: 'sl_2',
      headline: 'OLLAMA & MULTI-VOICE',
      caption: 'Local and cloud engines powering fast creative automation.',
      bgHex: '#0e0b22',
      accentHex: '#a855f7',
      motion: 'pan-right',
    },
    {
      id: 'sl_3',
      headline: 'READY TO EXPORT',
      caption: 'Render smooth WebM video reels with zero external software.',
      bgHex: '#07171a',
      accentHex: '#10b981',
      motion: 'pulse',
    },
  ]);
  const [storyLoading, setStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState('');
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [renderPct, setRenderPct] = useState(0);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [apiVideoProviderLabel, setApiVideoProviderLabel] = useState('');

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedSlideImgsRef = useRef<Record<string, HTMLImageElement>>({});
  const previewRafRef = useRef<number | null>(null);
  const slideImgUploadRef = useRef<{ slideId: string } | null>(null);
  const hiddenSlideFileRef = useRef<HTMLInputElement | null>(null);

  // --- Video Editor State ---
  const [editVideoUrl, setEditVideoUrl] = useState<string | null>(null);
  const [editVideoName, setEditVideoName] = useState('video-clip.webm');
  const [videoDuration, setVideoDuration] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [vBrightness, setVBrightness] = useState(100);
  const [vContrast, setVContrast] = useState(100);
  const [vSaturation, setVSaturation] = useState(100);
  const [vGrayscale, setVGrayscale] = useState(0);
  const [vSepia, setVSepia] = useState(0);
  const [vRotation, setVRotation] = useState<0 | 90 | 180 | 270>(0);
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkColor, setWatermarkColor] = useState('#ffffff');
  const [watermarkPos, setWatermarkPos] = useState<'top' | 'center' | 'bottom'>('bottom');
  const [exportingEdit, setExportingEdit] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [editedOutputUrl, setEditedOutputUrl] = useState<string | null>(null);
  const [editError, setEditError] = useState('');

  const editPreviewRef = useRef<HTMLVideoElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);
  const exportAbortRef = useRef<(() => void) | null>(null);

  // Preload slide images whenever slides change
  useEffect(() => {
    for (const s of slides) {
      if (s.imageUrl && !loadedSlideImgsRef.current[s.imageUrl]) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          loadedSlideImgsRef.current[s.imageUrl!] = img;
          drawSlideFrame(0);
        };
        img.src = s.imageUrl;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides]);

  const drawSlideFrame = (elapsedSec: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas || slides.length === 0) return;
    const { w, h } = getVideoDimensions(aspect);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalSec = Math.max(0.1, slides.length * secPerSlide);
    const wrapped = elapsedSec % totalSec;
    const idx = Math.min(slides.length - 1, Math.floor(wrapped / secPerSlide));
    const localProgress = (wrapped - idx * secPerSlide) / Math.max(0.1, secPerSlide);
    const slide = slides[idx];

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Base dark gradient
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, slide.bgHex || '#070b18');
    bgGrad.addColorStop(1, '#04060d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Background Image with Ken Burns / Pan / Pulse motion
    const img = slide.imageUrl ? loadedSlideImgsRef.current[slide.imageUrl] : undefined;
    if (img) {
      ctx.save();
      let scale = 1.04;
      let offsetX = 0;
      if (slide.motion === 'zoom-in') scale = 1.0 + localProgress * 0.14;
      else if (slide.motion === 'zoom-out') scale = 1.15 - localProgress * 0.12;
      else if (slide.motion === 'pan-right') {
        scale = 1.12;
        offsetX = (localProgress - 0.5) * w * 0.08;
      } else if (slide.motion === 'pulse') {
        scale = 1.04 + Math.sin(localProgress * Math.PI * 2) * 0.04;
      }
      const baseScale = Math.max(w / img.naturalWidth, h / img.naturalHeight) * scale;
      const dw = img.naturalWidth * baseScale;
      const dh = img.naturalHeight * baseScale;
      ctx.globalAlpha = 0.72;
      ctx.drawImage(img, (w - dw) / 2 + offsetX, (h - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      // Animated ambient glow orb
      const orbX = w * (0.25 + 0.5 * localProgress);
      const orbY = h * (0.35 + 0.12 * Math.sin(localProgress * Math.PI));
      const orb = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, Math.max(w, h) * 0.55);
      orb.addColorStop(0, `${slide.accentHex}55`);
      orb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, w, h);
    }

    // Scrim for legible typography
    const scrim = ctx.createLinearGradient(0, 0, 0, h);
    scrim.addColorStop(0, 'rgba(4,7,15,0.35)');
    scrim.addColorStop(0.55, 'rgba(4,7,15,0.52)');
    scrim.addColorStop(1, 'rgba(4,7,15,0.88)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, w, h);

    // Subtle accent bar
    const fadeAlpha =
      localProgress < 0.14 ? localProgress / 0.14 : localProgress > 0.88 ? (1 - localProgress) / 0.12 : 1;
    ctx.globalAlpha = Math.max(0, Math.min(1, fadeAlpha));
    const slideShiftY = (1 - Math.min(1, localProgress / 0.2)) * 22;

    ctx.fillStyle = slide.accentHex || '#38bdf8';
    ctx.fillRect(w * 0.08, h * 0.52 + slideShiftY, Math.min(120, w * 0.14), 5);

    // Headline
    const titlePx = Math.round(w * (aspect === '9:16' ? 0.068 : 0.052));
    ctx.font = `800 ${titlePx}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const titleLines = wrapTextLines(ctx, slide.headline, w * 0.84).slice(0, 2);
    titleLines.forEach((line, i) => {
      ctx.fillText(line, w * 0.08, h * 0.55 + slideShiftY + i * (titlePx * 1.15));
    });

    // Caption
    const capPx = Math.round(w * (aspect === '9:16' ? 0.036 : 0.025));
    ctx.font = `500 ${capPx}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#cbd5e1';
    const capLines = wrapTextLines(ctx, slide.caption, w * 0.82).slice(0, 3);
    const capStartY = h * 0.56 + slideShiftY + titleLines.length * (titlePx * 1.15) + 14;
    capLines.forEach((line, i) => {
      ctx.fillText(line, w * 0.08, capStartY + i * (capPx * 1.35));
    });

    // Progress indicator bar along bottom
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, h - 6, w, 6);
    ctx.fillStyle = slide.accentHex || '#38bdf8';
    ctx.fillRect(0, h - 6, w * (wrapped / totalSec), 6);

    ctx.restore();
  };

  // Initial static frame draw
  useEffect(() => {
    if (subTab === 'generate' && !isPlayingPreview && !renderingVideo) {
      drawSlideFrame(0.35);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subTab, slides, aspect, secPerSlide]);

  // Live preview animation loop
  useEffect(() => {
    if (!isPlayingPreview || renderingVideo || subTab !== 'generate') return;
    const start = performance.now();
    const tick = (now: number) => {
      drawSlideFrame((now - start) / 1000);
      previewRafRef.current = requestAnimationFrame(tick);
    };
    previewRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (previewRafRef.current !== null) {
        cancelAnimationFrame(previewRafRef.current);
        previewRafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlayingPreview, renderingVideo, subTab, slides, aspect, secPerSlide]);

  const handleGenerateStoryboard = async () => {
    if (!storyPrompt.trim() || storyLoading) return;
    setStoryLoading(true);
    setStoryError('');
    try {
      const res = await fetch('/api/ai/storyboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: storyPrompt.trim(),
          slideCount,
          language: answerLang,
          ...aiEngineConfig,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        slides?: Array<{
          headline: string;
          caption: string;
          bgHex: string;
          accentHex: string;
          motion: SlideMotion;
        }>;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.slides) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setSlides((prev) =>
        data.slides!.map((s, i) => ({
          id: `sl_${Date.now()}_${i}`,
          headline: s.headline,
          caption: s.caption,
          bgHex: s.bgHex,
          accentHex: s.accentHex,
          motion: s.motion,
          imageUrl: prev[i]?.imageUrl || externalImages[i]?.url,
        }))
      );
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Storyboard failed');
    } finally {
      setStoryLoading(false);
    }
  };

  const handleRenderWebmVideo = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas || slides.length === 0 || renderingVideo) return;
    setIsPlayingPreview(false);
    setRenderingVideo(true);
    setRenderPct(0);
    setStoryError('');

    try {
      drawSlideFrame(0);
      const stream = canvas.captureStream(30);
      const mime = pickSupportedWebmMime();
      const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      const totalMs = slides.length * secPerSlide * 1000;
      const donePromise = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      recorder.start(250);
      const start = performance.now();

      await new Promise<void>((resolveLoop) => {
        const step = (now: number) => {
          const elapsed = now - start;
          if (elapsed >= totalMs) {
            drawSlideFrame(totalMs / 1000 - 0.01);
            setRenderPct(100);
            resolveLoop();
            return;
          }
          drawSlideFrame(elapsed / 1000);
          setRenderPct(Math.min(99, Math.round((elapsed / totalMs) * 100)));
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      await donePromise;
      const blob = new Blob(chunks, { type: 'video/webm' });
      if (generatedVideoUrl && generatedVideoUrl.startsWith('blob:')) URL.revokeObjectURL(generatedVideoUrl);
      setApiVideoProviderLabel('Motion Studio (.webm)');
      setGeneratedVideoUrl(URL.createObjectURL(blob));
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Video rendering failed in this browser');
    } finally {
      setRenderingVideo(false);
    }
  };

  const handleGenerateExternalApiVideo = async () => {
    if (!storyPrompt.trim() || apiGenerating) return;
    setApiGenerating(true);
    setStoryError('');
    try {
      const res = await fetch('/api/ai/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: storyPrompt.trim(),
          aspectRatio: aspect,
          imageUrl: apiSourceImageUrl.trim() || undefined,
          ...aiEngineConfig,
          videoApiProvider: apiProvider || aiEngineConfig.videoApiProvider || 'auto',
          ...(apiEndpoint.trim() ? { videoApiEndpoint: apiEndpoint.trim() } : {}),
          ...(apiKeyOverride.trim() ? { videoApiKey: apiKeyOverride.trim() } : {}),
          ...(apiModel.trim() ? { videoApiModel: apiModel.trim() } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        videoUrl?: string;
        providerLabel?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.videoUrl) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      if (generatedVideoUrl && generatedVideoUrl.startsWith('blob:')) URL.revokeObjectURL(generatedVideoUrl);
      setApiVideoProviderLabel(data.providerLabel || 'External AI Video API');
      setGeneratedVideoUrl(data.videoUrl);
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'External AI Video generation failed');
    } finally {
      setApiGenerating(false);
    }
  };

  // --- Video Editor Handlers ---
  const loadVideoSource = (url: string, label: string) => {
    setEditVideoUrl(url);
    setEditVideoName(label);
    setEditedOutputUrl(null);
    setEditError('');
    setTrimStart(0);
    setTrimEnd(0);
    setVideoDuration(0);
  };

  const handleUploadEditVideo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadVideoSource(url, file.name);
    e.target.value = '';
  };

  useEffect(() => {
    if (editPreviewRef.current) {
      editPreviewRef.current.playbackRate = speed;
    }
  }, [speed, editVideoUrl]);

  const handleExportEditedVideo = async () => {
    if (!editVideoUrl || exportingEdit) return;
    setExportingEdit(true);
    setExportPct(0);
    setEditError('');

    const srcVideo = document.createElement('video');
    srcVideo.src = editVideoUrl;
    srcVideo.muted = true;
    srcVideo.playsInline = true;
    srcVideo.crossOrigin = 'anonymous';

    let stopped = false;
    let recorder: MediaRecorder | null = null;
    exportAbortRef.current = () => {
      stopped = true;
      srcVideo.pause();
      if (recorder && recorder.state === 'recording') {
        recorder.stop();
      }
    };

    try {
      await new Promise<void>((resolve, reject) => {
        srcVideo.onloadedmetadata = () => resolve();
        srcVideo.onerror = () => reject(new Error('Could not decode video file'));
      });

      const dur = Number.isFinite(srcVideo.duration) && srcVideo.duration > 0 ? srcVideo.duration : 10;
      const startSec = Math.max(0, Math.min(trimStart, dur - 0.2));
      const endSec = trimEnd > startSec ? Math.min(trimEnd, dur) : dur;
      const rawW = srcVideo.videoWidth || 1280;
      const rawH = srcVideo.videoHeight || 720;

      const rotated = vRotation === 90 || vRotation === 270;
      const outMax = 1280;
      const baseW = rotated ? rawH : rawW;
      const baseH = rotated ? rawW : rawH;
      const scale = Math.min(1, outMax / Math.max(baseW, baseH));
      const outW = Math.max(2, Math.round(baseW * scale));
      const outH = Math.max(2, Math.round(baseH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context unavailable');

      srcVideo.currentTime = startSec;
      await new Promise<void>((resolve) => {
        srcVideo.onseeked = () => resolve();
      });

      const canvasStream = canvas.captureStream(30);
      const mime = pickSupportedWebmMime();
      recorder = new MediaRecorder(canvasStream, { mimeType: mime, videoBitsPerSecond: 3_500_000 });
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      const stopPromise = new Promise<void>((resolve) => {
        recorder!.onstop = () => resolve();
      });

      srcVideo.playbackRate = speed;
      recorder.start(250);
      await srcVideo.play();

      await new Promise<void>((resolveDraw) => {
        const drawFrame = () => {
          if (stopped || srcVideo.ended || srcVideo.currentTime >= endSec) {
            setExportPct(100);
            srcVideo.pause();
            resolveDraw();
            return;
          }

          ctx.save();
          ctx.clearRect(0, 0, outW, outH);
          ctx.filter = `brightness(${vBrightness}%) contrast(${vContrast}%) saturate(${vSaturation}%) grayscale(${vGrayscale}%) sepia(${vSepia}%)`;

          ctx.save();
          ctx.translate(outW / 2, outH / 2);
          ctx.rotate((vRotation * Math.PI) / 180);
          const drawW = rotated ? outH : outW;
          const drawH = rotated ? outW : outH;
          ctx.drawImage(srcVideo, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
          ctx.filter = 'none';

          if (watermarkText.trim()) {
            const px = Math.max(22, Math.round(outW * 0.036));
            ctx.font = `700 ${px}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.shadowColor = 'rgba(0,0,0,0.85)';
            ctx.shadowBlur = 14;
            ctx.fillStyle = watermarkColor;
            const y =
              watermarkPos === 'top' ? outH * 0.1 : watermarkPos === 'center' ? outH * 0.5 : outH * 0.9;
            ctx.fillText(watermarkText.trim(), outW / 2, y, outW * 0.9);
          }
          ctx.restore();

          const span = Math.max(0.1, endSec - startSec);
          setExportPct(Math.min(99, Math.round(((srcVideo.currentTime - startSec) / span) * 100)));
          requestAnimationFrame(drawFrame);
        };
        requestAnimationFrame(drawFrame);
      });

      if (recorder.state === 'recording') {
        recorder.stop();
      }
      await stopPromise;

      if (!stopped && chunks.length > 0) {
        const outBlob = new Blob(chunks, { type: 'video/webm' });
        if (editedOutputUrl) URL.revokeObjectURL(editedOutputUrl);
        setEditedOutputUrl(URL.createObjectURL(outBlob));
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Video export failed');
    } finally {
      exportAbortRef.current = null;
      setExportingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Sub-Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F]">
          <button
            type="button"
            onClick={() => setSubTab('generate')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'generate'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'ভিডিও জেনারেটর' : 'Video Generator'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('edit')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              subTab === 'edit'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <Scissors className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'ভিডিও এডিটর' : 'Video Editor'}
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'bn'
            ? 'AI স্টোরিবোর্ড মোশন রেন্ডারার + ব্রাউজার ভিডিও ট্রিমিং ও ফিল্টার (.webm)'
            : 'AI Storyboard Motion Renderer + Browser Trim & Filter Editor (.webm)'}
        </div>
      </div>

      {/* SUB-TAB 1: VIDEO GENERATOR */}
      {subTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4 max-h-[660px] overflow-y-auto">
            {/* Generator Mode Toggle */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]">
              <button
                type="button"
                onClick={() => setGenMode('motion')}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  genMode === 'motion' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'bn' ? 'মোশন স্টোরিবোর্ড' : 'Motion Storyboard'}
              </button>
              <button
                type="button"
                onClick={() => setGenMode('api')}
                className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                  genMode === 'api' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lang === 'bn' ? 'এক্সটার্নাল AI ভিডিও API' : 'External AI Video API'}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-semibold">
                  {genMode === 'api'
                    ? lang === 'bn'
                      ? 'এক্সটার্নাল AI ভিডিও API (Fal / Replicate / FreeLLMAPI / OmniRoute)'
                      : 'External AI Video Generator API'
                    : lang === 'bn'
                      ? 'AI স্টোরিবোর্ড ও মোশন জেনারেটর'
                      : 'AI Storyboard & Motion Generator'}
                </h3>
              </div>
              <textarea
                rows={genMode === 'api' ? 3 : 2}
                value={storyPrompt}
                onChange={(e) => setStoryPrompt(e.target.value)}
                placeholder="Describe your video concept..."
                className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              {genMode === 'motion' ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={slideCount}
                    onChange={(e) => setSlideCount(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                  >
                    {[3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>{n} Slides</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={storyLoading || !storyPrompt.trim()}
                    onClick={() => void handleGenerateStoryboard()}
                    className="flex-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {storyLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {storyLoading ? 'Building Storyboard...' : 'AI Auto-Storyboard'}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 pt-1 text-xs">
                  <select
                    value={apiProvider}
                    onChange={(e) => setApiProvider(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]"
                  >
                    <option value="auto">Auto (Settings Video API / FreeLLMAPI / OmniRoute)</option>
                    <option value="fal">Fal.ai (Luma / Kling / Wan)</option>
                    <option value="replicate">Replicate (Minimax / Hunyuan)</option>
                    <option value="luma">Luma Dream Machine</option>
                    <option value="runway">Runway Gen-4</option>
                    <option value="freellm">FreeLLMAPI Video Endpoint</option>
                    <option value="omniroute">OmniRoute Video Endpoint</option>
                    <option value="custom">Custom Video Endpoint</option>
                  </select>
                  <input
                    type="password"
                    value={apiKeyOverride}
                    onChange={(e) => setApiKeyOverride(e.target.value)}
                    placeholder={aiEngineConfig.videoApiKey ? 'Using key from Settings (optional override)' : 'Paste Video API Key (or set in Settings → AI Engine)'}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={apiEndpoint}
                    onChange={(e) => setApiEndpoint(e.target.value)}
                    placeholder="Custom endpoint URL (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={apiModel}
                    onChange={(e) => setApiModel(e.target.value)}
                    placeholder="Model ID (e.g. minimax/video-01, fal-ai/luma-dream-machine)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={apiSourceImageUrl}
                    onChange={(e) => setApiSourceImageUrl(e.target.value)}
                    placeholder="Optional Image-to-Video source URL"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-[11px]"
                  />
                  <button
                    type="button"
                    disabled={apiGenerating || !storyPrompt.trim()}
                    onClick={() => void handleGenerateExternalApiVideo()}
                    className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    {apiGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
                    {apiGenerating
                      ? (lang === 'bn' ? 'API থেকে ভিডিও তৈরি হচ্ছে...' : 'Generating AI Video via API...')
                      : (lang === 'bn' ? 'AI ভিডিও জেনারেট করুন (API)' : 'Generate AI Video via API')}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-black/10 dark:border-white/10 pt-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-400">Aspect Ratio</span>
                <select
                  value={aspect}
                  onChange={(e) => setAspect(e.target.value as VideoAspect)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]"
                >
                  <option value="16:9">16:9 YouTube (1280×720)</option>
                  <option value="9:16">9:16 Shorts/Reels (720×1280)</option>
                  <option value="1:1">1:1 Square (960×960)</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-400">Sec / Slide ({secPerSlide}s)</span>
                <input
                  type="range"
                  min={2}
                  max={6}
                  value={secPerSlide}
                  onChange={(e) => setSecPerSlide(Number(e.target.value))}
                  className="w-full mt-2"
                />
              </label>
            </div>

            <input
              ref={hiddenSlideFileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                const targetId = slideImgUploadRef.current?.slideId;
                if (!file || !targetId) return;
                const reader = new FileReader();
                reader.onload = () => {
                  const url = String(reader.result || '');
                  setSlides((prev) =>
                    prev.map((sl) => (sl.id === targetId ? { ...sl, imageUrl: url } : sl))
                  );
                };
                reader.readAsDataURL(file);
                e.target.value = '';
              }}
            />

            <div className="space-y-2.5 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Slides ({slides.length})</span>
                <button
                  type="button"
                  onClick={() =>
                    setSlides((prev) => [
                      ...prev,
                      {
                        id: `sl_${Date.now()}`,
                        headline: `SCENE ${prev.length + 1}`,
                        caption: 'Add your scene caption here.',
                        bgHex: '#090d1c',
                        accentHex: '#38bdf8',
                        motion: 'zoom-in',
                      },
                    ])
                  }
                  className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/15 text-[11px] font-medium inline-flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Slide
                </button>
              </div>

              {slides.map((slide, idx) => (
                <div
                  key={slide.id}
                  className="p-3 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-sky-400">Scene {idx + 1}</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={slide.motion}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s) =>
                              s.id === slide.id ? { ...s, motion: e.target.value as SlideMotion } : s
                            )
                          )
                        }
                        className="px-2 py-1 rounded border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-[11px]"
                      >
                        <option value="zoom-in">Zoom In</option>
                        <option value="zoom-out">Zoom Out</option>
                        <option value="pan-right">Pan Right</option>
                        <option value="pulse">Pulse</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          slideImgUploadRef.current = { slideId: slide.id };
                          hiddenSlideFileRef.current?.click();
                        }}
                        className="px-2 py-1 rounded border border-black/10 dark:border-white/15 text-[11px] inline-flex items-center gap-1"
                      >
                        <ImageIcon className="w-3 h-3" /> BG
                      </button>
                      {slides.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSlides((prev) => prev.filter((s) => s.id !== slide.id))}
                          className="text-slate-400 hover:text-rose-400 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={slide.headline}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s) => (s.id === slide.id ? { ...s, headline: e.target.value } : s))
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs font-medium"
                  />
                  <input
                    type="text"
                    value={slide.caption}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s) => (s.id === slide.id ? { ...s, caption: e.target.value } : s))
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-[11px]"
                  />
                  {externalImages.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                      {externalImages.map((ext) => (
                        <button
                          key={ext.id}
                          type="button"
                          onClick={() =>
                            setSlides((prev) =>
                              prev.map((s) => (s.id === slide.id ? { ...s, imageUrl: ext.url } : s))
                            )
                          }
                          title={ext.label}
                          className={`shrink-0 w-9 h-9 rounded overflow-hidden border ${
                            slide.imageUrl === ext.url ? 'border-sky-400' : 'border-white/10 opacity-75'
                          }`}
                        >
                          <img src={ext.url} alt={ext.label} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {storyError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                {storyError}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={renderingVideo}
                  onClick={() => setIsPlayingPreview((p) => !p)}
                  className="px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {isPlayingPreview ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {isPlayingPreview ? 'Pause Preview' : 'Play Preview'}
                </button>
                <button
                  type="button"
                  disabled={renderingVideo || slides.length === 0}
                  onClick={() => void handleRenderWebmVideo()}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {renderingVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                  {renderingVideo ? `Rendering ${renderPct}%` : 'Render Video (.webm)'}
                </button>
              </div>
              <span className="text-xs text-slate-400">
                Total: {slides.length * secPerSlide}s · {aspect}
              </span>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#050811] p-2 flex items-center justify-center">
              <canvas
                ref={previewCanvasRef}
                className="max-h-[360px] max-w-full w-auto h-auto rounded-lg"
              />
            </div>

            {generatedVideoUrl && (
              <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-400">Rendered Output Ready</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        loadVideoSource(generatedVideoUrl, `zara-story-${Date.now()}.webm`);
                        setSubTab('edit');
                      }}
                      className="px-3 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-sky-400 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Scissors className="w-3.5 h-3.5" /> Open in Video Editor
                    </button>
                    <a
                      href={generatedVideoUrl}
                      download={`zara-video-${Date.now()}.webm`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> Download .webm
                    </a>
                  </div>
                </div>
                <video src={generatedVideoUrl} controls className="w-full max-h-56 rounded-xl bg-black border border-white/10" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: VIDEO EDITOR */}
      {subTab === 'edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={editFileInputRef}
                  type="file"
                  accept="video/*"
                  onChange={handleUploadEditVideo}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => editFileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'ভিডিও আপলোড' : 'Upload Video'}
                </button>
                {recordedVideoUrl && (
                  <button
                    type="button"
                    onClick={() => loadVideoSource(recordedVideoUrl, 'screen-recording.webm')}
                    className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-semibold"
                  >
                    Load Screen Recording
                  </button>
                )}
              </div>

              {editVideoUrl && (
                <span className="text-xs text-slate-400 truncate max-w-[220px]">{editVideoName}</span>
              )}
            </div>

            {editVideoUrl ? (
              <div className="space-y-3">
                <div className="relative rounded-xl overflow-hidden border border-white/10 bg-black flex items-center justify-center min-h-[260px]">
                  <video
                    ref={editPreviewRef}
                    src={editVideoUrl}
                    controls
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) {
                        setVideoDuration(d);
                        setTrimStart(0);
                        setTrimEnd(Number(d.toFixed(2)));
                      }
                    }}
                    onTimeUpdate={(e) => {
                      if (trimEnd > trimStart && e.currentTarget.currentTime > trimEnd) {
                        e.currentTarget.currentTime = trimStart;
                      }
                    }}
                    style={{
                      filter: `brightness(${vBrightness}%) contrast(${vContrast}%) saturate(${vSaturation}%) grayscale(${vGrayscale}%) sepia(${vSepia}%)`,
                      transform: `rotate(${vRotation}deg)`,
                    }}
                    className="max-h-[340px] w-auto"
                  />
                  {watermarkText.trim() && (
                    <div
                      style={{ color: watermarkColor }}
                      className={`pointer-events-none absolute inset-x-4 text-center font-bold text-lg drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] ${
                        watermarkPos === 'top'
                          ? 'top-4'
                          : watermarkPos === 'center'
                            ? 'top-1/2 -translate-y-1/2'
                            : 'bottom-12'
                      }`}
                    >
                      {watermarkText}
                    </div>
                  )}
                </div>

                {editError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                    {editError}
                  </div>
                )}

                {editedOutputUrl && (
                  <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-emerald-400">Edited Video Ready</span>
                      <a
                        href={editedOutputUrl}
                        download={`zara-edited-${Date.now()}.webm`}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" /> Download Edited .webm
                      </a>
                    </div>
                    <video src={editedOutputUrl} controls className="w-full max-h-52 rounded-xl bg-black border border-white/10" />
                  </div>
                )}
              </div>
            ) : (
              <div className="min-h-[300px] flex flex-col items-center justify-center text-center px-6 space-y-3 border border-dashed border-black/15 dark:border-white/15 rounded-xl bg-slate-50 dark:bg-[#050811]">
                <Scissors className="w-10 h-10 text-sky-400/70" />
                <div className="text-sm font-semibold">
                  {lang === 'bn' ? 'এডিট করার জন্য একটি ভিডিও আপলোড করুন' : 'Upload a Video to Trim, Filter & Export'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  {lang === 'bn'
                    ? 'MP4, WebM বা MOV ফাইল দিন অথবা Creator ট্যাবের স্ক্রিন রেকর্ডিং সরাসরি লোড করুন।'
                    : 'Supports MP4, WebM, or MOV files directly in the browser, or load your latest Screen Recording.'}
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            {/* Trim */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Scissors className="w-3.5 h-3.5 text-sky-400" />
                {lang === 'bn' ? 'ট্রিম ও স্পিড' : 'Trim & Playback Speed'}
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Start (sec)</span>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, trimEnd - 0.1)}
                    step={0.1}
                    value={trimStart}
                    onChange={(e) => setTrimStart(Math.max(0, Number(e.target.value)))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">End (sec · Max {videoDuration.toFixed(1)}s)</span>
                  <input
                    type="number"
                    min={trimStart + 0.1}
                    max={Math.max(trimStart + 0.2, videoDuration || 999)}
                    step={0.1}
                    value={trimEnd}
                    onChange={(e) => setTrimEnd(Math.max(trimStart + 0.1, Number(e.target.value)))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpeed(sp)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                      speed === sp
                        ? 'border-sky-500 bg-sky-500/20 text-sky-400'
                        : 'border-black/10 dark:border-white/10 text-slate-400'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            {/* Rotate & Filters */}
            <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                  {lang === 'bn' ? 'কালার গ্রেডিং ও রোটেট' : 'Filters & Rotation'}
                </div>
                <button
                  type="button"
                  onClick={() => setVRotation((r) => (((r + 90) % 360) as 0 | 90 | 180 | 270))}
                  className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/15 text-[11px] inline-flex items-center gap-1"
                >
                  <RotateCw className="w-3 h-3" /> {vRotation}°
                </button>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <label className="space-y-1">
                  <span>Brightness {vBrightness}%</span>
                  <input type="range" min={50} max={170} value={vBrightness} onChange={(e) => setVBrightness(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Contrast {vContrast}%</span>
                  <input type="range" min={50} max={170} value={vContrast} onChange={(e) => setVContrast(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Saturation {vSaturation}%</span>
                  <input type="range" min={0} max={200} value={vSaturation} onChange={(e) => setVSaturation(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Grayscale {vGrayscale}%</span>
                  <input type="range" min={0} max={100} value={vGrayscale} onChange={(e) => setVGrayscale(Number(e.target.value))} className="w-full" />
                </label>
                <label className="col-span-2 space-y-1">
                  <span>Sepia {vSepia}%</span>
                  <input type="range" min={0} max={100} value={vSepia} onChange={(e) => setVSepia(Number(e.target.value))} className="w-full" />
                </label>
              </div>
            </div>

            {/* Watermark */}
            <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="text-xs font-semibold text-slate-300">
                {lang === 'bn' ? 'টেক্সট ওয়াটারমার্ক / টাইটেল' : 'Text Watermark / Title'}
              </div>
              <input
                type="text"
                value={watermarkText}
                onChange={(e) => setWatermarkText(e.target.value)}
                placeholder="Channel handle or title overlay..."
                className="w-full px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="color"
                  value={watermarkColor}
                  onChange={(e) => setWatermarkColor(e.target.value)}
                  className="w-8 h-7 rounded border border-white/15 bg-transparent cursor-pointer"
                />
                <select
                  value={watermarkPos}
                  onChange={(e) => setWatermarkPos(e.target.value as 'top' | 'center' | 'bottom')}
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811]"
                >
                  <option value="top">Top Overlay</option>
                  <option value="center">Center Overlay</option>
                  <option value="bottom">Bottom Overlay</option>
                </select>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={!editVideoUrl || exportingEdit}
                onClick={() => void handleExportEditedVideo()}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {exportingEdit ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {exportingEdit ? `Exporting ${exportPct}%` : 'Export Edited Video (.webm)'}
              </button>
              {exportingEdit && (
                <button
                  type="button"
                  onClick={() => exportAbortRef.current?.()}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Square className="w-3.5 h-3.5" /> Stop
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
