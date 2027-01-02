import type { EntityItem } from "../schemas/pack.ts";
import { sanitizeTags } from "../utils/sanitizePlayCard.ts";
import type {
  AuctionAction,
  AuctionConfig,
  AuctionLastAward,
  AuctionPlayerState,
  AuctionPlayerSummary,
  AuctionPublicAward,
  AuctionPublicRosterEntry,
  AuctionRevealedRosterEntry,
  AuctionState,
  AuctionSteal,
  AuctionSummary,
  AuctionView,
  Engine,
  Result,
  Rng,
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
} from "./types.ts";

// >>> HELPERS
export function getMaxLegalBid(
  budget: number,
  rosterSize: number,
  rosterLength: number,
): number {
  const remainingAfterThis = Math.max(0, rosterSize - rosterLength - 1);
  return Math.max(0, budget - remainingAfterThis);
}

export function getOpenerId(config: AuctionConfig, itemIndex: number): string {
  return itemIndex % 2 === 0 ? config.playerIds[0] : config.playerIds[1];
}

function getOtherPlayerIndex(index: 0 | 1): 0 | 1 {
  return index === 0 ? 1 : 0;
}

function getPlayerIndex(state: AuctionState, playerId: string): 0 | 1 | -1 {
  if (state.players[0].id === playerId) return 0;
  if (state.players[1].id === playerId) return 1;
  return -1;
}

function getAutoFillPlayerIndex(state: AuctionState): 0 | 1 | null {
  const full0 = state.players[0].roster.length >= state.config.rosterSize;
  const full1 = state.players[1].roster.length >= state.config.rosterSize;
  if (full0 && !full1) return 1;
  if (full1 && !full0) return 0;
  return null;
}

function toPublicItem(item: EntityItem): TwoBucketPublicItem {
  const pub: TwoBucketPublicItem = {
    id: item.id,
    name: item.name,
    tags: sanitizeTags(item.tags),
  };
  if (item.subtitle !== undefined) pub.subtitle = item.subtitle;
  if (item.image !== undefined) pub.image = item.image;
  if (item.wikiTitle !== undefined) pub.wikiTitle = item.wikiTitle;
  return pub;
}

function toRevealedItem(item: EntityItem): TwoBucketRevealedItem {
  const revealed: TwoBucketRevealedItem = {
    ...toPublicItem(item),
    tier: item.tier,
  };
  if (item.sabotage !== undefined) revealed.sabotage = item.sabotage;
  if (item.catch !== undefined) revealed.catch = item.catch;
  if (item.revealNote !== undefined) revealed.revealNote = item.revealNote;
  return revealed;
}

function cloneItem(item: EntityItem): EntityItem {
  const copy: EntityItem = {
    id: item.id,
    name: item.name,
    tier: item.tier,
    tags: item.tags.slice(),
  };
  if (item.subtitle !== undefined) copy.subtitle = item.subtitle;
  if (item.image !== undefined) copy.image = item.image;
  if (item.wikiTitle !== undefined) copy.wikiTitle = item.wikiTitle;
  if (item.sabotage !== undefined) copy.sabotage = item.sabotage;
  if (item.catch !== undefined) copy.catch = item.catch;
  if (item.revealNote !== undefined) copy.revealNote = item.revealNote;
  return copy;
}

function clonePlayer(p: AuctionPlayerState): AuctionPlayerState {
  return {
    id: p.id,
    budget: p.budget,
    roster: p.roster.map((entry) => ({
      item: entry.item,
      price: entry.price,
      itemIndex: entry.itemIndex,
      autoFill: entry.autoFill,
    })),
  };
}

function isValidAction(action: unknown): action is AuctionAction {
  if (typeof action !== "object" || action === null) return false;
  const candidate = action as Record<string, unknown>;
  if (typeof candidate["playerId"] !== "string") return false;
  if (candidate["type"] === "bid" || candidate["type"] === "sealedBid") {
    return (
      typeof candidate["amount"] === "number" &&
      Number.isInteger(candidate["amount"])
    );
  }
  return candidate["type"] === "fold" || candidate["type"] === "claimAutoFill";
}

