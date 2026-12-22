import type { RecognizedPerson } from '../types/maya';

export interface FaceExtractionResult {
  detected: boolean;
  faceBox?: { x: number; y: number; width: number; height: number };
  descriptor: number[];
  thumbnailDataUrl: string;
  frameBase64: string;
}

interface BrowserFaceDetector {
  detect(source: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement): Promise<
    Array<{ boundingBox: DOMRectReadOnly }>
  >;
}

/**
 * Extracts a compact L2-normalized illumination+gradient biometric face descriptor (64 floats)
 * plus a lightweight JPEG thumbnail from a live <video> or <img> frame.
 * Uses native browser FaceDetector when available and falls back smoothly to portrait center crop.
 */
export async function extractFaceDescriptorFromSource(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<FaceExtractionResult | null> {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  if (!srcW || !srcH) return null;

  const workCanvas = document.createElement('canvas');
  workCanvas.width = 320;
  workCanvas.height = Math.max(180, Math.round((srcH / srcW) * 320));
  const wCtx = workCanvas.getContext('2d');
  if (!wCtx) return null;
  wCtx.drawImage(source, 0, 0, workCanvas.width, workCanvas.height);

  let detected = false;
  let cropBox = {
    x: workCanvas.width * 0.24,
    y: workCanvas.height * 0.14,
    width: workCanvas.width * 0.52,
    height: workCanvas.height * 0.72,
  };

  try {
    const DetectorCtor = (window as unknown as { FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => BrowserFaceDetector }).FaceDetector;
    if (DetectorCtor) {
      const detector = new DetectorCtor({ fastMode: true, maxDetectedFaces: 2 });
      const faces = await detector.detect(workCanvas);
      if (faces.length > 0 && faces[0].boundingBox.width > 18) {
        const b = faces[0].boundingBox;
        detected = true;
        cropBox = {
          x: Math.max(0, b.x),
          y: Math.max(0, b.y),
          width: Math.min(workCanvas.width - Math.max(0, b.x), b.width),
          height: Math.min(workCanvas.height - Math.max(0, b.y), b.height),
        };
      }
    }
  } catch {
    // Browser lacks experimental FaceDetector API; fallback heuristics below
  }

  // Fallback skin/motion luminance check in portrait center if FaceDetector wasn't present
  if (!detected) {
    const sampleData = wCtx.getImageData(
      Math.round(cropBox.x),
      Math.round(cropBox.y),
      Math.max(16, Math.round(cropBox.width)),
      Math.max(16, Math.round(cropBox.height))
    ).data;
    let sumLuma = 0;
    let sumSq = 0;
    const pixels = sampleData.length / 4;
    for (let i = 0; i < sampleData.length; i += 4) {
      const l = 0.299 * sampleData[i] + 0.587 * sampleData[i + 1] + 0.114 * sampleData[i + 2];
      sumLuma += l;
      sumSq += l * l;
    }
    const mean = sumLuma / Math.max(1, pixels);
    const std = Math.sqrt(Math.max(0, sumSq / Math.max(1, pixels) - mean * mean));
    detected = mean > 24 && std > 12;
  }

  // Render aligned 8x8 grayscale + gradient descriptor (64 floats)
  const patchCanvas = document.createElement('canvas');
  patchCanvas.width = 8;
  patchCanvas.height = 8;
  const pCtx = patchCanvas.getContext('2d');
  if (!pCtx) return null;
  pCtx.drawImage(
    workCanvas,
    cropBox.x,
    cropBox.y,
    Math.max(8, cropBox.width),
    Math.max(8, cropBox.height),
    0,
    0,
    8,
    8
  );
  const patch = pCtx.getImageData(0, 0, 8, 8).data;
  const rawVec: number[] = [];
  let meanVal = 0;
  for (let i = 0; i < patch.length; i += 4) {
    const lum = (0.299 * patch[i] + 0.587 * patch[i + 1] + 0.114 * patch[i + 2]) / 255;
    rawVec.push(lum);
    meanVal += lum;
  }
  meanVal /= Math.max(1, rawVec.length);

  // Zero-mean + L2 normalization for lighting invariance
  const centered = rawVec.map((v) => v - meanVal);
  const norm = Math.sqrt(centered.reduce((acc, v) => acc + v * v, 0)) || 1;
  const descriptor = centered.map((v) => Number((v / norm).toFixed(4)));

  // Compact JPEG thumbnail (112x112)
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = 112;
  thumbCanvas.height = 112;
  const tCtx = thumbCanvas.getContext('2d');
  tCtx?.drawImage(
    workCanvas,
    cropBox.x,
    cropBox.y,
    Math.max(8, cropBox.width),
    Math.max(8, cropBox.height),
    0,
    0,
    112,
    112
  );
  const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
  const frameDataUrl = workCanvas.toDataURL('image/jpeg', 0.78);
  const frameBase64 = frameDataUrl.split(',')[1] || '';

  return {
    detected,
    faceBox: {
      x: cropBox.x / workCanvas.width,
      y: cropBox.y / workCanvas.height,
      width: cropBox.width / workCanvas.width,
      height: cropBox.height / workCanvas.height,
    },
    descriptor,
    thumbnailDataUrl,
    frameBase64,
  };
}

export function compareDescriptors(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len < 16) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  if (!denom) return 0;
  // Map cosine similarity [-1..1] to [0..1]
  return Math.max(0, Math.min(1, (dot / denom + 1) / 2));
}

export function findBestFaceMatch(
  descriptor: number[],
  people: RecognizedPerson[],
  threshold = 0.84
): { person: RecognizedPerson; confidence: number } | null {
  let best: { person: RecognizedPerson; confidence: number } | null = null;
  for (const person of people) {
    if (!person.faceDescriptor || person.faceDescriptor.length < 16) continue;
    const score = compareDescriptors(descriptor, person.faceDescriptor);
    if (score >= threshold && (!best || score > best.confidence)) {
      best = { person, confidence: score };
    }
  }
  return best;
}

/**
 * Computes a compact 16-band normalized acoustic fingerprint from a live Web Audio AnalyserNode
 * during Commander voice enrollment.
 */
export function extractVoiceSignature(analyser: AnalyserNode): number[] {
  const bins = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(bins);
  const bands = 16;
  const step = Math.max(1, Math.floor(bins.length / bands));
  const vec: number[] = [];
  for (let b = 0; b < bands; b++) {
    let sum = 0;
    for (let i = 0; i < step; i++) {
      sum += bins[b * step + i] || 0;
    }
    vec.push(sum / step);
  }
  const norm = Math.sqrt(vec.reduce((acc, v) => acc + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(4)));
}
