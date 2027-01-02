import { auctionEngine } from "../engine/auction.ts";
import { briefcaseEngine, buildBriefcaseRoundReveal } from "../engine/briefcase.ts";
import { budgetEngine } from "../engine/budget.ts";
import { cappedPlacementEngine } from "../engine/cappedPlacement.ts";
import { twoBucketEngine } from "../engine/twoBucket.ts";
import type {
  BriefcaseSummary,
  BudgetSummary,
  PlacementSummary,
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
} from "../engine/types.ts";
import type { EntityItem } from "../schemas/pack.ts";
import { sanitizeTags } from "../utils/sanitizePlayCard.ts";
import {
  computeBriefcaseDeckRating,
  computeBudgetDeckRating,
  computeCumulativeMatchPercent,
  computeDeckRating,
  computePlacementDeckRating,
  computePlacementWeightedSum,
  computeRoundMatchPercent,
  computeSurvivalPercent,
  getActivePlayerIds,
} from "./rating.ts";
import {
  MIN_PLAYERS_TO_START,
  type RoomMode,
  type RoomPlayerResult,
  type RoomResults,
  type RoomState,
  type RoomView,
  type RoomViewBase,
  type RoomViewBriefcaseReveal,
  type RoomViewBudgetReveal,
  type RoomViewBuild,
  type RoomViewParticipant,
  type RoomViewPlacementReveal,
  type RoomViewPlayerProgress,
  type RoomViewRevealEntry,
} from "./types.ts";

// >>> MODE HELPERS
function isPlacementMode(mode: RoomMode): boolean {
  return (
    mode === "top_5" ||
    mode === "top_10" ||
    mode === "tier_list_classic" ||
    mode === "tier_list_capped"
  );
}

// >>> ITEM PROJECTIONS
function toPublicItem(item: EntityItem): TwoBucketPublicItem {
  const pub: TwoBucketPublicItem = {
    id: item.id,
    name: item.name,
    tags: sanitizeTags(item.tags),
  };
  if (item.subtitle !== undefined) {
    pub.subtitle = item.subtitle;
  }
  if (item.image !== undefined) {
    pub.image = item.image;
  }
  if (item.wikiTitle !== undefined) {
    pub.wikiTitle = item.wikiTitle;
  }
  return pub;
}

function toRevealedItem(item: EntityItem): TwoBucketRevealedItem {
  const revealed: TwoBucketRevealedItem = {
    ...toPublicItem(item),
    tier: item.tier,
  };
  if (item.sabotage !== undefined) {
    revealed.sabotage = item.sabotage;
  }
  if (item.catch !== undefined) {
    revealed.catch = item.catch;
  }
  if (item.revealNote !== undefined) {
    revealed.revealNote = item.revealNote;
  }
  return revealed;
}

// >>> ELIGIBLE VOTERS AND RESULTS
export function getEligibleVoterIds(state: RoomState): string[] {
  return Object.values(state.participants)
    .filter((p) => !p.leftMidGame)
    .sort((a, b) => a.orderSeq - b.orderSeq)
    .map((p) => p.id);
}