function awardItem(
  state: AuctionState,
  winnerIndex: 0 | 1,
  price: number,
  flags: { autoFill: boolean; autoFolded: boolean; tiedPriority: boolean; bothZero: boolean },
): AuctionState {
  const item = state.deck[state.currentIndex];
  if (item === undefined) {
    return state;
  }
  const players: [AuctionPlayerState, AuctionPlayerState] = [
    clonePlayer(state.players[0]),
    clonePlayer(state.players[1]),
  ];
  const winner = players[winnerIndex];
  winner.budget -= price;
  winner.roster.push({
    item,
    price,
    itemIndex: state.currentIndex,
    autoFill: flags.autoFill,
  });

  const award: AuctionLastAward = {
    itemIndex: state.currentIndex,
    item: toPublicItem(item),
    winnerId: winner.id,
    price,
    autoFill: flags.autoFill,
    autoFolded: flags.autoFolded,
    tiedPriority: flags.tiedPriority,
    bothZero: flags.bothZero,
  };

  const nextIndex = state.currentIndex + 1;
  const nextOpener = getOpenerId(state.config, nextIndex);

  return {
    config: state.config,
    deck: state.deck,
    currentIndex: nextIndex,
    players,
    currentBid: 0,
    highestBidderId: null,
    turnPlayerId: nextOpener,
    isOpeningBid: true,
    sealedBids: {},
    lastAward: award,
    awards: [...state.awards, award],
    lotBids: [],
  };
}

// >>> ENGINE CONTRACT FUNCTIONS
function init(deck: EntityItem[], config: AuctionConfig): AuctionState {
  return {
    config: {
      ...config,
      playerIds: [config.playerIds[0], config.playerIds[1]],
    },
    deck: deck.map(cloneItem),
    currentIndex: 0,
    players: [
      { id: config.playerIds[0], budget: config.budget, roster: [] },
      { id: config.playerIds[1], budget: config.budget, roster: [] },
    ],
    currentBid: 0,
    highestBidderId: null,
    turnPlayerId: getOpenerId(config, 0),
    isOpeningBid: true,
    sealedBids: {},
    lastAward: null,
    awards: [],
    lotBids: [],
  };
}

function isOver(state: AuctionState): boolean {
  return (
    state.currentIndex >= state.deck.length ||
    (state.players[0].roster.length >= state.config.rosterSize &&
      state.players[1].roster.length >= state.config.rosterSize)
  );
}

function legalActions(state: AuctionState, playerId: string): AuctionAction[] {
  if (isOver(state)) {
    return [];
  }

  const playerIdx = getPlayerIndex(state, playerId);
  if (playerIdx === -1) {
    return [];
  }

  const autoFillIdx = getAutoFillPlayerIndex(state);
  if (autoFillIdx !== null) {
    return playerIdx === autoFillIdx ? [{ type: "claimAutoFill", playerId }] : [];
  }

  const player = state.players[playerIdx];
  const maxBid = getMaxLegalBid(
    player.budget,
    state.config.rosterSize,
    player.roster.length,
  );

  if (state.config.bidding === "sealed") {
    if (state.sealedBids[playerId] !== undefined) {
      return [];
    }
    const actions: AuctionAction[] = [];
    for (let amount = 0; amount <= maxBid; amount += 1) {
      actions.push({ type: "sealedBid", playerId, amount });
    }
    return actions;
  }

  if (state.turnPlayerId !== playerId) {
    return [];
  }

  const actions: AuctionAction[] = [];
  if (state.isOpeningBid) {
    for (let amount = 1; amount <= maxBid; amount += 1) {
      actions.push({ type: "bid", playerId, amount });
    }
    return actions;
  }

  actions.push({ type: "fold", playerId });
  for (let amount = state.currentBid + 1; amount <= maxBid; amount += 1) {
    actions.push({ type: "bid", playerId, amount });
  }
  return actions;
}

