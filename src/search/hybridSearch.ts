import type { PackKind, PackManifest } from "../types/pack.ts";
import type { LexicalSearchHit } from "./lexicalSearch.ts";

// >>> TYPES
export type SearchMatchReason = "EXACT" | "CARD MATCH" | "SEMANTIC";

export interface SemanticSearchHit {
  packId: string;
  score: number;
  rank: number; // 1-based
}

export interface HybridSearchResult {
  packId: string;
  manifest: PackManifest;
  score: number;
  matchReason: SearchMatchReason;
  matchedCards: string[];
}

export type SemanticWorkerStatus =
  | "idle"
  | "low-memory"
  | "warming"
  | "ready"
  | "unavailable";

// >>> RRF CONSTANTS (SPEC FORMULA)
const RRF_K = 40;
const LEXICAL_WEIGHT = 0.62;
const SEMANTIC_WEIGHT = 0.38;

// >>> RECIPROCAL RANK FUSION
export function fuseHybridResults(
  manifests: readonly PackManifest[],
  lexicalHits: readonly LexicalSearchHit[],
  semanticHits: readonly SemanticSearchHit[],
  allowedKinds?: readonly PackKind[],
): HybridSearchResult[] {
  const kindSet = allowedKinds !== undefined ? new Set(allowedKinds) : null;
  const manifestById = new Map<string, PackManifest>();
  for (const manifest of manifests) {
    const kind = manifest.packKind ?? "entity_pool";
    if (kindSet !== null && !kindSet.has(kind)) continue;
    manifestById.set(manifest.id, manifest);
  }

  const lexicalById = new Map<string, LexicalSearchHit>();
  for (const hit of lexicalHits) {
    lexicalById.set(hit.packId, hit);
  }

  const semanticById = new Map<string, SemanticSearchHit>();
  for (const hit of semanticHits) {
    semanticById.set(hit.packId, hit);
  }

  const allIds = new Set<string>();
  for (const hit of lexicalHits) allIds.add(hit.packId);
  for (const hit of semanticHits) allIds.add(hit.packId);

  const fused: HybridSearchResult[] = [];

  for (const packId of allIds) {
    const manifest = manifestById.get(packId);
    if (manifest === undefined) continue;

    const lex = lexicalById.get(packId);
    const sem = semanticById.get(packId);

    const lexScore = lex !== undefined ? LEXICAL_WEIGHT / (RRF_K + lex.rank) : 0;
    const semScore = sem !== undefined ? SEMANTIC_WEIGHT / (RRF_K + sem.rank) : 0;
    const score = lexScore + semScore;

    let matchReason: SearchMatchReason = "SEMANTIC";
    let matchedCards: string[] = [];

    if (lex !== undefined) {
      matchedCards = lex.matchedCards;
      if (lex.matchKind === "card" && matchedCards.length > 0) {
        matchReason = "CARD MATCH";
      } else if (lex.matchKind === "exact") {
        matchReason = "EXACT";
      } else {
        matchReason = "SEMANTIC";
      }
    }

    fused.push({
      packId,
      manifest,
      score,
      matchReason,
      matchedCards,
    });
  }

  return fused.sort(
    (a, b) => b.score - a.score || a.manifest.name.localeCompare(b.manifest.name),
  );
}

// >>> DEVICE MEMORY CHECK
export function isLowMemoryDevice(): boolean {
  if (typeof navigator === "undefined") {
    return false;
  }
  const navWithMemory = navigator as Navigator & { deviceMemory?: number };
  return (
    typeof navWithMemory.deviceMemory === "number" &&
    navWithMemory.deviceMemory < 4
  );
}

// >>> LAZY SEMANTIC WORKER CLIENT
interface WorkerOutMessage {
  type: "ready" | "unavailable" | "results";
  requestId?: number;
  hits?: Array<{ packId: string; score: number }>;
}

type StatusListener = (status: SemanticWorkerStatus) => void;
type ResultsListener = (
  requestId: number,
  hits: SemanticSearchHit[],
) => void;

export class SemanticSearchClient {
  private worker: Worker | null = null;
  private status: SemanticWorkerStatus = isLowMemoryDevice() ? "low-memory" : "idle";
  private nextRequestId = 1;
  private readonly statusListeners = new Set<StatusListener>();
  private readonly resultsListeners = new Set<ResultsListener>();

  getStatus(): SemanticWorkerStatus {
    return this.status;
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  onResults(listener: ResultsListener): () => void {
    this.resultsListeners.add(listener);
    return () => {
      this.resultsListeners.delete(listener);
    };
  }

  private setStatus(next: SemanticWorkerStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next);
    }
  }

  init(force = false): void {
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      this.setStatus("unavailable");
      return;
    }
    if (this.status === "ready" || this.status === "warming") {
      return;
    }
    if (this.status === "unavailable" && !force) {
      return;
    }
    if (isLowMemoryDevice() && !force) {
      this.setStatus("low-memory");
      return;
    }

    this.setStatus("warming");
    if (this.worker === null) {
      try {
        this.worker = new Worker(
          new URL("./semanticWorker.ts", import.meta.url),
          { type: "module" },
        );
        this.worker.addEventListener(
          "message",
          (event: MessageEvent<WorkerOutMessage>) => {
            const msg = event.data;
            if (msg.type === "ready") {
              this.setStatus("ready");
              return;
            }
            if (msg.type === "unavailable") {
              this.setStatus("unavailable");
              return;
            }
            if (msg.type === "results" && typeof msg.requestId === "number") {
              const rawHits = Array.isArray(msg.hits) ? msg.hits : [];
              const ranked: SemanticSearchHit[] = rawHits.map((hit, idx) => ({
                packId: hit.packId,
                score: hit.score,
                rank: idx + 1,
              }));
              for (const listener of this.resultsListeners) {
                listener(msg.requestId, ranked);
              }
            }
          },
        );
        this.worker.addEventListener("error", () => {
          this.setStatus("unavailable");
        });
      } catch {
        this.setStatus("unavailable");
        return;
      }
    }

    this.worker.postMessage({ type: "init" });
  }

  query(text: string): number {
    const requestId = this.nextRequestId;
    this.nextRequestId += 1;
    if (this.worker !== null && this.status === "ready") {
      this.worker.postMessage({ type: "query", requestId, text });
    }
    return requestId;
  }
}

let sharedClient: SemanticSearchClient | null = null;

export function getSemanticSearchClient(): SemanticSearchClient {
  if (sharedClient === null) {
    sharedClient = new SemanticSearchClient();
  }
  return sharedClient;
}