export function buildRoomResults(state: RoomState): RoomResults {
  if (state.config.mode === "auction" && state.auctionState != null) {
    const auctionState = state.auctionState;
    const summary = auctionEngine.summary(auctionState);
    const bidderIds = [
      auctionState.config.playerIds[0],
      auctionState.config.playerIds[1],
    ];
    const activeBidderIds = bidderIds.filter((id) => {
      const p = state.participants[id];
      return p !== undefined && !p.leftMidGame;
    });
    const eligibleVoterIds = getEligibleVoterIds(state);

    let method: RoomResults["method"];
    if (activeBidderIds.length <= 1) {
      method = "last_standing";
    } else if (eligibleVoterIds.length >= 3) {
      method = "vote";
    } else {
      method = "deck_rating";
    }

    const voteCounts: Record<string, number> = {};
    for (const id of activeBidderIds) {
      voteCounts[id] = 0;
    }
    const sanitizedVotes: Record<string, string> = {};
    if (method === "vote") {
      for (const voterId of eligibleVoterIds) {
        const target = state.votes[voterId];
        if (target !== undefined && activeBidderIds.includes(target) && target !== voterId) {
          sanitizedVotes[voterId] = target;
          voteCounts[target] = (voteCounts[target] ?? 0) + 1;
        }
      }
    }

    const players: RoomPlayerResult[] = activeBidderIds.map((playerId) => {
      const participant = state.participants[playerId];
      const pSummary =
        summary.players[0].playerId === playerId
          ? summary.players[0]
          : summary.players[1];
      return {
        playerId,
        name: participant?.name ?? playerId,
        kept: pSummary.roster.map((entry) => entry.item),
        cut: [],
        sequence: pSummary.roster.map((entry) => `$${entry.price}`),
        matchPercent: 0,
        votes: voteCounts[playerId] ?? 0,
        deckRating: method === "deck_rating" ? pSummary.deckRating : null,
        totalSpend: pSummary.totalSpend,
        remainingBudget: pSummary.remainingBudget,
        biggestSteal: pSummary.biggestSteal,
        prices: pSummary.roster.map((entry) => entry.price),
      };
    });

    let winnerIds: string[] = [];
    if (method === "last_standing") {
      winnerIds = activeBidderIds.slice();
    } else if (method === "vote") {
      let maxVotes = -1;
      for (const player of players) {
        if (player.votes > maxVotes) {
          maxVotes = player.votes;
          winnerIds = [player.playerId];
        } else if (player.votes === maxVotes) {
          winnerIds.push(player.playerId);
        }
      }
    } else {
      let maxRating = -Infinity;
      for (const player of players) {
        const rating = player.deckRating ?? 0;
        if (rating > maxRating) {
          maxRating = rating;
          winnerIds = [player.playerId];
        } else if (rating === maxRating) {
          winnerIds.push(player.playerId);
        }
      }
    }

    return {
      method,
      basis: state.config.packBasis,
      winnerIds,
      isTie: winnerIds.length > 1,
      players,
      votesByVoter: sanitizedVotes,
      seed: state.seed ?? "",
      packSlug: state.config.packSlug,
      packVersion: state.config.packVersion,
    };
  }

  const activePlayerIds = getActivePlayerIds(state);
  const eligibleVoterIds = getEligibleVoterIds(state);

  let method: RoomResults["method"];
  if (activePlayerIds.length <= 1) {
    method = "last_standing";
  } else if (eligibleVoterIds.length >= 3) {
    method = "vote";
  } else {
    method = "deck_rating";
  }

  const voteCounts: Record<string, number> = {};
  for (const playerId of activePlayerIds) {
    voteCounts[playerId] = 0;
  }

  const sanitizedVotes: Record<string, string> = {};
  if (method === "vote") {
    for (const voterId of eligibleVoterIds) {
      const target = state.votes[voterId];
      if (target !== undefined && activePlayerIds.includes(target) && target !== voterId) {
        sanitizedVotes[voterId] = target;
        voteCounts[target] = (voteCounts[target] ?? 0) + 1;
      }
    }
  }

  if (isPlacementMode(state.config.mode)) {
    const players: RoomPlayerResult[] = activePlayerIds.map((playerId) => {
      const p = state.participants[playerId];
      const pState = state.placementStates?.[playerId];
      const pSummary = pState !== undefined ? cappedPlacementEngine.summary(pState) : undefined;
      return {
        playerId,
        name: p?.name ?? playerId,
        kept: pSummary !== undefined ? pSummary.slots.flatMap((s) => s.items) : [],
        cut: [],
        sequence: [],
        matchPercent: 0,
        votes: voteCounts[playerId] ?? 0,
        deckRating:
          method === "deck_rating" && pSummary !== undefined
            ? computePlacementDeckRating(pSummary)
            : null,
        ...(pSummary !== undefined ? { placementSummary: pSummary } : {}),
      };
    });

    let winnerIds: string[] = [];
    if (method === "last_standing") {
      winnerIds = activePlayerIds.slice();
    } else if (method === "vote") {
      let maxVotes = -1;
      for (const player of players) {
        if (player.votes > maxVotes) {
          maxVotes = player.votes;
          winnerIds = [player.playerId];
        } else if (player.votes === maxVotes) {
          winnerIds.push(player.playerId);
        }
      }
    } else {
      let bestRating = -Infinity;
      let bestTie = -Infinity;
      for (const player of players) {
        const rating = player.deckRating ?? 0;
        const tie =
          player.placementSummary !== undefined
            ? computePlacementWeightedSum(player.placementSummary)
            : 0;
        if (rating > bestRating || (rating === bestRating && tie > bestTie)) {
          bestRating = rating;
          bestTie = tie;
          winnerIds = [player.playerId];
        } else if (rating === bestRating && tie === bestTie) {
          winnerIds.push(player.playerId);
        }
      }
    }

    return {
      method,
      basis: state.config.packBasis,
      winnerIds,
      isTie: winnerIds.length > 1,
      players,
      votesByVoter: sanitizedVotes,
      seed: state.seed ?? "",
      packSlug: state.config.packSlug,
      packVersion: state.config.packVersion,
    };
  }

  if (state.config.mode === "briefcase") {
    const players: RoomPlayerResult[] = activePlayerIds.map((playerId) => {
      const p = state.participants[playerId];
      const bState = state.briefcaseStates?.[playerId];
      const bSummary = bState !== undefined ? briefcaseEngine.summary(bState) : undefined;
      return {
        playerId,
        name: p?.name ?? playerId,
        kept: [],
        cut: [],
        sequence: [],
        matchPercent: 0,
        votes: voteCounts[playerId] ?? 0,
        deckRating:
          method === "deck_rating" && bSummary !== undefined
            ? computeBriefcaseDeckRating(bSummary)
            : null,
        ...(bSummary !== undefined
          ? { briefcaseSummary: bSummary, totalSpend: bSummary.totalCost }
          : {}),
      };
    });

    let winnerIds: string[] = [];
    if (method === "last_standing") {
      winnerIds = activePlayerIds.slice();
    } else if (method === "vote") {
      let maxVotes = -1;
      for (const player of players) {
        if (player.votes > maxVotes) {
          maxVotes = player.votes;
          winnerIds = [player.playerId];
        } else if (player.votes === maxVotes) {
          winnerIds.push(player.playerId);
        }
      }
    } else {
      let bestRating = -Infinity;
      for (const player of players) {
        const rating = player.deckRating ?? 0;
        if (rating > bestRating) {
          bestRating = rating;
          winnerIds = [player.playerId];
        } else if (rating === bestRating) {
          winnerIds.push(player.playerId);
        }
      }
    }

    return {
      method,
      basis: state.config.packBasis,
      winnerIds,
      isTie: winnerIds.length > 1,
      players,
      votesByVoter: sanitizedVotes,
      seed: state.seed ?? "",
      packSlug: state.config.packSlug,
      packVersion: state.config.packVersion,
    };
  }

  if (state.config.mode === "budget") {
    const players: RoomPlayerResult[] = activePlayerIds.map((playerId) => {
      const p = state.participants[playerId];
      const bState = state.budgetStates?.[playerId];
      const bSummary = bState !== undefined ? budgetEngine.summary(bState) : undefined;
      return {
        playerId,
        name: p?.name ?? playerId,
        kept: [],
        cut: [],
        sequence: [],
        matchPercent: 0,
        votes: voteCounts[playerId] ?? 0,
        deckRating:
          method === "deck_rating" && bSummary !== undefined
            ? computeBudgetDeckRating(bSummary)
            : null,
        ...(bSummary !== undefined
          ? {
              budgetSummary: bSummary,
              totalSpend: bSummary.totalSpend,
              remainingBudget: bSummary.remainingBudget,
            }
          : {}),
      };
    });

    let winnerIds: string[] = [];
    if (method === "last_standing") {
      winnerIds = activePlayerIds.slice();
    } else if (method === "vote") {
      let maxVotes = -1;
      for (const player of players) {
        if (player.votes > maxVotes) {
          maxVotes = player.votes;
          winnerIds = [player.playerId];
        } else if (player.votes === maxVotes) {
          winnerIds.push(player.playerId);
        }
      }
    } else {
      let bestRating = -Infinity;
      for (const player of players) {
        const rating = player.deckRating ?? 0;
        if (rating > bestRating) {
          bestRating = rating;
          winnerIds = [player.playerId];
        } else if (rating === bestRating) {
          winnerIds.push(player.playerId);
        }
      }
    }

    return {
      method,
      basis: state.config.packBasis,
      winnerIds,
      isTie: winnerIds.length > 1,
      players,
      votesByVoter: sanitizedVotes,
      seed: state.seed ?? "",
      packSlug: state.config.packSlug,
      packVersion: state.config.packVersion,
    };
  }

  const isAtkDefObjective =
    state.config.mode === "attack_defend" && state.config.packBasis === "objective";

  const players: RoomPlayerResult[] = activePlayerIds.map((playerId) => {
    const participant = state.participants[playerId];
    const pState = state.playerStates[playerId];
    const kept = pState !== undefined ? pState.keep.map(toRevealedItem) : [];
    const cut = pState !== undefined ? pState.cut.map(toRevealedItem) : [];
    const sequence = pState !== undefined ? pState.history.map((h) => h.code) : [];
    const matchPercent =
      computeCumulativeMatchPercent(state.roundHistory, activePlayerIds, playerId) ?? 0;
    const survival = isAtkDefObjective ? computeSurvivalPercent(kept, cut) : null;

    return {
      playerId,
      name: participant?.name ?? playerId,
      kept,
      cut,
      sequence,
      matchPercent,
      votes: voteCounts[playerId] ?? 0,
      deckRating:
        method === "deck_rating"
          ? survival !== null
            ? survival
            : computeDeckRating(kept)
          : null,
      ...(survival !== null ? { survivalPercent: survival } : {}),
    };
  });

  let winnerIds: string[] = [];
  if (method === "last_standing") {
    winnerIds = activePlayerIds.slice();
  } else if (method === "vote") {
    let maxVotes = -1;
    for (const player of players) {
      if (player.votes > maxVotes) {
        maxVotes = player.votes;
        winnerIds = [player.playerId];
      } else if (player.votes === maxVotes) {
        winnerIds.push(player.playerId);
      }
    }
  } else {
    let maxRating = -Infinity;
    for (const player of players) {
      const rating = player.deckRating ?? 0;
      if (rating > maxRating) {
        maxRating = rating;
        winnerIds = [player.playerId];
      } else if (rating === maxRating) {
        winnerIds.push(player.playerId);
      }
    }
  }

  return {
    method,
    basis: state.config.packBasis,
    winnerIds,
    isTie: winnerIds.length > 1,
    players,
    votesByVoter: sanitizedVotes,
    seed: state.seed ?? "",
    packSlug: state.config.packSlug,
    packVersion: state.config.packVersion,
  };
}

