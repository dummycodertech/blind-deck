import { twoBucketEngine } from "../engine/twoBucket.ts";
import type {
  TwoBucketPublicItem,
  TwoBucketRevealedItem,
} from "../engine/types.ts";
import type { EntityItem } from "../schemas/pack.ts";
import {
  computeCumulativeMatchPercent,
  computeDeckRating,
  computeRoundMatchPercent,
  getActivePlayerIds,
} from "./rating.ts";
import {
  MIN_PLAYERS_TO_START,
  type RoomPlayerResult,
  type RoomResults,
  type RoomState,
  type RoomView,
  type RoomViewBase,
  type RoomViewBuild,
  type RoomViewParticipant,
  type RoomViewPlayerProgress,
  type RoomViewRevealEntry,
} from "./types.ts";

// >>> ITEM PROJECTIONS
function toPublicItem(item: EntityItem): TwoBucketPublicItem {
  const pub: TwoBucketPublicItem = {
    id: item.id,
    name: item.name,
    tags: item.tags.slice(),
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

  const players: RoomPlayerResult[] = activePlayerIds.map((playerId) => {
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
      votes: voteCounts[playerId] ?? 0,
      deckRating: method === "deck_rating" ? computeDeckRating(kept) : null,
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
    return {
      ...base,
      phase: "countdown",
      totalItems: state.deck.length,
    };
  }

  if (state.phase === "collecting") {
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
