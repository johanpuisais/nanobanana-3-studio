import type {
  GeneratedMediaItem,
  InputImagePayload,
  SavedSourceMediaItem,
  StudioMode,
  StudioResponsePayload,
} from '../../shared/types';

export interface HistoryTurn {
  id: string;
  savedFolder?: string;
  title?: string;
  timestamp: number;
  mode: StudioMode;
  prompt: string;
  interactionId: string;
  previousInteractionId?: string;
  durationMs: number;
  executedInBackground?: boolean;
  media: GeneratedMediaItem[];
  texts: string[];
  thoughts: string[];
  grounding: {
    queries: string[];
    results: Array<{ title?: string; url?: string; snippet?: string }>;
  };
  usage?: Record<string, unknown>;
  requestPayload: Record<string, unknown>;
  rawResponsePreview: Record<string, unknown>;
  sourceImageDataUrl?: string; // data URL or /outputs/... URL for before/after comparisons
  sourceImages?: SavedSourceMediaItem[];
}

export function responseToHistoryTurn(resp: StudioResponsePayload): HistoryTurn {
  return {
    id: resp.turnId || `turn-${resp.timestamp}`,
    savedFolder: resp.savedFolder,
    title: resp.title,
    timestamp: resp.timestamp || Date.now(),
    mode: resp.mode,
    prompt: resp.prompt,
    interactionId: resp.interactionId,
    previousInteractionId: resp.previousInteractionId,
    durationMs: resp.durationMs,
    executedInBackground: resp.executedInBackground,
    media: resp.media,
    texts: resp.texts,
    thoughts: resp.thoughts,
    grounding: resp.grounding,
    usage: resp.usage,
    requestPayload: resp.requestPayload,
    rawResponsePreview: resp.rawResponsePreview,
    sourceImageDataUrl: resp.sourceImageUrl,
    sourceImages: resp.sourceImages,
  };
}

export function mediaToDataUrl(item: {
  data?: string;
  url?: string;
  mimeType: string;
  isSvg?: boolean;
  svgText?: string;
}): string {
  if (item.isSvg && item.svgText) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.svgText)}`;
  }
  if (item.url) {
    return item.url;
  }
  return `data:${item.mimeType || 'image/png'};base64,${item.data || ''}`;
}

export async function mediaItemToBase64(item: GeneratedMediaItem): Promise<string> {
  if (item.data) return item.data;
  if (item.isSvg && item.svgText) {
    return btoa(unescape(encodeURIComponent(item.svgText)));
  }
  if (item.url) {
    const res = await fetch(item.url);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Impossible de charger le média sauvegardé'));
      reader.readAsDataURL(blob);
    });
  }
  return '';
}

export async function urlToInputImage(src: SavedSourceMediaItem): Promise<InputImagePayload | null> {
  try {
    const res = await fetch(src.url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = () => reject(new Error('Erreur lecture image source'));
      reader.readAsDataURL(blob);
    });
    const mimeType = src.mimeType || blob.type || 'image/png';
    let width: number | undefined;
    let height: number | undefined;
    try {
      const dims = await getImageDimensions(`data:${mimeType};base64,${base64}`);
      width = dims.width;
      height = dims.height;
    } catch {
      // ignore
    }
    return {
      id: `restored-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: src.name || src.filename,
      data: base64,
      mimeType,
      referenceType: src.referenceType,
      width,
      height,
      wasOptimized: false,
    };
  } catch {
    return null;
  }
}

