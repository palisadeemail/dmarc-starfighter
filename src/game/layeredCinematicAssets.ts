export type CinematicSpriteRegion = Readonly<{
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}>;

export type CinematicSpriteGrid = Readonly<{
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  unusedEdge: readonly [number, number];
}>;

export type CinematicAssetDefinition = Readonly<{
  path: string;
  kind: "image" | "sprite-sheet";
  role: "background" | "parallax" | "portrait" | "actor" | "effect";
  width: number;
  height: number;
  alpha: boolean;
  optional: boolean;
  zIndex: number;
  grid?: CinematicSpriteGrid;
  frames?: Readonly<Record<string, CinematicSpriteRegion>>;
  fallbackAssetId?: string;
}>;

export type LayeredCinematicAssetManifest = Readonly<{
  id: string;
  canvas: Readonly<{ width: number; height: number }>;
  assets: Readonly<Record<string, CinematicAssetDefinition>>;
  defaultLayerOrder: readonly string[];
}>;

export type CinematicImageSourceLoader = (path: string) => Promise<CanvasImageSource>;

export type LoadedCinematicAsset<Definition extends CinematicAssetDefinition = CinematicAssetDefinition> = Readonly<{
  definition: Definition;
  source: CanvasImageSource | null;
}>;

export type LoadedLayeredCinematicAssets<Manifest extends LayeredCinematicAssetManifest = LayeredCinematicAssetManifest> = Readonly<{
  manifest: Manifest;
  assets: Readonly<{
    [AssetId in keyof Manifest["assets"]]: LoadedCinematicAsset<Manifest["assets"][AssetId]>;
  }>;
  missingOptional: readonly (keyof Manifest["assets"] & string)[];
}>;

export type ResolvedCinematicAsset = Readonly<{
  requestedId: string;
  resolvedId: string;
  definition: CinematicAssetDefinition;
  source: CanvasImageSource;
}>;

export class RequiredCinematicAssetError extends Error {
  readonly assetId: string;
  readonly path: string;

  constructor(assetId: string, path: string, cause: unknown) {
    super(`Could not load required cinematic asset: ${assetId} (${path})`, { cause });
    this.name = "RequiredCinematicAssetError";
    this.assetId = assetId;
    this.path = path;
  }
}

export function createGridRegions<const FrameId extends string>(
  frameIds: readonly FrameId[],
  grid: CinematicSpriteGrid,
): Readonly<Record<FrameId, CinematicSpriteRegion>> {
  if (frameIds.length > grid.columns * grid.rows) {
    throw new Error(`Grid has ${grid.columns * grid.rows} cells but received ${frameIds.length} frame names.`);
  }

  return Object.fromEntries(
    frameIds.map((frameId, index) => {
      const x = (index % grid.columns) * grid.cellWidth;
      const y = Math.floor(index / grid.columns) * grid.cellHeight;
      return [
        frameId,
        {
          x,
          y,
          width: grid.cellWidth,
          height: grid.cellHeight,
          anchorX: grid.cellWidth / 2,
          anchorY: grid.cellHeight / 2,
        },
      ];
    }),
  ) as Record<FrameId, CinematicSpriteRegion>;
}

function singleRegion(width: number, height: number): Readonly<Record<"portrait", CinematicSpriteRegion>> {
  return {
    portrait: { x: 0, y: 0, width, height, anchorX: width / 2, anchorY: height / 2 },
  };
}

const GRID_3X3_418: CinematicSpriteGrid = {
  columns: 3,
  rows: 3,
  cellWidth: 418,
  cellHeight: 418,
  unusedEdge: [0, 0],
};

const GRID_4X4_313: CinematicSpriteGrid = {
  columns: 4,
  rows: 4,
  cellWidth: 313,
  cellHeight: 313,
  unusedEdge: [2, 2],
};

const GRID_4X4_48: CinematicSpriteGrid = {
  columns: 4,
  rows: 4,
  cellWidth: 48,
  cellHeight: 48,
  unusedEdge: [0, 0],
};

