import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { EntityItem } from "../../schemas/pack.ts";
import { computeAlarmAt, createRoomState, roomReduce } from "../roomCore.ts";
import {
  DISCONNECT_GRACE_MS,
  EMPTY_ROOM_DELETE_MS,
  HOST_MIGRATE_MS,
  ROOM_COUNTDOWN_MS,
  ROOM_REVEAL_MS,
  ROOM_SHOWDOWN_MS,
  ROOM_VOTING_MS,
  type RoomConfig,
  type RoomReduceResult,
  type RoomState,
} from "../types.ts";
import { buildRoomResults, buildRoomView } from "../view.ts";

// >>> FIXTURES
const DEFAULT_CONFIG: RoomConfig = {
  mode: "keep_cut",
  packSlug: "ipl-legends",
  packTitle: "IPL Legends",
  packVersion: 2,
  packBasis: "taste",
  turnTimerSec: 20,
};

function makeDeck10(): EntityItem[] {
  return Array.from({ length: 10 }, (_, idx) => ({
    id: `item-${idx + 1}`,
    name: `Item ${idx + 1}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    sabotage: idx === 8,
    tags: [],
  }));
}

function makeRoom(now = 0, config: RoomConfig = DEFAULT_CONFIG): RoomState {
  return createRoomState({ code: "AB234", config, now });
}

function joinPlayer(
  state: RoomState,
  playerId: string,
  name: string,
  now: number,
  connectionId = `conn-${playerId}`,
) {
  return roomReduce(
    state,
    {
      type: "join",
      playerId,
      connectionId,
      name,
      newRejoinToken: `tok-${playerId}`,
    },
    now,
  );
}

function startWithPlayers(ids: string[], now = 0, turnTimerSec: RoomConfig["turnTimerSec"] = 20) {
  let state = makeRoom(now, { ...DEFAULT_CONFIG, turnTimerSec });
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i]!; // loop bounds
    const res = joinPlayer(state, id, `Player${i + 1}`, now + i);
    expect(res.outbox[0]?.type).toBe("welcome");
    state = res.state;
  }
  const hostId = ids[0]!; // caller supplies >= 2 ids
  const started = roomReduce(
    state,
    { type: "start", playerId: hostId, seed: "SEED2345", deck: makeDeck10() },
    now + 100,
  );
  expect(started.state.phase).toBe("countdown");
  const collecting = roomReduce(started.state, { type: "alarm" }, now + 100 + ROOM_COUNTDOWN_MS);
  expect(collecting.state.phase).toBe("collecting");
  return { state: collecting.state, startAt: now + 100 + ROOM_COUNTDOWN_MS };
}

// >>> LIFECYCLE TESTS
describe("RoomCore lifecycle", () => {
  it("sets emptyDeleteAt at creation, cancels on join, and deletes after 10 min", () => {
    const initial = makeRoom(1_000);
    expect(initial.emptyDeleteAt).toBe(1_000 + EMPTY_ROOM_DELETE_MS);
    expect(computeAlarmAt(initial)).toBe(1_000 + EMPTY_ROOM_DELETE_MS);

    const earlyAlarm = roomReduce(initial, { type: "alarm" }, 1_000 + 5_000);
    expect(earlyAlarm.outbox).toEqual([]);
    expect(earlyAlarm.state.deleted).toBe(false);

    const joined = joinPlayer(initial, "p1", "Alice", 2_000);
    expect(joined.state.emptyDeleteAt).toBeNull();
    expect(computeAlarmAt(joined.state)).toBeNull();

    const deleted = roomReduce(initial, { type: "alarm" }, 1_000 + EMPTY_ROOM_DELETE_MS);
    expect(deleted.state.deleted).toBe(true);
    expect(deleted.outbox).toEqual([{ type: "deleteRoom" }]);
    expect(deleted.alarmAt).toBeNull();

    const afterDelete = joinPlayer(deleted.state, "p2", "Bob", 999_999);
    expect(afterDelete.outbox[0]?.type).toBe("error");
  });

  it("validates names, capacities (8 players / 12 spectators), ready, configure, and start", () => {
    let state = makeRoom(0);
    const badName = joinPlayer(state, "bad", "   ", 0);
    expect(badName.outbox[0]).toMatchObject({ type: "error", code: "INVALID_NAME" });

    const tooLong = joinPlayer(state, "long", "A".repeat(17), 0);
    expect(tooLong.outbox[0]).toMatchObject({ type: "error", code: "INVALID_NAME" });

    for (let i = 1; i <= 8; i += 1) {
      state = joinPlayer(state, `p${i}`, `P${i}`, i).state;
    }

    const dup = joinPlayer(state, "dup", "  p1  ", 9);
    expect(dup.outbox[0]).toMatchObject({ type: "error", code: "NAME_TAKEN" });

    for (let i = 1; i <= 12; i += 1) {
      const spec = joinPlayer(state, `s${i}`, `S${i}`, 10 + i);
      expect(spec.state.participants[`s${i}`]?.role).toBe("spectator");
      state = spec.state;
    }

    const overflow = joinPlayer(state, "extra", "Extra", 30);
    expect(overflow.outbox[0]).toMatchObject({ type: "error", code: "ROOM_FULL" });

    const specReady = roomReduce(state, { type: "ready", playerId: "s1", ready: true }, 31);
    expect(specReady.outbox[0]).toMatchObject({ type: "error", code: "NOT_A_PLAYER" });

    const pReady = roomReduce(state, { type: "ready", playerId: "p1", ready: true }, 32);
    expect(pReady.state.participants["p1"]?.ready).toBe(true);

    const badConfig = roomReduce(
      state,
      { type: "configure", playerId: "p2", turnTimerSec: 10 },
      33,
    );
    expect(badConfig.outbox[0]).toMatchObject({ type: "error", code: "NOT_HOST" });

    const okConfig = roomReduce(
      state,
      { type: "configure", playerId: "p1", turnTimerSec: 10, packSlug: "fast-food" },
      34,
    );
    expect(okConfig.state.config.turnTimerSec).toBe(10);
    expect(okConfig.state.config.packSlug).toBe("fast-food");

    const singleRoom = joinPlayer(makeRoom(0), "solo", "Solo", 1).state;
    const tooFew = roomReduce(
      singleRoom,
      { type: "start", playerId: "solo", seed: "SEED", deck: makeDeck10() },
      2,
    );
    expect(tooFew.outbox[0]).toMatchObject({ type: "error", code: "NOT_ENOUGH_PLAYERS" });
  });

  it("plays a full 3-player game through showdown advance, voting, results, and rematch with spectator promotion", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0);
    // Late joiner must become spectator until rematch.
    state = joinPlayer(state, "s1", "LateSpec", startAt + 1).state;
    expect(state.participants["s1"]?.role).toBe("spectator");

    let now = startAt + 10;

    // Non-host advance rejected outside showdown.
    const badAdvance = roomReduce(state, { type: "advance", playerId: "p1" }, now);
    expect(badAdvance.outbox[0]).toMatchObject({ type: "error", code: "WRONG_PHASE" });

    // Stale turn rejected.
    const stale = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 3, action: { type: "place", bucket: "keep" } },
      now,
    );
    expect(stale.outbox[0]).toMatchObject({ type: "error", code: "STALE_TURN" });

    for (let turn = 0; turn < 10; turn += 1) {
      expect(state.turn).toBe(turn);

      // Turns 0..4: both players keep -> turns 5..9 are forced cuts (auto-locked into reveal!).
      if (turn < 5) {
        expect(state.phase).toBe("collecting");
        const a1 = roomReduce(
          state,
          { type: "action", playerId: "p1", turn, action: { type: "place", bucket: "keep" } },
          now,
        );
        state = a1.state;
        const dupLock = roomReduce(
          state,
          { type: "action", playerId: "p1", turn, action: { type: "place", bucket: "cut" } },
          now,
        );
        expect(dupLock.outbox[0]).toMatchObject({ type: "error", code: "ALREADY_LOCKED" });

        const a2 = roomReduce(
          state,
          { type: "action", playerId: "p2", turn, action: { type: "place", bucket: "keep" } },
          now + 1,
        );
        state = a2.state;
      }

      // On forced turns (5..9), all players auto-lock and immediately enter 3 s reveal.
      expect(state.phase).toBe("reveal");
      const revealView = buildRoomView(state, "p1");
      if (revealView.phase === "reveal" && turn >= 5) {
        expect(revealView.viewerForcedBanner).toBe("AUTO-CUT: MISSED");
      }

      now += ROOM_REVEAL_MS + 1;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    expect(state.phase).toBe("showdown");
    expect(state.phaseEndsAt).toBe(now + ROOM_SHOWDOWN_MS);

    const nonHostAdvance = roomReduce(state, { type: "advance", playerId: "p2" }, now);
    expect(nonHostAdvance.outbox[0]).toMatchObject({ type: "error", code: "NOT_HOST" });

    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 500).state;
    expect(state.phase).toBe("voting");
    expect(state.phaseEndsAt).toBe(now + 500 + ROOM_VOTING_MS);

    // Self-vote rejected.
    const selfVote = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p1" }, now + 600);
    expect(selfVote.outbox[0]).toMatchObject({ type: "error", code: "SELF_VOTE" });

    // Invalid target rejected.
    const badTarget = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "s1" }, now + 600);
    expect(badTarget.outbox[0]).toMatchObject({ type: "error", code: "INVALID_TARGET" });

    state = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now + 600).state;
    const dupVote = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now + 601);
    expect(dupVote.outbox[0]).toMatchObject({ type: "error", code: "DUPLICATE_VOTE" });

    state = roomReduce(state, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, now + 602).state;
    state = roomReduce(state, { type: "vote", playerId: "s1", targetPlayerId: "p2" }, now + 603).state;

    expect(state.phase).toBe("results");
    const results = buildRoomResults(state);
    expect(results.method).toBe("vote");
    expect(results.winnerIds).toEqual(["p2"]);
    expect(results.seed).toBe("SEED2345");

    // Rematch promotes waiting spectator into open player seat with ready = false.
    const rematched = roomReduce(state, { type: "rematch", playerId: "p1" }, now + 700);
    expect(rematched.state.phase).toBe("lobby");
    expect(rematched.state.participants["s1"]?.role).toBe("player");
    expect(rematched.state.participants["s1"]?.ready).toBe(false);
    expect(rematched.state.seed).toBeNull();
  });

  it("auto-advances showdown after 60 s and voting after 30 s", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0);
    let now = startAt;

    for (let turn = 0; turn < 10; turn += 1) {
      // Timeout autoAction picks deterministically; all-forced final turns skip straight to reveal.
      if (state.phase === "collecting") {
        now += 20_000;
        state = roomReduce(state, { type: "alarm" }, now).state;
      }
      expect(state.phase).toBe("reveal");
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    expect(state.phase).toBe("showdown");
    now += ROOM_SHOWDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("voting");

    now += ROOM_VOTING_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("results");
  });
});

// >>> DISCONNECT, PAUSE, STALE SOCKET, AND HOST MIGRATION
describe("RoomCore disconnect, pause, reconnect, and host migration", () => {
  it("ignores stale connectionId disconnect after replacement socket rejoins", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0);

    // Replacement socket rejoins with p1's token before old socket close fires.
    const rejoined = roomReduce(
      state,
      {
        type: "join",
        playerId: "new-id",
        connectionId: "conn-p1-v2",
        rejoinToken: "tok-p1",
        newRejoinToken: "ignored",
      },
      startAt + 100,
    );
    expect(rejoined.outbox[0]).toMatchObject({
      type: "welcome",
      playerId: "p1",
      connectionId: "conn-p1-v2",
      rejoinToken: "tok-p1",
    });
    state = rejoined.state;

    // Old socket's close arrives and must be ignored.
    const staleClose = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 200,
    );
    expect(staleClose.outbox).toEqual([]);
    expect(staleClose.state.participants["p1"]?.connected).toBe(true);
    expect(staleClose.state.participants["p1"]?.connectionId).toBe("conn-p1-v2");
  });

  it("pauses when all seated players disconnect and resumes shifted deadlines on reconnect", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0, 20);
    const initialPhaseEnd = state.phaseEndsAt!; // turnTimerSec = 20

    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 2_000,
    ).state;
    expect(state.paused).toBe(false);

    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      startAt + 4_000,
    ).state;
    expect(state.paused).toBe(true);
    expect(state.emptyDeleteAt).toBe(startAt + 4_000 + EMPTY_ROOM_DELETE_MS);
    expect(computeAlarmAt(state)).toBe(startAt + 4_000 + EMPTY_ROOM_DELETE_MS);

    // Turn timer and grace must NOT fire while paused.
    const pausedAlarm = roomReduce(state, { type: "alarm" }, startAt + 120_000);
    expect(pausedAlarm.outbox).toEqual([]);
    expect(pausedAlarm.state.phase).toBe("collecting");
    expect(pausedAlarm.state.participants["p1"]?.autoPlay).toBe(false);

    // Reconnect after 100 s pause shifts phaseEndsAt by 100 s.
    const resumed = roomReduce(
      state,
      {
        type: "join",
        playerId: "p1",
        connectionId: "conn-p1-back",
        rejoinToken: "tok-p1",
        newRejoinToken: "ignored",
      },
      startAt + 104_000,
    );
    expect(resumed.state.paused).toBe(false);
    expect(resumed.state.emptyDeleteAt).toBeNull();
    expect(resumed.state.phaseEndsAt).toBe(initialPhaseEnd + 100_000);
  });

  it("triggers grace autoPlay after 30 s and clears autoPlay on rejoin", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0, null);

    // p1 locks, p2 disconnects.
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "place", bucket: "keep" } },
      startAt + 100,
    ).state;
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      startAt + 1_000,
    ).state;
    expect(computeAlarmAt(state)).toBe(startAt + 1_000 + DISCONNECT_GRACE_MS);

    // Grace expires -> p2 autoPlay = true and turn immediately commits into reveal!
    const expired = roomReduce(
      state,
      { type: "alarm" },
      startAt + 1_000 + DISCONNECT_GRACE_MS,
    );
    expect(expired.state.participants["p2"]?.autoPlay).toBe(true);
    expect(expired.state.phase).toBe("reveal");

    // On rejoin, p2 regains manual control.
    const rejoined = roomReduce(
      expired.state,
      {
        type: "join",
        playerId: "p2",
        connectionId: "conn-p2-back",
        rejoinToken: "tok-p2",
        newRejoinToken: "ignored",
      },
      startAt + 35_000,
    );
    expect(rejoined.state.participants["p2"]?.autoPlay).toBe(false);
    expect(rejoined.state.participants["p2"]?.graceUntil).toBeNull();
  });

  it("migrates host after 60 s silent disconnect or immediately on explicit leave", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0);
    expect(state.hostId).toBe("p1");

    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 1_000,
    ).state;
    expect(state.hostId).toBe("p1");
    expect(state.hostMigrateAt).toBe(startAt + 1_000 + HOST_MIGRATE_MS);

    state = roomReduce(
      state,
      { type: "alarm" },
      startAt + 1_000 + HOST_MIGRATE_MS,
    ).state;
    expect(state.hostId).toBe("p2");

    // Explicit host leave migrates immediately to p3.
    const left = roomReduce(state, { type: "leave", playerId: "p2" }, startAt + 62_000);
    expect(left.state.hostId).toBe("p3");
    expect(left.state.participants["p2"]?.leftMidGame).toBe(true);
  });

  it("removes explicit mid-game leavers from auto-play, voting, and results, and falls back when voters drop 3 -> 2", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0);
    let now = startAt;

    // p3 explicitly leaves mid-game.
    state = roomReduce(state, { type: "leave", playerId: "p3" }, now + 50).state;
    expect(state.participants["p3"]?.leftMidGame).toBe(true);

    for (let turn = 0; turn < 10; turn += 1) {
      now += 20_000;
      state = roomReduce(state, { type: "alarm" }, now).state;
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    expect(state.phase).toBe("showdown");
    // Only 2 active players and 0 spectators -> skips voting to deck_rating results!
    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 100).state;
    expect(state.phase).toBe("results");
    const res = buildRoomResults(state);
    expect(res.method).toBe("deck_rating");
    expect(res.players.map((p) => p.playerId)).toEqual(["p1", "p2"]);

    // Mid-voting drop from 3 voters to 2 falls back to deck_rating.
    let v = startWithPlayers(["a", "b"], 0).state;
    v = joinPlayer(v, "spec", "Spec", 10).state;
    let vt = 100;
    for (let turn = 0; turn < 10; turn += 1) {
      vt += 20_000;
      v = roomReduce(v, { type: "alarm" }, vt).state;
      vt += ROOM_REVEAL_MS;
      v = roomReduce(v, { type: "alarm" }, vt).state;
    }
    v = roomReduce(v, { type: "advance", playerId: "a" }, vt + 10).state;
    expect(v.phase).toBe("voting");

    v = roomReduce(v, { type: "leave", playerId: "spec" }, vt + 20).state;
    expect(v.phase).toBe("results");
    expect(buildRoomResults(v).method).toBe("deck_rating");

    // Mid-game leave down to 1 active player immediately ends in last_standing results.
    const soloLeft = roomReduce(
      startWithPlayers(["x", "y"], 0).state,
      { type: "leave", playerId: "y" },
      5000,
    );
    expect(soloLeft.state.phase).toBe("results");
    expect(buildRoomResults(soloLeft.state).method).toBe("last_standing");
  });

  it("handles mixed choices where one player is forced while others still choose", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0);
    let now = startAt;

    // Turns 0..4: p1 keeps all 5; p2 and p3 alternate keep/cut so they are NOT forced on turn 5.
    for (let turn = 0; turn < 5; turn += 1) {
      expect(state.phase).toBe("collecting");
      state = roomReduce(
        state,
        { type: "action", playerId: "p1", turn, action: { type: "place", bucket: "keep" } },
        now + 1,
      ).state;
      const otherBucket = turn % 2 === 0 ? "keep" : "cut";
      state = roomReduce(
        state,
        { type: "action", playerId: "p2", turn, action: { type: "place", bucket: otherBucket } },
        now + 2,
      ).state;
      state = roomReduce(
        state,
        { type: "action", playerId: "p3", turn, action: { type: "place", bucket: otherBucket } },
        now + 3,
      ).state;
      expect(state.phase).toBe("reveal");
      now += 3 + ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    // Turn 5: p1 is forced (auto-locked to cut), while p2 and p3 must still pick manually.
    expect(state.phase).toBe("collecting");
    expect(state.pendingChoices["p1"]).toBe("cut");
    expect(state.pendingForced["p1"]).toBe(true);
    expect(state.pendingChoices["p2"]).toBeUndefined();
    expect(state.pendingChoices["p3"]).toBeUndefined();

    const p1View = buildRoomView(state, "p1");
    expect(p1View.phase).toBe("collecting");
    if (p1View.phase === "collecting") {
      expect(p1View.viewerLocked).toBe(true);
      expect(p1View.viewerForced).toEqual({ bucket: "cut", banner: "AUTO-CUT: MISSED" });
      expect(p1View.players.find((p) => p.playerId === "p1")?.forced).toBe(true);
      expect(p1View.players.find((p) => p.playerId === "p2")?.forced).toBe(false);
    }

    // p1 cannot override their forced lock.
    const override = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 5, action: { type: "place", bucket: "keep" } },
      now + 10,
    );
    expect(override.outbox[0]).toMatchObject({ type: "error", code: "ALREADY_LOCKED" });

    // Once p2 and p3 lock, reveal fires with forced: true only for p1.
    state = roomReduce(
      state,
      { type: "action", playerId: "p2", turn: 5, action: { type: "place", bucket: "keep" } },
      now + 11,
    ).state;
    expect(state.phase).toBe("collecting");
    state = roomReduce(
      state,
      { type: "action", playerId: "p3", turn: 5, action: { type: "place", bucket: "cut" } },
      now + 12,
    ).state;
    expect(state.phase).toBe("reveal");
    const revealP1 = buildRoomView(state, "p1");
    if (revealP1.phase === "reveal") {
      expect(revealP1.entries.find((e) => e.playerId === "p1")?.forced).toBe(true);
      expect(revealP1.entries.find((e) => e.playerId === "p2")?.forced).toBe(false);
      expect(revealP1.viewerForcedBanner).toBe("AUTO-CUT: MISSED");
    }
  });

  it("ignores early alarms delivered before their deadline across active phases", () => {
    let state = makeRoom(0);
    state = joinPlayer(state, "p1", "Alice", 1).state;
    state = joinPlayer(state, "p2", "Bob", 2).state;

    // Countdown
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "EARLY123", deck: makeDeck10() },
      10,
    ).state;
    const beforeCollecting = roomReduce(state, { type: "alarm" }, 10 + ROOM_COUNTDOWN_MS - 1);
    expect(beforeCollecting.outbox).toEqual([]);
    expect(beforeCollecting.state).toBe(state);
    expect(beforeCollecting.state.seq).toBe(state.seq);

    // Collecting
    state = roomReduce(state, { type: "alarm" }, 10 + ROOM_COUNTDOWN_MS).state;
    const beforeTurnEnd = roomReduce(state, { type: "alarm" }, state.phaseEndsAt! - 1); // collecting with 20s timer
    expect(beforeTurnEnd.outbox).toEqual([]);
    expect(beforeTurnEnd.state).toBe(state);

    // Reveal
    state = roomReduce(state, { type: "alarm" }, state.phaseEndsAt!).state; // collecting with 20s timer
    expect(state.phase).toBe("reveal");
    const beforeRevealEnd = roomReduce(state, { type: "alarm" }, state.phaseEndsAt! - 1); // reveal timer is 3s
    expect(beforeRevealEnd.outbox).toEqual([]);
    expect(beforeRevealEnd.state).toBe(state);
  });

  it("deletes room 10 min after last connection closes and supports 30 s timer option", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0, 30);
    expect(state.phaseEndsAt).toBe(startAt + 30_000);

    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 1_000,
    ).state;
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      startAt + 2_000,
    ).state;

    const deleteAt = startAt + 2_000 + EMPTY_ROOM_DELETE_MS;
    expect(state.emptyDeleteAt).toBe(deleteAt);

    const early = roomReduce(state, { type: "alarm" }, deleteAt - 1);
    expect(early.outbox).toEqual([]);
    expect(early.state.deleted).toBe(false);

    const deleted = roomReduce(state, { type: "alarm" }, deleteAt);
    expect(deleted.state.deleted).toBe(true);
    expect(deleted.outbox).toEqual([{ type: "deleteRoom" }]);
  });

  it("pauses when only a spectator remains connected and leaves emptyDeleteAt null", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0, 20);
    state = joinPlayer(state, "spec", "Watcher", startAt + 1).state;
    const origPhaseEnd = state.phaseEndsAt!; // 20s timer active

    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 1_000,
    ).state;
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      startAt + 2_000,
    ).state;

    expect(state.paused).toBe(true);
    expect(state.emptyDeleteAt).toBeNull();
    expect(computeAlarmAt(state)).toBeNull();

    const lateAlarm = roomReduce(state, { type: "alarm" }, startAt + 999_000);
    expect(lateAlarm.outbox).toEqual([]);
    expect(lateAlarm.state.phase).toBe("collecting");

    const resumed = roomReduce(
      state,
      {
        type: "join",
        playerId: "p1",
        connectionId: "conn-p1-v2",
        rejoinToken: "tok-p1",
        newRejoinToken: "ignored",
      },
      startAt + 52_000,
    );
    expect(resumed.state.paused).toBe(false);
    expect(resumed.state.phaseEndsAt).toBe(origPhaseEnd + 50_000);
  });

  it("excludes mid-game leavers from auto-play rounds, voting, and results, and deletes them on rematch", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0, 20);
    state = joinPlayer(state, "spec1", "Spec", startAt + 1).state;
    let now = startAt + 10;

    // p3 explicitly leaves mid-game during turn 0.
    state = roomReduce(state, { type: "leave", playerId: "p3" }, now).state;
    expect(state.participants["p3"]?.leftMidGame).toBe(true);

    // Run turn 0 timeout: p3 must NOT appear in roundHistory choices or auto-play.
    now = state.phaseEndsAt!; // 20s timer active
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("reveal");
    expect(state.roundHistory[0]?.choices["p3"]).toBeUndefined();
    expect(Object.keys(state.roundHistory[0]?.choices ?? {}).sort()).toEqual(["p1", "p2"]);

    for (let turn = 1; turn < 10; turn += 1) {
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
      if (state.phase === "collecting") {
        now += 20_000;
        state = roomReduce(state, { type: "alarm" }, now).state;
      }
      expect(state.phase).toBe("reveal");
    }
    now += ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("showdown");
    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 10).state;
    expect(state.phase).toBe("voting");

    // p3 cannot vote and cannot be voted for.
    const leaverVote = roomReduce(state, { type: "vote", playerId: "p3", targetPlayerId: "p1" }, now + 20);
    expect(leaverVote.outbox[0]).toMatchObject({ type: "error", code: "NOT_ELIGIBLE_VOTER" });
    const voteForLeaver = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p3" }, now + 20);
    expect(voteForLeaver.outbox[0]).toMatchObject({ type: "error", code: "INVALID_TARGET" });

    state = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now + 21).state;
    state = roomReduce(state, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, now + 22).state;
    state = roomReduce(state, { type: "vote", playerId: "spec1", targetPlayerId: "p1" }, now + 23).state;
    expect(state.phase).toBe("results");
    expect(buildRoomResults(state).players.map((p) => p.playerId)).toEqual(["p1", "p2"]);

    // Rematch drops mid-game leaver p3 and promotes waiting spectator spec1.
    const rematched = roomReduce(state, { type: "rematch", playerId: "p1" }, now + 100);
    expect(rematched.state.participants["p3"]).toBeUndefined();
    expect(rematched.state.participants["spec1"]?.role).toBe("player");
  });

  it("picks minimum alarmAt across simultaneous deadlines, breaks host tie-break deterministically, skips disconnected players, and cancels migration on rejoin", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0, 20);

    // Cancel migration when host rejoins before 60 s.
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1" },
      startAt + 1_000,
    ).state;
    expect(computeAlarmAt(state)).toBe(startAt + 20_000); // min(turn=20s, grace=31s, migrate=61s)

    state = roomReduce(
      state,
      {
        type: "join",
        playerId: "p1",
        connectionId: "conn-p1-v2",
        rejoinToken: "tok-p1",
        newRejoinToken: "ignored",
      },
      startAt + 10_000,
    ).state;
    expect(state.hostMigrateAt).toBeNull();
    expect(state.hostId).toBe("p1");

    // Host disconnects AND p2 disconnects -> migration after 60 s skips p2 and promotes p3.
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p1", connectionId: "conn-p1-v2" },
      startAt + 11_000,
    ).state;
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      startAt + 12_000,
    ).state;
    state = roomReduce(state, { type: "alarm" }, startAt + 11_000 + HOST_MIGRATE_MS).state;
    expect(state.hostId).toBe("p3");

    // Tie-break on identical joinedAt prefers lower orderSeq.
    let tieRoom = makeRoom(0);
    tieRoom = joinPlayer(tieRoom, "a", "A", 100).state;
    tieRoom = joinPlayer(tieRoom, "b", "B", 100).state;
    tieRoom = joinPlayer(tieRoom, "c", "C", 100).state;
    tieRoom = roomReduce(tieRoom, { type: "leave", playerId: "a" }, 101).state;
    expect(tieRoom.hostId).toBe("b");
  });

  it("restores exact prior choices on rejoin, keeps auto-locking subsequent turns while disconnected, computes deterministic seeded autoAction, and shares wins on vote/rating ties", () => {
    // Deterministic seeded autoAction across identical rooms.
    const runTimeout = (seed: string) => {
      let { state, startAt } = startWithPlayers(["p1", "p2"], 0, 20);
      state = { ...state, seed };
      return roomReduce(state, { type: "alarm" }, startAt + 20_000).state.roundHistory[0]?.choices;
    };
    expect(runTimeout("DETSEED1")).toEqual(runTimeout("DETSEED1"));

    // Exact choices restored after disconnect/rejoin; autoPlay locks subsequent turns immediately.
    let { state, startAt } = startWithPlayers(["p1", "p2"], 0, null);
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 0, action: { type: "place", bucket: "keep" } },
      startAt + 10,
    ).state;
    state = roomReduce(
      state,
      { type: "action", playerId: "p2", turn: 0, action: { type: "place", bucket: "cut" } },
      startAt + 11,
    ).state;
    let now = startAt + 11 + ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;

    // p2 disconnects on turn 1; grace expires -> turn 1 auto-plays p2.
    state = roomReduce(
      state,
      { type: "disconnect", playerId: "p2", connectionId: "conn-p2" },
      now + 100,
    ).state;
    now += 100 + DISCONNECT_GRACE_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.participants["p2"]?.autoPlay).toBe(true);
    state = roomReduce(
      state,
      { type: "action", playerId: "p1", turn: 1, action: { type: "place", bucket: "keep" } },
      now + 5,
    ).state;
    expect(state.phase).toBe("reveal");

    // On turn 2, while p2 is still disconnected with autoPlay = true, p2 auto-locks at start of collecting!
    now += 5 + ROOM_REVEAL_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("collecting");
    expect(state.pendingChoices["p2"]).toBeDefined();

    // p2 rejoins: turn 0 choice "cut" is intact and autoPlay clears.
    const rejoined = roomReduce(
      state,
      {
        type: "join",
        playerId: "p2",
        connectionId: "conn-p2-v2",
        rejoinToken: "tok-p2",
        newRejoinToken: "ignored",
      },
      now + 50,
    );
    expect(rejoined.state.playerStates["p2"]?.cut[0]?.id).toBe("item-1");
    expect(rejoined.state.participants["p2"]?.autoPlay).toBe(false);

    // Vote tie shares the win.
    let vt = startWithPlayers(["p1", "p2", "p3"], 0).state;
    let vnow = 100 + ROOM_COUNTDOWN_MS;
    for (let turn = 0; turn < 10; turn += 1) {
      if (vt.phase === "collecting") {
        vnow += 20_000;
        vt = roomReduce(vt, { type: "alarm" }, vnow).state;
      }
      vnow += ROOM_REVEAL_MS;
      vt = roomReduce(vt, { type: "alarm" }, vnow).state;
    }
    vt = roomReduce(vt, { type: "advance", playerId: "p1" }, vnow + 10).state;
    vt = roomReduce(vt, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, vnow + 11).state;
    vt = roomReduce(vt, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, vnow + 12).state;
    vt = roomReduce(vt, { type: "vote", playerId: "p3", targetPlayerId: "p2" }, vnow + 13).state;
    // Wait: p2 got 2 votes, p1 got 1 -> test 1-1 tie via spectator!
    expect(buildRoomResults(vt).isTie).toBe(false);

    let vtTie = startWithPlayers(["p1", "p2"], 0).state;
    vtTie = joinPlayer(vtTie, "s1", "S1", 10).state;
    vtTie = joinPlayer(vtTie, "s2", "S2", 11).state;
    let tn = 100 + ROOM_COUNTDOWN_MS;
    for (let turn = 0; turn < 10; turn += 1) {
      if (vtTie.phase === "collecting") {
        tn += 20_000;
        vtTie = roomReduce(vtTie, { type: "alarm" }, tn).state;
      }
      tn += ROOM_REVEAL_MS;
      vtTie = roomReduce(vtTie, { type: "alarm" }, tn).state;
    }
    vtTie = roomReduce(vtTie, { type: "advance", playerId: "p1" }, tn + 10).state;
    vtTie = roomReduce(vtTie, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, tn + 11).state;
    vtTie = roomReduce(vtTie, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, tn + 12).state;
    vtTie = roomReduce(vtTie, { type: "vote", playerId: "s1", targetPlayerId: "p1" }, tn + 13).state;
    vtTie = roomReduce(vtTie, { type: "vote", playerId: "s2", targetPlayerId: "p2" }, tn + 14).state;
    const tieRes = buildRoomResults(vtTie);
    expect(tieRes.isTie).toBe(true);
    expect(tieRes.winnerIds.sort()).toEqual(["p1", "p2"]);

    // State is strictly JSON round-trip safe.
    expect(JSON.parse(JSON.stringify(vtTie))).toEqual(vtTie);
  });

  it("promotes waiting spectators FIFO up to 8 players on rematch", () => {
    let state = makeRoom(0);
    for (let i = 1; i <= 7; i += 1) {
      state = joinPlayer(state, `p${i}`, `P${i}`, i).state;
    }
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "FIFO2345", deck: makeDeck10() },
      100,
    ).state;
    // Two late spectators join during countdown.
    state = joinPlayer(state, "s1", "FirstSpec", 101).state;
    state = joinPlayer(state, "s2", "SecondSpec", 102).state;

    let now = 100 + ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    for (let turn = 0; turn < 10; turn += 1) {
      if (state.phase === "collecting") {
        now += 20_000;
        state = roomReduce(state, { type: "alarm" }, now).state;
      }
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }
    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 10).state;
    now += 10 + ROOM_VOTING_MS;
    state = roomReduce(state, { type: "alarm" }, now).state;
    expect(state.phase).toBe("results");

    const rematched = roomReduce(state, { type: "rematch", playerId: "p1" }, now + 50).state;
    // Only 1 open seat (8 - 7 = 1), so s1 is promoted and s2 remains spectator.
    expect(rematched.participants["s1"]?.role).toBe("player");
    expect(rematched.participants["s1"]?.ready).toBe(false);
    expect(rematched.participants["s2"]?.role).toBe("spectator");
  });

  it("preserves saved results when the winner leaves during results, and clears results on rematch", () => {
    let { state, startAt } = startWithPlayers(["p1", "p2", "p3"], 0);
    let now = startAt;

    for (let turn = 0; turn < 10; turn += 1) {
      if (state.phase === "collecting") {
        now += 20_000;
        state = roomReduce(state, { type: "alarm" }, now).state;
      }
      now += ROOM_REVEAL_MS;
      state = roomReduce(state, { type: "alarm" }, now).state;
    }

    state = roomReduce(state, { type: "advance", playerId: "p1" }, now + 10).state;
    state = roomReduce(state, { type: "vote", playerId: "p1", targetPlayerId: "p2" }, now + 11).state;
    state = roomReduce(state, { type: "vote", playerId: "p2", targetPlayerId: "p1" }, now + 12).state;
    state = roomReduce(state, { type: "vote", playerId: "p3", targetPlayerId: "p2" }, now + 13).state;

    expect(state.phase).toBe("results");
    expect(state.results).not.toBeNull();
    const savedSnapshot = JSON.parse(JSON.stringify(state.results));
    expect(savedSnapshot.method).toBe("vote");
    expect(savedSnapshot.winnerIds).toEqual(["p2"]);
    expect(savedSnapshot.players.map((p: { name: string }) => p.name)).toEqual([
      "Player1",
      "Player2",
      "Player3",
    ]);

    // Winner (p2) explicitly leaves during results.
    const afterLeave = roomReduce(state, { type: "leave", playerId: "p2" }, now + 20).state;
    expect(afterLeave.phase).toBe("results");
    expect(afterLeave.results).toEqual(savedSnapshot);

    const viewAfterLeave = buildRoomView(afterLeave, "p1");
    expect(viewAfterLeave.phase).toBe("results");
    if (viewAfterLeave.phase === "results") {
      expect(viewAfterLeave.results).toEqual(savedSnapshot);
    }

    // Rematch clears saved results and removes the player who left.
    const rematched = roomReduce(afterLeave, { type: "rematch", playerId: "p1" }, now + 30).state;
    expect(rematched.phase).toBe("lobby");
    expect(rematched.results).toBeNull();
    expect(rematched.participants["p2"]).toBeUndefined();
  });
});

// >>> FAST-CHECK PROPERTY TEST
describe("RoomCore fast-check invariants", () => {
  it("never throws, never leaks seed or secret choices early, and always keeps a deadline on active unpaused phases", () => {
    const ROOM_SEED = "PROPSECRET99";
    const actorIds = ["p1", "p2", "p3", "s1"] as const;
    const stepArb = fc.record({
      kind: fc.constantFrom(
        "join_new",
        "rejoin",
        "disconnect",
        "leave",
        "ready",
        "configure",
        "start",
        "action",
        "advance",
        "vote",
        "rematch",
        "alarm_short",
        "alarm_exact",
      ),
      actorIdx: fc.integer({ min: 0, max: actorIds.length - 1 }),
      targetIdx: fc.integer({ min: 0, max: actorIds.length - 1 }),
      bucket: fc.constantFrom("keep" as const, "cut" as const),
      turnOffset: fc.integer({ min: -1, max: 1 }),
      dt: fc.integer({ min: 0, max: 35_000 }),
      timer: fc.constantFrom(10 as const, 20 as const, 30 as const, null),
    });

    const reachedCounts = {
      collecting: 0,
      showdown: 0,
      voting: 0,
      results: 0,
    };

    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 1, maxLength: 80 }), (steps) => {
        let now = 1_000;
        let state = makeRoom(now);
        const connSeq: Record<string, number> = {};
        const knownTokens: Record<string, string> = {};
        const lastConnId: Record<string, string> = {};
        let newJoinCounter = 0;
        const reachedThisRun = new Set<keyof typeof reachedCounts>();

        for (const step of steps) {
          if (state.deleted) {
            break;
          }
          const actor = actorIds[step.actorIdx]!; // bounded by arbitrary
          const target = actorIds[step.targetIdx]!; // bounded by arbitrary

          if (step.kind === "alarm_exact") {
            const alarmAt = computeAlarmAt(state);
            now = alarmAt !== null ? alarmAt : now + step.dt;
          } else {
            now += step.dt;
          }

          let result: RoomReduceResult;
          switch (step.kind) {
            case "join_new": {
              newJoinCounter += 1;
              const pid = `p${newJoinCounter <= 3 ? newJoinCounter : "x" + newJoinCounter}`;
              const cid = `conn-${pid}-${(connSeq[pid] = (connSeq[pid] ?? 0) + 1)}`;
              const tok = `tok-${pid}-${newJoinCounter}`;
              result = roomReduce(
                state,
                { type: "join", playerId: pid, connectionId: cid, name: `N${newJoinCounter}`, newRejoinToken: tok },
                now,
              );
              if (result.outbox[0]?.type === "welcome") {
                const welcome = result.outbox[0];
                knownTokens[welcome.playerId] = welcome.rejoinToken;
                lastConnId[welcome.playerId] = welcome.connectionId;
              }
              break;
            }
            case "rejoin": {
              const tok = knownTokens[actor];
              const cid = `conn-${actor}-${(connSeq[actor] = (connSeq[actor] ?? 0) + 1)}`;
              result = roomReduce(
                state,
                tok !== undefined
                  ? { type: "join", playerId: actor, connectionId: cid, rejoinToken: tok, newRejoinToken: `fresh-${cid}` }
                  : { type: "join", playerId: actor, connectionId: cid, name: actor, newRejoinToken: `tok-${actor}` },
                now,
              );
              if (result.outbox[0]?.type === "welcome") {
                const welcome = result.outbox[0];
                knownTokens[welcome.playerId] = welcome.rejoinToken;
                lastConnId[welcome.playerId] = welcome.connectionId;
              }
              break;
            }
            case "disconnect": {
              // Deliberately mix stale and current connectionIds.
              const cid = step.turnOffset < 0 ? "stale-conn" : (lastConnId[actor] ?? "missing-conn");
              result = roomReduce(state, { type: "disconnect", playerId: actor, connectionId: cid }, now);
              break;
            }
            case "leave":
              result = roomReduce(state, { type: "leave", playerId: actor }, now);
              break;
            case "ready":
              result = roomReduce(state, { type: "ready", playerId: actor, ready: step.bucket === "keep" }, now);
              break;
            case "configure":
              result = roomReduce(state, { type: "configure", playerId: actor, turnTimerSec: step.timer }, now);
              break;
            case "start":
              result = roomReduce(
                state,
                { type: "start", playerId: actor, seed: ROOM_SEED, deck: makeDeck10() },
                now,
              );
              break;
            case "action":
              result = roomReduce(
                state,
                {
                  type: "action",
                  playerId: actor,
                  turn: state.turn + step.turnOffset,
                  action: { type: "place", bucket: step.bucket },
                },
                now,
              );
              break;
            case "advance":
              result = roomReduce(state, { type: "advance", playerId: actor }, now);
              break;
            case "vote":
              result = roomReduce(state, { type: "vote", playerId: actor, targetPlayerId: target }, now);
              break;
            case "rematch":
              result = roomReduce(state, { type: "rematch", playerId: actor }, now);
              break;
            case "alarm_short":
            case "alarm_exact":
              result = roomReduce(state, { type: "alarm" }, now);
              break;
          }

          state = result.state;
          if (state.deleted) {
            expect(result.alarmAt).toBeNull();
            continue;
          }

          if (
            state.phase === "collecting" ||
            state.phase === "showdown" ||
            state.phase === "voting" ||
            state.phase === "results"
          ) {
            reachedThisRun.add(state.phase);
          }

          // Invariant 1: alarmAt always equals computeAlarmAt(state).
          expect(result.alarmAt).toBe(computeAlarmAt(state));

          // Invariant 2: every active, unpaused phase must have a deadline
          // (except collecting when turnTimerSec === null / "off").
          const isActive =
            state.phase === "countdown" ||
            state.phase === "collecting" ||
            state.phase === "reveal" ||
            state.phase === "showdown" ||
            state.phase === "voting";
          if (isActive && !state.paused) {
            const timerDisabled = state.phase === "collecting" && state.config.turnTimerSec === null;
            if (!timerDisabled) {
              expect(state.phaseEndsAt).not.toBeNull();
              expect(result.alarmAt).not.toBeNull();
            }
          }

          // Invariant 3: serialized views never leak seed before results,
          // never leak tokens/connectionIds, and never leak other players' choices in collecting.
          for (const viewerId of actorIds) {
            const view = buildRoomView(state, viewerId);
            const serialized = JSON.stringify(view);

            if (view.phase !== "results") {
              expect(serialized).not.toContain(ROOM_SEED);
            }
            for (const tok of Object.values(knownTokens)) {
              expect(serialized).not.toContain(tok);
            }
            for (const cid of Object.values(lastConnId)) {
              expect(serialized).not.toContain(cid);
            }
            if (view.phase === "collecting") {
              expect(serialized).not.toContain('"tier"');
              expect(serialized).not.toContain('"sabotage"');
              for (const entry of view.players) {
                expect(Object.keys(entry)).not.toContain("choice");
                expect(Object.keys(entry)).not.toContain("bucket");
              }
            }
          }
        }

        for (const phase of reachedThisRun) {
          reachedCounts[phase] += 1;
        }
      }),
      { numRuns: 300 },
    );

    console.log("fast-check lobby-start phase reach (out of 300):", JSON.stringify(reachedCounts));
  });

  it("reaches collecting, showdown, voting, and results frequently when starting from a started game", () => {
    const ROOM_SEED = "PROPSTARTED9";
    const actorIds = ["p1", "p2", "p3", "s1"] as const;
    const stepArb = fc.record({
      kind: fc.oneof(
        { weight: 10, arbitrary: fc.constant("action" as const) },
        { weight: 14, arbitrary: fc.constant("alarm_exact" as const) },
        { weight: 5, arbitrary: fc.constant("vote" as const) },
        { weight: 4, arbitrary: fc.constant("advance" as const) },
        { weight: 2, arbitrary: fc.constant("disconnect" as const) },
        { weight: 3, arbitrary: fc.constant("rejoin" as const) },
        { weight: 1, arbitrary: fc.constant("leave" as const) },
        { weight: 2, arbitrary: fc.constant("alarm_short" as const) },
        { weight: 2, arbitrary: fc.constant("rematch" as const) },
      ),
      actorIdx: fc.integer({ min: 0, max: actorIds.length - 1 }),
      targetIdx: fc.integer({ min: 0, max: actorIds.length - 1 }),
      bucket: fc.constantFrom("keep" as const, "cut" as const),
      dt: fc.integer({ min: 0, max: 15_000 }),
      staleClose: fc.boolean(),
    });

    const reachedCounts = {
      collecting: 0,
      showdown: 0,
      voting: 0,
      results: 0,
    };

    fc.assert(
      fc.property(fc.array(stepArb, { minLength: 50, maxLength: 140 }), (steps) => {
        const started = startWithPlayers(["p1", "p2", "p3"], 0, 20);
        let state: RoomState = {
          ...started.state,
          seed: ROOM_SEED,
        };
        let now = started.startAt;
        // Join a spectator right at the start so voting has 4 eligible voters.
        state = joinPlayer(state, "s1", "Spec", now + 1).state;
        const connSeq: Record<string, number> = { p1: 1, p2: 1, p3: 1, s1: 1 };
        const knownTokens: Record<string, string> = {
          p1: "tok-p1",
          p2: "tok-p2",
          p3: "tok-p3",
          s1: "tok-s1",
        };
        const lastConnId: Record<string, string> = {
          p1: "conn-p1",
          p2: "conn-p2",
          p3: "conn-p3",
          s1: "conn-s1",
        };
        const reachedThisRun = new Set<keyof typeof reachedCounts>(["collecting"]);

        for (const step of steps) {
          if (state.deleted) break;
          const actor = actorIds[step.actorIdx]!; // bounded by arbitrary
          const target = actorIds[step.targetIdx]!; // bounded by arbitrary

          if (step.kind === "alarm_exact") {
            const alarmAt = computeAlarmAt(state);
            now = alarmAt !== null ? alarmAt : now + step.dt;
          } else {
            now += step.dt;
          }

          let result: RoomReduceResult;
          switch (step.kind) {
            case "action":
              result = roomReduce(
                state,
                {
                  type: "action",
                  playerId: actor,
                  turn: state.turn,
                  action: { type: "place", bucket: step.bucket },
                },
                now,
              );
              break;
            case "alarm_exact":
            case "alarm_short":
              result = roomReduce(state, { type: "alarm" }, now);
              break;
            case "advance":
              result = roomReduce(state, { type: "advance", playerId: actor }, now);
              break;
            case "vote":
              result = roomReduce(
                state,
                { type: "vote", playerId: actor, targetPlayerId: target },
                now,
              );
              break;
            case "disconnect": {
              const cid = step.staleClose ? "stale-conn" : (lastConnId[actor] ?? "missing");
              result = roomReduce(state, { type: "disconnect", playerId: actor, connectionId: cid }, now);
              break;
            }
            case "rejoin": {
              const cid = `conn-${actor}-${(connSeq[actor] = (connSeq[actor] ?? 0) + 1)}`;
              const tok = knownTokens[actor]!; // seeded above
              result = roomReduce(
                state,
                { type: "join", playerId: actor, connectionId: cid, rejoinToken: tok, newRejoinToken: `fresh-${cid}` },
                now,
              );
              if (result.outbox[0]?.type === "welcome") {
                lastConnId[result.outbox[0].playerId] = result.outbox[0].connectionId;
              }
              break;
            }
            case "leave":
              result = roomReduce(state, { type: "leave", playerId: actor }, now);
              break;
            case "rematch":
              result = roomReduce(state, { type: "rematch", playerId: actor }, now);
              break;
          }

          state = result.state;
          if (state.deleted) {
            expect(result.alarmAt).toBeNull();
            continue;
          }

          if (
            state.phase === "collecting" ||
            state.phase === "showdown" ||
            state.phase === "voting" ||
            state.phase === "results"
          ) {
            reachedThisRun.add(state.phase);
          }

          expect(result.alarmAt).toBe(computeAlarmAt(state));

          const isActive =
            state.phase === "countdown" ||
            state.phase === "collecting" ||
            state.phase === "reveal" ||
            state.phase === "showdown" ||
            state.phase === "voting";
          if (isActive && !state.paused) {
            const timerDisabled = state.phase === "collecting" && state.config.turnTimerSec === null;
            if (!timerDisabled) {
              expect(state.phaseEndsAt).not.toBeNull();
              expect(result.alarmAt).not.toBeNull();
            }
          }

          for (const viewerId of actorIds) {
            const view = buildRoomView(state, viewerId);
            const serialized = JSON.stringify(view);
            if (view.phase !== "results") {
              expect(serialized).not.toContain(ROOM_SEED);
            }
            for (const tok of Object.values(knownTokens)) {
              expect(serialized).not.toContain(tok);
            }
            for (const cid of Object.values(lastConnId)) {
              expect(serialized).not.toContain(cid);
            }
            if (view.phase === "collecting") {
              expect(serialized).not.toContain('"tier"');
              expect(serialized).not.toContain('"sabotage"');
              for (const entry of view.players) {
                expect(Object.keys(entry)).not.toContain("choice");
                expect(Object.keys(entry)).not.toContain("bucket");
              }
            }
          }
        }

        for (const phase of reachedThisRun) {
          reachedCounts[phase] += 1;
        }
      }),
      { numRuns: 300 },
    );

    console.log("fast-check started-game phase reach (out of 300):", JSON.stringify(reachedCounts));
    expect(reachedCounts.showdown).toBeGreaterThanOrEqual(60);
    expect(reachedCounts.voting).toBeGreaterThanOrEqual(60);
    expect(reachedCounts.results).toBeGreaterThanOrEqual(60);
  }, 30_000);
});
