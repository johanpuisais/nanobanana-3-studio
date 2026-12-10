import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import type {
  GeneratedMediaItem,
  InputImagePayload,
  SavedSourceMediaItem,
  SearchGroundingInfo,
  StudioRequestPayload,
  StudioResponsePayload,
} from '../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveProjectRoot(): string {
  const candidates = [
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '../..'),
    process.cwd(),
  ];
  for (const dir of candidates) {
    if (fsSync.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
  }
  return process.cwd();
}

const PROJECT_ROOT = resolveProjectRoot();
const OUTPUTS_DIR = path.join(PROJECT_ROOT, 'outputs');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

fsSync.mkdirSync(OUTPUTS_DIR, { recursive: true });

const app = express();
const PORT = Number(process.env.PORT || 3001);
const DEFAULT_MODEL = 'gemini-nano-banana-3';

app.use(cors());
app.use(express.json({ limit: '150mb' }));
app.use('/outputs', express.static(OUTPUTS_DIR));

const BG_POLL_INTERVAL_MS = 2_500;
const BG_MAX_WAIT_MS = 600_000;
const BG_MAX_POLL_RETRIES = 5;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorInfo(err: unknown): { message: string; status?: number; details?: unknown } {
  const message =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Erreur inconnue de l’API Gemini';

  let status: number | undefined;
  let details: unknown;
  if (err && typeof err === 'object') {
    const anyErr = err as Record<string, unknown>;
    if (typeof anyErr.status === 'number') status = anyErr.status;
    else if (typeof anyErr.statusCode === 'number') status = anyErr.statusCode;
    details = anyErr.error || anyErr.body || anyErr.status || anyErr.cause;
  }
  return { message, status, details };
}

function isBackgroundUnsupportedError(err: unknown): boolean {
  const { message, status, details } = extractErrorInfo(err);
  const blob = `${message} ${typeof details === 'string' ? details : JSON.stringify(details || '')}`.toLowerCase();
  if (blob.includes('background') && (status === 400 || blob.includes('invalid') || blob.includes('unsupported') || blob.includes('not supported') || blob.includes('cannot'))) {
    return true;
  }
  return status === 400 && (blob.includes('invalid_request') || blob.includes('invalid_argument'));
}

function isDeadlineError(err: unknown): boolean {
  const { message, status, details } = extractErrorInfo(err);
  if (status === 504) return true;
  const blob = `${message} ${typeof details === 'string' ? details : JSON.stringify(details || '')}`.toLowerCase();
  return (
    blob.includes('504') ||
    blob.includes('deadline_exceeded') ||
    blob.includes('deadline expired') ||
    blob.includes('etimedout') ||
    blob.includes('timed out')
  );
}

function redactBase64(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'string') {
    if (obj.length > 400 && /^[A-Za-z0-9+/=\r\n]+$/.test(obj.slice(0, 200))) {
      const approxKb = Math.round((obj.length * 3) / 4 / 1024);
      return `<base64: ~${approxKb} KB (${obj.slice(0, 24)}...)>`;
    }
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(redactBase64);
  }
  if (typeof obj === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      out[k] = redactBase64(v);
    }
    return out;
  }
  return obj;
}

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'image';
}

function formatFolderTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

function mimeToExt(mimeType: string, isSvg: boolean): string {
  if (isSvg || mimeType.includes('svg')) return 'svg';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) return 'jpg';
  if (mimeType.includes('webp')) return 'webp';
  return 'png';
}

function extToMime(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'image/png';
}

