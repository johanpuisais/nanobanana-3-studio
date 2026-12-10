export type StudioMode =
  | 'studio'
  | 'transparent'
  | 'layers'
  | 'svg'
  | 'mask'
  | 'upscale'
  | 'perception';

export type AspectRatio =
  | 'auto'
  | '1:1'
  | '16:9'
  | '9:16'
  | '4:3'
  | '3:4'
  | '3:2'
  | '2:3'
  | '4:5'
  | '5:4'
  | '21:9'
  | '1:4'
  | '4:1'
  | '1:8'
  | '8:1';

export type ImageSize = '512' | '1K' | '2K' | '4K' | '8K';
export type OutputMimeType = 'image/png' | 'image/jpeg';
export type BackgroundMode = 'auto' | 'opaque' | 'transparent';
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type PersonGeneration = '' | 'allow_all' | 'allow_adult' | 'allow_none';
export type ProminentPeople = '' | 'allow' | 'block';
export type ImageTask = '' | 'upscale' | 'svg_layering';

export interface InputImagePayload {
  id: string;
  name: string;
  data: string; // raw base64 without data: prefix
  mimeType: string;
  referenceType?: 'base_image' | 'mask';
  width?: number;
  height?: number;
  wasOptimized?: boolean;
}

export interface StudioRequestPayload {
  mode: StudioMode;
  model?: string;
  prompt: string;
  systemInstruction?: string;
  images?: InputImagePayload[];
  previousInteractionId?: string;
  aspectRatio?: AspectRatio;
  customDimensions?: string; // e.g. "1280x720"
  imageSize?: ImageSize;
  mimeType?: OutputMimeType;
  background?: BackgroundMode;
  includeTextOutput?: boolean;
  thinkingLevel?: ThinkingLevel;
  includeThoughtSummary?: boolean;
  seed?: number | null;
  task?: ImageTask;
  personGeneration?: PersonGeneration;
  prominentPeople?: ProminentPeople;
  webSearch?: boolean;
  imageSearch?: boolean;
  store?: boolean;
  backgroundExecution?: boolean; // Run via background: true + polling (with automatic sync fallback)
}

export interface GeneratedMediaItem {
  id: string;
  data?: string; // base64 (optional when loaded from disk via url)
  url?: string; // served path like /outputs/<folder>/<filename>
  filename?: string;
  sizeBytes?: number;
  mimeType: string;
  isSvg: boolean;
  svgText?: string;
  label?: string;
  annotations?: unknown[];
}

export interface SearchGroundingInfo {
  queries: string[];
  results: Array<{
    title?: string;
    url?: string;
    snippet?: string;
  }>;
}

export interface SavedSourceMediaItem {
  filename: string;
  url: string;
  name: string;
  mimeType: string;
  referenceType?: 'base_image' | 'mask';
}

export interface StudioResponsePayload {
  turnId: string;
  savedFolder?: string;
  title?: string;
  interactionId: string;
  status: string;
  model: string;
  created?: string;
  timestamp: number;
  durationMs: number;
  executedInBackground?: boolean;
  mode: StudioMode;
  prompt: string;
  previousInteractionId?: string;
  sourceImageUrl?: string;
  sourceImages?: SavedSourceMediaItem[];
  media: GeneratedMediaItem[];
  texts: string[];
  thoughts: string[];
  grounding: SearchGroundingInfo;
  usage?: Record<string, unknown>;
  requestPayload: Record<string, unknown>;
  rawResponsePreview: Record<string, unknown>;
}
