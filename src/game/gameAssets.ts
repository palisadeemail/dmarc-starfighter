import type { SpriteAtlas, SpriteFrame } from "./SpriteAtlas";
import type { LevelDefinition } from "./types";

export type PlayerFighterFrameId =
  | "idle-a"
  | "idle-b"
  | "thrust-a"
  | "thrust-b"
  | "bank-right-a"
  | "bank-right-b"
  | "bank-left-a"
  | "bank-left-b"
  | "side-right"
  | "edge-right"
  | "edge-left"
  | "side-left"
  | "shield"
  | "firing"
  | "hit"
  | "damaged";

export type PlayerFighterAtlas = SpriteAtlas<PlayerFighterFrameId>;
export type GameSpriteAtlas = SpriteAtlas<string>;
export type BasicEnemyKind = "scout" | "wing" | "armored" | "jammer";

export type GameAssetLibrary = {
  playerFighter: PlayerFighterAtlas | null;
  enemies: Record<BasicEnemyKind, GameSpriteAtlas | null>;
  traffic: {
    unknown: GameSpriteAtlas | null;
    legitimate: GameSpriteAtlas | null;
  };
  boss: {
    base: GameSpriteAtlas | null;
    parts: GameSpriteAtlas | null;
    destruction: GameSpriteAtlas | null;
  };
  pickups: {
    core: GameSpriteAtlas | null;
    weapons: GameSpriteAtlas | null;
  };
  railProjectiles: GameSpriteAtlas | null;
  learningEffects: GameSpriteAtlas | null;
  backgrounds: {
    far: CanvasImageSource | null;
    midground: CanvasImageSource | null;
    foreground: CanvasImageSource | null;
  };
};

export const EMPTY_GAME_ASSETS: GameAssetLibrary = {
  playerFighter: null,
  enemies: { scout: null, wing: null, armored: null, jammer: null },
  traffic: { unknown: null, legitimate: null },
  boss: { base: null, parts: null, destruction: null },
  pickups: { core: null, weapons: null },
  railProjectiles: null,
  learningEffects: null,
  backgrounds: { far: null, midground: null, foreground: null },
};

type Grid = {
  columns: number;
  cellWidth: number;
  cellHeight: number;
};

const PLAYER_FRAME_SIZE = 48;
const PLAYER_ATLAS_URL = `${import.meta.env.BASE_URL}games/dmarc-starfighter/sprites/player-fighter-atlas-v1.png`;
const GRID_4 = { columns: 4, cellWidth: 313, cellHeight: 313 } as const;
const GRID_FACTION_4 = { columns: 4, cellWidth: 256, cellHeight: 256 } as const;
const GRID_3 = { columns: 3, cellWidth: 418, cellHeight: 418 } as const;

const V2_ENEMY_FRAMES: Record<BasicEnemyKind, readonly string[]> = {
  scout: [
    "fly-a", "fly-b", "fire-anticipation", "fire",
    "hit", "recoil", "evade-left", "evade-right",
    "destroy-1", "destroy-2", "destroy-3", "destroy-4",
    "destroy-5", "destroy-6", "destroy-7", "destroy-8",
  ],
  wing: [
    "fly-a", "fly-b", "bank-left-1", "bank-left-2",
    "bank-right-1", "bank-right-2", "fire-anticipation", "fire",
    "hit", "damaged", "destroy-1", "destroy-2",
    "destroy-3", "destroy-4", "destroy-5", "destroy-6",
  ],
  armored: [
    "fly-a", "fly-b", "armor-intact", "armor-crack",
    "armor-critical", "fire-anticipation", "fire-a", "fire-b",
    "hit", "heavy-hit", "destroy-1", "destroy-2",
    "destroy-3", "destroy-4", "destroy-5", "destroy-6",
  ],
  jammer: [
    "fly-a", "fly-b", "jam-1", "jam-2",
    "jam-3", "jam-4", "break-a", "break-b",
    "hit", "heavy-hit", "destroy-1", "destroy-2",
    "destroy-3", "destroy-4", "destroy-5", "destroy-6",
  ],
};

