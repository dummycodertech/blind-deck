import { MotionConfig } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { HomeView } from "./components/HomeView.tsx";
import { KeepCutGame } from "./components/KeepCutGame.tsx";
import { KeepCutResults } from "./components/KeepCutResults.tsx";
import { twoBucketEngine } from "./engine/twoBucket.ts";
import { areRoomsEnabled, getRoomServerUrl } from "./lib/roomConfig.ts";
import { navigate, parseRoute, type AppRoute } from "./lib/router.ts";
import { buildKeepCutUrl, generateSeed } from "./lib/seed.ts";
import {
  pingServerHealth,
  type ServerWarmupStatus,
} from "./lib/serverWarmup.ts";
import type { Pack } from "./schemas/pack.ts";
import { useGameStore } from "./store/gameStore.ts";
import { useRoomStore } from "./store/roomStore.ts";

// >>> LAZY ROUTE COMPONENTS
const AttackDefendSoloView = lazy(() =>
  import("./components/AttackDefendSoloView.tsx").then((m) => ({
    default: m.AttackDefendSoloView,
  })),
);
const AuctionSoloView = lazy(() =>
  import("./components/AuctionSoloView.tsx").then((m) => ({
    default: m.AuctionSoloView,
  })),
);
const BriefcaseSoloView = lazy(() =>
  import("./components/BriefcaseSoloView.tsx").then((m) => ({
    default: m.BriefcaseSoloView,
  })),
);
const BudgetSoloView = lazy(() =>
  import("./components/BudgetSoloView.tsx").then((m) => ({
    default: m.BudgetSoloView,
  })),
);
const CreatePackView = lazy(() =>
  import("./components/CreatePackView.tsx").then((m) => ({
    default: m.CreatePackView,
  })),
);
const CustomPackSoloRunner = lazy(() =>
  import("./components/CustomPackSoloRunner.tsx").then((m) => ({
    default: m.CustomPackSoloRunner,
  })),
);
const DailyDeckView = lazy(() =>
  import("./components/DailyDeckView.tsx").then((m) => ({
    default: m.DailyDeckView,
  })),
);
const PassAndPlayView = lazy(() =>
  import("./components/PassAndPlayView.tsx").then((m) => ({
    default: m.PassAndPlayView,
  })),
);
const PlacementSoloView = lazy(() =>
  import("./components/PlacementSoloView.tsx").then((m) => ({
    default: m.PlacementSoloView,
  })),
);
const RoomView = lazy(() =>
  import("./components/RoomView.tsx").then((m) => ({
    default: m.RoomView,
  })),
);

// >>> ROUTE HOOK
function readCurrentRoute(): AppRoute {
  return parseRoute(window.location.pathname, window.location.search);
}

