import { useEffect, useMemo, useRef, useState } from "react";
import {
  fuseHybridResults,
  getSemanticSearchClient,
  type HybridSearchResult,
  type SemanticSearchHit,
  type SemanticWorkerStatus,
} from "../../search/hybridSearch.ts";
import { createLexicalIndex } from "../../search/lexicalSearch.ts";
import {
  PACK_CATEGORY_LIST,
  type PackCategory,
  type PackManifest,
} from "../../types/pack.ts";
import { EntityBadge } from "../ui/EntityBadge.tsx";

// >>> QUICK VIBE SUGGESTIONS
const QUICK_VIBE_CHIPS: readonly string[] = [
  "desi classics",
  "Attack vs Defend",
  "late night food",
  "childhood nostalgia",
  "90s icons",
] as const;

// >>> CATEGORY LABEL HELPER
function getCategoryLabel(category: PackCategory): string {
  const found = PACK_CATEGORY_LIST.find((entry) => entry.key === category);
  return found !== undefined ? found.label : category;
}

// >>> HOOK: HYBRID LEXICAL + SEMANTIC SEARCH
export function useHybridPackSearch(
  manifests: readonly PackManifest[],
  query: string,
): {
  results: HybridSearchResult[];
  semanticStatus: SemanticWorkerStatus;
  warmSemantic: (force?: boolean) => void;
} {
  const lexicalIndex = useMemo(() => createLexicalIndex(manifests), [manifests]);
  const client = useMemo(() => getSemanticSearchClient(), []);

  const [semanticStatus, setSemanticStatus] = useState<SemanticWorkerStatus>(() =>
    client.getStatus(),
  );
  const [semanticState, setSemanticState] = useState<{
    query: string;
    hits: SemanticSearchHit[];
  }>({ query: "", hits: [] });

  const latestRequestRef = useRef<{ requestId: number; query: string }>({
    requestId: -1,
    query: "",
  });

  useEffect(() => {
    const offStatus = client.onStatus((next) => setSemanticStatus(next));
    const offResults = client.onResults((requestId, hits) => {
      if (requestId !== latestRequestRef.current.requestId) return;
      setSemanticState({ query: latestRequestRef.current.query, hits });
    });
    return () => {
      offStatus();
      offResults();
    };
  }, [client]);

  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2 || semanticStatus !== "ready") {
      return;
    }
    const requestId = client.query(trimmed);
    latestRequestRef.current = { requestId, query: trimmed };
  }, [client, trimmed, semanticStatus]);

  const results = useMemo<HybridSearchResult[]>(() => {
    if (trimmed.length === 0) {
      return manifests.map((manifest) => ({
        packId: manifest.id,
        manifest,
        score: 0,
        matchReason: "EXACT",
        matchedCards: [],
      }));
    }
    const lexicalHits = lexicalIndex.search(trimmed);
    const activeSemanticHits =
      semanticState.query === trimmed ? semanticState.hits : [];
    return fuseHybridResults(manifests, lexicalHits, activeSemanticHits);
  }, [manifests, lexicalIndex, trimmed, semanticState]);

  function warmSemantic(force = false) {
    client.init(force);
  }

  return { results, semanticStatus, warmSemantic };
}