// >>> SHARED BUILD PROJECTION
function buildBaseView(state: RoomState, viewerId: string): RoomViewBase {
  const viewer = state.participants[viewerId];
  const participants: RoomViewParticipant[] = Object.values(state.participants)
    .sort((a, b) => a.orderSeq - b.orderSeq)
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      isHost: p.id === state.hostId,
      connected: p.connected,
      ready: p.ready,
      autoPlay: p.autoPlay,
      leftMidGame: p.leftMidGame,
    }));

  return {
    code: state.code,
    deleted: state.deleted,
    phase: state.phase,
    seq: state.seq,
    config: { ...state.config },
    hostId: state.hostId,
    viewerId,
    viewerRole: viewer !== undefined ? viewer.role : null,
    paused: state.paused,
    phaseEndsAt: state.phaseEndsAt,
    participants,
  };
}

function buildAllBuilds(
  state: RoomState,
  activePlayerIds: readonly string[],
): RoomViewBuild[] {
  return activePlayerIds.map((playerId) => {
    const participant = state.participants[playerId];
    const pState = state.playerStates[playerId];
    const kept = pState !== undefined ? pState.keep.map(toRevealedItem) : [];
    const cut = pState !== undefined ? pState.cut.map(toRevealedItem) : [];
    const sequence = pState !== undefined ? pState.history.map((h) => h.code) : [];
    const matchPercent =
      computeCumulativeMatchPercent(state.roundHistory, activePlayerIds, playerId) ?? 0;

    return {
      playerId,
      name: participant?.name ?? playerId,
      kept,
      cut,
      sequence,
      matchPercent,
      hasVoted: state.votes[playerId] !== undefined,
    };
  });
}

