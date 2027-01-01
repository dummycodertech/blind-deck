import type { AuctionSummary } from "../engine/types.ts";

// >>> TYPES
export interface AuctionShareCardData {
  packTitle: string;
  bidding: "open" | "sealed";
  playerNames: [string, string];
  seed: string;
  shareUrl: string;
  summary: AuctionSummary;
}

// >>> PLAIN TEXT FORMATTER
export function formatAuctionShareText(data: AuctionShareCardData): string {
  const [p0, p1] = data.summary.players;
  const [n0, n1] = data.playerNames;

  const lines = [
    `Blind $20 Auction (${data.bidding}): ${data.packTitle}`,
    `${n0}: $${p0.totalSpend} spent | Deck Rating ${p0.deckRating} | ${p0.roster.map((e) => `${e.item.name} ($${e.price})`).join(", ")}`,
    `${n1}: $${p1.totalSpend} spent | Deck Rating ${p1.deckRating} | ${p1.roster.map((e) => `${e.item.name} ($${e.price})`).join(", ")}`,
  ];

  if (p0.biggestSteal !== null) {
    lines.push(`${n0} biggest steal: ${p0.biggestSteal.itemName} ($${p0.biggestSteal.price})`);
  }
  if (p1.biggestSteal !== null) {
    lines.push(`${n1} biggest steal: ${p1.biggestSteal.itemName} ($${p1.biggestSteal.price})`);
  }
  if (data.summary.basis === "taste") {
    lines.push("Ratings and steals are the deck's opinion, not fact.");
  }
  lines.push(`Seed: ${data.seed}`);
  lines.push(data.shareUrl);
  return lines.join("\n");
}
