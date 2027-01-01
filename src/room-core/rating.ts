import type {
  BriefcaseSummary,
  BudgetSummary,
  PlacementSummary,
  TwoBucketId,
} from "../engine/types.ts";
import type { EntityItem } from "../schemas/pack.ts";
import type { RoomRoundEntry, RoomState } from "./types.ts";

// >>> TIER AND DECK RATING
export function effectiveTier(
  item: Pick<EntityItem, "tier" | "sabotage">,
): number {
  return item.sabotage === true ? 0 : item.tier;
}

export function computeDeckRating(
  items: ReadonlyArray<Pick<EntityItem, "tier" | "sabotage">>,
): number {
  let total = 0;
  for (const item of items) {
    total += effectiveTier(item);
  }
  return total;
}

export function computeSurvivalPercent(
  defenders: ReadonlyArray<Pick<EntityItem, "tier" | "sabotage">>,
  attackers: ReadonlyArray<Pick<EntityItem, "tier" | "sabotage">>,
): number {
  const def = computeDeckRating(defenders);
  const atk = computeDeckRating(attackers);
  if (def + atk === 0) {
    return 0;
  }
  return Math.round((100 * def) / (def + atk));
}

export function computePlacementWeightedSum(summary: PlacementSummary): number {
  const count = summary.slots.length;
  let total = 0;
  for (const slot of summary.slots) {
    const weight = Math.max(1, count - slot.rankIndex);
    for (const item of slot.items) {
      total += weight * effectiveTier(item);
    }
  }
  return total;
}

export function computePlacementDeckRating(summary: PlacementSummary): number {
  if (summary.mode === "top_5" || summary.mode === "top_10") {
    if (summary.basis === "objective") {
      return 100 - (summary.chaosScore ?? 0);
    }
    return computePlacementWeightedSum(summary);
  }

  let alignment = 0;
  for (const slot of summary.slots) {
    const target = slot.targetTier ?? 1;
    for (const item of slot.items) {
      alignment += Math.max(0, 5 - Math.abs(target - effectiveTier(item)));
    }
  }
  return alignment;
}

export function computeBriefcaseDeckRating(summary: BriefcaseSummary): number {
  return summary.totalPower ?? summary.totalCost;
}

export function computeBudgetDeckRating(summary: BudgetSummary): number {
  return summary.totalPower ?? summary.totalSpend;
}

// >>> ACTIVE PARTICIPANTS
export function getActivePlayerIds(state: RoomState): string[] {
  return Object.values(state.participants)
    .filter((p) => p.role === "player" && !p.leftMidGame)
    .sort((a, b) => a.orderSeq - b.orderSeq)
    .map((p) => p.id);
}

// >>> LIVE MATCH PERCENTAGE
export function computeRoundMatchPercent(
  choices: Record<string, TwoBucketId>,
  activePlayerIds: readonly string[],
  viewerId: string,
): number | null {
  const viewerChoice = choices[viewerId];
  if (viewerChoice === undefined) {
    return null;
  }

  let peers = 0;
  let matches = 0;
  for (const otherId of activePlayerIds) {
    if (otherId === viewerId) continue;
    const otherChoice = choices[otherId];
    if (otherChoice === undefined) continue;
    peers += 1;
    if (otherChoice === viewerChoice) {
      matches += 1;
    }
  }

  if (peers === 0) {
    return null;
  }
  return Math.round((100 * matches) / peers);
}

export function computeCumulativeMatchPercent(
  roundHistory: readonly RoomRoundEntry[],
  activePlayerIds: readonly string[],
  viewerId: string,
): number | null {
  let totalPeers = 0;
  let totalMatches = 0;

  for (const entry of roundHistory) {
    const viewerChoice = entry.choices[viewerId];
    if (viewerChoice === undefined) continue;

    for (const otherId of activePlayerIds) {
      if (otherId === viewerId) continue;
      const otherChoice = entry.choices[otherId];
      if (otherChoice === undefined) continue;
      totalPeers += 1;
      if (otherChoice === viewerChoice) {
        totalMatches += 1;
      }
    }
  }

  if (totalPeers === 0) {
    return null;
  }
  return Math.round((100 * totalMatches) / totalPeers);
}