function reduce(state: AuctionState, action: AuctionAction): Result<AuctionState> {
  if (!isValidAction(action)) {
    return {
      ok: false,
      error: { code: "INVALID_ACTION", message: "Malformed auction action" },
    };
  }

  if (isOver(state)) {
    return {
      ok: false,
      error: { code: "GAME_OVER", message: "Auction is already finished" },
    };
  }

  const playerIdx = getPlayerIndex(state, action.playerId);
  if (playerIdx === -1) {
    return {
      ok: false,
      error: { code: "UNKNOWN_PLAYER", message: "Player is not seated in this auction" },
    };
  }

  const otherIdx = getOtherPlayerIndex(playerIdx);
  const autoFillIdx = getAutoFillPlayerIndex(state);

  // >>> AUTO-FILL STEP (ONE CARD PER FLIP AT $1)
  if (autoFillIdx !== null) {
    if (action.type !== "claimAutoFill") {
      return {
        ok: false,
        error: { code: "AUTO_FILL_REQUIRED", message: "Remaining items must be claimed via auto-fill" },
      };
    }
    if (playerIdx !== autoFillIdx) {
      return {
        ok: false,
        error: { code: "ROSTER_FULL", message: "This player's roster is already full" },
      };
    }
    if (state.players[autoFillIdx].budget < 1) {
      return {
        ok: false,
        error: { code: "INVARIANT_VIOLATION", message: "Budget fell below $1 during auto-fill" },
      };
    }
    return {
      ok: true,
      state: awardItem(state, autoFillIdx, 1, {
        autoFill: true,
        autoFolded: false,
        tiedPriority: false,
        bothZero: false,
      }),
    };
  }

  if (action.type === "claimAutoFill") {
    return {
      ok: false,
      error: { code: "NOT_AUTO_FILL", message: "Auto-fill starts only after one roster is full" },
    };
  }

  const player = state.players[playerIdx];
  const other = state.players[otherIdx];
  const maxBid = getMaxLegalBid(
    player.budget,
    state.config.rosterSize,
    player.roster.length,
  );

  // >>> SEALED BIDDING
  if (state.config.bidding === "sealed") {
    if (action.type !== "sealedBid") {
      return {
        ok: false,
        error: { code: "WRONG_BIDDING_MODE", message: "Expected sealedBid action" },
      };
    }
    if (state.sealedBids[player.id] !== undefined) {
      return {
        ok: false,
        error: { code: "ALREADY_BID", message: "Sealed bid already submitted for this item" },
      };
    }
    if (action.amount < 0 || action.amount > maxBid) {
      return {
        ok: false,
        error: {
          code: "INVALID_BID",
          message: `Sealed bid must be between 0 and ${maxBid}`,
        },
      };
    }

    const nextSealedBids = {
      ...state.sealedBids,
      [player.id]: action.amount,
    };

    const bid0 = nextSealedBids[state.players[0].id];
    const bid1 = nextSealedBids[state.players[1].id];
    if (bid0 === undefined || bid1 === undefined) {
      return {
        ok: true,
        state: {
          ...state,
          sealedBids: nextSealedBids,
        },
      };
    }

    const priorityId = getOpenerId(state.config, state.currentIndex);
    const priorityIdx: 0 | 1 = state.players[0].id === priorityId ? 0 : 1;

    if (bid0 === 0 && bid1 === 0) {
      return {
        ok: true,
        state: awardItem(state, priorityIdx, 1, {
          autoFill: false,
          autoFolded: false,
          tiedPriority: true,
          bothZero: true,
        }),
      };
    }

    if (bid0 === bid1) {
      return {
        ok: true,
        state: awardItem(state, priorityIdx, bid0, {
          autoFill: false,
          autoFolded: false,
          tiedPriority: true,
          bothZero: false,
        }),
      };
    }

    const winnerIdx: 0 | 1 = bid0 > bid1 ? 0 : 1;
    const winningPrice = Math.max(bid0, bid1);
    return {
      ok: true,
      state: awardItem(state, winnerIdx, winningPrice, {
        autoFill: false,
        autoFolded: false,
        tiedPriority: false,
        bothZero: false,
      }),
    };
  }

  // >>> OPEN BIDDING
  if (action.type === "sealedBid") {
    return {
      ok: false,
      error: { code: "WRONG_BIDDING_MODE", message: "sealedBid is not allowed in open bidding" },
    };
  }

  if (state.turnPlayerId !== player.id) {
    return {
      ok: false,
      error: { code: "NOT_YOUR_TURN", message: "Wait for your turn to bid" },
    };
  }

  if (state.highestBidderId === player.id) {
    return {
      ok: false,
      error: { code: "ALREADY_HIGH_BIDDER", message: "You already hold the highest bid" },
    };
  }

  if (action.type === "fold") {
    if (state.isOpeningBid) {
      return {
        ok: false,
        error: { code: "NO_OPENING_PASS", message: "The opener must bid at least $1" },
      };
    }
    return {
      ok: true,
      state: awardItem(state, otherIdx, state.currentBid, {
        autoFill: false,
        autoFolded: false,
        tiedPriority: false,
        bothZero: false,
      }),
    };
  }

  // Open bid raise / opening bid.
  const minBid = state.isOpeningBid ? 1 : state.currentBid + 1;
  if (action.amount < minBid || action.amount > maxBid) {
    return {
      ok: false,
      error: {
        code: "INVALID_BID",
        message: `Bid must be between ${minBid} and ${maxBid}`,
      },
    };
  }

  // Auto-fold opponent immediately if their max legal bid cannot exceed this bid.
  const otherMax = getMaxLegalBid(
    other.budget,
    state.config.rosterSize,
    other.roster.length,
  );
  if (otherMax <= action.amount) {
    return {
      ok: true,
      state: awardItem(state, playerIdx, action.amount, {
        autoFill: false,
        autoFolded: true,
        tiedPriority: false,
        bothZero: false,
      }),
    };
  }

  return {
    ok: true,
    state: {
      ...state,
      currentBid: action.amount,
      highestBidderId: player.id,
      turnPlayerId: other.id,
      isOpeningBid: false,
      lotBids: [...(state.lotBids ?? []), { playerId: player.id, amount: action.amount }],
    },
  };
}

