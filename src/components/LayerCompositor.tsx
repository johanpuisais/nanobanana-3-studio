import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Grid2x2,
  Layers,
  Package,
  Target,
} from 'lucide-react';
import type { GeneratedMediaItem } from '../../shared/types';
import { downloadDataUrl, formatMediaSize, mediaToDataUrl } from '../utils/studio';

interface LayerState {
  item: GeneratedMediaItem;
  visible: boolean;
  opacity: number;
}

interface LayerCompositorProps {
  items: GeneratedMediaItem[];
  bgClass: string;
}

export const LayerCompositor: React.FC<LayerCompositorProps> = ({ items, bgClass }) => {
  const [layers, setLayers] = useState<LayerState[]>([]);
  const [soloId, setSoloId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'composite' | 'grid'>('composite');

  useEffect(() => {
    setLayers(
      items.map((item) => ({
        item,
        visible: true,
        opacity: 100,
      })),
    );
    setSoloId(null);
  }, [items]);

  const moveLayer = (index: number, delta: number) => {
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

  const updateOpacity = (id: string, opacity: number) => {
    setLayers((prev) => prev.map((l) => (l.item.id === id ? { ...l, opacity } : l)));
  };

  const downloadAllLayers = () => {
    layers.forEach((layer, idx) => {
      setTimeout(() => {
        downloadDataUrl(
          mediaToDataUrl(layer.item),
          `nano-banana-3-layer-${idx}.png`,
        );
      }, idx * 220);
    });
  };

  const exportCompositePng = async () => {
    const visibleLayers = layers.filter((l) => (soloId ? l.item.id === soloId : l.visible));
    if (visibleLayers.length === 0) return;

    const loaded = await Promise.all(
      visibleLayers.map(
        (l) =>
          new Promise<{ img: HTMLImageElement; opacity: number }>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve({ img, opacity: l.opacity / 100 });
            img.onerror = reject;
            img.src = mediaToDataUrl(l.item);
          }),
      ),
    );

    const w = loaded[0].img.naturalWidth;
    const h = loaded[0].img.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    for (const { img, opacity } of loaded) {
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.drawImage(img, 0, 0, w, h);
      ctx.restore();
    }

    downloadDataUrl(canvas.toDataURL('image/png'), 'nano-banana-3-composite.png');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#13151B] p-1">
          <button
            type="button"
            onClick={() => setViewMode('composite')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'composite'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> Vue Composite ({layers.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'grid'
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Grid2x2 className="h-3.5 w-3.5" /> Calques séparés
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportCompositePng}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5" /> Exporter Composite
          </button>
          <button
            type="button"
            onClick={downloadAllLayers}
            className="flex items-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-200 ring-1 ring-sky-400/30 transition hover:bg-sky-500/30"
          >
            <Package className="h-3.5 w-3.5" /> Tout télécharger ({layers.length})
          </button>
        </div>
      </div>

      {viewMode === 'composite' ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_290px]">
          <div
            className={`relative flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl border border-white/10 p-4 ${bgClass}`}
          >
            <div className="relative inline-block max-h-[540px] max-w-full">
              {layers.map((layer, idx) => {
                const isShown = soloId ? layer.item.id === soloId : layer.visible;
                return (
                  <img
                    key={layer.item.id}
                    src={mediaToDataUrl(layer.item)}
                    alt={layer.item.label || `Calque ${idx}`}
                    style={{
                      opacity: isShown ? layer.opacity / 100 : 0,
                      zIndex: idx + 1,
                    }}
                    className={`${
                      idx === 0 ? 'relative block' : 'pointer-events-none absolute inset-0 h-full w-full object-contain'
                    } max-h-[520px] max-w-full rounded-lg transition-opacity duration-150`}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#12141A] p-3">
            <div className="flex items-center justify-between pb-1">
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
                return (
                  <div
                    key={layer.item.id}
                    className={`rounded-lg border p-2 transition ${
                      effectiveVisible
                        ? 'border-white/10 bg-[#191C24]'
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
                        <div className="truncate text-xs font-medium text-zinc-100">
                          {layer.item.label || `Calque ${idx}`}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-500">
                          {formatMediaSize(layer.item)}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => toggleVisible(layer.item.id)}
                          className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                          title="Afficher / masquer"
                        >
                          {effectiveVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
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
                              `nano-banana-3-layer-${idx}.png`,
                            )
                          }
                          className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                          title="Télécharger ce calque PNG"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center gap-2">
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
                        onClick={() => moveLayer(idx, 1)}
                        disabled={idx === layers.length - 1}
                        className="rounded p-0.5 text-zinc-500 hover:text-zinc-200 disabled:opacity-25"
                        title="Monter le calque"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveLayer(idx, -1)}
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
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
                    downloadDataUrl(mediaToDataUrl(layer.item), `nano-banana-3-layer-${idx}.png`)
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
