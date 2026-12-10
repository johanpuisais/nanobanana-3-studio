import React, { useEffect, useMemo, useState } from 'react';
import { Code2, Copy, Check, Download, Eye, EyeOff, Image as ImageIcon, Type, Layers } from 'lucide-react';
import type { GeneratedMediaItem } from '../../shared/types';
import { downloadDataUrl, downloadTextFile, mediaToDataUrl, slugifyFilename } from '../utils/studio';

interface SvgLiveEditorProps {
  svgItem: GeneratedMediaItem;
  pngPreview?: GeneratedMediaItem;
  bgClass: string;
  projectName?: string;
}

interface ParsedTextNode {
  index: number;
  text: string;
}

interface ParsedGroupNode {
  index: number;
  label: string;
  hidden: boolean;
}

export const SvgLiveEditor: React.FC<SvgLiveEditorProps> = ({
  svgItem,
  pngPreview,
  bgClass,
  projectName,
}) => {
  const baseSlug = slugifyFilename(projectName, 'nano-banana-3-layered');
  const [svgCode, setSvgCode] = useState(svgItem.svgText || '');
  const [tab, setTab] = useState<'vector' | 'preview' | 'code'>('vector');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSvgCode(svgItem.svgText || '');
  }, [svgItem]);

  const { textNodes, groupNodes } = useMemo(() => {
    if (!svgCode.trim()) return { textNodes: [] as ParsedTextNode[], groupNodes: [] as ParsedGroupNode[] };
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgCode, 'image/svg+xml');
      const texts = Array.from(doc.querySelectorAll('text')).map((el, index) => ({
        index,
        text: el.textContent || '',
      }));
      const svgRoot = doc.querySelector('svg');
      const directGroups = svgRoot
        ? Array.from(svgRoot.children).filter((el) => el.tagName.toLowerCase() === 'g')
        : [];
      const groups = directGroups.map((el, index) => ({
        index,
        label: el.getAttribute('id') || el.getAttribute('data-name') || `Groupe #${index + 1}`,
        hidden: el.getAttribute('display') === 'none',
      }));
      return { textNodes: texts, groupNodes: groups };
    } catch {
      return { textNodes: [], groupNodes: [] };
    }
  }, [svgCode]);

  const updateTextNode = (nodeIndex: number, newValue: string) => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgCode, 'image/svg+xml');
      const texts = doc.querySelectorAll('text');
      const target = texts[nodeIndex];
      if (!target) return;

      const tspans = target.querySelectorAll('tspan');
      if (tspans.length === 1) {
        tspans[0].textContent = newValue;
      } else {
        target.textContent = newValue;
      }

      const serialized = new XMLSerializer().serializeToString(doc.documentElement);
      setSvgCode(serialized);
    } catch {
      // ignore invalid intermediate xml
    }
  };

  const toggleGroup = (groupIndex: number) => {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgCode, 'image/svg+xml');
      const svgRoot = doc.querySelector('svg');
      if (!svgRoot) return;
      const directGroups = Array.from(svgRoot.children).filter(
        (el) => el.tagName.toLowerCase() === 'g',
      );
      const target = directGroups[groupIndex];
      if (!target) return;
      if (target.getAttribute('display') === 'none') {
        target.removeAttribute('display');
      } else {
        target.setAttribute('display', 'none');
      }
      const serialized = new XMLSerializer().serializeToString(doc.documentElement);
      setSvgCode(serialized);
    } catch {
      // ignore
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(svgCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const svgDataUrl = useMemo(
    () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgCode)}`,
    [svgCode],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#13151B] p-1">
          <button
            type="button"
            onClick={() => setTab('vector')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              tab === 'vector'
                ? 'bg-violet-500/20 text-violet-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" /> SVG Live
          </button>
          {pngPreview && (
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                tab === 'preview'
                  ? 'bg-violet-500/20 text-violet-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" /> Aperçu PNG
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('code')}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              tab === 'code'
                ? 'bg-violet-500/20 text-violet-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Code2 className="h-3.5 w-3.5" /> Code SVG
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copié' : 'Copier SVG'}
          </button>
          <button
            type="button"
            onClick={() => downloadTextFile(svgCode, `${baseSlug}.svg`, 'image/svg+xml')}
            className="flex items-center gap-1.5 rounded-lg bg-violet-500/20 px-3 py-1.5 text-xs font-medium text-violet-200 ring-1 ring-violet-400/30 hover:bg-violet-500/30"
          >
            <Download className="h-3.5 w-3.5" /> Télécharger .SVG
          </button>
          {pngPreview && (
            <button
              type="button"
              onClick={() =>
                downloadDataUrl(
                  mediaToDataUrl(pngPreview),
                  `${slugifyFilename(projectName, 'nano-banana-3-svg')}-apercu.png`,
                )
              }
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
            >
              <Download className="h-3.5 w-3.5" /> .PNG
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_300px]">
        <div
          className={`flex min-h-[380px] items-center justify-center overflow-hidden rounded-xl border border-white/10 p-4 ${bgClass}`}
        >
          {tab === 'vector' && (
            <img
              src={svgDataUrl}
              alt="SVG multicouche éditable"
              className="max-h-[520px] max-w-full rounded-lg shadow-2xl"
            />
          )}
          {tab === 'preview' && pngPreview && (
            <img
              src={mediaToDataUrl(pngPreview)}
              alt="Aperçu PNG"
              className="max-h-[520px] max-w-full rounded-lg shadow-2xl"
            />
          )}
          {tab === 'code' && (
            <textarea
              value={svgCode}
              onChange={(e) => setSvgCode(e.target.value)}
              spellCheck={false}
              className="h-[460px] w-full resize-none rounded-lg border border-white/10 bg-[#0B0C10] p-3 font-mono text-xs text-violet-200 focus:border-violet-400/50 focus:outline-none"
            />
          )}
        </div>

        <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-[#12141A] p-3">
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Type className="h-3.5 w-3.5 text-violet-400" /> Textes éditables ({textNodes.length})
            </div>
            {textNodes.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Aucun nœud <code className="text-zinc-400">&lt;text&gt;</code> détecté dans ce SVG.
              </p>
            ) : (
              <div className="flex max-h-56 flex-col gap-2 overflow-y-auto pr-1">
                {textNodes.map((node) => (
                  <div key={node.index} className="flex flex-col gap-1">
                    <label className="font-mono text-[10px] text-zinc-500">
                      &lt;text&gt; #{node.index + 1}
                    </label>
                    <input
                      type="text"
                      value={node.text}
                      onChange={(e) => updateTextNode(node.index, e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#191C24] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-400/60 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Layers className="h-3.5 w-3.5 text-violet-400" /> Groupes &lt;g&gt; ({groupNodes.length})
            </div>
            {groupNodes.length === 0 ? (
              <p className="text-xs text-zinc-500">Aucun groupe racine &lt;g&gt;.</p>
            ) : (
              <div className="flex max-h-52 flex-col gap-1.5 overflow-y-auto pr-1">
                {groupNodes.map((g) => (
                  <button
                    key={g.index}
                    type="button"
                    onClick={() => toggleGroup(g.index)}
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      g.hidden
                        ? 'border-white/5 bg-[#12141A] text-zinc-500'
                        : 'border-white/10 bg-[#191C24] text-zinc-200 hover:border-violet-400/40'
                    }`}
                  >
                    <span className="truncate font-mono">{g.label}</span>
                    {g.hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5 text-violet-300" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
