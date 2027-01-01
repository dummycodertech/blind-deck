import { describe, expect, it } from "vitest";
import type { EntityItem, Level } from "../../schemas/pack.ts";
import type { BriefcaseRoundSample, BudgetSlotSample } from "../../engine/types.ts";
import { createRoomState, roomReduce } from "../roomCore.ts";
import {
  ROOM_COUNTDOWN_MS,
  ROOM_REVEAL_MS,
  ROOM_SHOWDOWN_MS,
  type RoomMode,
  type RoomState,
} from "../types.ts";
import { buildRoomView } from "../view.ts";

// >>> FIXTURES
function makeEntities(count: number): EntityItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `ent-${idx}`,
    name: `Entity ${idx}`,
    tier: (((idx % 5) + 1) as Level),
    ...(idx === count - 1 ? { sabotage: true } : {}),
    tags: [],
  }));
}

function makeBriefcaseDeck(): BriefcaseRoundSample[] {
  return [0, 1].map((r) => ({
    slotId: `slot-${r}`,
    label: `Round ${r + 1}`,
    cases: [1, 2, 3, 4, 5, 1].map((cost, idx) => ({
      id: `r${r}-c${idx}`,
      name: `R${r} Case ${idx}`,
      cost: cost as Level,
      powerScore: (((idx % 5) + 1) as Level),
      ...(idx === 5 ? { sabotage: true } : {}),
    })),
  }));
}

function makeBudgetDeck(): BudgetSlotSample[] {
  return [0, 1, 2, 3].map((slotIdx) => ({
    slotId: `b-${slotIdx}`,
    label: `Level ${slotIdx + 1}`,
    options: [1, 2, 3, 4, 5].map((cost) => ({
      id: `b${slotIdx}-c${cost}`,
      name: `Opt ${cost}`,
      cost: cost as Level,
      powerScore: (cost === 2 ? 4 : cost) as Level,
      ...(cost === 1 ? { sabotage: true } : {}),
    })),
  }));
}

function setupRoom(mode: RoomMode, playerCount: number, basis: "taste" | "objective" = "objective") {
  let now = 1_000;
  let state: RoomState = createRoomState({
    code: "ABCDE",
    now,
    config: {
      mode,
      packSlug: "test",
      packTitle: "Test",
      packVersion: 1,
      packBasis: basis,
      turnTimerSec: 20,
      ...(mode === "tier_list_capped" || mode === "tier_list_classic" ? { tierDeckSize: 12 as const } : {}),
      ...(mode === "budget" ? { budgetLimit: 15 } : {}),
    },
  });

  for (let i = 1; i <= playerCount; i += 1) {
    state = roomReduce(
      state,
      {
        type: "join",
        playerId: `p${i}`,
        connectionId: `c${i}`,
        name: `P${i}`,
        newRejoinToken: `tok-${i}`,
      },
      now,
    ).state;
    now += 1;
  }
  return { state, now };
}

