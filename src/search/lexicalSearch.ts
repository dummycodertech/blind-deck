import MiniSearch from "minisearch";
import type { PackManifest } from "../types/pack.ts";
import { expandConceptTerms } from "./conceptMap.ts";

// >>> TYPES
export type LexicalMatchKind = "exact" | "card" | "concept";

export interface LexicalSearchHit {
  packId: string;
  manifest: PackManifest;
  score: number;
  rank: number; // 1-based
  matchedCards: string[];
  matchKind: LexicalMatchKind;
}

interface SearchDocument {
  id: string;
  name: string;
  vibeTags: string;
  category: string;
  shortHook: string;
  semanticSummary: string;
  sampleCardNames: string;
}

// >>> CARD-LEVEL INSPECTOR
function editDistanceWithinOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) {
      i += 1;
    } else if (b.length > a.length) {
      j += 1;
    } else {
      i += 1;
      j += 1;
    }
  }
  if (i < a.length || j < b.length) {
    edits += 1;
  }
  return edits <= 1;
}

export function findMatchedCards(manifest: PackManifest, rawQuery: string): string[] {
  const normalized = rawQuery.toLowerCase().trim();
  if (normalized.length < 2) {
    return [];
  }

  const queryTokens = normalized
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const exactMatches: string[] = [];
  const partialMatches: string[] = [];
  const seen = new Set<string>();

  for (const cardName of manifest.sampleCardNames) {
    const lower = cardName.toLowerCase();
    if (seen.has(lower)) continue;

    if (lower === normalized || lower.includes(normalized)) {
      seen.add(lower);
      exactMatches.push(cardName);
      if (exactMatches.length >= 2) {
        return exactMatches;
      }
      continue;
    }

    if (queryTokens.length > 0) {
      const cardTokens = lower.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
      const tokenHit = queryTokens.some((qt) =>
        cardTokens.some(
          (ct) => ct.startsWith(qt) || (qt.length >= 4 && editDistanceWithinOne(qt, ct)),
        ),
      );
      if (tokenHit) {
        seen.add(lower);
        partialMatches.push(cardName);
      }
    }
  }

  return [...exactMatches, ...partialMatches].slice(0, 2);
}

// >>> INDEX BUILDER
export class LexicalPackIndex {
  private readonly miniSearch: MiniSearch<SearchDocument>;
  private readonly manifestById = new Map<string, PackManifest>();

  constructor(manifests: readonly PackManifest[]) {
    this.miniSearch = new MiniSearch<SearchDocument>({
      fields: [
        "name",
        "vibeTags",
        "category",
        "shortHook",
        "semanticSummary",
        "sampleCardNames",
      ],
      storeFields: ["id"],
      searchOptions: {
        boost: {
          name: 5,
          vibeTags: 3,
          category: 2.5,
          shortHook: 2,
          semanticSummary: 1.8,
          sampleCardNames: 2.2,
        },
        prefix: true,
        fuzzy: 0.2,
      },
    });

    const docs: SearchDocument[] = manifests.map((manifest) => {
      this.manifestById.set(manifest.id, manifest);
      return {
        id: manifest.id,
        name: manifest.name,
        vibeTags: manifest.vibeTags.join(" "),
        category: manifest.category.replace(/-/g, " "),
        shortHook: manifest.shortHook,
        semanticSummary: manifest.semanticSummary,
        sampleCardNames: manifest.sampleCardNames.join(" "),
      };
    });

    this.miniSearch.addAll(docs);
  }

  search(rawQuery: string): LexicalSearchHit[] {
    const query = rawQuery.trim();
    if (query.length === 0) {
      return [];
    }

    const directResults = this.miniSearch.search(query, {
      combineWith: "OR",
      prefix: true,
      fuzzy: 0.2,
    });

    const scoreById = new Map<string, { score: number; isDirect: boolean }>();
    for (const res of directResults) {
      const id = String(res.id);
      scoreById.set(id, { score: res.score, isDirect: true });
    }

    // Second pass: instant concept synonym expansion (0ms vibe fallback).
    const expandedTerms = expandConceptTerms(query);
    if (expandedTerms.length > 0) {
      const expandedQuery = expandedTerms.join(" ");
      const conceptResults = this.miniSearch.search(expandedQuery, {
        combineWith: "OR",
        prefix: true,
        fuzzy: 0.2,
      });
      for (const res of conceptResults) {
        const id = String(res.id);
        const existing = scoreById.get(id);
        const weighted = res.score * 0.45;
        if (existing === undefined) {
          scoreById.set(id, { score: weighted, isDirect: false });
        } else {
          existing.score += weighted * 0.25;
        }
      }
    }

    const lowerQuery = query.toLowerCase();
    const ranked = Array.from(scoreById.entries())
      .map(([packId, entry]) => {
        const manifest = this.manifestById.get(packId);
        if (manifest === undefined) return null;

        const nameLower = manifest.name.toLowerCase();
        const categoryLower = manifest.category.replace(/-/g, " ").toLowerCase();
        const isExactMeta =
          nameLower.includes(lowerQuery) ||
          categoryLower.includes(lowerQuery) ||
          lowerQuery
            .split(/\s+/)
            .some((tok) => tok.length >= 3 && nameLower.includes(tok));

        const matchedCards = findMatchedCards(manifest, query);

        let matchKind: LexicalMatchKind = "concept";
        if (isExactMeta) {
          matchKind = "exact";
        } else if (matchedCards.length > 0 && entry.isDirect) {
          matchKind = "card";
        } else if (entry.isDirect) {
          matchKind = "exact";
        }

        // Small deterministic tie-breaker boost for exact title or exact card/alias hits.
        const hasExactCard = matchedCards.some(
          (card) => card.toLowerCase() === lowerQuery,
        );
        const adjustedScore = nameLower.startsWith(lowerQuery)
          ? entry.score * 1.4
          : hasExactCard
            ? entry.score * 1.25
            : entry.score;

        return {
          packId,
          manifest,
          score: adjustedScore,
          rank: 0,
          matchedCards,
          matchKind,
        };
      })
      .filter((item): item is LexicalSearchHit => item !== null)
      .sort((a, b) => b.score - a.score || a.manifest.name.localeCompare(b.manifest.name));

    return ranked.map((hit, idx) => ({
      ...hit,
      rank: idx + 1,
    }));
  }
}

export function createLexicalIndex(manifests: readonly PackManifest[]): LexicalPackIndex {
  return new LexicalPackIndex(manifests);
}
