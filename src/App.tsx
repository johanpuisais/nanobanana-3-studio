import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  Check,
  Code2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Paintbrush,
  Palette,
  Pencil,
  Plus,
  ScanEye,
  Search,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Type,
  Unlink,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AspectRatio,
  BackgroundMode,
  GeneratedMediaItem,
  ImageSize,
  InputImagePayload,
  OutputMimeType,
  PersonGeneration,
  ProminentPeople,
  StudioMode,
  StudioRequestPayload,
  StudioResponsePayload,
  ThinkingLevel,
} from '../shared/types';
import {
  ASPECT_RATIOS,
  COLOR_SWATCHES,
  FONT_SUGGESTIONS,
  MODE_PRESETS,
  STUDIO_MODES,
} from './data/presets';
import {
  downloadDataUrl,
  fileToInputImage,
  formatBytesFromBase64,
  formatMediaSize,
  mediaItemToBase64,
  mediaToDataUrl,
  optimizeReferenceImage,
  responseToHistoryTurn,
  slugifyFilename,
  urlToInputImage,
  type HistoryTurn,
} from './utils/studio';
import { MaskCanvas } from './components/MaskCanvas';
import { LayerCompositor } from './components/LayerCompositor';
import { SvgLiveEditor } from './components/SvgLiveEditor';
import { CompareSlider } from './components/CompareSlider';
import { ApiInspectorModal } from './components/ApiInspectorModal';

const MODE_ICONS: Record<StudioMode, React.ReactNode> = {
  studio: <Sparkles className="h-4 w-4" />,
  transparent: <Wand2 className="h-4 w-4" />,
  layers: <Layers className="h-4 w-4" />,
  svg: <Code2 className="h-4 w-4" />,
  mask: <Paintbrush className="h-4 w-4" />,
  upscale: <Maximize2 className="h-4 w-4" />,
  perception: <ScanEye className="h-4 w-4" />,
};

type CanvasBgKey = 'checker-dark' | 'checker-light' | 'black' | 'white';

const CANVAS_BG_CLASSES: Record<CanvasBgKey, string> = {
  'checker-dark': 'checkerboard-dark',
  'checker-light': 'checkerboard-light',
  black: 'bg-black',
  white: 'bg-white',
};

interface ModeSettings {
  prompt: string;
  imageSize: ImageSize;
  aspectRatio: AspectRatio;
  customDimensions: string;
  mimeType: OutputMimeType;
  background: BackgroundMode;
  thinkingLevel: ThinkingLevel;
  includeTextOutput: boolean;
}

const MODE_SETTINGS_STORAGE_KEY = 'nb3_mode_settings_v1';