// >>> COMPONENT
export function App() {
  const [route, setRoute] = useState<AppRoute>(() => readCurrentRoute());
  const [customSoloPack, setCustomSoloPack] = useState<Pack | null>(null);
  const [serverWakeStatus, setServerWakeStatus] =
    useState<ServerWarmupStatus>("idle");
  const lastHydratedKeyRef = useRef<string | null>(null);

  const packIndex = useGameStore((s) => s.packIndex);
  const indexLoading = useGameStore((s) => s.indexLoading);
  const indexError = useGameStore((s) => s.indexError);
  const activePack = useGameStore((s) => s.activePack);
  const activeSeed = useGameStore((s) => s.activeSeed);
  const requestedVersion = useGameStore((s) => s.requestedVersion);
  const versionMismatch = useGameStore((s) => s.versionMismatch);
  const gameState = useGameStore((s) => s.gameState);
  const gameLoading = useGameStore((s) => s.gameLoading);
  const gameError = useGameStore((s) => s.gameError);
  const lastActionError = useGameStore((s) => s.lastActionError);

  const fetchIndex = useGameStore((s) => s.fetchIndex);
  const startKeepCut = useGameStore((s) => s.startKeepCut);
  const placeCurrentItem = useGameStore((s) => s.placeCurrentItem);
  const clearGame = useGameStore((s) => s.clearGame);
  const creatingRoom = useRoomStore((s) => s.creating);
  const roomError = useRoomStore((s) => s.error);
  const createRoom = useRoomStore((s) => s.createRoom);

  const search = typeof window !== "undefined" ? window.location.search : "";
  const roomsEnabled = areRoomsEnabled(search);

  // Listen to browser navigation (pushState/replaceState/back/forward).
  useEffect(() => {
    function handlePopState() {
      setRoute(readCurrentRoute());
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Pre-warm sleeping free Render room server on page load without blocking solo play.
  useEffect(() => {
    const serverUrl = getRoomServerUrl();
    if (serverUrl === null) {
      return;
    }
    const controller = new AbortController();
    void pingServerHealth(serverUrl, {
      signal: controller.signal,
      onStatus: setServerWakeStatus,
    });
    return () => controller.abort();
  }, []);

  // Load pack index for home screen, rooms, daily deck, and pass-and-play.
  useEffect(() => {
    if (
      (route.name === "home" ||
        route.name === "room" ||
        route.name === "daily" ||
        route.name === "pass_and_play" ||
        route.name === "auction" ||
        route.name === "mode") &&
      packIndex.length === 0 &&
      !indexLoading
    ) {
      void fetchIndex();
    }
  }, [route.name, packIndex.length, indexLoading, fetchIndex]);

  // Hydrate Keep/Cut directly when navigating to /play/keep-cut?...
  useEffect(() => {
    if (route.name !== "keep_cut") {
      lastHydratedKeyRef.current = null;
      return;
    }

    const slug = route.params.pack;
    if (slug === null) {
      return;
    }

    const urlSeed = route.params.seed;
    const urlVersion = route.params.version;
    const routeKey = `${slug}|${urlVersion ?? ""}|${urlSeed ?? ""}`;

    if (lastHydratedKeyRef.current === routeKey) {
      return;
    }
    lastHydratedKeyRef.current = routeKey;

    const seedToUse = urlSeed ?? generateSeed();
    void startKeepCut(slug, {
      seed: seedToUse,
      requestedVersion: urlVersion,
    }).then((outcome) => {
      if (outcome.ok && outcome.version !== undefined && outcome.seed !== undefined) {
        if (urlSeed === null || urlVersion === null) {
          const canonical = buildKeepCutUrl(
            outcome.slug,
            outcome.version,
            outcome.seed,
          );
          lastHydratedKeyRef.current = `${outcome.slug}|${outcome.version}|${outcome.seed}`;
          navigate(canonical, true);
        }
      }
    });
  }, [route, startKeepCut]);

  function handleSelectPack(slug: string) {
    const newSeed = generateSeed();
    const entry = packIndex.find((item) => item.slug === slug);
    const version = entry?.version ?? 1;
    navigate(buildKeepCutUrl(slug, version, newSeed));
  }

  function handleGoHome() {
    setCustomSoloPack(null);
    clearGame();
    navigate("/");
  }

  function handlePlayAgain() {
    if (activePack === null) {
      return;
    }
    const newSeed = generateSeed();
    navigate(buildKeepCutUrl(activePack.slug, activePack.version, newSeed));
  }

  function handleReplaySameSeed() {
    if (activePack === null || activeSeed === null) {
      return;
    }
    void startKeepCut(activePack.slug, {
      seed: activeSeed,
      requestedVersion: activePack.version,
    });
  }

  function handleCreateRoom() {
    void createRoom(search).then((res) => {
      if (res.ok) {
        const suffix = search.length > 0 ? search : "";
        navigate(`/room/${res.code}${suffix}`);
      }
    });
  }

  function handleJoinRoom(code: string) {
    const suffix = search.length > 0 ? search : "";
    navigate(`/room/${code.toUpperCase()}${suffix}`);
  }

  // >>> RENDER SWITCH
  let content;
  if (route.name === "home") {
    content = (
      <HomeView
        packs={packIndex}
        loading={indexLoading}
        error={indexError}
        roomsEnabled={roomsEnabled}
        creatingRoom={creatingRoom}
        roomError={roomError}
        serverWakeStatus={serverWakeStatus}
        onRetry={() => void fetchIndex()}
        onSelectPack={handleSelectPack}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onOpenDaily={() => navigate("/daily")}
        onOpenPassAndPlay={() => navigate("/pass-and-play")}
        onOpenAuction={() => navigate("/play/auction")}
        onOpenMode={(routePath) => navigate(routePath)}
        onOpenCreate={() => navigate("/create")}
        onLaunchSoloUrl={(url) => navigate(url)}
        onPlayCustomPack={(pack) => {
          setCustomSoloPack(pack);
          navigate("/create");
        }}
      />
    );
  } else if (route.name === "create") {
    content =
      customSoloPack !== null ? (
        <CustomPackSoloRunner
          pack={customSoloPack}
          onBack={() => setCustomSoloPack(null)}
        />
      ) : (
        <CreatePackView
          onPlaySolo={(pack) => setCustomSoloPack(pack)}
          onHome={handleGoHome}
        />
      );
  } else if (route.name === "auction") {
    content = (
      <AuctionSoloView
        packs={packIndex}
        urlParams={route.params}
        onNavigateUrl={navigate}
        onHome={handleGoHome}
      />
    );
  } else if (route.name === "mode") {
    if (route.mode === "attack_defend") {
      content = (
        <AttackDefendSoloView
          packs={packIndex}
          urlParams={route.params}
          onNavigateUrl={navigate}
          onHome={handleGoHome}
        />
      );
    } else if (route.mode === "briefcase") {
      content = (
        <BriefcaseSoloView
          packs={packIndex}
          urlParams={route.params}
          onNavigateUrl={navigate}
          onHome={handleGoHome}
        />
      );
    } else if (route.mode === "budget") {
      content = (
        <BudgetSoloView
          packs={packIndex}
          urlParams={route.params}
          onNavigateUrl={navigate}
          onHome={handleGoHome}
        />
      );
    } else {
      content = (
        <PlacementSoloView
          mode={route.mode}
          packs={packIndex}
          urlParams={route.params}
          onNavigateUrl={navigate}
          onHome={handleGoHome}
        />
      );
    }
  } else if (route.name === "daily") {
    content = <DailyDeckView packs={packIndex} onHome={handleGoHome} />;
  } else if (route.name === "pass_and_play") {
    content = <PassAndPlayView packs={packIndex} onHome={handleGoHome} />;
  } else if (route.name === "room") {
    content = (
      <RoomView
        code={route.code}
        packs={packIndex}
        onHome={handleGoHome}
      />
    );
  } else if (route.name === "keep_cut") {
    if (route.params.pack === null) {
      content = (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="font-display text-2xl font-extrabold text-card">
            Missing pack in link
          </h1>
          <p className="text-sm text-zinc-400">
            This Keep 5 / Cut 5 link is missing a valid pack identifier.
          </p>
          <button
            type="button"
            onClick={handleGoHome}
            className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas"
          >
            Go to Hub
          </button>
        </div>
      );
    } else if (gameLoading) {
      content = (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
            Shuffling Deck
          </p>
          <p className="font-display text-xl font-bold text-card">
            Preparing 10 blind cards...
          </p>
        </div>
      );
    } else if (gameError !== null || activePack === null || activeSeed === null || gameState === null) {
      content = (
        <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
          <h1 className="font-display text-2xl font-extrabold text-card">
            Could not open deck
          </h1>
          <p className="text-sm text-zinc-400">
            {gameError ?? "The requested pack could not be loaded."}
          </p>
          <button
            type="button"
            onClick={handleGoHome}
            className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas"
          >
            Back to Hub
          </button>
        </div>
      );
    } else {
      const view = twoBucketEngine.view(gameState, "solo");
      if (view.isOver && view.summary !== null) {
        content = (
          <KeepCutResults
            packTitle={activePack.title}
            packSlug={activePack.slug}
            packVersion={activePack.version}
            seed={activeSeed}
            summary={view.summary}
            versionMismatch={versionMismatch}
            requestedVersion={requestedVersion}
            onPlayAgain={handlePlayAgain}
            onReplaySameSeed={handleReplaySameSeed}
            onHome={handleGoHome}
          />
        );
      } else {
        content = (
          <KeepCutGame
            packTitle={activePack.title}
            packSlug={activePack.slug}
            view={view}
            versionMismatch={versionMismatch}
            requestedVersion={requestedVersion}
            loadedVersion={activePack.version}
            lastActionError={lastActionError}
            onPlace={placeCurrentItem}
            onHome={handleGoHome}
          />
        );
      }
    }
  } else {
    content = (
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
          Route Not Found
        </p>
        <h1 className="font-display text-2xl font-extrabold text-card">
          This mode is not live yet
        </h1>
        <p className="font-mono text-xs text-zinc-500">{route.pathname}</p>
        <button
          type="button"
          onClick={handleGoHome}
          className="min-h-12 rounded-xl bg-accent px-6 font-display text-sm font-bold text-canvas"
        >
          Back to Hub
        </button>
      </div>
    );
  }

  const routeFallback = (
    <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col items-center justify-center gap-3 px-4 text-center">
      <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-gold">
        Loading
      </p>
      <p className="font-display text-lg font-bold text-card">
        Opening view...
      </p>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={routeFallback}>{content}</Suspense>
    </MotionConfig>
  );
}