function maybeDecodeSvg(
  base64Data: string,
  mimeType: string,
): { isSvg: boolean; svgText?: string; normalizedMime: string } {
  const lowerMime = (mimeType || '').toLowerCase();
  if (lowerMime.includes('svg')) {
    try {
      const decoded = Buffer.from(base64Data, 'base64').toString('utf-8');
      return { isSvg: true, svgText: decoded, normalizedMime: 'image/svg+xml' };
    } catch {
      return { isSvg: true, normalizedMime: 'image/svg+xml' };
    }
  }
  try {
    const head = Buffer.from(base64Data.slice(0, 128), 'base64').toString('utf-8').trim();
    if (head.startsWith('<svg') || head.startsWith('<?xml')) {
      const decoded = Buffer.from(base64Data, 'base64').toString('utf-8');
      return { isSvg: true, svgText: decoded, normalizedMime: 'image/svg+xml' };
    }
  } catch {
    // not utf-8 svg
  }
  return { isSvg: false, normalizedMime: mimeType || 'image/png' };
}

function buildInteractionParams(payload: StudioRequestPayload): Record<string, unknown> {
  const model = payload.model?.trim() || DEFAULT_MODEL;
  const inputItems: Array<Record<string, unknown>> = [];

  if (payload.prompt && payload.prompt.trim().length > 0) {
    inputItems.push({
      type: 'text',
      text: payload.prompt.trim(),
    });
  }

  for (const img of payload.images || []) {
    if (!img.data) continue;
    const item: Record<string, unknown> = {
      type: 'image',
      data: img.data,
      mime_type: img.mimeType || 'image/png',
    };
    if (img.referenceType === 'base_image' || img.referenceType === 'mask') {
      item.annotations = [
        {
          type: 'image_metadata',
          reference_type: img.referenceType,
        },
      ];
    }
    inputItems.push(item);
  }

  const effectiveBackground = payload.background || 'auto';
  const effectiveMime =
    effectiveBackground === 'transparent'
      ? 'image/png'
      : payload.mimeType || 'image/png';

  const imageResponseFormat: Record<string, unknown> = {
    type: 'image',
    mime_type: effectiveMime,
  };

  if (effectiveBackground !== 'auto') {
    imageResponseFormat.background = effectiveBackground;
  }

  const customDim = payload.customDimensions?.trim();
  if (customDim && /^\d+x\d+$/i.test(customDim)) {
    imageResponseFormat.image_size = customDim.toLowerCase();
  } else {
    if (payload.imageSize) {
      imageResponseFormat.image_size = payload.imageSize;
    }
    if (payload.aspectRatio && payload.aspectRatio !== 'auto' && payload.task !== 'upscale') {
      imageResponseFormat.aspect_ratio = payload.aspectRatio;
    }
  }

  const responseFormat = payload.includeTextOutput
    ? [{ type: 'text' }, imageResponseFormat]
    : imageResponseFormat;

  const generationConfig: Record<string, unknown> = {};
  if (payload.thinkingLevel) {
    generationConfig.thinking_level = payload.thinkingLevel;
  }
  if (payload.includeThoughtSummary !== undefined) {
    generationConfig.thinking_summaries = payload.includeThoughtSummary ? 'auto' : 'none';
  }
  if (typeof payload.seed === 'number' && Number.isFinite(payload.seed)) {
    generationConfig.seed = Math.trunc(payload.seed);
  }

  const imageConfig: Record<string, unknown> = {};
  if (payload.task === 'upscale' || payload.task === 'svg_layering') {
    imageConfig.task = payload.task;
  }
  // Note: person_generation & prominent_people are Vertex/Enterprise-only and rejected by Gemini API
  if (Object.keys(imageConfig).length > 0) {
    generationConfig.image_config = imageConfig;
  }

  const params: Record<string, unknown> = {
    model,
    input: inputItems.length === 1 && inputItems[0].type === 'text' ? inputItems[0].text : inputItems,
    response_format: responseFormat,
  };

  if (Object.keys(generationConfig).length > 0) {
    params.generation_config = generationConfig;
  }

  if (payload.systemInstruction?.trim()) {
    params.system_instruction = payload.systemInstruction.trim();
  }

  // svg_layering & upscale are single-turn operations
  if (
    payload.previousInteractionId?.trim() &&
    payload.task !== 'svg_layering' &&
    payload.task !== 'upscale'
  ) {
    params.previous_interaction_id = payload.previousInteractionId.trim();
  }

  if (payload.store !== undefined) {
    params.store = payload.store;
  }

  const searchTypes: string[] = [];
  if (payload.task !== 'svg_layering' && payload.task !== 'upscale') {
    if (payload.webSearch) searchTypes.push('web_search');
    if (payload.imageSearch) searchTypes.push('image_search');
  }
  if (searchTypes.length > 0) {
    params.tools = [
      {
        type: 'google_search',
        search_types: searchTypes,
      },
    ];
  }

  return params;
}

