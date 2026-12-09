import React, { useEffect, useState } from 'react';
import { Columns2, Layers } from 'lucide-react';
import { getImageDimensions } from '../utils/studio';

interface CompareSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  bgClass?: string;
  allowOverlayMode?: boolean;
}

export const CompareSlider: React.FC<CompareSliderProps> = ({
  beforeUrl,
  afterUrl,
  beforeLabel = 'Avant',
  afterLabel = 'Après',
  bgClass = 'checkerboard-dark',
  allowOverlayMode = false,
}) => {
  const [split, setSplit] = useState(50);
  const [mode, setMode] = useState<'split' | 'overlay'>('split');
  const [overlayOpacity, setOverlayOpacity] = useState(65);
  const [dims, setDims] = useState<{
    before?: { width: number; height: number };
    after?: { width: number; height: number };
  }>({});

  useEffect(() => {
    let active = true;
    Promise.all([
      getImageDimensions(beforeUrl).catch(() => undefined),
      getImageDimensions(afterUrl).catch(() => undefined),
    ]).then(([before, after]) => {
      if (active) setDims({ before, after });
    });
    return () => {
      active = false;
    };
  }, [beforeUrl, afterUrl]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-white/5 px-2 py-1 font-mono text-[11px] text-zinc-300">
            {beforeLabel}
            {dims.before ? ` · ${dims.before.width}×${dims.before.height}` : ''}
          </span>
          <span className="text-zinc-600">→</span>
          <span className="rounded-md bg-amber-400/15 px-2 py-1 font-mono text-[11px] text-amber-300">
            {afterLabel}
            {dims.after ? ` · ${dims.after.width}×${dims.after.height}` : ''}
          </span>
        </div>

        {allowOverlayMode && (
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#13151B] p-0.5">
            <button
              type="button"
              onClick={() => setMode('split')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${
                mode === 'split' ? 'bg-white/10 text-white' : 'text-zinc-400'
              }`}
            >
              <Columns2 className="h-3 w-3" /> Rideau
            </button>
            <button
              type="button"
              onClick={() => setMode('overlay')}
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${
                mode === 'overlay' ? 'bg-white/10 text-white' : 'text-zinc-400'
              }`}
            >
              <Layers className="h-3 w-3" /> Superposition
            </button>
          </div>
        )}
      </div>

      <div
        className={`relative flex items-center justify-center overflow-hidden rounded-xl border border-white/10 p-3 ${bgClass}`}
      >
        <div className="relative inline-block max-h-[520px] max-w-full select-none overflow-hidden rounded-lg">
          <img
            src={beforeUrl}
            alt={beforeLabel}
            className="block max-h-[500px] max-w-full object-contain"
          />

          {mode === 'split' ? (
            <>
              <img
                src={afterUrl}
                alt={afterLabel}
                style={{ clipPath: `inset(0 0 0 ${split}%)` }}
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
              <div
                style={{ left: `${split}%` }}
                className="pointer-events-none absolute inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_12px_rgba(245,197,66,0.9)]"
              />
            </>
          ) : (
            <img
              src={afterUrl}
              alt={afterLabel}
              style={{ opacity: overlayOpacity / 100 }}
              className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            />
          )}
        </div>
      </div>

      {mode === 'split' ? (
        <div className="flex items-center gap-3 px-1">
          <span className="text-[11px] text-zinc-400">{beforeLabel}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
            className="flex-1 accent-amber-400"
          />
          <span className="text-[11px] text-amber-300">{afterLabel}</span>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-1">
          <span className="text-[11px] text-zinc-400">Opacité de la carte</span>
          <input
            type="range"
            min={0}
            max={100}
            value={overlayOpacity}
            onChange={(e) => setOverlayOpacity(Number(e.target.value))}
            className="flex-1 accent-orange-400"
          />
          <span className="w-10 text-right font-mono text-[11px] text-zinc-300">
            {overlayOpacity}%
          </span>
        </div>
      )}
    </div>
  );
};
