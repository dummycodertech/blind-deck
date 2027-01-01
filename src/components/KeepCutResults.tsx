import { motion } from "motion/react";
import { useState } from "react";
import type { TwoBucketSummary } from "../engine/types.ts";
import { buildKeepCutUrl } from "../lib/seed.ts";
import { MonogramCard } from "./MonogramCard.tsx";
import { ShareCardModal } from "./ShareCardModal.tsx";
import { SoundToggle } from "./SoundToggle.tsx";

// >>> TYPES
interface KeepCutResultsProps {
  packTitle: string;
  packSlug: string;
  packVersion: number;
  seed: string;
  summary: TwoBucketSummary;
  versionMismatch: boolean;
  requestedVersion: number | null;
  onPlayAgain: () => void;
  onReplaySameSeed: () => void;
  onHome: () => void;
}

// >>> COMPONENT
export function KeepCutResults({
  packTitle,
  packSlug,
  packVersion,
  seed,
  summary,
  versionMismatch,
  requestedVersion,
  onPlayAgain,
  onReplaySameSeed,
  onHome,
}: KeepCutResultsProps) {
  const [shareOpen, setShareOpen] = useState(false);

  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const shareUrl = buildKeepCutUrl(packSlug, packVersion, seed, origin);

  const keptTraps = summary.kept.filter((item) => item.sabotage === true).length;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-4 px-4 pb-8 pt-4">
      {/* >>> HEADER */}
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onHome}
          className="min-h-12 min-w-12 rounded-xl border border-zinc-700 bg-surface px-3 font-mono text-xs font-bold uppercase tracking-wider text-card hover:border-gold"
        >
          &lt; Hub
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
            Final Reveal
          </div>
          <h1 className="truncate font-display text-xl font-extrabold leading-tight text-card">
            {packTitle}
          </h1>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && requestedVersion !== null && (
        <div
          role="status"
          className="rounded-xl border border-gold/60 bg-surface px-3 py-2 text-center font-mono text-xs text-gold"
        >
          Pack v{packVersion} loaded (link asked for v{requestedVersion}); deck may differ.
        </div>
      )}

      {/* >>> SEQUENCE AND SEED CARD */}
      <section className="rounded-2xl border border-zinc-800 bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-zinc-400">
            Choice Sequence
          </span>
          <span className="font-tabular rounded-md bg-canvas px-2 py-0.5 font-mono text-[11px] font-bold text-gold">
            SEED {seed}
          </span>
        </div>

        <div className="mt-2.5 grid grid-cols-10 gap-1">
          {summary.sequence.map((code, idx) => {
            const isKeep = code === "K" || code === "D";
            return (
              <div
                key={idx}
                className={`font-tabular flex h-8 items-center justify-center rounded-md font-mono text-xs font-bold ${
                  isKeep ? "bg-emerald text-canvas" : "bg-crimson text-white"
                }`}
              >
                {code}
              </div>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
          <span className="font-mono">
            Forced picks:{" "}
            <strong className="font-tabular text-card">{summary.forcedCount}</strong>
          </span>
          {keptTraps > 0 && (
            <span className="rounded bg-crimson px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
              Trap Kept x{keptTraps}
            </span>
          )}
        </div>

        {summary.basis === "taste" && (
          <p className="mt-2.5 border-t border-zinc-800 pt-2 text-[11px] text-zinc-400">
            Taste pack: there is no objective score. Traps are deck opinions for laughs.
          </p>
        )}
      </section>

      {/* >>> PRIMARY ACTIONS */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShareOpen(true)}
          className="col-span-2 min-h-14 rounded-xl bg-accent px-4 font-display text-base font-extrabold uppercase tracking-wide text-canvas active:scale-[0.99]"
        >
          Share Card &amp; Seed Link
        </button>
        <button
          type="button"
          onClick={onPlayAgain}
          className="min-h-12 rounded-xl bg-gold px-3 font-display text-sm font-bold text-canvas active:scale-[0.99]"
        >
          New Seed
        </button>
        <button
          type="button"
          onClick={onReplaySameSeed}
          className="min-h-12 rounded-xl border border-zinc-600 bg-surface px-3 font-display text-sm font-bold text-card hover:border-gold active:scale-[0.99]"
        >
          Replay Seed
        </button>
      </div>

      {/* >>> KEPT LIST */}
      <section aria-label="Kept items" className="flex flex-col gap-2">
        <h2 className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.16em] text-emerald">
          <span>Kept</span>
          <span className="font-tabular">{summary.kept.length} / 5</span>
        </h2>
        <div className="flex flex-col gap-2">
          {summary.kept.map((item, idx) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.06, duration: 0.24 }}
            >
              <MonogramCard
                id={item.id}
                name={item.name}
                subtitle={item.subtitle}
                tags={item.tags}
                compact
                highlight={item.sabotage === true ? "trap" : "keep"}
              />
            </motion.div>
          ))}
        </div>
      </section>

      {/* >>> MISSED LIST */}
      <section aria-label="Missed items" className="flex flex-col gap-2">
        <h2 className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.16em] text-crimson">
          <span>Missed</span>
          <span className="font-tabular">{summary.cut.length} / 5</span>
        </h2>
        <div className="flex flex-col gap-2">
          {summary.cut.map((item, idx) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12 + idx * 0.06, duration: 0.24 }}
            >
              <MonogramCard
                id={item.id}
                name={item.name}
                subtitle={item.subtitle}
                tags={item.tags}
                compact
                highlight={item.sabotage === true ? "trap" : "cut"}
              />
            </motion.div>
          ))}
        </div>
      </section>

      {shareOpen && (
        <ShareCardModal
          data={{
            packTitle,
            packBasis: summary.basis,
            seed,
            shareUrl,
            summary,
          }}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
