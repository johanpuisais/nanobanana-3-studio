import { writePsd, type BlendMode, type Layer, type Psd } from 'ag-psd';

export interface PsdExportLayerInput {
  name: string;
  src: string;
  visible: boolean;
  opacity: number; // 0..100
  blendMode: string; // Canvas GlobalCompositeOperation
  locked: boolean;
  bbox: { x: number; y: number; w: number; h: number };
  transform: {
    dx: number;
    dy: number;
    scale: number;
    rotation: number;
    flipX: boolean;
    flipY: boolean;
  };
}

const CANVAS_TO_PSD_BLEND: Record<string, BlendMode> = {
  'source-over': 'normal',
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  darken: 'darken',
  lighten: 'lighten',
  'color-dodge': 'color dodge',
  'color-burn': 'color burn',
  'soft-light': 'soft light',
  'hard-light': 'hard light',
  difference: 'difference',
  exclusion: 'exclusion',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity',
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Impossible de charger l'image : ${src}`));
    img.src = src;
  });
}

function transformPoint(
  x: number,
  y: number,
  cx: number,
  cy: number,
  t: PsdExportLayerInput['transform'],
  w: number,
  h: number,
): { x: number; y: number } {
  const sx = (t.flipX ? -t.scale : t.scale) * (x - cx);
  const sy = (t.flipY ? -t.scale : t.scale) * (y - cy);
  const rad = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx + t.dx * w + sx * cos - sy * sin,
    y: cy + t.dy * h + sx * sin + sy * cos,
  };
}

function renderIndividualLayerCanvas(
  img: HTMLImageElement,
  layer: PsdExportLayerInput,
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; left: number; top: number } {
  const { bbox, transform } = layer;
  const hasGeomTransform =
    Math.abs(transform.scale - 1) > 0.001 ||
    Math.abs(transform.rotation) > 0.05 ||
    transform.flipX ||
    transform.flipY;

  // Pure translation (or untouched): keep full unclipped pixels and shift via PSD left/top!
  if (!hasGeomTransform) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
    }
    return {
      canvas,
      left: Math.round(transform.dx * w),
      top: Math.round(transform.dy * h),
    };
  }

  // Scaled / rotated / flipped: compute transformed bounding box of the layer's content
  const cx = (bbox.x + bbox.w / 2) * w;
  const cy = (bbox.y + bbox.h / 2) * h;

  const pad = 4;
  const sx0 = Math.max(0, bbox.x * w - pad);
  const sy0 = Math.max(0, bbox.y * h - pad);
  const sx1 = Math.min(w, (bbox.x + bbox.w) * w + pad);
  const sy1 = Math.min(h, (bbox.y + bbox.h) * h + pad);

  const corners = [
    transformPoint(sx0, sy0, cx, cy, transform, w, h),
    transformPoint(sx1, sy0, cx, cy, transform, w, h),
    transformPoint(sx0, sy1, cx, cy, transform, w, h),
    transformPoint(sx1, sy1, cx, cy, transform, w, h),
  ];

  let minX = Math.floor(Math.min(...corners.map((c) => c.x))) - 2;
  let maxX = Math.ceil(Math.max(...corners.map((c) => c.x))) + 2;
  let minY = Math.floor(Math.min(...corners.map((c) => c.y))) - 2;
  let maxY = Math.ceil(Math.max(...corners.map((c) => c.y))) + 2;

  // Safety cap to prevent excessive canvas allocation when a full-frame layer is heavily upscaled
  const maxDimW = Math.max(w * 2, 4096);
  const maxDimH = Math.max(h * 2, 4096);
  if (maxX - minX > maxDimW || maxY - minY > maxDimH) {
    minX = 0;
    minY = 0;
    maxX = w;
    maxY = h;
  }

  const outW = Math.max(1, maxX - minX);
  const outH = Math.max(1, maxY - minY);
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    ctx.translate(-minX, -minY);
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

  return { canvas, left: minX, top: minY };
}

/**
 * Generates an unmerged multi-layer Adobe Photoshop (.PSD) ArrayBuffer
 * fully compatible with Adobe Photoshop, Affinity Photo, Photopea, GIMP, Krita, and Procreate.
 * Preserves each layer separately with RGBA alpha, position/transform, opacity, visibility,
 * Z-order, lock status, and all 16 blend modes, plus a merged composite preview.
 */
export async function buildMultiLayerPsdBuffer(
  layers: PsdExportLayerInput[],
  baseWidth: number,
  baseHeight: number,
): Promise<ArrayBuffer> {
  if (layers.length === 0) {
    throw new Error('Aucun calque à exporter en PSD.');
  }

  const loadedImages = await Promise.all(layers.map((l) => loadImage(l.src)));
  const w = baseWidth > 32 ? baseWidth : loadedImages[0].naturalWidth || 1024;
  const h = baseHeight > 32 ? baseHeight : loadedImages[0].naturalHeight || 1024;

  // 1. Render merged composite preview canvas (for Maximize Compatibility / OS thumbnails)
  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = w;
  compositeCanvas.height = h;
  const compCtx = compositeCanvas.getContext('2d');
  if (compCtx) {
    compCtx.imageSmoothingEnabled = true;
    compCtx.imageSmoothingQuality = 'high';
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible || layer.opacity <= 0) continue;
      const img = loadedImages[i];
      const cx = (layer.bbox.x + layer.bbox.w / 2) * w;
      const cy = (layer.bbox.y + layer.bbox.h / 2) * h;
      compCtx.save();
      compCtx.globalAlpha = layer.opacity / 100;
      compCtx.globalCompositeOperation = layer.blendMode as GlobalCompositeOperation;
      compCtx.translate(cx + layer.transform.dx * w, cy + layer.transform.dy * h);
      compCtx.rotate((layer.transform.rotation * Math.PI) / 180);
      compCtx.scale(
        layer.transform.flipX ? -layer.transform.scale : layer.transform.scale,
        layer.transform.flipY ? -layer.transform.scale : layer.transform.scale,
      );
      compCtx.translate(-cx, -cy);
      compCtx.drawImage(img, 0, 0, w, h);
      compCtx.restore();
    }
  }

  // 2. Build individual unmerged PSD layers (bottom-to-top)
  const children: Layer[] = layers.map((layer, idx) => {
    const img = loadedImages[idx];
    const { canvas, left, top } = renderIndividualLayerCanvas(img, layer, w, h);
    const psdBlend = CANVAS_TO_PSD_BLEND[layer.blendMode] || 'normal';

    return {
      name: layer.name || `Calque ${idx}`,
      left,
      top,
      canvas,
      opacity: Math.min(1, Math.max(0, layer.opacity / 100)),
      hidden: !layer.visible,
      blendMode: psdBlend,
      protected: layer.locked ? { position: true } : undefined,
    };
  });

  const psd: Psd = {
    width: w,
    height: h,
    channels: 4,
    bitsPerChannel: 8,
    canvas: compositeCanvas,
    children,
  };

  return writePsd(psd, {
    generateThumbnail: true,
    trimImageData: true,
    noBackground: true,
  });
}

export function downloadPsdBuffer(buffer: ArrayBuffer, filename: string): void {
  const blob = new Blob([buffer], { type: 'image/vnd.adobe.photoshop' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.psd') ? filename : `${filename}.psd`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