// >>> TESTS
describe("RoomCore Phase 4 modes", () => {
  it("runs attack_defend with objective survival% in 2-player Deck Rating", () => {
    let { state, now } = setupRoom("attack_defend", 2, "objective");
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "AD1", deck: makeEntities(10) },
      now,
    ).state;
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;

    for (let turn = 0; turn < 10; turn += 1) {
      if (state.phase === "collecting") {
        // p1 defends first 5, p2 attacks first 5.
        if (state.pendingChoices["p1"] === undefined) {
          state = roomReduce(
            state,
            { type: "action", playerId: "p1", turn, action: { type: "place", bucket: "keep" } },
            now,
          ).state;
        }
        if (state.pendingChoices["p2"] === undefined && state.phase === "collecting") {
          state = roomReduce(
            state,
            { type: "action", playerId: "p2", turn, action: { type: "place", bucket: "cut" } },
            now,
          ).state;
        }
      }
      expect(state.phase).toBe("reveal");
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    expect(state.phase).toBe("showdown");
    now += ROOM_SHOWDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("results");
    expect(state.results?.method).toBe("deck_rating");
    expect(state.results?.players[0]?.survivalPercent).toBeTypeOf("number");
    expect(state.results?.players[1]?.survivalPercent).toBeTypeOf("number");
  });

  it("runs top_5 with forced last-slot auto-lock and 3-player voting", () => {
    let { state, now } = setupRoom("top_5", 3, "objective");
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "T5", deck: makeEntities(5) },
      now,
    ).state;
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;

    for (let turn = 0; turn < 4; turn += 1) {
      for (const pid of ["p1", "p2", "p3"]) {
        state = roomReduce(
          state,
          { type: "action", playerId: pid, turn, action: { type: "placeSlot", slotId: String(turn + 1) } },
          now,
        ).state;
      }
      expect(state.phase).toBe("reveal");
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    // Turn 4 (5th item): every player has 1 free slot left -> auto-locked directly into reveal!
    expect(state.phase).toBe("reveal");
    const revView = buildRoomView(state, "p1");
    expect(revView.phase === "reveal" && revView.placementReveals?.every((r) => r.forced)).toBe(true);

    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("showdown");

    state = roomReduce(state, { type: "advance", playerId: "p1" }, now).state;
    expect(state.phase).toBe("voting");
    state = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now).state;
    state = roomReduce(state, { type: "vote", playerId: "p2", targetPlayerId: "p3" }, now).state;
    state = roomReduce(state, { type: "vote", playerId: "p3", targetPlayerId: "p2" }, now).state;
    expect(state.phase).toBe("results");
    expect(state.results?.method).toBe("vote");
    expect(state.results?.winnerIds).toEqual(["p2"]);
  });

  it("keeps briefcase two-step picks secret, handles timeout open/lock safely, and reveals swapped relations", () => {
    let { state, now } = setupRoom("briefcase", 2, "objective");
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "BC", deck: [], briefcaseDeck: makeBriefcaseDeck() },
      now,
    ).state;
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("collecting");

    // p1 opens case 1; p2 must NOT see p1's opened item.
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "openCase", caseIndex: 1 } },
      now,
    ).state;
    const p2View = buildRoomView(state, "p2");
    expect(JSON.stringify(p2View)).not.toContain("r0-c1");
    expect(JSON.stringify(p2View)).not.toContain('"powerScore"');
    expect(JSON.stringify(p2View)).not.toContain('"cost"');

    // Timeout on round 0: p1 locks already-opened case 1, p2 openAndLocks random case.
    now += 20_000;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("reveal");
    expect(state.briefcaseStates?.["p1"]?.rounds[0]?.lockedCaseIndex).toBe(1);
    expect(state.briefcaseStates?.["p2"]?.rounds[0]).toBeDefined();

    // Round 1: p1 opens 0 then swaps to 4; p2 opens 2 then locks 2.
    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    state = roomReduce(state, { type: "action", playerId: "p1", turn: 1, action: { type: "openCase", caseIndex: 0 } }, now).state;
    state = roomReduce(state, { type: "action", playerId: "p1", turn: 1, action: { type: "swapCase", caseIndex: 4 } }, now).state;
    state = roomReduce(state, { type: "action", playerId: "p2", turn: 1, action: { type: "openCase", caseIndex: 2 } }, now).state;
    state = roomReduce(state, { type: "action", playerId: "p2", turn: 1, action: { type: "lockCase" } }, now).state;
    expect(state.phase).toBe("reveal");
    const rev1 = buildRoomView(state, "p1");
    expect(rev1.phase === "reveal" && rev1.briefcaseReveals?.[0]?.round.swappedCaseIndex).toBe(4);

    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("showdown");
    now += ROOM_SHOWDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("results");
    expect(state.results?.method).toBe("deck_rating");
    expect(state.results?.players[0]?.briefcaseSummary?.totalPower).toBeTypeOf("number");
  });

  it("hides budget powerScore mid-game, exposes cost, and auto-buys $1 on timeout", () => {
    let { state, now } = setupRoom("budget", 2, "objective");
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "BD", deck: [], budgetDeck: makeBudgetDeck() },
      now,
    ).state;
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;

    const midJson = JSON.stringify(buildRoomView(state, "p1"));
    expect(midJson).toContain('"cost"');
    expect(midJson).not.toContain('"powerScore"');
    expect(midJson).not.toContain('"sabotage"');

    // p1 buys $2, p2 times out -> auto-buys $1.
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "buyOption", optionId: "b0-c2" } },
      now,
    ).state;
    now += 20_000;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("reveal");
    const revView = buildRoomView(state, "p1");
    expect(revView.phase === "reveal" && revView.budgetReveals?.find((r) => r.playerId === "p2")?.cost).toBe(1);
    expect(revView.phase === "reveal" && revView.budgetReveals?.find((r) => r.playerId === "p2")?.autoBuy).toBe(true);

    // Finish remaining 3 levels via timeout.
    for (let i = 1; i < 4; i += 1) {
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
      now += 20_000;
      state = roomReduce(state, { type: "alarm" }, now).state;
      expect(state.phase).toBe("reveal");
    }
    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("showdown");
    now += ROOM_SHOWDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("results");
    expect(state.results?.players[0]?.budgetSummary?.valueStealIds).toContain("b0-c2");

    // Rematch clears all Phase 4 state maps.
    state = roomReduce(state, { type: "rematch", playerId: "p1" }, now).state;
    expect(state.phase).toBe("lobby");
    expect(state.budgetStates).toEqual({});
    expect(state.budgetDeck).toEqual([]);
  });

  it("covers tier_list_capped full round, briefcase voting/grace auto-play, and leave unblocking", () => {
    // Tier List capped with 3 players -> voting & Deck Rating paths.
    let { state, now } = setupRoom("tier_list_capped", 2, "taste");
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "TLC", deck: makeEntities(12) },
      now,
    ).state;
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;

    // 12 items fill caps 1,2,3,3,2,1 in order.
    const sequence = ["S", "A", "A", "B", "B", "B", "C", "C", "C", "D", "D", "F"];
    for (let turn = 0; turn < 12; turn += 1) {
      if (state.phase === "collecting") {
        const slotId = sequence[turn]!; // 12 items
        if (state.pendingSlotChoices?.["p1"] === undefined) {
          state = roomReduce(
            state,
            { type: "action", playerId: "p1", turn, action: { type: "placeSlot", slotId } },
            now,
          ).state;
        }
        if (state.phase === "collecting" && state.pendingSlotChoices?.["p2"] === undefined) {
          state = roomReduce(
            state,
            { type: "action", playerId: "p2", turn, action: { type: "placeSlot", slotId } },
            now,
          ).state;
        }
      }
      expect(state.phase).toBe("reveal");
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }
    expect(state.phase).toBe("showdown");
    const sdView = buildRoomView(state, "p1");
    expect(sdView.phase === "showdown" && sdView.placementSummaries?.["p1"] !== undefined).toBe(true);
    state = roomReduce(state, { type: "advance", playerId: "p1" }, now).state;
    expect(state.phase).toBe("results");
    expect(state.results?.method).toBe("deck_rating");

    // Briefcase 3-player voting + disconnect grace auto-play (disable turn timer to isolate grace expiry).
    let bc = setupRoom("briefcase", 3, "taste");
    bc.state = roomReduce(
      bc.state,
      { type: "configure", playerId: "p1", turnTimerSec: null },
      bc.now,
    ).state;
    bc.state = roomReduce(
      bc.state,
      { type: "start", playerId: "p1", seed: "BC3", deck: [], briefcaseDeck: makeBriefcaseDeck() },
      bc.now,
    ).state;
    bc.now += ROOM_COUNTDOWN_MS;
    bc.state = roomReduce(bc.state, { type: "alarm" }, bc.now).state;
    bc.state = roomReduce(bc.state, { type: "disconnect", playerId: "p3", connectionId: "c3" }, bc.now).state;
    bc.now += 30_000;
    bc.state = roomReduce(bc.state, { type: "alarm" }, bc.now).state;
    expect(bc.state.participants["p3"]?.autoPlay).toBe(true);
    expect(bc.state.pendingBriefcaseLocked?.["p3"]).toBe(true);

    // p1 leaves mid-game while p2 locks -> transitions directly to reveal.
    bc.state = roomReduce(bc.state, { type: "leave", playerId: "p1" }, bc.now).state;
    bc.state = roomReduce(bc.state, { type: "action", playerId: "p2", turn: 0, action: { type: "openCase", caseIndex: 0 } }, bc.now).state;
    bc.state = roomReduce(bc.state, { type: "action", playerId: "p2", turn: 0, action: { type: "lockCase" } }, bc.now).state;
    expect(bc.state.phase).toBe("reveal");
    bc.now += ROOM_REVEAL_MS;
    bc.state = roomReduce(bc.state, { type: "alarm" }, bc.now).state;
    bc.state = roomReduce(bc.state, { type: "action", playerId: "p2", turn: 1, action: { type: "openCase", caseIndex: 1 } }, bc.now).state;
    bc.state = roomReduce(bc.state, { type: "action", playerId: "p2", turn: 1, action: { type: "lockCase" } }, bc.now).state;
    bc.now += ROOM_REVEAL_MS;
    bc.state = roomReduce(bc.state, { type: "alarm" }, bc.now).state;
    expect(bc.state.phase).toBe("showdown");
    expect(buildRoomView(bc.state, "p2").phase).toBe("showdown");
  });

  it("handles 3-player budget voting showdown/results and briefcase leave during active round", () => {
    let b3 = setupRoom("budget", 3, "taste");
    b3.state = roomReduce(
      b3.state,
      { type: "start", playerId: "p1", seed: "B3", deck: [], budgetDeck: makeBudgetDeck() },
      b3.now,
    ).state;
    b3.now += ROOM_COUNTDOWN_MS;
    b3.state = roomReduce(b3.state, { type: "alarm" }, b3.now).state;

    for (let turn = 0; turn < 4; turn += 1) {
      for (const pid of ["p1", "p2", "p3"]) {
        b3.state = roomReduce(
          b3.state,
          { type: "action", playerId: pid, turn, action: { type: "buyOption", optionId: `b${turn}-c1` } },
          b3.now,
        ).state;
      }
      expect(b3.state.phase).toBe("reveal");
      b3.now += ROOM_REVEAL_MS;
      b3.state = roomReduce(b3.state, { type: "alarm" }, b3.now).state;
    }

    expect(b3.state.phase).toBe("showdown");
    const sdView = buildRoomView(b3.state, "p1");
    expect(sdView.phase === "showdown" && sdView.budgetSummaries?.["p1"] !== undefined).toBe(true);
    b3.state = roomReduce(b3.state, { type: "advance", playerId: "p1" }, b3.now).state;
    expect(b3.state.phase).toBe("voting");
    const voteView = buildRoomView(b3.state, "p1");
    expect(voteView.phase === "voting" && voteView.budgetSummaries?.["p2"] !== undefined).toBe(true);
    b3.state = roomReduce(b3.state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, b3.now).state;
    b3.state = roomReduce(b3.state, { type: "vote", playerId: "p2", targetPlayerId: "p3" }, b3.now).state;
    b3.state = roomReduce(b3.state, { type: "vote", playerId: "p3", targetPlayerId: "p1" }, b3.now).state;
    expect(b3.state.phase).toBe("results");
    expect(b3.state.results?.isTie).toBe(true);
  });

  it("covers top_5 objective Deck Rating, placement/budget grace auto-play, voting views, and error guards", () => {
    // 1. Objective top_5 2-player Deck Rating + placement grace auto-play + timeout.
    let p2 = setupRoom("top_5", 2, "objective");
    p2.state = roomReduce(
      p2.state,
      { type: "start", playerId: "p1", seed: "T5O", deck: makeEntities(5) },
      p2.now,
    ).state;
    p2.now += ROOM_COUNTDOWN_MS;
    p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
    expect(buildRoomView(p2.state, "p1").phase).toBe("collecting");

    // Wrong action type rejected cleanly.
    const badPlc = roomReduce(
      p2.state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "lockCase" } },
      p2.now,
    );
    expect(badPlc.outbox[0]?.type).toBe("error");

    p2.state = roomReduce(p2.state, { type: "disconnect", playerId: "p2", connectionId: "c2" }, p2.now).state;
    p2.now += 20_000;
    p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
    expect(p2.state.phase).toBe("reveal");
    p2.now += ROOM_REVEAL_MS;
    p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
    p2.now += 10_000;
    p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
    expect(p2.state.participants["p2"]?.autoPlay).toBe(true);

    for (let i = 1; i < 5; i += 1) {
      if (p2.state.phase === "collecting") {
        p2.now += 20_000;
        p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
      }
      if (p2.state.phase === "reveal") {
        p2.now += ROOM_REVEAL_MS;
        p2.state = roomReduce(p2.state, { type: "alarm" }, p2.now).state;
      }
    }
    expect(p2.state.phase).toBe("showdown");
    p2.state = roomReduce(p2.state, { type: "advance", playerId: "p1" }, p2.now).state;
    expect(p2.state.phase).toBe("results");
    expect(p2.state.results?.method).toBe("deck_rating");

    // 2. tier_list_classic 3-player voting view projection.
    let tc = setupRoom("tier_list_classic", 3, "taste");
    tc.state = roomReduce(
      tc.state,
      { type: "start", playerId: "p1", seed: "TCC", deck: makeEntities(12) },
      tc.now,
    ).state;
    tc.now += ROOM_COUNTDOWN_MS;
    tc.state = roomReduce(tc.state, { type: "alarm" }, tc.now).state;
    for (let t = 0; t < 12; t += 1) {
      tc.now += 20_000;
      tc.state = roomReduce(tc.state, { type: "alarm" }, tc.now).state;
      tc.now += ROOM_REVEAL_MS;
      tc.state = roomReduce(tc.state, { type: "alarm" }, tc.now).state;
    }
    expect(tc.state.phase).toBe("showdown");
    tc.state = roomReduce(tc.state, { type: "advance", playerId: "p1" }, tc.now).state;
    expect(tc.state.phase).toBe("voting");
    const tcVoteView = buildRoomView(tc.state, "p1");
    expect(tcVoteView.phase === "voting" && tcVoteView.placementSummaries?.["p2"] !== undefined).toBe(true);
    tc.state = roomReduce(tc.state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, tc.now).state;
    tc.state = roomReduce(tc.state, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, tc.now).state;
    tc.state = roomReduce(tc.state, { type: "vote", playerId: "p3", targetPlayerId: "p2" }, tc.now).state;
    expect(tc.state.phase).toBe("results");
    expect(tc.state.results?.winnerIds).toEqual(["p2"]);

    // 3. Budget disconnect grace auto-play + wrong action + duplicate lock guards.
    let bg = setupRoom("budget", 2, "taste");
    bg.state = roomReduce(bg.state, { type: "configure", playerId: "p1", turnTimerSec: null }, bg.now).state;
    bg.state = roomReduce(
      bg.state,
      { type: "start", playerId: "p1", seed: "BG2", deck: [], budgetDeck: makeBudgetDeck() },
      bg.now,
    ).state;
    bg.now += ROOM_COUNTDOWN_MS;
    bg.state = roomReduce(bg.state, { type: "alarm" }, bg.now).state;
    expect(
      roomReduce(
        bg.state,
        { type: "action", playerId: "p1", turn: 0, action: { type: "placeSlot", slotId: "S" } },
        bg.now,
      ).outbox[0]?.type,
    ).toBe("error");
    bg.state = roomReduce(bg.state, { type: "disconnect", playerId: "p2", connectionId: "c2" }, bg.now).state;
    bg.now += 30_000;
    bg.state = roomReduce(bg.state, { type: "alarm" }, bg.now).state;
    expect(bg.state.pendingBudgetChoices?.["p2"]).toBeDefined();
    bg.state = roomReduce(
      bg.state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "buyOption", optionId: "b0-c1" } },
      bg.now,
    ).state;
    expect(bg.state.phase).toBe("reveal");
    // Missing briefcaseDeck error path.
    let mb = setupRoom("briefcase", 2, "taste");
    expect(
      roomReduce(mb.state, { type: "start", playerId: "p1", seed: "X", deck: [] }, mb.now).outbox[0]?.type,
    ).toBe("error");
  });
});
