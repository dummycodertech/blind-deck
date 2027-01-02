import { toBlob, toPng } from "html-to-image";
import { useRef, useState } from "react";
import { getBudgetMissionVerdict } from "../../data/packs/classicScenarioAdapter.ts";
import type {
  AuctionPlayerSummary,
  BriefcaseSummary,
  BudgetSummary,
  PlacementSummary,
  TwoBucketSummary,
} from "../../engine/types.ts";
import { TIER_LIST_COLORS, type TierLetter } from "../../styles/palette.ts";
import { getPriceTagStyle } from "../modes/BudgetBuilderMarket.tsx";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> TYPES
export type ResultPosterModel =
  | { kind: "tier_list"; summary: PlacementSummary; modeLabel: string }
  | { kind: "ranking"; summary: PlacementSummary; modeLabel: string }
  | { kind: "attack_defend"; summary: TwoBucketSummary; survivalPercent?: number | null }
  | { kind: "keep_cut"; summary: TwoBucketSummary; dailyDate?: string | null }
  | { kind: "auction"; playerName: string; summary: AuctionPlayerSummary; bidding: "open" | "sealed" }
  | { kind: "budget"; summary: BudgetSummary }
  | { kind: "briefcase"; summary: BriefcaseSummary };

export interface ResultSharePosterProps {
  packTitle: string;
  packId: string;
  seed: string;
  shareUrl: string;
  model: ResultPosterModel;
  subtitle?: string | undefined;
  onPlayAgain?: (() => void) | undefined;
  playAgainLabel?: string | undefined;
  onSwitchMode?: (() => void) | undefined;
}

type PosterFormat = "story" | "square";

function getTierColor(label: string): string {
  const key = label.trim().toUpperCase();
  if (key in TIER_LIST_COLORS) {
    return TIER_LIST_COLORS[key as TierLetter];
  }
  return "#8B7BFF";
}

function getRankColor(rank: number): { bg: string; ink: string } {
  if (rank === 1) return { bg: "#F5C438", ink: "#161412" };
  if (rank === 2) return { bg: "#CBD5E1", ink: "#161412" };
  if (rank === 3) return { bg: "#D97706", ink: "#161412" };
  return { bg: "#2A2724", ink: "#F5F0E6" };
}

function sanitizeFileSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "blind-deck";
}

