import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Grid2x2,
  Layers,
  Loader2,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  Move,
  Package,
  Pencil,
  RotateCcw,
  RotateCw,
  Save,
  Target,
  Unlock,
} from 'lucide-react';
import type { GeneratedMediaItem, StudioResponsePayload } from '../../shared/types';
import {
  downloadDataUrl,
  formatMediaSize,
  mediaToDataUrl,
  slugifyFilename,
} from '../utils/studio';

type CanvasBgKey = 'checker-dark' | 'checker-light' | 'black' | 'white';

const FULLSCREEN_BG_OPTIONS: ReadonlyArray<{ key: CanvasBgKey; label: string; cls: string }> = [
  { key: 'checker-dark', label: 'Damier sombre', cls: 'checkerboard-dark' },
  { key: 'checker-light', label: 'Damier clair', cls: 'checkerboard-light' },
  { key: 'black', label: 'Noir', cls: 'bg-black' },
  { key: 'white', label: 'Blanc', cls: 'bg-white' },
];

type LayerBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'soft-light'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

interface BlendModeOption {
  value: LayerBlendMode;
  css: React.CSSProperties['mixBlendMode'];
  label: string;
  shortLabel: string;
}

const LAYER_BLEND_MODES: BlendModeOption[] = [
  { value: 'source-over', css: 'normal', label: 'Normal', shortLabel: 'Normal' },
  { value: 'multiply', css: 'multiply', label: 'Produit (Multiply)', shortLabel: 'Produit' },
  { value: 'screen', css: 'screen', label: 'Superposition (Screen)', shortLabel: 'Superp.' },
  { value: 'overlay', css: 'overlay', label: 'Incrustation (Overlay)', shortLabel: 'Incrust.' },
  { value: 'darken', css: 'darken', label: 'Obscurcir (Darken)', shortLabel: 'Obscurcir' },
  { value: 'lighten', css: 'lighten', label: 'Éclaircir (Lighten)', shortLabel: 'Éclaircir' },
  { value: 'color-dodge', css: 'color-dodge', label: 'Densité couleur - (Dodge)', shortLabel: 'Dodge' },
  { value: 'color-burn', css: 'color-burn', label: 'Densité couleur + (Burn)', shortLabel: 'Burn' },
  { value: 'soft-light', css: 'soft-light', label: 'Lumière tamisée (Soft)', shortLabel: 'Tamisée' },
  { value: 'hard-light', css: 'hard-light', label: 'Lumière crue (Hard)', shortLabel: 'Crue' },
  { value: 'difference', css: 'difference', label: 'Différence', shortLabel: 'Diff.' },
  { value: 'exclusion', css: 'exclusion', label: 'Exclusion', shortLabel: 'Excl.' },
  { value: 'hue', css: 'hue', label: 'Teinte (Hue)', shortLabel: 'Teinte' },
  { value: 'saturation', css: 'saturation', label: 'Saturation', shortLabel: 'Satur.' },
  { value: 'color', css: 'color', label: 'Couleur', shortLabel: 'Couleur' },
  { value: 'luminosity', css: 'luminosity', label: 'Luminosité', shortLabel: 'Lumin.' },
];

const BLEND_MODE_MAP = new Map<LayerBlendMode, BlendModeOption>(
  LAYER_BLEND_MODES.map((m) => [m.value, m]),
);

const SNAP_THRESHOLD_PX = 7;
const ROTATION_SNAP_DEG = 4;
const CARDINAL_ANGLES = [-180, -135, -90, -45, 0, 45, 90, 135, 180];

interface LayerBBox {
  x: number; // normalized [0..1]
  y: number;
  w: number;
  h: number;
}

interface LayerAlphaMask {
  width: number;
  height: number;
  alpha: Uint8Array;
}

interface LayerTransform {
  dx: number; // normalized canvas width delta
  dy: number; // normalized canvas height delta
  scale: number; // 0.05 .. 4
  rotation: number; // degrees -180 .. 180
  flipX: boolean;
  flipY: boolean;
}

interface LayerState {
  item: GeneratedMediaItem;
  visible: boolean;
  opacity: number;
  blendMode: LayerBlendMode;
  locked: boolean;
  transform: LayerTransform;
  bbox: LayerBBox;
  mask?: LayerAlphaMask;
}

interface SnapGuides {
  vertical: number[];
  horizontal: number[];
}

interface LayerCompositorProps {
  items: GeneratedMediaItem[];
  bgClass: string;
  canvasBg?: CanvasBgKey;
  onCanvasBgChange?: (bg: CanvasBgKey) => void;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  sourceTurnId?: string;
  sourcePrompt?: string;
  onCompositeSaved?: (savedTurn: StudioResponsePayload) => void;
}

const DEFAULT_TRANSFORM: LayerTransform = {
  dx: 0,
  dy: 0,
  scale: 1,
  rotation: 0,
  flipX: false,
  flipY: false,
};

const FULL_BBOX: LayerBBox = { x: 0, y: 0, w: 1, h: 1 };

function isTransformModified(t: LayerTransform): boolean {
  return (
    Math.abs(t.dx) > 0.0001 ||
    Math.abs(t.dy) > 0.0001 ||
    Math.abs(t.scale - 1) > 0.001 ||
    Math.abs(t.rotation) > 0.05 ||
    t.flipX ||
    t.flipY
  );
}

function isLayerEdited(layer: LayerState): boolean {
  return (
    isTransformModified(layer.transform) ||
    layer.blendMode !== 'source-over' ||
    layer.opacity !== 100
  );
}

