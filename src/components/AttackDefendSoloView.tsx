import { useEffect, useRef, useState } from "react";
import { sampleEntityDeck } from "../engine/sampler.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import { ATTACK_DEFEND_CONFIG, type TwoBucketState } from "../engine/types.ts";
import { isPackCompatibleWithMode } from "../lib/modes.ts";
import { loadEntityPack } from "../lib/packs.ts";
import {
  buildModeUrl,
  generateSeed,
  hasPackVersionMismatch,
  type ModeUrlParams,
} from "../lib/seed.ts";
import { playCue, vibrate } from "../lib/sound.ts";
import { computeSurvivalPercent } from "../room-core/rating.ts";
import type { EntityPoolPack, PackIndexEntry } from "../schemas/pack.ts";
import { useGameStore } from "../store/gameStore.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { ModeShareCardModal } from "./ModeShareCardModal.tsx";
import { AttackDefendArena } from "./modes/AttackDefendArena.tsx";
import { SoundToggle } from "./SoundToggle.tsx";
import { EntityBadge } from "./ui/EntityBadge.tsx";

// >>> TYPES
interface AttackDefendSoloViewProps {
  packs: readonly PackIndexEntry[];
  urlParams: ModeUrlParams;
  onNavigateUrl: (url: string, replace?: boolean) => void;
  onHome: () => void;
}