export const CHAPTER_ENEMY_ATLAS_URLS: Record<LevelDefinition["id"], string> = {
  setup: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/enemies/setup-cinderbelt-raiders-16bit-atlas-v12.png`,
  alignment: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/enemies/alignment-meridian-mimics-16bit-atlas-v12.png`,
  enforcement: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/enemies/enforcement-obsidian-legion-16bit-atlas-v12.png`,
  monitoring: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/enemies/monitoring-auric-watchers-16bit-atlas-v12.png`,
};

const ENEMY_ROW: Record<BasicEnemyKind, number> = {
  scout: 0,
  wing: 1,
  jammer: 2,
  armored: 3,
};

function factionEnemyFrames(kind: BasicEnemyKind): Record<string, SpriteFrame> {
  const row = ENEMY_ROW[kind];
  const cell = (column: number): SpriteFrame => ({
    x: column * GRID_FACTION_4.cellWidth,
    y: row * GRID_FACTION_4.cellHeight,
    width: GRID_FACTION_4.cellWidth,
    height: GRID_FACTION_4.cellHeight,
    anchorX: GRID_FACTION_4.cellWidth / 2,
    anchorY: GRID_FACTION_4.cellHeight / 2,
  });
  const damageState = (id: string) =>
    id.startsWith("destroy-") ||
    id.includes("hit") ||
    id.includes("damaged") ||
    id.includes("critical") ||
    id.includes("crack") ||
    id.includes("break");
  const attackState = (id: string) => id.includes("fire") || id.startsWith("jam-");
  const alternateCruise = (id: string) =>
    id === "fly-b" || id.includes("bank-right") || id === "evade-right";

  return {
    ...Object.fromEntries(
      V2_ENEMY_FRAMES[kind].map((id) => [
        id,
        cell(damageState(id) ? 3 : attackState(id) ? 2 : alternateCruise(id) ? 1 : 0),
      ]),
    ),
    confirmed: cell(2),
  };
}

const UNKNOWN_TRAFFIC_FRAMES = [
  "unresolved-a", "unresolved-b", "scan-1", "scan-2",
  "scan-3", "scan-4", "hostile-reveal-1", "hostile-reveal-2",
  "hostile-reveal-3", "friendly-reveal-1", "friendly-reveal-2", "friendly-reveal-3",
  "unresolved-penalty", "evade", "hostile-exit", "friendly-exit",
] as const;

const LEGITIMATE_TRAFFIC_FRAMES = [
  "cruise-a", "cruise-b", "warning-a", "warning-b",
  "shield-a", "shield-b", "repair-a", "repair-b",
  "restored-a", "restored-b", "escape-a", "escape-b",
  "friendly-hit-a", "friendly-hit-b", "saved-a", "saved-b",
] as const;

const PICKUP_CORE_FRAMES = [
  "connection-hover-a", "connection-hover-b", "connection-collect-a", "connection-collect-b",
  "bomb-hover-a", "bomb-hover-b", "bomb-collect-a", "bomb-collect-b",
  "shield-hover-a", "shield-hover-b", "shield-collect-a", "shield-collect-b",
  "life-hover-a", "life-hover-b", "life-collect-a", "life-collect-b",
] as const;

const PICKUP_WEAPON_FRAMES = [
  "twin-hover-a", "twin-hover-b", "twin-collect-a", "twin-collect-b",
  "spread-hover-a", "spread-hover-b", "spread-collect-a", "spread-collect-b",
  "rail-hover-a", "rail-hover-b", "rail-collect-a", "rail-collect-b",
  "report-hover-a", "report-hover-b", "report-scan", "report-resolve",
] as const;

const RAIL_FRAMES = [
  "rail-1-fly-a", "rail-1-fly-b", "rail-1-impact", "rail-1-fade",
  "rail-2-fly-a", "rail-2-fly-b", "rail-2-impact", "rail-2-fade",
  "rail-3-fly-a", "rail-3-fly-b", "rail-3-impact", "rail-3-fade",
  "armor-spark-small", "armor-spark-medium", "armor-pierce-flash", "armor-exit",
] as const;

const JOURNEY_EFFECT_FRAMES = [
  "publish-1", "publish-2", "publish-3", "publish-4",
  "alignment-1", "alignment-2", "alignment-3", "alignment-4",
  "readiness-1", "readiness-2", "readiness-3", "readiness-4",
  "policy-1", "policy-2", "policy-3", "policy-4",
] as const;

