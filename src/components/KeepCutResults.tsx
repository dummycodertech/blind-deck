import type { TwoBucketSummary } from "../engine/types.ts";
import { buildKeepCutUrl } from "../lib/seed.ts";
import { ResultSharePoster } from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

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
  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const shareUrl = buildKeepCutUrl(packSlug, packVersion, seed, origin);
  const keptTraps = summary.kept.filter((item) => item.sabotage === true).length;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-5 px-4 pb-10 pt-4">
      <header className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onHome}
          className="btn-tactile-sm flex h-10 items-center rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
        >
          &lt; Hub
        </button>
        <div className="min-w-0 flex-1 text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#22C55E]">
            Final Reveal
          </div>
          <h1 className="truncate font-display text-xl font-extrabold text-[var(--ink-primary)]">
            {packTitle}
          </h1>
        </div>
        <SoundToggle />
      </header>

      {versionMismatch && requestedVersion !== null && (
        <div
          role="status"
          className="rounded-xl border border-[#F5C438]/60 bg-[#1B1917] px-3 py-2 text-center font-mono text-xs text-[#F5C438]"
        >
          Pack v{packVersion} loaded (link asked for v{requestedVersion}); deck may differ.
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
        <ResultSharePoster
          packTitle={packTitle}
          packId={packSlug}
          seed={seed}
          shareUrl={shareUrl}
          subtitle={`${summary.sequence.join(" ")}${keptTraps > 0 ? ` | TRAP x${keptTraps}` : ""}`}
          model={{ kind: "keep_cut", summary }}
          onPlayAgain={onPlayAgain}
          playAgainLabel="New Seed"
          onSwitchMode={onHome}
        />

        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#A8A095]">
                Choice Sequence
              </span>
              <button
                type="button"
                onClick={onReplaySameSeed}
                className="btn-tactile-sm h-8 rounded-lg bg-[var(--bg-surface-2)] px-2.5 font-mono text-[10px] font-bold uppercase text-[var(--ink-primary)]"
              >
                Replay Seed
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-10 gap-1">
              {summary.sequence.map((code, idx) => {
                const isKeep = code === "K" || code === "D";
                return (
                  <div
                    key={idx}
                    className={`font-tabular flex h-8 items-center justify-center rounded-md font-mono text-xs font-bold ${
                      isKeep ? "bg-[#22C55E] text-[#161412]" : "bg-[#EF4444] text-white"
                    }`}
                  >
                    {code}
                  </div>
                );
              })}
            </div>
            <div className="mt-2.5 flex items-center justify-between font-mono text-[10px] text-[#A8A095]">
              <span>Forced picks: <strong className="font-tabular text-[#F5F0E6]">{summary.forcedCount}</strong></span>
              {summary.basis === "taste" && <span>Opinion deck, not fact</span>}
            </div>
          </section>

          {[
            { heading: "My Starting 5 (Kept)", items: summary.kept, color: "#22C55E", strike: false },
            { heading: "Cut Forever", items: summary.cut, color: "#EF4444", strike: true },
          ].map((group) => (
            <section
              key={group.heading}
              className="flex flex-col gap-2 rounded-2xl border bg-[#161412] p-3.5"
              style={{ borderColor: `${group.color}40` }}
            >
              <h2 className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.14em]" style={{ color: group.color }}>
                <span>{group.heading}</span>
                <span className="font-tabular">{group.items.length} / 5</span>
              </h2>
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 ${
                    item.sabotage === true
                      ? "border-[#EF4444] bg-[#EF4444]/14"
                      : "border-white/10 bg-[#24211E]"
                  } ${group.strike ? "opacity-75" : ""}`}
                >
                  <EntityBadge
                    name={item.name}
                    packId={packSlug}
                    tags={item.tags}
                    image={item.image}
                    accentColor={item.sabotage === true ? "#EF4444" : group.color}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className={`truncate font-display text-sm font-extrabold text-[#F5F0E6] ${group.strike ? "line-through" : ""}`}>
                      {item.name}
                    </div>
                    {item.subtitle !== undefined && (
                      <div className="truncate font-sans text-xs text-[#A8A095]">
                        {item.subtitle}
                      </div>
                    )}
                    {(item.catch ?? item.revealNote) !== undefined && (
                      <div className="mt-0.5 font-sans text-xs font-medium text-[#FCA5A5]">
                        Catch: {item.catch ?? item.revealNote}
                      </div>
                    )}
                  </div>
                  {item.sabotage === true && (
                    <span className="shrink-0 rounded bg-[#EF4444] px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-white">
                      TRAP
                    </span>
                  )}
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
