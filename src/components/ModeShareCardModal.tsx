import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatModeShareText,
  renderModeShareCardToCanvas,
  type ModeShareCardData,
} from "../lib/modeShareCard.ts";
import { canvasToPngBlob, downloadPngBlob } from "../lib/shareCard.ts";

// >>> TYPES
interface ModeShareCardModalProps {
  data: ModeShareCardData;
  onClose: () => void;
}

// >>> CLIPBOARD HELPER
async function tryCopyText(text: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard !== undefined &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// >>> COMPONENT
export function ModeShareCardModal({ data, onClose }: ModeShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  const [renderError, setRenderError] = useState<string | null>(null);
  const [rendering, setRendering] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showTextFallback, setShowTextFallback] = useState(false);

  const shareText = useMemo(() => formatModeShareText(data), [data]);
  const fileName = useMemo(() => {
    const safeMode = data.modeLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const safeTitle = data.packTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return `blind-deck-${safeMode}-${safeTitle}-${data.seed}.png`;
  }, [data.modeLabel, data.packTitle, data.seed]);

  const canShareFiles = useMemo(() => {
    return (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function"
    );
  }, []);

  useEffect(() => {
    let active = true;
    const canvas = canvasRef.current;
    if (canvas === null) return;
    setRendering(true);
    setRenderError(null);
    void renderModeShareCardToCanvas(canvas, data)
      .then(() => {
        if (active) setRendering(false);
      })
      .catch((err) => {
        if (active) {
          setRenderError(err instanceof Error ? err.message : "Could not render share card.");
          setRendering(false);
        }
      });
    return () => {
      active = false;
    };
  }, [data]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSavePng() {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const blob = await canvasToPngBlob(canvas);
    if (blob === null) {
      setStatusMessage("PNG export failed. Copy the link or text below instead.");
      return;
    }
    downloadPngBlob(blob, fileName);
    setStatusMessage("PNG downloaded.");
  }

  async function handleSharePng() {
    const canvas = canvasRef.current;
    if (canvas === null) return;
    const blob = await canvasToPngBlob(canvas);
    if (blob === null) {
      setStatusMessage("PNG export failed. Copy the text below instead.");
      return;
    }
    try {
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${data.modeLabel}: ${data.packTitle}`,
          text: shareText,
          files: [file],
        });
        setStatusMessage("Shared.");
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
    }
    downloadPngBlob(blob, fileName);
    setStatusMessage("Native share unavailable; PNG downloaded.");
  }

  async function handleCopyLink() {
    if (await tryCopyText(data.shareUrl)) {
      setStatusMessage("Seed link copied.");
      return;
    }
    linkInputRef.current?.focus();
    linkInputRef.current?.select();
    setStatusMessage("Select and copy the link field below.");
  }

  async function handleCopyText() {
    if (await tryCopyText(shareText)) {
      setStatusMessage("Summary text copied.");
      return;
    }
    setShowTextFallback(true);
    setStatusMessage("Select and copy the summary text below.");
    window.setTimeout(() => {
      textAreaRef.current?.focus();
      textAreaRef.current?.select();
    }, 0);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share round card"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3"
    >
      <div className="flex max-h-[95dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-2xl border border-zinc-700 bg-surface p-4 text-card shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold tracking-tight">
            Share Card
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share modal"
            className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-canvas px-3 font-mono text-xs font-bold uppercase text-card hover:border-gold"
          >
            Close
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-zinc-800 bg-canvas p-2">
          {renderError !== null ? (
            <p className="p-4 text-sm text-crimson">{renderError}</p>
          ) : (
            <canvas
              ref={canvasRef}
              aria-label="Generated share card preview"
              className="mx-auto block h-auto max-h-[42dvh] w-auto max-w-full rounded-lg"
            />
          )}
          {rendering && renderError === null && (
            <p className="mt-2 text-center font-mono text-xs text-zinc-400">
              Rendering card...
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={rendering || renderError !== null}
            onClick={() => void handleSavePng()}
            className={`min-h-12 rounded-xl bg-accent px-3 font-display text-sm font-bold text-canvas disabled:opacity-50 ${canShareFiles ? "" : "col-span-2"}`}
          >
            Save PNG
          </button>
          {canShareFiles && (
            <button
              type="button"
              disabled={rendering || renderError !== null}
              onClick={() => void handleSharePng()}
              className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas disabled:opacity-50"
            >
              Share PNG
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="min-h-12 rounded-xl border border-zinc-600 bg-canvas px-3 font-display text-sm font-bold text-card hover:border-gold"
          >
            Copy Link
          </button>
          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="min-h-12 rounded-xl border border-zinc-600 bg-canvas px-3 font-display text-sm font-bold text-card hover:border-gold"
          >
            Copy Text
          </button>
        </div>

        <input
          ref={linkInputRef}
          type="text"
          readOnly
          aria-label="Same-deck seed link"
          value={data.shareUrl}
          onFocus={(event) => event.currentTarget.select()}
          className="font-tabular min-h-12 w-full rounded-xl border border-zinc-700 bg-canvas px-3 font-mono text-xs text-card"
        />

        {showTextFallback && (
          <textarea
            ref={textAreaRef}
            readOnly
            aria-label="Plain-text summary"
            rows={5}
            value={shareText}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full rounded-xl border border-zinc-700 bg-canvas p-3 font-mono text-xs text-card"
          />
        )}

        <div aria-live="polite" className="min-h-5 text-center font-mono text-xs text-gold">
          {statusMessage ?? ""}
        </div>
      </div>
    </div>
  );
}