const MONITORING_EFFECT_FRAMES = [
  "investigate-1", "investigate-2", "investigate-3", "investigate-4",
  "repair-1", "repair-2", "repair-3", "repair-4",
  "abuse-1", "abuse-2", "abuse-3", "abuse-4",
  "monitor-1", "monitor-2", "monitor-3", "monitor-4",
] as const;

const BOSS_CONFIG: Record<
  LevelDefinition["id"],
  {
    baseUrl: string;
    baseFrames: readonly string[];
    baseGrid: Grid;
    partsUrl: string;
    partFrames: readonly string[];
    partGrid: Grid;
    destructionUrl: string;
    destructionGrid: Grid;
  }
> = {
  setup: {
    baseUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/setup-dns-deadlock-base-v12.png`,
    baseFrames: ["idle", "clamp-fire", "clamp-damaged", "crane-telegraph", "crane-sweep", "shutters-open", "core-exposed", "critical-damage", "destroyed"],
    baseGrid: GRID_3,
    partsUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/setup-dns-deadlock-parts-v12.png`,
    partFrames: ["left-clamp-idle", "left-clamp-telegraph", "left-clamp-fire", "left-clamp-damaged", "right-clamp-idle", "right-clamp-telegraph", "right-clamp-fire", "right-clamp-damaged", "crane-idle", "crane-telegraph", "crane-sweep", "crane-damaged", "beam-ignite", "beam-grow", "beam-full", "beam-fade"],
    partGrid: GRID_4,
    destructionUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/setup-dns-deadlock-destruction-v12.png`,
    destructionGrid: GRID_4,
  },
  alignment: {
    baseUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/alignment-mimic-array-base-v12.png`,
    baseFrames: ["idle", "copies-orbit", "scan", "false-core", "true-core", "radial-fire", "core-exposed", "critical-damage", "destroyed"],
    baseGrid: GRID_3,
    partsUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/alignment-mimic-array-parts-v12.png`,
    partFrames: ["emitter-idle", "emitter-orbit", "emitter-fire", "emitter-destroy", "false-core-idle", "false-core-pulse", "false-core-reveal", "false-core-break", "true-core-hidden", "true-core-reveal", "true-core-vulnerable", "true-core-hit", "scan-small", "scan-medium", "scan-full", "identity-lock"],
    partGrid: GRID_4,
    destructionUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/alignment-mimic-array-destruction-v12.png`,
    destructionGrid: GRID_4,
  },
  enforcement: {
    baseUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/enforcement-spoof-dreadnought-base-v12.png`,
    baseFrames: ["shielded", "generators-active", "left-generator-exposed", "right-generator-exposed", "gun-deck-fire", "core-gate-open", "core-exposed", "critical-damage", "destroyed"],
    baseGrid: GRID_3,
    partsUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/enforcement-spoof-dreadnought-parts-v12.png`,
    partFrames: ["left-generator-shielded", "left-generator-telegraph", "left-generator-exposed", "left-generator-destroyed", "right-generator-shielded", "right-generator-telegraph", "right-generator-exposed", "right-generator-destroyed", "gun-deck-idle", "gun-deck-telegraph", "gun-deck-fire", "gun-deck-destroyed", "barrier-full", "barrier-crack", "barrier-break", "safe-lane"],
    partGrid: GRID_4,
    destructionUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/enforcement-spoof-dreadnought-destruction-v12.png`,
    destructionGrid: GRID_4,
  },
  monitoring: {
    baseUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/monitoring-signal-hydra-base-v12.png`,
    baseFrames: ["idle", "scan", "threat-reveal", "heads-split", "rotating-fire", "vendor-protected", "core-exposed", "critical-damage", "destroyed"],
    baseGrid: GRID_3,
    partsUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/monitoring-signal-hydra-parts-v12.png`,
    partFrames: ["hostile-a-idle", "hostile-a-scan", "hostile-a-fire", "hostile-a-sever", "hostile-b-idle", "hostile-b-scan", "hostile-b-split", "hostile-b-sever", "vendor-unresolved", "vendor-scan", "vendor-verified", "vendor-shielded", "beam-ignite", "beam-quarter", "beam-full", "beam-fade"],
    partGrid: GRID_4,
    destructionUrl: `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v12/bosses/monitoring-signal-hydra-destruction-v12.png`,
    destructionGrid: GRID_4,
  },
};

export const CHAPTER_BACKGROUND_URLS: Record<LevelDefinition["id"], [string, string, string]> = {
  setup: [
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/setup/cinderbelt-shipyard-background-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/setup/parallax-midground-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/setup/parallax-foreground-v13.png`,
  ],
  alignment: [
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/alignment/meridian-relay-background-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/alignment/parallax-midground-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/alignment/parallax-foreground-v13.png`,
  ],
  enforcement: [
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/enforcement/obsidian-citadel-background-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/enforcement/parallax-midground-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/enforcement/parallax-foreground-v13.png`,
  ],
  monitoring: [
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/auric-observatory-background-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/parallax-midground-v13.png`,
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v13/levels/monitoring/parallax-foreground-v13.png`,
  ],
};

