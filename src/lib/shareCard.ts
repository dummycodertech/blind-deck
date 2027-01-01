import type { TwoBucketRevealedItem, TwoBucketSummary } from "../engine/types.ts";

// >>> TYPES
export interface ShareCardData {
  packTitle: string;
  packBasis: "taste" | "objective";
  seed: string;
  shareUrl: string;
  summary: TwoBucketSummary;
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
export function formatShareText(data: ShareCardData): string {
  const sequenceLine = data.summary.sequence.join(" ");
  const keptNames = data.summary.kept.map((item) => item.name).join(", ");
  const missedNames = data.summary.cut.map((item) => item.name).join(", ");

  const lines = [
    `Keep 5 / Cut 5: ${data.packTitle}`,
    `Sequence: ${sequenceLine}`,
    `Kept: ${keptNames}`,
    `Missed: ${missedNames}`,
    `Seed: ${data.seed}`,
    data.shareUrl,
  ];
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

function drawBucketColumn(
  ctx: CanvasRenderingContext2D,
  items: readonly TwoBucketRevealedItem[],
  heading: string,
  accentColor: string,
  x: number,
  y: number,
  width: number,
): void {
  ctx.fillStyle = accentColor;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(heading.toUpperCase(), x, y);

  const rowHeight = 96;
  const rowGap = 16;
  const startY = y + 24;

  items.forEach((item, index) => {
    const rowY = startY + index * (rowHeight + rowGap);
    const isTrap = item.sabotage === true;

    drawRoundedRect(ctx, x, rowY, width, rowHeight, 14);
    ctx.fillStyle = COLORS.card;
    ctx.fill();

    // Side status stripe
    drawRoundedRect(ctx, x, rowY, 10, rowHeight, 4);
    ctx.fillStyle = isTrap ? COLORS.crimson : accentColor;
    ctx.fill();

    ctx.fillStyle = COLORS.cardInk;
    ctx.font = '700 26px "Instrument Sans", sans-serif';
    const maxNameWidth = width - 48;
    ctx.fillText(
      truncateText(ctx, item.name, maxNameWidth),
      x + 26,
      rowY + 42,
    );

    const tagText = isTrap
      ? "TRAP"
      : item.subtitle !== undefined
        ? item.subtitle
        : "PICK";
    ctx.fillStyle = isTrap ? COLORS.crimson : "#52525B";
    ctx.font = isTrap
      ? '700 18px "JetBrains Mono", monospace'
      : '500 18px "Instrument Sans", sans-serif';
    ctx.fillText(truncateText(ctx, tagText, maxNameWidth), x + 26, rowY + 72);
  });
}

// >>> CANVAS 2D RENDERER
export async function renderShareCardToCanvas(
  canvas: HTMLCanvasElement,
  data: ShareCardData,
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

  // Background
  ctx.fillStyle = COLORS.canvas;
  ctx.fillRect(0, 0, width, height);

  // Top studio accent bar
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, width, 16);

  // Header panel
  drawRoundedRect(ctx, 56, 56, width - 112, 232, 24);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText("BLIND DECK  |  KEEP 5 / CUT 5", 96, 114);

  ctx.fillStyle = COLORS.card;
  ctx.font = '800 58px "Bricolage Grotesque", sans-serif';
  ctx.fillText(truncateText(ctx, data.packTitle, width - 192), 96, 186);

  ctx.fillStyle = COLORS.muted;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(`SEED ${data.seed}`, 96, 242);

  if (data.packBasis === "taste") {
    const label = "TASTE PACK  |  NO OBJECTIVE SCORE";
    ctx.fillStyle = COLORS.accent;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    const labelWidth = ctx.measureText(label).width;
    ctx.fillText(label, width - 96 - labelWidth, 242);
  }

  // Choice sequence chips
  const seqStartY = 336;
  ctx.fillStyle = COLORS.muted;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText("DECISION SEQUENCE", 56, seqStartY);

  const chipCount = data.summary.sequence.length;
  const chipGap = 12;
  const chipWidth = Math.floor(
    (width - 112 - chipGap * Math.max(0, chipCount - 1)) / Math.max(1, chipCount),
  );
  const chipY = seqStartY + 20;
  const chipHeight = 76;

  data.summary.sequence.forEach((code, index) => {
    const chipX = 56 + index * (chipWidth + chipGap);
    const isKeep = code === "K" || code === "D";
    drawRoundedRect(ctx, chipX, chipY, chipWidth, chipHeight, 12);
    ctx.fillStyle = isKeep ? COLORS.emerald : COLORS.crimson;
    ctx.fill();

    ctx.fillStyle = COLORS.card;
    ctx.font = '700 34px "JetBrains Mono", monospace';
    const textWidth = ctx.measureText(code).width;
    ctx.fillText(code, chipX + (chipWidth - textWidth) / 2, chipY + 50);
  });

  // Two columns: Kept and Missed
  const colGap = 32;
  const colWidth = Math.floor((width - 112 - colGap) / 2);
  const colY = 508;

  drawBucketColumn(
    ctx,
    data.summary.kept,
    "Kept (5)",
    COLORS.emerald,
    56,
    colY,
    colWidth,
  );
  drawBucketColumn(
    ctx,
    data.summary.cut,
    "Missed (5)",
    COLORS.crimson,
    56 + colWidth + colGap,
    colY,
    colWidth,
  );

  // Footer
  drawRoundedRect(ctx, 56, 1146, width - 112, 148, 20);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.card;
  ctx.font = '700 28px "Bricolage Grotesque", sans-serif';
  ctx.fillText("Play this exact deck with your friends", 96, 1204);

  ctx.fillStyle = COLORS.gold;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(truncateText(ctx, data.shareUrl, width - 192), 96, 1252);
}

// >>> EXPORT HELPERS
export async function canvasToPngBlob(
  canvas: HTMLCanvasElement,
): Promise<Blob | null> {
  try {
    return await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), "image/png");
      } catch {
        resolve(null);
      }
    });
  } catch {
    return null;
  }
}

export function downloadPngBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1_000);
}
