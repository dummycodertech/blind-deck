import { describe, expect, it } from "vitest";
import type { EntityItem } from "../../schemas/pack.ts";
import { createRoomState, resolveAuctionSeats, roomReduce } from "../roomCore.ts";
import {
  AUCTION_OPENING_MS,
  AUCTION_RAISE_MS,
  AUCTION_SEALED_MS,
  ROOM_COUNTDOWN_MS,
  ROOM_REVEAL_MS,
  type RoomConfig,
  type RoomState,
} from "../types.ts";
import { buildRoomView } from "../view.ts";

// >>> FIXTURES
function makeDeck(count: number): EntityItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `auc-${idx + 1}`,
    name: `Card ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === count - 2,
    tags: [],
  }));
}

function makeAuctionRoom(overrides: Partial<RoomConfig> = {}, now = 0): RoomState {
  return createRoomState({
    code: "AU234",
    now,
    config: {
      mode: "auction",
      packSlug: "ipl-legends",
      packTitle: "IPL Legends",
      packVersion: 2,
      packBasis: "taste",
      turnTimerSec: 20,
      bidding: "open",
      rosterSize: 4,
      auctionSeatIds: null,
      ...overrides,
    },
  });
}

function join(state: RoomState, id: string, name: string, now: number) {
  return roomReduce(
    state,
    {
      type: "join",
      playerId: id,
      connectionId: `conn-${id}`,
      name,
      newRejoinToken: `tok-${id}`,
    },
    now,
  ).state;
}

// >>> TESTS
describe("RoomCore auction mode", () => {
  it("defaults seats to first 2 ready players (fallback earliest connected) and honors host override", () => {
    let state = makeAuctionRoom();
    state = join(state, "p1", "Alice", 1);
    state = join(state, "p2", "Bob", 2);
    state = join(state, "p3", "Carol", 3);

    // No one ready -> earliest 2 connected.
    expect(resolveAuctionSeats(state)).toEqual(["p1", "p2"]);

    // Bob and Carol ready -> Bob and Carol seated by default!
    state = roomReduce(state, { type: "ready", playerId: "p2", ready: true }, 4).state;
    state = roomReduce(state, { type: "ready", playerId: "p3", ready: true }, 5).state;
    expect(resolveAuctionSeats(state)).toEqual(["p2", "p3"]);

    // Host overrides to Alice and Carol.
    state = roomReduce(
      state,
      { type: "configure", playerId: "p1", auctionSeatIds: ["p1", "p3"] },
      6,
    ).state;
    expect(resolveAuctionSeats(state)).toEqual(["p1", "p3"]);
  });

  it("runs open auction with 12 s / 7 s timers, unseated watcher voting, and blocks unseated actions", () => {
    let state = makeAuctionRoom({ bidding: "open", rosterSize: 4 });
    state = join(state, "p1", "Alice", 1);
    state = join(state, "p2", "Bob", 2);
    state = join(state, "p3", "Carol", 3);

    const SECRET_SEED = "AUCROOM99";
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: SECRET_SEED, deck: makeDeck(8) },
      10,
    ).state;
    let now = 10 + ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("collecting");
    expect(state.phaseEndsAt).toBe(now + AUCTION_OPENING_MS);

    // Unseated player p3 cannot bid.
    const watcherBid = roomReduce(
      state,
      { type: "action", playerId: "p3", turn: 0, action: { type: "bid", amount: 1 } },
      now + 100,
    );
    expect(watcherBid.outbox[0]).toMatchObject({ type: "error", code: "NOT_SEATED_BIDDER" });

    // Opening bid sets 7 s raise timer.
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "bid", amount: 2 } },
      now + 500,
    ).state;
    expect(state.phaseEndsAt).toBe(now + 500 + AUCTION_RAISE_MS);

    // Timeout folds responder -> 3 s reveal.
    now = state.phaseEndsAt!; // 7s timer set above
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("reveal");
    expect(state.auctionState?.lastAward?.winnerId).toBe("p1");
    expect(state.auctionState?.lastAward?.price).toBe(2);

    // Finish remaining items via alarms.
    for (let guard = 0; guard < 50 && state.phase !== "showdown"; guard += 1) {
      const alarmAt = state.phaseEndsAt;
      if (alarmAt === null) break;
      now = alarmAt;
      state = roomReduce(state, { type: "alarm" }, now).state;
      // Ensure seed and summary never leak before showdown.
      if (state.phase === "collecting" || state.phase === "reveal") {
        const v = buildRoomView(state, "p1");
        expect(JSON.stringify(v)).not.toContain(SECRET_SEED);
        if ((v.phase === "collecting" || v.phase === "reveal") && v.auction !== undefined) {
          expect(v.auction.summary).toBeNull();
        }
      }
    }

    expect(state.phase).toBe("showdown");
    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 10).state;
    expect(state.phase).toBe("voting");

    // Unseated player p3 cannot be voted for as winner; p1/p2/p3 all vote between p1 and p2!
    const badVote = roomReduce(
      state,
      { type: "vote", playerId: "p1", targetPlayerId: "p3" },
      now + 11,
    );
    expect(badVote.outbox[0]).toMatchObject({ type: "error", code: "INVALID_TARGET" });

    state = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now + 12).state;
    state = roomReduce(state, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, now + 13).state;
    state = roomReduce(state, { type: "vote", playerId: "p3", targetPlayerId: "p2" }, now + 14).state;
    expect(state.phase).toBe("results");

    const endView = buildRoomView(state, "p1");
    expect(endView.phase).toBe("results");
    if (endView.phase === "results") {
      expect(endView.results.method).toBe("vote");
      expect(endView.results.winnerIds).toEqual(["p2"]);
      expect(endView.results.players.map((p) => p.playerId)).toEqual(["p1", "p2"]);
      expect(endView.results.seed).toBe(SECRET_SEED);
    }

    // Rematch clears auctionState.
    const rematched = roomReduce(state, { type: "rematch", playerId: "p1" }, now + 20).state;
    expect(rematched.phase).toBe("lobby");
    expect(rematched.auctionState).toBeNull();
  });

  it("enforces sealed secrecy in rooms and ends immediately when a seated bidder leaves", () => {
    let state = makeAuctionRoom({ bidding: "sealed", rosterSize: 4 });
    state = join(state, "p1", "Alice", 1);
    state = join(state, "p2", "Bob", 2);
    state = join(state, "spec", "Carol", 3);

    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "SEALROOM", deck: makeDeck(8) },
      10,
    ).state;
    let now = 10 + ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phaseEndsAt).toBe(now + AUCTION_SEALED_MS);

    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "sealedBid", amount: 7 } },
      now + 100,
    ).state;
    state = roomReduce(
      state,
      { type: "action", playerId: "p2", turn: 0, action: { type: "sealedBid", amount: 3 } },
      now + 200,
    ).state;
    expect(state.phase).toBe("reveal");

    // Opponent (p2) and spectator (spec) must NOT see Alice's winning price ($7) or wallet ($13).
    const p2View = buildRoomView(state, "p2");
    if (p2View.phase === "reveal" && p2View.auction !== undefined) {
      expect(p2View.auction.lastAward?.price).toBeNull();
      expect(p2View.auction.players[0].budget).toBeNull();
    }
    const specView = buildRoomView(state, "spec");
    if (specView.phase === "reveal" && specView.auction !== undefined) {
      expect(specView.auction.lastAward?.price).toBeNull();
      expect(specView.auction.players[0].budget).toBeNull();
      expect(specView.auction.players[1].budget).toBeNull();
    }

    // Advance reveal; p1 explicitly leaves -> p2 wins immediately (last_standing).
    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    const left = roomReduce(state, { type: "leave", playerId: "p1" }, now + 50);
    expect(left.state.phase).toBe("results");
    expect(left.state.results?.method).toBe("last_standing");
    expect(left.state.results?.winnerIds).toEqual(["p2"]);
  });
});
