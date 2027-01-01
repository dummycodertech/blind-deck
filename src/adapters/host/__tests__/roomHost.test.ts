import { describe, expect, it, vi } from "vitest";
import type { ServerMessage } from "../../../protocol/messages.ts";
import { EMPTY_ROOM_DELETE_MS, ROOM_COUNTDOWN_MS, type RoomConfig } from "../../../room-core/types.ts";
import {
  decodePackShareHash,
  encodePackShareHash,
  exportPackJson,
  importPackJson,
} from "../../../lib/customPacks.ts";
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

  it("samples deck on start, routes messages, rejects invalid uploadPack, and handles alarms", async () => {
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

    // Invalid uploadPack payload is rejected with INVALID_PACK.
    await host.handleRawMessage("c1", JSON.stringify({ type: "uploadPack", pack: {} }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "INVALID_PACK" });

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

  it("handles start tapped twice, pack changed mid-load, player leaving mid-load, failing loadPack, and deletion mid-load", async () => {
    // Helper for manually controlled deferred promises.
    function createDeferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    // 1. Start tapped twice during delayed loadPack -> launches once, no double-seed.
    {
      const clock = makeFakeTimers(0);
      const sent: Array<{ conn: string; msg: ServerMessage }> = [];
      const loadDeferred = createDeferred<EntityPoolPack>();
      const generateSeed = vi.fn(() => "ONCE2345");
      const loadPack = vi.fn(() => loadDeferred.promise);

      const host = createRoomHost(
        { code: "D1234", config: DEFAULT_CONFIG },
        { timers: clock.timers, loadPack, send: (c, m) => sent.push({ conn: c, msg: m }), generateSeed },
      );

      await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

      const firstStart = host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      const secondStart = host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      loadDeferred.resolve(makePack());
      await Promise.all([firstStart, secondStart]);

      expect(loadPack).toHaveBeenCalledTimes(1);
      expect(generateSeed).toHaveBeenCalledTimes(1);
      expect(host.getState().phase).toBe("countdown");
      host.dispose();
    }

    // 2. Host changes pack while start is loading -> stale start must NOT launch with old pack.
    {
      const clock = makeFakeTimers(0);
      const sent: Array<{ conn: string; msg: ServerMessage }> = [];
      const packADef = createDeferred<EntityPoolPack>();
      const packBDef = createDeferred<EntityPoolPack>();
      const loadPack = vi.fn((slug: string) =>
        slug === "ipl-legends" ? packADef.promise : packBDef.promise,
      );

      const host = createRoomHost(
        { code: "D2345", config: DEFAULT_CONFIG },
        { timers: clock.timers, loadPack, send: (c, m) => sent.push({ conn: c, msg: m }), generateSeed: () => "STALE234" },
      );

      await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

      const startPromise = host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      const cfgPromise = host.handleRawMessage("c1", JSON.stringify({ type: "configure", packSlug: "fast-food" }));

      packBDef.resolve(makePack("fast-food"));
      await cfgPromise;
      expect(host.getState().config.packSlug).toBe("fast-food");

      packADef.resolve(makePack("ipl-legends"));
      await startPromise;
      // Stale start for ipl-legends must be aborted, leaving room in lobby on fast-food.
      expect(host.getState().phase).toBe("lobby");
      expect(host.getState().config.packSlug).toBe("fast-food");
      host.dispose();
    }

    // 3. Player leaves while start is loading -> room stays in lobby with NOT_ENOUGH_PLAYERS.
    {
      const clock = makeFakeTimers(0);
      const sent: Array<{ conn: string; msg: ServerMessage }> = [];
      const loadDef = createDeferred<EntityPoolPack>();

      const host = createRoomHost(
        { code: "D3456", config: DEFAULT_CONFIG },
        {
          timers: clock.timers,
          loadPack: () => loadDef.promise,
          send: (c, m) => sent.push({ conn: c, msg: m }),
          generateSeed: () => "LEAVE234",
        },
      );

      await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

      const startPromise = host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "leave" }));
      loadDef.resolve(makePack());
      await startPromise;

      expect(host.getState().phase).toBe("lobby");
      expect(sent.some((s) => s.msg.type === "error" && s.msg.code === "NOT_ENOUGH_PLAYERS")).toBe(true);
      host.dispose();
    }

    // 4. Failing loadPack on configure and start leaves room usable for retry.
    {
      const clock = makeFakeTimers(0);
      const sent: Array<{ conn: string; msg: ServerMessage }> = [];
      let failNext = true;
      const loadPack = vi.fn(async (slug: string) => {
        if (failNext) {
          throw new Error("Network down");
        }
        return makePack(slug);
      });

      const host = createRoomHost(
        { code: "D4567", config: DEFAULT_CONFIG },
        { timers: clock.timers, loadPack, send: (c, m) => sent.push({ conn: c, msg: m }), generateSeed: () => "RETRY234" },
      );

      await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

      await host.handleRawMessage("c1", JSON.stringify({ type: "configure", packSlug: "fast-food" }));
      expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "PACK_LOAD_FAILED" });

      await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "PACK_LOAD_FAILED" });
      expect(host.getState().phase).toBe("lobby");

      // Retry succeeds cleanly.
      failNext = false;
      await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      expect(host.getState().phase).toBe("countdown");
      host.dispose();
    }

    // 5. Room deleted while loadPack is pending -> stale load is ignored and no alarms fire afterward.
    {
      const clock = makeFakeTimers(0);
      const sent: Array<{ conn: string; msg: ServerMessage }> = [];
      const loadDef = createDeferred<EntityPoolPack>();
      const onDelete = vi.fn();

      const host = createRoomHost(
        { code: "D5678", config: DEFAULT_CONFIG },
        {
          timers: clock.timers,
          loadPack: () => loadDef.promise,
          send: (c, m) => sent.push({ conn: c, msg: m }),
          generateSeed: () => "DEL23456",
          onDelete,
        },
      );

      await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

      const startPromise = host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      host.handleDisconnect("c1");
      host.handleDisconnect("c2");
      clock.advanceTo(EMPTY_ROOM_DELETE_MS);
      expect(onDelete).toHaveBeenCalledTimes(1);
      expect(host.getState().deleted).toBe(true);

      loadDef.resolve(makePack());
      await startPromise;
      expect(host.getState().deleted).toBe(true);
      expect(host.getState().phase).toBe("lobby");
      expect(clock.activeCount()).toBe(0);

      // Extra alarms after deletion must be complete no-ops.
      host.triggerAlarm();
      clock.advanceTo(EMPTY_ROOM_DELETE_MS + 999_000);
      expect(onDelete).toHaveBeenCalledTimes(1);
    }
  });

  it("routes ready, configure, action, advance, vote, rematch, and guard errors end-to-end", async () => {
    const clock = makeFakeTimers(0);
    const sent: Array<{ conn: string; msg: ServerMessage }> = [];
    const onStateChange = vi.fn();

    const host = createRoomHost(
      { code: "G6789", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => {
          const p = makePack(slug);
          return slug === "bad-mode" ? { ...p, compatibleModes: ["auction"] } : p;
        },
        send: (c, m) => sent.push({ conn: c, msg: m }),
        generateSeed: () => "FULL2345",
        onStateChange,
      },
    );

    // Unjoined client rejected.
    await host.handleRawMessage("ghost", JSON.stringify({ type: "ready", ready: true }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "NOT_JOINED" });

    await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await host.handleRawMessage("c3", JSON.stringify({ type: "join", name: "Carol" }));

    const w1 = sent.find((s) => s.conn === "c1" && s.msg.type === "welcome");
    const w2 = sent.find((s) => s.conn === "c2" && s.msg.type === "welcome");
    const w3 = sent.find((s) => s.conn === "c3" && s.msg.type === "welcome");
    if (w1?.msg.type !== "welcome" || w2?.msg.type !== "welcome" || w3?.msg.type !== "welcome") return;

    await host.handleRawMessage("c2", JSON.stringify({ type: "configure", turnTimerSec: 10 }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "NOT_HOST" });

    await host.handleRawMessage("c1", JSON.stringify({ type: "configure", packSlug: "bad-mode" }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "INCOMPATIBLE_PACK" });

    await host.handleRawMessage("c1", JSON.stringify({ type: "configure", turnTimerSec: 10 }));
    await host.handleRawMessage("c1", JSON.stringify({ type: "ready", ready: true }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "start" }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "NOT_HOST" });

    await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    await host.handleRawMessage("c1", JSON.stringify({ type: "configure", turnTimerSec: 30 }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "WRONG_PHASE" });

    let t = ROOM_COUNTDOWN_MS;
    clock.advanceTo(t);

    for (let turn = 0; turn < 10; turn += 1) {
      if (host.getState().phase === "collecting") {
        await host.handleRawMessage("c1", JSON.stringify({ type: "action", turn, action: { type: "place", bucket: turn < 5 ? "keep" : "cut" } }));
        await host.handleRawMessage("c2", JSON.stringify({ type: "action", turn, action: { type: "place", bucket: turn < 5 ? "keep" : "cut" } }));
        await host.handleRawMessage("c3", JSON.stringify({ type: "action", turn, action: { type: "place", bucket: turn < 5 ? "keep" : "cut" } }));
      }
      t += 3_000;
      clock.advanceTo(t);
    }

    expect(host.getState().phase).toBe("showdown");
    await host.handleRawMessage("c1", JSON.stringify({ type: "advance" }));
    expect(host.getState().phase).toBe("voting");

    await host.handleRawMessage("c1", JSON.stringify({ type: "vote", targetPlayerId: w2.msg.playerId }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "vote", targetPlayerId: w1.msg.playerId }));
    await host.handleRawMessage("c3", JSON.stringify({ type: "vote", targetPlayerId: w2.msg.playerId }));
    expect(host.getState().phase).toBe("results");

    await host.handleRawMessage("c1", JSON.stringify({ type: "rematch" }));
    expect(host.getState().phase).toBe("lobby");
    expect(onStateChange).toHaveBeenCalled();

    // Calling messages after dispose returns ROOM_DELETED.
    host.dispose();
    await host.handleRawMessage("c1", JSON.stringify({ type: "ready", ready: false }));
    expect(sent.at(-1)?.msg).toMatchObject({ type: "error", code: "ROOM_DELETED" });
  });

  it("samples an 8-card uniform deck for fast auction rooms and routes bids", async () => {
    const clock = makeFakeTimers(0);
    const sent: Array<{ conn: string; msg: ServerMessage }> = [];

    const host = createRoomHost(
      { code: "AU888", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => ({ ...makePack(slug), compatibleModes: ["keep_cut", "auction"] }),
        send: (c, m) => sent.push({ conn: c, msg: m }),
        generateSeed: () => "AUCHOST1",
      },
    );

    await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await host.handleRawMessage(
      "c1",
      JSON.stringify({ type: "configure", mode: "auction", packSlug: "ipl-legends", bidding: "open", rosterSize: 4 }),
    );
    await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(host.getState().deck).toHaveLength(8);
    expect(host.getState().config.mode).toBe("auction");

    clock.advanceTo(ROOM_COUNTDOWN_MS);
    await host.handleRawMessage("c1", JSON.stringify({ type: "action", turn: 0, action: { type: "bid", amount: 3 } }));
    expect(host.getState().auctionState?.currentBid).toBe(3);
    host.dispose();
  });

  it("loads blueprint packs via loadAnyPack for briefcase/budget and samples Phase 4 entity decks", async () => {
    const bp = {
      schema: 1 as const,
      id: "bp-host",
      slug: "bp-host",
      version: 1,
      title: "BP Host",
      description: "Host blueprint test.",
      basis: "objective" as const,
      source: "curated" as const,
      modeType: "slot_blueprint" as const,
      compatibleModes: ["briefcase" as const, "budget" as const],
      defaultBudget: 15,
      slots: [0, 1, 2, 3, 4].map((i) => ({
        id: `s${i}`,
        label: `Slot ${i}`,
        options: [1, 2, 3, 4, 5, 3].map((c, j) => ({
          id: `s${i}-o${j}`,
          name: `Opt ${j}`,
          cost: c as 1 | 2 | 3 | 4 | 5,
          powerScore: c as 1 | 2 | 3 | 4 | 5,
        })),
      })),
    };

    const clock = makeFakeTimers(0);
    const sent: Array<{ conn: string; msg: ServerMessage }> = [];
    const host = createRoomHost(
      { code: "PH499", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: async (slug) => ({ ...makePack(slug), compatibleModes: ["keep_cut", "attack_defend", "blind_top", "blind_tier"] }),
        loadAnyPack: async (slug) =>
          slug === "bp-host"
            ? bp
            : { ...makePack(slug), compatibleModes: ["keep_cut", "attack_defend", "blind_top", "blind_tier"] },
        send: (c, m) => sent.push({ conn: c, msg: m }),
        generateSeed: () => "PHASE499",
      },
    );

    await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));

    // Blueprint budget mode
    await host.handleRawMessage("c1", JSON.stringify({ type: "configure", mode: "budget", packSlug: "bp-host", budgetLimit: 15 }));
    await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(host.getState().budgetDeck).toHaveLength(4);
    expect(host.getState().phase).toBe("countdown");
    host.dispose();

    // Entity top_5 mode
    const clock2 = makeFakeTimers(0);
    const host2 = createRoomHost(
      { code: "TP599", config: DEFAULT_CONFIG },
      {
        timers: clock2.timers,
        loadPack: async (slug) => ({ ...makePack(slug), compatibleModes: ["keep_cut", "blind_top", "blind_tier", "attack_defend"] }),
        send: () => {},
        generateSeed: () => "TOP5SEED",
      },
    );
    await host2.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host2.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await host2.handleRawMessage("c1", JSON.stringify({ type: "configure", mode: "top_5", packSlug: "ipl-legends" }));
    await host2.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(host2.getState().deck).toHaveLength(5);
    host2.dispose();

    // Briefcase mode
    const clock3 = makeFakeTimers(0);
    const host3 = createRoomHost(
      { code: "BC599", config: DEFAULT_CONFIG },
      {
        timers: clock3.timers,
        loadPack: async (slug) => makePack(slug),
        loadAnyPack: async () => bp,
        send: () => {},
        generateSeed: () => "BC599SEE",
      },
    );
    await host3.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await host3.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await host3.handleRawMessage("c1", JSON.stringify({ type: "configure", mode: "briefcase", packSlug: "bp-host" }));
    await host3.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(host3.getState().briefcaseDeck).toHaveLength(5);
    host3.dispose();

    // attack_defend, top_10, tier_list_capped(15), and incompatible pack guard
    const allEntityModes = ["keep_cut", "attack_defend", "blind_top", "blind_tier"] as const;
    for (const [cfgMode, expectedLen] of [
      ["attack_defend", 10],
      ["top_10", 10],
      ["tier_list_capped", 15],
    ] as const) {
      const c = makeFakeTimers(0);
      const h = createRoomHost(
        { code: "MD123", config: DEFAULT_CONFIG },
        {
          timers: c.timers,
          loadPack: async (slug) => ({ ...makePack(slug), compatibleModes: [...allEntityModes] }),
          send: () => {},
          generateSeed: () => "MODESEED",
        },
      );
      await h.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
      await h.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
      await h.handleRawMessage(
        "c1",
        JSON.stringify({
          type: "configure",
          mode: cfgMode,
          packSlug: "ipl-legends",
          ...(cfgMode === "tier_list_capped" ? { tierDeckSize: 15 } : {}),
        }),
      );
      await h.handleRawMessage("c1", JSON.stringify({ type: "start" }));
      expect(h.getState().deck).toHaveLength(expectedLen);
      h.dispose();
    }

    const incSent: ServerMessage[] = [];
    const hInc = createRoomHost(
      { code: "IN123", config: { ...DEFAULT_CONFIG, mode: "budget" } },
      {
        timers: makeFakeTimers(0).timers,
        loadPack: async (slug) => makePack(slug),
        send: (_c, m) => incSent.push(m),
        generateSeed: () => "INCSEED1",
      },
    );
    await hInc.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Alice" }));
    await hInc.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Bob" }));
    await hInc.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    expect(incSent.some((m) => m.type === "error" && m.code === "INCOMPATIBLE_PACK")).toBe(true);
    hInc.dispose();
  });

  it("proves Phase 5 gate: export JSON -> import JSON -> #pack= link -> uploadPack -> full game -> deleteRoom", async () => {
    const original: EntityPoolPack = {
      schema: 1,
      id: "crew-picks",
      slug: "crew-picks",
      version: 1,
      title: "Crew Picks",
      description: "Private custom deck.",
      basis: "taste",
      source: "private_custom",
      modeType: "entity_pool",
      compatibleModes: ["keep_cut"],
      items: Array.from({ length: 12 }, (_, idx) => ({
        id: `cp-${idx}`,
        name: `Pick ${idx}`,
        tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
        ...(idx === 11 ? { sabotage: true } : {}),
        tags: [],
      })),
    };

    const exported = exportPackJson(original);
    const imported = importPackJson(exported);
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;

    const encoded = encodePackShareHash(imported.pack, "https://example.com");
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const decoded = decodePackShareHash(encoded.hash);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const clock = makeFakeTimers(0);
    const loadPackSpy = vi.fn(async () => makePack("should-not-be-called"));
    const onDelete = vi.fn();

    const host = createRoomHost(
      { code: "PR555", config: DEFAULT_CONFIG },
      {
        timers: clock.timers,
        loadPack: loadPackSpy,
        send: () => {},
        generateSeed: () => "PRIV5555",
        onDelete,
      },
    );

    await host.handleRawMessage("c1", JSON.stringify({ type: "join", name: "Host" }));
    await host.handleRawMessage("c2", JSON.stringify({ type: "join", name: "Guest" }));
    await host.handleRawMessage("c1", JSON.stringify({ type: "uploadPack", pack: decoded.pack }));

    expect(host.getState().config.isCustomPack).toBe(true);
    expect(host.getState().config.packSlug).toBe("crew-picks");

    await host.handleRawMessage("c1", JSON.stringify({ type: "start" }));
    // RoomHost must sample from state.customPack without touching curated loadPack.
    expect(loadPackSpy).not.toHaveBeenCalled();
    expect(host.getState().phase).toBe("countdown");

    let now = ROOM_COUNTDOWN_MS;
    clock.advanceTo(now);
    for (let turn = 0; turn < 10; turn += 1) {
      if (host.getState().phase === "collecting") {
        await host.handleRawMessage(
          "c1",
          JSON.stringify({ type: "action", turn, action: { type: "place", bucket: turn < 5 ? "keep" : "cut" } }),
        );
      }
      if (host.getState().phase === "collecting") {
        await host.handleRawMessage(
          "c2",
          JSON.stringify({ type: "action", turn, action: { type: "place", bucket: turn < 5 ? "cut" : "keep" } }),
        );
      }
      now += 3_000;
      clock.advanceTo(now);
    }

    expect(host.getState().phase).toBe("showdown");
    await host.handleRawMessage("c1", JSON.stringify({ type: "advance" }));
    expect(host.getState().phase).toBe("results");
    expect(host.getState().results?.packSlug).toBe("crew-picks");

    // Empty-room deletion removes room AND private customPack.
    host.handleDisconnect("c1");
    host.handleDisconnect("c2");
    now += EMPTY_ROOM_DELETE_MS;
    clock.advanceTo(now);
    expect(onDelete).toHaveBeenCalledWith("PR555");
    expect(host.getState().deleted).toBe(true);
    expect(host.getState().customPack).toBeNull();
  });
});