// >>> SHARED STATUS BADGE
function SearchModeBadge({
  status,
  onEnableDeep,
}: {
  status: SemanticWorkerStatus;
  onEnableDeep: () => void;
}) {
  if (status === "ready") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/15 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[#4ADE80]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E] pulse-dot" />
        Hybrid AI Ready
      </span>
    );
  }
  if (status === "low-memory") {
    return (
      <button
        type="button"
        onClick={onEnableDeep}
        className="shrink-0 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--accent-gold)] hover:bg-[var(--accent-gold)]/20"
      >
        Enable Deep Semantic
      </button>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-[var(--bg-surface-2)] px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--ink-secondary)]">
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === "warming" ? "bg-[var(--accent-gold)] pulse-dot" : "bg-[#F5C438]"
        }`}
      />
      {status === "warming" ? "Warming AI" : "Fast + Vibes"}
    </span>
  );
}

// >>> MATCH REASON BADGE
export function MatchReasonPill({
  reason,
  matchedCards,
}: {
  reason: HybridSearchResult["matchReason"];
  matchedCards: readonly string[];
}) {
  if (reason === "CARD MATCH" && matchedCards.length > 0) {
    return (
      <span className="max-w-[180px] truncate rounded-md border border-[var(--accent-case)]/40 bg-[var(--accent-case)]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--accent-case)]">
        Contains: {matchedCards[0]}
      </span>
    );
  }
  if (reason === "SEMANTIC") {
    return (
      <span className="rounded-md border border-[var(--accent-budget)]/45 bg-[var(--accent-budget)]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#C084FC]">
        Semantic
      </span>
    );
  }
  return (
    <span className="rounded-md border border-[var(--accent-keep)]/40 bg-[var(--accent-keep)]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--accent-keep)]">
      Exact
    </span>
  );
}

// >>> 1. HUB SEARCH BAR + CATEGORY FILTER PILLS
export interface HubPackSearchBarProps {
  query: string;
  onQueryChange: (next: string) => void;
  activeCategory: PackCategory | "all";
  onCategoryChange: (next: PackCategory | "all") => void;
  semanticStatus: SemanticWorkerStatus;
  onWarmSemantic: (force?: boolean) => void;
  onOpenCommandPalette: () => void;
  totalPackCount: number;
}

export function HubPackSearchBar({
  query,
  onQueryChange,
  activeCategory,
  onCategoryChange,
  semanticStatus,
  onWarmSemantic,
  onOpenCommandPalette,
  totalPackCount,
}: HubPackSearchBarProps) {
  const [focused, setFocused] = useState(false);
  const shortcutLabel =
    typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform)
      ? "⌘K"
      : "Ctrl K";

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative flex items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[#141210] px-3 py-2 shadow-[inset_0_2px_6px_rgba(0,0,0,0.45)] focus-within:border-[var(--accent-gold)]">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0 text-[var(--ink-muted)]"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>

        <input
          type="search"
          aria-label="Search packs, cards, or vibes"
          value={query}
          onFocus={() => {
            setFocused(true);
            onWarmSemantic(false);
          }}
          onBlur={() => {
            // Delay slightly so quick-vibe chip clicks register before hiding.
            window.setTimeout(() => setFocused(false), 140);
          }}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={`Search ${totalPackCount} packs, cards, or vibes... e.g. "Virat", "spicy food", "fighting"`}
          className="min-w-0 flex-1 bg-transparent font-sans text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
        />

        {query.length > 0 && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onQueryChange("")}
            className="shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            Clear
          </button>
        )}

        <SearchModeBadge
          status={semanticStatus}
          onEnableDeep={() => onWarmSemantic(true)}
        />

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open command palette search"
          className="hidden shrink-0 items-center gap-1 rounded-lg border border-white/12 bg-[var(--bg-surface)] px-2 py-1 font-mono text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)] sm:inline-flex"
        >
          <span>{shortcutLabel}</span>
          <span className="text-[var(--ink-muted)]">/</span>
        </button>
      </div>

      {/* Quick-vibe suggestion chips when focused and empty */}
      {focused && query.trim().length === 0 && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
            Try:
          </span>
          {QUICK_VIBE_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onQueryChange(chip)}
              className="shrink-0 rounded-lg border border-white/10 bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)]"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {/* Horizontal Category Filter Pills */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {PACK_CATEGORY_LIST.map((cat) => {
          const active = activeCategory === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              aria-pressed={active}
              onClick={() => onCategoryChange(cat.key)}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${
                active
                  ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[#161412]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// >>> 2. INLINE SEARCH INPUT (USED INSIDE QUICK-LAUNCH MODAL)
export function InlinePackSearchInput({
  value,
  onChange,
  onFocus,
  placeholder = "Filter packs, cards, or vibes...",
}: {
  value: string;
  onChange: (next: string) => void;
  onFocus?: () => void;
  placeholder?: string;
}) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[#141210] px-3 py-2 focus-within:border-[var(--accent-gold)]">
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-[var(--ink-muted)]"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        type="search"
        value={value}
        aria-label="Search packs in launcher"
        onFocus={onFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent font-sans text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none sm:text-sm"
      />
      {value.length > 0 && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="font-mono text-[10px] font-bold uppercase text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          Clear
        </button>
      )}
    </div>
  );
}

// >>> 3. GLOBAL COMMAND PALETTE MODAL (Cmd+K / Ctrl+K / /)
export interface PackSearchCommandModalProps {
  manifests: readonly PackManifest[];
  onClose: () => void;
  onSelectPack: (manifest: PackManifest) => void;
}

export function PackSearchCommandModal({
  manifests,
  onClose,
  onSelectPack,
}: PackSearchCommandModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const { results, semanticStatus, warmSemantic } = useHybridPackSearch(
    manifests,
    query,
  );

  useEffect(() => {
    warmSemantic(false);
    inputRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) =>
          results.length === 0 ? 0 : (prev + 1) % results.length,
        );
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) =>
          results.length === 0 ? 0 : (prev - 1 + results.length) % results.length,
        );
        return;
      }
      if (event.key === "Enter" && results.length > 0) {
        const chosen = results[activeIndex] ?? results[0];
        if (chosen !== undefined) {
          event.preventDefault();
          onSelectPack(chosen.manifest);
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [results, activeIndex, onClose, onSelectPack]);

  const showQueryActive = query.trim().length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Global pack search"
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#090807]/82 px-3 pb-4 pt-12 backdrop-blur-[3px] sm:pt-20"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="modal-sheet-in flex max-h-[80dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl">
        {/* Search header */}
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] bg-[#141210] px-4 py-3.5">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder='Search packs, cards, or vibes... ("Virat", "Goku", "desi")'
            aria-label="Command palette pack search"
            className="min-w-0 flex-1 bg-transparent font-sans text-base text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          <SearchModeBadge
            status={semanticStatus}
            onEnableDeep={() => warmSemantic(true)}
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/12 px-2 py-1 font-mono text-[10px] font-bold uppercase text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
          >
            Esc
          </button>
        </div>

        {/* Vibe chips when empty */}
        {!showQueryActive && (
          <div className="no-scrollbar flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
            <span className="shrink-0 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Vibes:
            </span>
            {QUICK_VIBE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setQuery(chip)}
                className="shrink-0 rounded-lg border border-white/10 bg-[#161412] px-2.5 py-1 font-mono text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--accent-gold)]"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        {/* Result rows */}
        <div className="flex-1 overflow-y-auto p-2.5">
          {results.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="font-display text-base font-extrabold text-[var(--ink-primary)]">
                No matching packs found
              </p>
              <p className="mt-1 font-sans text-xs text-[var(--ink-secondary)]">
                Try a card name like &quot;Kohli&quot; or &quot;Goku&quot;, or a vibe like &quot;late night food&quot;.
              </p>
            </div>
          ) : (
            <ul role="listbox" className="flex flex-col gap-1.5">
              {results.map((hit, idx) => {
                const active = idx === activeIndex;
                return (
                  <li key={hit.packId} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onSelectPack(hit.manifest)}
                      className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition-colors ${
                        active
                          ? "border-[var(--accent-gold)] bg-[var(--bg-surface-2)]"
                          : "border-transparent bg-[#161412]/70 hover:bg-[var(--bg-surface-2)]"
                      }`}
                    >
                      <EntityBadge
                        name={hit.manifest.name}
                        packId={hit.manifest.id}
                        image={hit.manifest.coverImage}
                        imageFit={hit.manifest.imageFit}
                        accentColor={hit.manifest.accentColor}
                        size="sm"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-display text-sm font-extrabold text-[var(--ink-primary)] sm:text-base">
                            {hit.manifest.name}
                          </span>
                          {hit.manifest.packKind === "budget_scenario" ? (
                            <span className="font-mono text-[10px] text-[#A8A095]">
                              BUDGET · $15
                            </span>
                          ) : hit.manifest.packKind === "case_scenario" ? (
                            <span className="font-mono text-[10px] text-[#A8A095]">
                              CASES · 4 ROUNDS
                            </span>
                          ) : (
                            <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-[var(--ink-secondary)]">
                              {getCategoryLabel(hit.manifest.category)}
                            </span>
                          )}
                          {showQueryActive && (
                            <MatchReasonPill
                              reason={hit.matchReason}
                              matchedCards={hit.matchedCards}
                            />
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 font-sans text-xs text-[var(--ink-secondary)]">
                          <span className="truncate">{hit.manifest.shortHook}</span>
                          <span className="font-tabular shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                            {hit.manifest.cardCount}{" "}
                            {hit.manifest.modeType === "slot_blueprint" ? "slots" : "cards"}
                          </span>
                        </div>
                      </div>

                      <span className="shrink-0 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
                        Play -&gt;
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer keyboard hints */}
        <footer className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[#141210] px-4 py-2 font-mono text-[10px] text-[var(--ink-muted)]">
          <span>Up/Down to move</span>
          <span>Enter to launch</span>
          <span>Esc to close</span>
        </footer>
      </div>
    </div>
  );
}
