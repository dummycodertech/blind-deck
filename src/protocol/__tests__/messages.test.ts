import { describe, expect, it } from "vitest";
import {
  MAX_MESSAGE_BYTES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RoomCodeSchema,
  generateRoomCode,
  generateToken,
  getUtf8ByteLength,
  parseClientMessage,
  parseServerMessage,
} from "../messages.ts";

// >>> CLIENT MESSAGE TESTS
describe("parseClientMessage", () => {
  it("accepts every valid client discriminated union member", () => {
    const messages = [
      { type: "join", name: "  Alice  " },
      { type: "join", rejoinToken: "0123456789abcdef" },
      { type: "ready", ready: true },
      { type: "configure", mode: "keep_cut", packSlug: "ipl-legends", turnTimerSec: 20 },
      { type: "configure", mode: "auction", bidding: "sealed", rosterSize: 4, auctionSeatIds: ["p1", "p2"] },
      { type: "configure", mode: "tier_list_capped", tierDeckSize: 15 },
      { type: "configure", mode: "budget", budgetLimit: 15 },
      { type: "configure", turnTimerSec: null },
      { type: "uploadPack", pack: { schema: 1 } },
      { type: "start" },
      { type: "action", turn: 0, action: { type: "place", bucket: "keep" } },
      { type: "action", turn: 0, action: { type: "placeSlot", slotId: "S" } },
      { type: "action", turn: 0, action: { type: "openCase", caseIndex: 2 } },
      { type: "action", turn: 0, action: { type: "lockCase" } },
      { type: "action", turn: 0, action: { type: "swapCase", caseIndex: 5 } },
      { type: "action", turn: 0, action: { type: "buyOption", optionId: "opt-1" } },
      { type: "action", turn: 0, action: { type: "bid", amount: 5 } },
      { type: "action", turn: 0, action: { type: "fold" } },
      { type: "action", turn: 0, action: { type: "sealedBid", amount: 0 } },
      { type: "action", turn: 4, action: { type: "claimAutoFill" } },
      { type: "advance" },
      { type: "vote", targetPlayerId: "p2" },
      { type: "rematch" },
      { type: "leave" },
    ];

    for (const msg of messages) {
      const parsed = parseClientMessage(JSON.stringify(msg));
      expect(parsed.ok, JSON.stringify(msg)).toBe(true);
    }
  });

  it("rejects join without name or rejoinToken, invalid timer, invalid action, and bad JSON", () => {
    expect(parseClientMessage(JSON.stringify({ type: "join" })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "join", name: "   " })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "join", name: "A".repeat(17) })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "configure", turnTimerSec: 15 })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "action", turn: 0, action: { type: "openAndLock", caseIndex: 1 } })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "action", turn: 0, action: { type: "openCase", caseIndex: 6 } })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "action", turn: -1, action: { type: "place", bucket: "keep" } })).ok).toBe(false);
    expect(parseClientMessage(JSON.stringify({ type: "unknown" })).ok).toBe(false);

    const badJson = parseClientMessage("{not-json");
    expect(badJson.ok).toBe(false);
    if (!badJson.ok) expect(badJson.code).toBe("INVALID_JSON");
  });

  it("enforces the 64 KB UTF-8 payload byte limit", () => {
    const exactLimit = JSON.stringify({
      type: "uploadPack",
      pack: "a".repeat(MAX_MESSAGE_BYTES - 31),
    });
    expect(getUtf8ByteLength(exactLimit)).toBe(MAX_MESSAGE_BYTES);
    expect(parseClientMessage(exactLimit).ok).toBe(true);

    const oversized = JSON.stringify({
      type: "uploadPack",
      pack: "a".repeat(MAX_MESSAGE_BYTES),
    });
    const res = parseClientMessage(oversized);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe("PAYLOAD_TOO_LARGE");
  });
});

// >>> SERVER MESSAGE TESTS
describe("parseServerMessage", () => {
  it("accepts welcome, snapshot, and error messages and rejects oversized payloads", () => {
    expect(
      parseServerMessage(
        JSON.stringify({ type: "welcome", playerId: "p1", rejoinToken: "0123456789abcdef" }),
      ).ok,
    ).toBe(true);

    expect(
      parseServerMessage(
        JSON.stringify({
          type: "snapshot",
          seq: 1,
          view: { code: "AB234", phase: "lobby", seq: 1, participants: [] },
        }),
      ).ok,
    ).toBe(true);

    expect(
      parseServerMessage(
        JSON.stringify({ type: "error", code: "STALE_TURN", message: "Turn expired" }),
      ).ok,
    ).toBe(true);

    const big = JSON.stringify({ type: "error", code: "X", message: "x".repeat(MAX_MESSAGE_BYTES) });
    const bigRes = parseServerMessage(big);
    expect(bigRes.ok).toBe(false);
    if (!bigRes.ok) expect(bigRes.code).toBe("PAYLOAD_TOO_LARGE");
  });
});

// >>> ROOM CODE AND TOKEN HELPERS
describe("generateRoomCode and generateToken", () => {
  it("generates unbiased 5-char codes from the 32-symbol alphabet", () => {
    expect(ROOM_CODE_ALPHABET).toHaveLength(32);

    const deterministic = generateRoomCode((buf) => {
      buf[0] = 0;
      buf[1] = 31;
      buf[2] = 32; // wraps via & 31 -> 0
      buf[3] = 33; // wraps via & 31 -> 1
      buf[4] = 255; // wraps via & 31 -> 31
      return buf;
    });
    expect(deterministic).toBe("2Z23Z");
    expect(RoomCodeSchema.safeParse(deterministic).success).toBe(true);

    for (let i = 0; i < 100; i += 1) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      expect(RoomCodeSchema.safeParse(code).success).toBe(true);
    }
  });

  it("generates hex tokens using injected or global getRandomValues", () => {
    const fixed = generateToken(4, (buf) => {
      buf[0] = 0x0a;
      buf[1] = 0xff;
      buf[2] = 0x00;
      buf[3] = 0x1b;
      return buf;
    });
    expect(fixed).toBe("0aff001b");

    const random = generateToken(16);
    expect(random).toMatch(/^[0-9a-f]{32}$/);
  });
});
