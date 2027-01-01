// >>> ROOM FEATURE FLAGS
export function getRoomServerUrl(): string | null {
  const raw = import.meta.env.VITE_ROOM_SERVER_URL;
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function isLocalRoomTransportRequested(search = ""): boolean {
  if (!import.meta.env.DEV) {
    return false;
  }
  if (import.meta.env.VITE_ROOM_TRANSPORT === "local") {
    return true;
  }
  const params = new URLSearchParams(search);
  return params.get("transport") === "local";
}

export function areRoomsEnabled(search = ""): boolean {
  return getRoomServerUrl() !== null || isLocalRoomTransportRequested(search);
}
