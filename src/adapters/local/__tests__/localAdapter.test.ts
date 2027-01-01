import { describe, expect, it } from "vitest";
import type { ServerMessage } from "../../../protocol/messages.ts";
import {
  EMPTY_ROOM_DELETE_MS,
  ROOM_COUNTDOWN_MS,
  type RoomConfig,
} from "../../../room-core/types.ts";
import type { EntityPoolPack } from "../../../schemas/pack.ts";
import {
  createLocalRoomServer,
  createLocalRoomTransport,
  type BroadcastChannelLike,
} from "../localAdapter.ts";

// >>> MOCK BROADCAST CHANNEL BUS
function createMockChannelFactory() {
  const buses = new Map<string, Set<(event: { data: unknown }) => void>>();

  return (name: string): BroadcastChannelLike => {
    let listeners = buses.get(name);
    if (listeners === undefined) {
      listeners = new Set();
      buses.set(name, listeners);
    }
    const ownListeners = new Set<(event: { data: unknown }) => void>();

    return {
      postMessage(data: unknown) {
        for (const listener of listeners) {
          // BroadcastChannel delivers to other endpoints, not sender itself.
          if (!ownListeners.has(listener)) {
            listener({ data });
          }
        }
      },
      addEventListener(_type, listener) {
        listeners.add(listener);
        ownListeners.add(listener);
      },
      removeEventListener(_type, listener) {
        listeners.delete(listener);
        ownListeners.delete(listener);
      },
      close() {
        for (const listener of ownListeners) {
          listeners.delete(listener);
        }
        ownListeners.clear();
      },
    };
  };
}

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

async function flushMicrotasks() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

// >>> TESTS
describe("localAdapter", () => {
  it("runs join, welcome, ready, start, synchronized collecting -> reveal, disconnect/rejoin, and empty-room delete", async () => {
    const createChannel = createMockChannelFactory();
    const clock = makeFakeTimers(1_000);

    const server = createLocalRoomServer({
      code: "LN234",
      config: DEFAULT_CONFIG,
      createChannel,
      loadPack: async () => makePack(),
      timers: clock.timers,
      generateSeed: () => "LOCALSEED",
      persistState: false,
    });

    const aMsgs: ServerMessage[] = [];
    const bMsgs: ServerMessage[] = [];
    const tabA = createLocalRoomTransport({ code: "LN234", createChannel, connectionId: "tab-a" });
    const tabB = createLocalRoomTransport({ code: "LN234", createChannel, connectionId: "tab-b" });

    tabA.onMessage((m) => aMsgs.push(m));
    tabB.onMessage((m) => bMsgs.push(m));

    tabA.connect();
    tabB.connect();

    tabA.send({ type: "join", name: "Alice" });
    tabB.send({ type: "join", name: "Bob" });
    await flushMicrotasks();

    const welcomeA = aMsgs.find((m) => m.type === "welcome");
    const welcomeB = bMsgs.find((m) => m.type === "welcome");
    expect(welcomeA?.type).toBe("welcome");
    expect(welcomeB?.type).toBe("welcome");
    if (welcomeA?.type !== "welcome" || welcomeB?.type !== "welcome") return;

    tabA.send({ type: "ready", ready: true });
    tabB.send({ type: "ready", ready: true });
    tabA.send({ type: "start" });
    await flushMicrotasks();

    expect(server.host.getState().phase).toBe("countdown");

    clock.advanceTo(1_000 + ROOM_COUNTDOWN_MS);
    expect(server.host.getState().phase).toBe("collecting");

    // Alice locks "keep"; Bob must see Alice lockedIn: true, NEVER "keep".
    tabA.send({ type: "action", turn: 0, action: { type: "place", bucket: "keep" } });
    await flushMicrotasks();
    const bobSnap = bMsgs.at(-1);
    expect(bobSnap?.type).toBe("snapshot");
    if (bobSnap?.type === "snapshot" && bobSnap.view.phase === "collecting") {
      expect(bobSnap.view.players.find((p) => p.playerId === welcomeA.playerId)?.lockedIn).toBe(true);
      expect(JSON.stringify(bobSnap.view)).not.toContain('"keep"');
    }

    // Bob locks "cut" -> synchronized reveal fires.
    tabB.send({ type: "action", turn: 0, action: { type: "place", bucket: "cut" } });
    await flushMicrotasks();
    expect(server.host.getState().phase).toBe("reveal");

    // Disconnect Alice, reconnect with token on a new tab connection, then disconnect Bob too.
    tabA.disconnect();
    const aTab2Msgs: ServerMessage[] = [];
    const tabA2 = createLocalRoomTransport({ code: "LN234", createChannel, connectionId: "tab-a2" });
    tabA2.onMessage((m) => aTab2Msgs.push(m));
    tabA2.connect();
    tabA2.send({ type: "join", rejoinToken: welcomeA.rejoinToken });
    await flushMicrotasks();

    const rejoinWelcome = aTab2Msgs.find((m) => m.type === "welcome");
    expect(rejoinWelcome).toMatchObject({
      type: "welcome",
      playerId: welcomeA.playerId,
      rejoinToken: welcomeA.rejoinToken,
    });

    // Disconnect both -> empty room deletes after 10 min.
    tabA2.disconnect();
    tabB.disconnect();
    clock.advanceTo(1_000 + ROOM_COUNTDOWN_MS + EMPTY_ROOM_DELETE_MS);
    expect(server.host.getState().deleted).toBe(true);

    server.stop();
  });
});