const imagePromises = new Map<string, Promise<CanvasImageSource>>();
const atlasPromises = new Map<string, Promise<GameSpriteAtlas | null>>();
const libraryPromises = new Map<LevelDefinition["id"], Promise<GameAssetLibrary>>();
let playerFighterAtlasPromise: Promise<PlayerFighterAtlas | null> | null = null;

function playerFrame(column: number, row: number): SpriteFrame {
  return {
    x: column * PLAYER_FRAME_SIZE,
    y: row * PLAYER_FRAME_SIZE,
    width: PLAYER_FRAME_SIZE,
    height: PLAYER_FRAME_SIZE,
    anchorX: PLAYER_FRAME_SIZE / 2,
    anchorY: PLAYER_FRAME_SIZE / 2,
  };
}

export const PLAYER_FIGHTER_FRAMES = {
  "idle-a": playerFrame(0, 0),
  "idle-b": playerFrame(1, 0),
  "thrust-a": playerFrame(2, 0),
  "thrust-b": playerFrame(3, 0),
  "bank-right-a": playerFrame(0, 1),
  "bank-right-b": playerFrame(1, 1),
  "bank-left-a": playerFrame(2, 1),
  "bank-left-b": playerFrame(3, 1),
  "side-right": playerFrame(0, 2),
  "edge-right": playerFrame(1, 2),
  "edge-left": playerFrame(2, 2),
  "side-left": playerFrame(3, 2),
  shield: playerFrame(0, 3),
  firing: playerFrame(1, 3),
  hit: playerFrame(2, 3),
  damaged: playerFrame(3, 3),
} as const satisfies Record<PlayerFighterFrameId, SpriteFrame>;

function frames(ids: readonly string[], grid: Grid): Record<string, SpriteFrame> {
  return Object.fromEntries(
    ids.map((id, index) => [
      id,
      {
        x: (index % grid.columns) * grid.cellWidth,
        y: Math.floor(index / grid.columns) * grid.cellHeight,
        width: grid.cellWidth,
        height: grid.cellHeight,
        anchorX: grid.cellWidth / 2,
        anchorY: grid.cellHeight / 2,
      },
    ]),
  );
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = async () => {
      try {
        await image.decode();
      } catch {
        // onload already confirms that Canvas can render the source.
      }
      resolve(image);
    };
    image.onerror = () => reject(new Error(`Could not load game asset: ${url}`));
    image.src = url;
  });
}

function loadImageSource(url: string): Promise<CanvasImageSource> {
  const cached = imagePromises.get(url);
  if (cached) return cached;
  const promise = (async () => {
    if (typeof createImageBitmap !== "function") return loadImage(url);
    try {
      const response = await fetch(url, { cache: "force-cache" });
      if (!response.ok) throw new Error(`Could not fetch game asset: ${url}`);
      return await createImageBitmap(await response.blob());
    } catch {
      return loadImage(url);
    }
  })();
  imagePromises.set(url, promise);
  return promise;
}

function loadAtlas(url: string, ids: readonly string[], grid: Grid): Promise<GameSpriteAtlas | null> {
  const cacheKey = `${url}:${ids.join(",")}`;
  const cached = atlasPromises.get(cacheKey);
  if (cached) return cached;
  const promise = loadImageSource(url)
    .then((source) => ({ source, frames: frames(ids, grid) }))
    .catch(() => null);
  atlasPromises.set(cacheKey, promise);
  return promise;
}

