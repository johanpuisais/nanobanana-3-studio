import React, { useEffect, useRef, useState } from 'react';
import { Brush, Eraser, RotateCcw, Trash2, Contrast, Eye } from 'lucide-react';

interface MaskCanvasProps {
  imageDataUrl: string;
  onMaskChange: (maskBase64: string | null) => void;
}

export const MaskCanvas: React.FC<MaskCanvasProps> = ({ imageDataUrl, onMaskChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [tool, setTool] = useState<'brush' | 'eraser'>('brush');
  const [brushSize, setBrushSize] = useState(48);
  const [showOverlay, setShowOverlay] = useState(true);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const historyRef = useRef<ImageData[]>([]);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const emitMask = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    // Build strict binary PNG: white where painted (alpha > 0), pure black elsewhere
    const w = maskCanvas.width;
    const h = maskCanvas.height;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = w;
    exportCanvas.height = h;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    const srcCtx = maskCanvas.getContext('2d');
    if (!srcCtx) return;
    const srcData = srcCtx.getImageData(0, 0, w, h);
    const outData = ctx.getImageData(0, 0, w, h);
    let whitePixels = 0;

    for (let i = 0; i < srcData.data.length; i += 4) {
      if (srcData.data[i + 3] > 20) {
        outData.data[i] = 255;
        outData.data[i + 1] = 255;
        outData.data[i + 2] = 255;
        outData.data[i + 3] = 255;
        whitePixels++;
      }
    }
    ctx.putImageData(outData, 0, 0);

    if (whitePixels === 0) {
      setHasStrokes(false);
      onMaskChange(null);
      return;
    }

    setHasStrokes(true);
    const dataUrl = exportCanvas.toDataURL('image/png');
    const comma = dataUrl.indexOf(',');
    onMaskChange(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
  };

  const renderDisplay = () => {
    const display = displayCanvasRef.current;
    const img = imgRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!display || !img || !maskCanvas) return;

    const ctx = display.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, display.width, display.height);
    ctx.drawImage(img, 0, 0, display.width, display.height);

    if (showOverlay) {
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(maskCanvas, 0, 0, display.width, display.height);
      ctx.restore();
    }
  };

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      setNaturalSize({ w, h });

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      maskCanvasRef.current = off;
      historyRef.current = [];
      setHasStrokes(false);
      onMaskChange(null);

      if (displayCanvasRef.current) {
        displayCanvasRef.current.width = w;
        displayCanvasRef.current.height = h;
      }
      renderDisplay();
    };
    img.src = imageDataUrl;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageDataUrl]);

  useEffect(() => {
    renderDisplay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showOverlay]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = displayCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const pushHistory = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    historyRef.current = [...historyRef.current.slice(-14), snap];
  };

  const drawSegment = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;

    const scaleFactor = Math.max(1, maskCanvas.width / 800);
    const radius = brushSize * scaleFactor;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = radius;
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = '#F43F5E';
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
    renderDisplay();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pushHistory();
    setIsDrawing(true);
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;
    drawSegment(pt, { x: pt.x + 0.1, y: pt.y + 0.1 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPointRef.current) return;
    const pt = getCanvasPoint(e);
    drawSegment(lastPointRef.current, pt);
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    lastPointRef.current = null;
    emitMask();
  };

  const handleUndo = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || historyRef.current.length === 0) return;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;
    const prev = historyRef.current.pop()!;
    ctx.putImageData(prev, 0, 0);
    renderDisplay();
    emitMask();
  };

  const handleClear = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    pushHistory();
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    renderDisplay();
    emitMask();
  };

  const handleInvert = () => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas) return;
    pushHistory();
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return;
    const data = ctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    for (let i = 0; i < data.data.length; i += 4) {
      if (data.data[i + 3] > 20) {
        data.data[i + 3] = 0;
      } else {
        data.data[i] = 244;
        data.data[i + 1] = 63;
        data.data[i + 2] = 94;
        data.data[i + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    renderDisplay();
    emitMask();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#13151B] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTool('brush')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tool === 'brush'
                ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            }`}
          >
            <Brush className="h-3.5 w-3.5" /> Pinceau
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              tool === 'eraser'
                ? 'bg-white/15 text-white ring-1 ring-white/25'
                : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" /> Gomme
          </button>
          <div className="mx-2 flex items-center gap-2 border-l border-white/10 pl-3">
            <span className="text-[11px] text-zinc-400">Taille</span>
            <input
              type="range"
              min={8}
              max={160}
              value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="w-24 accent-rose-400"
            />
            <span className="w-8 font-mono text-[11px] text-zinc-300">{brushSize}</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowOverlay((v) => !v)}
            className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs transition ${
              showOverlay ? 'text-rose-300 hover:bg-white/5' : 'text-zinc-500 hover:bg-white/5'
            }`}
            title="Afficher / masquer le masque"
          >
            <Eye className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleInvert}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
            title="Inverser le masque"
          >
            <Contrast className="h-3.5 w-3.5" /> Inverser
          </button>
          <button
            type="button"
            onClick={handleUndo}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-300 hover:bg-white/5"
            title="Annuler le dernier trait"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-zinc-400 hover:bg-rose-500/10 hover:text-rose-300"
            title="Effacer tout le masque"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#0D0F13] p-3"
      >
        <canvas
          ref={displayCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="max-h-[460px] max-w-full cursor-crosshair touch-none rounded-lg shadow-2xl"
        />
      </div>

      <div className="flex items-center justify-between text-xs text-zinc-400">
        <span>
          Peignez en <span className="font-medium text-rose-400">rouge</span> les pixels à éditer
          (exportés en blanc <code className="text-zinc-300">#FFFFFF</code> dans le masque binaire{' '}
          <code className="text-zinc-300">reference_type: &quot;mask&quot;</code>).
        </span>
        <span className="font-mono text-[11px] text-zinc-500">
          {naturalSize ? `${naturalSize.w}×${naturalSize.h}px` : ''}{' '}
          {hasStrokes ? '• Masque prêt' : '• Aucun trait'}
        </span>
      </div>
    </div>
  );
};