// >>> COMPONENT
export function AttackDefendSoloView({
  packs,
  urlParams,
  onNavigateUrl,
  onHome,
}: AttackDefendSoloViewProps) {
  const soundEnabled = useGameStore((s) => s.soundEnabled);
  const compatPacks = packs.filter((p) => isPackCompatibleWithMode(p, "attack_defend"));

  const [selectedSlug, setSelectedSlug] = useState(
    urlParams.pack ?? compatPacks[0]?.slug ?? "superheroes",
  );
  const [activePack, setActivePack] = useState<EntityPoolPack | null>(null);
  const [activeSeed, setActiveSeed] = useState<string | null>(null);
  const [versionMismatch, setVersionMismatch] = useState(false);
  const [state, setState] = useState<TwoBucketState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const startedKeyRef = useRef<string | null>(null);

  async function startRound(
    slug: string,
    seed: string,
    requestedVersion: number | null,
    syncUrl: boolean,
  ) {
    setLoading(true);
    setError(null);
    setShareOpen(false);
    try {
      const pack = await loadEntityPack(slug);
      const sampled = sampleEntityDeck(pack, 10, "attack_defend", seed);
      if (!sampled.ok) {
        setError(sampled.error.message);
        setLoading(false);
        return;
      }
      setActivePack(pack);
      setActiveSeed(seed);
      setVersionMismatch(hasPackVersionMismatch(requestedVersion, pack.version));
      setState(
        twoBucketEngine.init(sampled.deck, {
          ...ATTACK_DEFEND_CONFIG,
          basis: pack.basis,
        }),
      );
      setLoading(false);
      playCue("flip", soundEnabled);

      if (syncUrl) {
        startedKeyRef.current = `${pack.slug}|${seed}`;
        onNavigateUrl(buildModeUrl("attack-defend", pack.slug, pack.version, seed), true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load pack.");
      setLoading(false);
    }
  }

  useEffect(() => {
    if (urlParams.pack === null || urlParams.seed === null) return;
    const key = `${urlParams.pack}|${urlParams.seed}`;
    if (startedKeyRef.current === key) return;
    startedKeyRef.current = key;
    void startRound(urlParams.pack, urlParams.seed, urlParams.version, false);
  }, [urlParams]);

  function place(bucket: "keep" | "cut") {
    if (state === null) return;
    const res = twoBucketEngine.reduce(state, { type: "place", bucket });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setError(null);
    const forcedNow = twoBucketEngine.view(state, "solo").forced !== null;
    playCue(forcedNow ? "forced" : "lock", soundEnabled);
    vibrate(18, soundEnabled);
    setState(res.state);
  }

  // >>> SETUP
  if (state === null || activePack === null || activeSeed === null) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 pb-8 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#EF4444]">
              5v5 Tactical Clash
            </div>
            <h1 className="font-display text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink-primary)]">
              Attack vs. Defend
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--ink-secondary)]">
          Ten blind cards. Put five on your shield (
          <strong className="text-[#22C55E]">Defend</strong>) and send five at your door (
          <strong className="text-[#EF4444]">Attack</strong>). No undo.
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
            Pick a Pack
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {compatPacks.map((pack) => {
              const active = selectedSlug === pack.slug;
              return (
                <button
                  key={pack.slug}
                  type="button"
                  onClick={() => setSelectedSlug(pack.slug)}
                  className={`btn-tactile-sm flex flex-col gap-2 rounded-2xl p-3 text-left ${
                    active
                      ? "border-[var(--ink-primary)] bg-[var(--bg-surface-2)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <EntityBadge
                      name={pack.title}
                      packId={pack.slug}
                      accentColor={active ? "#EF4444" : undefined}
                      size="sm"
                    />
                    <span className="font-tabular font-mono text-[10px] font-bold text-[var(--ink-muted)]">
                      {pack.itemCount}
                    </span>
                  </div>
                  <span className="line-clamp-2 font-display text-sm font-extrabold leading-tight text-[var(--ink-primary)]">
                    {pack.title}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {error !== null && (
          <p role="alert" className="text-center font-mono text-xs text-[var(--accent-cut)]">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={loading || compatPacks.length === 0}
          onClick={() => void startRound(selectedSlug, generateSeed(), null, true)}
          className="btn-tactile mt-auto min-h-14 w-full rounded-2xl bg-[var(--accent-brand)] px-4 font-display text-base font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-40"
        >
          {loading ? "Shuffling..." : "Enter 5v5 Arena"}
        </button>
      </div>
    );
  }

  const view = twoBucketEngine.view(state, "solo");

  // >>> RESULTS (SYMMETRICAL 5V5 SHOWDOWN)
  if (view.isOver && view.summary !== null) {
    const survival =
      view.summary.basis === "objective"
        ? computeSurvivalPercent(view.summary.kept, view.summary.cut)
        : null;
    const shareUrl = buildModeUrl("attack-defend", activePack.slug, activePack.version, activeSeed, {
      ...(typeof window !== "undefined" ? { origin: window.location.origin } : {}),
    });

    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-4 px-4 pb-10 pt-4">
        <header className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onHome}
            className="btn-tactile-sm flex h-10 items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            &lt; Hub
          </button>
          <div className="text-center">
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--accent-gold)]">
              5v5 Showdown
            </div>
            <h1 className="font-display text-xl font-extrabold text-[var(--ink-primary)]">
              {activePack.title}
            </h1>
          </div>
          <SoundToggle />
        </header>

        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-center shadow-[0_5px_0_#090807]">
          <p className="font-tabular font-mono text-xs font-bold tracking-widest text-[var(--accent-gold)]">
            {view.summary.sequence.join(" ")}  |  SEED {activeSeed}
          </p>
          {survival !== null ? (
            <p className="font-tabular mt-2 font-display text-3xl font-extrabold text-[#22C55E]">
              {survival}% Survival Estimate
            </p>
          ) : (
            <p className="mt-1.5 font-sans text-xs text-[var(--ink-secondary)]">
              Taste pack: argue with friends about who survives this 5v5.
            </p>
          )}
          <div className="mx-auto mt-4 grid max-w-md grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="btn-tactile min-h-12 rounded-xl bg-[var(--accent-brand)] px-3 font-display text-sm font-extrabold uppercase text-[#161412]"
            >
              Share Card
            </button>
            <button
              type="button"
              onClick={() => void startRound(activePack.slug, generateSeed(), null, true)}
              className="btn-tactile min-h-12 rounded-xl bg-[var(--accent-gold)] px-3 font-display text-sm font-extrabold uppercase text-[#161412]"
            >
              New Seed
            </button>
          </div>
        </section>

        <main className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {[
            { heading: "Defending You", items: view.summary.kept, accent: "#22C55E" },
            { heading: "Coming For You", items: view.summary.cut, accent: "#EF4444" },
          ].map((group) => (
            <section
              key={group.heading}
              className="flex flex-col gap-2 rounded-2xl border bg-[#161412] p-3.5 shadow-[0_5px_0_#090807]"
              style={{ borderColor: `${group.accent}55` }}
            >
              <div className="flex items-center justify-between font-mono text-xs font-bold uppercase tracking-[0.14em]" style={{ color: group.accent }}>
                <span>{group.heading}</span>
                <span>{group.items.length} / 5</span>
              </div>
              {group.items.map((item) => (
                <div
                  key={item.id}
                  className={`flex items-center gap-2.5 rounded-xl border p-2 ${
                    item.sabotage === true
                      ? "border-[#EF4444] bg-[#EF4444]/14"
                      : "border-white/10 bg-[#24211E]"
                  }`}
                >
                  <EntityBadge
                    name={item.name}
                    packId={activePack.slug}
                    tags={item.tags}
                    accentColor={item.sabotage === true ? "#EF4444" : group.accent}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-sm font-extrabold text-[#F5F0E6]">
                      {item.name}
                    </div>
                    {item.subtitle !== undefined && (
                      <div className="truncate font-sans text-xs text-[#A8A095]">
                        {item.subtitle}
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
        </main>

        {shareOpen && (
          <ModeShareCardModal
            data={{
              modeLabel: "Attack vs. Defend",
              packTitle: activePack.title,
              basis: view.summary.basis,
              seed: activeSeed,
              shareUrl,
              headline:
                survival !== null
                  ? `Survival estimate: ${survival}%`
                  : `Sequence: ${view.summary.sequence.join(" ")}`,
              sections: [
                { heading: "Defending you", accent: "emerald", lines: view.summary.kept.map((i) => i.name) },
                { heading: "Coming for you", accent: "crimson", lines: view.summary.cut.map((i) => i.name) },
              ],
            }}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
  }

  // >>> ACTIVE 5V5 ARENA
  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel="Attack vs. Defend"
        modeColor="#EF4444"
        packTitle={activePack.title}
        currentIndex={view.currentIndex + 1}
        totalCount={view.totalItems}
        exitLabel="EXIT"
        confirmExit
        onExit={() => setState(null)}
      />

      {versionMismatch && (
        <div className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]">
          Pack version differs from link; deck may differ.
        </div>
      )}

      <AttackDefendArena
        packId={activePack.slug}
        currentItem={view.currentItem}
        currentIndex={view.currentIndex}
        totalItems={view.totalItems}
        defendItems={view.kept}
        attackItems={view.cut}
        defendCount={view.keepCount}
        attackCount={view.cutCount}
        capacity={view.keepCapacity}
        onAssign={place}
        errorMessage={error}
      />
    </div>
  );
}
