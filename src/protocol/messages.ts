import { z } from "zod";
import type { RoomView } from "../room-core/types.ts";
import { IdentifierSchema } from "../schemas/pack.ts";

// >>> PROTOCOL CONSTANTS
export const MAX_MESSAGE_BYTES = 65_536;
export const MAX_MESSAGES_PER_SECOND = 10;
export const ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 5;

const ROOM_CODE_PATTERN = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/;

export const RoomCodeSchema = z
  .string()
  .regex(ROOM_CODE_PATTERN, "Room code must be 5 valid uppercase symbols");

export const TurnTimerSecSchema = z
  .union([z.literal(10), z.literal(20), z.literal(30), z.null()]);

export const TwoBucketActionSchema = z.object({
  type: z.literal("place"),
  bucket: z.enum(["keep", "cut"]),
});

export const AuctionClientActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bid"), amount: z.number().int().min(1).max(20) }),
  z.object({ type: z.literal("fold") }),
  z.object({ type: z.literal("sealedBid"), amount: z.number().int().min(0).max(20) }),
  z.object({ type: z.literal("claimAutoFill") }),
]);

export const Phase4ClientActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("placeSlot"), slotId: z.string().min(1).max(16) }),
  z.object({ type: z.literal("openCase"), caseIndex: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal("lockCase") }),
  z.object({ type: z.literal("swapCase"), caseIndex: z.number().int().min(0).max(5) }),
  z.object({ type: z.literal("buyOption"), optionId: IdentifierSchema }),
]);

export const RoomActionPayloadSchema = z.union([
  TwoBucketActionSchema,
  AuctionClientActionSchema,
  Phase4ClientActionSchema,
]);

// >>> CLIENT MESSAGES
export const JoinMessageSchema = z
  .object({
    type: z.literal("join"),
    name: z.string().trim().min(1).max(16).optional(),
    rejoinToken: z.string().min(8).max(128).optional(),
  })
  .superRefine((msg, ctx) => {
    if (msg.name === undefined && msg.rejoinToken === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["name"],
        message: "Either name or rejoinToken is required to join",
      });
    }
  });

export const ReadyMessageSchema = z.object({
  type: z.literal("ready"),
  ready: z.boolean(),
});

export const ConfigureMessageSchema = z.object({
  type: z.literal("configure"),
  mode: z
    .enum([
      "keep_cut",
      "attack_defend",
      "auction",
      "top_5",
      "top_10",
      "tier_list_classic",
      "tier_list_capped",
      "briefcase",
      "budget",
    ])
    .optional(),
  packSlug: IdentifierSchema.optional(),
  turnTimerSec: TurnTimerSecSchema.optional(),
  bidding: z.enum(["open", "sealed"]).optional(),
  rosterSize: z.union([z.literal(4), z.literal(5)]).optional(),
  auctionSeatIds: z.tuple([z.string().min(1).max(64), z.string().min(1).max(64)]).nullable().optional(),
  tierDeckSize: z.union([z.literal(12), z.literal(15)]).optional(),
  budgetLimit: z.number().int().min(4).max(50).optional(),
});

export const UploadPackMessageSchema = z.object({
  type: z.literal("uploadPack"),
  pack: z.unknown(),
});

export const StartMessageSchema = z.object({
  type: z.literal("start"),
});

export const ActionMessageSchema = z.object({
  type: z.literal("action"),
  turn: z.number().int().min(0),
  action: RoomActionPayloadSchema,
});

export const AdvanceMessageSchema = z.object({
  type: z.literal("advance"),
});

export const VoteMessageSchema = z.object({
  type: z.literal("vote"),
  targetPlayerId: z.string().min(1).max(64),
});

export const RematchMessageSchema = z.object({
  type: z.literal("rematch"),
});

export const LeaveMessageSchema = z.object({
  type: z.literal("leave"),
});

export const ClientMessageSchema = z.discriminatedUnion("type", [
  JoinMessageSchema,
  ReadyMessageSchema,
  ConfigureMessageSchema,
  UploadPackMessageSchema,
  StartMessageSchema,
  ActionMessageSchema,
  AdvanceMessageSchema,
  VoteMessageSchema,
  RematchMessageSchema,
  LeaveMessageSchema,
]);