export const MASON_COMMS_FRAME_IDS = [
  "idle",
  "blink",
  "speak-a",
  "speak-b",
  "warning",
  "success",
  "glitch-a",
  "glitch-b",
  "empty",
] as const;

export const PLAYER_FIGHTER_CINEMATIC_FRAME_IDS = [
  "idle-a",
  "idle-b",
  "thrust-a",
  "thrust-b",
  "bank-right-a",
  "bank-right-b",
  "bank-left-a",
  "bank-left-b",
  "side-right",
  "edge-right",
  "edge-left",
  "side-left",
  "shield",
  "firing",
  "hit",
  "damaged",
] as const;

export const SIGNAL_HYDRA_FRAME_IDS = [
  "idle",
  "scan",
  "threat-reveal",
  "heads-split",
  "rotating-fire",
  "vendor-protected",
  "core-exposed",
  "critical-damage",
  "destroyed",
] as const;

export const SIGNAL_HYDRA_PART_FRAME_IDS = [
  "hostile-a-idle",
  "hostile-a-scan",
  "hostile-a-fire",
  "hostile-a-sever",
  "hostile-b-idle",
  "hostile-b-scan",
  "hostile-b-split",
  "hostile-b-sever",
  "vendor-unresolved",
  "vendor-scan",
  "vendor-verified",
  "vendor-shielded",
  "beam-ignite",
  "beam-quarter",
  "beam-full",
  "beam-fade",
] as const;

export const SIGNAL_HYDRA_DESTRUCTION_FRAME_IDS = [
  "hit",
  "heavy-hit",
  "critical-a",
  "critical-b",
  "destroy-1",
  "destroy-2",
  "destroy-3",
  "destroy-4",
  "destroy-5",
  "destroy-6",
  "destroy-7",
  "destroy-8",
  "destroy-9",
  "destroy-10",
  "destroy-11",
  "destroy-12",
] as const;

export const LEGITIMATE_SENDER_FRAME_IDS = [
  "cruise-a",
  "cruise-b",
  "warning-a",
  "warning-b",
  "shield-a",
  "shield-b",
  "repair-a",
  "repair-b",
  "restored-a",
  "restored-b",
  "escape-a",
  "escape-b",
  "friendly-hit-a",
  "friendly-hit-b",
  "saved-a",
  "saved-b",
] as const;

export const MONITORING_EFFECT_FRAME_IDS = [
  "investigate-1",
  "investigate-2",
  "investigate-3",
  "investigate-4",
  "repair-1",
  "repair-2",
  "repair-3",
  "repair-4",
  "abuse-1",
  "abuse-2",
  "abuse-3",
  "abuse-4",
  "monitor-1",
  "monitor-2",
  "monitor-3",
  "monitor-4",
] as const;

/**
 * Existing production assets that can be composited into a frame-by-frame
 * Monitoring cinematic. Mason and Mia deliberately point at the same active
 * helmeted HUD portraits used by the game. Mia has no expression sheet yet,
 * so her portrait is one 192 x 192 cell and should be moved or treated with
 * independent lighting rather than sliced into invented animation frames.
 */
