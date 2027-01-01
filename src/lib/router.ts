import { RoomCodeSchema } from "../protocol/messages.ts";
import {
  parseAuctionUrl,
  parseKeepCutUrl,
  type AuctionUrlParams,
  type KeepCutUrlParams,
} from "./seed.ts";

// >>> ROUTE TYPES
export type AppRoute =
  | { name: "home" }
  | { name: "keep_cut"; params: KeepCutUrlParams }
  | { name: "auction"; params: AuctionUrlParams }
  | { name: "room"; code: string }
  | { name: "daily" }
  | { name: "pass_and_play" }
  | { name: "not_found"; pathname: string };

// >>> ROUTE PARSING
function normalizePathname(pathname: string): string {
  if (pathname === "" || pathname === "/") {
    return "/";
  }
  return pathname.replace(/\/+$/, "");
}

export function parseRoute(pathname: string, search: string): AppRoute {
  const normalized = normalizePathname(pathname);
  if (normalized === "/") {
    return { name: "home" };
  }
  if (normalized === "/play/keep-cut") {
    return {
      name: "keep_cut",
      params: parseKeepCutUrl(search),
    };
  }
  if (normalized === "/play/auction") {
    return {
      name: "auction",
      params: parseAuctionUrl(search),
    };
  }
  if (normalized === "/daily") {
    return { name: "daily" };
  }
  if (normalized === "/pass-and-play") {
    return { name: "pass_and_play" };
  }
  if (normalized.startsWith("/room/")) {
    const rawCode = normalized.slice("/room/".length).toUpperCase();
    if (RoomCodeSchema.safeParse(rawCode).success) {
      return { name: "room", code: rawCode };
    }
  }
  return { name: "not_found", pathname: normalized };
}

// >>> HISTORY NAVIGATION
export function navigate(url: string, replace = false): void {
  if (typeof window === "undefined") {
    return;
  }
  if (replace) {
    window.history.replaceState(null, "", url);
  } else {
    window.history.pushState(null, "", url);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}
