import React, { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Crop,
  Download,
  Film,
  FlipHorizontal,
  FlipVertical,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  RotateCw,
  Sliders,
  Sparkles,
  Trash2,
  Type as TypeIcon,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { LanguageCode } from '../types/maya';

interface ImageStudioPanelProps {
  lang: LanguageCode;
  answerLang?: LanguageCode;
  aiEngineConfig: Record<string, unknown>;
  onSendToVideoStudio: (dataUrl: string, label?: string) => void;
  initialSubTab?: ImageSubTab;
  subTabNonce?: number;
}

type ImageSubTab = 'generate' | 'edit';
type AspectPreset = '1:1' | '16:9' | '9:16' | '4:5';
type CropPreset = 'original' | '1:1' | '16:9' | '9:16' | '4:5';

interface GeneratedAsset {
  id: string;
  dataUrl: string;
  svg?: string;
  title: string;
  providerLabel: string;
  note?: string;
}

interface BrushStroke {
  color: string;
  width: number;
  points: Array<{ x: number; y: number }>; // normalized 0..1 on rendered canvas
}

async function rasterizeSvgToPngDataUrl(svg: string, width: number, height: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#050811';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const out = canvas.toDataURL('image/png');
        URL.revokeObjectURL(url);
        resolve(out);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to rasterize SVG artwork'));
    };
    img.src = url;
  });
}

