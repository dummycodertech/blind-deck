import type { ClientMessage, ServerMessage } from "../protocol/messages.ts";

// >>> CONNECTION TYPES
export type RoomConnectionStatus =
  | "connecting"
  | "waking"
  | "connected"
  | "reconnecting"
  | "closed";

export interface RoomTransport {
  connect: () => void;
  send: (message: ClientMessage) => void;
  disconnect: () => void;
  onMessage: (handler: (message: ServerMessage) => void) => () => void;
  onStatus: (handler: (status: RoomConnectionStatus) => void) => () => void;
}

// >>> REJOIN TOKEN STORAGE (SESSION FOR LOCAL DEV, LOCAL FOR NETWORK)
export type TokenStorageKind = "local" | "session";

const TOKEN_KEY_PREFIX = "blind-deck:rejoin:v1:";

function getStorage(kind: TokenStorageKind): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function readRejoinToken(
  roomCode: string,
  kind: TokenStorageKind,
): string | null {
  const storage = getStorage(kind);
  if (storage === null) {
    return null;
  }
  try {
    return storage.getItem(`${TOKEN_KEY_PREFIX}${roomCode}`);
  } catch {
    return null;
  }
}

export function writeRejoinToken(
  roomCode: string,
  token: string,
  kind: TokenStorageKind,
): void {
  const storage = getStorage(kind);
  if (storage === null) {
    return;
  }
  try {
    storage.setItem(`${TOKEN_KEY_PREFIX}${roomCode}`, token);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function clearRejoinToken(
  roomCode: string,
  kind: TokenStorageKind,
): void {
  const storage = getStorage(kind);
  if (storage === null) {
    return;
  }
  try {
    storage.removeItem(`${TOKEN_KEY_PREFIX}${roomCode}`);
  } catch {
    // Ignore storage errors.
  }
}