interface PersistedTurnMetadata {
  turnId: string;
  savedFolder: string;
  title?: string;
  timestamp: number;
  mode: StudioResponsePayload['mode'];
  prompt: string;
  interactionId: string;
  previousInteractionId?: string;
  status: string;
  model: string;
  created?: string;
  durationMs: number;
  executedInBackground?: boolean;
  sourceFilename?: string;
  sources?: Array<{
    filename: string;
    name: string;
    mimeType: string;
    referenceType?: 'base_image' | 'mask';
  }>;
  media: Array<{
    id: string;
    filename: string;
    sizeBytes: number;
    mimeType: string;
    isSvg: boolean;
    label?: string;
    annotations?: unknown[];
  }>;
  texts: string[];
  thoughts: string[];
  grounding: SearchGroundingInfo;
  usage?: Record<string, unknown>;
  requestPayload: Record<string, unknown>;
  rawResponsePreview: Record<string, unknown>;
}

async function saveTurnToDisk(
  turn: StudioResponsePayload,
  inputImages?: InputImagePayload[],
): Promise<StudioResponsePayload> {
  const shortSuffix = Math.random().toString(36).slice(2, 6);
  const titleSlug = turn.title?.trim() ? slugify(turn.title.trim()) : '';
  const folderName = titleSlug
    ? `${formatFolderTimestamp(turn.timestamp)}_${titleSlug}_${shortSuffix}`
    : `${formatFolderTimestamp(turn.timestamp)}_${slugify(turn.mode)}_${shortSuffix}`;
  const folderPath = path.join(OUTPUTS_DIR, folderName);
  await fs.mkdir(folderPath, { recursive: true });

  let sourceFilename: string | undefined;
  let sourceImageUrl: string | undefined;
  const savedSourcesMeta: NonNullable<PersistedTurnMetadata['sources']> = [];
  const savedSourceItems: SavedSourceMediaItem[] = [];

  for (let i = 0; i < (inputImages?.length || 0); i++) {
    const src = inputImages![i];
    if (!src?.data) continue;
    const mime = src.mimeType || 'image/png';
    const ext = mimeToExt(mime, mime.includes('svg'));
    const filename = i === 0 ? `source.${ext}` : `source_${i + 1}.${ext}`;
    await fs.writeFile(path.join(folderPath, filename), Buffer.from(src.data, 'base64'));
    const url = `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(filename)}`;
    if (i === 0) {
      sourceFilename = filename;
      sourceImageUrl = url;
    }
    savedSourcesMeta.push({
      filename,
      name: src.name || filename,
      mimeType: mime,
      referenceType: src.referenceType,
    });
    savedSourceItems.push({
      filename,
      url,
      name: src.name || filename,
      mimeType: mime,
      referenceType: src.referenceType,
    });
  }

  const savedMediaMeta: PersistedTurnMetadata['media'] = [];
  const enrichedMedia: GeneratedMediaItem[] = [];

  for (let i = 0; i < turn.media.length; i++) {
    const item = turn.media[i];
    const ext = mimeToExt(item.mimeType, item.isSvg);
    const labelSlug = slugify(item.label || `output-${i + 1}`);
    const filename = `${String(i + 1).padStart(2, '0')}_${labelSlug}.${ext}`;
    const filePath = path.join(folderPath, filename);

    let buffer: Buffer;
    if (item.isSvg && item.svgText) {
      buffer = Buffer.from(item.svgText, 'utf-8');
    } else if (item.data) {
      buffer = Buffer.from(item.data, 'base64');
    } else {
      continue;
    }

    await fs.writeFile(filePath, buffer);
    const url = `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(filename)}`;

    savedMediaMeta.push({
      id: item.id,
      filename,
      sizeBytes: buffer.length,
      mimeType: item.mimeType,
      isSvg: item.isSvg,
      label: item.label,
      annotations: item.annotations,
    });

    enrichedMedia.push({
      ...item,
      filename,
      sizeBytes: buffer.length,
      url,
      // Omit raw base64 in HTTP response now that it's served cleanly via url (SVG keeps svgText for live editor)
      data: undefined,
    });
  }

  const metadata: PersistedTurnMetadata = {
    turnId: folderName,
    savedFolder: folderName,
    title: turn.title?.trim() || undefined,
    timestamp: turn.timestamp,
    mode: turn.mode,
    prompt: turn.prompt,
    interactionId: turn.interactionId,
    previousInteractionId: turn.previousInteractionId,
    status: turn.status,
    model: turn.model,
    created: turn.created,
    durationMs: turn.durationMs,
    executedInBackground: turn.executedInBackground,
    sourceFilename,
    sources: savedSourcesMeta.length > 0 ? savedSourcesMeta : undefined,
    media: savedMediaMeta,
    texts: turn.texts,
    thoughts: turn.thoughts,
    grounding: turn.grounding,
    usage: turn.usage,
    requestPayload: turn.requestPayload,
    rawResponsePreview: turn.rawResponsePreview,
  };

  await fs.writeFile(path.join(folderPath, 'metadata.json'), JSON.stringify(metadata, null, 2), 'utf-8');

  return {
    ...turn,
    turnId: folderName,
    savedFolder: folderName,
    sourceImageUrl,
    sourceImages: savedSourceItems.length > 0 ? savedSourceItems : undefined,
    media: enrichedMedia,
  };
}