function autoAction(
  state: AuctionState,
  playerId: string,
  _rng: Rng,
): AuctionAction {
  const autoFillIdx = getAutoFillPlayerIndex(state);
  if (autoFillIdx !== null) {
    return { type: "claimAutoFill", playerId: state.players[autoFillIdx].id };
  }
  if (state.config.bidding === "sealed") {
    return { type: "sealedBid", playerId, amount: 0 };
  }
  if (state.isOpeningBid) {
    return { type: "bid", playerId, amount: 1 };
  }
  return { type: "fold", playerId };
}

function summarizePlayer(player: AuctionPlayerState): AuctionPlayerSummary {
  const roster: AuctionRevealedRosterEntry[] = player.roster.map((entry) => {
    const eff = entry.item.sabotage === true ? 0 : entry.item.tier;
    return {
      item: toRevealedItem(entry.item),
      itemIndex: entry.itemIndex,
      autoFill: entry.autoFill,
      price: entry.price,
      effectiveTier: eff,
      steal: eff - entry.price,
    };
  });

  const totalSpend = roster.reduce((sum, e) => sum + e.price, 0);
  const deckRating = roster.reduce((sum, e) => sum + e.effectiveTier, 0);

  let biggestSteal: AuctionSteal | null = null;
  for (const entry of roster) {
    if (
      biggestSteal === null ||
      entry.steal > biggestSteal.steal ||
      (entry.steal === biggestSteal.steal && entry.effectiveTier > biggestSteal.effectiveTier) ||
      (entry.steal === biggestSteal.steal &&
        entry.effectiveTier === biggestSteal.effectiveTier &&
        entry.price < biggestSteal.price) ||
      (entry.steal === biggestSteal.steal &&
        entry.effectiveTier === biggestSteal.effectiveTier &&
        entry.price === biggestSteal.price &&
        entry.itemIndex < biggestSteal.itemIndex)
    ) {
      biggestSteal = {
        itemName: entry.item.name,
        itemId: entry.item.id,
        effectiveTier: entry.effectiveTier,
        price: entry.price,
        steal: entry.steal,
        itemIndex: entry.itemIndex,
      };
    }
  }

  return {
    playerId: player.id,
    roster,
    totalSpend,
    remainingBudget: player.budget,
    deckRating,
    biggestSteal,
  };
}