// >>> PHASE VIEW BUILDER
export function buildRoomView(state: RoomState, viewerId: string): RoomView {
  const base = buildBaseView(state, viewerId);
  const activePlayerIds = getActivePlayerIds(state);

  if (state.phase === "lobby") {
    return {
      ...base,
      phase: "lobby",
      canStart: activePlayerIds.length >= MIN_PLAYERS_TO_START,
    };
  }

  if (state.phase === "countdown") {
    const totalItems =
      state.config.mode === "briefcase"
        ? (state.briefcaseDeck?.length ?? 0)
        : state.config.mode === "budget"
          ? (state.budgetDeck?.length ?? 0)
          : state.deck.length;
    return {
      ...base,
      phase: "countdown",
      totalItems,
    };
  }

  if (state.phase === "collecting") {
    if (state.config.mode === "auction" && state.auctionState != null) {
      const aView = auctionEngine.view(state.auctionState, viewerId);
      const bidderIds = [
        state.auctionState.config.playerIds[0],
        state.auctionState.config.playerIds[1],
      ];
      const currentItem: TwoBucketPublicItem =
        aView.currentItem ?? { id: "unknown", name: "Unknown", tags: [] };

      const players: RoomViewPlayerProgress[] = bidderIds.map((playerId, idx) => {
        const p = state.participants[playerId];
        const slot = idx === 0 ? aView.players[0] : aView.players[1];
        const lockedIn =
          aView.bidding === "sealed"
            ? slot.hasSubmittedSealed
            : aView.turnPlayerId !== playerId;
        return {
          playerId,
          name: p?.name ?? playerId,
          connected: p?.connected ?? false,
          autoPlay: p?.autoPlay ?? false,
          lockedIn,
          forced: aView.isAutoFill && aView.autoFillPlayerId === playerId,
          keepCount: slot.rosterCount,
          cutCount: 0,
        };
      });

      return {
        ...base,
        phase: "collecting",
        turn: aView.currentIndex,
        totalItems: aView.totalItems,
        currentItem,
        players,
        viewerForced: null,
        viewerLocked:
          aView.bidding === "sealed"
            ? aView.viewerHasSealedBid
            : aView.turnPlayerId !== viewerId,
        viewerKeepCount: 0,
        viewerCutCount: 0,
        viewerSequence: [],
        auction: { ...aView, isOver: false, summary: null },
      };
    }

    if (isPlacementMode(state.config.mode)) {
      const rawItem = state.deck[state.turn];
      const currentItem: TwoBucketPublicItem =
        rawItem !== undefined
          ? toPublicItem(rawItem)
          : { id: "unknown", name: "Unknown", tags: [] };
      const players: RoomViewPlayerProgress[] = activePlayerIds.map((playerId) => {
        const p = state.participants[playerId];
        return {
          playerId,
          name: p?.name ?? playerId,
          connected: p?.connected ?? false,
          autoPlay: p?.autoPlay ?? false,
          lockedIn: state.pendingSlotChoices?.[playerId] !== undefined,
          forced: state.pendingForced[playerId] === true,
          keepCount: state.turn,
          cutCount: 0,
        };
      });
      const viewerState = state.placementStates?.[viewerId];
      const pView =
        viewerState !== undefined
          ? cappedPlacementEngine.view(viewerState, viewerId)
          : undefined;

      return {
        ...base,
        phase: "collecting",
        turn: state.turn,
        totalItems: state.deck.length,
        currentItem,
        players,
        viewerForced: null,
        viewerLocked: state.pendingSlotChoices?.[viewerId] !== undefined,
        viewerKeepCount: state.turn,
        viewerCutCount: 0,
        viewerSequence: [],
        ...(pView !== undefined ? { placement: pView } : {}),
      };
    }

    if (state.config.mode === "briefcase") {
      const round = state.briefcaseDeck?.[state.turn];
      const currentItem: TwoBucketPublicItem = {
        id: round?.slotId ?? `round-${state.turn}`,
        name: round?.label ?? `Round ${state.turn + 1}`,
        tags: [],
      };
      const players: RoomViewPlayerProgress[] = activePlayerIds.map((playerId) => {
        const p = state.participants[playerId];
        return {
          playerId,
          name: p?.name ?? playerId,
          connected: p?.connected ?? false,
          autoPlay: p?.autoPlay ?? false,
          lockedIn: state.pendingBriefcaseLocked?.[playerId] === true,
          forced: false,
          keepCount: state.turn,
          cutCount: 0,
        };
      });
      const viewerState = state.briefcaseStates?.[viewerId];
      const bView =
        viewerState !== undefined
          ? briefcaseEngine.view(viewerState, viewerId)
          : undefined;

      return {
        ...base,
        phase: "collecting",
        turn: state.turn,
        totalItems: state.briefcaseDeck?.length ?? 0,
        currentItem,
        players,
        viewerForced: null,
        viewerLocked: state.pendingBriefcaseLocked?.[viewerId] === true,
        viewerKeepCount: state.turn,
        viewerCutCount: 0,
        viewerSequence: [],
        ...(bView !== undefined ? { briefcase: bView } : {}),
      };
    }

    if (state.config.mode === "budget") {
      const level = state.budgetDeck?.[state.turn];
      const currentItem: TwoBucketPublicItem = {
        id: level?.slotId ?? `level-${state.turn}`,
        name: level?.label ?? `Level ${state.turn + 1}`,
        tags: [],
      };
      const players: RoomViewPlayerProgress[] = activePlayerIds.map((playerId) => {
        const p = state.participants[playerId];
        return {
          playerId,
          name: p?.name ?? playerId,
          connected: p?.connected ?? false,
          autoPlay: p?.autoPlay ?? false,
          lockedIn: state.pendingBudgetChoices?.[playerId] !== undefined,
          forced: false,
          keepCount: state.turn,
          cutCount: 0,
        };
      });
      const viewerState = state.budgetStates?.[viewerId];
      const bView =
        viewerState !== undefined
          ? budgetEngine.view(viewerState, viewerId)
          : undefined;

      return {
        ...base,
        phase: "collecting",
        turn: state.turn,
        totalItems: state.budgetDeck?.length ?? 0,
        currentItem,
        players,
        viewerForced: null,
        viewerLocked: state.pendingBudgetChoices?.[viewerId] !== undefined,
        viewerKeepCount: state.turn,
        viewerCutCount: 0,
        viewerSequence: [],
        ...(bView !== undefined ? { budget: bView } : {}),
      };
    }

    const rawItem = state.deck[state.turn];
    const currentItem: TwoBucketPublicItem =
      rawItem !== undefined
        ? toPublicItem(rawItem)
        : { id: "unknown", name: "Unknown", tags: [] };

    const players: RoomViewPlayerProgress[] = activePlayerIds.map((playerId) => {
      const p = state.participants[playerId];
      const pState = state.playerStates[playerId];
      return {
        playerId,
        name: p?.name ?? playerId,
        connected: p?.connected ?? false,
        autoPlay: p?.autoPlay ?? false,
        lockedIn: state.pendingChoices[playerId] !== undefined,
        forced: state.pendingForced[playerId] === true,
        keepCount: pState?.keep.length ?? 0,
        cutCount: pState?.cut.length ?? 0,
      };
    });

    const viewerState = state.playerStates[viewerId];
    const viewerEngineView =
      viewerState !== undefined
        ? twoBucketEngine.view(viewerState, viewerId)
        : null;

    return {
      ...base,
      phase: "collecting",
      turn: state.turn,
      totalItems: state.deck.length,
      currentItem,
      players,
      viewerForced: viewerEngineView?.forced ?? null,
      viewerLocked: state.pendingChoices[viewerId] !== undefined,
      viewerKeepCount: viewerEngineView?.keepCount ?? 0,
      viewerCutCount: viewerEngineView?.cutCount ?? 0,
      viewerSequence: viewerEngineView?.sequence ?? [],
    };
  }

  if (state.phase === "reveal") {
    if (state.config.mode === "auction" && state.auctionState != null) {
      const aView = auctionEngine.view(state.auctionState, viewerId);
      const last = aView.lastAward;
      const item: TwoBucketPublicItem =
        last?.item ?? { id: "unknown", name: "Unknown", tags: [] };

      return {
        ...base,
        phase: "reveal",
        turn: last?.itemIndex ?? Math.max(0, aView.currentIndex - 1),
        totalItems: aView.totalItems,
        item,
        entries: [],
        viewerMatchPercent: null,
        viewerRoundMatchPercent: null,
        viewerForcedBanner: last?.autoFill
          ? "AUTO-FILL AT $1"
          : last?.autoFolded
            ? "AUTO-FOLD (MAX REACHED)"
            : null,
        auction: { ...aView, isOver: false, summary: null },
      };
    }

    if (isPlacementMode(state.config.mode)) {
      const rawItem = state.deck[state.turn];
      const item: TwoBucketPublicItem =
        rawItem !== undefined
          ? toPublicItem(rawItem)
          : { id: "unknown", name: "Unknown", tags: [] };
      const placementReveals: RoomViewPlacementReveal[] = activePlayerIds
        .map((playerId) => {
          const p = state.participants[playerId];
          const pState = state.placementStates?.[playerId];
          const hist = pState?.history[state.turn];
          if (hist === undefined || pState === undefined) return null;
          const slot = pState.config.slots.find((s) => s.id === hist.slotId);
          return {
            playerId,
            name: p?.name ?? playerId,
            slotId: hist.slotId,
            slotLabel: slot?.label ?? hist.slotId,
            forced: hist.forced,
          };
        })
        .filter((e): e is RoomViewPlacementReveal => e !== null);
      const mine = placementReveals.find((e) => e.playerId === viewerId);

      return {
        ...base,
        phase: "reveal",
        turn: state.turn,
        totalItems: state.deck.length,
        item,
        entries: [],
        viewerMatchPercent: null,
        viewerRoundMatchPercent: null,
        viewerForcedBanner: mine?.forced ? `FORCED TO ${mine.slotLabel}` : null,
        placementReveals,
      };
    }

    if (state.config.mode === "briefcase") {
      const roundSample = state.briefcaseDeck?.[state.turn];
      const item: TwoBucketPublicItem = {
        id: roundSample?.slotId ?? `round-${state.turn}`,
        name: roundSample?.label ?? `Round ${state.turn + 1}`,
        tags: [],
      };
      const briefcaseReveals: RoomViewBriefcaseReveal[] = activePlayerIds
        .map((playerId) => {
          const p = state.participants[playerId];
          const bState = state.briefcaseStates?.[playerId];
          if (bState === undefined) return null;
          const rev = buildBriefcaseRoundReveal(bState, state.turn);
          if (rev === null) return null;
          return {
            playerId,
            name: p?.name ?? playerId,
            round: rev,
          };
        })
        .filter((e): e is RoomViewBriefcaseReveal => e !== null);

      return {
        ...base,
        phase: "reveal",
        turn: state.turn,
        totalItems: state.briefcaseDeck?.length ?? 0,
        item,
        entries: [],
        viewerMatchPercent: null,
        viewerRoundMatchPercent: null,
        viewerForcedBanner: null,
        briefcaseReveals,
      };
    }

    if (state.config.mode === "budget") {
      const level = state.budgetDeck?.[state.turn];
      const item: TwoBucketPublicItem = {
        id: level?.slotId ?? `level-${state.turn}`,
        name: level?.label ?? `Level ${state.turn + 1}`,
        tags: [],
      };
      const roundEntry = state.roundHistory[state.turn];
      const budgetReveals: RoomViewBudgetReveal[] = activePlayerIds
        .map((playerId): RoomViewBudgetReveal | null => {
          const p = state.participants[playerId];
          const bState = state.budgetStates?.[playerId];
          const pick = bState?.picks[state.turn];
          if (pick === undefined) return null;
          return {
            playerId,
            name: p?.name ?? playerId,
            optionName: pick.option.name,
            cost: pick.option.cost,
            autoBuy: roundEntry?.forcedByPlayer[playerId] === true,
          };
        })
        .filter((e): e is RoomViewBudgetReveal => e !== null);

      return {
        ...base,
        phase: "reveal",
        turn: state.turn,
        totalItems: state.budgetDeck?.length ?? 0,
        item,
        entries: [],
        viewerMatchPercent: null,
        viewerRoundMatchPercent: null,
        viewerForcedBanner: null,
        budgetReveals,
      };
    }

    const rawItem = state.deck[state.turn];
    const item: TwoBucketPublicItem =
      rawItem !== undefined
        ? toPublicItem(rawItem)
        : { id: "unknown", name: "Unknown", tags: [] };

    const roundEntry = state.roundHistory[state.turn];
    const choices = roundEntry?.choices ?? {};
    const forcedByPlayer = roundEntry?.forcedByPlayer ?? {};

    const entries: RoomViewRevealEntry[] = activePlayerIds
      .map((playerId) => {
        const choice = choices[playerId];
        if (choice === undefined) {
          return null;
        }
        const p = state.participants[playerId];
        const pState = state.playerStates[playerId];
        const code =
          choice === "keep"
            ? pState?.config.keepCode ?? "K"
            : pState?.config.cutCode ?? "C";
        return {
          playerId,
          name: p?.name ?? playerId,
          choice,
          code,
          forced: forcedByPlayer[playerId] === true,
          matchPercent: computeRoundMatchPercent(choices, activePlayerIds, playerId),
        };
      })
      .filter((entry): entry is RoomViewRevealEntry => entry !== null);

    let viewerForcedBanner: string | null = null;
    if (forcedByPlayer[viewerId] === true) {
      const viewerChoice = choices[viewerId];
      const viewerState = state.playerStates[viewerId];
      if (viewerChoice === "keep") {
        viewerForcedBanner = viewerState?.config.forcedKeepBanner ?? "FORCED KEEP";
      } else if (viewerChoice === "cut") {
        viewerForcedBanner = viewerState?.config.forcedCutBanner ?? "AUTO-CUT: MISSED";
      }
    }

    return {
      ...base,
      phase: "reveal",
      turn: state.turn,
      totalItems: state.deck.length,
      item,
      entries,
      viewerMatchPercent: computeCumulativeMatchPercent(
        state.roundHistory,
        activePlayerIds,
        viewerId,
      ),
      viewerRoundMatchPercent: computeRoundMatchPercent(
        choices,
        activePlayerIds,
        viewerId,
      ),
      viewerForcedBanner,
    };
  }

  if (state.phase === "showdown") {
    const voterIds = getEligibleVoterIds(state);
    if (state.config.mode === "auction" && state.auctionState != null) {
      const aView = auctionEngine.view(state.auctionState, viewerId);
      const bidderIds = [
        state.auctionState.config.playerIds[0],
        state.auctionState.config.playerIds[1],
      ].filter((id) => state.participants[id]?.leftMidGame !== true);
      const builds: RoomViewBuild[] = (aView.summary?.players ?? [])
        .filter((ps) => bidderIds.includes(ps.playerId))
        .map((ps) => ({
          playerId: ps.playerId,
          name: state.participants[ps.playerId]?.name ?? ps.playerId,
          kept: ps.roster.map((e) => e.item),
          cut: [],
          sequence: ps.roster.map((e) => `$${e.price}`),
          matchPercent: 0,
          hasVoted: state.votes[ps.playerId] !== undefined,
        }));
      return {
        ...base,
        phase: "showdown",
        builds,
        voterCount: voterIds.length,
        willVote: bidderIds.length >= 2 && voterIds.length >= 3,
        auctionSummary: aView,
      };
    }
    if (isPlacementMode(state.config.mode)) {
      const placementSummaries: Record<string, PlacementSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const pState = state.placementStates?.[playerId];
        const sum = pState !== undefined ? cappedPlacementEngine.summary(pState) : undefined;
        if (sum !== undefined) placementSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: sum !== undefined ? sum.slots.flatMap((s) => s.items) : [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "showdown",
        builds,
        voterCount: voterIds.length,
        willVote: activePlayerIds.length >= 2 && voterIds.length >= 3,
        placementSummaries,
      };
    }

    if (state.config.mode === "briefcase") {
      const briefcaseSummaries: Record<string, BriefcaseSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const bState = state.briefcaseStates?.[playerId];
        const sum = bState !== undefined ? briefcaseEngine.summary(bState) : undefined;
        if (sum !== undefined) briefcaseSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "showdown",
        builds,
        voterCount: voterIds.length,
        willVote: activePlayerIds.length >= 2 && voterIds.length >= 3,
        briefcaseSummaries,
      };
    }

    if (state.config.mode === "budget") {
      const budgetSummaries: Record<string, BudgetSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const bState = state.budgetStates?.[playerId];
        const sum = bState !== undefined ? budgetEngine.summary(bState) : undefined;
        if (sum !== undefined) budgetSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "showdown",
        builds,
        voterCount: voterIds.length,
        willVote: activePlayerIds.length >= 2 && voterIds.length >= 3,
        budgetSummaries,
      };
    }

    return {
      ...base,
      phase: "showdown",
      builds: buildAllBuilds(state, activePlayerIds),
      voterCount: voterIds.length,
      willVote: activePlayerIds.length >= 2 && voterIds.length >= 3,
    };
  }

  if (state.phase === "voting") {
    const eligibleVoterIds = getEligibleVoterIds(state);
    const votedVoterIds = eligibleVoterIds.filter(
      (id) => state.votes[id] !== undefined,
    );
    const viewerEligible = eligibleVoterIds.includes(viewerId);
    const viewerHasVoted = state.votes[viewerId] !== undefined;

    if (state.config.mode === "auction" && state.auctionState != null) {
      const aView = auctionEngine.view(state.auctionState, viewerId);
      const bidderIds = [
        state.auctionState.config.playerIds[0],
        state.auctionState.config.playerIds[1],
      ].filter((id) => state.participants[id]?.leftMidGame !== true);
      const builds: RoomViewBuild[] = (aView.summary?.players ?? [])
        .filter((ps) => bidderIds.includes(ps.playerId))
        .map((ps) => ({
          playerId: ps.playerId,
          name: state.participants[ps.playerId]?.name ?? ps.playerId,
          kept: ps.roster.map((e) => e.item),
          cut: [],
          sequence: ps.roster.map((e) => `$${e.price}`),
          matchPercent: 0,
          hasVoted: state.votes[ps.playerId] !== undefined,
        }));
      return {
        ...base,
        phase: "voting",
        builds,
        eligibleVoterIds,
        votedVoterIds,
        viewerCanVote: viewerEligible && !viewerHasVoted,
        viewerHasVoted,
        auctionSummary: aView,
      };
    }

    if (isPlacementMode(state.config.mode)) {
      const placementSummaries: Record<string, PlacementSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const pState = state.placementStates?.[playerId];
        const sum = pState !== undefined ? cappedPlacementEngine.summary(pState) : undefined;
        if (sum !== undefined) placementSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: sum !== undefined ? sum.slots.flatMap((s) => s.items) : [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "voting",
        builds,
        eligibleVoterIds,
        votedVoterIds,
        viewerCanVote: viewerEligible && !viewerHasVoted,
        viewerHasVoted,
        placementSummaries,
      };
    }

    if (state.config.mode === "briefcase") {
      const briefcaseSummaries: Record<string, BriefcaseSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const bState = state.briefcaseStates?.[playerId];
        const sum = bState !== undefined ? briefcaseEngine.summary(bState) : undefined;
        if (sum !== undefined) briefcaseSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "voting",
        builds,
        eligibleVoterIds,
        votedVoterIds,
        viewerCanVote: viewerEligible && !viewerHasVoted,
        viewerHasVoted,
        briefcaseSummaries,
      };
    }

    if (state.config.mode === "budget") {
      const budgetSummaries: Record<string, BudgetSummary> = {};
      const builds: RoomViewBuild[] = activePlayerIds.map((playerId) => {
        const bState = state.budgetStates?.[playerId];
        const sum = bState !== undefined ? budgetEngine.summary(bState) : undefined;
        if (sum !== undefined) budgetSummaries[playerId] = sum;
        return {
          playerId,
          name: state.participants[playerId]?.name ?? playerId,
          kept: [],
          cut: [],
          sequence: [],
          matchPercent: 0,
          hasVoted: state.votes[playerId] !== undefined,
        };
      });
      return {
        ...base,
        phase: "voting",
        builds,
        eligibleVoterIds,
        votedVoterIds,
        viewerCanVote: viewerEligible && !viewerHasVoted,
        viewerHasVoted,
        budgetSummaries,
      };
    }

    return {
      ...base,
      phase: "voting",
      builds: buildAllBuilds(state, activePlayerIds),
      eligibleVoterIds,
      votedVoterIds,
      viewerCanVote: viewerEligible && !viewerHasVoted,
      viewerHasVoted,
    };
  }

  return {
    ...base,
    phase: "results",
    results: state.results ?? buildRoomResults(state),
  };
}