export const ImageStudioPanel: React.FC<ImageStudioPanelProps> = ({
  lang,
  answerLang = 'bn',
  aiEngineConfig,
  onSendToVideoStudio,
  initialSubTab = 'generate',
  subTabNonce = 0,
}) => {
  const [subTab, setSubTab] = useState<ImageSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, subTabNonce]);

  // --- AI Image Generator State ---
  const [prompt, setPrompt] = useState('Futuristic Dhaka cyberpunk skyline with glowing neon skybridges at night');
  const [style, setStyle] = useState('Cyberpunk Neon');
  const [aspectRatio, setAspectRatio] = useState<AspectPreset>('1:1');
  const configuredImageKey = String(aiEngineConfig.imageApiKey || '');
  const configuredImageProvider = String(aiEngineConfig.imageApiProvider || 'auto');
  const configuredImageEndpoint = String(aiEngineConfig.imageApiEndpoint || '');
  const configuredImageModel = String(aiEngineConfig.imageApiModel || '');

  const [tryNativeImageApi, setTryNativeImageApi] = useState(
    Boolean(configuredImageKey || configuredImageEndpoint)
  );
  const [inlineProvider, setInlineProvider] = useState(configuredImageProvider);
  const [inlineEndpoint, setInlineEndpoint] = useState(configuredImageEndpoint);
  const [inlineApiKey, setInlineApiKey] = useState('');
  const [diffusionModel, setDiffusionModel] = useState(configuredImageModel || 'fal-ai/flux/schnell');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [assets, setAssets] = useState<GeneratedAsset[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (configuredImageProvider && configuredImageProvider !== 'auto') setInlineProvider(configuredImageProvider);
    if (configuredImageEndpoint) setInlineEndpoint(configuredImageEndpoint);
    if (configuredImageModel) setDiffusionModel(configuredImageModel);
    if (configuredImageKey || configuredImageEndpoint) setTryNativeImageApi(true);
  }, [configuredImageProvider, configuredImageEndpoint, configuredImageModel, configuredImageKey]);

  const activeAsset = assets.find((a) => a.id === selectedAssetId) || assets[0] || null;

  // --- Interactive Image Editor State ---
  const [editorSourceUrl, setEditorSourceUrl] = useState<string | null>(null);
  const [editorTitle, setEditorTitle] = useState('Studio Artwork');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [blurPx, setBlurPx] = useState(0);
  const [sepia, setSepia] = useState(0);
  const [grayscale, setGrayscale] = useState(0);
  const [vignette, setVignette] = useState(15);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [cropPreset, setCropPreset] = useState<CropPreset>('original');

  const [overlayText, setOverlayText] = useState('');
  const [overlayColor, setOverlayColor] = useState('#ffffff');
  const [overlaySize, setOverlaySize] = useState(56);
  const [overlayPos, setOverlayPos] = useState<'top' | 'center' | 'bottom'>('bottom');

  const [brushMode, setBrushMode] = useState(false);
  const [brushColor, setBrushColor] = useState('#38bdf8');
  const [brushSize, setBrushSize] = useState(8);
  const [strokes, setStrokes] = useState<BrushStroke[]>([]);
  const drawingRef = useRef(false);

  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Generate Image Handler
  const handleGenerate = async () => {
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setGenError('');
    try {
      const effectiveProvider = inlineProvider || configuredImageProvider || 'auto';
      const effectiveEndpoint = inlineEndpoint.trim() || configuredImageEndpoint;
      const effectiveKey = inlineApiKey.trim() || configuredImageKey;
      const effectiveModel = diffusionModel.trim() || configuredImageModel;
      const res = await fetch('/api/ai/generate-svg', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt.trim(),
          style,
          aspectRatio,
          tryNativeImageApi: tryNativeImageApi || Boolean(effectiveKey || effectiveEndpoint),
          diffusionModel: effectiveModel || undefined,
          language: answerLang,
          ...aiEngineConfig,
          imageApiProvider: effectiveProvider,
          ...(effectiveEndpoint ? { imageApiEndpoint: effectiveEndpoint } : {}),
          ...(effectiveKey ? { imageApiKey: effectiveKey } : {}),
          ...(effectiveModel ? { imageApiModel: effectiveModel } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        kind?: 'svg' | 'raster';
        svg?: string;
        dataUrl?: string;
        width?: number;
        height?: number;
        title?: string;
        providerLabel?: string;
        note?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      let finalDataUrl = data.dataUrl || '';
      if (data.kind === 'svg' && data.svg) {
        finalDataUrl = await rasterizeSvgToPngDataUrl(data.svg, data.width || 1024, data.height || 1024);
      }
      if (!finalDataUrl) {
        throw new Error('No image output received');
      }

      const item: GeneratedAsset = {
        id: `img_${Date.now()}`,
        dataUrl: finalDataUrl,
        svg: data.svg,
        title: data.title || prompt.trim().slice(0, 48),
        providerLabel: data.providerLabel || 'AI Engine',
        note: data.note,
      };
      setAssets((prev) => [item, ...prev].slice(0, 8));
      setSelectedAssetId(item.id);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Image generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const openInEditor = (dataUrl: string, title = 'Generated Image') => {
    setEditorSourceUrl(dataUrl);
    setEditorTitle(title);
    setStrokes([]);
    setSubTab('edit');
  };

  // Load editor image element whenever editorSourceUrl changes
  useEffect(() => {
    if (!editorSourceUrl) {
      loadedImageRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedImageRef.current = img;
      renderEditorCanvas();
    };
    img.src = editorSourceUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorSourceUrl]);

  const computeCanvasDimensions = (srcW: number, srcH: number): { w: number; h: number } => {
    const rotated = rotationDeg % 180 !== 0;
    const baseW = rotated ? srcH : srcW;
    const baseH = rotated ? srcW : srcH;

    let ratio: number;
    if (cropPreset === '1:1') ratio = 1;
    else if (cropPreset === '16:9') ratio = 16 / 9;
    else if (cropPreset === '9:16') ratio = 9 / 16;
    else if (cropPreset === '4:5') ratio = 4 / 5;
    else ratio = baseW / Math.max(1, baseH);

    const maxDim = 1280;
    if (ratio >= 1) {
      return { w: maxDim, h: Math.round(maxDim / ratio) };
    }
    return { w: Math.round(maxDim * ratio), h: maxDim };
  };

  const renderEditorCanvas = () => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = loadedImageRef.current;
    const srcW = img?.naturalWidth || 1080;
    const srcH = img?.naturalHeight || 1080;
    const { w, h } = computeCanvasDimensions(srcW, srcH);

    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.save();
    ctx.clearRect(0, 0, w, h);

    // Filter pipeline
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%) blur(${blurPx}px) sepia(${sepia}%) grayscale(${grayscale}%)`;

    if (img) {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

      const rotated = rotationDeg % 180 !== 0;
      const targetW = rotated ? h : w;
      const targetH = rotated ? w : h;
      const scale = Math.max(targetW / srcW, targetH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#071226');
      grad.addColorStop(0.5, '#0f172a');
      grad.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // Vignette
    if (vignette > 0) {
      const rad = ctx.createRadialGradient(w / 2, h / 2, w * 0.25, w / 2, h / 2, Math.max(w, h) * 0.72);
      rad.addColorStop(0, 'rgba(0,0,0,0)');
      rad.addColorStop(1, `rgba(0,0,0,${(vignette / 100) * 0.85})`);
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, w, h);
    }

    // Brush strokes
    for (const s of strokes) {
      if (s.points.length < 2) continue;
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width * (w / 900);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(s.points[0].x * w, s.points[0].y * h);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * w, s.points[i].y * h);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Text overlay
    if (overlayText.trim()) {
      ctx.save();
      const scaledSize = Math.round(overlaySize * (w / 1080));
      ctx.font = `700 ${scaledSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = overlayColor;
      const y =
        overlayPos === 'top' ? h * 0.14 : overlayPos === 'center' ? h * 0.5 : h * 0.86;
      ctx.fillText(overlayText.trim(), w / 2, y, w * 0.9);
      ctx.restore();
    }
  };

  useEffect(() => {
    if (subTab === 'edit') {
      renderEditorCanvas();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    subTab,
    brightness,
    contrast,
    saturation,
    blurPx,
    sepia,
    grayscale,
    vignette,
    rotationDeg,
    flipH,
    flipV,
    cropPreset,
    overlayText,
    overlayColor,
    overlaySize,
    overlayPos,
    strokes,
  ]);

  const handleUploadEditFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setEditorSourceUrl(String(reader.result || ''));
      setEditorTitle(file.name.replace(/\.[^.]+$/, ''));
      setStrokes([]);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!brushMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getNormalizedPoint(e);
    setStrokes((prev) => [...prev, { color: brushColor, width: brushSize, points: [pt, pt] }]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!brushMode || !drawingRef.current) return;
    const pt = getNormalizedPoint(e);
    setStrokes((prev) => {
      if (prev.length === 0) return prev;
      const next = [...prev];
      const last = next[next.length - 1];
      next[next.length - 1] = { ...last, points: [...last.points, pt] };
      return next;
    });
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const resetEditor = () => {
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setBlurPx(0);
    setSepia(0);
    setGrayscale(0);
    setVignette(15);
    setRotationDeg(0);
    setFlipH(false);
    setFlipV(false);
    setCropPreset('original');
    setOverlayText('');
    setStrokes([]);
  };

  const exportEdited = (format: 'png' | 'jpeg') => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const dataUrl = canvas.toDataURL(mime, 0.94);
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `zara-edited-${Date.now()}.${format === 'jpeg' ? 'jpg' : 'png'}`;
    a.click();
  };

  const sendEditedToVideo = () => {
    const canvas = editorCanvasRef.current;
    if (!canvas) return;
    onSendToVideoStudio(canvas.toDataURL('image/png'), editorTitle || 'Edited Image');
  };

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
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
            <Wand2 className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'ইমেজ জেনারেটর' : 'Image Generator'}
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
            <Sliders className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'ইমেজ এডিটর' : 'Image Editor'}
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400">
          {lang === 'bn'
            ? 'Ollama / Free AI ভেক্টর-টু-PNG + ব্রাউজার ক্যানভাস এডিটর'
            : 'Ollama / Free AI Vector-to-PNG + Browser Canvas Editor'}
        </div>
      </div>

      {/* SUB-TAB 1: IMAGE GENERATOR */}
      {subTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-sky-400" />
              <h3 className="text-base font-semibold">
                {lang === 'bn' ? 'AI ইমেজ ও পোস্টার জেনারেটর' : 'AI Image & Poster Generator'}
              </h3>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {lang === 'bn' ? 'ছবির প্রম্পট লিখুন' : 'Image Prompt'}
              </label>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={lang === 'bn' ? 'কী ধরনের ছবি বানাতে চান লিখুন...' : 'Describe the illustration, logo, or poster...'}
                className="w-full px-3 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/50"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Neon futuristic cyber robot portrait with glowing cyan visor',
                'Minimalist geometric mountain sunset gradient poster',
                'Modern eSports dragon shield emblem logo dark gold',
                '3D abstract glass spheres floating in deep space lighting',
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] hover:border-sky-500/40 text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[200px]"
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Style</span>
                <select
                  value={style}
                  onChange={(e) => setStyle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                >
                  {['Cyberpunk Neon', 'Minimal Poster', 'Neon Logo', 'Abstract 3D', 'Vector Art'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Aspect Ratio</span>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectPreset)}
                  className="w-full px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                >
                  <option value="1:1">1:1 Square (1024×1024)</option>
                  <option value="16:9">16:9 Landscape (1280×720)</option>
                  <option value="9:16">9:16 Portrait / Reel (720×1280)</option>
                  <option value="4:5">4:5 Social Post (960×1200)</option>
                </select>
              </label>
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={tryNativeImageApi}
                  onChange={(e) => setTryNativeImageApi(e.target.checked)}
                  className="rounded border-slate-400"
                />
                <span className="font-medium">
                  {lang === 'bn'
                    ? 'এক্সটার্নাল Image API ব্যবহার করুন (Fal / HuggingFace / FreeLLMAPI / OmniRoute / Ollama)'
                    : 'Use External Image API (Fal / HuggingFace / FreeLLMAPI / OmniRoute / Ollama)'}
                </span>
              </label>
              {tryNativeImageApi && (
                <div className="space-y-2 pt-1">
                  <select
                    value={inlineProvider}
                    onChange={(e) => setInlineProvider(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs"
                  >
                    <option value="auto">Auto (From Settings / FreeLLMAPI / OmniRoute)</option>
                    <option value="fal">Fal.ai (FLUX Schnell / Pro)</option>
                    <option value="huggingface">HuggingFace Inference (FLUX / SDXL)</option>
                    <option value="openai">OpenAI / Compatible (/images/generations)</option>
                    <option value="freellm">FreeLLMAPI Image Route</option>
                    <option value="omniroute">OmniRoute Image Route</option>
                    <option value="ollama">Local Ollama Diffusion</option>
                    <option value="custom">Custom Endpoint</option>
                  </select>
                  <input
                    type="password"
                    value={inlineApiKey}
                    onChange={(e) => setInlineApiKey(e.target.value)}
                    placeholder={configuredImageKey ? 'Using key from Settings (optional override)' : 'API Key (optional if set in Settings)'}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={inlineEndpoint}
                    onChange={(e) => setInlineEndpoint(e.target.value)}
                    placeholder="Custom endpoint URL (optional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={diffusionModel}
                    onChange={(e) => setDiffusionModel(e.target.value)}
                    placeholder="Model (e.g. fal-ai/flux/schnell, x/z-image-turbo, dall-e-3)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-[#0A101F] text-xs"
                  />
                </div>
              )}
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                {lang === 'bn'
                  ? 'নোট: সাধারণ LLM ভেক্টর-টু-PNG আর্ট তৈরি করে। আর Fal, HuggingFace, FreeLLMAPI, OmniRoute বা Local Ollama Diffusion API দিলে সরাসরি ফটোরিয়ালিস্টিক ইমেজ জেনারেট হবে।'
                  : 'Standard LLMs generate AI SVG-to-PNG art automatically. Enable above or configure in Settings to generate diffusion images via Fal, HuggingFace, FreeLLMAPI, OmniRoute, or Local Ollama.'}
              </p>
            </div>

            {genError && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs">
                {genError}
              </div>
            )}

            <button
              type="button"
              disabled={generating || !prompt.trim()}
              onClick={() => void handleGenerate()}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {generating
                ? (lang === 'bn' ? 'ইমেজ তৈরি হচ্ছে...' : 'Generating Image...')
                : (lang === 'bn' ? 'ইমেজ জেনারেট করুন' : 'Generate Image')}
            </button>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
            {activeAsset ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold truncate max-w-md">{activeAsset.title}</h4>
                    <div className="text-xs text-slate-400">{activeAsset.providerLabel}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={activeAsset.dataUrl}
                      download={`zara-art-${Date.now()}.png`}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" /> PNG
                    </a>
                    {activeAsset.svg && (
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([activeAsset.svg!], { type: 'image/svg+xml' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `zara-art-${Date.now()}.svg`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" /> SVG
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInEditor(activeAsset.dataUrl, activeAsset.title)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Sliders className="w-3.5 h-3.5" /> {lang === 'bn' ? 'এডিট করুন' : 'Edit Image'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSendToVideoStudio(activeAsset.dataUrl, activeAsset.title)}
                      className="px-3 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Film className="w-3.5 h-3.5" /> {lang === 'bn' ? 'ভিডিওতে পাঠান' : 'Use in Video'}
                    </button>
                  </div>
                </div>

                {activeAsset.note && (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px]">
                    {activeAsset.note}
                  </div>
                )}

                <div className="rounded-xl overflow-hidden border border-white/10 bg-[#050811] flex items-center justify-center max-h-[460px]">
                  <img
                    src={activeAsset.dataUrl}
                    alt={activeAsset.title}
                    className="max-h-[450px] w-auto object-contain"
                  />
                </div>

                {assets.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pt-1">
                    {assets.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedAssetId(item.id)}
                        className={`shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-all ${
                          item.id === activeAsset.id ? 'border-sky-400' : 'border-transparent opacity-70 hover:opacity-100'
                        }`}
                      >
                        <img src={item.dataUrl} alt={item.title} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="min-h-[340px] flex flex-col items-center justify-center text-center px-6 space-y-3 border border-dashed border-black/15 dark:border-white/15 rounded-xl bg-slate-50 dark:bg-[#050811]">
                <ImageIcon className="w-10 h-10 text-sky-400/70" />
                <div className="text-sm font-semibold">
                  {lang === 'bn' ? 'প্রিভিউ এখানে দেখা যাবে' : 'Generated Artwork Preview'}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                  {lang === 'bn'
                    ? 'বাম পাশে প্রম্পট লিখে Generate চাপুন। তৈরি হওয়া ছবি সরাসরি PNG/SVG ডাউনলোড বা এডিট করতে পারবেন।'
                    : 'Enter a prompt on the left and click Generate. Export as high-res PNG/SVG or send directly into the Image & Video Editors.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: IMAGE EDITOR */}
      {subTab === 'edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadEditFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'ছবি আপলোড' : 'Upload Photo'}
                </button>
                <button
                  type="button"
                  onClick={resetEditor}
                  className="px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs font-medium"
                >
                  Reset
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportEdited('png')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> PNG
                </button>
                <button
                  type="button"
                  onClick={() => exportEdited('jpeg')}
                  className="px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" /> JPG
                </button>
                <button
                  type="button"
                  onClick={sendEditedToVideo}
                  className="px-3 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-xs font-semibold inline-flex items-center gap-1"
                >
                  <Film className="w-3.5 h-3.5" /> {lang === 'bn' ? 'ভিডিওতে পাঠান' : 'To Video'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#050811] p-2 flex items-center justify-center overflow-hidden">
              <canvas
                ref={editorCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`max-h-[470px] max-w-full w-auto h-auto rounded-lg touch-none ${
                  brushMode ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />
            </div>
          </div>

          <div className="lg:col-span-5 rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4 max-h-[580px] overflow-y-auto">
            {/* One-Click Studio Filter Presets */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                {lang === 'bn' ? '১-ক্লিক ফিল্টার প্রিসেট' : '1-Click Filter Presets'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Original', b: 100, c: 100, s: 100, bl: 0, sp: 0, gs: 0, v: 10 },
                  { label: 'Vivid', b: 108, c: 118, s: 135, bl: 0, sp: 0, gs: 0, v: 15 },
                  { label: 'Cinema Dark', b: 92, c: 128, s: 88, bl: 0, sp: 10, gs: 0, v: 45 },
                  { label: 'Warm Gold', b: 108, c: 110, s: 122, bl: 0, sp: 28, gs: 0, v: 20 },
                  { label: 'B&W Noir', b: 102, c: 135, s: 0, bl: 0, sp: 0, gs: 100, v: 40 },
                  { label: 'Vintage', b: 98, c: 96, s: 80, bl: 0, sp: 55, gs: 0, v: 32 },
                  { label: 'Soft Glow', b: 110, c: 98, s: 115, bl: 1.5, sp: 5, gs: 0, v: 18 },
                  { label: 'Cyber', b: 105, c: 130, s: 155, bl: 0, sp: 0, gs: 0, v: 35 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBrightness(preset.b);
                      setContrast(preset.c);
                      setSaturation(preset.s);
                      setBlurPx(preset.bl);
                      setSepia(preset.sp);
                      setGrayscale(preset.gs);
                      setVignette(preset.v);
                    }}
                    className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/15 bg-slate-50 dark:bg-[#050811] hover:border-sky-500/50 text-[11px] font-medium transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Transform & Crop */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Crop className="w-3.5 h-3.5 text-sky-400" />
                {lang === 'bn' ? 'রোটেট, ফ্লিপ ও ক্রপ' : 'Transform & Crop'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotationDeg((d) => (d - 90 + 360) % 360)}
                  className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> -90°
                </button>
                <button
                  type="button"
                  onClick={() => setRotationDeg((d) => (d + 90) % 360)}
                  className="px-2.5 py-1.5 rounded-lg border border-black/10 dark:border-white/15 text-xs inline-flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" /> +90°
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
                    flipH ? 'border-sky-500 bg-sky-500/15 text-sky-400' : 'border-black/10 dark:border-white/15'
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" /> Flip H
                </button>
                <button
                  type="button"
                  onClick={() => setFlipV((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs inline-flex items-center gap-1 ${
                    flipV ? 'border-sky-500 bg-sky-500/15 text-sky-400' : 'border-black/10 dark:border-white/15'
                  }`}
                >
                  <FlipVertical className="w-3.5 h-3.5" /> Flip V
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['original', '1:1', '16:9', '9:16', '4:5'] as CropPreset[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCropPreset(c)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                      cropPreset === c
                        ? 'border-sky-500 bg-sky-500/20 text-sky-400'
                        : 'border-black/10 dark:border-white/10 text-slate-400'
                    }`}
                  >
                    {c === 'original' ? 'Original' : c}
                  </button>
                ))}
              </div>
            </div>

            {/* Filters */}
            <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                {lang === 'bn' ? 'কালার ও ফিল্টার' : 'Color & Filters'}
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <label className="space-y-1">
                  <span>Brightness {brightness}%</span>
                  <input type="range" min={40} max={180} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Contrast {contrast}%</span>
                  <input type="range" min={40} max={180} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Saturation {saturation}%</span>
                  <input type="range" min={0} max={220} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Blur {blurPx}px</span>
                  <input type="range" min={0} max={12} value={blurPx} onChange={(e) => setBlurPx(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Sepia {sepia}%</span>
                  <input type="range" min={0} max={100} value={sepia} onChange={(e) => setSepia(Number(e.target.value))} className="w-full" />
                </label>
                <label className="space-y-1">
                  <span>Grayscale {grayscale}%</span>
                  <input type="range" min={0} max={100} value={grayscale} onChange={(e) => setGrayscale(Number(e.target.value))} className="w-full" />
                </label>
                <label className="col-span-2 space-y-1">
                  <span>Vignette {vignette}%</span>
                  <input type="range" min={0} max={90} value={vignette} onChange={(e) => setVignette(Number(e.target.value))} className="w-full" />
                </label>
              </div>
            </div>

            {/* Text Overlay */}
            <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <TypeIcon className="w-3.5 h-3.5 text-amber-400" />
                {lang === 'bn' ? 'টেক্সট ওভারলে' : 'Text Overlay'}
              </div>
              <input
                type="text"
                value={overlayText}
                onChange={(e) => setOverlayText(e.target.value)}
                placeholder="Headline text on image..."
                className="w-full px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
              />
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <input
                  type="color"
                  value={overlayColor}
                  onChange={(e) => setOverlayColor(e.target.value)}
                  className="w-8 h-7 rounded border border-white/15 bg-transparent cursor-pointer"
                />
                <label className="flex-1 flex items-center gap-2">
                  <span>Size {overlaySize}px</span>
                  <input type="range" min={24} max={120} value={overlaySize} onChange={(e) => setOverlaySize(Number(e.target.value))} className="flex-1" />
                </label>
                <select
                  value={overlayPos}
                  onChange={(e) => setOverlayPos(e.target.value as 'top' | 'center' | 'bottom')}
                  className="px-2 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-xs"
                >
                  <option value="top">Top</option>
                  <option value="center">Center</option>
                  <option value="bottom">Bottom</option>
                </select>
              </div>
            </div>

            {/* Freehand Brush */}
            <div className="space-y-2 border-t border-black/10 dark:border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <Brush className="w-3.5 h-3.5 text-rose-400" />
                  {lang === 'bn' ? 'ফ্রিহ্যান্ড ড্রয়িং ব্রাশ' : 'Freehand Brush'}
                </div>
                <button
                  type="button"
                  onClick={() => setBrushMode((v) => !v)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                    brushMode ? 'bg-rose-600 text-white' : 'border border-black/10 dark:border-white/15'
                  }`}
                >
                  {brushMode ? 'Brush ON' : 'Enable Brush'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <input
                  type="color"
                  value={brushColor}
                  onChange={(e) => setBrushColor(e.target.value)}
                  className="w-8 h-7 rounded border border-white/15 bg-transparent cursor-pointer"
                />
                <label className="flex-1 flex items-center gap-2">
                  <span>Width {brushSize}px</span>
                  <input type="range" min={2} max={32} value={brushSize} onChange={(e) => setBrushSize(Number(e.target.value))} className="flex-1" />
                </label>
                <button
                  type="button"
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                  className="px-2 py-1 rounded-lg border border-black/10 dark:border-white/15 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Undo2 className="w-3 h-3" /> Undo
                </button>
                <button
                  type="button"
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes([])}
                  className="px-2 py-1 rounded-lg border border-black/10 dark:border-white/15 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
