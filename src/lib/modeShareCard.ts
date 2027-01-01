// >>> TYPES
export interface ModeShareSection {
  heading: string;
  accent: "emerald" | "crimson" | "gold" | "accent";
  lines: string[];
}

export interface ModeShareCardData {
  modeLabel: string;
  packTitle: string;
  basis: "taste" | "objective";
  seed: string;
  shareUrl: string;
  headline: string;
  note?: string;
  sections: ModeShareSection[];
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
export function formatModeShareText(data: ModeShareCardData): string {
  const lines: string[] = [
    `${data.modeLabel}: ${data.packTitle}`,
    data.headline,
  ];
  for (const section of data.sections) {
    lines.push(`${section.heading}: ${section.lines.join(", ")}`);
  }
  if (data.note !== undefined && data.note.length > 0) {
    lines.push(data.note);
  }
  if (data.basis === "taste") {
    lines.push("Taste pack: ratings and rankings are the deck's opinion, not fact.");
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
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "...";
  let trimmed = text;
  while (trimmed.length > 0 && ctx.measureText(trimmed + ellipsis).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed.length > 0 ? trimmed + ellipsis : ellipsis;
}

// >>> CANVAS 2D RENDERER
export async function renderModeShareCardToCanvas(
  canvas: HTMLCanvasElement,
  data: ModeShareCardData,
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready !== undefined) {
    try {
      await document.fonts.ready;
    } catch {
      // Fall back to loaded fonts.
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

  drawRoundedRect(ctx, 56, 56, width - 112, 240, 24);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.gold;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillText(`BLIND DECK  |  ${data.modeLabel.toUpperCase()}`, 96, 114);

  ctx.fillStyle = COLORS.card;
  ctx.font = '800 54px "Bricolage Grotesque", sans-serif';
  ctx.fillText(truncateText(ctx, data.packTitle, width - 192), 96, 184);

  ctx.fillStyle = COLORS.emerald;
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(truncateText(ctx, data.headline, width - 192), 96, 238);

  const label = data.basis === "taste" ? "TASTE PACK | OPINION" : "OBJECTIVE PACK";
  ctx.fillStyle = COLORS.accent;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  const labelW = ctx.measureText(label).width;
  ctx.fillText(label, width - 96 - labelW, 114);

  const areaTop = 332;
  const areaBottom = 1110;
  const sectionCount = Math.max(1, data.sections.length);
  const gap = 16;
  const boxHeight = Math.floor((areaBottom - areaTop - gap * (sectionCount - 1)) / sectionCount);

  data.sections.forEach((section, idx) => {
    const y = areaTop + idx * (boxHeight + gap);
    const accent = COLORS[section.accent];

    drawRoundedRect(ctx, 56, y, width - 112, boxHeight, 16);
    ctx.fillStyle = COLORS.surface;
    ctx.fill();

    drawRoundedRect(ctx, 56, y, 12, boxHeight, 4);
    ctx.fillStyle = accent;
    ctx.fill();

    ctx.fillStyle = accent;
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(truncateText(ctx, section.heading.toUpperCase(), width - 160), 92, y + 38);

    ctx.fillStyle = COLORS.card;
    const bodyText = section.lines.join("  |  ") || "None";
    ctx.font = sectionCount > 6 ? '600 20px "Instrument Sans", sans-serif' : '600 24px "Instrument Sans", sans-serif';
    ctx.fillText(truncateText(ctx, bodyText, width - 168), 92, y + Math.min(boxHeight - 20, 78));
  });

  drawRoundedRect(ctx, 56, 1146, width - 112, 148, 20);
  ctx.fillStyle = COLORS.surface;
  ctx.fill();

  ctx.fillStyle = COLORS.card;
  ctx.font = '700 26px "Bricolage Grotesque", sans-serif';
  ctx.fillText(
    truncateText(
      ctx,
      data.note ?? `Seed ${data.seed} — Play this exact deck`,
      width - 192,
    ),
    96,
    1204,
  );

  ctx.fillStyle = COLORS.gold;
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(truncateText(ctx, data.shareUrl, width - 192), 96, 1252);
}