function createDefaultModeSettings(): Record<StudioMode, ModeSettings> {
  return {
    studio: {
      prompt: MODE_PRESETS.studio[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'auto',
      thinkingLevel: 'medium',
      includeTextOutput: true,
    },
    transparent: {
      prompt: MODE_PRESETS.transparent[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'transparent',
      thinkingLevel: 'medium',
      includeTextOutput: true,
    },
    layers: {
      prompt: MODE_PRESETS.layers[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'auto',
      thinkingLevel: 'high',
      includeTextOutput: true,
    },
    svg: {
      prompt: MODE_PRESETS.svg[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'auto',
      thinkingLevel: 'medium',
      includeTextOutput: true,
    },
    mask: {
      prompt: MODE_PRESETS.mask[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'auto',
      thinkingLevel: 'medium',
      includeTextOutput: true,
    },
    upscale: {
      prompt: '',
      imageSize: '8K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'auto',
      thinkingLevel: 'medium',
      includeTextOutput: false,
    },
    perception: {
      prompt: MODE_PRESETS.perception[0].prompt,
      imageSize: '2K',
      aspectRatio: 'auto',
      customDimensions: '',
      mimeType: 'image/png',
      background: 'opaque',
      thinkingLevel: 'high',
      includeTextOutput: true,
    },
  };
}

function loadInitialModeSettings(): Record<StudioMode, ModeSettings> {
  const defaults = createDefaultModeSettings();
  try {
    const raw = localStorage.getItem(MODE_SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw) as Partial<Record<StudioMode, Partial<ModeSettings>>>;
    const merged = { ...defaults };
    for (const key of Object.keys(defaults) as StudioMode[]) {
      const s = saved[key];
      if (!s || typeof s !== 'object') continue;
      merged[key] = {
        ...defaults[key],
        imageSize: s.imageSize || defaults[key].imageSize,
        aspectRatio: s.aspectRatio || defaults[key].aspectRatio,
        customDimensions: typeof s.customDimensions === 'string' ? s.customDimensions : defaults[key].customDimensions,
        mimeType: key === 'transparent' || key === 'perception' ? 'image/png' : s.mimeType || defaults[key].mimeType,
        background: key === 'transparent' ? 'transparent' : s.background || defaults[key].background,
        thinkingLevel: s.thinkingLevel || defaults[key].thinkingLevel,
        includeTextOutput:
          typeof s.includeTextOutput === 'boolean' ? s.includeTextOutput : defaults[key].includeTextOutput,
      };
    }
    return merged;
  } catch {
    return defaults;
  }
}

export default function App() {
  // API key & server health
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('nb3_api_key') || '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);
  const [modelId, setModelId] = useState('gemini-nano-banana-3');

  // Active workspace mode & per-mode remembered settings
  const [mode, setMode] = useState<StudioMode>('studio');
  const [modeSettingsMap, setModeSettingsMap] = useState<Record<StudioMode, ModeSettings>>(loadInitialModeSettings);

  const activeSettings = modeSettingsMap[mode];
  const {
    prompt,
    imageSize,
    aspectRatio,
    customDimensions,
    mimeType,
    background,
    thinkingLevel,
    includeTextOutput,
  } = activeSettings;

  const updateActiveMode = (patch: Partial<ModeSettings>) => {
    setModeSettingsMap((prev) => ({
      ...prev,
      [mode]: { ...prev[mode], ...patch },
    }));
  };

  const setPrompt = (next: string | ((prev: string) => string)) => {
    setModeSettingsMap((prev) => ({
      ...prev,
      [mode]: {
        ...prev[mode],
        prompt: typeof next === 'function' ? next(prev[mode].prompt) : next,
      },
    }));
  };
  const setImageSize = (val: ImageSize) => updateActiveMode({ imageSize: val });
  const setAspectRatio = (val: AspectRatio) => updateActiveMode({ aspectRatio: val });
  const setCustomDimensions = (val: string) => updateActiveMode({ customDimensions: val });
  const setMimeType = (val: OutputMimeType) => updateActiveMode({ mimeType: val });
  const setBackground = (val: BackgroundMode) => updateActiveMode({ background: val });
  const setThinkingLevel = (val: ThinkingLevel) => updateActiveMode({ thinkingLevel: val });
  const setIncludeTextOutput = (val: boolean) => updateActiveMode({ includeTextOutput: val });

  // Global creative controls
  const [systemInstruction, setSystemInstruction] = useState('');
  const [showAdvancedConfig, setShowAdvancedConfig] = useState(false);

  // Images (up to 14 references) & mask
  const [referenceImages, setReferenceImages] = useState<InputImagePayload[]>([]);
  const [maskBase64, setMaskBase64] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Global Nano Banana 3 API options
  const [includeThoughtSummary, setIncludeThoughtSummary] = useState(true);
  const [backgroundExecution, setBackgroundExecution] = useState(
    () => localStorage.getItem('nb3_background_exec') !== 'false',
  );
  const [seedInput, setSeedInput] = useState('');
  const [personGeneration] = useState<PersonGeneration>('');
  const [prominentPeople] = useState<ProminentPeople>('');
  const [webSearch, setWebSearch] = useState(false);
  const [imageSearch, setImageSearch] = useState(false);

  // Stateful multi-turn chaining
  const [chainedInteractionId, setChainedInteractionId] = useState<string | null>(null);

  // Execution & History
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryTurn[]>([]);
  const [selectedTurnId, setSelectedTurnId] = useState<string | null>(null);
  const [canvasBg, setCanvasBg] = useState<CanvasBgKey>('checker-dark');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(true);
  const [selectedHex, setSelectedHex] = useState('#F5C542');
  const [projectNameDraft, setProjectNameDraft] = useState('');
  const [nameSavedOk, setNameSavedOk] = useState(false);
  const restoreSeqRef = useRef(0);

  useEffect(() => {
    localStorage.setItem('nb3_api_key', apiKey);
  }, [apiKey]);

  useEffect(() => {
    localStorage.setItem('nb3_background_exec', String(backgroundExecution));
  }, [backgroundExecution]);

  useEffect(() => {
    try {
      const toPersist: Partial<Record<StudioMode, Omit<ModeSettings, 'prompt'>>> = {};
      for (const key of Object.keys(modeSettingsMap) as StudioMode[]) {
        const { prompt: _ignored, ...rest } = modeSettingsMap[key];
        toPersist[key] = rest;
      }
      localStorage.setItem(MODE_SETTINGS_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // ignore storage quota errors
    }
  }, [modeSettingsMap]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setServerOnline(true);
        setHasServerKey(Boolean(d.hasServerApiKey));
      })
      .catch(() => setServerOnline(false));

    fetch('/api/history')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.turns)) {
          const loaded = (d.turns as StudioResponsePayload[]).map(responseToHistoryTurn);
          setHistory(loaded);
          if (loaded.length > 0) {
            setSelectedTurnId(loaded[0].id);
          }
        }
      })
      .catch(() => {
        // ignore if server not ready
      });
  }, []);

  // Switch mode cleanly while preserving each mode's own memorized settings
  const switchMode = (nextMode: StudioMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    if (nextMode === 'svg' || nextMode === 'upscale') {
      setChainedInteractionId(null); // svg_layering & upscale are single-turn
    }
  };

  const selectedTurn = useMemo(
    () => history.find((t) => t.id === selectedTurnId) || history[0] || null,
    [history, selectedTurnId],
  );

  useEffect(() => {
    setProjectNameDraft(selectedTurn?.title || '');
  }, [selectedTurn?.id, selectedTurn?.title]);

  const handleRenameTurn = async (turnId: string, nextTitleRaw: string) => {
    const nextTitle = nextTitleRaw.trim().slice(0, 120);
    const targetTurn = history.find((t) => t.id === turnId);
    const folderId = targetTurn?.savedFolder || turnId;

    setHistory((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, title: nextTitle || undefined } : t)),
    );
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(folderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: nextTitle }),
      });
      if (!res.ok) {
        const msg =
          res.status === 404
            ? 'Impossible de sauvegarder le nom du projet (route PATCH absente du serveur actif : fermez puis relancez start.bat).'
            : `Impossible de sauvegarder le nom du projet (HTTP ${res.status}).`;
        setErrorMsg(msg);
        return;
      }
      setNameSavedOk(true);
      setTimeout(() => setNameSavedOk(false), 1800);
    } catch {
      setErrorMsg('Impossible de joindre le serveur local pour sauvegarder le nom du projet.');
    }
  };

  // Load a gallery turn AND restore its mode, prompt, API parameters, and source/reference images
  const handleSelectHistoryTurn = async (turn: HistoryTurn) => {
    const seq = ++restoreSeqRef.current;
    setSelectedTurnId(turn.id);
    setErrorMsg(null);
    setChainedInteractionId(null);

    const targetMode: StudioMode = turn.mode || 'studio';
    setMode(targetMode);

    const rp = (turn.requestPayload || {}) as Record<string, unknown>;
    const isLocalComposite = rp.source === 'layer_compositor_edit';

    if (!isLocalComposite) {
      if (typeof rp.model === 'string' && rp.model.trim() && rp.model !== 'layer-compositor') {
        setModelId(rp.model.trim());
      }

      // Extract response_format (text+image array or single image object)
      let restoredIncludeText: boolean | undefined;
      let imgFmt: Record<string, unknown> | undefined;
      if (Array.isArray(rp.response_format)) {
        restoredIncludeText = rp.response_format.some(
          (entry) => entry && typeof entry === 'object' && (entry as Record<string, unknown>).type === 'text',
        );
        imgFmt = rp.response_format.find(
          (entry) => entry && typeof entry === 'object' && (entry as Record<string, unknown>).type === 'image',
        ) as Record<string, unknown> | undefined;
      } else if (rp.response_format && typeof rp.response_format === 'object') {
        restoredIncludeText = false;
        imgFmt = rp.response_format as Record<string, unknown>;
      }

      const validSizes: ImageSize[] = ['512', '1K', '2K', '4K', '8K'];
      const validRatios = ASPECT_RATIOS as readonly string[];
      const validBgs: BackgroundMode[] = ['auto', 'opaque', 'transparent'];
      const validMimes: OutputMimeType[] = ['image/png', 'image/jpeg'];
      const validThinking: ThinkingLevel[] = ['minimal', 'low', 'medium', 'high'];

      const patch: Partial<ModeSettings> = {
        prompt: targetMode === 'upscale' ? '' : turn.prompt || '',
      };

      if (restoredIncludeText !== undefined) {
        patch.includeTextOutput = restoredIncludeText;
      }

      if (imgFmt) {
        if (typeof imgFmt.mime_type === 'string' && validMimes.includes(imgFmt.mime_type as OutputMimeType)) {
          patch.mimeType =
            targetMode === 'transparent' || targetMode === 'perception'
              ? 'image/png'
              : (imgFmt.mime_type as OutputMimeType);
        }

        if (typeof imgFmt.background === 'string' && validBgs.includes(imgFmt.background as BackgroundMode)) {
          patch.background = targetMode === 'transparent' ? 'transparent' : (imgFmt.background as BackgroundMode);
        } else {
          patch.background =
            targetMode === 'transparent'
              ? 'transparent'
              : targetMode === 'perception'
                ? 'opaque'
                : 'auto';
        }

        if (typeof imgFmt.image_size === 'string') {
          const sz = imgFmt.image_size.trim();
          if (/^\d+x\d+$/i.test(sz)) {
            patch.customDimensions = sz.toLowerCase();
          } else if (validSizes.includes(sz.toUpperCase() as ImageSize)) {
            patch.imageSize = sz.toUpperCase() as ImageSize;
            patch.customDimensions = '';
          }
        }

        if (typeof imgFmt.aspect_ratio === 'string' && validRatios.includes(imgFmt.aspect_ratio)) {
          patch.aspectRatio = imgFmt.aspect_ratio as AspectRatio;
        } else {
          patch.aspectRatio = 'auto';
        }
      }

      const genCfg =
        rp.generation_config && typeof rp.generation_config === 'object'
          ? (rp.generation_config as Record<string, unknown>)
          : undefined;

      if (genCfg) {
        if (
          typeof genCfg.thinking_level === 'string' &&
          validThinking.includes(genCfg.thinking_level as ThinkingLevel)
        ) {
          patch.thinkingLevel = genCfg.thinking_level as ThinkingLevel;
        }
        if (typeof genCfg.thinking_summaries === 'string') {
          setIncludeThoughtSummary(genCfg.thinking_summaries !== 'none');
        }
        if (typeof genCfg.seed === 'number' && Number.isFinite(genCfg.seed)) {
          setSeedInput(String(genCfg.seed));
        } else {
          setSeedInput('');
        }
      } else {
        setSeedInput('');
      }

      setSystemInstruction(typeof rp.system_instruction === 'string' ? rp.system_instruction : '');

      // Tools (Google Web / Image Search grounding)
      let restoredWeb = false;
      let restoredImage = false;
      if (Array.isArray(rp.tools)) {
        for (const tool of rp.tools) {
          if (tool && typeof tool === 'object' && (tool as Record<string, unknown>).type === 'google_search') {
            const st = (tool as Record<string, unknown>).search_types;
            if (Array.isArray(st)) {
              if (st.includes('web_search')) restoredWeb = true;
              if (st.includes('image_search')) restoredImage = true;
            }
          }
        }
      }
      setWebSearch(restoredWeb);
      setImageSearch(restoredImage);

      setModeSettingsMap((prev) => ({
        ...prev,
        [targetMode]: { ...prev[targetMode], ...patch },
      }));
    } else if (turn.prompt) {
      setModeSettingsMap((prev) => ({
        ...prev,
        [targetMode]: { ...prev[targetMode], prompt: turn.prompt },
      }));
    }

    // Restore input / reference image(s) (and mask if saved)
    const sourcesToLoad =
      turn.sourceImages && turn.sourceImages.length > 0
        ? turn.sourceImages
        : turn.sourceImageDataUrl
          ? [
              {
                filename: 'source.png',
                url: turn.sourceImageDataUrl,
                name: 'source.png',
                mimeType: 'image/png',
              },
            ]
          : [];

    if (sourcesToLoad.length === 0) {
      setReferenceImages([]);
      setMaskBase64(null);
      return;
    }

    const loaded = (await Promise.all(sourcesToLoad.map((s) => urlToInputImage(s)))).filter(
      (x): x is InputImagePayload => x !== null,
    );

    if (seq !== restoreSeqRef.current) return;

    const maskImg = loaded.find((img) => img.referenceType === 'mask');
    const nonMaskRefs = loaded.filter((img) => img.referenceType !== 'mask');
    setReferenceImages(nonMaskRefs.slice(0, 14));
    setMaskBase64(maskImg ? maskImg.data : null);
  };

  const activeModeDef = useMemo(
    () => STUDIO_MODES.find((m) => m.id === mode)!,
    [mode],
  );

  const buildRequestPayload = (): StudioRequestPayload => {
    const imagesToSend: InputImagePayload[] = [];

    if (mode === 'mask') {
      if (referenceImages[0]) {
        imagesToSend.push({
          ...referenceImages[0],
          referenceType: 'base_image',
        });
      }
      if (maskBase64) {
        imagesToSend.push({
          id: 'binary-mask',
          name: 'binary_mask.png',
          data: maskBase64,
          mimeType: 'image/png',
          referenceType: 'mask',
        });
      }
    } else {
      imagesToSend.push(...referenceImages.slice(0, 14));
    }

    const effectiveTask =
      mode === 'svg' ? 'svg_layering' : mode === 'upscale' ? 'upscale' : '';

    const parsedSeed = seedInput.trim() ? Number(seedInput.trim()) : null;

    return {
      mode,
      model: modelId,
      prompt: mode === 'upscale' ? '' : prompt,
      systemInstruction: systemInstruction.trim() || undefined,
      images: imagesToSend,
      previousInteractionId:
        chainedInteractionId && mode !== 'svg' && mode !== 'upscale'
          ? chainedInteractionId
          : undefined,
      aspectRatio: mode === 'upscale' ? 'auto' : aspectRatio,
      customDimensions: customDimensions.trim() || undefined,
      imageSize,
      mimeType: background === 'transparent' || mode === 'perception' ? 'image/png' : mimeType,
      background: mode === 'transparent' ? 'transparent' : background,
      includeTextOutput: mode === 'upscale' ? false : includeTextOutput,
      thinkingLevel,
      includeThoughtSummary,
      seed: parsedSeed !== null && Number.isFinite(parsedSeed) ? parsedSeed : null,
      task: effectiveTask,
      personGeneration,
      prominentPeople,
      webSearch,
      imageSearch,
      store: true,
      backgroundExecution,
    };
  };

  // Live preview of the exact API payload for the Inspector even before sending
  const livePreviewPayload = useMemo(() => {
    const req = buildRequestPayload();
    const inputArr: Array<Record<string, unknown>> = [];
    if (req.prompt.trim()) inputArr.push({ type: 'text', text: req.prompt.trim() });
    for (const img of req.images || []) {
      const block: Record<string, unknown> = {
        type: 'image',
        mime_type: img.mimeType,
        data: `<base64: ${formatBytesFromBase64(img.data)}>`,
      };
      if (img.referenceType) {
        block.annotations = [{ type: 'image_metadata', reference_type: img.referenceType }];
      }
      inputArr.push(block);
    }

    const imgFmt: Record<string, unknown> = {
      type: 'image',
      mime_type: req.mimeType,
      image_size: req.customDimensions || req.imageSize,
    };
    if (req.background && req.background !== 'auto') imgFmt.background = req.background;
    if (!req.customDimensions && req.aspectRatio && req.aspectRatio !== 'auto') {
      imgFmt.aspect_ratio = req.aspectRatio;
    }

    const previewImageConfig: Record<string, unknown> = {};
    if (req.task) previewImageConfig.task = req.task;

    const out: Record<string, unknown> = {
      model: req.model,
      input: inputArr.length === 1 && inputArr[0].type === 'text' ? inputArr[0].text : inputArr,
      response_format: req.includeTextOutput ? [{ type: 'text' }, imgFmt] : imgFmt,
      generation_config: {
        thinking_level: req.thinkingLevel,
        thinking_summaries: req.includeThoughtSummary ? 'auto' : 'none',
        ...(req.seed !== null ? { seed: req.seed } : {}),
        ...(Object.keys(previewImageConfig).length > 0
          ? { image_config: previewImageConfig }
          : {}),
      },
    };
    if (req.previousInteractionId) out.previous_interaction_id = req.previousInteractionId;
    if (req.systemInstruction) out.system_instruction = req.systemInstruction;
    if (req.backgroundExecution) {
      out.background = true;
      out.store = true;
    }
    const st: string[] = [];
    if (req.task !== 'svg_layering' && req.task !== 'upscale') {
      if (req.webSearch) st.push('web_search');
      if (req.imageSearch) st.push('image_search');
    }
    if (st.length > 0) out.tools = [{ type: 'google_search', search_types: st }];
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    modelId,
    prompt,
    systemInstruction,
    referenceImages,
    maskBase64,
    chainedInteractionId,
    aspectRatio,
    customDimensions,
    imageSize,
    mimeType,
    background,
    includeTextOutput,
    thinkingLevel,
    includeThoughtSummary,
    seedInput,
    personGeneration,
    prominentPeople,
    webSearch,
    imageSearch,
    backgroundExecution,
  ]);

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const preserveExact = mode === 'mask' || mode === 'upscale';
    const loaded: InputImagePayload[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      const raw = await fileToInputImage(file);
      loaded.push(await optimizeReferenceImage(raw, { preserveExact }));
    }
    if (mode === 'mask' || mode === 'upscale' || mode === 'perception') {
      setReferenceImages(loaded.slice(0, 1));
      setMaskBase64(null);
    } else {
      setReferenceImages((prev) => [...prev, ...loaded].slice(0, 14));
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    handleFileUpload(e.dataTransfer.files);
  };

  const sendMediaToMode = async (item: GeneratedMediaItem, targetMode: StudioMode) => {
    const base64 = await mediaItemToBase64(item);
    const rawPayload: InputImagePayload = {
      id: `from-output-${Date.now()}`,
      name: item.filename || `${item.label || 'output'}.png`,
      data: base64,
      mimeType: item.isSvg ? 'image/svg+xml' : item.mimeType || 'image/png',
    };
    const preserveExact = targetMode === 'mask' || targetMode === 'upscale';
    const payload = await optimizeReferenceImage(rawPayload, { preserveExact });
    if (targetMode === 'studio' || targetMode === 'transparent') {
      setReferenceImages((prev) => [...prev.slice(0, 13), payload]);
    } else {
      setReferenceImages([payload]);
      setMaskBase64(null);
    }
    switchMode(targetMode);
  };

  const handleDeleteTurn = async (e: React.MouseEvent, turnId: string) => {
    e.stopPropagation();
    try {
      await fetch(`/api/history/${encodeURIComponent(turnId)}`, { method: 'DELETE' });
    } catch {
      // ignore network error
    }
    setHistory((prev) => {
      const next = prev.filter((t) => t.id !== turnId);
      if (selectedTurnId === turnId) {
        setSelectedTurnId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleClearAllHistory = async () => {
    if (!window.confirm('Supprimer définitivement toutes les images enregistrées dans outputs/ ?')) {
      return;
    }
    try {
      await fetch('/api/history', { method: 'DELETE' });
    } catch {
      // ignore
    }
    setHistory([]);
    setSelectedTurnId(null);
    setChainedInteractionId(null);
  };

  const handleOpenOutputsFolder = async () => {
    try {
      await fetch('/api/open-outputs', { method: 'POST' });
    } catch {
      // ignore
    }
  };

  const handleRun = async () => {
    setErrorMsg(null);

    if (!apiKey.trim() && !hasServerKey) {
      setErrorMsg(
        'Ajoutez votre clé GEMINI_API_KEY dans le champ en haut à droite (ou dans le fichier .env du serveur) pour appeler l’API Nano Banana 3.',
      );
      return;
    }

    if (mode === 'mask') {
      if (!referenceImages[0]) {
        setErrorMsg('Importez d’abord une image source avant de peindre un masque.');
        return;
      }
      if (!maskBase64) {
        setErrorMsg('Peignez la zone à modifier sur l’image avec le pinceau avant de lancer.');
        return;
      }
    }

    if ((mode === 'upscale' || mode === 'perception') && !referenceImages[0]) {
      setErrorMsg('Importez une image source (ou transférez-en une depuis la galerie).');
      return;
    }

    if (mode !== 'upscale' && !prompt.trim()) {
      setErrorMsg('Veuillez saisir un prompt.');
      return;
    }

    setIsLoading(true);
    const reqPayload = buildRequestPayload();
    const sourceImageDataUrl = referenceImages[0]
      ? `data:${referenceImages[0].mimeType};base64,${referenceImages[0].data}`
      : undefined;

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (apiKey.trim()) {
        headers['x-gemini-api-key'] = apiKey.trim();
      }

      const res = await fetch('/api/interact', {
        method: 'POST',
        headers,
        body: JSON.stringify(reqPayload),
      });

      const data = await res.json();
      if (!res.ok) {
        const detailStr = data.details ? `\n${JSON.stringify(data.details, null, 2)}` : '';
        throw new Error(`${data.error || `Erreur HTTP ${res.status}`}${detailStr}`);
      }

      const resp = data as StudioResponsePayload;
      const newTurn = responseToHistoryTurn(resp);
      if (!newTurn.sourceImageDataUrl && sourceImageDataUrl) {
        newTurn.sourceImageDataUrl = sourceImageDataUrl;
      }

      setHistory((prev) => [newTurn, ...prev]);
      setSelectedTurnId(newTurn.id);

      // Keep stateful session chained in Studio / Transparent / Mask / Layers modes
      if (resp.interactionId && mode === 'studio') {
        setChainedInteractionId(resp.interactionId);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la requête API');
    } finally {
      setIsLoading(false);
    }
  };

  const appendToPrompt = (snippet: string) => {
    setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${snippet}` : snippet));
  };

  // Render the active output viewport
  const renderOutputArea = () => {
    if (isLoading) {
      return (
        <div className="flex min-h-[420px] flex-col items-center justify-center gap-4 rounded-2xl border border-white/10 bg-[#111319] p-8 text-center">
          <div className="relative">
            <div className="h-14 w-14 rounded-2xl bg-amber-400/15 ring-1 ring-amber-400/40 flex items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
            </div>
          </div>
          <div>
            <h3 className="text-base font-semibold text-white">
              Nano Banana 3 génère votre résultat…
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Appel <code className="text-amber-300">v1beta/interactions</code> ·{' '}
              <span className="font-mono">{modelId}</span> · Thinking{' '}
              <span className="font-mono">{thinkingLevel}</span> · {imageSize}
              {backgroundExecution ? ' · Asynchrone' : ''}
            </p>
          </div>
        </div>
      );
    }

    // If user is in Mask mode with a source image and hasn't just viewed a mask result, show MaskCanvas prominently
    if (mode === 'mask' && referenceImages[0] && (!selectedTurn || selectedTurn.mode !== 'mask')) {
      return (
        <div className="rounded-2xl border border-white/10 bg-[#111319] p-4">
          <MaskCanvas
            imageDataUrl={`data:${referenceImages[0].mimeType};base64,${referenceImages[0].data}`}
            onMaskChange={setMaskBase64}
          />
        </div>
      );
    }

    if (!selectedTurn) {
      return (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          className="flex min-h-[440px] flex-col items-center justify-center gap-5 rounded-2xl border border-dashed border-white/15 bg-[#101218] p-8 text-center"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400/20 to-orange-500/10 text-3xl ring-1 ring-amber-400/30">
            🍌
          </div>
          <div className="max-w-lg">
            <h2 className="text-lg font-semibold text-white">{activeModeDef.label}</h2>
            <p className="mt-1.5 text-sm text-zinc-400">{activeModeDef.tagline}</p>
          </div>

          <div className="grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-3">
            {[
              ['Calques & SVG Live', 'Décomposez en PNG RGBA ou éditez les textes SVG en direct'],
              ['Masque & Upscale 8K', 'Peignez un masque binaire exact ou passez en 4K / 8K'],
              ['Perception & Search', 'Depth maps, normales 3D, segmentation & Google Image Search'],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="rounded-xl border border-white/10 bg-[#151821] p-3 text-left"
              >
                <div className="text-xs font-semibold text-amber-300">{title}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-zinc-400">{desc}</div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-500">
            <span>Astuce : glissez-déposez des images ici ou cliquez sur</span>
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-zinc-300 hover:bg-white/10"
            >
              <Code2 className="h-3 w-3 text-amber-400" /> Inspecteur API
            </button>
            <span>pour voir la requête générée en direct.</span>
          </div>
        </div>
      );
    }

    const svgMedia = selectedTurn.media.find((m) => m.isSvg);
    const pngMedia = selectedTurn.media.find((m) => !m.isSvg);
    const firstMedia = selectedTurn.media[0];
    const bgClass = CANVAS_BG_CLASSES[canvasBg];

    return (
      <div className="flex flex-col gap-4">
        {/* Mask canvas kept accessible in mask mode so user can repaint */}
        {mode === 'mask' && referenceImages[0] && (
          <details className="rounded-2xl border border-rose-500/25 bg-[#12141B] p-4" open={!selectedTurn || selectedTurn.mode !== 'mask'}>
            <summary className="cursor-pointer text-xs font-semibold text-rose-300">
              Éditeur de masque binaire (cliquer pour peindre / retoucher le masque)
            </summary>
            <div className="mt-3">
              <MaskCanvas
                imageDataUrl={`data:${referenceImages[0].mimeType};base64,${referenceImages[0].data}`}
                onMaskChange={setMaskBase64}
              />
            </div>
          </details>
        )}

        {/* Result Header Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#12141B] px-3.5 py-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-xs">
            <span className="shrink-0 rounded-md bg-amber-400/15 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-300">
              {selectedTurn.mode.toUpperCase()}
            </span>
            <div
              className="flex min-w-[140px] max-w-[260px] flex-1 items-center gap-1.5 rounded-lg border border-white/10 bg-[#0D0F14] px-2 py-1 focus-within:border-amber-400/50"
              title="Nom du projet utilisé pour les exports (PNG, .PSD, SVG) et l'enregistrement"
            >
              <Pencil className="h-3 w-3 shrink-0 text-zinc-500" />
              <input
                type="text"
                value={projectNameDraft}
                onChange={(e) => setProjectNameDraft(e.target.value)}
                onBlur={() => {
                  if (projectNameDraft.trim() !== (selectedTurn.title || '').trim()) {
                    handleRenameTurn(selectedTurn.id, projectNameDraft);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setProjectNameDraft(selectedTurn.title || '');
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Nommer ce projet…"
                className="w-full min-w-0 bg-transparent text-xs font-medium text-zinc-100 placeholder-zinc-500 focus:outline-none"
              />
              {nameSavedOk && (
                <span title="Nom sauvegardé" className="shrink-0 text-emerald-400">
                  <Check className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
            <span className="shrink-0 font-mono text-[11px] text-zinc-400">
              {(selectedTurn.durationMs / 1000).toFixed(2)}s
            </span>
            {selectedTurn.executedInBackground && (
              <span
                className="shrink-0 rounded bg-emerald-400/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                title="Exécuté via background: true + polling"
              >
                ASYNC
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Canvas backdrop selector */}
            <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0D0F14] p-0.5">
              {(
                [
                  ['checker-dark', 'Damier sombre'],
                  ['checker-light', 'Damier clair'],
                  ['black', 'Noir'],
                  ['white', 'Blanc'],
                ] as const
              ).map(([key, title]) => (
                <button
                  key={key}
                  type="button"
                  title={title}
                  onClick={() => setCanvasBg(key)}
                  className={`h-5 w-5 rounded border transition ${CANVAS_BG_CLASSES[key]} ${
                    canvasBg === key ? 'border-amber-400 ring-1 ring-amber-400' : 'border-white/20'
                  }`}
                />
              ))}
            </div>

            {selectedTurn.interactionId && mode !== 'svg' && mode !== 'upscale' && (
              <button
                type="button"
                onClick={() =>
                  setChainedInteractionId((curr) =>
                    curr === selectedTurn.interactionId ? null : selectedTurn.interactionId,
                  )
                }
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  chainedInteractionId === selectedTurn.interactionId
                    ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                    : 'border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                }`}
                title="Enchaîner le tour suivant via previous_interaction_id"
              >
                {chainedInteractionId === selectedTurn.interactionId ? (
                  <>
                    <Link2 className="h-3.5 w-3.5" /> Chaîné
                  </>
                ) : (
                  <>
                    <Unlink className="h-3.5 w-3.5" /> Continuer ce tour
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-200 hover:bg-white/10"
            >
              <Code2 className="h-3.5 w-3.5 text-amber-400" /> JSON / SDK
            </button>
          </div>
        </div>

        {/* Specialized Output Renderer */}
        <div className="rounded-2xl border border-white/10 bg-[#111319] p-4">
          {selectedTurn.media.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-400">
              Aucun média image retourné dans cette interaction. Consultez les notes ci-dessous ou
              l’Inspecteur API.
            </div>
          ) : svgMedia ? (
            <SvgLiveEditor
              svgItem={svgMedia}
              pngPreview={pngMedia}
              bgClass={bgClass}
              projectName={selectedTurn.title}
            />
          ) : selectedTurn.mode === 'layers' || selectedTurn.media.length > 1 ? (
            <LayerCompositor
              items={selectedTurn.media}
              bgClass={bgClass}
              canvasBg={canvasBg}
              onCanvasBgChange={setCanvasBg}
              projectName={selectedTurn.title}
              onProjectNameChange={(name) => handleRenameTurn(selectedTurn.id, name)}
              sourceTurnId={selectedTurn.id}
              sourcePrompt={selectedTurn.prompt}
              onCompositeSaved={(savedResp) => {
                const newTurn = responseToHistoryTurn(savedResp);
                setHistory((prev) => [newTurn, ...prev]);
              }}
            />
          ) : (selectedTurn.mode === 'upscale' ||
              selectedTurn.mode === 'mask' ||
              selectedTurn.mode === 'perception') &&
            selectedTurn.sourceImageDataUrl &&
            firstMedia ? (
            <div className="flex flex-col gap-3">
              <CompareSlider
                beforeUrl={selectedTurn.sourceImageDataUrl}
                afterUrl={mediaToDataUrl(firstMedia)}
                beforeLabel="Original"
                afterLabel={
                  selectedTurn.mode === 'upscale'
                    ? `Upscale ${imageSize}`
                    : selectedTurn.mode === 'perception'
                      ? 'Carte Perception'
                      : 'Édition Masquée'
                }
                bgClass={bgClass}
                allowOverlayMode={selectedTurn.mode === 'perception'}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-mono text-xs text-zinc-400">
                  {firstMedia.mimeType} · {formatMediaSize(firstMedia)}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      downloadDataUrl(
                        mediaToDataUrl(firstMedia),
                        `${slugifyFilename(selectedTurn.title, `nano-banana-3-${selectedTurn.mode}`)}.${firstMedia.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
                      )
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300"
                  >
                    <Download className="h-3.5 w-3.5" /> Télécharger
                  </button>
                </div>
              </div>
            </div>
          ) : (
            firstMedia && (
              <div className="flex flex-col gap-3">
                <div
                  className={`flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl border border-white/10 p-4 ${bgClass}`}
                >
                  <img
                    src={mediaToDataUrl(firstMedia)}
                    alt={selectedTurn.prompt}
                    className="max-h-[560px] max-w-full rounded-lg object-contain shadow-2xl"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs text-zinc-400">
                    {firstMedia.mimeType} · {formatMediaSize(firstMedia)}
                  </span>

                  {/* One-click Cross-Mode Pipelines */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendMediaToMode(firstMedia, 'layers')}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-sky-500/20 hover:text-sky-200"
                    >
                      <Layers className="h-3.5 w-3.5" /> Décomposer
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMediaToMode(firstMedia, 'mask')}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Paintbrush className="h-3.5 w-3.5" /> Masquer
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMediaToMode(firstMedia, 'upscale')}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-cyan-500/20 hover:text-cyan-200"
                    >
                      <Maximize2 className="h-3.5 w-3.5" /> Upscale 8K
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMediaToMode(firstMedia, 'perception')}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-orange-500/20 hover:text-orange-200"
                    >
                      <ScanEye className="h-3.5 w-3.5" /> Depth/Normals
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMediaToMode(firstMedia, 'studio')}
                      className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-amber-400/20 hover:text-amber-200"
                    >
                      <Plus className="h-3.5 w-3.5" /> Référence
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          mediaToDataUrl(firstMedia),
                          `${slugifyFilename(selectedTurn.title, `nano-banana-3-${selectedTurn.id}`)}.${firstMedia.mimeType === 'image/jpeg' ? 'jpg' : 'png'}`,
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300"
                    >
                      <Download className="h-3.5 w-3.5" /> Télécharger
                    </button>
                  </div>
                </div>
              </div>
            )
          )}
        </div>

        {/* Model Text Notes, Thought Summaries & Search Grounding */}
        {(selectedTurn.texts.length > 0 ||
          selectedTurn.thoughts.length > 0 ||
          selectedTurn.grounding.queries.length > 0 ||
          selectedTurn.grounding.results.length > 0) && (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {selectedTurn.texts.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-[#12141B] p-3.5">
                <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Réponse textuelle du modèle
                </div>
                <div className="space-y-1.5 text-xs leading-relaxed text-zinc-200">
                  {selectedTurn.texts.map((t, i) => (
                    <p key={i} className="whitespace-pre-wrap">
                      {t}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {selectedTurn.thoughts.length > 0 && (
              <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-3.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <Brain className="h-3.5 w-3.5" /> Raisonnement spatial (Thinking)
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs leading-relaxed text-amber-100/80">
                  {selectedTurn.thoughts.map((t, i) => (
                    <p key={i} className="whitespace-pre-wrap">
                      {t}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {(selectedTurn.grounding.queries.length > 0 ||
              selectedTurn.grounding.results.length > 0) && (
              <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3.5 lg:col-span-2">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  <Globe className="h-3.5 w-3.5" /> Google Search & Image Grounding
                </div>
                {selectedTurn.grounding.queries.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {selectedTurn.grounding.queries.map((q, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] text-emerald-200"
                      >
                        <Search className="h-3 w-3" /> {q}
                      </span>
                    ))}
                  </div>
                )}
                {selectedTurn.grounding.results.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {selectedTurn.grounding.results.map((r, i) => (
                      <a
                        key={i}
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#12141B] px-2.5 py-1 text-xs text-zinc-200 hover:border-emerald-400/40"
                      >
                        {r.title || r.url} <ExternalLink className="h-3 w-3 text-emerald-400" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0C0F] text-[#F1F3F5]">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0D0F14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-lg shadow-lg shadow-amber-500/20">
              🍌
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white">
                  Nano Banana 3 Studio
                </h1>
                <span className="rounded-md bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-300 ring-1 ring-amber-400/30">
                  v1beta/interactions
                </span>
              </div>
              <p className="text-[11px] text-zinc-400">
                Explorer complet de l’API <code className="text-zinc-300">{modelId}</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* API Key Input */}
            <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141720] px-2.5 py-1.5">
              <KeyRound
                className={`h-3.5 w-3.5 ${
                  apiKey || hasServerKey ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  hasServerKey
                    ? 'Clé serveur .env active (override optionnel)'
                    : 'Collez votre GEMINI_API_KEY...'
                }
                className="w-52 bg-transparent font-mono text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none sm:w-64"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((v) => !v)}
                className="text-zinc-500 hover:text-zinc-200"
                title="Afficher / masquer la clé"
              >
                {showApiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
            >
              <Code2 className="h-3.5 w-3.5 text-amber-400" /> Inspecteur API
            </button>

            <button
              type="button"
              onClick={() => setShowHistoryDrawer((v) => !v)}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                showHistoryDrawer
                  ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              <History className="h-3.5 w-3.5" /> Galerie ({history.length})
            </button>

            <div
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#141720] px-2.5 py-1.5 text-[11px]"
              title="Statut du serveur local Express"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  serverOnline ? 'bg-emerald-400' : serverOnline === false ? 'bg-rose-500' : 'bg-zinc-500'
                }`}
              />
              <span className="text-zinc-400">
                {serverOnline ? 'API Ready' : serverOnline === false ? 'Hors ligne' : '…'}
              </span>
            </div>
          </div>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="border-t border-white/5 bg-[#0B0C10]">
          <div className="mx-auto flex max-w-[1680px] gap-1 overflow-x-auto px-4 py-2">
            {STUDIO_MODES.map((m) => {
              const active = m.id === mode;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => switchMode(m.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition ${
                    active
                      ? 'bg-[#181B24] text-white ring-1 ring-amber-400/40 shadow-sm'
                      : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                >
                  <span className={active ? m.accent : 'text-zinc-500'}>{MODE_ICONS[m.id]}</span>
                  <span>{m.shortLabel}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                      active ? 'bg-white/10 text-zinc-200' : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    {m.badge}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main 3-Column Studio Workspace */}
      <main className="mx-auto grid w-full max-w-[1680px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[390px_1fr] xl:grid-cols-[410px_1fr_auto]">
        {/* LEFT SIDEBAR: Controls & API Parameters */}
        <section className="flex flex-col gap-3.5">
          {/* Prompt Card */}
          <div className="rounded-2xl border border-white/10 bg-[#111319] p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {mode === 'upscale' ? 'Mode Upscale Direct' : 'Prompt & Instructions'}
              </span>
              {chainedInteractionId && mode !== 'svg' && mode !== 'upscale' && (
                <button
                  type="button"
                  onClick={() => setChainedInteractionId(null)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 font-mono text-[10px] text-amber-300 hover:bg-amber-400/25"
                  title="Cliquez pour démarrer une nouvelle session indépendante"
                >
                  <Link2 className="h-3 w-3" /> Multi-tour actif ×
                </button>
              )}
            </div>

            {mode === 'upscale' ? (
              <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-3 text-xs leading-relaxed text-cyan-200/90">
                Le mode <code className="font-mono text-cyan-300">image_config.task = &quot;upscale&quot;</code>{' '}
                suréchantillonne votre image vers <strong>2K, 4K ou 8K</strong> sans prompt ni
                modification du contenu original.
              </div>
            ) : (
              <>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleRun();
                    }
                  }}
                  placeholder="Décrivez votre image, vos modifications, vos codes couleurs #HEX, votre police..."
                  className="w-full resize-y rounded-xl border border-white/10 bg-[#0B0D12] p-3 text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 focus:border-amber-400/60 focus:outline-none"
                />

                {/* Presets */}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {MODE_PRESETS[mode].map((preset) => (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => setPrompt(preset.prompt)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-200"
                    >
                      {preset.title}
                    </button>
                  ))}
                </div>

                {/* Hex Color & Font Quick-Injectors (Studio / SVG / Transparent) */}
                {(mode === 'studio' || mode === 'svg' || mode === 'transparent') && (
                  <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1 text-[11px] text-zinc-400">
                        <Palette className="h-3 w-3 text-amber-400" /> Couleur Hex exacte
                      </span>
                      <div className="flex items-center gap-1">
                        {COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => appendToPrompt(hex)}
                            style={{ backgroundColor: hex }}
                            title={`Insérer ${hex}`}
                            className="h-4 w-4 rounded-full border border-white/25 transition hover:scale-110"
                          />
                        ))}
                        <input
                          type="color"
                          value={selectedHex}
                          onChange={(e) => setSelectedHex(e.target.value.toUpperCase())}
                          className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent"
                        />
                        <button
                          type="button"
                          onClick={() => appendToPrompt(selectedHex)}
                          className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 hover:bg-white/20"
                        >
                          +{selectedHex}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <Type className="h-3 w-3 shrink-0 text-amber-400" />
                      {FONT_SUGGESTIONS.map((font) => (
                        <button
                          key={font}
                          type="button"
                          onClick={() => appendToPrompt(`police "${font}"`)}
                          className="shrink-0 rounded border border-white/10 bg-[#0D0F14] px-2 py-0.5 text-[10px] text-zinc-300 hover:border-amber-400/40"
                        >
                          {font}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Primary Generate Button */}
            <button
              type="button"
              disabled={isLoading}
              onClick={handleRun}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 px-4 py-2.5 text-xs font-bold text-black shadow-lg shadow-amber-500/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Traitement en cours…
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  {mode === 'upscale'
                    ? `Upscaler vers ${imageSize}`
                    : mode === 'svg'
                      ? 'Générer SVG Multicouche'
                      : mode === 'layers'
                        ? 'Décomposer en Calques'
                        : mode === 'mask'
                          ? 'Appliquer l’Édition Masquée'
                          : mode === 'perception'
                            ? 'Générer la Carte Dense'
                            : chainedInteractionId
                              ? 'Envoyer le Tour Suivant'
                              : 'Générer avec Nano Banana 3'}
                </>
              )}
            </button>

            {errorMsg && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <pre className="whitespace-pre-wrap font-sans leading-relaxed">{errorMsg}</pre>
              </div>
            )}
          </div>

          {/* Input / Reference Images Card (up to 14!) */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDrop}
            className="rounded-2xl border border-white/10 bg-[#111319] p-4"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <ImageIcon className="h-3.5 w-3.5 text-amber-400" />
                {mode === 'mask' || mode === 'upscale' || mode === 'perception'
                  ? 'Image Source'
                  : `Images de Référence (${referenceImages.length}/14)`}
              </span>
              {referenceImages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setReferenceImages([]);
                    setMaskBase64(null);
                  }}
                  className="text-[11px] text-zinc-500 hover:text-rose-400"
                >
                  Tout vider
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple={mode === 'studio' || mode === 'transparent' || mode === 'layers' || mode === 'svg'}
              onChange={(e) => handleFileUpload(e.target.files)}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#0D0F14] px-3 py-3 text-xs text-zinc-300 transition hover:border-amber-400/50 hover:text-amber-200"
            >
              <Upload className="h-4 w-4" />
              Importer ou glisser-déposer (PNG, JPG, WebP)
            </button>

            {referenceImages.length > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-2">
                {referenceImages.map((img, idx) => (
                  <div
                    key={img.id}
                    title={`${img.name}${img.width && img.height ? ` (${img.width}×${img.height})` : ''} · ${formatBytesFromBase64(img.data)}${img.wasOptimized ? ' · Optimisée 4K max' : ''}`}
                    className="group relative aspect-square overflow-hidden rounded-lg border border-white/10 bg-[#0B0C10]"
                  >
                    <img
                      src={`data:${img.mimeType};base64,${img.data}`}
                      alt={img.name}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1 font-mono text-[9px] text-zinc-200">
                      #{idx + 1} · {formatBytesFromBase64(img.data)}
                    </span>
                    {img.wasOptimized && (
                      <span
                        className="absolute left-1 top-1 rounded bg-emerald-500/85 px-1 font-mono text-[8px] font-semibold text-black"
                        title="Image 8K/lourde optimisée en 4K max pour éviter les timeouts"
                      >
                        4K
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setReferenceImages((prev) => prev.filter((x) => x.id !== img.id));
                        if (idx === 0) setMaskBase64(null);
                      }}
                      className="absolute right-1 top-1 rounded bg-black/75 p-0.5 text-zinc-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* API Parameters Card */}
          <div className="rounded-2xl border border-white/10 bg-[#111319] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Settings2 className="h-3.5 w-3.5 text-amber-400" /> Paramètres API
              </span>
              <button
                type="button"
                onClick={() => setShowAdvancedConfig((v) => !v)}
                className="text-[11px] text-amber-300 hover:underline"
              >
                {showAdvancedConfig ? 'Masquer avancés' : 'Options avancées'}
              </button>
            </div>

            <div className="space-y-3">
              {/* Resolution */}
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
                  Résolution (<code className="text-zinc-300">image_size</code>)
                </label>
                <div className="grid grid-cols-5 gap-1">
                  {(['512', '1K', '2K', '4K', '8K'] as ImageSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        setImageSize(sz);
                        setCustomDimensions('');
                      }}
                      className={`rounded-lg py-1.5 font-mono text-xs font-medium transition ${
                        imageSize === sz && !customDimensions
                          ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                          : 'border border-white/10 bg-[#0D0F14] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Aspect Ratio (hidden in upscale) */}
              {mode !== 'upscale' && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label className="text-[11px] font-medium text-zinc-400">
                      Ratio (<code className="text-zinc-300">aspect_ratio</code> — incl. 1:4, 4:1, 1:8, 8:1)
                    </label>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {ASPECT_RATIOS.map((ar) => (
                      <button
                        key={ar}
                        type="button"
                        onClick={() => {
                          setAspectRatio(ar);
                          setCustomDimensions('');
                        }}
                        className={`rounded-lg py-1 font-mono text-[11px] transition ${
                          aspectRatio === ar && !customDimensions
                            ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                            : 'border border-white/10 bg-[#0D0F14] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {ar}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Background & MIME */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                    Arrière-plan (<code className="text-zinc-300">background</code>)
                  </label>
                  <select
                    value={mode === 'transparent' ? 'transparent' : background}
                    disabled={mode === 'transparent'}
                    onChange={(e) => {
                      const val = e.target.value as BackgroundMode;
                      setBackground(val);
                      if (val === 'transparent') setMimeType('image/png');
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none disabled:opacity-60"
                  >
                    <option value="auto">auto</option>
                    <option value="transparent">transparent (RGBA)</option>
                    <option value="opaque">opaque</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                    Format (<code className="text-zinc-300">mime_type</code>)
                  </label>
                  <select
                    value={background === 'transparent' || mode === 'perception' ? 'image/png' : mimeType}
                    disabled={background === 'transparent' || mode === 'perception'}
                    onChange={(e) => setMimeType(e.target.value as OutputMimeType)}
                    className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none disabled:opacity-60"
                  >
                    <option value="image/png">image/png (sans perte)</option>
                    <option value="image/jpeg">image/jpeg</option>
                  </select>
                </div>
              </div>

              {/* Thinking Level */}
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-zinc-400">
                  Niveau de réflexion (<code className="text-zinc-300">thinking_level</code>)
                </label>
                <div className="grid grid-cols-4 gap-1">
                  {(['minimal', 'low', 'medium', 'high'] as ThinkingLevel[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setThinkingLevel(lvl)}
                      className={`rounded-lg py-1.5 text-xs capitalize transition ${
                        thinkingLevel === lvl
                          ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                          : 'border border-white/10 bg-[#0D0F14] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Google Search & Image Search Grounding */}
              <div className="rounded-xl border border-white/10 bg-[#0D0F14] p-2.5">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                  <Globe className="h-3.5 w-3.5 text-emerald-400" /> Grounding Temps Réel (
                  <code className="text-zinc-400">tools: google_search</code>)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/5 bg-[#141720] px-2.5 py-1.5 text-xs text-zinc-200">
                    <input
                      type="checkbox"
                      checked={webSearch}
                      onChange={(e) => setWebSearch(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>Web Search</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/5 bg-[#141720] px-2.5 py-1.5 text-xs text-zinc-200">
                    <input
                      type="checkbox"
                      checked={imageSearch}
                      onChange={(e) => setImageSearch(e.target.checked)}
                      className="accent-emerald-400"
                    />
                    <span>Image Search</span>
                  </label>
                </div>
              </div>

              {/* Advanced Options */}
              {showAdvancedConfig && (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Dimensions exactes (WxH)
                      </label>
                      <input
                        type="text"
                        value={customDimensions}
                        onChange={(e) => setCustomDimensions(e.target.value)}
                        placeholder="ex: 1280x720"
                        className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-amber-400/50 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-zinc-400">
                        Seed (reproductibilité)
                      </label>
                      <input
                        type="number"
                        value={seedInput}
                        onChange={(e) => setSeedInput(e.target.value)}
                        placeholder="Aléatoire"
                        className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 font-mono text-xs text-zinc-100 placeholder-zinc-600 focus:border-amber-400/50 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      Model ID (<code>model</code>)
                    </label>
                    <input
                      type="text"
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#0D0F14] px-2.5 py-1.5 font-mono text-xs text-zinc-200"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-zinc-400">
                      <code>system_instruction</code> (optionnel)
                    </label>
                    <textarea
                      rows={2}
                      value={systemInstruction}
                      onChange={(e) => setSystemInstruction(e.target.value)}
                      placeholder="Directives artistiques ou techniques persistantes…"
                      className="w-full rounded-lg border border-white/10 bg-[#0D0F14] p-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap gap-3 text-xs text-zinc-300">
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeTextOutput}
                        onChange={(e) => setIncludeTextOutput(e.target.checked)}
                        className="accent-amber-400"
                      />
                      Sortie Texte + Image
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeThoughtSummary}
                        onChange={(e) => setIncludeThoughtSummary(e.target.checked)}
                        className="accent-amber-400"
                      />
                      Résumés Thinking
                    </label>
                    <label
                      className="flex cursor-pointer items-center gap-1.5"
                      title="Utilise background: true + polling interactions.get() pour éviter les timeouts 504 (bascule auto en synchrone si non supporté)"
                    >
                      <input
                        type="checkbox"
                        checked={backgroundExecution}
                        onChange={(e) => setBackgroundExecution(e.target.checked)}
                        className="accent-emerald-400"
                      />
                      Mode asynchrone (anti-504)
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* CENTER CANVAS: Interactive Result Workspace */}
        <section className="min-w-0">{renderOutputArea()}</section>

        {/* RIGHT DRAWER: Session Gallery & Multi-turn Timeline */}
        {showHistoryDrawer && (
          <aside className="flex w-full flex-col gap-3 rounded-2xl border border-white/10 bg-[#111319] p-3.5 xl:w-[270px]">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <History className="h-3.5 w-3.5 text-amber-400" /> Galerie ({history.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenOutputsFolder}
                  title="Ouvrir le dossier local outputs/"
                  className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-amber-400/40 hover:text-amber-200"
                >
                  <FolderOpen className="h-3 w-3 text-amber-400" /> outputs/
                </button>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllHistory}
                    className="text-[11px] text-zinc-500 hover:text-rose-400"
                    title="Vider tout le dossier outputs/"
                  >
                    Tout vider
                  </button>
                )}
              </div>
            </div>

            {history.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                Vos générations, calques, SVG et cartes apparaîtront ici avec leur{' '}
                <code className="mt-1 text-zinc-400">interaction.id</code> pour le chaînage
                multi-tours.
              </div>
            ) : (
              <div className="flex max-h-[75vh] flex-col gap-2 overflow-y-auto pr-1">
                {history.map((turn) => {
                  const isSelected = selectedTurn?.id === turn.id;
                  const thumb = turn.media[0];
                  return (
                    <button
                      key={turn.id}
                      type="button"
                      onClick={() => handleSelectHistoryTurn(turn)}
                      title="Cliquer pour afficher et recharger tous les paramètres et références dans le Studio"
                      className={`group flex flex-col gap-2 rounded-xl border p-2 text-left transition ${
                        isSelected
                          ? 'border-amber-400/50 bg-[#191D28]'
                          : 'border-white/5 bg-[#0D0F14] hover:border-white/15'
                      }`}
                    >
                      {thumb && (
                        <div className="checkerboard-dark relative h-28 w-full overflow-hidden rounded-lg">
                          <img
                            src={mediaToDataUrl(thumb)}
                            alt=""
                            className="h-full w-full object-contain"
                          />
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] uppercase text-amber-300">
                            {turn.mode}
                            {turn.media.length > 1 ? ` · ${turn.media.length}` : ''}
                          </span>
                          {turn.previousInteractionId && (
                            <span
                              className="absolute right-7 top-1.5 rounded bg-amber-400/90 p-0.5 text-black"
                              title="Tour chaîné (multi-tours)"
                            >
                              <Link2 className="h-2.5 w-2.5" />
                            </span>
                          )}
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => handleDeleteTurn(e, turn.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleDeleteTurn(e as unknown as React.MouseEvent, turn.id);
                            }}
                            title="Supprimer cette génération du disque"
                            className="absolute right-1.5 top-1.5 rounded bg-black/80 p-1 text-zinc-400 opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </span>
                        </div>
                      )}
                      {turn.title && (
                        <div className="truncate text-xs font-semibold text-amber-200">
                          {turn.title}
                        </div>
                      )}
                      <div className="line-clamp-2 text-[11px] leading-snug text-zinc-300">
                        {turn.prompt || 'Requête sans texte'}
                      </div>
                      <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                        <span>{(turn.durationMs / 1000).toFixed(1)}s</span>
                        <span className="flex items-center gap-0.5 text-amber-400/80 opacity-0 transition group-hover:opacity-100">
                          Charger <ArrowRight className="h-2.5 w-2.5" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        )}
      </main>

      {/* API Inspector Modal */}
      {inspectorOpen && (
        <ApiInspectorModal
          turn={selectedTurn}
          livePayload={livePreviewPayload}
          onClose={() => setInspectorOpen(false)}
        />
      )}
    </div>
  );
}