async function loadHistoryFromDisk(): Promise<StudioResponsePayload[]> {
  await fs.mkdir(OUTPUTS_DIR, { recursive: true });
  const entries = await fs.readdir(OUTPUTS_DIR, { withFileTypes: true });
  const turns: StudioResponsePayload[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folderName = entry.name;
    const metaPath = path.join(OUTPUTS_DIR, folderName, 'metadata.json');
    try {
      const raw = await fs.readFile(metaPath, 'utf-8');
      const meta = JSON.parse(raw) as PersistedTurnMetadata;

      const media: GeneratedMediaItem[] = [];
      for (const m of meta.media || []) {
        const filePath = path.join(OUTPUTS_DIR, folderName, m.filename);
        if (!fsSync.existsSync(filePath)) continue;

        let svgText: string | undefined;
        if (m.isSvg) {
          try {
            svgText = await fs.readFile(filePath, 'utf-8');
          } catch {
            // ignore
          }
        }

        media.push({
          id: m.id,
          filename: m.filename,
          sizeBytes: m.sizeBytes,
          url: `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(m.filename)}`,
          mimeType: m.mimeType,
          isSvg: m.isSvg,
          svgText,
          label: m.label,
          annotations: m.annotations,
        });
      }

      const sourceImageUrl =
        meta.sourceFilename && fsSync.existsSync(path.join(OUTPUTS_DIR, folderName, meta.sourceFilename))
          ? `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(meta.sourceFilename)}`
          : undefined;

      const sourceImages: SavedSourceMediaItem[] = [];
      if (Array.isArray(meta.sources) && meta.sources.length > 0) {
        for (const s of meta.sources) {
          if (s.filename && fsSync.existsSync(path.join(OUTPUTS_DIR, folderName, s.filename))) {
            sourceImages.push({
              filename: s.filename,
              url: `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(s.filename)}`,
              name: s.name || s.filename,
              mimeType: s.mimeType || extToMime(s.filename),
              referenceType: s.referenceType,
            });
          }
        }
      } else if (sourceImageUrl && meta.sourceFilename) {
        sourceImages.push({
          filename: meta.sourceFilename,
          url: sourceImageUrl,
          name: meta.sourceFilename,
          mimeType: extToMime(meta.sourceFilename),
        });
      }

      turns.push({
        turnId: meta.turnId || folderName,
        savedFolder: folderName,
        title: meta.title,
        timestamp: meta.timestamp || 0,
        mode: meta.mode || 'studio',
        prompt: meta.prompt || '',
        interactionId: meta.interactionId || '',
        previousInteractionId: meta.previousInteractionId,
        status: meta.status || 'completed',
        model: meta.model || DEFAULT_MODEL,
        created: meta.created,
        durationMs: meta.durationMs || 0,
        executedInBackground: meta.executedInBackground,
        sourceImageUrl,
        sourceImages: sourceImages.length > 0 ? sourceImages : undefined,
        media,
        texts: meta.texts || [],
        thoughts: meta.thoughts || [],
        grounding: meta.grounding || { queries: [], results: [] },
        usage: meta.usage,
        requestPayload: meta.requestPayload || {},
        rawResponsePreview: meta.rawResponsePreview || {},
      });
    } catch {
      // Skip folders without valid metadata.json
    }
  }

  turns.sort((a, b) => b.timestamp - a.timestamp);
  return turns;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasServerApiKey: Boolean(process.env.GEMINI_API_KEY),
    defaultModel: DEFAULT_MODEL,
    outputsDir: OUTPUTS_DIR,
  });
});

