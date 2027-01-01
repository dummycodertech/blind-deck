import { describe, expect, it } from "vitest";
import { formatAuctionShareText } from "../auctionShareCard.ts";

// >>> TESTS
describe("formatAuctionShareText", () => {
  it("formats rosters, prices, spend, biggest steal, opinion disclaimer, seed link, and zero emojis", () => {
    const text = formatAuctionShareText({
      packTitle: "IPL Legends",
      bidding: "open",
      playerNames: ["You", "AI"],
      seed: "AUC23456",
      shareUrl: "https://example.com/play/auction?pack=ipl-legends&v=2&seed=AUC23456",
      summary: {
        basis: "taste",
        bidding: "open",
        rosterSize: 5,
        awards: [],
        players: [
          {
            playerId: "you",
            totalSpend: 18,
            remainingBudget: 2,
            deckRating: 19,
            roster: [
              {
                item: { id: "vk", name: "Virat Kohli", tier: 5, tags: [] },
                itemIndex: 0,
                autoFill: false,
                price: 5,
                effectiveTier: 5,
                steal: 0,
              },
            ],
            biggestSteal: {
              itemId: "vk",
              itemName: "Virat Kohli",
              effectiveTier: 5,
              price: 5,
              steal: 0,
              itemIndex: 0,
            },
          },
          {
            playerId: "ai",
            totalSpend: 15,
            remainingBudget: 5,
            deckRating: 16,
            roster: [
              {
                item: { id: "msd", name: "MS Dhoni", tier: 5, tags: [] },
                itemIndex: 1,
                autoFill: false,
                price: 4,
                effectiveTier: 5,
                steal: 1,
              },
            ],
            biggestSteal: {
              itemId: "msd",
              itemName: "MS Dhoni",
              effectiveTier: 5,
              price: 4,
              steal: 1,
              itemIndex: 1,
            },
          },
        ],
      },
    });

    expect(text).toContain("Blind $20 Auction (open): IPL Legends");
    expect(text).toContain("Virat Kohli ($5)");
    expect(text).toContain("MS Dhoni ($4)");
    expect(text).toContain("deck's opinion, not fact");
    expect(text).toContain("Seed: AUC23456");
    expect(/\p{Extended_Pictographic}/u.test(text)).toBe(false);
  });
});
