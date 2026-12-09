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
app.use(express.json({ limit: '100mb' }));
app.use('/outputs', express.static(OUTPUTS_DIR));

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
  timestamp: number;
  mode: StudioResponsePayload['mode'];
  prompt: string;
  interactionId: string;
  previousInteractionId?: string;
  status: string;
  model: string;
  created?: string;
  durationMs: number;
  sourceFilename?: string;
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
  sourceImage?: { data: string; mimeType: string },
): Promise<StudioResponsePayload> {
  const shortSuffix = Math.random().toString(36).slice(2, 6);
  const folderName = `${formatFolderTimestamp(turn.timestamp)}_${slugify(turn.mode)}_${shortSuffix}`;
  const folderPath = path.join(OUTPUTS_DIR, folderName);
  await fs.mkdir(folderPath, { recursive: true });

  let sourceFilename: string | undefined;
  let sourceImageUrl: string | undefined;
  if (sourceImage?.data) {
    const ext = mimeToExt(sourceImage.mimeType || 'image/png', false);
    sourceFilename = `source.${ext}`;
    await fs.writeFile(path.join(folderPath, sourceFilename), Buffer.from(sourceImage.data, 'base64'));
    sourceImageUrl = `/outputs/${encodeURIComponent(folderName)}/${encodeURIComponent(sourceFilename)}`;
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
    timestamp: turn.timestamp,
    mode: turn.mode,
    prompt: turn.prompt,
    interactionId: turn.interactionId,
    previousInteractionId: turn.previousInteractionId,
    status: turn.status,
    model: turn.model,
    created: turn.created,
    durationMs: turn.durationMs,
    sourceFilename,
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

      turns.push({
        turnId: meta.turnId || folderName,
        savedFolder: folderName,
        timestamp: meta.timestamp || 0,
        mode: meta.mode || 'studio',
        prompt: meta.prompt || '',
        interactionId: meta.interactionId || '',
        previousInteractionId: meta.previousInteractionId,
        status: meta.status || 'completed',
        model: meta.model || DEFAULT_MODEL,
        created: meta.created,
        durationMs: meta.durationMs || 0,
        sourceImageUrl,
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
  const redactedRequest = redactBase64(params) as Record<string, unknown>;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: 300_000,
      },
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const interaction: any = await ai.interactions.create(params as any);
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
      media,
      texts,
      thoughts,
      grounding,
      usage: interaction?.usage,
      requestPayload: redactedRequest,
      rawResponsePreview: redactBase64(interaction) as Record<string, unknown>,
    };

    const sourceImg = payload.images?.[0]
      ? { data: payload.images[0].data, mimeType: payload.images[0].mimeType }
      : undefined;

    const savedTurn = await saveTurnToDisk(rawTurn, sourceImg);
    res.json(savedTurn);
  } catch (err: unknown) {
    const durationMs = Date.now() - startedAt;
    const message =
      err instanceof Error ? err.message : typeof err === 'string' ? err : 'Erreur inconnue de l’API Gemini';

    let details: unknown = undefined;
    if (err && typeof err === 'object') {
      const anyErr = err as Record<string, unknown>;
      details = anyErr.error || anyErr.body || anyErr.status || anyErr.cause;
    }

    res.status(502).json({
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

app.listen(PORT, () => {
  console.log(`\n🍌 Nano Banana 3 Studio running on http://localhost:${PORT}`);
  console.log(`   Outputs saved to: ${OUTPUTS_DIR}`);
  console.log(`   Server GEMINI_API_KEY configured: ${process.env.GEMINI_API_KEY ? 'YES' : 'NO (enter in UI)'}\n`);
});