app.get('/api/history', async (_req, res) => {
  try {
    const turns = await loadHistoryFromDisk();
    res.json({ turns, outputsDir: OUTPUTS_DIR });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur lecture historique' });
  }
});

app.patch('/api/history/:id', async (req, res) => {
  try {
    const id = path.basename(req.params.id);
    if (!id || id === '.' || id === '..') {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    const targetDir = path.join(OUTPUTS_DIR, id);
    if (!targetDir.startsWith(OUTPUTS_DIR + path.sep)) {
      res.status(400).json({ error: 'Chemin interdit' });
      return;
    }
    const metaPath = path.join(targetDir, 'metadata.json');
    const raw = await fs.readFile(metaPath, 'utf-8');
    const meta = JSON.parse(raw) as PersistedTurnMetadata;

    const nextTitle = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    if (nextTitle) {
      meta.title = nextTitle;
    } else {
      delete meta.title;
    }

    await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf-8');
    res.json({ ok: true, turnId: id, title: meta.title || '' });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur lors du renommage du projet',
    });
  }
});

app.delete('/api/history/:id', async (req, res) => {
  try {
    const id = path.basename(req.params.id);
    if (!id || id === '.' || id === '..') {
      res.status(400).json({ error: 'Identifiant invalide' });
      return;
    }
    const target = path.join(OUTPUTS_DIR, id);
    if (!target.startsWith(OUTPUTS_DIR + path.sep)) {
      res.status(400).json({ error: 'Chemin interdit' });
      return;
    }
    await fs.rm(target, { recursive: true, force: true });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur suppression' });
  }
});

app.delete('/api/history', async (_req, res) => {
  try {
    const entries = await fs.readdir(OUTPUTS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        await fs.rm(path.join(OUTPUTS_DIR, entry.name), { recursive: true, force: true });
      }
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur nettoyage' });
  }
});

