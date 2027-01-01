import type { EntityItem, Level } from "../schemas/pack.ts";
import { getMaxLegalBid } from "./auction.ts";
import { createSeededRng } from "./rng.ts";
import type { AuctionAction, AuctionState } from "./types.ts";

// >>> VALUATION TABLE (SPEC SECTION 6.1)
const BASE_BY_TIER: Record<Level, number> = {
  5: 8,
  4: 6,
  3: 4,
  2: 2,
  1: 1,
};

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function getAuctionItemBase(item: Pick<EntityItem, "tier" | "sabotage">): number {
  if (item.sabotage === true) {
    return 1;
  }
  return BASE_BY_TIER[item.tier];
}

// >>> ITEM-INDEXED NOISE (NEVER RE-ROLLED PER RAISE)
export function getAuctionAiNoise(seed: string, itemIndex: number): number {
  const rng = createSeededRng(`${seed}:ai:${itemIndex}`);
  return 0.8 + rng() * 0.4;
}

export function computeAuctionAiCeiling(params: {
  item: Pick<EntityItem, "tier" | "sabotage">;
  budget: number;
  rosterSize: number;
  rosterLength: number;
  seed: string;
  itemIndex: number;
}): number {
  const base = getAuctionItemBase(params.item);
  const noise = getAuctionAiNoise(params.seed, params.itemIndex);
  const emptySlots = Math.max(1, params.rosterSize - params.rosterLength);
  const maxLegalBid = getMaxLegalBid(
    params.budget,
    params.rosterSize,
    params.rosterLength,
  );
  if (maxLegalBid <= 0) {
    return 0;
  }
  const raw = Math.round((base * noise * (params.budget / emptySlots)) / 4);
  return clamp(raw, 1, maxLegalBid);
}

// >>> AI ACTION CHOOSER (NEVER SEES FUTURE ITEMS)
export function chooseAuctionAiAction(
  state: AuctionState,
  aiPlayerId: string,
  seed: string,
): AuctionAction {
  const aiPlayer =
    state.players[0].id === aiPlayerId ? state.players[0] : state.players[1];

  // Auto-fill: claim one remaining item at $1.
  const otherPlayer =
    state.players[0].id === aiPlayerId ? state.players[1] : state.players[0];
  if (
    otherPlayer.roster.length >= state.config.rosterSize &&
    aiPlayer.roster.length < state.config.rosterSize
  ) {
    return { type: "claimAutoFill", playerId: aiPlayerId };
  }

  const currentItem = state.deck[state.currentIndex];
  if (currentItem === undefined) {
    return { type: "fold", playerId: aiPlayerId };
  }

  const ceiling = computeAuctionAiCeiling({
    item: currentItem,
    budget: aiPlayer.budget,
    rosterSize: state.config.rosterSize,
    rosterLength: aiPlayer.roster.length,
    seed,
    itemIndex: state.currentIndex,
  });

  if (state.config.bidding === "sealed") {
    const sealedRng = createSeededRng(`${seed}:ai-sealed:${state.currentIndex}`);
    const penalty = sealedRng() < 0.5 ? 0 : 1;
    const amount = Math.max(0, ceiling - penalty);
    return { type: "sealedBid", playerId: aiPlayerId, amount };
  }

  if (state.isOpeningBid) {
    return { type: "bid", playerId: aiPlayerId, amount: 1 };
  }

  const nextBid = state.currentBid + 1;
  if (nextBid <= ceiling) {
    return { type: "bid", playerId: aiPlayerId, amount: nextBid };
  }
  return { type: "fold", playerId: aiPlayerId };
}
