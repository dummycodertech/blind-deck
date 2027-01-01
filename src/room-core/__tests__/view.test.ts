import { describe, expect, it } from "vitest";
import { twoBucketEngine } from "../../engine/twoBucket.ts";
import { KEEP_CUT_CONFIG } from "../../engine/types.ts";
import type { EntityItem } from "../../schemas/pack.ts";
import type { RoomState } from "../types.ts";
import { buildRoomResults, buildRoomView } from "../view.ts";

// >>> FIXTURES
const SECRET_SEED = "SUPERSECRETSEED9";
const SECRET_TOKEN_1 = "tok-secret-p1-abcdef";
const SECRET_TOKEN_2 = "tok-secret-p2-ghijkl";
const SECRET_CONN_1 = "conn-internal-111";
const SECRET_CONN_2 = "conn-internal-222";

function makeDeck10(): EntityItem[] {
  return Array.from({ length: 10 }, (_, idx) => ({
    id: `card-secret-${idx + 1}`,
    name: `Card ${idx + 1}`,
    subtitle: `Sub ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === 7,
    tags: ["tag"],
  }));
}

function makeBaseState(phase: RoomState["phase"]): RoomState {
  const deck = makeDeck10();
  const p1State = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
  const p2State = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
  const p3State = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);

  return {
    code: "AB234",
    deleted: false,
    phase,
    seq: 5,
    config: {
      mode: "keep_cut",
      packSlug: "ipl-legends",
      packTitle: "IPL Legends",
      packVersion: 2,
      packBasis: "taste",
      turnTimerSec: 20,
    },
    hostId: "p1",
    nextOrderSeq: 4,
    participants: {
      p1: {
        id: "p1",
        name: "Alice",
        role: "player",
        rejoinToken: SECRET_TOKEN_1,
        joinedAt: 1000,
        orderSeq: 1,
        connected: true,
        connectionId: SECRET_CONN_1,
        ready: true,
        leftMidGame: false,
        autoPlay: false,
        graceUntil: null,
      },
      p2: {
        id: "p2",
        name: "Bob",
        role: "player",
        rejoinToken: SECRET_TOKEN_2,
        joinedAt: 2000,
        orderSeq: 2,
        connected: true,
        connectionId: SECRET_CONN_2,
        ready: true,
        leftMidGame: false,
        autoPlay: false,
        graceUntil: null,
      },
      spec1: {
        id: "spec1",
        name: "Carol",
        role: "spectator",
        rejoinToken: "tok-spec-999",
        joinedAt: 3000,
        orderSeq: 3,
        connected: true,
        connectionId: "conn-spec-333",
        ready: false,
        leftMidGame: false,
        autoPlay: false,
        graceUntil: null,
      },
    },
    seed: SECRET_SEED,
    deck,
    playerStates: { p1: p1State, p2: p2State, p3: p3State },
    turn: 0,
    pendingChoices: {},
    pendingForced: {},
    roundHistory: [],
    votes: {},
    results: null,
    phaseEndsAt: 50_000,
    hostMigrateAt: null,
    emptyDeleteAt: null,
    paused: false,
    pausedAt: null,
  };
}

function advancePlayerState(state: RoomState, choices: ReadonlyArray<"keep" | "cut">): RoomState {
  const deck = state.deck;
  const nextPlayerStates = { ...state.playerStates };
  for (const playerId of ["p1", "p2"]) {
    let s = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
    for (const c of choices) {
      const res = twoBucketEngine.reduce(s, { type: "place", bucket: c });
      if (res.ok) s = res.state;
    }
    nextPlayerStates[playerId] = s;
  }
  return { ...state, playerStates: nextPlayerStates };
}

// >>> LEAK TESTS
describe("buildRoomView leak protection", () => {
  it("never leaks seed, tokens, connectionIds, future items, tier, sabotage, or secret choices before allowed", () => {
    // Lobby
    const lobbyJson = JSON.stringify(buildRoomView(makeBaseState("lobby"), "p1"));
    expect(lobbyJson).not.toContain(SECRET_SEED);
    expect(lobbyJson).not.toContain(SECRET_TOKEN_1);
    expect(lobbyJson).not.toContain(SECRET_CONN_1);
    expect(lobbyJson).not.toContain("card-secret-1");

    // Countdown
    const countdownJson = JSON.stringify(buildRoomView(makeBaseState("countdown"), "p1"));
    expect(countdownJson).not.toContain(SECRET_SEED);
    expect(countdownJson).not.toContain("card-secret-1");
    expect(countdownJson).not.toContain('"tier"');

    // Collecting: p2 already locked "cut"; p1 must NOT see "cut" or future cards.
    const collectingState: RoomState = {
      ...makeBaseState("collecting"),
      turn: 1,
      pendingChoices: { p2: "cut" },
    };
    const collectingView = buildRoomView(collectingState, "p1");
    const collectingJson = JSON.stringify(collectingView);
    expect(collectingJson).not.toContain(SECRET_SEED);
    expect(collectingJson).not.toContain(SECRET_TOKEN_2);
    expect(collectingJson).not.toContain(SECRET_CONN_2);
    expect(collectingJson).not.toContain('"tier"');
    expect(collectingJson).not.toContain('"sabotage"');
    expect(collectingJson).not.toContain('"cut"');
    expect(collectingJson).toContain("card-secret-2");
    expect(collectingJson).not.toContain("card-secret-3");
    expect(collectingJson).not.toContain("card-secret-10");
    if (collectingView.phase === "collecting") {
      expect(collectingView.players.find((p) => p.playerId === "p2")?.lockedIn).toBe(true);
    }

    // Reveal: current round choices visible, still NO seed, NO future items, NO tier/sabotage.
    const revealState: RoomState = {
      ...makeBaseState("reveal"),
      turn: 0,
      roundHistory: [
        {
          itemId: "card-secret-1",
          choices: { p1: "keep", p2: "cut" },
          forcedByPlayer: { p1: false, p2: false },
        },
      ],
    };
    const revealJson = JSON.stringify(buildRoomView(revealState, "p1"));
    expect(revealJson).not.toContain(SECRET_SEED);
    expect(revealJson).not.toContain('"tier"');
    expect(revealJson).not.toContain('"sabotage"');
    expect(revealJson).not.toContain("card-secret-2");
    expect(revealJson).toContain('"keep"');
    expect(revealJson).toContain('"cut"');
  });

  it("reveals builds in showdown and keeps all builds visible in voting without leaking seed or vote targets", () => {
    const pattern: ReadonlyArray<"keep" | "cut"> = [
      "keep", "cut", "keep", "cut", "keep", "cut", "keep", "cut", "keep", "cut",
    ];
    const showdownState = advancePlayerState(makeBaseState("showdown"), pattern);
    const showdownView = buildRoomView(showdownState, "p1");
    const showdownJson = JSON.stringify(showdownView);

    expect(showdownJson).not.toContain(SECRET_SEED);
    expect(showdownJson).not.toContain(SECRET_TOKEN_1);
    expect(showdownJson).toContain('"tier"');
    if (showdownView.phase === "showdown") {
      expect(showdownView.builds).toHaveLength(2);
      expect(showdownView.willVote).toBe(true);
    }

    const votingState: RoomState = {
      ...advancePlayerState(makeBaseState("voting"), pattern),
      votes: { p1: "p2" },
    };
    const votingView = buildRoomView(votingState, "p2");
    const votingJson = JSON.stringify(votingView);
    expect(votingJson).not.toContain(SECRET_SEED);
    expect(votingJson).not.toContain('"votesByVoter"');
    if (votingView.phase === "voting") {
      expect(votingView.builds).toHaveLength(2);
      expect(votingView.votedVoterIds).toEqual(["p1"]);
      expect(votingView.viewerCanVote).toBe(true);
      expect(votingView.viewerHasVoted).toBe(false);
    }
  });

  it("reveals seed only in results while still omitting tokens and connectionIds", () => {
    const pattern: ReadonlyArray<"keep" | "cut"> = [
      "keep", "cut", "keep", "cut", "keep", "cut", "keep", "cut", "keep", "cut",
    ];
    const baseResultsState: RoomState = {
      ...advancePlayerState(makeBaseState("results"), pattern),
      votes: { p1: "p2", p2: "p1", spec1: "p2" },
    };
    const savedResults = buildRoomResults(baseResultsState);
    const resultsState: RoomState = {
      ...baseResultsState,
      results: savedResults,
    };

    const view = buildRoomView(resultsState, "p1");
    const json = JSON.stringify(view);
    expect(json).toContain(SECRET_SEED);
    expect(json).not.toContain(SECRET_TOKEN_1);
    expect(json).not.toContain(SECRET_CONN_1);

    if (view.phase === "results") {
      expect(view.results.method).toBe("vote");
      expect(view.results.winnerIds).toEqual(["p2"]);
      expect(view.results.isTie).toBe(false);
    }

    // Even if p2 is marked leftMidGame afterward, view reads the saved copy unchanged.
    const afterWinnerLeaves: RoomState = {
      ...resultsState,
      participants: {
        ...resultsState.participants,
        p2: { ...resultsState.participants["p2"]!, leftMidGame: true }, // fixture has p2
      },
    };
    const postLeaveView = buildRoomView(afterWinnerLeaves, "p1");
    if (postLeaveView.phase === "results") {
      expect(postLeaveView.results).toEqual(savedResults);
    }
  });

  it("switches to deck_rating when 2 players and 0 spectators, and last_standing when 1 player remains", () => {
    const deck = makeDeck10();
    const p1AllHigh = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);
    const p2AllLow = twoBucketEngine.init(deck, KEEP_CUT_CONFIG);

    // Give p1 higher effectiveTier picks and p2 lower picks (including sabotage card index 7).
    let s1 = p1AllHigh;
    for (const b of ["cut", "cut", "keep", "keep", "keep", "cut", "cut", "cut", "keep", "keep"] as const) {
      const r = twoBucketEngine.reduce(s1, { type: "place", bucket: b });
      if (r.ok) s1 = r.state;
    }
    let s2 = p2AllLow;
    for (const b of ["keep", "keep", "cut", "cut", "cut", "keep", "keep", "keep", "cut", "cut"] as const) {
      const r = twoBucketEngine.reduce(s2, { type: "place", bucket: b });
      if (r.ok) s2 = r.state;
    }

    const twoPlayerState = makeBaseState("results");
    delete twoPlayerState.participants["spec1"];
    twoPlayerState.playerStates = { p1: s1, p2: s2 };

    const ratingResults = buildRoomResults(twoPlayerState);
    expect(ratingResults.method).toBe("deck_rating");
    expect(ratingResults.basis).toBe("taste");
    expect(ratingResults.winnerIds).toEqual(["p1"]);
    expect(ratingResults.players.every((p) => p.deckRating !== null)).toBe(true);

    twoPlayerState.participants["p2"] = {
      ...twoPlayerState.participants["p2"]!, // fixture has p2
      leftMidGame: true,
    };
    const loneResults = buildRoomResults(twoPlayerState);
    expect(loneResults.method).toBe("last_standing");
    expect(loneResults.winnerIds).toEqual(["p1"]);
    expect(loneResults.players).toHaveLength(1);
  });
});
