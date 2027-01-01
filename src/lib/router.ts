import { RoomCodeSchema } from "../protocol/messages.ts";
import { getModeBySlug } from "./modes.ts";
import {
  parseAuctionUrl,
  parseKeepCutUrl,
  parseModeUrl,
  type AuctionUrlParams,
  type KeepCutUrlParams,
  type ModeUrlParams,
} from "./seed.ts";

// >>> ROUTE TYPES
export type Phase4RouteMode =
  | "attack_defend"
  | "top_5"
  | "top_10"
  | "tier_list_classic"
  | "tier_list_capped"
  | "briefcase"
  | "budget";

export type AppRoute =
  | { name: "home" }
  | { name: "keep_cut"; params: KeepCutUrlParams }
  | { name: "auction"; params: AuctionUrlParams }
  | { name: "mode"; mode: Phase4RouteMode; params: ModeUrlParams }
  | { name: "room"; code: string }
  | { name: "daily" }
  | { name: "pass_and_play" }
  | { name: "create" }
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
  if (normalized.startsWith("/play/")) {
    const slug = normalized.slice("/play/".length);
    const modeDef = getModeBySlug(slug);
    if (
      modeDef !== null &&
      modeDef.key !== "keep_cut" &&
      modeDef.key !== "auction"
    ) {
      return {
        name: "mode",
        mode: modeDef.key,
        params: parseModeUrl(search),
      };
    }
  }
  if (normalized === "/daily") {
    return { name: "daily" };
  }
  if (normalized === "/pass-and-play") {
    return { name: "pass_and_play" };
  }
  if (normalized === "/create") {
    return { name: "create" };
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