app.post('/api/open-outputs', (_req, res) => {
  fsSync.mkdirSync(OUTPUTS_DIR, { recursive: true });
  const cmd =
    process.platform === 'win32'
      ? `explorer "${OUTPUTS_DIR}"`
      : process.platform === 'darwin'
        ? `open "${OUTPUTS_DIR}"`
        : `xdg-open "${OUTPUTS_DIR}"`;

  exec(cmd, (err) => {
    // explorer.exe often exits with code 1 even on success on Windows
    if (err && process.platform !== 'win32') {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ ok: true, outputsDir: OUTPUTS_DIR });
  });
});

app.post('/api/save-composite', async (req, res) => {
  try {
    const body = req.body as {
      data?: string;
      mimeType?: string;
      title?: string;
      prompt?: string;
      label?: string;
      sourceTurnId?: string;
    };

    const rawBase64 = (body.data || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawBase64) {
      res.status(400).json({ error: 'Aucune donnée image fournie pour la sauvegarde.' });
      return;
    }

    const mimeType = body.mimeType || 'image/png';
    const cleanTitle = body.title?.trim().slice(0, 120) || undefined;
    const now = Date.now();
    const rawTurn: StudioResponsePayload = {
      turnId: `composite-${now}`,
      timestamp: now,
      title: cleanTitle,
      mode: 'studio',
      prompt: body.prompt?.trim() || 'Composition éditée depuis les calques',
      interactionId: '',
      status: 'completed',
      model: 'layer-compositor',
      created: new Date(now).toISOString(),
      durationMs: 0,
      media: [
        {
          id: `media-${now}-0`,
          data: rawBase64,
          mimeType,
          isSvg: false,
          label: cleanTitle || body.label?.trim() || 'Composite Édité',
        },
      ],
      texts: [],
      thoughts: [],
      grounding: { queries: [], results: [] },
      requestPayload: {
        source: 'layer_compositor_edit',
        sourceTurnId: body.sourceTurnId,
        title: cleanTitle,
      },
      rawResponsePreview: {
        source: 'local_layer_compositor',
        savedAt: new Date(now).toISOString(),
      },
    };

    const savedTurn = await saveTurnToDisk(rawTurn);
    res.json(savedTurn);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du composite',
    });
  }
});

