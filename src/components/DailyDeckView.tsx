import { useEffect, useRef, useState } from "react";
import { sampleEntityDeck } from "../engine/sampler.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import {
  KEEP_CUT_CONFIG,
  type TwoBucketId,
  type TwoBucketState,
} from "../engine/types.ts";
import {
  formatDailyResultText,
  getDailyDateString,
  loadDailyProgress,
  resolveDailyProgressForToday,
  saveDailyProgress,
  selectDailyPack,
} from "../lib/daily.ts";
import { loadEntityPack } from "../lib/packs.ts";
import { buildKeepCutUrl } from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { KeepCutGame } from "./KeepCutGame.tsx";
import { ResultSharePoster } from "./share/ResultSharePoster.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface DailyDeckViewProps {
  packs: readonly PackIndexEntry[];
  onHome: () => void;
}

// >>> COMPONENT
export function DailyDeckView({ packs, onHome }: DailyDeckViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const copyInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dailyDate, setDailyDate] = useState<string>("");
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [gameState, setGameState] = useState<TwoBucketState | null>(null);
  const [choices, setChoices] = useState<TwoBucketId[]>([]);
  const [lastActionError, setLastActionError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (packs.length === 0) {
      return;
    }

    let cancelled = false;

    async function hydrateDaily() {
      setLoading(true);
      setError(null);

      const today = getDailyDateString(new Date());
      const saved = resolveDailyProgressForToday(loadDailyProgress(), today);

      const targetDate = saved !== null ? saved.date : today;
      const targetPackEntry =
        saved !== null
          ? packs.find((p) => p.slug === saved.packSlug) ?? selectDailyPack(packs, targetDate)
          : selectDailyPack(packs, targetDate);

      if (targetPackEntry === null) {
        if (!cancelled) {
          setError("No curated packs available for Daily Deck.");
          setLoading(false);
        }
        return;
      }

      try {
        const pack = await loadEntityPack(targetPackEntry.slug);
        if (cancelled) return;

        const sampled = sampleEntityDeck(pack, 10, "keep_cut", targetDate);
        if (!sampled.ok) {
          setError(sampled.error.message);
          setLoading(false);
          return;
        }

        let state = twoBucketEngine.init(sampled.deck, {
          ...KEEP_CUT_CONFIG,
          basis: pack.basis,
        });
        const replayed: TwoBucketId[] = [];

        if (saved !== null) {
          for (const bucket of saved.choices) {
            const next = twoBucketEngine.reduce(state, { type: "place", bucket });
            if (next.ok) {
              state = next.state;
              replayed.push(bucket);
            }
          }
        }

        setDailyDate(targetDate);
        setActivePack(pack);
        setGameState(state);
        setChoices(replayed);
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load Daily Deck.");
          setLoading(false);
        }
      }
    }

    void hydrateDaily();
    return () => {
      cancelled = true;
    };
  }, [packs]);

  function handlePlace(bucket: TwoBucketId) {
    if (gameState === null || activePack === null) {
      return;
    }

    const result = twoBucketEngine.reduce(gameState, { type: "place", bucket });
    if (!result.ok) {
      setLastActionError(result.error.message);
      return;
    }

    const nextView = twoBucketEngine.view(result.state, "daily");
    const nextChoices = [...choices, bucket];

    setGameState(result.state);
    setChoices(nextChoices);
    setLastActionError(null);

    // Save progress after every single pick so refreshing resumes even past midnight.
    saveDailyProgress({
      date: dailyDate,
      packId: activePack.id,
      packSlug: activePack.slug,
      packVersion: activePack.version,
      choices: nextChoices,
      completed: nextView.isOver,
      sequence: nextView.sequence,
    });

    if (nextView.forced !== null) {
      playCue("forced", soundEnabled);
      vibrate([24, 30, 24], soundEnabled);
    } else {
      playCue("lock", soundEnabled);
      vibrate(18, soundEnabled);
    }
  }

  async function handleCopyDaily(text: string) {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard !== undefined &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(text);
        setCopyStatus("Daily result copied.");
        return;
      } catch {
        // Fall through to selectable input fallback.
      }
    }
    copyInputRef.current?.focus();
    copyInputRef.current?.select();
    setCopyStatus("Select and copy the result text below.");
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
          Daily Deck
        </p>
        <p className="font-display text-xl font-bold text-card">
          Loading today&apos;s 10 cards...
        </p>
      </div>
    );
  }

  if (error !== null || activePack === null || gameState === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="font-display text-2xl font-extrabold text-card">
          Daily Deck unavailable
        </h1>
        <p className="text-sm text-zinc-400">{error ?? "Could not load Daily Deck."}</p>
        <button
          type="button"
          onClick={onHome}
          className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas"
        >
          Back to Hub
        </button>
      </div>
    );
  }

  const view = twoBucketEngine.view(gameState, "daily");
  if (!view.isOver || view.summary === null) {
    return (
      <KeepCutGame
        packTitle={activePack.title}
        packSlug={activePack.slug}
        modeLabel={`DAILY DECK | ${dailyDate}`}
        modeColor="#F5C438"
        view={view}
        versionMismatch={false}
        requestedVersion={null}
        loadedVersion={activePack.version}
        lastActionError={lastActionError}
        onPlace={handlePlace}
        onHome={onHome}
      />
    );
  }

  const dailyText = formatDailyResultText(dailyDate, view.summary.sequence);
  const origin = typeof window !== "undefined" ? window.location.origin : undefined;
  const shareUrl = buildKeepCutUrl(
    activePack.slug,
    activePack.version,
    dailyDate,
    origin,
  );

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
        <div className="text-center">
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5C438]">
            Daily Deck ({dailyDate})
          </div>
          <h1 className="font-display text-xl font-extrabold text-[var(--ink-primary)]">
            {activePack.title}
          </h1>
        </div>
        <SoundToggle />
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-start">
        <ResultSharePoster
          packTitle={activePack.title}
          packId={activePack.slug}
          seed={dailyDate}
          shareUrl={shareUrl}
          subtitle={`DAILY ${dailyDate}`}
          model={{ kind: "keep_cut", summary: view.summary, dailyDate }}
          onSwitchMode={onHome}
        />

        <div className="flex flex-col gap-4">
          <section className="rounded-2xl border border-[#F5C438]/50 bg-[var(--bg-surface)] p-4">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#F5C438]">
              Locked For Today (Share Text)
            </p>
            <input
              ref={copyInputRef}
              type="text"
              readOnly
              aria-label="Daily result text"
              value={dailyText}
              onFocus={(event) => event.currentTarget.select()}
              className="font-tabular mt-2 min-h-11 w-full rounded-xl border border-white/12 bg-[var(--bg-canvas)] px-3 font-mono text-xs font-bold text-[var(--ink-primary)]"
            />
            <button
              type="button"
              onClick={() => void handleCopyDaily(dailyText)}
              className="btn-tactile mt-2.5 min-h-11 w-full rounded-xl bg-[#F5C438] px-3 font-display text-sm font-extrabold uppercase text-[#161412]"
            >
              Copy Daily Text
            </button>
            {copyStatus !== null && (
              <p aria-live="polite" className="mt-1.5 text-center font-mono text-xs text-[#F5C438]">
                {copyStatus}
              </p>
            )}
          </section>

          {[
            { heading: "Kept (5)", items: view.summary.kept, color: "#22C55E", strike: false },
            { heading: "Missed (5)", items: view.summary.cut, color: "#EF4444", strike: true },
          ].map((group) => (
            <section
              key={group.heading}
              className="flex flex-col gap-2 rounded-2xl border bg-[#161412] p-3.5"
              style={{ borderColor: `${group.color}40` }}
            >
              <h2 className="font-mono text-xs font-bold uppercase tracking-[0.14em]" style={{ color: group.color }}>
                {group.heading}
              </h2>
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 ${
                    item.sabotage === true ? "border-[#EF4444] bg-[#EF4444]/14" : "border-white/10 bg-[#24211E]"
                  } ${group.strike ? "opacity-75" : ""}`}
                >
                  <EntityBadge name={item.name} packId={activePack.slug} tags={item.tags} accentColor={item.sabotage === true ? "#EF4444" : group.color} size="xs" />
                  <span className={`truncate font-display text-sm font-extrabold text-[#F5F0E6] ${group.strike ? "line-through" : ""}`}>
                    {item.name}
                  </span>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
