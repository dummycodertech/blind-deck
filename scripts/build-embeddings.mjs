import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "@huggingface/transformers";

// >>> PATHS
const CATALOG_PATH = path.resolve("scripts/.catalog-export.json");
const OUT_PATH = path.resolve("public/search/pack-embeddings.json");
const MODEL_NAME = "Xenova/all-MiniLM-L6-v2";

if (!fs.existsSync(CATALOG_PATH)) {
  console.log("scripts/.catalog-export.json missing — running export-catalog.ts...");
  execSync("node scripts/export-catalog.ts", { stdio: "inherit" });
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
if (!Array.isArray(catalog) || catalog.length === 0) {
  throw new Error("Catalog export is empty.");
}

// >>> LOAD MODEL
console.log(`Loading ${MODEL_NAME} (q8)...`);
const extractor = await pipeline("feature-extraction", MODEL_NAME, {
  dtype: "q8",
});

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function dotProduct(a, b) {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    sum += a[i] * b[i];
  }
  return sum;
}

// >>> COMPUTE 28 PACK EMBEDDINGS
const packs = [];
for (const pack of catalog) {
  const text = `${pack.name}. ${pack.shortHook}. Category: ${pack.category}. Vibes and themes: ${pack.vibeTags.join(", ")}. ${pack.semanticSummary} Notable cards: ${pack.sampleCardNames.slice(0, 40).join(", ")}`;
  const output = await extractor(text, {
    pooling: "mean",
    normalize: true,
  });
  const rawList = output.tolist()[0];
  const vector = rawList.map(round4);
  packs.push({ id: pack.id, vector });
}

const payload = {
  model: MODEL_NAME,
  dimensions: packs[0]?.vector.length ?? 384,
  generatedAt: new Date().toISOString(),
  packs,
};

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(payload), "utf8");
const byteSize = fs.statSync(OUT_PATH).size;
console.log(
  `Wrote ${packs.length} x ${payload.dimensions}-dim embeddings -> ${OUT_PATH} (${(byteSize / 1024).toFixed(1)} KB)`,
);

// >>> EMPIRICAL SEARCH QUALITY BENCHMARK
const BENCHMARK_QUERIES = [
  "spicy desi street eats",
  "survive the end of the world",
  "fastest exotic racing and cars",
  "legendary anime battles",
  "ancient greek and norse monsters",
  "hindi cinema nostalgia",
];

console.log("\nSemantic benchmark (Top-3 cosine similarity):");
for (const query of BENCHMARK_QUERIES) {
  const qOut = await extractor(query, { pooling: "mean", normalize: true });
  const qVec = qOut.tolist()[0];
  const ranked = packs
    .map((p) => ({ id: p.id, score: dotProduct(qVec, p.vector) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  const formatted = ranked
    .map((r) => `${r.id} (${r.score.toFixed(3)})`)
    .join(", ");
  console.log(`  "${query}" -> ${formatted}`);
}
