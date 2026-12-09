import type {
  GeneratedMediaItem,
  InputImagePayload,
  StudioMode,
  StudioResponsePayload,
} from '../../shared/types';

export interface HistoryTurn {
  id: string;
  savedFolder?: string;
  timestamp: number;
  mode: StudioMode;
  prompt: string;
  interactionId: string;
  previousInteractionId?: string;
  durationMs: number;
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
}

export function responseToHistoryTurn(resp: StudioResponsePayload): HistoryTurn {
  return {
    id: resp.turnId || `turn-${resp.timestamp}`,
    savedFolder: resp.savedFolder,
    timestamp: resp.timestamp || Date.now(),
    mode: resp.mode,
    prompt: resp.prompt,
    interactionId: resp.interactionId,
    previousInteractionId: resp.previousInteractionId,
    durationMs: resp.durationMs,
    media: resp.media,
    texts: resp.texts,
    thoughts: resp.thoughts,
    grounding: resp.grounding,
    usage: resp.usage,
    requestPayload: resp.requestPayload,
    rawResponsePreview: resp.rawResponsePreview,
    sourceImageDataUrl: resp.sourceImageUrl,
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
