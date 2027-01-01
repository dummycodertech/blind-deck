import type { TwoBucketId, TwoBucketView } from "../engine/types.ts";
import { GameTopBar } from "./game/GameTopBar.tsx";
import { KeepCutDesk } from "./modes/KeepCutDesk.tsx";

// >>> TYPES
interface KeepCutGameProps {
  packTitle: string;
  packSlug?: string | undefined;
  modeLabel?: string | undefined;
  modeColor?: string | undefined;
  view: TwoBucketView;
  versionMismatch: boolean;
  requestedVersion: number | null;
  loadedVersion: number;
  lastActionError: string | null;
  onPlace: (bucket: TwoBucketId) => void;
  onHome: () => void;
}

// >>> COMPONENT
export function KeepCutGame({
  packTitle,
  packSlug,
  modeLabel = "Keep 5 / Cut 5",
  modeColor = "#22C55E",
  view,
  versionMismatch,
  requestedVersion,
  loadedVersion,
  lastActionError,
  onPlace,
  onHome,
}: KeepCutGameProps) {
  const displayIndex = Math.min(view.currentIndex + 1, view.totalItems);

  return (
    <div className="flex h-dvh max-h-dvh w-full flex-col overflow-hidden">
      <GameTopBar
        modeLabel={modeLabel}
        modeColor={modeColor}
        packTitle={packTitle}
        currentIndex={displayIndex}
        totalCount={view.totalItems}
        exitLabel="HUB"
        confirmExit
        onExit={onHome}
      />

      {versionMismatch && requestedVersion !== null && (
        <div
          role="status"
          className="shrink-0 border-b border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/12 px-3 py-1 text-center font-mono text-[10px] font-bold text-[var(--accent-gold)]"
        >
          Pack v{loadedVersion} loaded (link asked for v{requestedVersion}); deck may differ.
        </div>
      )}

      <KeepCutDesk
        packId={packSlug ?? packTitle}
        currentItem={view.currentItem}
        currentIndex={view.currentIndex}
        totalItems={view.totalItems}
        keptItems={view.kept}
        cutItems={view.cut}
        keepCount={view.keepCount}
        cutCount={view.cutCount}
        keepCapacity={view.keepCapacity}
        cutCapacity={view.cutCapacity}
        forcedBucket={view.forced?.bucket ?? null}
        forcedBanner={view.forced?.banner ?? null}
        onPlace={onPlace}
        errorMessage={lastActionError}
      />
    </div>
  );
}