function loadFactionAtlas(
  url: string,
  kind: BasicEnemyKind,
): Promise<GameSpriteAtlas | null> {
  const cacheKey = `${url}:${kind}:faction-v4`;
  const cached = atlasPromises.get(cacheKey);
  if (cached) return cached;
  const promise = loadImageSource(url)
    .then((source) => ({ source, frames: factionEnemyFrames(kind) }))
    .catch(() => null);
  atlasPromises.set(cacheKey, promise);
  return promise;
}

function optionalImage(url: string): Promise<CanvasImageSource | null> {
  return loadImageSource(url).catch(() => null);
}

export function preloadPlayerFighterAtlas(): Promise<PlayerFighterAtlas | null> {
  if (!playerFighterAtlasPromise) {
    playerFighterAtlasPromise = loadImageSource(PLAYER_ATLAS_URL)
      .then((source) => ({ source, frames: PLAYER_FIGHTER_FRAMES }))
      .catch(() => null);
  }
  return playerFighterAtlasPromise;
}

export function preloadGameAssets(levelId: LevelDefinition["id"]): Promise<GameAssetLibrary> {
  const cached = libraryPromises.get(levelId);
  if (cached) return cached;
  const boss = BOSS_CONFIG[levelId];
  const enemyAtlasUrl = CHAPTER_ENEMY_ATLAS_URLS[levelId];
  const [farUrl, midgroundUrl, foregroundUrl] = CHAPTER_BACKGROUND_URLS[levelId];
  const destructionFrames = [
    "hit", "heavy-hit", "critical-a", "critical-b",
    "destroy-1", "destroy-2", "destroy-3", "destroy-4",
    "destroy-5", "destroy-6", "destroy-7", "destroy-8",
    "destroy-9", "destroy-10", "destroy-11", "destroy-12",
  ];

  const promise = Promise.all([
    preloadPlayerFighterAtlas(),
    loadFactionAtlas(enemyAtlasUrl, "scout"),
    loadFactionAtlas(enemyAtlasUrl, "wing"),
    loadFactionAtlas(enemyAtlasUrl, "armored"),
    loadFactionAtlas(enemyAtlasUrl, "jammer"),
    loadAtlas(`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v2/characters/enemies/unknown-source-complete-sheet-v2.png`, UNKNOWN_TRAFFIC_FRAMES, GRID_4),
    loadAtlas(`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v2/characters/enemies/legitimate-sender-complete-sheet-v2.png`, LEGITIMATE_TRAFFIC_FRAMES, GRID_4),
    loadAtlas(boss.baseUrl, boss.baseFrames, boss.baseGrid),
    loadAtlas(boss.partsUrl, boss.partFrames, boss.partGrid),
    loadAtlas(boss.destructionUrl, destructionFrames, boss.destructionGrid),
    loadAtlas(`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/pickups-core-v3.png`, PICKUP_CORE_FRAMES, GRID_4),
    loadAtlas(`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/pickups-weapons-v3.png`, PICKUP_WEAPON_FRAMES, GRID_4),
    loadAtlas(`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/rail-projectiles-v3.png`, RAIL_FRAMES, GRID_4),
    loadAtlas(
      levelId === "monitoring"
        ? `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/learning-effects-monitoring-v3.png`
        : `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/common/learning-effects-journey-v3.png`,
      levelId === "monitoring" ? MONITORING_EFFECT_FRAMES : JOURNEY_EFFECT_FRAMES,
      GRID_4,
    ),
    optionalImage(farUrl),
    optionalImage(midgroundUrl),
    optionalImage(foregroundUrl),
  ]).then(([
    playerFighter,
    scout,
    wing,
    armored,
    jammer,
    unknown,
    legitimate,
    bossBase,
    bossParts,
    bossDestruction,
    pickupCore,
    pickupWeapons,
    railProjectiles,
    learningEffects,
    far,
    midground,
    foreground,
  ]) => ({
    playerFighter,
    enemies: { scout, wing, armored, jammer },
    traffic: { unknown, legitimate },
    boss: { base: bossBase, parts: bossParts, destruction: bossDestruction },
    pickups: { core: pickupCore, weapons: pickupWeapons },
    railProjectiles,
    learningEffects,
    backgrounds: { far, midground, foreground },
  }));

  libraryPromises.set(levelId, promise);
  return promise;
}