export async function fileToInputImage(file: File): Promise<InputImagePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      resolve({
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        data: base64,
        mimeType: file.type || 'image/png',
      });
    };
    reader.onerror = () => reject(new Error(`Impossible de lire ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Impossible de lire les dimensions'));
    img.src = dataUrl;
  });
}

const MAX_REFERENCE_LONG_EDGE = 4096; // Keep at least full 4K resolution for maximum detail
const MAX_UNTOUCHED_BYTES = 10 * 1024 * 1024; // 10 MB threshold before optimizing opaque PNGs
const REFERENCE_JPEG_QUALITY = 0.92;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Impossible de décoder l'image"));
    img.src = src;
  });
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const { data } = ctx.getImageData(0, 0, w, h);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
    return false;
  } catch {
    return true; // Safe fallback: preserve PNG if pixel read fails
  }
}

/**
 * Optimizes huge reference images (e.g. 76 MB 8K PNGs) while preserving at least 4K (4096px)
 * resolution and keeping PNG alpha transparency whenever present.
 * Images already <= 4096px and <= 10 MB are returned completely untouched.
 */
export async function optimizeReferenceImage(
  input: InputImagePayload,
  opts?: { preserveExact?: boolean },
): Promise<InputImagePayload> {
  if (!input.data || input.mimeType === 'image/svg+xml') {
    return input;
  }

  const dataUrl = `data:${input.mimeType || 'image/png'};base64,${input.data}`;
  let img: HTMLImageElement;
  try {
    img = await loadImageElement(dataUrl);
  } catch {
    return input;
  }

  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const approxBytes = Math.round((input.data.length * 3) / 4);

  if (
    opts?.preserveExact ||
    (Math.max(origW, origH) <= MAX_REFERENCE_LONG_EDGE && approxBytes <= MAX_UNTOUCHED_BYTES)
  ) {
    return {
      ...input,
      width: origW,
      height: origH,
      wasOptimized: false,
    };
  }

  const longEdge = Math.max(origW, origH);
  const scale = longEdge > MAX_REFERENCE_LONG_EDGE ? MAX_REFERENCE_LONG_EDGE / longEdge : 1;
  const targetW = Math.max(1, Math.round(origW * scale));
  const targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { ...input, width: origW, height: origH, wasOptimized: false };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const mayHaveAlpha = input.mimeType !== 'image/jpeg' && input.mimeType !== 'image/jpg';
  const hasAlpha = mayHaveAlpha ? canvasHasTransparency(ctx, targetW, targetH) : false;

  const outMime = hasAlpha ? 'image/png' : 'image/jpeg';
  const outDataUrl = hasAlpha
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', REFERENCE_JPEG_QUALITY);
  const commaIdx = outDataUrl.indexOf(',');
  const outBase64 = commaIdx >= 0 ? outDataUrl.slice(commaIdx + 1) : outDataUrl;

  // If no downscale happened and re-encoding didn't actually save space, keep exact original
  if (scale === 1 && outBase64.length >= input.data.length) {
    return { ...input, width: origW, height: origH, wasOptimized: false };
  }

  return {
    ...input,
    data: outBase64,
    mimeType: outMime,
    width: targetW,
    height: targetH,
    wasOptimized: true,
  };
}

export function slugifyFilename(name?: string, fallback = 'nano-banana-3'): string {
  const cleaned = (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function downloadTextFile(text: string, filename: string, mime = 'image/svg+xml') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function formatBytesFromBase64(b64?: string): string {
  if (!b64) return '—';
  const bytes = Math.round((b64.length * 3) / 4);
  return formatBytes(bytes);
}

export function formatMediaSize(item: GeneratedMediaItem): string {
  if (typeof item.sizeBytes === 'number') return formatBytes(item.sizeBytes);
  return formatBytesFromBase64(item.data);
}

export function generateCurlSnippet(payload: Record<string, unknown>): string {
  const body = JSON.stringify(payload, null, 2);
  return `curl -s -X POST \\
  "https://generativelanguage.googleapis.com/v1beta/interactions" \\
  -H "x-goog-api-key: $GEMINI_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '${body}'`;
}

export function generateTypeScriptSnippet(payload: Record<string, unknown>): string {
  const body = JSON.stringify(payload, null, 2);
  return `import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { timeout: 300_000 },
});

const interaction = await ai.interactions.create(${body});

console.log('Interaction ID:', interaction.id);
console.log('Outputs:', interaction.steps);`;
}

export function generatePythonSnippet(payload: Record<string, unknown>): string {
  const body = JSON.stringify(payload, null, 2)
    .replace(/\btrue\b/g, 'True')
    .replace(/\bfalse\b/g, 'False')
    .replace(/\bnull\b/g, 'None');
  return `from google import genai

client = genai.Client(http_options={"api_version": "v1beta", "timeout": 300_000})

payload = ${body}

interaction = client.interactions.create(**payload)
print("Interaction ID:", interaction.id)`;
}
