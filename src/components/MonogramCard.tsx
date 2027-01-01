// >>> TYPES
interface MonogramCardProps {
  id: string;
  name: string;
  subtitle?: string | undefined;
  tags: readonly string[];
  compact?: boolean;
  highlight?: "none" | "keep" | "cut" | "trap";
}

// >>> DETERMINISTIC ACCENT PALETTE (NO PURPLE/INDIGO)
const ACCENT_BARS = ["#FF6B1A", "#F2B705", "#14A66B", "#D7263D"] as const;

function pickAccentColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return ACCENT_BARS[hash % ACCENT_BARS.length] ?? "#FF6B1A";
}

function getMonogram(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  if (words.length === 0) {
    return "?";
  }
  if (words.length === 1) {
    return (words[0] ?? "?").slice(0, 2).toUpperCase();
  }
  const first = words[0]?.[0] ?? "";
  const second = words[1]?.[0] ?? "";
  return `${first}${second}`.toUpperCase();
}

// >>> COMPONENT
export function MonogramCard({
  id,
  name,
  subtitle,
  tags,
  compact = false,
  highlight = "none",
}: MonogramCardProps) {
  const barColor =
    highlight === "trap" || highlight === "cut"
      ? "#D7263D"
      : highlight === "keep"
        ? "#14A66B"
        : pickAccentColor(id);

  const monogram = getMonogram(name);

  if (compact) {
    return (
      <div className="relative flex min-h-14 items-center gap-3 overflow-hidden rounded-xl bg-card px-3 py-2.5 text-card-ink shadow-md">
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1.5"
          style={{ backgroundColor: barColor }}
        />
        <span
          aria-hidden="true"
          className="ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-canvas font-display text-sm font-extrabold tracking-tight text-card"
        >
          {monogram}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-sm font-bold leading-tight text-card-ink">
            {name}
          </div>
          {subtitle !== undefined && (
            <div className="truncate text-xs leading-snug text-zinc-700">
              {subtitle}
            </div>
          )}
        </div>
        {highlight === "trap" && (
          <span className="shrink-0 rounded bg-crimson px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-card">
            TRAP
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border-2 border-zinc-300 bg-card p-5 text-card-ink shadow-2xl">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-2.5"
        style={{ backgroundColor: barColor }}
      />

      <div className="mt-2 flex items-start justify-between gap-3">
        <div
          aria-hidden="true"
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-canvas font-display text-3xl font-extrabold tracking-tight text-card shadow-inner"
        >
          {monogram}
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {tags.slice(0, 2).map((tag) => (
            <span
              key={tag}
              className="rounded-md bg-zinc-200 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-zinc-800"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="my-auto pt-3">
        <h2 className="font-display text-3xl font-extrabold leading-[1.08] tracking-tight text-card-ink">
          {name}
        </h2>
        {subtitle !== undefined && (
          <p className="mt-2 text-sm font-medium leading-snug text-zinc-700">
            {subtitle}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-zinc-300 pt-2.5">
        <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-zinc-600">
          Blind Pick
        </span>
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: barColor }}
        />
      </div>
    </div>
  );
}
