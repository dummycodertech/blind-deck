// >>> CLIENT-SIDE NEURAL SEMANTIC SEARCH WORKER
// Lazily loads /search/pack-embeddings.json and Xenova/all-MiniLM-L6-v2 (q8)
// inside a dedicated module worker so the UI thread never blocks.

interface PackEmbeddingEntry {
  id: string;
  packId: string;
  packKind: string;
  vector: number[];
}

interface RawPackEntry {
  id?: unknown;
  packId?: unknown;
  packKind?: unknown;
  vector?: unknown;
}

interface EmbeddingsPayload {
  model?: string;
  dimensions?: number;
  generatedAt?: string;
  packs?: RawPackEntry[];
  embeddings?: RawPackEntry[];
}

type WorkerRequest =
  | { type: "init" }
  | { type: "query"; requestId: number; text: string };

type WorkerResponse =
  | { type: "ready"; packCount: number; backend: "webgpu" | "wasm" }
  | { type: "unavailable"; reason: string }
  | {
      type: "results";
      requestId: number;
      hits: Array<{ packId: string; score: number }>;
    };

type ExtractorFn = (
  text: string,
  options: { pooling: "mean"; normalize: true },
) => Promise<{ data: ArrayLike<number> }>;

let extractor: ExtractorFn | null = null;
let packEmbeddings: PackEmbeddingEntry[] = [];
let initPromise: Promise<boolean> | null = null;

function post(message: WorkerResponse): void {
  self.postMessage(message);
}

function dotProduct(a: ArrayLike<number>, b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

async function fetchEmbeddings(): Promise<PackEmbeddingEntry[] | null> {
  try {
    const response = await fetch("/search/pack-embeddings.json", {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      return null;
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("json")) {
      return null;
    }
    const payload = (await response.json()) as EmbeddingsPayload | null;
    const rawList = Array.isArray(payload?.packs)
      ? payload.packs
      : Array.isArray(payload?.embeddings)
        ? payload.embeddings
        : [];
    if (rawList.length === 0) {
      return null;
    }
    const entries: PackEmbeddingEntry[] = [];
    for (const raw of rawList) {
      const id =
        typeof raw.id === "string"
          ? raw.id
          : typeof raw.packId === "string"
            ? raw.packId
            : null;
      const packId =
        typeof raw.packId === "string"
          ? raw.packId
          : id !== null
            ? id.replace(/^(budget|cases):/, "")
            : null;
      const packKind =
        typeof raw.packKind === "string" ? raw.packKind : "entity_pool";
      if (id !== null && packId !== null && Array.isArray(raw.vector) && raw.vector.length > 0) {
        entries.push({ id, packId, packKind, vector: raw.vector as number[] });
      }
    }
    return entries.length > 0 ? entries : null;
  } catch {
    return null;
  }
}

async function ensureInitialized(): Promise<boolean> {
  if (extractor !== null && packEmbeddings.length > 0) {
    return true;
  }
  if (initPromise !== null) {
    return initPromise;
  }

  initPromise = (async () => {
    const entries = await fetchEmbeddings();
    if (entries === null || entries.length === 0) {
      post({ type: "unavailable", reason: "embeddings-not-ready" });
      return false;
    }
    packEmbeddings = entries;

    try {
      const transformers = await import("@huggingface/transformers");
      const envObj = (transformers as { env?: Record<string, unknown> }).env;
      if (envObj !== undefined && "useWasmCache" in envObj) {
        envObj["useWasmCache"] = true;
      }
      const hasWebGpu =
        typeof navigator !== "undefined" &&
        "gpu" in navigator &&
        (navigator as Navigator & { gpu?: unknown }).gpu !== undefined;

      let backend: "webgpu" | "wasm" = "wasm";
      let created: unknown;

      if (hasWebGpu) {
        try {
          created = await transformers.pipeline(
            "feature-extraction",
            "Xenova/all-MiniLM-L6-v2",
            { dtype: "q8", device: "webgpu" },
          );
          backend = "webgpu";
        } catch {
          created = await transformers.pipeline(
            "feature-extraction",
            "Xenova/all-MiniLM-L6-v2",
            { dtype: "q8", device: "wasm" },
          );
          backend = "wasm";
        }
      } else {
        created = await transformers.pipeline(
          "feature-extraction",
          "Xenova/all-MiniLM-L6-v2",
          { dtype: "q8", device: "wasm" },
        );
      }

      extractor = created as ExtractorFn;
      post({ type: "ready", packCount: packEmbeddings.length, backend });
      return true;
    } catch {
      post({ type: "unavailable", reason: "model-load-failed" });
      return false;
    }
  })();

  const ok = await initPromise;
  if (!ok) {
    initPromise = null;
  }
  return ok;
}

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "init") {
    void ensureInitialized();
    return;
  }

  if (msg.type === "query") {
    const { requestId, text } = msg;
    void (async () => {
      const trimmed = text.trim();
      if (trimmed.length < 2 || extractor === null || packEmbeddings.length === 0) {
        post({ type: "results", requestId, hits: [] });
        return;
      }
      try {
        const output = await extractor(trimmed, {
          pooling: "mean",
          normalize: true,
        });
        const hits = packEmbeddings
          .map((entry) => ({
            packId: entry.packId,
            score: dotProduct(output.data, entry.vector),
          }))
          .filter((hit) => hit.score >= 0.18)
          .sort((a, b) => b.score - a.score);
        post({ type: "results", requestId, hits });
      } catch {
        post({ type: "results", requestId, hits: [] });
      }
    })();
  }
});
