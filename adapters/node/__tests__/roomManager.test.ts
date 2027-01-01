import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../../src/protocol/messages.ts";
import {
  EMPTY_ROOM_DELETE_MS,
  HOST_MIGRATE_MS,
  ROOM_COUNTDOWN_MS,
  ROOM_REVEAL_MS,
  type RoomConfig,
} from "../../../src/room-core/types.ts";
import type { EntityPoolPack } from "../../../src/schemas/pack.ts";
import { MAX_ACTIVE_ROOMS, createRoomManager } from "../roomManager.ts";

// >>> FIXTURES
function makeFakeTimers(startNow = 0) {
  let nowMs = startNow;
  let nextId = 1;
  const scheduled = new Map<number, { at: number; cb: () => void }>();

  return {
    timers: {
      now: () => nowMs,
      setTimer: (cb: () => void, delayMs: number) => {
        const id = nextId++;
        scheduled.set(id, { at: nowMs + delayMs, cb });
        return id;
      },
      clearTimer: (id: unknown) => {
        scheduled.delete(id as number);
      },
    },
    advanceTo(targetNow: number) {
      nowMs = targetNow;
      for (const [id, entry] of Array.from(scheduled.entries())) {
        if (entry.at <= nowMs) {
          scheduled.delete(id);
          entry.cb();
        }
      }
    },
  };
}

function makePack(): EntityPoolPack {
  return {
    schema: 1,
    id: "ipl-legends",
    slug: "ipl-legends",
    version: 2,
    title: "IPL Legends",
    description: "Test pack.",
    basis: "taste",
    source: "curated",
    modeType: "entity_pool",
    compatibleModes: ["keep_cut"],
    items: Array.from({ length: 30 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      name: `Item ${idx + 1}`,
      tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
      sabotage: idx >= 26,
      tags: [],
    })),
  };
}

const DEFAULT_CONFIG: RoomConfig = {
  mode: "keep_cut",
  packSlug: "ipl-legends",
  packTitle: "IPL Legends",
  packVersion: 2,
  packBasis: "taste",
  turnTimerSec: 20,
};

// >>> TESTS
describe("createRoomManager", () => {
  it("enforces MAX_ACTIVE_ROOMS (200) and retries colliding codes", async () => {
    const clock = makeFakeTimers(0);
    let seq = 0;
    const manager = createRoomManager({
      timers: clock.timers,
      loadPack: async () => makePack(),
      getDefaultConfig: async () => DEFAULT_CONFIG,
      generateCode: () => {
        seq += 1;
        // Force collision on second call (returns same code twice, then unique).
        if (seq === 2) return "R0001";
        return `R${String(seq).padStart(4, "0")}`;
      },
    });

    const first = await manager.createRoom();
    const second = await manager.createRoom();
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(first.code).toBe("R0001");
      expect(second.code).toBe("R0003");
    }

    for (let i = 2; i < MAX_ACTIVE_ROOMS; i += 1) {
      const res = await manager.createRoom();
      expect(res.ok).toBe(true);
    }
    expect(manager.getRoomCount()).toBe(MAX_ACTIVE_ROOMS);

    const overflow = await manager.createRoom();
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) expect(overflow.code).toBe("TOO_MANY_ROOMS");

    // Empty-room deadline expires all rooms at 10 min.
    clock.advanceTo(EMPTY_ROOM_DELETE_MS);
    expect(manager.getRoomCount()).toBe(0);
  });

  it("handles 3-player game, replaced socket rejoin, host migration, voting, and rematch", async () => {
    const clock = makeFakeTimers(0);
    const manager = createRoomManager({
      timers: clock.timers,
      loadPack: async () => makePack(),
      getDefaultConfig: async () => DEFAULT_CONFIG,
      generateCode: () => "AB234",
      generateSeed: () => "MGR23456",
    });

    const created = await manager.createRoom();
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const sent: Record<string, ServerMessage[]> = {};
    const closed: Record<string, boolean> = {};
    const register = (cid: string) => {
      sent[cid] = [];
      closed[cid] = false;
      manager.registerConnection(cid, {
        send: (msg) => sent[cid]!.push(msg), // initialized right above
        close: () => {
          closed[cid] = true;
        },
      });
    };

    register("c1");
    register("c2");
    register("c3");

    await created.host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await created.host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await created.host.handleRawMessage("c3", JSON.stringify({ type: "join", name: "Carol" }));

    const w1 = sent["c1"]!.find((m) => m.type === "welcome"); // registered
    const w2 = sent["c2"]!.find((m) => m.type === "welcome"); // registered
    if (w1?.type !== "welcome" || w2?.type !== "welcome") return;

    await created.host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    let t = ROOM_COUNTDOWN_MS;
    clock.advanceTo(t);

    // Replace Alice's socket before old socket closes -> old socket closed & disconnect ignored.
    register("c1-new");
    await created.host.handleRawMessage("c1-new", JSON.stringify({ type: "join", rejoinToken: w1.rejoinToken }));
    expect(closed["c1"]).toBe(true);
    created.host.handleDisconnect("c1");
    expect(created.host.getState().participants[w1.playerId]?.connected).toBe(true);

    // Disconnect Alice silently for 60 s -> host migrates to Bob!
    created.host.handleDisconnect("c1-new");
    t += HOST_MIGRATE_MS;
    clock.advanceTo(t);
    expect(created.host.getState().hostId).toBe(w2.playerId);

    // Advance remaining turns via autoAction timeouts to showdown.
    for (let guard = 0; guard < 30 && created.host.getState().phase !== "showdown"; guard += 1) {
      const nextAlarm = created.host.getAlarmAt();
      if (nextAlarm === null) break;
      t = nextAlarm;
      clock.advanceTo(t);
    }
    expect(created.host.getState().phase).toBe("showdown");

    await created.host.handleRawMessage("c2", JSON.stringify({ type: "advance" }));
    expect(created.host.getState().phase).toBe("voting");

    await created.host.handleRawMessage("c2", JSON.stringify({ type: "vote", targetPlayerId: w1.playerId }));
    await created.host.handleRawMessage("c3", JSON.stringify({ type: "vote", targetPlayerId: w1.playerId }));
    t += 30_000;
    clock.advanceTo(t);
    expect(created.host.getState().phase).toBe("results");

    await created.host.handleRawMessage("c2", JSON.stringify({ type: "rematch" }));
    expect(created.host.getState().phase).toBe("lobby");

    // Verify cleanup via disposeAll.
    const spy = vi.fn();
    manager.registerConnection("extra", { send: () => {}, close: spy });
    manager.disposeAll();
    expect(manager.getRoomCount()).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ROOM_REVEAL_MS).toBe(3_000);
  });
});