function summary(state: AuctionState): AuctionSummary {
  return {
    basis: state.config.basis,
    bidding: state.config.bidding,
    rosterSize: state.config.rosterSize,
    players: [
      summarizePlayer(state.players[0]),
      summarizePlayer(state.players[1]),
    ],
    awards: state.awards.map((a) => ({ ...a })),
  };
}

function view(state: AuctionState, viewerId: string): AuctionView {
  const over = isOver(state);
  const sealedActive = state.config.bidding === "sealed" && !over;
  const autoFillIdx = over ? null : getAutoFillPlayerIndex(state);
  const current = over ? undefined : state.deck[state.currentIndex];
  const viewerIdx = getPlayerIndex(state, viewerId);
  const viewerPlayer = viewerIdx === -1 ? null : state.players[viewerIdx];

  const sanitizeAward = (award: AuctionLastAward): AuctionPublicAward => ({
    itemIndex: award.itemIndex,
    item: award.item,
    winnerId: award.winnerId,
    price: sealedActive && award.winnerId !== viewerId ? null : award.price,
    autoFill: award.autoFill,
    autoFolded: award.autoFolded,
    tiedPriority: sealedActive ? false : award.tiedPriority,
    bothZero: sealedActive ? false : award.bothZero,
  });

  const projectPlayer = (p: AuctionPlayerState) => {
    const canSeeWalletAndPrices = !sealedActive || p.id === viewerId;
    const roster: AuctionPublicRosterEntry[] = p.roster.map((entry) => ({
      item: toPublicItem(entry.item),
      itemIndex: entry.itemIndex,
      autoFill: entry.autoFill,
      price: canSeeWalletAndPrices ? entry.price : null,
    }));
    return {
      playerId: p.id,
      rosterCount: p.roster.length,
      budget: canSeeWalletAndPrices ? p.budget : null,
      roster,
      hasSubmittedSealed: state.sealedBids[p.id] !== undefined,
    };
  };

  const viewerMaxLegalBid =
    viewerPlayer === null || over || autoFillIdx !== null
      ? null
      : getMaxLegalBid(
          viewerPlayer.budget,
          state.config.rosterSize,
          viewerPlayer.roster.length,
        );

  return {
    isOver: over,
    bidding: state.config.bidding,
    basis: state.config.basis,
    rosterSize: state.config.rosterSize,
    totalItems: state.deck.length,
    currentIndex: state.currentIndex,
    currentItem: current === undefined ? null : toPublicItem(current),
    openerId: getOpenerId(state.config, state.currentIndex),
    turnPlayerId: over || state.config.bidding === "sealed" || autoFillIdx !== null ? null : state.turnPlayerId,
    isOpeningBid: state.isOpeningBid,
    isAutoFill: autoFillIdx !== null,
    autoFillPlayerId: autoFillIdx !== null ? state.players[autoFillIdx].id : null,
    currentBid: sealedActive ? 0 : state.currentBid,
    highestBidderId: sealedActive ? null : state.highestBidderId,
    viewerId,
    viewerBudget: viewerPlayer !== null ? viewerPlayer.budget : null,
    viewerMaxLegalBid,
    viewerHasSealedBid: state.sealedBids[viewerId] !== undefined,
    players: [projectPlayer(state.players[0]), projectPlayer(state.players[1])],
    lastAward: state.lastAward !== null ? sanitizeAward(state.lastAward) : null,
    awards: state.awards.map(sanitizeAward),
    lotBids: sealedActive ? [] : (state.lotBids ?? []).slice(),
    summary: over ? summary(state) : null,
  };
}

export const auctionEngine: Engine<
  AuctionConfig,
  EntityItem[],
  AuctionState,
  AuctionAction,
  AuctionView,
  AuctionSummary
> = {
  init,
  reduce,
  legalActions,
  autoAction,
  view,
  isOver,
  summary,
};
