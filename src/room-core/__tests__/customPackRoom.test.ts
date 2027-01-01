import { describe, expect, it } from "vitest";
import type { EntityPoolPack, SlotBlueprintPack } from "../../schemas/pack.ts";
import { createRoomState, roomReduce } from "../roomCore.ts";
import { EMPTY_ROOM_DELETE_MS, ROOM_COUNTDOWN_MS } from "../types.ts";

// >>> FIXTURES
const entityPack: EntityPoolPack = {
  schema: 1,
  id: "priv-ent",
  slug: "priv-ent",
  version: 1,
  title: "Private Entities",
  description: "Only keep/cut.",
  basis: "taste",
  source: "private_custom",
  modeType: "entity_pool",
  compatibleModes: ["keep_cut"],
  items: Array.from({ length: 10 }, (_, idx) => ({
    id: `pe-${idx}`,
    name: `Item ${idx}`,
    tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
    tags: [],
  })),
};

const blueprintPack: SlotBlueprintPack = {
  schema: 1,
  id: "priv-bp",
  slug: "priv-bp",
  version: 1,
  title: "Private BP",
  description: "Budget only.",
  basis: "taste",
  source: "private_custom",
  modeType: "slot_blueprint",
  compatibleModes: ["budget"],
  defaultBudget: 12,
  slots: [0, 1, 2, 3].map((s) => ({
    id: `s-${s}`,
    label: `Slot ${s}`,
    options: [1, 2, 3, 4, 5, 3].map((c, idx) => ({
      id: `s${s}-o${idx}`,
      name: `Opt ${idx}`,
      cost: c as 1 | 2 | 3 | 4 | 5,
    })),
  })),
};

// >>> TESTS
describe("RoomCore uploadPack", () => {
  it("enforces host-only and lobby-only guards, switches incompatible modes, and clears on delete/curated switch", () => {
    let now = 1_000;
    let state = createRoomState({
      code: "CP123",
      now,
      config: {
        mode: "keep_cut",
        packSlug: "ipl-legends",
        packTitle: "IPL Legends",
        packVersion: 2,
        packBasis: "taste",
        turnTimerSec: 20,
      },
    });
    state = roomReduce(state, { type: "join", playerId: "p1", connectionId: "c1", name: "Host", newRejoinToken: "tok-1" }, now).state;
    state = roomReduce(state, { type: "join", playerId: "p2", connectionId: "c2", name: "Guest", newRejoinToken: "tok-2" }, now).state;

    // Guest cannot upload.
    const guestAttempt = roomReduce(state, { type: "uploadPack", playerId: "p2", pack: entityPack }, now);
    expect(guestAttempt.outbox[0]).toMatchObject({ type: "error", code: "NOT_HOST" });

    // Host uploads blueprint pack while room is in keep_cut -> switches mode to budget and sets budgetLimit=12.
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: blueprintPack }, now).state;
    expect(state.customPack?.slug).toBe("priv-bp");
    expect(state.config.isCustomPack).toBe(true);
    expect(state.config.mode).toBe("budget");
    expect(state.config.budgetLimit).toBe(12);

    // Switching between briefcase-only and budget-only blueprints updates mode cleanly.
    const caseOnlyBp: SlotBlueprintPack = { ...blueprintPack, compatibleModes: ["briefcase"] };
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: caseOnlyBp }, now).state;
    expect(state.config.mode).toBe("briefcase");
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: blueprintPack }, now).state;
    expect(state.config.mode).toBe("budget");

    // Uploading entity pack with non-keep_cut mode picks first compatible mode.
    const aucOnlyPack: EntityPoolPack = { ...entityPack, compatibleModes: ["auction"] };
    const topOnlyPack: EntityPoolPack = { ...entityPack, compatibleModes: ["blind_top"] };
    const tierOnlyPack: EntityPoolPack = { ...entityPack, compatibleModes: ["blind_tier"] };
    const atkOnlyPack: EntityPoolPack = { ...entityPack, compatibleModes: ["attack_defend"] };
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: aucOnlyPack }, now).state;
    expect(state.config.mode).toBe("auction");
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: topOnlyPack }, now).state;
    expect(state.config.mode).toBe("top_5");
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: tierOnlyPack }, now).state;
    expect(state.config.mode).toBe("tier_list_classic");
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: atkOnlyPack }, now).state;
    expect(state.config.mode).toBe("attack_defend");

    // Host uploads entity pack supporting only keep_cut -> switches mode back to keep_cut.
    state = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: entityPack }, now).state;
    expect(state.customPack?.slug).toBe("priv-ent");
    expect(state.config.mode).toBe("keep_cut");

    // Switching back to curated slug clears customPack.
    const curated = roomReduce(
      state,
      { type: "configure", playerId: "p1", packSlug: "ipl-legends", packTitle: "IPL Legends", packVersion: 2, packBasis: "taste" },
      now,
    ).state;
    expect(curated.customPack).toBeNull();
    expect(curated.config.isCustomPack).toBe(false);

    // Upload blocked outside lobby.
    state = roomReduce(
      state,
      { type: "start", playerId: "p1", seed: "S1", deck: entityPack.items },
      now,
    ).state;
    const midGameUpload = roomReduce(state, { type: "uploadPack", playerId: "p1", pack: blueprintPack }, now);
    expect(midGameUpload.outbox[0]).toMatchObject({ type: "error", code: "WRONG_PHASE" });

    // Deleting empty room wipes customPack.
    now += ROOM_COUNTDOWN_MS;
    state = roomReduce(state, { type: "disconnect", playerId: "p1", connectionId: "c1" }, now).state;
    state = roomReduce(state, { type: "disconnect", playerId: "p2", connectionId: "c2" }, now).state;
    now += EMPTY_ROOM_DELETE_MS;
    const deleted = roomReduce(state, { type: "alarm" }, now);
    expect(deleted.state.deleted).toBe(true);
    expect(deleted.state.customPack).toBeNull();
  });
});
