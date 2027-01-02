import { describe, expect, it } from "vitest";
import { twoBucketEngine } from "../../engine/twoBucket.ts";
import { auctionEngine } from "../../engine/auction.ts";
import type { EntityItem } from "../../schemas/pack.ts";
import {
  isSpoilerTag,
  sanitizePlayCard,
  sanitizeTags,
} from "../sanitizePlayCard.ts";

// >>> SANITIZER TESTS
describe("sanitizePlayCard", () => {
  it("strips all judgment and spoiler tags while keeping up to 2 neutral factual tags", () => {
    const blocked = [
      "trap",
      "CURSED",
      "bad",
      "good",
      "Legend",
      "GOAT",
      "meme",
      "joke",
      "disaster",
      "trash",
      "fraud",
      "op",
      "overpowered",
      "weak",
      "useless",
      "liability",
      "safe",
      "risk",
      "best",
      "worst",
      "tier 1",
      "tier 5",
      "s-tier",
      "f-tier",
      "dud",
      "bait",
      "comedy",
      "sabotage",
      "chaotic",
    ];
    for (const tag of blocked) {
      expect(isSpoilerTag(tag)).toBe(true);
    }

    expect(
      sanitizeTags(["trap", "Keeper", "legend", "Captain", "Action"]),
    ).toEqual(["Keeper", "Captain"]);
    expect(sanitizeTags(["cursed", "comedy", "bad"])).toEqual([]);
  });

  it("strips hidden fields from active-play card objects", () => {
    const raw = {
      id: "vip-pass",
      name: "VIP Stadium Pass",
      subtitle: "Front-row dugout access",
      tags: ["trap", "Matchday", "comedy"],
      isTrap: true,
      sabotage: true,
      catch: "Seat is directly behind a concrete pillar",
      revealNote: "Zero view of the pitch",
      trapReason: "Obstructed seat",
      qualityTier: 1,
      powerScore: 1,
      verdictTier: "cursed",
      tier: 1,
    };

    const clean = sanitizePlayCard(raw) as Record<string, unknown>;
    expect(clean["id"]).toBe("vip-pass");
    expect(clean["name"]).toBe("VIP Stadium Pass");
    expect(clean["subtitle"]).toBe("Front-row dugout access");
    expect(clean["tags"]).toEqual(["Matchday"]);
    expect(clean["isTrap"]).toBeUndefined();
    expect(clean["sabotage"]).toBeUndefined();
    expect(clean["catch"]).toBeUndefined();
    expect(clean["revealNote"]).toBeUndefined();
    expect(clean["trapReason"]).toBeUndefined();
    expect(clean["qualityTier"]).toBeUndefined();
    expect(clean["powerScore"]).toBeUndefined();
    expect(clean["verdictTier"]).toBeUndefined();
    expect(clean["tier"]).toBeUndefined();
  });

  it("redacts trap metadata and spoiler tags during active play and reveals catch at game end", () => {
    const deck: EntityItem[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `item-${idx + 1}`,
      name: `Item ${idx + 1}`,
      subtitle: "Appealing normal description",
      tier: (((idx % 5) + 1) as 1 | 2 | 3 | 4 | 5),
      tags: idx === 0 ? ["trap", "Keeper", "comedy"] : ["Captain"],
      ...(idx === 0
        ? {
            sabotage: true,
            catch: "Hidden twist revealed only at the end",
            revealNote: "Endgame note",
          }
        : {}),
    }));

    let state = twoBucketEngine.init(deck, {
      mode: "keep_cut",
      capacity: 5,
      keepLabel: "KEEP",
      cutLabel: "CUT",
      keepCode: "K",
      cutCode: "X",
      forcedKeepBanner: "Keep full",
      forcedCutBanner: "Cut full",
      keepHeading: "Kept",
      cutHeading: "Cut",
      basis: "taste",
    });
    const activeView = twoBucketEngine.view(state, "solo");
    const activeItem = activeView.currentItem as unknown as Record<string, unknown>;
    expect(activeItem["tags"]).toEqual(["Keeper"]);
    expect(activeItem["sabotage"]).toBeUndefined();
    expect(activeItem["catch"]).toBeUndefined();
    expect(activeItem["revealNote"]).toBeUndefined();
    expect(activeItem["tier"]).toBeUndefined();

    // Complete the round to check reveal.
    for (let i = 0; i < 10; i += 1) {
      const bucket = i < 5 ? "keep" : "cut";
      const next = twoBucketEngine.reduce(state, { type: "place", bucket });
      expect(next.ok).toBe(true);
      if (next.ok) state = next.state;
    }

    const finalView = twoBucketEngine.view(state, "solo");
    const revealed = finalView.summary?.kept.find((item) => item.id === "item-1");
    expect(revealed?.sabotage).toBe(true);
    expect(revealed?.catch).toBe("Hidden twist revealed only at the end");
    expect(revealed?.revealNote).toBe("Endgame note");

    const auctionState = auctionEngine.init(deck, {
      budget: 20,
      rosterSize: 5,
      bidding: "open",
      playerIds: ["p1", "p2"],
      basis: "taste",
    });
    const auctionItem = auctionEngine.view(auctionState, "p1")
      .currentItem as unknown as Record<string, unknown>;
    expect(auctionItem["tags"]).toEqual(["Keeper"]);
    expect(auctionItem["sabotage"]).toBeUndefined();
    expect(auctionItem["catch"]).toBeUndefined();
  });
});