app.post('/api/interact', async (req, res) => {
  const startedAt = Date.now();
  const payload = req.body as StudioRequestPayload;

  const headerKey = req.header('x-gemini-api-key')?.trim();
  const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    res.status(401).json({
      error:
        "Aucune clé API Gemini configurée. Renseignez votre GEMINI_API_KEY dans la barre supérieure (ou dans le fichier .env).",
    });
    return;
  }

  if (!payload.prompt?.trim() && (!payload.images || payload.images.length === 0)) {
    res.status(400).json({
      error: 'Veuillez saisir un prompt ou fournir au moins une image.',
    });
    return;
  }

  const params = buildInteractionParams(payload);
  const wantBackground = payload.backgroundExecution !== false && payload.store !== false;
  let actualParams: Record<string, unknown> = wantBackground
    ? { ...params, background: true, store: true }
    : params;
  let redactedRequest = redactBase64(actualParams) as Record<string, unknown>;

  let clientAborted = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientAborted = true;
    }
  });

  try {
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 300_000,
      },
    });

    let executedInBackground = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let interaction: any;

    if (wantBackground) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        interaction = await ai.interactions.create(actualParams as any);
        executedInBackground = true;
      } catch (bgErr: unknown) {
        if (isBackgroundUnsupportedError(bgErr)) {
          console.warn(
            `[Nano Banana 3] Mode background: true non accepté pour cette requête (${payload.mode}), bascule automatique en mode synchrone.`,
          );
          actualParams = params;
          redactedRequest = redactBase64(actualParams) as Record<string, unknown>;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          interaction = await ai.interactions.create(actualParams as any);
          executedInBackground = false;
        } else {
          throw bgErr;
        }
      }
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      interaction = await ai.interactions.create(actualParams as any);
    }

    // If running asynchronously on Gemini servers, poll interactions.get(id) until terminal status
    if (
      executedInBackground &&
      interaction?.id &&
      (interaction.status === 'in_progress' || interaction.status === 'queued')
    ) {
      let consecutivePollErrors = 0;
      while (interaction.status === 'in_progress' || interaction.status === 'queued') {
        if (clientAborted) {
          console.log(`[Nano Banana 3] Client déconnecté pendant le polling de ${interaction.id}.`);
          return;
        }
        if (Date.now() - startedAt > BG_MAX_WAIT_MS) {
          throw new Error(
            `Délai maximum d'attente dépassé (${Math.round(BG_MAX_WAIT_MS / 60_000)} min) pour l'interaction asynchrone ${interaction.id}.`,
          );
        }
        await delay(BG_POLL_INTERVAL_MS);
        if (clientAborted) return;

        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          interaction = await (ai.interactions as any).get(interaction.id);
          consecutivePollErrors = 0;
        } catch (pollErr: unknown) {
          consecutivePollErrors += 1;
          if (consecutivePollErrors >= BG_MAX_POLL_RETRIES) {
            throw pollErr;
          }
          console.warn(
            `[Nano Banana 3] Erreur transitoire lors du polling (${consecutivePollErrors}/${BG_MAX_POLL_RETRIES}), nouvelle tentative…`,
          );
          await delay(3_000);
        }
      }
    }

    if (interaction?.status === 'failed' || interaction?.status === 'cancelled') {
      const apiErrors = Array.isArray(interaction.errors)
        ? interaction.errors
            .map((e: Record<string, unknown>) =>
              typeof e?.message === 'string' ? e.message : JSON.stringify(e),
            )
            .join(' | ')
        : '';
      const errObj = new Error(
        apiErrors || `L'interaction s'est terminée avec le statut "${interaction.status}".`,
      ) as Error & { body?: unknown };
      if (interaction.errors) errObj.body = interaction.errors;
      throw errObj;
    }

    const durationMs = Date.now() - startedAt;

    const media: GeneratedMediaItem[] = [];
    const texts: string[] = [];
    const thoughts: string[] = [];
    const grounding: SearchGroundingInfo = { queries: [], results: [] };
    const seenDataPrefix = new Set<string>();

    const pushMedia = (data: string, mimeType: string, annotations?: unknown[]) => {
      const fingerprint = `${mimeType}:${data.length}:${data.slice(0, 64)}`;
      if (seenDataPrefix.has(fingerprint)) return;
      seenDataPrefix.add(fingerprint);

      const { isSvg, svgText, normalizedMime } = maybeDecodeSvg(data, mimeType);
      const index = media.length;
      const label = isSvg
        ? 'SVG Multicouche'
        : payload.mode === 'layers'
          ? index === 0
            ? 'Calque 0 — Arrière-plan'
            : `Calque ${index}`
          : payload.mode === 'svg'
            ? 'Aperçu PNG'
            : `Image ${index + 1}`;

      media.push({
        id: `media-${Date.now()}-${index}`,
        data,
        mimeType: normalizedMime,
        isSvg,
        svgText,
        label,
        annotations,
      });
    };

    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    for (const step of steps) {
      if (!step || typeof step !== 'object') continue;

      if (step.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (!item) continue;
          if (item.type === 'image' && item.data) {
            pushMedia(item.data, item.mime_type || 'image/png', item.annotations);
          } else if (item.type === 'text' && typeof item.text === 'string' && item.text.trim()) {
            texts.push(item.text.trim());
          }
        }
      } else if (step.type === 'thought') {
        const summaries = Array.isArray(step.summary) ? step.summary : [];
        for (const s of summaries) {
          if (s?.type === 'text' && s.text) thoughts.push(s.text);
        }
        if (typeof step.text === 'string' && step.text.trim()) {
          thoughts.push(step.text.trim());
        }
      } else if (step.type === 'google_search_call') {
        const qList = step.arguments?.queries;
        if (Array.isArray(qList)) {
          for (const q of qList) {
            if (typeof q === 'string') grounding.queries.push(q);
          }
        }
      } else if (step.type === 'google_search_result' && Array.isArray(step.result)) {
        for (const r of step.result) {
          if (r && typeof r === 'object') {
            grounding.results.push({
              title: r.title,
              url: r.url,
              snippet: r.rendered_content || r.snippet,
            });
          }
        }
      }
    }

    if (Array.isArray(interaction?.outputs)) {
      for (const out of interaction.outputs) {
        if (out?.type === 'image' && out.data) {
          pushMedia(out.data, out.mime_type || 'image/png', out.annotations);
        } else if (out?.type === 'text' && typeof out.text === 'string' && out.text.trim()) {
          if (!texts.includes(out.text.trim())) texts.push(out.text.trim());
        }
      }
    }

    if (interaction?.output_image?.data) {
      pushMedia(
        interaction.output_image.data,
        interaction.output_image.mime_type || 'image/png',
        interaction.output_image.annotations,
      );
    }

    if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
      if (!texts.includes(interaction.output_text.trim())) {
        texts.push(interaction.output_text.trim());
      }
    }

    const now = Date.now();
    const rawTurn: StudioResponsePayload = {
      turnId: `turn-${now}`,
      timestamp: now,
      mode: payload.mode,
      prompt: payload.prompt || (payload.mode === 'upscale' ? `Upscale → ${payload.imageSize || '8K'}` : ''),
      previousInteractionId: payload.previousInteractionId,
      interactionId: interaction?.id || '',
      status: interaction?.status || 'completed',
      model: interaction?.model || (params.model as string),
      created: interaction?.created,
      durationMs,
      executedInBackground,
      media,
      texts,
      thoughts,
      grounding,
      usage: interaction?.usage,
      requestPayload: redactedRequest,
      rawResponsePreview: redactBase64(interaction) as Record<string, unknown>,
    };

    const savedTurn = await saveTurnToDisk(rawTurn, payload.images);
    res.json(savedTurn);
  } catch (err: unknown) {
    if (clientAborted || res.writableEnded) return;
    const durationMs = Date.now() - startedAt;
    const { message: rawMessage, details } = extractErrorInfo(err);
    const deadlineHit = isDeadlineError(err);

    const message = deadlineHit
      ? `Timeout serveur Gemini (504 deadline_exceeded) après ${(durationMs / 1000).toFixed(1)}s : ${rawMessage}\n\n` +
        `Conseils pour éviter ce blocage :\n` +
        `• Essayez une résolution 2K ou 4K au lieu de 8K (puis utilisez l’onglet Upscale en étape finale).\n` +
        `• Passez le niveau de réflexion (thinking_level) sur "medium" au lieu de "high".\n` +
        `• Choisissez le format image/jpeg si vous n’avez pas besoin de transparence.\n` +
        `• Vérifiez que l’option "Exécution asynchrone (background)" est bien activée dans Options avancées.`
      : rawMessage;

    res.status(deadlineHit ? 504 : 502).json({
      error: message,
      details,
      durationMs,
      requestPayload: redactedRequest,
    });
  }
});

// Serve built static app in production
app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/outputs/')) {
    next();
    return;
  }
  res.sendFile(path.join(DIST_DIR, 'index.html'), (err) => {
    if (err) next();
  });
});

const server = app.listen(PORT, () => {
  console.log(`\n🍌 Nano Banana 3 Studio running on http://localhost:${PORT}`);
  console.log(`   Outputs saved to: ${OUTPUTS_DIR}`);
  console.log(`   Server GEMINI_API_KEY configured: ${process.env.GEMINI_API_KEY ? 'YES' : 'NO (enter in UI)'}\n`);
});

// Allow long-running 4K/8K & background-polled generations without Node closing the socket early
server.requestTimeout = 660_000;
server.headersTimeout = 670_000;
server.keepAliveTimeout = 65_000;