export const MONITORING_LAYERED_CINEMATIC_ASSETS = {
  id: "monitoring-layered-cinematic-v1",
  canvas: { width: 960, height: 540 },
  assets: {
    background: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/auric-observatory-background-v13.png`,
      kind: "image",
      role: "background",
      width: 960,
      height: 540,
      alpha: false,
      optional: false,
      zIndex: 0,
    },
    midground: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/parallax-midground-v13.png`,
      kind: "image",
      role: "parallax",
      width: 960,
      height: 540,
      alpha: true,
      optional: true,
      zIndex: 10,
    },
    legitimateSender: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v2/characters/enemies/legitimate-sender-complete-sheet-v2.png`,
      kind: "sprite-sheet",
      role: "actor",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 20,
      grid: GRID_4X4_313,
      frames: createGridRegions(LEGITIMATE_SENDER_FRAME_IDS, GRID_4X4_313),
    },
    signalHydra: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v1/levels/monitoring/signal-hydra-sheet-v1.png`,
      kind: "sprite-sheet",
      role: "actor",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 30,
      grid: GRID_3X3_418,
      frames: createGridRegions(SIGNAL_HYDRA_FRAME_IDS, GRID_3X3_418),
    },
    signalHydraParts: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/boss-parts/signal-hydra-parts-v3.png`,
      kind: "sprite-sheet",
      role: "actor",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 40,
      grid: GRID_4X4_313,
      frames: createGridRegions(SIGNAL_HYDRA_PART_FRAME_IDS, GRID_4X4_313),
      fallbackAssetId: "signalHydra",
    },
    signalHydraDestruction: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v2/characters/bosses/signal-hydra-destruction-sheet-v2.png`,
      kind: "sprite-sheet",
      role: "effect",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 50,
      grid: GRID_4X4_313,
      frames: createGridRegions(SIGNAL_HYDRA_DESTRUCTION_FRAME_IDS, GRID_4X4_313),
      fallbackAssetId: "signalHydra",
    },
    playerFighter: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/sprites/player-fighter-atlas-v1.png`,
      kind: "sprite-sheet",
      role: "actor",
      width: 192,
      height: 192,
      alpha: true,
      optional: false,
      zIndex: 60,
      grid: GRID_4X4_48,
      frames: createGridRegions(PLAYER_FIGHTER_CINEMATIC_FRAME_IDS, GRID_4X4_48),
    },
    monitoringEffects: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/learning-effects-monitoring-v3.png`,
      kind: "sprite-sheet",
      role: "effect",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 70,
      grid: GRID_4X4_313,
      frames: createGridRegions(MONITORING_EFFECT_FRAME_IDS, GRID_4X4_313),
    },
    foreground: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/parallax-foreground-v13.png`,
      kind: "image",
      role: "parallax",
      width: 960,
      height: 540,
      alpha: true,
      optional: true,
      zIndex: 80,
    },
    masonPortrait: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/mason-ranger-cole-helmet-snes-v1.png`,
      kind: "sprite-sheet",
      role: "portrait",
      width: 192,
      height: 192,
      alpha: true,
      optional: true,
      zIndex: 90,
      grid: { columns: 1, rows: 1, cellWidth: 192, cellHeight: 192, unusedEdge: [0, 0] },
      frames: singleRegion(192, 192),
    },
    masonComms: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v1/characters/mason-ranger-cole-comms-sheet-v1.png`,
      kind: "sprite-sheet",
      role: "portrait",
      width: 1254,
      height: 1254,
      alpha: true,
      optional: true,
      zIndex: 91,
      grid: GRID_3X3_418,
      frames: createGridRegions(MASON_COMMS_FRAME_IDS, GRID_3X3_418),
      fallbackAssetId: "masonPortrait",
    },
    miaPortrait: {
      path: `${import.meta.env.BASE_URL}games/dmarc-starfighter/mia-parker-alien-helmet-snes-v1.png`,
      kind: "sprite-sheet",
      role: "portrait",
      width: 192,
      height: 192,
      alpha: true,
      optional: true,
      zIndex: 100,
      grid: { columns: 1, rows: 1, cellWidth: 192, cellHeight: 192, unusedEdge: [0, 0] },
      frames: singleRegion(192, 192),
    },
  },
  defaultLayerOrder: [
    "background",
    "midground",
    "legitimateSender",
    "signalHydra",
    "signalHydraParts",
    "signalHydraDestruction",
    "playerFighter",
    "monitoringEffects",
    "foreground",
    "masonPortrait",
    "masonComms",
    "miaPortrait",
  ],
} as const satisfies LayeredCinematicAssetManifest;

export type MonitoringCinematicAssetId = keyof typeof MONITORING_LAYERED_CINEMATIC_ASSETS.assets;

// Short alias for renderers that do not need the campaign/version prefix.
export const MONITORING_CINEMATIC_ASSETS = MONITORING_LAYERED_CINEMATIC_ASSETS.assets;

const sourcePromises = new Map<string, Promise<CanvasImageSource>>();
const manifestPromises = new WeakMap<
  LayeredCinematicAssetManifest,
  WeakMap<CinematicImageSourceLoader, Promise<LoadedLayeredCinematicAssets>>
>();

function loadHtmlImage(path: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === "undefined") {
      reject(new Error("Cinematic images can only be preloaded in a browser."));
      return;
    }

    const image = new Image();
    image.decoding = "async";
    image.onload = async () => {
      try {
        await image.decode();
      } catch {
        // onload already confirms that Canvas can draw this source.
      }
      resolve(image);
    };
    image.onerror = () => reject(new Error(`Could not load cinematic asset: ${path}`));
    image.src = path;
  });
}

export function loadCinematicImageSource(path: string): Promise<CanvasImageSource> {
  const cached = sourcePromises.get(path);
  if (cached) return cached;

  const promise = (async () => {
    if (typeof createImageBitmap !== "function") return loadHtmlImage(path);

    try {
      const response = await fetch(path, { cache: "force-cache" });
      if (!response.ok) throw new Error(`Could not fetch cinematic asset: ${path}`);
      return await createImageBitmap(await response.blob());
    } catch {
      return loadHtmlImage(path);
    }
  })();

  sourcePromises.set(path, promise);
  void promise.catch(() => sourcePromises.delete(path));
  return promise;
}

export function preloadLayeredCinematicAssets<const Manifest extends LayeredCinematicAssetManifest>(
  manifest: Manifest,
  loadSource: CinematicImageSourceLoader = loadCinematicImageSource,
): Promise<LoadedLayeredCinematicAssets<Manifest>> {
  let loaderCache = manifestPromises.get(manifest);
  if (!loaderCache) {
    loaderCache = new WeakMap();
    manifestPromises.set(manifest, loaderCache);
  }

  const cached = loaderCache.get(loadSource);
  if (cached) return cached as Promise<LoadedLayeredCinematicAssets<Manifest>>;

  const promise = Promise.all(
    Object.entries(manifest.assets).map(async ([assetId, definition]) => {
      try {
        const source = await loadSource(definition.path);
        return [assetId, { definition, source }] as const;
      } catch (error) {
        if (!definition.optional) {
          throw new RequiredCinematicAssetError(assetId, definition.path, error);
        }
        return [assetId, { definition, source: null }] as const;
      }
    }),
  ).then((entries) => {
    const assets = Object.fromEntries(entries);
    const missingOptional = entries
      .filter(([, asset]) => asset.source === null)
      .map(([assetId]) => assetId);

    return {
      manifest,
      assets,
      missingOptional,
    } as LoadedLayeredCinematicAssets<Manifest>;
  });

  loaderCache.set(loadSource, promise);
  void promise.catch(() => loaderCache?.delete(loadSource));
  return promise;
}

export function preloadMonitoringCinematicAssets(
  loadSource: CinematicImageSourceLoader = loadCinematicImageSource,
): Promise<LoadedLayeredCinematicAssets<typeof MONITORING_LAYERED_CINEMATIC_ASSETS>> {
  return preloadLayeredCinematicAssets(MONITORING_LAYERED_CINEMATIC_ASSETS, loadSource);
}

/**
 * Follows an optional asset's declared fallback chain. Returning null is an
 * intentional signal to a Canvas renderer to omit that independent layer.
 */
export function resolveCinematicAsset<Manifest extends LayeredCinematicAssetManifest>(
  loaded: LoadedLayeredCinematicAssets<Manifest>,
  assetId: keyof Manifest["assets"] & string,
): ResolvedCinematicAsset | null {
  const seen = new Set<string>();
  let resolvedId: string | undefined = assetId;

  while (resolvedId && !seen.has(resolvedId)) {
    seen.add(resolvedId);
    const asset = loaded.assets[resolvedId as keyof Manifest["assets"]] as
      | LoadedCinematicAsset<CinematicAssetDefinition>
      | undefined;
    if (!asset) return null;
    if (asset.source) {
      return {
        requestedId: assetId,
        resolvedId,
        definition: asset.definition,
        source: asset.source,
      };
    }
    resolvedId = asset.definition.fallbackAssetId;
  }

  return null;
}
