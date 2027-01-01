import type { AuctionPlayerSummary, AuctionSummary } from "../engine/types.ts";

// >>> TYPES
export interface AuctionShareCardData {
  packTitle: string;
  bidding: "open" | "sealed";
  playerNames: [string, string];
  seed: string;
  shareUrl: string;
  summary: AuctionSummary;
}

// >>> PALETTE (SECTION 8)
const COLORS = {
  canvas: "#121214",
  surface: "#1D1D21",
  card: "#F4F1EA",
  cardInk: "#151515",
  muted: "#A1A1AA",
  accent: "#FF6B1A",
  gold: "#F2B705",
  crimson: "#D7263D",
  emerald: "#14A66B",
} as const;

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

// >>> CANVAS HELPERS
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  const ellipsis = "...";
  let trimmed = text;
  while (
    trimmed.length > 0 &&
    ctx.measureText(trimmed + ellipsis).width > maxWidth
  ) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.length > 0 ? trimmed + ellipsis : ellipsis;
}

function drawRosterColumn(
  ctx: CanvasRenderingContext2D,
  playerName: string,
  player: AuctionPlayerSummary,
  accentColor: string,
  basis: AuctionSummary["basis"],
  x: number,
  y: number,
  width: number,
): void {
  ctx.fillStyle = accentColor;
  ctx.font = '800 32px "Bricolage Grotesque", sans-serif';
  ctx.fillText(truncateText(ctx, playerName, width), x, y);

  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(
    `SPENT $${player.totalSpend}  |  RATING ${player.deckRating}`,
    x,
    y + 34,
  );

  const rowHeight = 104;
  const rowGap = 16;
  const startY = y + 58;

  player.roster.forEach((entry, index) => {
    const rowY = startY + index * (rowHeight + rowGap);
    const isTrap = entry.item.sabotage === true;

    drawRoundedRect(ctx, x, rowY, width, rowHeight, 14);
    ctx.fillStyle = COLORS.card;
    ctx.fill();

    drawRoundedRect(ctx, x, rowY, 10, rowHeight, 4);
    ctx.fillStyle = isTrap ? COLORS.crimson : accentColor;
    ctx.fill();

    const priceWidth = 84;
    const maxNameWidth = width - 48 - priceWidth;
    ctx.fillStyle = COLORS.cardInk;
    ctx.font = '700 25px "Instrument Sans", sans-serif';
    ctx.fillText(
      truncateText(ctx, entry.item.name, maxNameWidth),
      x + 24,
      rowY + 42,
    );

    const subText = isTrap
      ? "TRAP"
      : entry.autoFill
        ? "AUTO-FILL"
        : entry.item.subtitle !== undefined
          ? entry.item.subtitle
          : "WON";
    ctx.fillStyle = isTrap ? COLORS.crimson : "#52525B";
    ctx.font =
      isTrap || entry.autoFill
        ? '700 17px "JetBrains Mono", monospace'
        : '500 17px "Instrument Sans", sans-serif';
    ctx.fillText(truncateText(ctx, subText, maxNameWidth), x + 24, rowY + 74);

    drawRoundedRect(ctx, x + width - priceWidth - 14, rowY + 26, priceWidth, 52, 10);
    ctx.fillStyle = COLORS.canvas;
    ctx.fill();

    ctx.fillStyle = COLORS.gold;
    ctx.font = '700 24px "JetBrains Mono", monospace';
    const priceLabel = `$${entry.price}`;
    const priceTextWidth = ctx.measureText(priceLabel).width;
    ctx.fillText(
      priceLabel,
      x + width - priceWidth - 14 + (priceWidth - priceTextWidth) / 2,
      rowY + 60,
    );
  });

  if (player.biggestSteal !== null) {
    const stealY = startY + 5 * (rowHeight + rowGap) + 22;
    const stealTag = basis === "taste" ? "STEAL (OPINION)" : "BIGGEST STEAL";
    ctx.fillStyle = COLORS.emerald;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.fillText(
      truncateText(
        ctx,
        `${stealTag}: ${player.biggestSteal.itemName} ($${player.biggestSteal.price})`,
        width,
      ),
      x,
      stealY,
    );
  }
}

// >>> CANVAS 2D RENDERER
export async function renderAuctionShareCardToCanvas(
  canvas: HTMLCanvasElement,
  data: AuctionShareCardData,
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready !== undefined) {
    try {
      await document.fonts.ready;
    } catch {
      // Fall back to already loaded fonts.
    }
  }

  const width = 1080;
  const height = 1350;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (ctx === null) {
    throw new Error("Could not acquire Canvas 2D context");
  }

  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, width, 16);

  drawRoundedRect(ctx, 56, 56, width - 112, 232, 24);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(
    `BLIND DECK  |  $20 AUCTION (${data.bidding.toUpperCase()})`,
    96,
    114,
  );

  ctx.fillStyle = COLORS.card;
  ctx.font = '800 58px "Bricolage Grotesque", sans-serif';
  ctx.fillText(truncateText(ctx, data.packTitle, width - 192), 96, 186);

  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(`SEED ${data.seed}`, 96, 242);

  if (data.summary.basis === "taste") {
    const label = "TASTE PACK  |  OPINION, NOT FACT";
    ctx.fillStyle = COLORS.accent;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    const labelWidth = ctx.measureText(label).width;
    ctx.fillText(label, width - 96 - labelWidth, 242);
  }

  const colGap = 32;
  const colWidth = Math.floor((width - 112 - colGap) / 2);
  const colY = 368;

  drawRosterColumn(
    ctx,
    data.playerNames[0],
    data.summary.players[0],
    COLORS.emerald,
    data.summary.basis,
    56,
    colY,
    colWidth,
  );
  drawRosterColumn(
    ctx,
    data.playerNames[1],
    data.summary.players[1],
    COLORS.accent,
    data.summary.basis,
    56 + colWidth + colGap,
    colY,
    colWidth,
  );

  drawRoundedRect(ctx, 56, 1146, width - 112, 148, 20);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.card;
  ctx.font = '700 28px "Bricolage Grotesque", sans-serif';
  ctx.fillText("Play this exact auction seed with your friends", 96, 1204);

  ctx.fillStyle = COLORS.gold;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(truncateText(ctx, data.shareUrl, width - 192), 96, 1252);
}