function normalizeAngle(deg: number): number {
  let a = (((deg + 180) % 360) + 360) % 360 - 180;
  if (a === -180) a = 180;
  return Math.round(a * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function computeVisualAABB(
  bbox: LayerBBox,
  transform: LayerTransform,
  W: number,
  H: number,
): { left: number; cx: number; right: number; top: number; cy: number; bottom: number } {
  const cx = bbox.x + bbox.w / 2 + transform.dx;
  const cy = bbox.y + bbox.h / 2 + transform.dy;
  const bwPx = bbox.w * transform.scale * W;
  const bhPx = bbox.h * transform.scale * H;
  const rad = (transform.rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const halfW = (bwPx * cos + bhPx * sin) / (2 * Math.max(1, W));
  const halfH = (bwPx * sin + bhPx * cos) / (2 * Math.max(1, H));
  return {
    left: cx - halfW,
    cx,
    right: cx + halfW,
    top: cy - halfH,
    cy,
    bottom: cy + halfH,
  };
}

async function analyzeLayerImage(
  src: string,
): Promise<{ width: number; height: number; bbox: LayerBBox; mask?: LayerAlphaMask }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const natW = img.naturalWidth || 1024;
      const natH = img.naturalHeight || 1024;
      try {
        const maxSide = 320;
        const ratio = Math.min(1, maxSide / Math.max(natW, natH));
        const mw = Math.max(1, Math.round(natW * ratio));
        const mh = Math.max(1, Math.round(natH * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = mw;
        canvas.height = mh;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({ width: natW, height: natH, bbox: FULL_BBOX });
          return;
        }
        ctx.drawImage(img, 0, 0, mw, mh);
        const { data } = ctx.getImageData(0, 0, mw, mh);
        const alpha = new Uint8Array(mw * mh);

        let minX = mw;
        let minY = mh;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < mh; y++) {
          for (let x = 0; x < mw; x++) {
            const idx = y * mw + x;
            const a = data[idx * 4 + 3];
            alpha[idx] = a;
            if (a > 12) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        let bbox: LayerBBox = FULL_BBOX;
        if (maxX >= minX && maxY >= minY) {
          const padX = 1 / mw;
          const padY = 1 / mh;
          const bx = Math.max(0, minX / mw - padX);
          const by = Math.max(0, minY / mh - padY);
          const bx2 = Math.min(1, (maxX + 1) / mw + padX);
          const by2 = Math.min(1, (maxY + 1) / mh + padY);
          bbox = {
            x: bx,
            y: by,
            w: Math.max(0.03, bx2 - bx),
            h: Math.max(0.03, by2 - by),
          };
        }

        resolve({
          width: natW,
          height: natH,
          bbox,
          mask: { width: mw, height: mh, alpha },
        });
      } catch {
        resolve({ width: natW, height: natH, bbox: FULL_BBOX });
      }
    };
    img.onerror = () => resolve({ width: 1024, height: 1024, bbox: FULL_BBOX });
    img.src = src;
  });
}

type DragSession =
  | {
      kind: 'move';
      layerId: string;
      startClientX: number;
      startClientY: number;
      startDx: number;
      startDy: number;
      stageWidth: number;
      stageHeight: number;
      layerBBox: LayerBBox;
      layerTransform: LayerTransform;
      snapTargetsX: number[];
      snapTargetsY: number[];
    }
  | {
      kind: 'scale';
      layerId: string;
      centerClientX: number;
      centerClientY: number;
      startDist: number;
      startScale: number;
    }
  | {
      kind: 'rotate';
      layerId: string;
      centerClientX: number;
      centerClientY: number;
      startAngle: number;
      startRotation: number;
    };

export const LayerCompositor: React.FC<LayerCompositorProps> = ({
  items,
  bgClass,
  canvasBg,
  onCanvasBgChange,
  projectName,
  onProjectNameChange,
  sourceTurnId,
  sourcePrompt,
  onCompositeSaved,
}) => {
  const [layers, setLayers] = useState<LayerState[]>([]);
  const [baseSize, setBaseSize] = useState<{ w: number; h: number }>({ w: 16, h: 9 });
  const [soloId, setSoloId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'edit' | 'composite' | 'grid'>('edit');
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [activeGuides, setActiveGuides] = useState<SnapGuides>({ vertical: [], horizontal: [] });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [fsNameDraft, setFsNameDraft] = useState(projectName || '');
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingPsd, setIsExportingPsd] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const snapEnabledRef = useRef(snapEnabled);
  const baseSizeRef = useRef(baseSize);

  useEffect(() => {
    setFsNameDraft(projectName || '');
  }, [projectName]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportMenuOpen]);

  useEffect(() => {
    snapEnabledRef.current = snapEnabled;
  }, [snapEnabled]);

  useEffect(() => {
    baseSizeRef.current = baseSize;
  }, [baseSize]);

  // Lock page scroll and listen for Escape when fullscreen editor is active
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onEsc);
    };
  }, [isFullscreen]);

  // Initialize layers & analyze tight alpha bounding boxes
  useEffect(() => {
    let cancelled = false;
    const initial: LayerState[] = items.map((item, idx) => ({
      item,
      visible: true,
      opacity: 100,
      blendMode: 'source-over',
      locked: idx === 0 && items.length > 1, // Lock background layer by default (easily unlockable)
      transform: { ...DEFAULT_TRANSFORM },
      bbox: FULL_BBOX,
    }));
    setLayers(initial);
    setSoloId(null);
    setSelectedLayerId(items.length > 1 ? items[1].id : items[0]?.id || null);
    setActiveGuides({ vertical: [], horizontal: [] });
    setSaveFeedback(null);
    setSaveError(null);

    Promise.all(items.map((item) => analyzeLayerImage(mediaToDataUrl(item)))).then((results) => {
      if (cancelled) return;
      if (results[0]) {
        setBaseSize({ w: results[0].width, h: results[0].height });
      }
      setLayers((prev) =>
        prev.map((layer, idx) => {
          const info = results[idx];
          if (!info) return layer;
          return {
            ...layer,
            bbox: info.bbox,
            mask: info.mask,
          };
        }),
      );
    });

    return () => {
      cancelled = true;
    };
  }, [items]);

  const selectedLayer = useMemo(
    () => layers.find((l) => l.item.id === selectedLayerId) || null,
    [layers, selectedLayerId],
  );

  const hasAnyEdits = useMemo(() => layers.some(isLayerEdited), [layers]);

  const updateLayerTransform = useCallback(
    (id: string, patch: Partial<LayerTransform>) => {
      setLayers((prev) =>
        prev.map((l) =>
          l.item.id === id ? { ...l, transform: { ...l.transform, ...patch } } : l,
        ),
      );
    },
    [],
  );

  const updateLayerBlendMode = (id: string, blendMode: LayerBlendMode) => {
    setLayers((prev) => prev.map((l) => (l.item.id === id ? { ...l, blendMode } : l)));
  };

  const resetLayer = (id: string) => {
    setLayers((prev) =>
      prev.map((l) =>
        l.item.id === id
          ? {
              ...l,
              transform: { ...DEFAULT_TRANSFORM },
              blendMode: 'source-over',
              opacity: 100,
            }
          : l,
      ),
    );
  };

  const resetAllEdits = () => {
    setLayers((prev) =>
      prev.map((l) => ({
        ...l,
        transform: { ...DEFAULT_TRANSFORM },
        blendMode: 'source-over',
        opacity: 100,
      })),
    );
  };

  const moveLayerOrder = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= layers.length) return;
    setLayers((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const toggleVisible = (id: string) => {
    setSoloId(null);
    setLayers((prev) => prev.map((l) => (l.item.id === id ? { ...l, visible: !l.visible } : l)));
  };

  const toggleLocked = (id: string) => {
    setLayers((prev) => prev.map((l) => (l.item.id === id ? { ...l, locked: !l.locked } : l)));
  };

  const updateOpacity = (id: string, opacity: number) => {
    setLayers((prev) => prev.map((l) => (l.item.id === id ? { ...l, opacity } : l)));
  };

  // Keyboard arrow nudging for selected unlocked layer in edit mode
  useEffect(() => {
    if (viewMode !== 'edit' || !selectedLayerId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      const layer = layers.find((l) => l.item.id === selectedLayerId);
      if (!layer || layer.locked) return;

      e.preventDefault();
      const stepPx = e.shiftKey ? 10 : 1;
      const stepX = stepPx / Math.max(1, baseSize.w);
      const stepY = stepPx / Math.max(1, baseSize.h);
      const dxDelta = e.key === 'ArrowRight' ? stepX : e.key === 'ArrowLeft' ? -stepX : 0;
      const dyDelta = e.key === 'ArrowDown' ? stepY : e.key === 'ArrowUp' ? -stepY : 0;
      updateLayerTransform(layer.item.id, {
        dx: layer.transform.dx + dxDelta,
        dy: layer.transform.dy + dyDelta,
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, selectedLayerId, layers, baseSize, updateLayerTransform]);

  // Global pointer move / up listeners during interactive drag (with snapping & guide lines)
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;

      if (drag.kind === 'move') {
        let deltaX = (e.clientX - drag.startClientX) / Math.max(1, drag.stageWidth);
        let deltaY = (e.clientY - drag.startClientY) / Math.max(1, drag.stageHeight);
        if (e.shiftKey) {
          if (Math.abs(deltaX) > Math.abs(deltaY)) deltaY = 0;
          else deltaX = 0;
        }

        let nextDx = drag.startDx + deltaX;
        let nextDy = drag.startDy + deltaY;
        const vGuides: number[] = [];
        const hGuides: number[] = [];

        if (snapEnabledRef.current && !e.altKey) {
          const { w: W, h: H } = baseSizeRef.current;
          const threshX = SNAP_THRESHOLD_PX / Math.max(1, drag.stageWidth);
          const threshY = SNAP_THRESHOLD_PX / Math.max(1, drag.stageHeight);

          const candidateAabb = computeVisualAABB(
            drag.layerBBox,
            { ...drag.layerTransform, dx: nextDx, dy: nextDy },
            W,
            H,
          );

          const xAnchors = [candidateAabb.left, candidateAabb.cx, candidateAabb.right];
          let bestXDist = threshX;
          let bestXAdjust = 0;
          let snappedX = false;
          for (const anchor of xAnchors) {
            for (const target of drag.snapTargetsX) {
              const dist = Math.abs(target - anchor);
              if (dist <= bestXDist) {
                bestXDist = dist;
                bestXAdjust = target - anchor;
                snappedX = true;
              }
            }
          }
          if (snappedX) {
            nextDx += bestXAdjust;
            for (const anchor of xAnchors) {
              const shifted = anchor + bestXAdjust;
              for (const target of drag.snapTargetsX) {
                if (Math.abs(shifted - target) < 0.0015 && !vGuides.includes(target)) {
                  vGuides.push(target);
                }
              }
            }
          }

          const yAnchors = [candidateAabb.top, candidateAabb.cy, candidateAabb.bottom];
          let bestYDist = threshY;
          let bestYAdjust = 0;
          let snappedY = false;
          for (const anchor of yAnchors) {
            for (const target of drag.snapTargetsY) {
              const dist = Math.abs(target - anchor);
              if (dist <= bestYDist) {
                bestYDist = dist;
                bestYAdjust = target - anchor;
                snappedY = true;
              }
            }
          }
          if (snappedY) {
            nextDy += bestYAdjust;
            for (const anchor of yAnchors) {
              const shifted = anchor + bestYAdjust;
              for (const target of drag.snapTargetsY) {
                if (Math.abs(shifted - target) < 0.0015 && !hGuides.includes(target)) {
                  hGuides.push(target);
                }
              }
            }
          }
        }

        setActiveGuides({ vertical: vGuides, horizontal: hGuides });
        updateLayerTransform(drag.layerId, { dx: nextDx, dy: nextDy });
      } else if (drag.kind === 'scale') {
        const curDist = Math.hypot(
          e.clientX - drag.centerClientX,
          e.clientY - drag.centerClientY,
        );
        const ratio = curDist / Math.max(8, drag.startDist);
        let nextScale = clamp(Math.round(drag.startScale * ratio * 100) / 100, 0.05, 4);
        if (snapEnabledRef.current && !e.altKey && Math.abs(nextScale - 1) <= 0.03) {
          nextScale = 1; // Magnetic snap back to 100%
        }
        updateLayerTransform(drag.layerId, { scale: nextScale });
      } else if (drag.kind === 'rotate') {
        const curAngle = Math.atan2(
          e.clientY - drag.centerClientY,
          e.clientX - drag.centerClientX,
        );
        const deltaDeg = ((curAngle - drag.startAngle) * 180) / Math.PI;
        let nextRot = normalizeAngle(drag.startRotation + deltaDeg);
        if (e.shiftKey) {
          nextRot = normalizeAngle(Math.round(nextRot / 15) * 15);
        } else if (snapEnabledRef.current && !e.altKey) {
          for (const snapDeg of CARDINAL_ANGLES) {
            if (Math.abs(nextRot - snapDeg) <= ROTATION_SNAP_DEG) {
              nextRot = snapDeg === -180 ? 180 : snapDeg;
              break;
            }
          }
        }
        updateLayerTransform(drag.layerId, { rotation: nextRot });
      }
    };

    const onPointerUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        setActiveGuides({ vertical: [], horizontal: [] });
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [updateLayerTransform]);

  // Inverse-transform hit test to pick topmost opaque layer under pointer
  const hitTestLayerAt = (clientX: number, clientY: number): LayerState | null => {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const W = baseSize.w;
    const H = baseSize.h;

    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      const isShown = soloId ? layer.item.id === soloId : layer.visible;
      if (!isShown || layer.opacity <= 0) continue;

      const { bbox, transform, mask } = layer;
      const cx = bbox.x + bbox.w / 2;
      const cy = bbox.y + bbox.h / 2;

      const vx = (nx - (cx + transform.dx)) * W;
      const vy = (ny - (cy + transform.dy)) * H;
      const rad = (-transform.rotation * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rx = vx * cos - vy * sin;
      const ry = vx * sin + vy * cos;

      const sx = transform.flipX ? -transform.scale : transform.scale;
      const sy = transform.flipY ? -transform.scale : transform.scale;
      const srcX = (rx / sx + cx * W) / W;
      const srcY = (ry / sy + cy * H) / H;

      if (srcX < 0 || srcX > 1 || srcY < 0 || srcY > 1) continue;

      if (mask) {
        const mx = clamp(Math.floor(srcX * mask.width), 0, mask.width - 1);
        const my = clamp(Math.floor(srcY * mask.height), 0, mask.height - 1);
        if (mask.alpha[my * mask.width + mx] > 18) {
          return layer;
        }
      } else if (
        srcX >= bbox.x &&
        srcX <= bbox.x + bbox.w &&
        srcY >= bbox.y &&
        srcY <= bbox.y + bbox.h
      ) {
        return layer;
      }
    }

    return null;
  };

  const buildSnapTargets = (draggingLayerId: string): { x: number[]; y: number[] } => {
    const xSet = new Set<number>([0, 0.5, 1]);
    const ySet = new Set<number>([0, 0.5, 1]);
    const W = baseSize.w;
    const H = baseSize.h;

    for (const other of layers) {
      if (other.item.id === draggingLayerId) continue;
      const isShown = soloId ? other.item.id === soloId : other.visible;
      if (!isShown || other.opacity <= 0) continue;
      // Skip full-frame background layers (their edges are already 0 / 0.5 / 1)
      if (other.bbox.w > 0.96 && other.bbox.h > 0.96 && !isTransformModified(other.transform)) {
        continue;
      }
      const aabb = computeVisualAABB(other.bbox, other.transform, W, H);
      xSet.add(aabb.left);
      xSet.add(aabb.cx);
      xSet.add(aabb.right);
      ySet.add(aabb.top);
      ySet.add(aabb.cy);
      ySet.add(aabb.bottom);
    }

    return { x: Array.from(xSet), y: Array.from(ySet) };
  };

  const startMoveDrag = (e: React.PointerEvent, layer: LayerState) => {
    if (layer.locked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const targets = buildSnapTargets(layer.item.id);
    dragRef.current = {
      kind: 'move',
      layerId: layer.item.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startDx: layer.transform.dx,
      startDy: layer.transform.dy,
      stageWidth: rect.width,
      stageHeight: rect.height,
      layerBBox: layer.bbox,
      layerTransform: layer.transform,
      snapTargetsX: targets.x,
      snapTargetsY: targets.y,
    };
  };

  const startScaleDrag = (e: React.PointerEvent, layer: LayerState) => {
    e.stopPropagation();
    if (layer.locked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const cx = layer.bbox.x + layer.bbox.w / 2 + layer.transform.dx;
    const cy = layer.bbox.y + layer.bbox.h / 2 + layer.transform.dy;
    const centerClientX = rect.left + cx * rect.width;
    const centerClientY = rect.top + cy * rect.height;
    const startDist = Math.hypot(e.clientX - centerClientX, e.clientY - centerClientY);

    dragRef.current = {
      kind: 'scale',
      layerId: layer.item.id,
      centerClientX,
      centerClientY,
      startDist: Math.max(8, startDist),
      startScale: layer.transform.scale,
    };
  };

  const startRotateDrag = (e: React.PointerEvent, layer: LayerState) => {
    e.stopPropagation();
    if (layer.locked) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const cx = layer.bbox.x + layer.bbox.w / 2 + layer.transform.dx;
    const cy = layer.bbox.y + layer.bbox.h / 2 + layer.transform.dy;
    const centerClientX = rect.left + cx * rect.width;
    const centerClientY = rect.top + cy * rect.height;
    const startAngle = Math.atan2(e.clientY - centerClientY, e.clientX - centerClientX);

    dragRef.current = {
      kind: 'rotate',
      layerId: layer.item.id,
      centerClientX,
      centerClientY,
      startAngle,
      startRotation: layer.transform.rotation,
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (viewMode !== 'edit') return;
    const hit = hitTestLayerAt(e.clientX, e.clientY);
    if (hit) {
      setSelectedLayerId(hit.item.id);
      if (!hit.locked) {
        startMoveDrag(e, hit);
      }
    } else {
      setSelectedLayerId(null);
    }
  };

  const renderCompositeDataUrl = async (): Promise<string | null> => {
    const visibleLayers = layers.filter((l) => (soloId ? l.item.id === soloId : l.visible));
    if (visibleLayers.length === 0) return null;

    const loaded = await Promise.all(
      visibleLayers.map(
        (layer) =>
          new Promise<{ img: HTMLImageElement; layer: LayerState }>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve({ img, layer });
            img.onerror = reject;
            img.src = mediaToDataUrl(layer.item);
          }),
      ),
    );

    const w = baseSize.w > 32 ? baseSize.w : loaded[0].img.naturalWidth;
    const h = baseSize.h > 32 ? baseSize.h : loaded[0].img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    for (const { img, layer } of loaded) {
      const { bbox, transform, opacity, blendMode } = layer;
      const cx = (bbox.x + bbox.w / 2) * w;
      const cy = (bbox.y + bbox.h / 2) * h;

      ctx.save();
      ctx.globalAlpha = opacity / 100;
      ctx.globalCompositeOperation = blendMode;
      ctx.translate(cx + transform.dx * w, cy + transform.dy * h);
      ctx.rotate((transform.rotation * Math.PI) / 180);
      ctx.scale(
        transform.flipX ? -transform.scale : transform.scale,
        transform.flipY ? -transform.scale : transform.scale,
      );
      ctx.translate(-cx, -cy);
      ctx.drawImage(img, 0, 0, w, h);
      ctx.restore();
    }

    return canvas.toDataURL('image/png');
  };

  const hasCustomName = Boolean(projectName?.trim());
  const exportBaseSlug = slugifyFilename(projectName, 'nano-banana-3');

  const exportCompositePng = async () => {
    setExportMenuOpen(false);
    const dataUrl = await renderCompositeDataUrl();
    if (!dataUrl) return;
    const filename = hasCustomName
      ? `${exportBaseSlug}.png`
      : hasAnyEdits
        ? 'nano-banana-3-composite-edite.png'
        : 'nano-banana-3-composite.png';
    downloadDataUrl(dataUrl, filename);
  };

  const exportMultiLayerPsd = async () => {
    if (layers.length === 0) return;
    setExportMenuOpen(false);
    setIsExportingPsd(true);
    setSaveError(null);
    try {
      const { buildMultiLayerPsdBuffer, downloadPsdBuffer } = await import('../utils/psdExport');
      const psdLayers = layers.map((layer, idx) => ({
        name: layer.item.label || `Calque ${idx}`,
        src: mediaToDataUrl(layer.item),
        visible: soloId ? layer.item.id === soloId : layer.visible,
        opacity: layer.opacity,
        blendMode: layer.blendMode,
        locked: layer.locked,
        bbox: layer.bbox,
        transform: layer.transform,
      }));
      const buffer = await buildMultiLayerPsdBuffer(psdLayers, baseSize.w, baseSize.h);
      const filename = hasCustomName
        ? `${exportBaseSlug}.psd`
        : hasAnyEdits
          ? 'nano-banana-3-calques-edites.psd'
          : 'nano-banana-3-calques.psd';
      downloadPsdBuffer(buffer, filename);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Erreur lors de l'export PSD");
    } finally {
      setIsExportingPsd(false);
    }
  };

  const saveCompositeToGallery = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveFeedback(null);
    try {
      const dataUrl = await renderCompositeDataUrl();
      if (!dataUrl) throw new Error('Aucun calque visible à enregistrer.');

      const cleanTitle = projectName?.trim() || undefined;
      const res = await fetch('/api/save-composite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          data: dataUrl,
          mimeType: 'image/png',
          title: cleanTitle,
          sourceTurnId,
          prompt: sourcePrompt
            ? `[Édition Calques] ${sourcePrompt}`
            : 'Composition éditée depuis les calques',
          label: cleanTitle || 'Composite Édité',
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || `Erreur HTTP ${res.status}`);
      }
      onCompositeSaved?.(json as StudioResponsePayload);
      setSaveFeedback('Enregistré !');
      setTimeout(() => setSaveFeedback(null), 3500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde');
    } finally {
      setIsSaving(false);
    }
  };

  const downloadAllLayers = () => {
    setExportMenuOpen(false);
    layers.forEach((layer, idx) => {
      setTimeout(() => {
        downloadDataUrl(
          mediaToDataUrl(layer.item),
          `${exportBaseSlug}-calque-${idx}.png`,
        );
      }, idx * 220);
    });
  };

  const showSelectionBox =
    viewMode === 'edit' &&
    selectedLayer &&
    (soloId ? selectedLayer.item.id === soloId : selectedLayer.visible);

  const stageMaxWidth = isFullscreen
    ? `min(100%, calc((100vh - 155px) * ${baseSize.w} / ${baseSize.h}))`
    : `min(100%, calc(520px * ${baseSize.w} / ${baseSize.h}))`;

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col gap-3 bg-[#0B0C0F] p-4'
          : 'flex flex-col gap-4'
      }
    >
      {/* Single-Row Compact Top Toolbar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#13151B] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              title={`Mode Édition (${layers.length} calques)`}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                viewMode === 'edit'
                  ? 'bg-amber-400/20 text-amber-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Move className="h-3.5 w-3.5" /> Édition
            </button>
            <button
              type="button"
              onClick={() => setViewMode('composite')}
              title="Aperçu propre sans poignées"
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                viewMode === 'composite'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Aperçu
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              title="Voir chaque calque séparément"
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                viewMode === 'grid'
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Grid2x2 className="h-3.5 w-3.5" /> Grille
            </button>
          </div>

          {viewMode === 'edit' && (
            <button
              type="button"
              onClick={() => setSnapEnabled((v) => !v)}
              title={
                snapEnabled
                  ? 'Magnétisme activé (cliquer pour désactiver · maintenir Alt ignore temporairement)'
                  : 'Magnétisme désactivé (cliquer pour activer)'
              }
              className={`flex shrink-0 items-center justify-center rounded-lg border p-1.5 transition ${
                snapEnabled
                  ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200'
                  : 'border-white/10 bg-[#13151B] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Magnet className="h-3.5 w-3.5" />
            </button>
          )}

          {isFullscreen && onCanvasBgChange && (
            <div className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#13151B] p-1">
              {FULLSCREEN_BG_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  title={opt.label}
                  onClick={() => onCanvasBgChange(opt.key)}
                  className={`h-4 w-4 rounded border transition ${opt.cls} ${
                    canvasBg === opt.key ? 'border-amber-400 ring-1 ring-amber-400' : 'border-white/20'
                  }`}
                />
              ))}
            </div>
          )}

          {isFullscreen && onProjectNameChange && (
            <div className="ml-1 flex min-w-0 items-center gap-1.5 rounded-lg border border-white/10 bg-[#13151B] px-2 py-1">
              <Pencil className="h-3 w-3 shrink-0 text-zinc-500" />
              <input
                type="text"
                value={fsNameDraft}
                onChange={(e) => setFsNameDraft(e.target.value)}
                onBlur={() => {
                  if (fsNameDraft.trim() !== (projectName || '').trim()) {
                    onProjectNameChange(fsNameDraft.trim());
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                placeholder="Nom du projet…"
                className="w-44 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none sm:w-56"
              />
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {hasAnyEdits && (
            <button
              type="button"
              onClick={resetAllEdits}
              className="flex items-center justify-center rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
              title="Tout réinitialiser (transformations, opacité et modes de fusion)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={saveCompositeToGallery}
            className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-black transition hover:bg-amber-300 disabled:opacity-50"
            title="Enregistrer le résultat modifié dans outputs/ et la Galerie"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : saveFeedback ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saveFeedback ? 'Enregistré' : 'Enregistrer'}
          </button>

          {/* Unified Export Dropdown (PNG / .PSD / All PNG layers) */}
          <div ref={exportMenuRef} className="relative">
            <button
              type="button"
              disabled={isExportingPsd}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-white/10 disabled:opacity-50"
              title="Exporter en PNG, .PSD (Photoshop / Affinity Photo) ou calques séparés"
            >
              {isExportingPsd ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-300" />
              ) : (
                <Download className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span>{isExportingPsd ? 'Export .PSD…' : 'Exporter'}</span>
              <ChevronDown className="h-3 w-3 text-zinc-400" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-64 overflow-hidden rounded-xl border border-white/15 bg-[#151822] p-1 shadow-2xl">
                <button
                  type="button"
                  onClick={exportCompositePng}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/10"
                >
                  <Download className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-100">Exporter PNG</div>
                    <div className="truncate font-mono text-[10px] text-zinc-400">
                      {hasCustomName ? `${exportBaseSlug}.png` : 'Composite fusionné'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={exportMultiLayerPsd}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-violet-500/15"
                >
                  <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-300" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-violet-200">
                      Exporter .PSD <span className="text-[10px] font-normal text-violet-300/80">(non fusionné)</span>
                    </div>
                    <div className="truncate font-mono text-[10px] text-zinc-400">
                      Photoshop & Affinity · {exportBaseSlug}.psd
                    </div>
                  </div>
                </button>
                <div className="my-1 border-t border-white/10" />
                <button
                  type="button"
                  onClick={downloadAllLayers}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition hover:bg-sky-500/15"
                >
                  <Package className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-sky-200">
                      Tous les calques ({layers.length} PNG)
                    </div>
                    <div className="truncate font-mono text-[10px] text-zinc-400">
                      {exportBaseSlug}-calque-0..{Math.max(0, layers.length - 1)}.png
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? 'Quitter le plein écran (Échap)' : 'Éditer en plein écran'}
            className={`flex items-center gap-1 rounded-lg border p-1.5 text-xs font-medium transition ${
              isFullscreen
                ? 'border-amber-400/50 bg-amber-400/20 px-2.5 text-amber-200 hover:bg-amber-400/30'
                : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Échap</span>
              </>
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {saveError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {saveError}
        </div>
      )}

      {viewMode !== 'grid' ? (
        <div
          className={`grid grid-cols-1 gap-4 ${
            isFullscreen
              ? 'min-h-0 flex-1 lg:grid-cols-[1fr_330px]'
              : 'xl:grid-cols-[1fr_310px]'
          }`}
        >
          {/* Interactive Composite / Transform Stage */}
          <div className={`flex flex-col gap-2 ${isFullscreen ? 'min-h-0' : ''}`}>
            <div
              className={`relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 p-6 select-none ${bgClass} ${
                isFullscreen ? 'min-h-0 flex-1' : 'min-h-[380px]'
              }`}
            >
              <div
                ref={stageRef}
                onPointerDown={handleStagePointerDown}
                style={{
                  aspectRatio: `${baseSize.w} / ${baseSize.h}`,
                  maxWidth: stageMaxWidth,
                }}
                className={`relative w-full rounded-lg shadow-2xl ring-1 ring-white/15 ${
                  viewMode === 'edit' ? 'cursor-crosshair' : ''
                }`}
              >
                {/* Clipped & isolated layer viewport: matches 1:1 with canvas export (blend modes never bleed into UI backdrop) */}
                <div className="pointer-events-none absolute inset-0 isolate overflow-hidden rounded-lg">
                  {layers.map((layer, idx) => {
                    const isShown = soloId ? layer.item.id === soloId : layer.visible;
                    const { bbox, transform, blendMode } = layer;
                    const cx = (bbox.x + bbox.w / 2) * 100;
                    const cy = (bbox.y + bbox.h / 2) * 100;
                    const sx = transform.flipX ? -transform.scale : transform.scale;
                    const sy = transform.flipY ? -transform.scale : transform.scale;
                    const cssBlend = BLEND_MODE_MAP.get(blendMode)?.css || 'normal';

                    return (
                      <img
                        key={layer.item.id}
                        src={mediaToDataUrl(layer.item)}
                        alt={layer.item.label || `Calque ${idx}`}
                        draggable={false}
                        style={{
                          opacity: isShown ? layer.opacity / 100 : 0,
                          mixBlendMode: cssBlend,
                          zIndex: idx + 1,
                          transformOrigin: `${cx}% ${cy}%`,
                          transform: `translate(${transform.dx * 100}%, ${transform.dy * 100}%) rotate(${transform.rotation}deg) scale(${sx}, ${sy})`,
                        }}
                        className="pointer-events-none absolute inset-0 h-full w-full select-none"
                      />
                    );
                  })}
                </div>

                {/* Live Magnetic Snap Guides */}
                {viewMode === 'edit' &&
                  (activeGuides.vertical.length > 0 || activeGuides.horizontal.length > 0) && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{ zIndex: layers.length + 5 }}
                    >
                      {activeGuides.vertical.map((xNorm) => (
                        <div
                          key={`vg-${xNorm}`}
                          style={{ left: `${xNorm * 100}%` }}
                          className="absolute bottom-0 top-0 w-px bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]"
                        />
                      ))}
                      {activeGuides.horizontal.map((yNorm) => (
                        <div
                          key={`hg-${yNorm}`}
                          style={{ top: `${yNorm * 100}%` }}
                          className="absolute left-0 right-0 h-px bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]"
                        />
                      ))}
                    </div>
                  )}

                {/* Transform Gizmo Overlay (Bounding Box + Scale Corners + Rotate Handle) */}
                {showSelectionBox && selectedLayer && (() => {
                  const { bbox, transform, locked } = selectedLayer;
                  const centerX = (bbox.x + bbox.w / 2 + transform.dx) * 100;
                  const centerY = (bbox.y + bbox.h / 2 + transform.dy) * 100;
                  const boxW = bbox.w * transform.scale * 100;
                  const boxH = bbox.h * transform.scale * 100;

                  return (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        if (!locked) startMoveDrag(e, selectedLayer);
                      }}
                      style={{
                        left: `${centerX}%`,
                        top: `${centerY}%`,
                        width: `${boxW}%`,
                        height: `${boxH}%`,
                        transform: `translate(-50%, -50%) rotate(${transform.rotation}deg)`,
                        zIndex: layers.length + 10,
                      }}
                      className={`absolute border-2 ${
                        locked
                          ? 'cursor-not-allowed border-dashed border-zinc-400/70'
                          : 'cursor-move border-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.65)]'
                      }`}
                    >
                      {/* Rotation stem & handle */}
                      {!locked && (
                        <>
                          <div className="pointer-events-none absolute left-1/2 top-[-24px] h-6 w-0.5 -translate-x-1/2 bg-amber-400" />
                          <button
                            type="button"
                            onPointerDown={(e) => startRotateDrag(e, selectedLayer)}
                            title="Pivoter (aimantation 45°/90°, Maj = crans 15°, Alt = libre)"
                            className="absolute left-1/2 top-[-34px] flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border-2 border-black bg-amber-400 text-black shadow-md active:cursor-grabbing"
                          >
                            <RotateCw className="h-2.5 w-2.5" />
                          </button>

                          {/* 4 Corner Resize Handles */}
                          {(
                            [
                              ['-left-2 -top-2 cursor-nwse-resize', 'tl'],
                              ['-right-2 -top-2 cursor-nesw-resize', 'tr'],
                              ['-left-2 -bottom-2 cursor-nesw-resize', 'bl'],
                              ['-right-2 -bottom-2 cursor-nwse-resize', 'br'],
                            ] as const
                          ).map(([posClass, cornerKey]) => (
                            <div
                              key={cornerKey}
                              onPointerDown={(e) => startScaleDrag(e, selectedLayer)}
                              title="Redimensionner le calque"
                              className={`absolute h-3.5 w-3.5 rounded-sm border-2 border-black bg-amber-300 shadow ${posClass}`}
                            />
                          ))}
                        </>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {viewMode === 'edit' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-zinc-500">
                <span>
                  Glissez pour déplacer · Coins pour redimensionner · Poignée haute pour pivoter ·{' '}
                  <span className="text-cyan-400/90">Alt</span> ignore le magnétisme
                </span>
                <span className="font-mono text-[10px] text-zinc-400">
                  {baseSize.w} × {baseSize.h} px · Flèches (+Maj = 10px)
                </span>
              </div>
            )}
          </div>

          {/* Right Panel: Selected Layer Inspector + Layer Stack */}
          <div
            className={`flex flex-col gap-3 rounded-xl border border-white/10 bg-[#12141A] p-3 ${
              isFullscreen ? 'min-h-0 overflow-y-auto' : ''
            }`}
          >
            {/* Transform, Transparency & Blend Mode Controls for Selected Layer */}
            {viewMode === 'edit' && selectedLayer && (
              <div className="rounded-xl border border-amber-400/25 bg-[#171A23] p-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-amber-300">
                      {selectedLayer.item.label || 'Calque sélectionné'}
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      {selectedLayer.locked
                        ? 'Position verrouillée (opacité & fusion actives)'
                        : 'Transformation, transparence & fusion'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => toggleLocked(selectedLayer.item.id)}
                      className={`rounded-md p-1 transition ${
                        selectedLayer.locked
                          ? 'bg-amber-400/20 text-amber-300'
                          : 'bg-white/5 text-zinc-400 hover:text-white'
                      }`}
                      title={selectedLayer.locked ? 'Déverrouiller ce calque' : 'Verrouiller ce calque'}
                    >
                      {selectedLayer.locked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      disabled={!isLayerEdited(selectedLayer)}
                      onClick={() => resetLayer(selectedLayer.item.id)}
                      className="rounded-md bg-white/5 p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                      title="Réinitialiser ce calque (position, échelle, rotation, opacité, fusion)"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Blend Mode & Opacity (always editable even if position is locked) */}
                <div className="mb-3 space-y-2 border-b border-white/10 pb-3">
                  <div>
                    <label className="mb-1 block text-[10px] text-zinc-400">Mode de fusion</label>
                    <select
                      value={selectedLayer.blendMode}
                      onChange={(e) =>
                        updateLayerBlendMode(
                          selectedLayer.item.id,
                          e.target.value as LayerBlendMode,
                        )
                      }
                      className="w-full rounded-md border border-white/10 bg-[#0D0F14] px-2 py-1.5 text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                    >
                      {LAYER_BLEND_MODES.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                      <span>Transparence / Opacité</span>
                      <button
                        type="button"
                        onClick={() => updateOpacity(selectedLayer.item.id, 100)}
                        className="font-mono text-sky-300 hover:underline"
                        title="Remettre à 100%"
                      >
                        {selectedLayer.opacity}%
                      </button>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={selectedLayer.opacity}
                      onChange={(e) =>
                        updateOpacity(selectedLayer.item.id, Number(e.target.value))
                      }
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>

                {/* Geometric Transforms */}
                <div className={`space-y-2.5 ${selectedLayer.locked ? 'pointer-events-none opacity-45' : ''}`}>
                  {/* Position X / Y (in native px) */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-zinc-400">Décalage X (px)</span>
                      <input
                        type="number"
                        value={Math.round(selectedLayer.transform.dx * baseSize.w)}
                        onChange={(e) =>
                          updateLayerTransform(selectedLayer.item.id, {
                            dx: (Number(e.target.value) || 0) / Math.max(1, baseSize.w),
                          })
                        }
                        className="w-full rounded-md border border-white/10 bg-[#0D0F14] px-2 py-1 font-mono text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] text-zinc-400">Décalage Y (px)</span>
                      <input
                        type="number"
                        value={Math.round(selectedLayer.transform.dy * baseSize.h)}
                        onChange={(e) =>
                          updateLayerTransform(selectedLayer.item.id, {
                            dy: (Number(e.target.value) || 0) / Math.max(1, baseSize.h),
                          })
                        }
                        className="w-full rounded-md border border-white/10 bg-[#0D0F14] px-2 py-1 font-mono text-xs text-zinc-100 focus:border-amber-400/50 focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Scale */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                      <span>Échelle</span>
                      <button
                        type="button"
                        onClick={() => updateLayerTransform(selectedLayer.item.id, { scale: 1 })}
                        className="font-mono text-amber-300 hover:underline"
                        title="Remettre à 100%"
                      >
                        {Math.round(selectedLayer.transform.scale * 100)}%
                      </button>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={300}
                      value={Math.round(selectedLayer.transform.scale * 100)}
                      onChange={(e) =>
                        updateLayerTransform(selectedLayer.item.id, {
                          scale: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>

                  {/* Rotation */}
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[10px] text-zinc-400">
                      <span>Rotation</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateLayerTransform(selectedLayer.item.id, {
                              rotation: normalizeAngle(selectedLayer.transform.rotation - 90),
                            })
                          }
                          className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-zinc-300 hover:bg-white/15"
                        >
                          -90°
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLayerTransform(selectedLayer.item.id, { rotation: 0 })}
                          className="min-w-[40px] text-center font-mono text-amber-300 hover:underline"
                          title="Remettre à 0°"
                        >
                          {selectedLayer.transform.rotation.toFixed(0)}°
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateLayerTransform(selectedLayer.item.id, {
                              rotation: normalizeAngle(selectedLayer.transform.rotation + 90),
                            })
                          }
                          className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-zinc-300 hover:bg-white/15"
                        >
                          +90°
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={Math.round(selectedLayer.transform.rotation)}
                      onChange={(e) =>
                        updateLayerTransform(selectedLayer.item.id, {
                          rotation: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400"
                    />
                  </div>

                  {/* Flip H / V */}
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateLayerTransform(selectedLayer.item.id, {
                          flipX: !selectedLayer.transform.flipX,
                        })
                      }
                      className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[11px] transition ${
                        selectedLayer.transform.flipX
                          ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                          : 'border-white/10 bg-[#0D0F14] text-zinc-300 hover:bg-white/5'
                      }`}
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" /> Miroir H
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateLayerTransform(selectedLayer.item.id, {
                          flipY: !selectedLayer.transform.flipY,
                        })
                      }
                      className={`flex items-center justify-center gap-1 rounded-lg border py-1 text-[11px] transition ${
                        selectedLayer.transform.flipY
                          ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                          : 'border-white/10 bg-[#0D0F14] text-zinc-300 hover:bg-white/5'
                      }`}
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" /> Miroir V
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Layer Stack */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between pb-0.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Pile de calques
                </span>
                {soloId && (
                  <button
                    type="button"
                    onClick={() => setSoloId(null)}
                    className="text-[11px] text-sky-400 hover:underline"
                  >
                    Quitter Solo
                  </button>
                )}
              </div>

              <div className="flex flex-col-reverse gap-2">
                {layers.map((layer, idx) => {
                  const isSolo = soloId === layer.item.id;
                  const effectiveVisible = soloId ? isSolo : layer.visible;
                  const isSelected = viewMode === 'edit' && selectedLayerId === layer.item.id;
                  const modified = isTransformModified(layer.transform);
                  const blendInfo = BLEND_MODE_MAP.get(layer.blendMode);

                  return (
                    <div
                      key={layer.item.id}
                      onClick={() => {
                        setSelectedLayerId(layer.item.id);
                        if (viewMode === 'composite') setViewMode('edit');
                      }}
                      className={`cursor-pointer rounded-lg border p-2 transition ${
                        isSelected
                          ? 'border-amber-400/60 bg-[#1E222E]'
                          : effectiveVisible
                            ? 'border-white/10 bg-[#191C24] hover:border-white/20'
                            : 'border-white/5 bg-[#12141A] opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <img
                          src={mediaToDataUrl(layer.item)}
                          alt=""
                          className="checkerboard-dark h-10 w-10 shrink-0 rounded border border-white/10 object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="truncate text-xs font-medium text-zinc-100">
                              {layer.item.label || `Calque ${idx}`}
                            </span>
                            {modified && (
                              <span className="shrink-0 rounded bg-amber-400/20 px-1 font-mono text-[9px] text-amber-300">
                                Édité
                              </span>
                            )}
                            {layer.blendMode !== 'source-over' && blendInfo && (
                              <span className="shrink-0 rounded bg-violet-400/20 px-1 font-mono text-[9px] text-violet-200">
                                {blendInfo.shortLabel}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            {formatMediaSize(layer.item)}
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-0.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => toggleLocked(layer.item.id)}
                            className={`rounded p-1 transition ${
                              layer.locked
                                ? 'text-amber-400'
                                : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-200'
                            }`}
                            title={layer.locked ? 'Déverrouiller' : 'Verrouiller'}
                          >
                            {layer.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleVisible(layer.item.id)}
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                            title="Afficher / masquer"
                          >
                            {effectiveVisible ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setSoloId(isSolo ? null : layer.item.id)}
                            className={`rounded p-1 transition ${
                              isSolo
                                ? 'bg-sky-500/20 text-sky-300'
                                : 'text-zinc-400 hover:bg-white/10 hover:text-white'
                            }`}
                            title="Isoler ce calque (Solo)"
                          >
                            <Target className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadDataUrl(
                                mediaToDataUrl(layer.item),
                                `${exportBaseSlug}-calque-${idx}.png`,
                              )
                            }
                            className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                            title="Télécharger ce calque PNG"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div
                        className="mt-2 flex items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={layer.opacity}
                          onChange={(e) => updateOpacity(layer.item.id, Number(e.target.value))}
                          className="flex-1 accent-sky-400"
                        />
                        <span className="w-8 text-right font-mono text-[10px] text-zinc-400">
                          {layer.opacity}%
                        </span>
                        <button
                          type="button"
                          onClick={() => moveLayerOrder(idx, 1)}
                          disabled={idx === layers.length - 1}
                          className="rounded p-0.5 text-zinc-500 hover:text-zinc-200 disabled:opacity-25"
                          title="Monter le calque"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveLayerOrder(idx, -1)}
                          disabled={idx === 0}
                          className="rounded p-0.5 text-zinc-500 hover:text-zinc-200 disabled:opacity-25"
                          title="Descendre le calque"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 ${
            isFullscreen ? 'min-h-0 flex-1 overflow-y-auto' : ''
          }`}
        >
          {layers.map((layer, idx) => (
            <div
              key={layer.item.id}
              className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#14161D]"
            >
              <div className={`flex h-56 items-center justify-center p-3 ${bgClass}`}>
                <img
                  src={mediaToDataUrl(layer.item)}
                  alt={layer.item.label || `Calque ${idx}`}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between border-t border-white/10 px-3 py-2">
                <div>
                  <div className="text-xs font-medium text-zinc-200">
                    {layer.item.label || `Calque ${idx}`}
                  </div>
                  <div className="font-mono text-[10px] text-zinc-500">
                    {layer.item.mimeType} · {formatMediaSize(layer.item)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadDataUrl(
                      mediaToDataUrl(layer.item),
                      `${exportBaseSlug}-calque-${idx}.png`,
                    )
                  }
                  className="rounded-lg bg-white/5 p-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