// >>> SERVER MESSAGES
export const WelcomeMessageSchema = z.object({
  type: z.literal("welcome"),
  playerId: z.string().min(1).max(64),
  rejoinToken: z.string().min(8).max(128),
});

export const SnapshotMessageSchema = z.object({
  type: z.literal("snapshot"),
  seq: z.number().int().min(0),
  view: z.object({
    code: RoomCodeSchema,
    phase: z.enum([
      "lobby",
      "countdown",
      "collecting",
      "reveal",
      "showdown",
      "voting",
      "results",
    ]),
    seq: z.number().int().min(0),
  }).passthrough(),
});

export const ErrorMessageSchema = z.object({
  type: z.literal("error"),
  code: z.string().min(1).max(64),
  message: z.string().min(1).max(240),
});

export const ServerMessageSchema = z.discriminatedUnion("type", [
  WelcomeMessageSchema,
  SnapshotMessageSchema,
  ErrorMessageSchema,
]);

// >>> INFERRED TYPES
export type ClientMessage = z.infer<typeof ClientMessageSchema>;
export type ServerMessage =
  | z.infer<typeof WelcomeMessageSchema>
  | { type: "snapshot"; seq: number; view: RoomView }
  | z.infer<typeof ErrorMessageSchema>;

export type ParseResult<T> =
  | { ok: true; message: T }
  | { ok: false; code: "PAYLOAD_TOO_LARGE" | "INVALID_JSON" | "INVALID_MESSAGE"; message: string };

// >>> PARSERS WITH 64 KB CAP
const utf8Encoder = new TextEncoder();

export function getUtf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).length;
}

export function parseClientMessage(raw: string): ParseResult<ClientMessage> {
  if (getUtf8ByteLength(raw) > MAX_MESSAGE_BYTES) {
    return {
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: `Message exceeds ${MAX_MESSAGE_BYTES} byte limit`,
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw) as unknown;
  } catch {
    return {
      ok: false,
      code: "INVALID_JSON",
      message: "Message must be valid JSON",
    };
  }

  const result = ClientMessageSchema.safeParse(parsedJson);
  if (!result.success) {
    const first = result.error.issues[0];
    return {
      ok: false,
      code: "INVALID_MESSAGE",
      message: first?.message ?? "Invalid client message",
    };
  }
  return { ok: true, message: result.data };
}

export function parseServerMessage(raw: string): ParseResult<ServerMessage> {
  if (getUtf8ByteLength(raw) > MAX_MESSAGE_BYTES) {
    return {
      ok: false,
      code: "PAYLOAD_TOO_LARGE",
      message: `Message exceeds ${MAX_MESSAGE_BYTES} byte limit`,
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw) as unknown;
  } catch {
    return {
      ok: false,
      code: "INVALID_JSON",
      message: "Message must be valid JSON",
    };
  }

  const result = ServerMessageSchema.safeParse(parsedJson);
  if (!result.success) {
    const first = result.error.issues[0];
    return {
      ok: false,
      code: "INVALID_MESSAGE",
      message: first?.message ?? "Invalid server message",
    };
  }

  if (result.data.type === "snapshot") {
    return {
      ok: true,
      message: {
        type: "snapshot",
        seq: result.data.seq,
        view: result.data.view as unknown as RoomView,
      },
    };
  }
  return { ok: true, message: result.data };
}

// >>> LAN-SAFE CODE AND TOKEN GENERATORS
export type FillRandomBytes = (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;

function defaultFillRandomBytes(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  return globalThis.crypto.getRandomValues(bytes);
}

export function generateRoomCode(
  fillBytes: FillRandomBytes = defaultFillRandomBytes,
): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  fillBytes(bytes);

  let out = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    const byte = bytes[i] ?? 0;
    out += ROOM_CODE_ALPHABET.charAt(byte & 31);
  }
  return out;
}

export function generateToken(
  byteLength = 16,
  fillBytes: FillRandomBytes = defaultFillRandomBytes,
): string {
  const bytes = new Uint8Array(byteLength);
  fillBytes(bytes);

  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return hex;
}
