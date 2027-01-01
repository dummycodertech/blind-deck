import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../../protocol/messages.ts";
import { EMPTY_ROOM_DELETE_MS, ROOM_COUNTDOWN_MS, type RoomConfig } from "../../../room-core/types.ts";
import type { EntityPoolPack } from "../../../schemas/pack.ts";
import { createRoomHost } from "../roomHost.ts";

// >>> FAKE CLOCK AND FIXTURES
function makeFakeTimers(startNow = 1_000) {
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
      clearTimer: (id: number) => {
        scheduled.delete(id);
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
    activeCount: () => scheduled.size,
  };
}

function makePack(slug = "ipl-legends"): EntityPoolPack {
  return {
    schema: 1,
    id: slug,
    slug,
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
describe("createRoomHost", () => {
  it("schedules empty-room delete immediately at creation and calls onDelete at 10 min", () => {
    const clock = makeFakeTimers(5_000);
    const onDelete = vi.fn();

    const host = createRoomHost(
      { code: "AB234", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => makePack(slug),
        send: () => {},
        generateSeed: () => "SEED2345",
        onDelete,
      },
    );

    expect(host.getAlarmAt()).toBe(5_000 + EMPTY_ROOM_DELETE_MS);
    expect(clock.activeCount()).toBe(1);

    clock.advanceTo(5_000 + EMPTY_ROOM_DELETE_MS);
    expect(onDelete).toHaveBeenCalledWith("AB234");
    expect(host.getState().deleted).toBe(true);
    expect(clock.activeCount()).toBe(0);
  });

  it("samples deck on start, routes messages, rejects uploadPack stub, and handles alarms", async () => {
    const clock = makeFakeTimers(0);
    const sent: Array<{ conn: string; msg: ServerMessage }> = [];

    const host = createRoomHost(
      { code: "CD345", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => makePack(slug),
        send: (conn, msg) => sent.push({ conn, msg }),
        generateSeed: () => "HOSTS234",
      },
    );

    await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    expect(host.getAlarmAt()).toBeNull();

    // Stubbed uploadPack returns NOT_AVAILABLE.
    await host.handleRawMessage("c1", JSON.stringify({ type: "uploadPack", pack: {} }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "NOT_AVAILABLE" });

    // Invalid raw JSON returns error without throwing.
    await host.handleRawMessage("c1", "{bad");
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "INVALID_JSON" });

    // Configure pack and start.
    await host.handleRawMessage("c1", JSON.stringify({ type: "configure", packSlug: "ipl-legends", turnTimerSec: 10 }));
    await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(host.getState().phase).toBe("countdown");
    expect(host.getState().deck).toHaveLength(10);

    // Advance past 3 s countdown -> collecting.
    clock.advanceTo(ROOM_COUNTDOWN_MS);
    expect(host.getState().phase).toBe("collecting");

    host.dispose();
    expect(clock.activeCount()).toBe(0);
  });

  it("replaces old connectionId on rejoin and ignores stale disconnect", async () => {
    const clock = makeFakeTimers(0);
    const sent: Array<{ conn: string; msg: ServerMessage }> = [];
    const onReplacedConnection = vi.fn();

    const host = createRoomHost(
      { code: "EF456", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => makePack(slug),
        send: (conn, msg) => sent.push({ conn, msg }),
        generateSeed: () => "REPL2345",
        onReplacedConnection,
      },
    );

    await host.handleRawMessage("c1-old", JSON.stringify({ type: "join", name: "Alice" }));
    const welcome = sent.find((s) => s.msg.type === "welcome");
    expect(welcome?.msg.type).toBe("welcome");
    if (welcome?.msg.type !== "welcome") return;
    const token = welcome.msg.rejoinToken;

    await host.handleRawMessage("c1-new", JSON.stringify({ type: "join", rejoinToken: token }));
    expect(onReplacedConnection).toHaveBeenCalledWith("c1-old");

    // Closing old socket must be ignored completely.
    host.handleDisconnect("c1-old");
    const alice = host.getState().participants[welcome.msg.playerId];
    expect(alice?.connected).toBe(true);
    expect(alice?.connectionId).toBe("c1-new");

    // Closing active socket disconnects normally.
    host.handleDisconnect("c1-new");
    expect(host.getState().participants[welcome.msg.playerId]?.connected).toBe(false);
  });
});
