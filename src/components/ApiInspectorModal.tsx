import React, { useState } from 'react';
import { Check, Code2, Copy, Terminal, X } from 'lucide-react';
import {
  generateCurlSnippet,
  generatePythonSnippet,
  generateTypeScriptSnippet,
  type HistoryTurn,
} from '../utils/studio';

interface ApiInspectorModalProps {
  turn: HistoryTurn | null;
  livePayload: Record<string, unknown>;
  onClose: () => void;
}

export const ApiInspectorModal: React.FC<ApiInspectorModalProps> = ({
  turn,
  livePayload,
  onClose,
}) => {
  const [tab, setTab] = useState<'request' | 'response' | 'curl' | 'ts' | 'py'>('request');
  const [copied, setCopied] = useState(false);

  const payloadToShow = turn?.requestPayload || livePayload;

  const content =
    tab === 'request'
      ? JSON.stringify(payloadToShow, null, 2)
      : tab === 'response'
        ? JSON.stringify(turn?.rawResponsePreview || { info: 'Exécutez une requête pour voir la réponse.' }, null, 2)
        : tab === 'curl'
          ? generateCurlSnippet(payloadToShow)
          : tab === 'ts'
            ? generateTypeScriptSnippet(payloadToShow)
            : generatePythonSnippet(payloadToShow);

  const copyContent = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#111319] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Terminal className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">
              Inspecteur Interactions API (<code className="text-amber-300">v1beta/interactions</code>)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0D0F14] px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['request', 'Payload JSON'],
                ['response', 'Réponse API'],
                ['curl', 'cURL'],
                ['ts', 'TypeScript SDK'],
                ['py', 'Python SDK'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  tab === key
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={copyContent}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-200 hover:bg-white/10"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? 'Copié !' : 'Copier'}
          </button>
        </div>

        {turn && (
          <div className="flex flex-wrap items-center gap-3 border-b border-white/10 bg-[#151821] px-5 py-2 font-mono text-[11px] text-zinc-400">
            <span>
              ID: <strong className="text-zinc-200">{turn.interactionId || '—'}</strong>
            </span>
            <span>
              Latence: <strong className="text-amber-300">{(turn.durationMs / 1000).toFixed(2)}s</strong>
            </span>
            <span>
              Médias: <strong className="text-zinc-200">{turn.media.length}</strong>
            </span>
            {turn.executedInBackground && (
              <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                background: true
              </span>
            )}
            <span className="ml-auto flex items-center gap-1 text-emerald-400">
              <Code2 className="h-3 w-3" /> SynthID + C2PA intégrés
            </span>
          </div>
        )}

        <div className="flex-1 overflow-auto p-5">
          <pre className="whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-zinc-200">
            {content}
          </pre>
        </div>
      </div>
    </div>
  );
};
