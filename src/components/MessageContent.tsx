import { Fragment, useEffect, useState } from 'react';
import { Download, ImageOff, Loader2, RotateCcw, Sparkles } from 'lucide-react';
import {
  DAD_ERROR_MESSAGES,
  getImageModeFromUrl,
  isSafeGeneratedImageUrl,
  parseImageDimensionsFromUrl,
  toggleImageModeInUrl,
} from '../lib/meta2Rules';

interface MessageContentProps {
  text: string;
}

interface GeneratedImageCardProps {
  src: string;
  alt: string;
}

function getAspectClassForSrc(src: string): string {
  const dims = parseImageDimensionsFromUrl(src);
  if (!dims) return 'aspect-square';
  if (dims.height > dims.width) return 'aspect-[3/4]';
  if (dims.width > dims.height) return 'aspect-[4/3]';
  return 'aspect-square';
}

async function svgBlobToPngBlob(svgBlob: Blob, width: number, height: number): Promise<Blob> {
  const svgUrl = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode SVG'));
      el.src = svgUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) throw new Error('PNG export failed');
    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

function GeneratedImageCard({ src, alt }: GeneratedImageCardProps) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [retryCount, setRetryCount] = useState(0);
  const [overrideMode, setOverrideMode] = useState<'art' | 'photo' | null>(null);
  const [slowNotice, setSlowNotice] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (status !== 'loading') {
      setSlowNotice(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowNotice(true), 7000);
    return () => window.clearTimeout(timer);
  }, [status, retryCount, overrideMode]);

  if (!isSafeGeneratedImageUrl(src)) {
    return null;
  }

  const aspectClass = getAspectClassForSrc(src);
  const activeMode = overrideMode ?? getImageModeFromUrl(src);
  const baseSrc = overrideMode ? toggleImageModeInUrl(src, overrideMode) : src;
  const effectiveSrc =
    retryCount > 0 ? `${baseSrc}${baseSrc.includes('?') ? '&' : '?'}r=${retryCount}` : baseSrc;

  const handleImageError = () => {
    if (retryCount === 0) {
      window.setTimeout(() => {
        setStatus('loading');
        setRetryCount(1);
      }, 1500);
      return;
    }
    setStatus('error');
  };

  const handleSwitchMode = () => {
    const nextMode: 'art' | 'photo' = activeMode === 'art' ? 'photo' : 'art';
    setStatus('loading');
    setRetryCount(0);
    setOverrideMode(nextMode);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const resp = await fetch(effectiveSrc);
      if (!resp.ok) throw new Error('Could not save image');
      const rawBlob = await resp.blob();
      const safeName =
        alt
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 40) || 'meta2-image';

      let downloadBlob = rawBlob;
      let ext = 'jpg';
      if (rawBlob.type.includes('svg')) {
        const dims = parseImageDimensionsFromUrl(effectiveSrc) ?? { width: 1024, height: 1024 };
        downloadBlob = await svgBlobToPngBlob(rawBlob, dims.width, dims.height);
        ext = 'png';
      } else if (rawBlob.type.includes('png')) {
        ext = 'png';
      } else if (rawBlob.type.includes('webp')) {
        ext = 'webp';
      }

      const objectUrl = URL.createObjectURL(downloadBlob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${safeName}.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch {
      // Ignore silent save failure
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="my-2 rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 max-w-sm">
      <div
        className={`relative ${aspectClass} w-full max-h-[440px] bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden`}
      >
        {status === 'loading' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-4 text-center">
            <Loader2 className="w-6 h-6 animate-spin meta-accent-text" aria-hidden="true" />
            <span>
              {slowNotice
                ? 'Still painting in high detail... hang tight!'
                : activeMode === 'art'
                  ? 'Drawing crisp AI artwork...'
                  : 'Painting high-detail image...'}
            </span>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="flex flex-col items-center justify-center gap-2.5 p-5 text-center">
            <ImageOff className="w-7 h-7 text-slate-400" aria-hidden="true" />
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {DAD_ERROR_MESSAGES.imageFailed}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatus('loading');
                  setRetryCount((n) => n + 1);
                }}
                className="min-h-[38px] px-3.5 rounded-xl meta-accent-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
              {src.startsWith('/api/image?') ? (
                <button
                  type="button"
                  onClick={handleSwitchMode}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 meta-accent-text" aria-hidden="true" />
                  <span>{activeMode === 'art' ? 'Try Photo' : 'Try Art'}</span>
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <img
            key={effectiveSrc}
            src={effectiveSrc}
            alt={alt || 'Generated artwork'}
            loading="lazy"
            onLoad={() => setStatus('loaded')}
            onError={handleImageError}
            className={`w-full h-full object-cover transition-opacity duration-300 ${
              status === 'loaded' ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
      </div>

      {status === 'loaded' ? (
        <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
          <span className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate">
            {alt || 'Generated artwork'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {src.startsWith('/api/image?') ? (
              <button
                type="button"
                onClick={handleSwitchMode}
                aria-label={activeMode === 'art' ? 'Switch to Photo style' : 'Switch to Art style'}
                className="min-h-[34px] px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 meta-accent-text" aria-hidden="true" />
                <span>{activeMode === 'art' ? 'Photo' : 'Art'}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                setStatus('loading');
                setRetryCount((n) => n + 1);
              }}
              aria-label="Reload image"
              className="min-h-[34px] px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              aria-label="Save generated image"
              className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function renderInlineFormatting(line: string, keyPrefix: string) {
  const parts = line.split(/(!\[[^\]]*\]\([^)\s]+\)|\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const imgMatch = part.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && isSafeGeneratedImageUrl(imgMatch[2])) {
      return <GeneratedImageCard key={key} alt={imgMatch[1]} src={imgMatch[2]} />;
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-slate-900 dark:text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700/70 text-slate-800 dark:text-slate-100 font-mono text-[0.875em]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

export function MessageContent({ text }: MessageContentProps) {
  const blocks = text.split(/\n{2,}/);

  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed">
      {blocks.map((block, blockIndex) => {
        const trimmedBlock = block.trim();
        const standaloneImg = trimmedBlock.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
        if (standaloneImg && isSafeGeneratedImageUrl(standaloneImg[2])) {
          return (
            <GeneratedImageCard
              key={blockIndex}
              alt={standaloneImg[1]}
              src={standaloneImg[2]}
            />
          );
        }

        const lines = block.split('\n').map((l) => l.trimEnd());
        const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
        if (nonEmptyLines.length === 0) return null;

        const firstLine = nonEmptyLines[0];
        if (/^#{1,3}\s+/.test(firstLine)) {
          const headingText = firstLine.replace(/^#{1,3}\s+/, '');
          const restLines = nonEmptyLines.slice(1);
          return (
            <div key={blockIndex} className="space-y-2">
              <h3 className="font-display text-[15px] font-semibold text-slate-900 dark:text-slate-100">
                {renderInlineFormatting(headingText, `${blockIndex}-h`)}
              </h3>
              {restLines.length > 0 ? (
                <MessageContent text={restLines.join('\n')} />
              ) : null}
            </div>
          );
        }

        const isBulletList = nonEmptyLines.every((l) => /^\s*[-*]\s+/.test(l));
        const isNumberedList = nonEmptyLines.every((l) => /^\s*\d+\.\s+/.test(l));

        if (isBulletList) {
          return (
            <ul key={blockIndex} className="list-disc pl-5 space-y-1.5">
              {nonEmptyLines.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInlineFormatting(item.replace(/^\s*[-*]\s+/, ''), `${blockIndex}-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (isNumberedList) {
          return (
            <ol key={blockIndex} className="list-decimal pl-5 space-y-1.5">
              {nonEmptyLines.map((item, itemIdx) => (
                <li key={itemIdx}>
                  {renderInlineFormatting(item.replace(/^\s*\d+\.\s+/, ''), `${blockIndex}-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={blockIndex} className="whitespace-pre-wrap">
            {lines.map((line, lineIdx) => (
              <Fragment key={lineIdx}>
                {renderInlineFormatting(line, `${blockIndex}-${lineIdx}`)}
                {lineIdx < lines.length - 1 ? <br /> : null}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