// >>> POSTER INNER BODY
function PosterBody({
  model,
  packId,
  compact,
}: {
  model: ResultPosterModel;
  packId: string;
  compact: boolean;
}) {
  if (model.kind === "tier_list") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-1">
        {model.summary.slots.map((slot) => {
          const color = getTierColor(slot.label);
          return (
            <div key={slot.id} className="flex min-h-[34px] items-stretch overflow-hidden rounded-lg border border-black/40">
              <div
                className="flex w-9 shrink-0 items-center justify-center font-display text-base font-extrabold text-[#161412]"
                style={{ backgroundColor: color }}
              >
                {slot.label}
              </div>
              <div className="flex flex-1 flex-wrap items-center gap-1 bg-[#1E1C1A] px-1.5 py-1">
                {slot.items.length === 0 ? (
                  <span className="font-mono text-[8px] uppercase text-[#6E685F]">-</span>
                ) : (
                  slot.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-1 rounded bg-[#2A2622] py-0.5 pl-0.5 pr-1.5"
                    >
                      <EntityBadge name={item.name} packId={packId} image={item.image} accentColor={color} size="xs" />
                      <span className="max-w-[82px] truncate font-sans text-[9px] font-bold text-[#F5F0E6]">
                        {item.name}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (model.kind === "ranking") {
    const isTop10 = model.summary.slots.length > 5;
    return (
      <div
        className={`flex flex-1 flex-col justify-center ${
          isTop10 ? (compact ? "grid grid-cols-2 gap-1" : "gap-1") : "gap-2"
        }`}
      >
        {model.summary.slots.map((slot, idx) => {
          const rank = Number.parseInt(slot.id, 10) || idx + 1;
          const badge = getRankColor(rank);
          const item = slot.items[0] ?? null;
          return (
            <div
              key={slot.id}
              className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#1F1C19] px-2 py-1"
            >
              <span
                className="font-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded font-display text-xs font-extrabold"
                style={{ backgroundColor: badge.bg, color: badge.ink }}
              >
                {rank}
              </span>
              {item !== null ? (
                <>
                  {!compact && (
                    <EntityBadge
                      name={item.name}
                      packId={packId}
                      image={item.image}
                      accentColor={rank <= 3 ? badge.bg : undefined}
                      size="xs"
                    />
                  )}
                  <span className="truncate font-display text-[11px] font-extrabold text-[#F5F0E6]">
                    {item.name}
                  </span>
                </>
              ) : (
                <span className="font-mono text-[9px] text-[#6E685F]">-</span>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  if (model.kind === "attack_defend") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-1.5">
          <div className="flex flex-col gap-1">
            <span className="rounded bg-[#22C55E]/20 px-1.5 py-0.5 text-center font-mono text-[8px] font-bold uppercase text-[#22C55E]">
              Defend (5)
            </span>
            {model.summary.kept.map((item) => (
              <div key={item.id} className="flex items-center gap-1 rounded-md border-l-2 border-[#22C55E] bg-[#1F1C19] p-1">
                <EntityBadge name={item.name} packId={packId} image={item.image} accentColor="#22C55E" size="xs" />
                <span className="truncate font-display text-[9px] font-extrabold text-[#F5F0E6]">
                  {item.name}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-col items-center justify-center">
            <span className="h-full w-[1px] bg-white/12" />
            <span className="my-1 rounded-full border border-white/20 bg-[#121110] px-1.5 py-1 font-display text-[9px] font-extrabold text-[#F5F0E6]">
              VS
            </span>
            <span className="h-full w-[1px] bg-white/12" />
          </div>

          <div className="flex flex-col gap-1">
            <span className="rounded bg-[#EF4444]/20 px-1.5 py-0.5 text-center font-mono text-[8px] font-bold uppercase text-[#EF4444]">
              Attack (5)
            </span>
            {model.summary.cut.map((item) => (
              <div key={item.id} className="flex flex-row-reverse items-center gap-1 rounded-md border-r-2 border-[#EF4444] bg-[#1F1C19] p-1 text-right">
                <EntityBadge name={item.name} packId={packId} image={item.image} accentColor="#EF4444" size="xs" />
                <span className="truncate font-display text-[9px] font-extrabold text-[#F5F0E6]">
                  {item.name}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="text-center font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#F5C438]">
          {model.survivalPercent != null
            ? `Survival Estimate: ${model.survivalPercent}%`
            : "Can You Survive This 5v5?"}
        </div>
      </div>
    );
  }

  if (model.kind === "keep_cut") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-2.5">
        <div className="rounded-xl border border-[#22C55E]/40 bg-[#1A211C] p-2">
          <div className="mb-1.5 flex items-center justify-between font-mono text-[9px] font-bold uppercase tracking-wider text-[#22C55E]">
            <span>My Starting 5</span>
            {model.dailyDate != null && (
              <span className="text-[#F5C438]">Daily {model.dailyDate}</span>
            )}
          </div>
          <div className="flex flex-col gap-1">
            {model.summary.kept.map((item) => (
              <div key={item.id} className="flex items-center gap-2 rounded-md bg-[#24211E] px-1.5 py-1">
                <EntityBadge name={item.name} packId={packId} image={item.image} accentColor="#22C55E" size="xs" />
                <span className="truncate font-display text-[11px] font-extrabold text-[#F5F0E6]">
                  {item.name}
                </span>
                {item.sabotage === true && (
                  <span className="ml-auto rounded bg-[#EF4444] px-1 font-mono text-[7px] font-bold uppercase text-white">
                    TRAP
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#EF4444]/30 bg-[#1A1515] p-2">
          <div className="mb-1 font-mono text-[8px] font-bold uppercase tracking-wider text-[#EF4444]">
            Cut Forever
          </div>
          <div className="flex flex-wrap gap-1">
            {model.summary.cut.map((item) => (
              <span
                key={item.id}
                className="rounded border border-[#EF4444]/25 bg-[#161412] px-1.5 py-0.5 font-sans text-[9px] font-medium text-[#A8A095] line-through"
              >
                {item.name}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (model.kind === "auction") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-2">
        <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase text-[#F5C438]">
          <span>My $20 Squad ({model.playerName})</span>
          <span className="font-tabular">Left ${model.summary.remainingBudget}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {model.summary.roster.map((entry) => (
            <div key={entry.item.id} className="flex items-center gap-2 rounded-lg border border-[#F5C438]/25 bg-[#1F1C19] p-1.5">
              <EntityBadge name={entry.item.name} packId={packId} image={entry.item.image} accentColor="#F5C438" size="xs" />
              <span className="min-w-0 flex-1 truncate font-display text-[11px] font-extrabold text-[#F5F0E6]">
                {entry.item.name}
              </span>
              <span className="font-tabular rounded bg-[#F5C438] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#161412]">
                ${entry.price}
              </span>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-white/10 pt-1.5 font-mono text-[10px] font-bold text-[#A8A095]">
          <span>Spent ${model.summary.totalSpend}/20</span>
          <span className="text-[#F5C438]">Rating {model.summary.deckRating}</span>
        </div>
      </div>
    );
  }

  if (model.kind === "budget") {
    return (
      <div className="flex flex-1 flex-col justify-center gap-2">
        <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase text-[#C084FC]">
          <span>${model.summary.startingBudget} Build</span>
          <span className="font-tabular">Spent ${model.summary.totalSpend}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {model.summary.picks.map((pick) => {
            const tag = getPriceTagStyle(pick.option.cost);
            return (
              <div key={pick.slotId} className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#1F1C19] p-1.5">
                <EntityBadge name={pick.option.name} packId={packId} image={pick.option.image} accentColor={tag.bg} size="xs" />
                <div className="min-w-0 flex-1">
                  <div className="font-mono text-[8px] uppercase text-[#A8A095]">{pick.label}</div>
                  <div className="truncate font-display text-[11px] font-extrabold text-[#F5F0E6]">
                    {pick.option.name}
                  </div>
                </div>
                <span
                  className="font-tabular rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                  style={{ backgroundColor: tag.bg, color: tag.ink }}
                >
                  {tag.label}
                </span>
              </div>
            );
          })}
        </div>
        {model.summary.totalPower !== null && (() => {
          const verdict = getBudgetMissionVerdict(model.summary.totalPower);
          return (
            <div className="flex flex-col items-center gap-0.5 border-t border-white/10 pt-1.5 font-mono text-[10px] font-bold uppercase">
              <span style={{ color: verdict.accent }}>{verdict.label}</span>
              <span className="text-[#A8A095]">Power Score: {model.summary.totalPower}</span>
            </div>
          );
        })()}
      </div>
    );
  }

  // briefcase
  return (
    <div className="flex flex-1 flex-col justify-center gap-2">
      <div className="flex items-center justify-between font-mono text-[9px] font-bold uppercase text-[#38BDF8]">
        <span>Vault Haul</span>
        <span className="font-tabular">Total ${model.summary.totalCost}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {model.summary.rounds.map((r) => {
          const picked = r.cases.find((c) => c.caseIndex === r.lockedCaseIndex);
          const original = r.cases.find((c) => c.caseIndex === r.originalCaseIndex);
          const didSwap = r.swappedCaseIndex !== null;
          return (
            <div key={r.slotId} className="flex items-center gap-2 rounded-lg border border-[#38BDF8]/30 bg-[#1A1F24] p-1.5">
              <EntityBadge
                name={picked?.option.name ?? "?"}
                packId={packId}
                image={picked?.option.image}
                accentColor="#38BDF8"
                size="xs"
              />
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[8px] uppercase text-[#38BDF8]">
                  {r.label}
                </div>
                <div className="truncate font-display text-[11px] font-extrabold text-[#F5F0E6]">
                  {picked?.option.name ?? "None"}
                </div>
                {didSwap && original !== undefined && (
                  <div className="truncate font-mono text-[8px] uppercase text-[#F5C438]/90">
                    Swapped from {original.option.name}
                  </div>
                )}
              </div>
              {picked !== undefined && (
                <span className="font-tabular font-mono text-[10px] font-bold text-[#F5C438]">
                  ${picked.option.cost}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// >>> HEADER LABEL
function getPosterModeBadge(model: ResultPosterModel): { label: string; color: string } {
  if (model.kind === "tier_list" || model.kind === "ranking") {
    return { label: model.modeLabel, color: "#FF9A3D" };
  }
  if (model.kind === "attack_defend") return { label: "5v5 Clash", color: "#EF4444" };
  if (model.kind === "keep_cut") return { label: model.dailyDate != null ? "Daily Deck" : "Keep 5 / Cut 5", color: "#22C55E" };
  if (model.kind === "auction") return { label: "Blind $20 Auction", color: "#F5C438" };
  if (model.kind === "budget") return { label: "Budget Builder", color: "#A855F7" };
  return { label: "Pick A Case", color: "#38BDF8" };
}

// >>> COMPONENT
export function ResultSharePoster({
  packTitle,
  packId,
  seed,
  shareUrl,
  model,
  subtitle,
  onPlayAgain,
  playAgainLabel = "Play Again",
  onSwitchMode,
}: ResultSharePosterProps) {
  const posterRef = useRef<HTMLDivElement | null>(null);
  const [format, setFormat] = useState<PosterFormat>("story");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const badge = getPosterModeBadge(model);
  const isStory = format === "story";

  async function waitFonts() {
    if (typeof document !== "undefined" && document.fonts !== undefined) {
      await document.fonts.ready;
    }
  }

  async function waitImagesDecoded(root: HTMLElement) {
    const imgs = Array.from(root.querySelectorAll("img"));
    await Promise.all(
      imgs.map(async (img) => {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const done = () => resolve();
            img.addEventListener("load", done, { once: true });
            img.addEventListener("error", done, { once: true });
          });
        }
        if (typeof img.decode === "function") {
          await img.decode().catch(() => {});
        }
      }),
    );
  }

  async function handleDownloadPng() {
    const node = posterRef.current;
    if (node === null) return;
    setBusy(true);
    setStatus(null);
    try {
      await waitFonts();
      await waitImagesDecoded(node);
      const dataUrl = await toPng(node, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: "#121110",
      });
      const anchor = document.createElement("a");
      anchor.href = dataUrl;
      anchor.download = `blind-deck-${sanitizeFileSlug(packTitle)}-${seed}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setStatus("PNG downloaded.");
    } catch {
      setStatus("Could not export PNG in this browser.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyImage() {
    const node = posterRef.current;
    if (node === null) return;
    setBusy(true);
    setStatus(null);
    try {
      if (
        typeof navigator === "undefined" ||
        navigator.clipboard === undefined ||
        typeof ClipboardItem === "undefined"
      ) {
        setStatus("Image copy not supported here — use Download PNG.");
        return;
      }
      await waitFonts();
      await waitImagesDecoded(node);
      const blob = await toBlob(node, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: "#121110",
      });
      if (blob === null) {
        setStatus("Could not generate image.");
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setStatus("Poster image copied to clipboard.");
    } catch {
      setStatus("Clipboard copy blocked — use Download PNG.");
    } finally {
      setBusy(false);
    }
  }

  async function handleChallengeFriend() {
    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard !== undefined &&
        typeof navigator.clipboard.writeText === "function"
      ) {
        await navigator.clipboard.writeText(shareUrl);
        setStatus("Challenge link copied! Send it to face this exact seed.");
        return;
      }
    } catch {
      // Fallback below
    }
    setStatus(`Seed URL: ${shareUrl}`);
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Format toggle */}
      <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        {(
          [
            { key: "story" as const, label: "9:16 Story" },
            { key: "square" as const, label: "1:1 Square" },
          ]
        ).map((opt) => (
          <button
            key={opt.key}
            type="button"
            aria-pressed={format === opt.key}
            onClick={() => setFormat(opt.key)}
            className={`rounded-lg px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
              format === opt.key
                ? "bg-[var(--ink-primary)] text-[#161412]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Rendered poster frame */}
      <div
        ref={posterRef}
        className={`flex w-full max-w-[340px] flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-[#121110] p-4 shadow-[0_8px_0_#090807] ${
          isStory ? "min-h-[540px]" : "min-h-[340px]"
        }`}
        style={{
          backgroundImage: `radial-gradient(ellipse 85% 45% at 50% -5%, ${badge.color}22, transparent 70%), radial-gradient(rgba(244,239,230,0.05) 1px, transparent 1px)`,
          backgroundSize: "100% 100%, 20px 20px",
        }}
      >
        <header className="mb-2.5 flex items-start justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="min-w-0">
            <span
              className="inline-block rounded px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[#161412]"
              style={{ backgroundColor: badge.color }}
            >
              {badge.label}
            </span>
            <h3 className="mt-1 truncate font-display text-lg font-extrabold leading-tight tracking-[-0.02em] text-[#F5F0E6]">
              {packTitle}
            </h3>
            {subtitle !== undefined && (
              <p className="font-mono text-[9px] uppercase text-[#A8A095]">
                {subtitle}
              </p>
            )}
          </div>
          <EntityBadge name={packTitle} packId={packId} accentColor={badge.color} size="sm" />
        </header>

        <PosterBody model={model} packId={packId} compact={!isStory} />

        <footer className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[#A8A095]">
          <span className="text-[#F5F0E6]">BLIND DECK</span>
          <span className="font-tabular text-[#F5C438]">SEED #{seed}</span>
        </footer>
      </div>

      {/* 3 Primary export / challenge actions */}
      <div className="grid w-full max-w-[340px] grid-cols-2 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleDownloadPng()}
          className="btn-tactile h-11 rounded-xl bg-[var(--accent-brand)] px-3 font-display text-xs font-extrabold uppercase tracking-wide text-[#161412] disabled:opacity-50"
        >
          {busy ? "Exporting..." : "Download PNG"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleCopyImage()}
          className="btn-tactile h-11 rounded-xl bg-[var(--bg-surface-2)] px-3 font-display text-xs font-extrabold uppercase tracking-wide text-[var(--ink-primary)] disabled:opacity-50"
        >
          Copy Image
        </button>
        <button
          type="button"
          onClick={() => void handleChallengeFriend()}
          className="btn-tactile col-span-2 h-11 rounded-xl bg-[var(--accent-gold)] px-3 font-display text-xs font-extrabold uppercase tracking-wide text-[#161412]"
        >
          Challenge Friend (Same Seed)
        </button>
        {onPlayAgain !== undefined && (
          <button
            type="button"
            onClick={onPlayAgain}
            className={`btn-tactile-sm h-10 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-primary)] ${
              onSwitchMode === undefined ? "col-span-2" : ""
            }`}
          >
            {playAgainLabel}
          </button>
        )}
        {onSwitchMode !== undefined && (
          <button
            type="button"
            onClick={onSwitchMode}
            className="btn-tactile-sm h-10 rounded-xl bg-[var(--bg-surface)] px-3 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]"
          >
            Switch Mode
          </button>
        )}
      </div>

      {status !== null && (
        <p aria-live="polite" className="text-center font-mono text-[11px] text-[var(--accent-gold)]">
          {status}
        </p>
      )}
    </div>
  );
}
