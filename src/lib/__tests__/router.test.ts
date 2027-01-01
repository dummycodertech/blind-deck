import { describe, expect, it } from "vitest";
import { parseRoute } from "../router.ts";

// >>> ROUTER TESTS
describe("parseRoute", () => {
  it("maps root and empty pathname to home", () => {
    expect(parseRoute("/", "")).toEqual({ name: "home" });
    expect(parseRoute("", "")).toEqual({ name: "home" });
  });

  it("parses /play/keep-cut with query parameters and optional trailing slash", () => {
    expect(
      parseRoute("/play/keep-cut", "?pack=ipl-legends&v=1&seed=ABCD2345"),
    ).toEqual({
      name: "keep_cut",
      params: {
        pack: "ipl-legends",
        version: 1,
        seed: "ABCD2345",
      },
    });

    expect(parseRoute("/play/keep-cut/", "?pack=fast-food")).toEqual({
      name: "keep_cut",
      params: {
        pack: "fast-food",
        version: null,
        seed: null,
      },
    });
  });

  it("parses valid /room/:code routes uppercased and rejects invalid codes", () => {
    expect(parseRoute("/room/ab234", "")).toEqual({
      name: "room",
      code: "AB234",
    });
    expect(parseRoute("/room/00000", "")).toEqual({
      name: "not_found",
      pathname: "/room/00000",
    });
  });

  it("parses /daily, /pass-and-play, and /create routes", () => {
    expect(parseRoute("/daily", "")).toEqual({ name: "daily" });
    expect(parseRoute("/pass-and-play/", "")).toEqual({ name: "pass_and_play" });
    expect(parseRoute("/create", "")).toEqual({ name: "create" });
    expect(parseRoute("/create/", "")).toEqual({ name: "create" });
  });

  it("parses /play/auction with bidding and fast flags", () => {
    expect(
      parseRoute("/play/auction", "?pack=ipl-legends&v=2&seed=AUCTION1&bidding=sealed&fast=1"),
    ).toEqual({
      name: "auction",
      params: {
        pack: "ipl-legends",
        version: 2,
        seed: "AUCTION1",
        bidding: "sealed",
        fast: true,
      },
    });
  });

  it("parses all Phase 4 /play/:mode routes with size and budget query parameters", () => {
    expect(
      parseRoute("/play/attack-defend", "?pack=superheroes&v=1&seed=AD123456"),
    ).toEqual({
      name: "mode",
      mode: "attack_defend",
      params: { pack: "superheroes", version: 1, seed: "AD123456", size: null, budget: null },
    });

    expect(parseRoute("/play/top-5", "")).toEqual({
      name: "mode",
      mode: "top_5",
      params: { pack: null, version: null, seed: null, size: null, budget: null },
    });
    expect(parseRoute("/play/top-10", "")).toEqual({
      name: "mode",
      mode: "top_10",
      params: { pack: null, version: null, seed: null, size: null, budget: null },
    });
    expect(parseRoute("/play/tier-list-classic", "?size=15")).toEqual({
      name: "mode",
      mode: "tier_list_classic",
      params: { pack: null, version: null, seed: null, size: 15, budget: null },
    });
    expect(parseRoute("/play/tier-list-capped", "?size=12")).toEqual({
      name: "mode",
      mode: "tier_list_capped",
      params: { pack: null, version: null, seed: null, size: 12, budget: null },
    });
    expect(parseRoute("/play/briefcase", "")).toEqual({
      name: "mode",
      mode: "briefcase",
      params: { pack: null, version: null, seed: null, size: null, budget: null },
    });
    expect(parseRoute("/play/budget", "?budget=12")).toEqual({
      name: "mode",
      mode: "budget",
      params: { pack: null, version: null, seed: null, size: null, budget: 12 },
    });
  });

  it("maps unknown paths to not_found", () => {
    expect(parseRoute("/play/unknown", "")).toEqual({
      name: "not_found",
      pathname: "/play/unknown",
    });
  });
});
