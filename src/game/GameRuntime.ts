import { AudioManager } from "./AudioManager.ts";
import { EMPTY_GAME_ASSETS } from "./gameAssets.ts";
import type { GameAssetLibrary } from "./gameAssets.ts";
import { selectPlayerVisual } from "./playerVisuals.ts";
import {
  CAMPAIGN_STARTING_LIVES,
  LEVEL_SCORE_PAR,
  MAX_PLAYER_LIVES,
  clamp,
  hostileScore,
  isDoubleTap,
  rankForScore,
} from "./rules.ts";
import { drawSpriteFrame, drawSpriteFrameScaled } from "./SpriteAtlas.ts";
import type {
  DialogueLine,
  HudSnapshot,
  LevelDefinition,
  LevelResult,
  WeaponId,
} from "./types.ts";

// Movement keys are swallowed while a player is typing, so the leaderboard
// initials and the pilot-name fields keep their arrow keys, space, and letters.
// Duck-typed rather than `instanceof HTMLElement` so it also answers under the
// node test runner, which has no DOM globals.
function isTextEntry(target: EventTarget | null) {
  const element = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!element || typeof element.tagName !== "string") return false;
  if (element.isContentEditable === true) return true;
  const tag = element.tagName.toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

const WIDTH = 480;
const HEIGHT = 270;
const STEP = 1 / 60;
const ROLL_DURATION = 0.44;
const ROLL_DISTANCE = 112;
// The roll is an escape, not a stance. At 76% invulnerability on a one-second
// cooldown it used to trivialize every pattern; the window now covers the
// middle of the roll only, so committing early or late still costs a hit, and
// the longer cooldown means a roll spent dodging one volley is not available
// for the next.
const ROLL_COOLDOWN = 1.5;
const ROLL_INVULNERABLE_START = 0.24;
const ROLL_INVULNERABLE_END = 0.69;
const BOSS_CLEAR_CONFIRM_DURATION = 1.6;
const BOSS_APPROACH_DURATION = 3.4;
const BOSS_INTRO_DURATION = 4.2;
// Stage pacing. These are kept together because they are one shape: three
// waves, then the boss. Moving the gate without moving the wave steps silently
// drops wave 3 - every level declares 3 wave objectives, so the HUD would count
// to a wave that never arrives. The fourth number is the straggler sweep: a
// surviving armored ship must never trap a chapter in the final wave, so after
// it the sector patrol clears stragglers and the boss proceeds.
//
// History: a 47s gate left most runs ending before anyone reached the boss;
// 20s felt rushed at ~6s a wave; 34s (~11s a wave) shipped the first playable
// pass. The 2026-08-17 "50% longer" ruling stretched chapters 2-4 to ~15s a
// wave with a 46s gate - the extra room is filled by spawn pacing and the wave
// set-pieces, not dead air. Chapter 1 deliberately keeps the validated 34s
// tutorial timeline: stretching it took first-run chapter-1 clears from 79%
// to 21% in the simulator, and a tutorial that kills half its class teaches
// nothing.
const WAVE_GATES: Record<
  LevelDefinition["id"],
  readonly [number, number, number, number]
> = {
  setup: [11, 22, 34, 44],
  alignment: [15, 30, 46, 60],
  enforcement: [15, 30, 46, 60],
  monitoring: [15, 30, 46, 60],
};
const SHIELD_MAX_HEALTH = 50;
const SHIELD_DAMAGE_PER_HIT = 50;
// A shield is a window, not a bank. It dissipates on its own so a fresh drop
// cannot be parked for the boss; the HUD percentage drains with the timer.
// 18s covers most of one wave - 12s starved struggling players of the one
// mercy the wave-break gifts are for (sim: camper chapter-1 clears fell off a
// cliff), while anything over the ~15s wave length re-enables banking.
const SHIELD_DECAY_SECONDS = 18;

// Chapter 1 teaches the fundamentals, but still establishes the demanding
// campaign baseline. Later chapters remove these modest onboarding assists.
// The multipliers were re-derived when the campaign-wide fire delays and shot
// speeds tightened (2026-08-17) so chapter 1's NET pressure stayed where the
// tutorial was validated - the difficulty increase is deliberately backloaded
// into chapters 2-4.
const SETUP_ASSIST = {
  encounterInterval: 1.45,
  enemyHp: 0.85,
  enemyFireDelay: 1.5,
  enemyShotSpeed: 0.78,
  bossMovement: 0.96,
  bossShotSpeed: 88,
} as const;

const CHAPTER_PACE: Record<LevelDefinition["id"], number> = {
  setup: 0.15,
  alignment: 0.24,
  enforcement: 0.32,
  monitoring: 0.44,
};

// The pickup economy stays close to the original. Shield decay already
// prevents banking - starving the drip on top of it concentrated deaths in
// chapters 3-4 (the sim had late-chapter clears at half their target) without
// making the moment-to-moment game harder. Indexed by chapter - 1.
const PICKUP_INTERVALS: readonly [number, number][] = [
  [18, 24],
  [18, 24],
  [18, 24],
  [18, 24],
];
const DROP_RATES = [0.075, 0.07, 0.07, 0.07] as const;
// Extra lives are the campaign's only hull repair now that a chapter clear no
// longer hands one back (see livesForNextChapter in rules.ts). The old 0.005
// put a heart in front of under a third of strong runs, so most campaigns
// never met the pickup at all. 1-in-12 kills puts one in ~99% of runs and
// about five in the player's hands per run. Sam's call, 2026-08-19: this is a
// deliberate loosening past the like-for-like 0.04, not a calibration - see
// the sweep in BALANCE.md for what each step of this dial costs.
const DROP_RATE_LIFE = 0.08;

const TRAFFIC_INTERVALS: Record<LevelDefinition["id"], readonly [number, number]> = {
  setup: [7.4, 9.6],
  alignment: [4.7, 6.4],
  enforcement: [4.2, 5.8],
  monitoring: [3.4, 4.8],
};

const MONITORING_SCAN_TIME = 0.6;
const MONITORING_SCAN_HALF_WIDTH = 60;

const BOSS_ENGAGE_CUES: Record<LevelDefinition["id"], string> = {
  setup: "DNS DEADLOCK · READ THE CLAMPS · DODGE THE SLOW FAN",
  alignment: "MIMIC ARRAY · CLEAR THE COPIES · WATCH THE CROSSFIRE",
  enforcement: "SPOOF DREADNOUGHT · BREAK THE BARRIER · TAKE THE OPEN LANE",
  monitoring: "SIGNAL HYDRA · TRACK THE ACTIVE HEAD · DODGE THE ROTATING PULSE",
};

type RuntimeCallbacks = {
  onHud: (hud: HudSnapshot) => void;
  onDialogue: (line: DialogueLine) => void;
  onImpact: (message: string, tone: "info" | "good" | "danger") => void;
  onComplete: (result: LevelResult) => void;
  onGameOver: (result: LevelResult) => void;
  onPauseRequest: () => void;
  onEscape: () => void;
};

type RuntimeOptions = {
  highScore: number;
  rollDoubleTap: boolean;
  reducedMotion: boolean;
  previewMode?: boolean;
  startingLives?: number;
  // Overrides the fixed per-chapter wave seed. Players always get the
  // deterministic campaign; the balance simulator varies this to sample many
  // wave orderings of the same chapter.
  seed?: number;
};

type EnemyKind = "scout" | "wing" | "armored" | "jammer" | "boss";
type PickupKind = "power" | "spread" | "rail" | "bomb" | "shield" | "life" | "report";
type BossClearancePhase = "none" | "threats" | "secured";
type HostileWeaponStyle = "clamp" | "mirror" | "lance" | "hydra";

type Enemy = {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  fireTimer: number;
  age: number;
  score: number;
  alive: boolean;
  phase: number;
  confirmationTime: number;
};

type Bullet = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  hostile: boolean;
  alive: boolean;
  pierce: number;
  nearMissed: boolean;
  visual: "twin" | "spread" | "rail" | "hostile";
  level: number;
  hostileStyle?: HostileWeaponStyle;
};

type BombProjectile = {
  x: number;
  y: number;
  targetY: number;
  age: number;
};

type BombExplosion = {
  x: number;
  y: number;
  age: number;
};

type Traffic = {
  id: number;
  x: number;
  y: number;
  vy: number;
  radius: number;
  status: "unknown" | "legitimate";
  scan: number;
  resolvesHostile: boolean;
  alive: boolean;
  age: number;
};

type Pickup = {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  vy: number;
  alive: boolean;
  age: number;
};

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
};

type DestroyedEnemy = {
  kind: Exclude<EnemyKind, "boss">;
  x: number;
  y: number;
  age: number;
};

type ImpactEffect = {
  x: number;
  y: number;
  age: number;
  level: number;
  armor: boolean;
};

type BossDefeatAnimation = {
  x: number;
  y: number;
  age: number;
};

type Control = "left" | "right" | "up" | "down" | "fire";

class SeededRandom {
  private value: number;

  constructor(seed: number) {
    this.value = seed >>> 0;
  }

  next() {
    this.value = (this.value * 1664525 + 1013904223) >>> 0;
    return this.value / 0xffffffff;
  }

  range(minimum: number, maximum: number) {
    return minimum + (maximum - minimum) * this.next();
  }

  pick<T>(values: readonly T[]): T {
    return values[Math.floor(this.next() * values.length)] ?? values[0];
  }
}

export class GameRuntime {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly level: LevelDefinition;
  private readonly callbacks: RuntimeCallbacks;
  private readonly audio: AudioManager;
  private readonly options: RuntimeOptions;
  private readonly sprites: GameAssetLibrary;
  private readonly random: SeededRandom;
  // Cosmetic effects roll on their own stream. Particle bursts used to share
  // the gameplay RNG, which meant reduced-motion players (fewer particles,
  // fewer rolls) received different WAVES than everyone else - breaking the
  // one-deterministic-campaign promise the whole balance pass leans on.
  private readonly cosmeticRandom = new SeededRandom(0x00c0ffee);

  private frameId = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private stopped = false;
  private paused = false;
  private completed = false;
  private elapsed = 0;
  private stageElapsed = 0;
  private backgroundOffset = 0;
  private hudTimer = 0;
  private spawnTimer = 0.5;
  private trafficTimer = 5.5;
  private pickupTimer = 16;
  private wave = 1;
  private bossSpawned = false;
  private bossClearancePhase: BossClearancePhase = "none";
  private bossClearanceTime = 0;
  private bossApproachTime = 0;
  private bossIntroTime = 0;
  private finishTimer = -1;
  private dialogueIndex = 0;
  private spawnGrace = 0;
  private spawnIndex = 0;
  private nextId = 1;

  private readonly controls = new Set<Control>();
  private readonly releasedAt: Record<"left" | "right", number | null> = {
    left: null,
    right: null,
  };
  private lastHorizontal: -1 | 1 = 1;

  private player = {
    x: WIDTH / 2,
    y: HEIGHT - 34,
    lives: CAMPAIGN_STARTING_LIVES,
    weapon: "twin" as WeaponId,
    weaponLevel: 1,
    bombs: 1,
    shield: 0,
    shieldTimer: 0,
    fireTimer: 0,
    invulnerable: 1.2,
    hitTime: 0,
    movingX: 0 as -1 | 0 | 1,
    movingY: false,
    rollTime: 0,
    rollDirection: 1 as -1 | 1,
    rollStartX: WIDTH / 2,
    rollCooldown: 0,
    rollAwarded: false,
  };

  private enemies: Enemy[] = [];
  private bullets: Bullet[] = [];
  private bombProjectiles: BombProjectile[] = [];
  private bombExplosions: BombExplosion[] = [];
  private traffic: Traffic[] = [];
  private pickups: Pickup[] = [];
  private particles: Particle[] = [];
  private destroyedEnemies: DestroyedEnemy[] = [];
  private impacts: ImpactEffect[] = [];
  private bossDefeat: BossDefeatAnimation | null = null;
  private milestoneEffect: BossDefeatAnimation | null = null;

  private score = 0;
  private chain = 1;
  private chainTimer = 0;
  private enemiesDefeated = 0;
  private friendliesSaved = 0;
  private threadTheNeedle = 0;
  private bombsUsed = 0;
  private spoofsDelivered = 0;
  private legitimateMailLost = 0;
  private sourcesClassified = 0;

  constructor(
    canvas: HTMLCanvasElement,
    level: LevelDefinition,
    audio: AudioManager,
    callbacks: RuntimeCallbacks,
    options: RuntimeOptions,
    sprites: GameAssetLibrary = EMPTY_GAME_ASSETS,
  ) {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas 2D is unavailable");
    this.canvas = canvas;
    this.context = context;
    this.level = level;
    this.audio = audio;
    this.callbacks = callbacks;
    this.options = options;
    this.player.lives = clamp(
      options.startingLives ?? CAMPAIGN_STARTING_LIVES,
      1,
      MAX_PLAYER_LIVES,
    );
    this.sprites = sprites;
    // The base constant is CURATED, not arbitrary: every player faces this
    // one deterministic wave pattern per chapter, so the pattern itself must
    // be a fair draw. 0x26b3d is the first base (searched upward through
    // 0x26b3c and 0x26b26 from the original 0x5a17) where the proof pilot in
    // GameRuntime.test.ts completes all four chapters fresh at 3 lives AND
    // threads the full campaign. The base moves every time DROP_RATE_LIFE
    // does: the losing branch of that roll draws once more from this stream,
    // so a rate change shifts every wave after it. Re-run the search on any
    // change to drop rates, spawn logic, or pacing - never just bump a number.
    this.random = new SeededRandom(options.seed ?? (0x26b3d + level.chapter * 9187));
    this.trafficTimer = [8, 4.8, 5.6, 3.8][level.chapter - 1] ?? 5.5;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    context.imageSmoothingEnabled = false;
  }

  start() {
    this.stopped = false;
    if (!this.options.previewMode) {
      // Bound to the window, not the canvas: the on-screen pads and the HUD are
      // focusable siblings, so a canvas-scoped keydown stops firing the moment a
      // player taps one. That left the arrow keys unhandled, and an unhandled
      // arrow key scrolls the page instead of moving the ship.
      window.addEventListener("keydown", this.handleKeyDown);
      window.addEventListener("keyup", this.handleKeyUp);
      this.canvas.addEventListener("pointerdown", this.focusCanvas);
      window.addEventListener("blur", this.handleBlur);
      document.addEventListener("visibilitychange", this.handleVisibility);
      this.canvas.focus({ preventScroll: true });
      void this.audio.startLevelMusic(this.level.id);
    }
    this.publishHud(true);
    this.frameId = requestAnimationFrame(this.loop);
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    cancelAnimationFrame(this.frameId);
    this.controls.clear();
    if (!this.options.previewMode) {
      window.removeEventListener("keydown", this.handleKeyDown);
      window.removeEventListener("keyup", this.handleKeyUp);
      this.canvas.removeEventListener("pointerdown", this.focusCanvas);
      window.removeEventListener("blur", this.handleBlur);
      document.removeEventListener("visibilitychange", this.handleVisibility);
      this.audio.stopLevelMusic();
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.controls.clear();
    this.resetTapHistory();
    this.lastFrame = performance.now();
    this.accumulator = 0;
    this.audio.setLevelMusicPaused(paused);
    if (!paused) this.canvas.focus({ preventScroll: true });
  }

  setControl(control: Control, active: boolean) {
    const wasActive = this.controls.has(control);
    if (active) {
      if (wasActive) return;
      this.controls.add(control);
      if (control === "left" || control === "right") {
        const direction = control === "left" ? -1 : 1;
        this.lastHorizontal = direction;
        if (this.options.rollDoubleTap && isDoubleTap(this.releasedAt[control], performance.now(), false)) {
          this.tryRoll(direction);
          this.releasedAt[control] = null;
        }
      }
      return;
    }
    this.controls.delete(control);
    if (wasActive && (control === "left" || control === "right")) {
      this.releasedAt[control] = performance.now();
    }
  }

  triggerBomb() {
    if (this.paused || this.completed || this.player.rollTime > 0 || this.player.bombs <= 0) return;
    this.player.bombs -= 1;
    this.bombsUsed += 1;
    this.bombProjectiles.push({
      x: this.player.x,
      y: this.player.y - 16,
      targetY: Math.max(52, this.player.y - 118),
      age: 0,
    });
    this.callbacks.onImpact("SIGNAL BOMB LAUNCHED · DETONATES AHEAD", "info");
    this.publishHud(true);
  }

  triggerDedicatedRoll(direction?: -1 | 1) {
    this.tryRoll(direction ?? this.lastHorizontal);
  }

  private readonly focusCanvas = () => {
    this.canvas.focus({ preventScroll: true });
    void this.audio.unlock();
  };

  private readonly handleKeyDown = (event: KeyboardEvent) => {
    // The pause overlay and the game-over screen own their own keys, and both
    // sit above scrollable content, so leave those screens alone.
    if (this.paused || this.completed) return;
    if (isTextEntry(event.target)) return;
    const control = this.keyToControl(event.key);
    if (control) {
      event.preventDefault();
      if ((control === "left" || control === "right") && !event.repeat) {
        const direction = control === "left" ? -1 : 1;
        this.lastHorizontal = direction;
        if (
          this.options.rollDoubleTap &&
          isDoubleTap(this.releasedAt[control], performance.now(), event.repeat)
        ) {
          this.tryRoll(direction);
          this.releasedAt[control] = null;
        }
      }
      this.controls.add(control);
      if (control === "fire" && !event.repeat && this.player.fireTimer <= 0) {
        this.fireWeapon();
      }
      void this.audio.unlock();
      return;
    }
    const key = event.key.toLowerCase();
    if ((key === "b" || key === "x") && !event.repeat) {
      event.preventDefault();
      this.triggerBomb();
      return;
    }
    if (key === "r" && !event.repeat) {
      event.preventDefault();
      this.triggerDedicatedRoll();
      return;
    }
    if ((event.key === "Enter" || key === "p") && !event.repeat) {
      event.preventDefault();
      this.callbacks.onPauseRequest();
      return;
    }
    if (event.key === "Escape" && !event.repeat) {
      event.preventDefault();
      this.callbacks.onEscape();
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent) => {
    const control = this.keyToControl(event.key);
    if (!control) return;
    // Always release, even from a text field or a paused screen, so a key that
    // goes down on the canvas and up somewhere else can never stick on.
    this.controls.delete(control);
    if (isTextEntry(event.target)) return;
    if (control === "left" || control === "right") {
      this.releasedAt[control] = performance.now();
    }
  };

  private readonly handleBlur = () => {
    this.controls.clear();
    this.resetTapHistory();
    if (!this.paused && !this.completed) this.callbacks.onPauseRequest();
  };

  private readonly handleVisibility = () => {
    if (document.hidden) this.handleBlur();
  };

  private keyToControl(key: string): Control | null {
    switch (key.toLowerCase()) {
      case "arrowleft":
      case "a":
        return "left";
      case "arrowright":
      case "d":
        return "right";
      case "arrowup":
      case "w":
        return "up";
      case "arrowdown":
      case "s":
        return "down";
      case " ":
      case "z":
        return "fire";
      default:
        return null;
    }
  }

  private resetTapHistory() {
    this.releasedAt.left = null;
    this.releasedAt.right = null;
  }

  private tryRoll(direction: -1 | 1) {
    if (
      this.paused ||
      this.completed ||
      this.player.rollTime > 0 ||
      this.player.rollCooldown > 0 ||
      this.player.invulnerable > 0.1
    ) {
      return;
    }
    this.player.rollTime = ROLL_DURATION;
    this.player.rollDirection = direction;
    this.player.rollStartX = this.player.x;
    this.player.rollAwarded = false;
    this.audio.play("roll");
  }

  private readonly loop = (time: number) => {
    if (this.stopped) return;
    if (!this.lastFrame) this.lastFrame = time;
    const delta = Math.min(0.05, (time - this.lastFrame) / 1000);
    this.lastFrame = time;
    if (!this.paused && !this.completed) {
      this.accumulator += delta;
      while (this.accumulator >= STEP) {
        this.update(STEP);
        this.accumulator -= STEP;
      }
    }
    this.draw();
    this.frameId = requestAnimationFrame(this.loop);
  };

  private update(delta: number) {
    this.elapsed += delta;
    this.stageElapsed += delta;
    this.backgroundOffset = (this.backgroundOffset + delta * 24) % HEIGHT;
    this.spawnGrace = Math.max(0, this.spawnGrace - delta);

    if (this.bossApproachTime > 0) {
      const wasApproaching = this.bossApproachTime > 0;
      this.bossApproachTime = Math.max(0, this.bossApproachTime - delta);
      this.updatePlayer(delta);
      this.updateParticles(delta);
      this.updateSpriteEffects(delta);
      this.hudTimer -= delta;
      this.publishHud();
      if (wasApproaching && this.bossApproachTime === 0) {
        this.spawnBoss();
        this.callbacks.onImpact(`${this.level.bossName.toUpperCase()} · ENTERING RANGE`, "danger");
        this.publishHud(true);
      }
      return;
    }

    if (this.bossIntroTime > 0) {
      const wasIntroducing = this.bossIntroTime > 0;
      this.bossIntroTime = Math.max(0, this.bossIntroTime - delta);
      const boss = this.enemies.find((enemy) => enemy.kind === "boss" && enemy.alive);
      if (boss) {
        boss.age += delta;
        const progress = 1 - this.bossIntroTime / BOSS_INTRO_DURATION;
        const eased = 1 - Math.pow(1 - progress, 3);
        boss.x = WIDTH / 2;
        boss.y = -38 + 86 * eased;
      }
      this.updateParticles(delta);
      this.updateSpriteEffects(delta);
      this.hudTimer -= delta;
      this.publishHud();
      if (wasIntroducing && this.bossIntroTime === 0 && boss) {
        boss.fireTimer = this.level.id === "setup" ? 1.15 : 0.58;
        this.callbacks.onImpact(BOSS_ENGAGE_CUES[this.level.id], "danger");
        this.publishHud(true);
      }
      return;
    }

    this.updatePlayer(delta);
    this.updateStage(delta);
    this.updateEnemies(delta);
    this.updateBullets(delta);
    this.updateBombs(delta);
    this.updateTraffic(delta);
    this.updatePickups(delta);
    this.updateParticles(delta);
    this.updateSpriteEffects(delta);
    this.resolveCollisions();
    this.compactEntities();
    this.updateBossClearance(delta);
    this.updateDialogue();
    this.hudTimer -= delta;
    if (this.hudTimer <= 0) this.publishHud();

    if (this.finishTimer > 0) {
      this.finishTimer -= delta;
      if (this.finishTimer <= 0) this.finishLevel();
    }
  }

  private updatePlayer(delta: number) {
    this.player.fireTimer = Math.max(0, this.player.fireTimer - delta);
    this.player.invulnerable = Math.max(0, this.player.invulnerable - delta);
    this.player.hitTime = Math.max(0, this.player.hitTime - delta);
    if (this.player.shield > 0 && this.player.shieldTimer > 0) {
      this.player.shieldTimer = Math.max(0, this.player.shieldTimer - delta);
      this.player.shield = Math.ceil(
        SHIELD_MAX_HEALTH * (this.player.shieldTimer / SHIELD_DECAY_SECONDS),
      );
      if (this.player.shield === 0) {
        this.audio.play("shieldBreak");
        this.callbacks.onImpact("SHIELD DISSIPATED · FIND A FRESH ONE", "info");
      }
    }
    const wasCooling = this.player.rollCooldown > 0;
    this.player.rollCooldown = Math.max(0, this.player.rollCooldown - delta);
    if (wasCooling && this.player.rollCooldown === 0) {
      this.audio.play("rollReady");
      this.callbacks.onImpact("ROLL READY", "info");
    }

    if (this.player.rollTime > 0) {
      this.player.movingX = 0;
      this.player.movingY = false;
      this.player.rollTime = Math.max(0, this.player.rollTime - delta);
      const progress = 1 - this.player.rollTime / ROLL_DURATION;
      const eased = progress * progress * (3 - 2 * progress);
      this.player.x = clamp(
        this.player.rollStartX + this.player.rollDirection * ROLL_DISTANCE * eased,
        22,
        WIDTH - 22,
      );
      if (this.player.rollTime === 0) this.player.rollCooldown = ROLL_COOLDOWN;
      return;
    }

    let moveX = Number(this.controls.has("right")) - Number(this.controls.has("left"));
    let moveY = Number(this.controls.has("down")) - Number(this.controls.has("up"));
    this.player.movingX = moveX < 0 ? -1 : moveX > 0 ? 1 : 0;
    this.player.movingY = moveY !== 0;
    if (moveX || moveY) {
      const length = Math.hypot(moveX, moveY) || 1;
      moveX /= length;
      moveY /= length;
      this.player.x = clamp(this.player.x + moveX * 180 * delta, 18, WIDTH - 18);
      this.player.y = clamp(this.player.y + moveY * 180 * delta, 72, HEIGHT - 18);
      if (moveX) this.lastHorizontal = moveX < 0 ? -1 : 1;
    }

    if (this.controls.has("fire") && this.player.fireTimer <= 0) this.fireWeapon();
  }

  private fireWeapon() {
    const weapon = this.player.weapon;
    const level = this.player.weaponLevel;
    const create = (x: number, vx: number, damage: number, radius: number, pierce = 0) => {
      this.bullets.push({
        id: this.nextId++,
        x,
        y: this.player.y - 12,
        vx,
        vy: weapon === "rail" ? -350 : -300,
        radius,
        damage,
        hostile: false,
        alive: true,
        pierce,
        nearMissed: false,
        visual: weapon,
        level,
      });
    };
    if (weapon === "spread") {
      create(this.player.x, -88, 1, 2);
      create(this.player.x, 0, 1, 2);
      create(this.player.x, 88, 1, 2);
      if (level >= 3) {
        create(this.player.x, -145, 1, 2);
        create(this.player.x, 145, 1, 2);
      }
      this.player.fireTimer = level >= 2 ? 0.16 : 0.2;
      this.audio.play("spread");
    } else if (weapon === "rail") {
      create(this.player.x, 0, 3 + (level - 1), 3, level + 1);
      this.player.fireTimer = level >= 2 ? 0.19 : 0.25;
      this.audio.play("rail");
    } else {
      create(this.player.x - 5, 0, 1, 2);
      create(this.player.x + 5, 0, 1, 2);
      if (level >= 3) create(this.player.x, 0, 2, 2);
      this.player.fireTimer = level >= 2 ? 0.11 : 0.15;
      this.audio.play("fire");
    }
  }

  private updateStage(delta: number) {
    const [waveTwoAt, waveThreeAt, bossGateAt] = WAVE_GATES[this.level.id];
    const nextWave = this.stageElapsed < waveTwoAt
      ? 1
      : this.stageElapsed < waveThreeAt ? 2 : 3;
    if (nextWave !== this.wave && !this.bossSpawned) {
      this.wave = nextWave;
      this.spawnGrace = 1.6;
      // Wave-break care packages are an onboarding assist. From chapter 3 the
      // player supplies their own defense from drops and timed pickups.
      if (this.level.chapter <= 2) {
        this.spawnPickup(nextWave === 2 ? "power" : "shield", this.player.x, this.player.y - 14);
      }
      if (this.level.id === "monitoring") {
        this.spawnPickup("report", this.player.x + (nextWave === 2 ? 18 : -18), this.player.y - 14);
      }
      this.callbacks.onImpact(`WAVE ${this.wave} · THREATS INBOUND`, "danger");
    }

    if (this.stageElapsed >= bossGateAt && !this.bossSpawned && this.bossClearancePhase === "none") {
      this.bossClearancePhase = "threats";
      this.spawnGrace = Number.POSITIVE_INFINITY;
      this.bullets = [];
      // The bullet wipe keeps the phase change readable. The stragglers are
      // another matter: from chapter 3 they stay armed (at a slower cadence,
      // applied where fire delays are rolled), so the mop-up is a fight rather
      // than target practice. Chapters 1-2 keep the full ceasefire while the
      // player is still learning the guns and the scan discipline.
      for (const enemy of this.enemies) {
        if (!enemy.alive || enemy.kind === "boss") continue;
        enemy.fireTimer = this.level.chapter <= 2
          ? Number.POSITIVE_INFINITY
          : this.random.range(1.6, 2.6);
      }
      this.callbacks.onImpact("FINAL WAVE · CLEAR EVERY THREAT", "danger");
      this.publishHud(true);
      return;
    }

    if (this.bossSpawned || this.bossClearancePhase !== "none" || this.spawnGrace > 0) return;
    this.spawnTimer -= delta;
    if (this.spawnTimer <= 0) {
      this.spawnEncounter();
      const baseInterval = Math.max(
        0.5,
        1.5 - CHAPTER_PACE[this.level.id] - this.wave * 0.09,
      );
      this.spawnTimer = this.level.id === "setup"
        ? baseInterval * SETUP_ASSIST.encounterInterval
        : baseInterval;
    }
    this.trafficTimer -= delta;
    if (this.trafficTimer <= 0) {
      this.spawnTraffic();
      const [minimum, maximum] = TRAFFIC_INTERVALS[this.level.id];
      this.trafficTimer = this.random.range(minimum, maximum);
    }
    this.pickupTimer -= delta;
    if (this.pickupTimer <= 0) {
      this.spawnPickup();
      const [pickupMin, pickupMax] = PICKUP_INTERVALS[this.level.chapter - 1] ?? PICKUP_INTERVALS[3];
      this.pickupTimer = this.random.range(pickupMin, pickupMax);
    }
  }

  private spawnEncounter() {
    this.spawnIndex += 1;
    if (this.level.id === "monitoring" && this.wave >= 2 && this.spawnIndex % 5 === 0) {
      const center = this.random.range(92, WIDTH - 92);
      this.spawnEnemy("scout", center - 24);
      this.spawnEnemy("scout", center + 24);
      this.callbacks.onImpact("ANOMALY CLUSTER · TWO SOURCES", "danger");
      return;
    }
    if (this.level.id === "enforcement" && this.wave === 3 && this.spawnIndex % 5 === 0) {
      const center = this.random.range(100, WIDTH - 100);
      this.spawnEnemy("armored", center);
      this.spawnEnemy("wing", center + (this.spawnIndex % 8 === 0 ? -42 : 42));
      this.callbacks.onImpact("FORTRESS ESCORT · BREAK THE ARMOR", "danger");
      return;
    }
    // Every chapter owns one authored set-piece so the longer waves stay
    // eventful. Chapters 3-4 had theirs above; these give 1-2 the same rhythm.
    if (this.level.id === "setup" && this.wave === 3 && this.spawnIndex % 5 === 0) {
      const center = this.random.range(96, WIDTH - 96);
      this.spawnEnemy("scout", center - 36);
      this.spawnEnemy("wing", center);
      this.spawnEnemy("scout", center + 36);
      this.callbacks.onImpact("RELAY CHAIN · BREAK THE LINE", "danger");
      return;
    }
    if (this.level.id === "alignment" && this.wave >= 3 && this.spawnIndex % 5 === 0) {
      this.spawnEnemy("wing", 72);
      const leftWing = this.enemies.at(-1);
      if (leftWing) leftWing.vx = 30;
      this.spawnEnemy("wing", WIDTH - 72);
      const rightWing = this.enemies.at(-1);
      if (rightWing) rightWing.vx = -30;
      this.callbacks.onImpact("PINCER PATTERN · MIMIC WINGS FLANKING", "danger");
      return;
    }
    this.spawnEnemy();
  }

  private spawnEnemy(forcedKind?: EnemyKind, forcedX?: number) {
    const poolsByLevel: Record<LevelDefinition["id"], EnemyKind[][]> = {
      setup: [
        ["scout", "scout", "scout"],
        ["scout", "wing", "wing"],
        ["wing", "wing", "jammer"],
      ],
      alignment: [
        ["scout", "wing", "wing"],
        ["wing", "jammer", "jammer"],
        ["wing", "jammer", "armored"],
      ],
      // Wave 1 of the late chapters opens on the lighter hulls: a fresh
      // 3-life start (chapter replay from level select) faces the chapter's
      // signature threats from wave 2, not from the first spawn. Front-loading
      // armored sponges and lead-firing jammers killed scripted pilots inside
      // 27 seconds.
      enforcement: [
        ["wing", "wing", "armored"],
        ["armored", "jammer", "wing"],
        ["armored", "armored", "jammer"],
      ],
      monitoring: [
        ["scout", "wing", "wing"],
        ["scout", "wing", "jammer", "armored"],
        ["wing", "jammer", "armored", "scout"],
      ],
    };
    const pools = poolsByLevel[this.level.id];
    const kind = forcedKind ?? this.random.pick(pools[Math.min(2, this.wave - 1)] ?? pools[0]);
    const x = clamp(forcedX ?? this.random.range(58, WIDTH - 58), 44, WIDTH - 44);
    const chapterBoost = this.level.chapter - 1;
    const stats = {
      scout: { hp: 1 + (chapterBoost >= 2 ? 1 : 0), radius: 8, speed: 48, score: 100 },
      wing: { hp: 2 + Math.floor(chapterBoost / 2), radius: 10, speed: 38, score: 200 },
      jammer: { hp: 3 + chapterBoost, radius: 12, speed: 28, score: 350 },
      armored: { hp: 4 + chapterBoost, radius: 14, speed: 22, score: 500 },
      boss: { hp: this.level.bossHp, radius: 30, speed: 0, score: 5000 },
    }[kind];
    const hp = this.level.id === "setup" && kind !== "boss"
      ? Math.max(1, Math.ceil(stats.hp * SETUP_ASSIST.enemyHp))
      : stats.hp;
    const armor = kind === "armored" && (this.level.id === "enforcement" || this.level.id === "monitoring")
      ? Math.min(2, this.wave)
      : 0;
    this.enemies.push({
      id: this.nextId++,
      kind,
      x,
      y: -20,
      vx: kind === "wing" ? this.random.range(-35, 35) : 0,
      vy: stats.speed,
      radius: stats.radius,
      hp,
      maxHp: hp,
      armor,
      maxArmor: armor,
      fireTimer: this.random.range(0.65, 1.35)
        * (this.level.id === "setup" ? SETUP_ASSIST.enemyFireDelay : 1),
      age: 0,
      score: stats.score,
      alive: true,
      phase: this.random.range(0, Math.PI * 2),
      confirmationTime: this.level.id === "monitoring" ? MONITORING_SCAN_TIME : 0,
    });
  }

  /**
   * The amber shield around an armored enemy. The ring depletes clockwise as
   * armor is stripped, so the player reads remaining armor from the arc rather
   * than from a number, and a faint hex facet sells it as a barrier instead of
   * a health bar.
   */
  private drawPolicyShield(
    context: CanvasRenderingContext2D,
    enemy: { armor: number; maxArmor: number; age: number; radius: number },
    x: number,
    y: number,
  ) {
    const remaining = clamp(enemy.armor / Math.max(enemy.maxArmor, 1), 0, 1);
    if (remaining <= 0) return;
    const radius = enemy.radius + 5;
    // A slow shimmer so the barrier reads as powered rather than painted on.
    const shimmer = 0.72 + Math.sin(enemy.age * 3.4) * 0.12;

    context.save();
    context.translate(x, y);
    context.lineCap = "butt";

    // Spent portion, left as a dim ghost so the loss is legible.
    context.globalAlpha = 0.16;
    context.strokeStyle = "#ffb43c";
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, radius, 0, Math.PI * 2);
    context.stroke();

    // Remaining armor, drawn from the top and depleting clockwise.
    context.globalAlpha = shimmer;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * remaining);
    context.stroke();

    // Hex facets around the live arc.
    context.globalAlpha = shimmer * 0.55;
    context.lineWidth = 1;
    const facets = 8;
    for (let index = 0; index < facets; index += 1) {
      const span = (Math.PI * 2) / facets;
      const start = -Math.PI / 2 + index * span;
      if (start + span > -Math.PI / 2 + Math.PI * 2 * remaining) break;
      context.beginPath();
      context.arc(0, 0, radius + 2.5, start + span * 0.14, start + span * 0.86);
      context.stroke();
    }

    context.restore();
  }

  private spawnBoss() {
    // A boss signal starts a clean encounter. Carrying the previous wave's
    // ships and bullets into the boss pattern created unavoidable damage.
    this.enemies = [];
    this.bullets = [];
    this.bossIntroTime = BOSS_INTRO_DURATION;
    const spoofBarrier = this.level.id === "enforcement" ? 8 : 0;
    this.enemies.push({
      id: this.nextId++,
      kind: "boss",
      x: WIDTH / 2,
      y: -38,
      vx: this.level.id === "enforcement" ? 0 : 48,
      vy: 0,
      radius: 31,
      hp: this.level.bossHp,
      maxHp: this.level.bossHp,
      armor: spoofBarrier,
      maxArmor: spoofBarrier,
      fireTimer: this.level.id === "setup" ? 0.85 : 0.45,
      age: 0,
      score: 5000,
      alive: true,
      phase: 0,
      confirmationTime: 0,
    });
  }

  private updateBossClearance(delta: number) {
    if (this.bossClearancePhase === "none") return;

    const remainingThreats = this.enemies.filter((enemy) => enemy.alive && enemy.kind !== "boss").length;
    if (this.bossClearancePhase === "threats") {
      const stragglerSweepAt = WAVE_GATES[this.level.id][3];
      if (remainingThreats > 0 && this.stageElapsed < stragglerSweepAt) return;
      if (remainingThreats > 0) {
        for (const enemy of this.enemies) {
          if (enemy.kind !== "boss") enemy.alive = false;
        }
      }

      this.bossClearancePhase = "secured";
      this.bossClearanceTime = BOSS_CLEAR_CONFIRM_DURATION;
      this.bullets = [];
      this.traffic = [];
      // The pre-boss shield is part of the chapter 1-2 onboarding. Later
      // bosses are met with whatever the player carried through the waves.
      if (this.level.chapter <= 2) {
        this.spawnPickup("shield", this.player.x, this.player.y - 14);
      }
      if (this.level.id === "monitoring") {
        this.spawnPickup("report", this.player.x, this.player.y - 28);
      }
      this.callbacks.onImpact("SECTOR CLEAR · SCANNING DEEP SPACE", "good");
      this.publishHud(true);
      return;
    }

    this.bossClearanceTime = Math.max(0, this.bossClearanceTime - delta);
    if (this.bossClearanceTime > 0) return;

    this.bossClearancePhase = "none";
    this.bossSpawned = true;
    this.wave = 4;
    this.bossApproachTime = BOSS_APPROACH_DURATION;
    if (!this.options.previewMode) void this.audio.startBossMusic();
    this.callbacks.onImpact(`${this.level.bossName.toUpperCase()} · SIGNAL DETECTED`, "danger");
    this.publishHud(true);
  }

  private spawnTraffic() {
    const unknownRate = {
      setup: 0.36,
      alignment: 0.78,
      enforcement: 0.3,
      monitoring: 0.7,
    }[this.level.id];
    const hostileRate = this.level.id === "alignment" ? 0.4 : this.level.id === "monitoring" ? 0.42 : 0.34;
    const unknown = this.random.next() < unknownRate;
    this.traffic.push({
      id: this.nextId++,
      x: this.random.range(58, WIDTH - 58),
      y: -14,
      vy: this.random.range(23, 32),
      radius: 9,
      status: unknown ? "unknown" : "legitimate",
      scan: 0,
      resolvesHostile: unknown && this.random.next() < hostileRate,
      alive: true,
      age: 0,
    });
  }

  private spawnPickup(forced?: PickupKind, x?: number, y?: number) {
    // Hull repairs are deliberately not on the timed drip. A heart is earned by
    // clearing hostiles (see DROP_RATE_LIFE), never by outlasting a timer.
    const pool: PickupKind[] = ["power", "spread", "rail", "bomb", "shield"];
    this.pickups.push({
      id: this.nextId++,
      kind: forced ?? this.random.pick(pool),
      x: x ?? this.random.range(70, WIDTH - 70),
      y: y ?? -10,
      vy: 34,
      alive: true,
      age: 0,
    });
  }

  private updateEnemies(delta: number) {
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      enemy.age += delta;
      if (this.level.id === "monitoring" && enemy.kind !== "boss" && enemy.confirmationTime > 0) {
        const alignedForScan = Math.abs(this.player.x - enemy.x) <= MONITORING_SCAN_HALF_WIDTH;
        if (alignedForScan) {
          const wasUnresolved = enemy.confirmationTime > 0;
          enemy.confirmationTime = Math.max(0, enemy.confirmationTime - delta);
          if (wasUnresolved && enemy.confirmationTime === 0) {
            this.sourcesClassified += 1;
            this.score += 100;
            this.audio.play("scanResult");
            this.callbacks.onImpact("CONTACT CLASSIFIED · CONFIRMED SPOOF +100", "good");
          }
        }
      } else {
        enemy.confirmationTime = Math.max(0, enemy.confirmationTime - delta);
      }
      if (enemy.confirmationTime === 0) enemy.fireTimer -= delta;
      if (enemy.kind === "boss") {
        if (this.bossIntroTime > 0) continue;
        const healthRatio = enemy.hp / enemy.maxHp;
        this.updateBossMovement(enemy, healthRatio, delta);
        if (enemy.fireTimer <= 0) {
          enemy.fireTimer = this.fireBossPattern(enemy, healthRatio);
          this.audio.play("enemyFire");
        }
        continue;
      }
      if (enemy.kind === "wing") {
        enemy.x += (enemy.vx + Math.sin(enemy.age * 4 + enemy.phase) * 28) * delta;
      } else if (enemy.kind === "jammer") {
        enemy.x += Math.sin(enemy.age * 2.4 + enemy.phase) * 22 * delta;
      }
      enemy.y += enemy.vy * delta;
      enemy.x = clamp(enemy.x, 38, WIDTH - 38);
      if (enemy.fireTimer <= 0 && enemy.y > 26 && enemy.y < HEIGHT - 70) {
        this.fireHostileVolley(enemy);
        const baseFireDelay = this.random.range(1.3, 2.0) - this.level.chapter * 0.06;
        // Stragglers in the pre-boss sweep stay armed but fire at 1.7x delay:
        // pressure without turning the mop-up into a bullet hell.
        const clearancePace = this.bossClearancePhase === "threats" ? 1.7 : 1;
        enemy.fireTimer = (this.level.id === "setup"
          ? baseFireDelay * SETUP_ASSIST.enemyFireDelay
          : baseFireDelay) * clearancePace;
        this.audio.play("enemyFire");
      }
      if (this.bossClearancePhase === "threats") {
        if (enemy.y > HEIGHT - 72) {
          enemy.y = HEIGHT - 72;
          enemy.vy = -Math.abs(enemy.vy);
        } else if (enemy.y < 38 && enemy.vy < 0) {
          enemy.y = 38;
          enemy.vy = Math.abs(enemy.vy);
        }
      } else if (enemy.y > HEIGHT + 18) {
        enemy.alive = false;
        this.spoofsDelivered += 1;
        this.score = Math.max(0, this.score - 200);
        this.chain = 1;
        this.callbacks.onImpact("SPOOF DELIVERED · SECURITY RISK · −200", "danger");
      }
    }
  }

  private updateBossMovement(enemy: Enemy, healthRatio: number, delta: number) {
    if (this.level.id === "setup") {
      const speed = (healthRatio < 0.25 ? 86 : healthRatio < 0.34 ? 75 : healthRatio < 0.67 ? 60 : 48)
        * SETUP_ASSIST.bossMovement;
      enemy.x += enemy.vx * delta;
      enemy.vx = Math.sign(enemy.vx || 1) * speed;
      if (enemy.x < 82 || enemy.x > WIDTH - 82) enemy.vx *= -1;
      enemy.y = 50 + Math.sin(enemy.age * 2.2) * 7;
      return;
    }

    if (this.level.id === "alignment") {
      // Mimic Array jumps between three sender signatures instead of simply
      // tracking left and right like the first boss.
      const snap = healthRatio < 0.25 ? 7.2 : healthRatio < 0.5 ? 5.8 : 4.2;
      const anchors = [112, WIDTH / 2, WIDTH - 112];
      const targetX = anchors[Math.floor(enemy.phase) % anchors.length] ?? WIDTH / 2;
      enemy.x += (targetX - enemy.x) * Math.min(1, delta * snap);
      enemy.y = 48 + Math.sin(enemy.age * 1.8) * 9;
      return;
    }

    if (this.level.id === "enforcement") {
      // The dreadnought is a fortress encounter. It holds the center and uses
      // its gun deck to turn the arena into lanes.
      enemy.x += (WIDTH / 2 - enemy.x) * Math.min(1, delta * 3.4);
      enemy.y = 56;
      return;
    }

    // Each Hydra head follows the same rotating command core, producing a
    // readable figure-eight rather than another edge-to-edge patrol.
    const urgency = healthRatio < 0.25 ? 1.55 : healthRatio < 0.5 ? 1.28 : 1;
    enemy.x = WIDTH / 2 + Math.sin(enemy.age * 0.92 * urgency) * 112;
    enemy.y = 50 + Math.sin(enemy.age * 1.84 * urgency) * 14;
  }

  // Every boss keeps its readable opening but earns a desperation phase below
  // a quarter health, so the kill is a climb rather than a fade-out. The
  // desperation tier is checked first in each pattern.
  private fireBossPattern(enemy: Enemy, healthRatio: number) {
    if (this.level.id === "setup") {
      const speed = SETUP_ASSIST.bossShotSpeed;
      const sweep = Math.sin(enemy.age * 2.8) * 0.08;
      const offsets = (healthRatio < 0.2
        ? [-0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48]
        : healthRatio < 0.34
          ? [-0.42, -0.21, 0, 0.21, 0.42]
          : healthRatio < 0.67
            ? [-0.36, -0.18, 0, 0.18, 0.36]
            : [-0.24, 0, 0.24])
        .map((offset) => offset + sweep);
      for (const offset of offsets) {
        this.enemyShot(enemy.x, enemy.y + 22, offset, speed, "clamp");
      }
      enemy.phase += 1;
      return healthRatio < 0.2 ? 0.74 : healthRatio < 0.34 ? 0.76 : healthRatio < 0.67 ? 0.9 : 1.1;
    }

    if (this.level.id === "alignment") {
      // Shots cross from the two false emitters. Every third attack also
      // releases a lightweight copy that must be cleared from the route. In
      // desperation the crossfire widens to four arms and a copy rides along
      // with every volley.
      // Three phases, three questions. Opening: a sparse aimed pair. Middle:
      // the emitters anchor to WORLD diagonals - a crossing X the player
      // reads and positions around, plus a vertical lance through the center
      // pocket. Desperation: the arms go back to hunting the fighter.
      //
      // The middle phase used to re-aim every volley, and the sim showed that
      // punished exactly the play the fight demands - staying under a snapping
      // boss to land shots - to the tune of half of all alignment damage.
      // Aim-pursuit is now the finale, not the whole fight.
      const speed = 102;
      if (healthRatio < 0.2) {
        const offsets = [-0.26, -0.09, 0.09, 0.26];
        for (let index = 0; index < offsets.length; index += 1) {
          const fromLeft = index % 2 === 0;
          this.enemyShot(
            enemy.x + (fromLeft ? -31 : 31),
            enemy.y + 8,
            offsets[index] + (fromLeft ? 0.11 : -0.11),
            speed,
            "mirror",
          );
        }
        this.enemyVectorShot(enemy.x, enemy.y + 8, 0, 120, "mirror");
      } else if (healthRatio < 0.5) {
        this.enemyVectorShot(enemy.x - 31, enemy.y + 8, 54, 96, "mirror");
        this.enemyVectorShot(enemy.x + 31, enemy.y + 8, -54, 96, "mirror");
        this.enemyVectorShot(enemy.x, enemy.y + 8, 0, 120, "mirror");
      } else {
        for (const offset of [-0.1, 0.1]) {
          const fromLeft = offset < 0;
          this.enemyShot(
            enemy.x + (fromLeft ? -31 : 31),
            enemy.y + 8,
            offset + (fromLeft ? 0.11 : -0.11),
            speed,
            "mirror",
          );
        }
      }
      enemy.phase += 1;
      const copyCadence = healthRatio < 0.5 ? 2 : 3;
      if (Math.floor(enemy.phase) % copyCadence === 0) {
        this.spawnEnemy("wing", enemy.x + (Math.floor(enemy.phase) % 2 === 0 ? -44 : 44));
        const copy = this.enemies.at(-1);
        if (copy && copy.kind !== "boss") {
          copy.y = enemy.y + 18;
          copy.vy = 34;
          copy.score = 125;
          // A copy is chaff to clear, not a second gun deck. Left with the
          // stock wing fire timer they poured bracket volleys into the
          // crossfire and the fight stopped being readable (sim: over half of
          // all alignment damage landed during this one boss).
          copy.fireTimer = 3.5;
        }
        this.callbacks.onImpact("MIMIC COPY DEPLOYED · FIND THE TRUE CORE", "danger");
      }
      return healthRatio < 0.2 ? 0.78 : healthRatio < 0.5 ? 0.88 : 0.98;
    }

    if (this.level.id === "enforcement") {
      // Four straight lances close four lanes and deliberately leave one gap.
      // The gap changes every volley, so movement—not fan memorization—is the
      // answer. The boss's spoof barrier is stripped by rail fire or a bomb.
      // In desperation the lanes squeeze harder and the gun deck adds one
      // aimed lance, so the safe lane must be worked, not parked in.
      const desperate = healthRatio < 0.25;
      const lanes = [64, 152, WIDTH / 2, WIDTH - 152, WIDTH - 64];
      const safeLane = Math.floor(enemy.phase) % lanes.length;
      for (let index = 0; index < lanes.length; index += 1) {
        if (index === safeLane) continue;
        const squeeze = desperate ? 14 : 9;
        const drift = healthRatio < 0.45 ? (index < safeLane ? squeeze : -squeeze) : 0;
        this.enemyVectorShot(lanes[index], enemy.y + 17, drift, 128, "lance", 4);
      }
      if (desperate) this.enemyShot(enemy.x, enemy.y + 17, 0, 122, "lance");
      enemy.phase += 1;
      return desperate ? 0.62 : healthRatio < 0.45 ? 0.78 : 1.02;
    }

    // Signal Hydra attacks from a different head every volley. Its rotating
    // pulse is world-oriented rather than aimed, while one head tracks the
    // fighter and forces a second, independent dodge. In desperation the
    // pulse gains spokes and a second head opens fire, so two aimed lances
    // arrive from different origins.
    const desperate = healthRatio < 0.25;
    const headOffsets = [-27, 0, 27];
    const headIndex = Math.floor(enemy.phase) % headOffsets.length;
    const originX = enemy.x + headOffsets[headIndex];
    const rotation = enemy.phase * 0.32;
    const spokeCount = desperate ? 8 : healthRatio < 0.5 ? 7 : 5;
    for (let index = 0; index < spokeCount; index += 1) {
      const angle = rotation + (index / spokeCount) * Math.PI * 2;
      this.enemyVectorShot(originX, enemy.y + 6, Math.cos(angle) * 105, Math.sin(angle) * 105, "hydra");
    }
    this.enemyShot(originX, enemy.y + 12, 0, 116, "hydra");
    if (desperate) {
      const secondHead = enemy.x + headOffsets[(headIndex + 1) % headOffsets.length];
      this.enemyShot(secondHead, enemy.y + 12, 0, 116, "hydra");
    }
    enemy.phase += 1;
    return desperate ? 0.64 : healthRatio < 0.5 ? 0.72 : 0.9;
  }

  // One aimed round used to be every ship's whole arsenal, which meant a slow
  // sidestep beat the entire campaign. Each hull now has a firing identity
  // that arrives with the chapters: wings bracket the fighter, jammers lead
  // it, armored ships throw heavy space-claiming rounds. Chapter 1 keeps the
  // single tutorial shot.
  private fireHostileVolley(enemy: Enemy) {
    const chapter = this.level.chapter;
    const baseShotSpeed = 92 + chapter * 10;
    const speed = this.level.id === "setup"
      ? baseShotSpeed * SETUP_ASSIST.enemyShotSpeed
      : baseShotSpeed;
    const x = enemy.x;
    const y = enemy.y + 7;
    if (enemy.kind === "wing" && chapter >= 3 && enemy.id % 2 === 0) {
      // A bracketing pair: drifting clear of one arm walks into the other
      // unless the player commits to a real reposition. The spread is wide
      // enough that standing ground between the arms is also an answer. Only
      // every other wing hull carries the twin cannon, and only from chapter
      // 3 - when every wing had it from chapter 2, the wing-heavy alignment
      // chapter doubled its bullet density and walled out every sim tier.
      this.enemyShot(x, y, -0.19, speed);
      this.enemyShot(x, y, 0.19, speed);
      return;
    }
    if (enemy.kind === "jammer" && chapter >= 3) {
      this.enemyLeadShot(x, y, speed);
      if (chapter >= 4 && this.wave >= 3) {
        this.enemyShot(x, y, -0.24, speed * 0.92);
        this.enemyShot(x, y, 0.24, speed * 0.92);
      }
      return;
    }
    if (enemy.kind === "armored" && chapter >= 3) {
      // Slow, wide, and unhurried - the armored round claims space rather
      // than chasing the fighter. Not slower than 0.72: rounds that linger
      // stack up on screen, and the crowding costs more than the speed.
      this.enemyVectorShot(x, y, 0, speed * 0.72, undefined, 5);
      return;
    }
    this.enemyShot(x, y, 0, speed);
  }

  // Aims where the fighter is headed rather than where it is. The 0.6 factor
  // keeps the lead honest: changing direction after the muzzle flash still
  // dodges it; holding a straight strafe does not. (0.45 was tried and made
  // things WORSE - it lands nearer the average position of a weaving target,
  // while a strong over-lead only connects on committed straight runs.)
  private enemyLeadShot(x: number, y: number, speed: number) {
    const travelTime = Math.hypot(this.player.x - x, this.player.y - y) / Math.max(speed, 1);
    const predictedX = clamp(
      this.player.x + this.player.movingX * 180 * travelTime * 0.6,
      18,
      WIDTH - 18,
    );
    const angle = Math.atan2(this.player.y - y, predictedX - x);
    this.enemyVectorShot(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  private enemyShot(
    x: number,
    y: number,
    angleOffset: number,
    speed: number,
    hostileStyle?: HostileWeaponStyle,
  ) {
    const baseAngle = Math.atan2(this.player.y - y, this.player.x - x);
    const angle = baseAngle + angleOffset;
    this.enemyVectorShot(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, hostileStyle);
  }

  private enemyVectorShot(
    x: number,
    y: number,
    vx: number,
    vy: number,
    hostileStyle?: HostileWeaponStyle,
    radius = 3,
  ) {
    this.bullets.push({
      id: this.nextId++,
      x,
      y,
      vx,
      vy,
      radius,
      damage: 1,
      hostile: true,
      alive: true,
      pierce: 0,
      nearMissed: false,
      visual: "hostile",
      level: 1,
      hostileStyle,
    });
  }

  private updateBullets(delta: number) {
    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      bullet.x += bullet.vx * delta;
      bullet.y += bullet.vy * delta;
      if (bullet.x < -20 || bullet.x > WIDTH + 20 || bullet.y < -24 || bullet.y > HEIGHT + 24) {
        bullet.alive = false;
      }
    }
  }

  private updateBombs(delta: number) {
    for (const bomb of this.bombProjectiles) {
      bomb.age += delta;
      bomb.y -= 255 * delta;
      if (bomb.y <= bomb.targetY || bomb.age >= 0.62) this.detonateBomb(bomb);
    }
    this.bombProjectiles = this.bombProjectiles.filter((bomb) => bomb.y > bomb.targetY && bomb.age < 0.62);
  }

  private detonateBomb(bomb: BombProjectile) {
    const radius = 88;
    this.bombExplosions.push({ x: bomb.x, y: bomb.y, age: 0 });
    this.chain = 1;
    this.chainTimer = 0;
    this.audio.play("bomb");
    for (const bullet of this.bullets) {
      if (!bullet.hostile) continue;
      if (Math.hypot(bullet.x - bomb.x, bullet.y - bomb.y) <= radius) bullet.alive = false;
    }
    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.confirmationTime > 0) continue;
      if (Math.hypot(enemy.x - bomb.x, enemy.y - bomb.y) > radius + enemy.radius) continue;
      if (enemy.armor > 0) {
        enemy.armor = 0;
        this.callbacks.onImpact(
          enemy.kind === "boss" && this.level.id === "enforcement"
            ? "SIGNAL BOMB · SPOOF BARRIER OVERLOADED"
            : "SIGNAL BOMB · ALL ARMOR STRIPPED",
          "good",
        );
      }
      enemy.hp -= enemy.kind === "boss" ? 4 : 6;
      if (enemy.hp <= 0) this.destroyEnemy(enemy, true);
    }
    this.burst(bomb.x, bomb.y, "#ffd65a", 62, 190);
    this.callbacks.onImpact("SIGNAL BOMB DETONATED · WIDE SPLASH", "good");
  }

  private updateTraffic(delta: number) {
    for (const item of this.traffic) {
      if (!item.alive) continue;
      item.age += delta;
      item.y += item.vy * delta;
      item.x += Math.sin(item.age * 1.7 + item.id) * 8 * delta;
      if (item.status === "unknown") {
        const distance = Math.hypot(this.player.x - item.x, this.player.y - item.y);
        if (distance < 55) {
          item.scan += delta;
          if (item.scan >= 0.7) this.resolveTraffic(item);
        } else {
          item.scan = Math.max(0, item.scan - delta * 0.35);
        }
      }
      if (item.y > HEIGHT + 14) {
        item.alive = false;
        if (item.status === "legitimate") {
          this.friendliesSaved += 1;
          const escortAward = this.level.id === "enforcement" ? 300 : this.level.id === "monitoring" ? 225 : 150;
          this.score += escortAward;
          this.audio.play("friendlySaved");
          this.callbacks.onImpact(`LEGITIMATE MAIL DELIVERED +${escortAward}`, "good");
        }
      }
    }
  }

  private resolveTraffic(item: Traffic) {
    item.scan = 0;
    this.sourcesClassified += 1;
    if (this.level.id === "alignment" || this.level.id === "monitoring") {
      this.score += 125;
      this.audio.play("sourceResolved");
    }
    if (item.resolvesHostile) {
      item.alive = false;
      this.enemies.push({
        id: this.nextId++,
        kind: "jammer",
        x: item.x,
        y: item.y,
        vx: 0,
        vy: 25,
        radius: 11,
        hp: 3 + this.level.chapter,
        maxHp: 3 + this.level.chapter,
        armor: 0,
        maxArmor: 0,
        // The reveal happens at scan range, right next to the player. A real
        // first-shot delay keeps "scan the unknown" from reading as a trap.
        fireTimer: 1.4,
        age: 0,
        score: 400,
        alive: true,
        phase: 0,
        confirmationTime: 0,
      });
      this.audio.play("resolveThreat");
      this.callbacks.onImpact("SOURCE IDENTIFIED · CONFIRMED SPOOF · FIRE", "danger");
    } else {
      item.status = "legitimate";
      this.audio.play("resolveGood");
      this.callbacks.onImpact("SOURCE IDENTIFIED · LEGITIMATE SENDER · ESCORT", "good");
    }
  }

  private updatePickups(delta: number) {
    for (const pickup of this.pickups) {
      if (!pickup.alive) continue;
      pickup.age += delta;
      pickup.y += pickup.vy * delta;
      pickup.x += Math.sin(pickup.age * 3 + pickup.id) * 7 * delta;
      if (pickup.y > HEIGHT + 12) pickup.alive = false;
    }
  }

  private updateParticles(delta: number) {
    for (const particle of this.particles) {
      particle.life -= delta;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.vx *= 0.985;
      particle.vy *= 0.985;
    }
  }

  private updateSpriteEffects(delta: number) {
    for (const destroyed of this.destroyedEnemies) destroyed.age += delta;
    for (const impact of this.impacts) impact.age += delta;
    this.destroyedEnemies = this.destroyedEnemies.filter((destroyed) => destroyed.age < 0.52);
    this.impacts = this.impacts.filter((impact) => impact.age < 0.28);
    for (const explosion of this.bombExplosions) explosion.age += delta;
    this.bombExplosions = this.bombExplosions.filter((explosion) => explosion.age < 0.48);
    if (this.bossDefeat) {
      this.bossDefeat.age += delta;
      if (this.bossDefeat.age >= 1.28) this.bossDefeat = null;
    }
    if (this.milestoneEffect) {
      this.milestoneEffect.age += delta;
      if (this.milestoneEffect.age >= 1.28) this.milestoneEffect = null;
    }
  }

  private resolveCollisions() {
    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      if (bullet.hostile) {
        this.resolveHostileBullet(bullet);
      } else {
        this.resolvePlayerBullet(bullet);
      }
    }

    for (const enemy of this.enemies) {
      if (
        !enemy.alive
        || enemy.kind === "boss"
        || enemy.confirmationTime > 0
        || this.player.invulnerable > 0
      ) continue;
      if (!this.overlaps(enemy.x, enemy.y, enemy.radius, this.player.x, this.player.y, 5)) continue;
      enemy.alive = false;
      this.destroyedEnemies.push({ kind: enemy.kind, x: enemy.x, y: enemy.y, age: 0 });
      this.callbacks.onImpact("FIGHTER COLLISION · HULL IMPACT", "danger");
      this.damagePlayer();
      break;
    }

    for (const pickup of this.pickups) {
      if (!pickup.alive) continue;
      if (this.overlaps(pickup.x, pickup.y, 8, this.player.x, this.player.y, 11)) {
        pickup.alive = false;
        this.collectPickup(pickup.kind);
      }
    }
  }

  private resolveHostileBullet(bullet: Bullet) {
    for (const item of this.traffic) {
      if (!item.alive || item.status !== "legitimate") continue;
      if (this.overlaps(bullet.x, bullet.y, bullet.radius, item.x, item.y, item.radius)) {
        bullet.alive = false;
        item.alive = false;
        this.legitimateMailLost += 1;
        this.audio.play("friendlyHit");
        this.callbacks.onImpact("LEGITIMATE MAIL BLOCKED · DELIVERABILITY HARMED", "danger");
        return;
      }
    }
    if (!this.overlaps(bullet.x, bullet.y, bullet.radius, this.player.x, this.player.y, 4)) return;
    const rollProgress = this.player.rollTime > 0
      ? 1 - this.player.rollTime / ROLL_DURATION
      : 0;
    const rollingInvulnerable = rollProgress > ROLL_INVULNERABLE_START
      && rollProgress < ROLL_INVULNERABLE_END;
    if (rollingInvulnerable) {
      if (!bullet.nearMissed && !this.player.rollAwarded) {
        bullet.nearMissed = true;
        this.player.rollAwarded = true;
        this.threadTheNeedle += 1;
        this.score += 100;
        this.callbacks.onImpact("THREAD THE NEEDLE +100", "good");
      }
      return;
    }
    if (this.player.invulnerable > 0) return;
    bullet.alive = false;
    this.damagePlayer();
  }

  private resolvePlayerBullet(bullet: Bullet) {
    for (const item of this.traffic) {
      if (!item.alive) continue;
      if (!this.overlaps(bullet.x, bullet.y, bullet.radius, item.x, item.y, item.radius)) continue;
      bullet.alive = false;
      item.alive = false;
      this.chain = 1;
      this.score = Math.max(0, this.score - (item.status === "legitimate" ? 500 : 250));
      if (item.status === "legitimate") this.legitimateMailLost += 1;
      this.callbacks.onImpact(
        item.status === "legitimate"
          ? "LEGITIMATE MAIL BLOCKED · DELIVERABILITY HARMED · −500"
          : "UNKNOWN SOURCE DESTROYED · SCAN BEFORE FIRING · −250",
        "danger",
      );
      this.audio.play("wrong");
      return;
    }

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      if (enemy.confirmationTime > 0) continue;
      if (!this.overlaps(bullet.x, bullet.y, bullet.radius, enemy.x, enemy.y, enemy.radius)) continue;
      if (enemy.armor > 0) {
        const armorDamage = bullet.visual === "rail" ? 2 : 1;
        enemy.armor = Math.max(0, enemy.armor - armorDamage);
        this.audio.play("armorHit");
        if (enemy.kind === "boss" && this.level.id === "enforcement") {
          this.callbacks.onImpact(
            enemy.armor === 0
              ? "SPOOF BARRIER DOWN · DREADNOUGHT CORE EXPOSED"
              : `SPOOF BARRIER · ${enemy.armor} CHARGE${enemy.armor === 1 ? "" : "S"} LEFT`,
            enemy.armor === 0 ? "good" : "info",
          );
        } else {
          this.callbacks.onImpact(
            enemy.armor === 0
              ? "ARMOR BROKEN · CORE EXPOSED"
              : `ARMOR · ${enemy.armor} PLATE${enemy.armor === 1 ? "" : "S"} LEFT`,
            enemy.armor === 0 ? "good" : "info",
          );
        }
      } else {
        enemy.hp -= bullet.damage;
        this.audio.play(enemy.kind === "armored" ? "armorHit" : "hit");
      }
      if (bullet.visual === "rail") {
        this.impacts.push({
          x: bullet.x,
          y: bullet.y,
          age: 0,
          level: clamp(bullet.level, 1, 3),
          armor: enemy.kind === "armored",
        });
      }
      this.burst(bullet.x, bullet.y, "#f6fbff", 3, 35);
      // A boss hull absorbs the round outright. Piercing shots used to keep
      // overlapping the same boss on consecutive frames, landing 3-5 hits per
      // rail slug - that multi-hit, not the listed damage, is what deleted
      // bosses in seconds. Pierce still chains through escort formations.
      if (enemy.kind === "boss") bullet.alive = false;
      else if (bullet.pierce > 0) bullet.pierce -= 1;
      else bullet.alive = false;
      if (enemy.armor === 0 && enemy.hp <= 0) this.destroyEnemy(enemy, false);
      return;
    }
  }

  private damagePlayer() {
    if (this.player.shield > 0) {
      this.player.shield = Math.max(0, this.player.shield - SHIELD_DAMAGE_PER_HIT);
      if (this.player.shield === 0) this.player.shieldTimer = 0;
      this.player.invulnerable = 0.45;
      const shieldBroken = this.player.shield === 0;
      this.audio.play(shieldBroken ? "shieldBreak" : "hit");
      this.callbacks.onImpact(
        shieldBroken ? "SHIELD BROKEN · 0%" : `SHIELD HIT · ${this.player.shield}%`,
        shieldBroken ? "danger" : "info",
      );
      return;
    }
    this.player.lives -= 1;
    this.player.weaponLevel = Math.max(1, this.player.weaponLevel - 1);
    this.player.invulnerable = 1.45;
    this.player.hitTime = 0.32;
    this.player.rollTime = 0;
    this.player.rollCooldown = 0.6;
    this.player.x = WIDTH / 2;
    this.player.y = HEIGHT - 34;
    this.chain = 1;
    this.audio.play("playerHit");
    this.burst(this.player.x, this.player.y, "#ff6c63", 28, 120);
    if (this.player.lives <= 0) {
      this.completed = true;
      this.callbacks.onGameOver(this.makeResult());
      return;
    }
    this.callbacks.onImpact(
      `HULL HIT · ${this.player.lives} ${this.player.lives === 1 ? "LIFE" : "LIVES"} REMAINING`,
      "danger",
    );
  }

  private destroyEnemy(enemy: Enemy, byBomb: boolean) {
    if (!enemy.alive) return;
    enemy.alive = false;
    this.enemiesDefeated += 1;
    const award = byBomb ? Math.floor(enemy.score / 2) : hostileScore(enemy.score, this.chain);
    this.score += award;
    if (!byBomb) {
      this.chain = Math.min(8, this.chain + 1);
      this.chainTimer = 3;
    }
    this.audio.play(enemy.kind === "boss" ? "boss" : "destroy");
    this.burst(
      enemy.x,
      enemy.y,
      enemy.kind === "boss" ? "#ffd65a" : "#ff665d",
      enemy.kind === "boss" ? 60 : 12,
      enemy.kind === "boss" ? 170 : 85,
    );
    if (enemy.kind === "boss") {
      this.bossDefeat = { x: enemy.x, y: enemy.y, age: 0 };
      this.milestoneEffect = { x: enemy.x, y: enemy.y + 18, age: 0 };
      this.finishTimer = 1.35;
      this.bullets.forEach((bullet) => {
        if (bullet.hostile) bullet.alive = false;
      });
      this.callbacks.onImpact(`${this.level.bossName.toUpperCase()} DEFEATED`, "good");
    } else {
      const dropRoll = this.random.next();
      if (dropRoll < DROP_RATE_LIFE) {
        this.spawnPickup("life", enemy.x, enemy.y);
      } else if (dropRoll < (DROP_RATES[this.level.chapter - 1] ?? 0.06)) {
        this.spawnPickup(undefined, enemy.x, enemy.y);
      }
    }
    if (enemy.kind !== "boss") {
      this.destroyedEnemies.push({ kind: enemy.kind, x: enemy.x, y: enemy.y, age: 0 });
    }
  }

  private collectPickup(kind: PickupKind) {
    switch (kind) {
      case "spread": {
        const sameWeapon = this.player.weapon === "spread";
        this.player.weapon = "spread";
        this.player.weaponLevel = sameWeapon ? Math.min(3, this.player.weaponLevel + 1) : 1;
        break;
      }
      case "rail": {
        const sameWeapon = this.player.weapon === "rail";
        this.player.weapon = "rail";
        this.player.weaponLevel = sameWeapon ? Math.min(3, this.player.weaponLevel + 1) : 1;
        break;
      }
      case "power":
        this.player.weaponLevel = Math.min(3, this.player.weaponLevel + 1);
        if (this.level.id === "setup") this.audio.play("coreConnect");
        break;
      case "bomb":
        this.player.bombs = Math.min(5, this.player.bombs + 1);
        break;
      case "shield":
        this.player.shield = SHIELD_MAX_HEALTH;
        this.player.shieldTimer = SHIELD_DECAY_SECONDS;
        break;
      case "life":
        this.player.lives = Math.min(MAX_PLAYER_LIVES, this.player.lives + 1);
        this.audio.play("life");
        break;
      case "report":
        this.score += 350;
        this.audio.play("scanResult");
        this.callbacks.onImpact("REPORT BATCH SECURED · NEW DMARC EVIDENCE +350", "good");
        return;
    }
    this.score += 75;
    this.audio.play("pickup");
    if (kind === "life") {
      this.callbacks.onImpact("HULL REPAIR · +1 LIFE · SCORE +75", "good");
      return;
    }
    const pickupLabel =
      kind === "power" && this.level.id === "setup"
        ? "DOMAIN CONNECTION CORE"
        : `${kind.toUpperCase()} PICKUP`;
    this.callbacks.onImpact(`${pickupLabel} +75`, "good");
  }

  private updateDialogue() {
    const line = this.level.dialogues[this.dialogueIndex];
    if (!line || this.stageElapsed < line.at) return;
    this.dialogueIndex += 1;
    this.spawnGrace = Math.max(this.spawnGrace, 1);
    this.callbacks.onDialogue(line);
  }

  private compactEntities() {
    this.enemies = this.enemies.filter((entity) => entity.alive);
    this.bullets = this.bullets.filter((entity) => entity.alive);
    this.traffic = this.traffic.filter((entity) => entity.alive);
    this.pickups = this.pickups.filter((entity) => entity.alive);
    this.particles = this.particles.filter((entity) => entity.life > 0);
    if (this.chainTimer > 0) {
      this.chainTimer = Math.max(0, this.chainTimer - STEP);
      if (this.chainTimer === 0) this.chain = Math.max(1, this.chain - 1);
    }
  }

  private burst(x: number, y: number, color: string, count: number, speed: number) {
    const cap = Math.min(count, this.options.reducedMotion ? Math.ceil(count / 3) : count);
    for (let index = 0; index < cap; index += 1) {
      const angle = this.cosmeticRandom.range(0, Math.PI * 2);
      const velocity = this.cosmeticRandom.range(speed * 0.35, speed);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: this.cosmeticRandom.range(0.18, 0.52),
        color,
        size: this.cosmeticRandom.next() < 0.25 ? 3 : 2,
      });
    }
  }

  private overlaps(
    ax: number,
    ay: number,
    ar: number,
    bx: number,
    by: number,
    br: number,
  ) {
    const dx = ax - bx;
    const dy = ay - by;
    const radius = ar + br;
    return dx * dx + dy * dy <= radius * radius;
  }

  private publishHud(force = false) {
    if (!force && this.hudTimer > 0) return;
    this.hudTimer = 0.1;
    const boss = this.enemies.find((enemy) => enemy.kind === "boss" && enemy.alive);
    const bossApproaching = this.bossApproachTime > 0;
    const bossClearance = this.bossClearancePhase;
    this.callbacks.onHud({
      score: this.score,
      highScore: Math.max(this.options.highScore, this.score),
      chain: this.chain,
      lives: this.player.lives,
      weapon: this.player.weapon,
      weaponLevel: this.player.weaponLevel,
      bombs: this.player.bombs,
      shield: this.player.shield,
      rolling: this.player.rollTime > 0,
      rollReady: this.player.rollCooldown <= 0 && this.player.rollTime <= 0,
      rollCooldown: this.player.rollCooldown,
      wave: this.wave,
      objective: bossClearance === "threats"
        ? "CLEAR EVERY REMAINING THREAT"
        : bossClearance === "secured"
          ? "SECTOR CLEAR · BOSS SIGNAL INBOUND"
          : this.bossSpawned
            ? `DEFEAT ${this.level.bossName.toUpperCase()}`
            : this.level.waveObjectives[Math.min(2, this.wave - 1)],
      threats: this.enemies.filter((enemy) => enemy.alive).length,
      bossClearance,
      bossName: boss?.kind === "boss" || bossApproaching ? this.level.bossName : null,
      bossHp: boss?.hp ?? (bossApproaching ? this.level.bossHp : 0),
      bossMaxHp: boss?.maxHp ?? (bossApproaching ? this.level.bossHp : 0),
      // The full-screen warning belongs only to the approach phase. Once the
      // boss sprite enters, the arena must stay visible instead of replaying
      // the same title card for a second phase.
      bossIntro: bossApproaching,
      bossApproach: bossApproaching,
    });
  }

  private makeResult(): LevelResult {
    return {
      levelId: this.level.id,
      score: this.score,
      rank: rankForScore(this.score, this.player.lives, LEVEL_SCORE_PAR[this.level.id]),
      enemiesDefeated: this.enemiesDefeated,
      friendliesSaved: this.friendliesSaved,
      threadTheNeedle: this.threadTheNeedle,
      bombsUsed: this.bombsUsed,
      livesLeft: Math.max(0, this.player.lives),
      firstTryConsole: true,
      spoofsDelivered: this.spoofsDelivered,
      legitimateMailLost: this.legitimateMailLost,
      sourcesClassified: this.sourcesClassified,
      elapsedSeconds: Math.round(this.stageElapsed),
    };
  }

  private finishLevel() {
    if (this.completed) return;
    this.completed = true;
    this.publishHud(true);
    this.callbacks.onComplete(this.makeResult());
  }

  private draw() {
    const context = this.context;
    this.drawBackground(context);
    // The foreground contains the industrial edge framing. Draw it beneath all
    // gameplay entities so ships remain fully opaque and readable at the sides.
    this.drawForeground(context);
    for (const traffic of this.traffic) this.drawTraffic(context, traffic);
    for (const pickup of this.pickups) this.drawPickup(context, pickup);
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    for (const enemy of this.enemies) this.drawEnemy(context, enemy);
    for (const destroyed of this.destroyedEnemies) this.drawDestroyedEnemy(context, destroyed);
    for (const bullet of this.bullets) this.drawBullet(context, bullet);
    for (const bomb of this.bombProjectiles) this.drawBombProjectile(context, bomb);
    for (const explosion of this.bombExplosions) this.drawBombExplosion(context, explosion);
    for (const impact of this.impacts) this.drawImpact(context, impact);
    this.drawPlayer(context);
    for (const particle of this.particles) {
      context.fillStyle = particle.color;
      context.fillRect(
        Math.round(particle.x),
        Math.round(particle.y),
        particle.size,
        particle.size,
      );
    }
    this.drawBossDefeat(context);
    this.drawMilestoneEffect(context);
    if (this.paused) {
      context.fillStyle = "rgba(2, 7, 16, .68)";
      context.fillRect(0, 0, WIDTH, HEIGHT);
      this.pixelText(context, "PAUSED", WIDTH / 2, HEIGHT / 2, "#f2f6fa", "center", 16);
    }
  }

  private drawBackground(context: CanvasRenderingContext2D) {
    context.fillStyle = this.level.theme.sky;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    const far = this.sprites.backgrounds.far;
    if (far) {
      context.drawImage(far, 0, 0, WIDTH, HEIGHT);
      // Keep the industrial art readable while preserving a high-contrast combat lane.
      context.fillStyle = "rgba(1, 7, 17, .22)";
      context.fillRect(0, 0, WIDTH, HEIGHT);
      const midground = this.sprites.backgrounds.midground;
      if (midground) {
        context.save();
        context.globalAlpha = 0.72;
        this.drawScrollingLayer(context, midground, 0.42);
        context.restore();
      }
      return;
    }
    for (let index = 0; index < 42; index += 1) {
      const x = (index * 83 + this.level.chapter * 31) % WIDTH;
      const y = (index * 47 + this.backgroundOffset * (1 + (index % 3))) % HEIGHT;
      context.fillStyle = index % 7 === 0 ? "#3897f1" : "#8aa0b4";
      context.fillRect(Math.round(x), Math.round(y), index % 5 === 0 ? 2 : 1, index % 5 === 0 ? 2 : 1);
    }
    context.fillStyle = this.level.theme.panel;
    context.fillRect(0, 0, 34, HEIGHT);
    context.fillRect(WIDTH - 34, 0, 34, HEIGHT);
    context.fillStyle = "#111d2a";
    for (let y = -32 + this.backgroundOffset; y < HEIGHT; y += 32) {
      context.fillRect(5, Math.round(y), 24, 4);
      context.fillRect(WIDTH - 29, Math.round(y), 24, 4);
    }
    context.fillStyle = this.level.theme.accent;
    for (let y = -24 + this.backgroundOffset; y < HEIGHT; y += 48) {
      context.fillRect(28, Math.round(y), 3, 8);
      context.fillRect(WIDTH - 31, Math.round(y), 3, 8);
    }
    if (this.level.id === "alignment") {
      context.fillStyle = "#334050";
      for (let index = 0; index < 5; index += 1) {
        const x = 76 + ((index * 97) % 340);
        const y = (index * 73 + this.backgroundOffset * 0.5) % HEIGHT;
        context.beginPath();
        context.arc(x, y, 5 + (index % 3) * 3, 0, Math.PI * 2);
        context.fill();
      }
    } else if (this.level.id === "enforcement") {
      context.fillStyle = "#72252c";
      context.beginPath();
      context.arc(WIDTH / 2, 28, 44, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "#ffb43c";
      context.lineWidth = 2;
      context.strokeRect(92, 62, WIDTH - 184, HEIGHT - 92);
    } else if (this.level.id === "monitoring") {
      context.strokeStyle = "rgba(104, 169, 244, .22)";
      context.lineWidth = 1;
      for (let radius = 34; radius < 170; radius += 34) {
        context.beginPath();
        context.arc(WIDTH / 2, HEIGHT / 2, radius, 0, Math.PI * 2);
        context.stroke();
      }
    } else {
      context.strokeStyle = "rgba(120, 184, 243, .18)";
      context.lineWidth = 1;
      for (let x = 72; x < WIDTH - 50; x += 48) {
        context.beginPath();
        context.moveTo(x, 0);
        context.lineTo(x, HEIGHT);
        context.stroke();
      }
    }
  }

  private drawForeground(context: CanvasRenderingContext2D) {
    const foreground = this.sprites.backgrounds.foreground;
    if (foreground) {
      context.save();
      context.globalAlpha = 0.86;
      this.drawScrollingLayer(context, foreground, 1.05);
      context.restore();
    }
  }

  private drawScrollingLayer(
    context: CanvasRenderingContext2D,
    source: CanvasImageSource,
    speed: number,
  ) {
    const offset = Math.round((this.backgroundOffset * speed) % HEIGHT);
    context.drawImage(source, 0, offset - HEIGHT, WIDTH, HEIGHT);
    context.drawImage(source, 0, offset, WIDTH, HEIGHT);
  }

  private drawPlayer(context: CanvasRenderingContext2D) {
    const fighterAtlas = this.sprites.playerFighter;
    if (fighterAtlas) {
      const rollProgress = this.player.rollTime > 0 ? 1 - this.player.rollTime / ROLL_DURATION : 0;
      const visual = selectPlayerVisual({
        elapsed: this.elapsed,
        hitTime: this.player.hitTime,
        invulnerable: this.player.invulnerable,
        lives: this.player.lives,
        movingX: this.player.movingX,
        movingY: this.player.movingY,
        firing: this.player.fireTimer > 0,
        rolling: this.player.rollTime > 0,
        rollDirection: this.player.rollDirection,
        rollProgress,
        shield: this.player.shield > 0,
        reducedMotion: this.options.reducedMotion,
      });
      if (visual.hidden) return;
      if (this.player.rollTime && !this.options.reducedMotion) {
        context.save();
        context.globalCompositeOperation = "screen";
        for (let trail = 3; trail >= 1; trail -= 1) {
          context.globalAlpha = 0.05 + (3 - trail) * 0.04;
          drawSpriteFrame(
            context,
            fighterAtlas,
            visual.frameId,
            this.player.x - this.player.rollDirection * trail * 12,
            this.player.y + Math.sin((rollProgress - trail * 0.08) * Math.PI * 2) * 2,
          );
        }
        context.restore();
      }
      drawSpriteFrame(context, fighterAtlas, visual.frameId, this.player.x, this.player.y);
      if (visual.shieldOverlay) this.drawPlayerShield(context, this.player.x, this.player.y);
      return;
    }

    const invulnerableBlink = this.player.invulnerable > 0 && Math.floor(this.elapsed * 12) % 2 === 0;
    if (invulnerableBlink) return;
    const progress = this.player.rollTime > 0 ? 1 - this.player.rollTime / ROLL_DURATION : 0;
    const frame = this.player.rollTime > 0 ? Math.min(9, Math.floor(progress * 10)) : 0;
    const spans = [14, 11, 7, 3, 3, 7, 11, 10, 13, 14];
    const wing = this.player.rollTime > 0 ? spans[frame] ?? 14 : 14;
    const inverted = frame >= 4 && frame <= 6;
    const x = Math.round(this.player.x);
    const y = Math.round(this.player.y);
    const reactorSpread = Math.max(2, Math.round(wing * 0.42));
    context.save();
    context.translate(x, y);
    context.fillStyle = inverted ? "#566779" : "#c3ccd4";
    context.beginPath();
    context.moveTo(0, -14);
    context.lineTo(-wing, 9);
    context.lineTo(-5, 6);
    context.lineTo(-4, 13);
    context.lineTo(4, 13);
    context.lineTo(5, 6);
    context.lineTo(wing, 9);
    context.closePath();
    context.fill();
    context.strokeStyle = "#07101a";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#267ad1";
    context.fillRect(-3, -6, 6, 11);
    context.fillStyle = "#edf5fb";
    context.fillRect(-reactorSpread - 2, 9, 4, 5);
    context.fillRect(-2, 9, 4, 5);
    context.fillRect(reactorSpread - 2, 9, 4, 5);
    context.fillStyle = "#3897f1";
    context.fillRect(-reactorSpread - 1, 14, 2, 4);
    context.fillRect(-1, 14, 2, 5);
    context.fillRect(reactorSpread - 1, 14, 2, 4);
    if (this.player.shield > 0) this.drawPlayerShield(context, 0, 1);
    context.restore();
  }

  private drawPlayerShield(context: CanvasRenderingContext2D, x: number, y: number) {
    const pulse = Math.floor(this.elapsed * 8) % 2;
    context.save();
    context.strokeStyle = pulse ? "#d1edff" : "#78b8f3";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(Math.round(x), Math.round(y), pulse ? 20 : 19, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  private drawEnemy(context: CanvasRenderingContext2D, enemy: Enemy) {
    if (!enemy.alive) return;
    const x = Math.round(enemy.x);
    const y = Math.round(enemy.y);
    if (enemy.kind === "boss") {
      this.drawBoss(context, enemy);
      return;
    }

    const atlas = this.sprites.enemies[enemy.kind];
    const size = { scout: 31, wing: 36, jammer: 39, armored: 43 }[enemy.kind];
    if (atlas) {
      const alternating = Math.floor(enemy.age * 7) % 2 === 0 ? "a" : "b";
      const firing = enemy.fireTimer > 0 && enemy.fireTimer < 0.2;
      let frameId: string;
      if (this.level.id === "monitoring" && enemy.confirmationTime > 0.5) {
        frameId = "fly-a";
      } else if (this.level.id === "monitoring" && enemy.confirmationTime > 0) {
        frameId = "fly-b";
      } else if (this.level.id === "monitoring" && !firing && enemy.hp === enemy.maxHp) {
        frameId = "confirmed";
      } else if (enemy.kind === "armored") {
        const health = enemy.hp / enemy.maxHp;
        frameId = firing
          ? (alternating === "a" ? "fire-a" : "fire-b")
          : enemy.armor > 0
            ? "armor-intact"
            : health < 0.35
            ? "armor-critical"
            : health < 0.72
              ? "armor-crack"
              : "armor-intact";
      } else if (enemy.kind === "jammer") {
        frameId = firing
          ? `jam-${Math.floor(enemy.age * 10) % 4 + 1}`
          : enemy.hp < enemy.maxHp * 0.45
            ? "heavy-hit"
            : `fly-${alternating}`;
      } else if (enemy.kind === "wing") {
        frameId = firing
          ? "fire"
          : enemy.hp < enemy.maxHp
            ? "damaged"
            : `fly-${alternating}`;
      } else {
        frameId = firing ? "fire" : `fly-${alternating}`;
      }
      drawSpriteFrameScaled(context, atlas, frameId, x, y, size, size);
      // Policy armor reads as a shield wrapped around the ship rather than a
      // label above it: you can see how much is left without reading a number,
      // and it does not crowd the lane the way stacked text did.
      if (enemy.armor > 0) this.drawPolicyShield(context, enemy, x, y);
      if (enemy.age < 1.2 || enemy.confirmationTime > 0) {
        const alignedForScan = Math.abs(this.player.x - enemy.x) <= MONITORING_SCAN_HALF_WIDTH;
        const scanProgress = Math.round(
          clamp(1 - enemy.confirmationTime / MONITORING_SCAN_TIME, 0, 1) * 100,
        );
        const classification = this.level.id === "monitoring" && enemy.confirmationTime > 0
          ? alignedForScan
            ? { label: `SCAN ${scanProgress}% · HOLD`, color: "#70c7ff" }
            : { label: "UNRESOLVED · ALIGN BELOW", color: "#f4c44f" }
          : { label: "CONFIRMED SPOOF", color: "#ff8b83" };
        this.pixelText(
          context,
          classification.label,
          x,
          y - enemy.radius - 8,
          classification.color,
          "center",
          6,
        );
      }
      return;
    }

    context.save();
    context.translate(x, y);
    context.fillStyle = enemy.kind === "armored" ? "#8b6a70" : this.level.theme.hazard;
    const wing = enemy.kind === "scout" ? 8 : enemy.kind === "wing" ? 12 : 14;
    context.beginPath();
    context.moveTo(0, 10);
    context.lineTo(-wing, -7);
    context.lineTo(-5, -4);
    context.lineTo(0, -12);
    context.lineTo(5, -4);
    context.lineTo(wing, -7);
    context.closePath();
    context.fill();
    context.strokeStyle = "#23080b";
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = "#fff0e6";
    context.fillRect(-2, -4, 4, 5);
    context.fillStyle = "#ffb43c";
    context.fillRect(-2, 9, 4, 5);
    context.restore();
    if (enemy.age < 1.2) {
      this.pixelText(context, "CONFIRMED SPOOF", x, y - enemy.radius - 7, "#ff8b83", "center", 6);
    }
  }

  private drawBoss(context: CanvasRenderingContext2D, enemy: Enemy) {
    const x = Math.round(enemy.x);
    const y = Math.round(enemy.y);
    const health = enemy.hp / enemy.maxHp;
    const firing = enemy.fireTimer > 0 && enemy.fireTimer < 0.32;
    const base = this.sprites.boss.base;
    if (base) {
      const idleFrame: Record<LevelDefinition["id"], string> = {
        setup: "idle",
        alignment: "copies-orbit",
        enforcement: "shielded",
        monitoring: "idle",
      };
      const attackFrame: Record<LevelDefinition["id"], string> = {
        setup: "clamp-fire",
        alignment: "radial-fire",
        enforcement: "gun-deck-fire",
        monitoring: "rotating-fire",
      };
      const exposedFrame: Record<LevelDefinition["id"], string> = {
        setup: "core-exposed",
        alignment: "core-exposed",
        enforcement: "core-exposed",
        monitoring: "core-exposed",
      };
      const frameId = health < 0.25
        ? "critical-damage"
        : health < 0.58
          ? exposedFrame[this.level.id]
          : firing
            ? attackFrame[this.level.id]
            : idleFrame[this.level.id];
      drawSpriteFrameScaled(context, base, frameId, x, y, 104, 82);
    } else {
      context.fillStyle = "#3c4654";
      context.fillRect(x - 28, y - 17, 56, 31);
      context.fillStyle = this.level.theme.hazard;
      context.fillRect(x - 5, y - 10, 10, 18);
    }

    const parts = this.sprites.boss.parts;
    if (parts) {
      const telegraph = firing && Math.floor(enemy.age * 14) % 2 === 0;
      if (this.level.id === "setup") {
        const clampState = health < 0.3 ? "damaged" : telegraph ? "telegraph" : firing ? "fire" : "idle";
        drawSpriteFrameScaled(context, parts, `left-clamp-${clampState}`, x - 27, y + 4, 43, 34);
        drawSpriteFrameScaled(context, parts, `right-clamp-${clampState}`, x + 27, y + 4, 43, 34);
        drawSpriteFrameScaled(context, parts, firing ? "crane-sweep" : "crane-idle", x, y - 20, 45, 31);
        if (firing) drawSpriteFrameScaled(context, parts, telegraph ? "beam-grow" : "beam-full", x, y + 25, 104, 22);
      } else if (this.level.id === "alignment") {
        drawSpriteFrameScaled(context, parts, firing ? "emitter-fire" : "emitter-orbit", x - 27, y, 31, 31);
        drawSpriteFrameScaled(context, parts, firing ? "emitter-fire" : "emitter-idle", x + 27, y, 31, 31, true);
        drawSpriteFrameScaled(context, parts, health < 0.58 ? "true-core-vulnerable" : "false-core-pulse", x, y, 42, 42);
        if (firing) drawSpriteFrameScaled(context, parts, telegraph ? "scan-medium" : "scan-full", x, y, 78, 78);
      } else if (this.level.id === "enforcement") {
        const generatorState = enemy.armor === 0 ? "exposed" : telegraph ? "telegraph" : "shielded";
        drawSpriteFrameScaled(context, parts, `left-generator-${generatorState}`, x - 28, y, 37, 37);
        drawSpriteFrameScaled(context, parts, `right-generator-${generatorState}`, x + 28, y, 37, 37);
        drawSpriteFrameScaled(context, parts, firing ? "gun-deck-fire" : "gun-deck-idle", x, y + 13, 38, 34);
        if (enemy.armor > 0) {
          context.save();
          context.globalAlpha = 0.36 + (enemy.armor / Math.max(1, enemy.maxArmor)) * 0.2;
          drawSpriteFrameScaled(
            context,
            parts,
            enemy.armor < enemy.maxArmor || firing ? "barrier-crack" : "barrier-full",
            x,
            y,
            112,
            64,
          );
          context.restore();
        }
      } else {
        drawSpriteFrameScaled(context, parts, firing ? "hostile-a-fire" : "hostile-a-scan", x - 23, y - 6, 38, 38);
        drawSpriteFrameScaled(context, parts, health < 0.5 ? "hostile-b-split" : "hostile-b-scan", x + 23, y - 6, 38, 38);
        drawSpriteFrameScaled(context, parts, "vendor-verified", x, y + 19, 29, 29);
        if (firing) drawSpriteFrameScaled(context, parts, telegraph ? "beam-quarter" : "beam-full", x, y + 9, 108, 60);
      }
    }
    this.pixelText(context, this.level.bossName.toUpperCase(), x, y - 42, "#ff8b83", "center", 7);
  }

  private drawTraffic(context: CanvasRenderingContext2D, item: Traffic) {
    if (!item.alive) return;
    const x = Math.round(item.x);
    const y = Math.round(item.y);
    const legitimate = item.status === "legitimate";
    const atlas = legitimate ? this.sprites.traffic.legitimate : this.sprites.traffic.unknown;
    if (atlas) {
      let frameId: string;
      if (legitimate) {
        frameId = Math.floor(item.age * 6) % 2 === 0 ? "cruise-a" : "cruise-b";
      } else if (item.scan > 0) {
        const scanFrame = Math.min(4, Math.max(1, Math.ceil((item.scan / 0.7) * 4)));
        frameId = `scan-${scanFrame}`;
      } else {
        frameId = Math.floor(item.age * 6) % 2 === 0 ? "unresolved-a" : "unresolved-b";
      }
      drawSpriteFrameScaled(context, atlas, frameId, x, y, 30, 30);
    } else {
      context.save();
      context.translate(x, y);
      context.fillStyle = legitimate ? "#55dc84" : "#ffd65a";
      context.beginPath();
      context.moveTo(0, 10);
      context.lineTo(-8, -5);
      context.lineTo(-3, -2);
      context.lineTo(0, -10);
      context.lineTo(3, -2);
      context.lineTo(8, -5);
      context.closePath();
      context.fill();
      context.strokeStyle = legitimate ? "#0b4220" : "#6c4a00";
      context.lineWidth = 2;
      context.stroke();
      context.restore();
    }
    if (item.status === "unknown") {
      const progress = clamp(item.scan / 0.7, 0, 1);
      context.strokeStyle = "#ffd65a";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(x, y, 13 + progress * 5, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      context.stroke();
      this.pixelText(context, progress > 0 ? `SCAN ${Math.round(progress * 100)}%` : "UNKNOWN · SCAN", x, y - 17, "#ffd65a", "center", 6);
    } else if (item.age < 1.2) {
      this.pixelText(context, "KNOWN SENDER", x, y - 17, "#74e59a", "center", 6);
    }
  }

  private drawPickup(context: CanvasRenderingContext2D, pickup: Pickup) {
    if (!pickup.alive) return;
    const colors: Record<PickupKind, string> = {
      power: "#78b8f3",
      spread: "#a58cff",
      rail: "#f2f6fa",
      bomb: "#ffd65a",
      shield: "#55dc84",
      life: "#ff7a72",
      report: "#9ac7ff",
    };
    const x = Math.round(pickup.x);
    const y = Math.round(pickup.y);
    const alternate = Math.floor(pickup.age * 7) % 2 === 0 ? "a" : "b";
    let atlas = this.sprites.pickups.weapons;
    let frameId = `twin-hover-${alternate}`;
    if (pickup.kind === "power" && this.level.id === "setup") {
      atlas = this.sprites.pickups.core;
      frameId = `connection-hover-${alternate}`;
    } else if (pickup.kind === "spread" || pickup.kind === "rail" || pickup.kind === "report") {
      frameId = `${pickup.kind}-hover-${alternate}`;
    } else if (pickup.kind === "bomb" || pickup.kind === "shield" || pickup.kind === "life") {
      atlas = this.sprites.pickups.core;
      frameId = `${pickup.kind}-hover-${alternate}`;
    }
    if (atlas) {
      drawSpriteFrameScaled(context, atlas, frameId, x, y, 30, 30);
      const labels: Record<PickupKind, string> = {
        power: this.level.id === "setup" ? "CONNECT" : "TWIN",
        spread: "SPREAD",
        rail: "RAIL",
        bomb: "BOMB",
        shield: "SHIELD",
        life: "LIFE +1",
        report: "REPORT",
      };
      this.pixelText(context, labels[pickup.kind], x, y - 15, colors[pickup.kind], "center", 6);
      return;
    }
    context.fillStyle = "#031323";
    context.fillRect(x - 7, y - 7, 14, 14);
    context.strokeStyle = colors[pickup.kind];
    context.lineWidth = 2;
    context.strokeRect(x - 7, y - 7, 14, 14);
    context.fillStyle = colors[pickup.kind];
    context.fillRect(x - 2, y - 5, 4, 10);
    context.fillRect(x - 5, y - 2, 10, 4);
    this.pixelText(context, pickup.kind.toUpperCase(), x, y - 11, colors[pickup.kind], "center", 6);
  }

  private drawBullet(context: CanvasRenderingContext2D, bullet: Bullet) {
    if (!bullet.alive) return;
    if (bullet.visual === "rail" && this.sprites.railProjectiles) {
      const level = clamp(bullet.level, 1, 3);
      const phase = Math.floor(this.elapsed * 18) % 2 === 0 ? "a" : "b";
      drawSpriteFrameScaled(
        context,
        this.sprites.railProjectiles,
        `rail-${level}-fly-${phase}`,
        bullet.x,
        bullet.y,
        14 + level * 2,
        22 + level * 3,
      );
      return;
    }
    if (bullet.hostile && bullet.hostileStyle) {
      const x = Math.round(bullet.x);
      const y = Math.round(bullet.y);
      context.save();
      if (bullet.hostileStyle === "clamp") {
        context.fillStyle = "#ff9b42";
        context.fillRect(x - 2, y - 6, 4, 12);
        context.fillStyle = "#fff0b5";
        context.fillRect(x - 1, y - 4, 2, 8);
      } else if (bullet.hostileStyle === "mirror") {
        context.translate(x, y);
        context.rotate(Math.PI / 4);
        context.fillStyle = "#6fe8ff";
        context.fillRect(-4, -4, 8, 8);
        context.fillStyle = "#e9fbff";
        context.fillRect(-2, -2, 4, 4);
      } else if (bullet.hostileStyle === "lance") {
        context.fillStyle = "#ff3f52";
        context.fillRect(x - 3, y - 9, 6, 18);
        context.fillStyle = "#ffd0ba";
        context.fillRect(x - 1, y - 7, 2, 14);
      } else {
        context.strokeStyle = "#7dff88";
        context.lineWidth = 2;
        context.beginPath();
        context.arc(x, y, 5, 0, Math.PI * 2);
        context.stroke();
        context.fillStyle = "#dfffe2";
        context.fillRect(x - 1, y - 1, 3, 3);
      }
      context.restore();
      return;
    }
    context.fillStyle = bullet.hostile ? "#ff5b55" : bullet.damage >= 3 ? "#ffffff" : "#6fb7ff";
    const width = bullet.damage >= 3 ? 4 : 3;
    context.fillRect(Math.round(bullet.x - width / 2), Math.round(bullet.y - 4), width, 8);
  }

  private drawBombProjectile(context: CanvasRenderingContext2D, bomb: BombProjectile) {
    const x = Math.round(bomb.x);
    const y = Math.round(bomb.y);
    context.save();
    context.fillStyle = "#160d03";
    context.fillRect(x - 5, y - 5, 10, 10);
    context.strokeStyle = "#ffd65a";
    context.lineWidth = 2;
    context.strokeRect(x - 5, y - 5, 10, 10);
    context.fillStyle = "#fff5b2";
    context.fillRect(x - 1, y - 7, 2, 3);
    context.fillStyle = "#ff8a3d";
    context.fillRect(x - 2, y - 2, 4, 4);
    context.restore();
  }

  private drawBombExplosion(context: CanvasRenderingContext2D, explosion: BombExplosion) {
    const progress = Math.min(1, explosion.age / 0.48);
    const radius = 18 + progress * 76;
    context.save();
    context.globalAlpha = Math.max(0, 0.85 - progress * 0.8);
    context.strokeStyle = progress < 0.45 ? "#fff5b2" : "#ff8a3d";
    context.lineWidth = progress < 0.35 ? 4 : 2;
    context.beginPath();
    context.arc(Math.round(explosion.x), Math.round(explosion.y), Math.round(radius), 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = Math.max(0, 0.4 - progress * 0.38);
    context.fillStyle = "#ff6c63";
    context.beginPath();
    context.arc(Math.round(explosion.x), Math.round(explosion.y), Math.round(radius * 0.62), 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  private drawDestroyedEnemy(context: CanvasRenderingContext2D, destroyed: DestroyedEnemy) {
    const atlas = this.sprites.enemies[destroyed.kind];
    if (!atlas) return;
    const frameCount = destroyed.kind === "scout" ? 8 : 6;
    const frame = Math.min(frameCount, Math.floor((destroyed.age / 0.52) * frameCount) + 1);
    const size = { scout: 38, wing: 43, jammer: 46, armored: 50 }[destroyed.kind];
    drawSpriteFrameScaled(context, atlas, `destroy-${frame}`, destroyed.x, destroyed.y, size, size);
  }

  private drawImpact(context: CanvasRenderingContext2D, impact: ImpactEffect) {
    const atlas = this.sprites.railProjectiles;
    if (!atlas) return;
    const late = impact.age > 0.14;
    const frameId = impact.armor && !late
      ? "armor-pierce-flash"
      : `rail-${impact.level}-${late ? "fade" : "impact"}`;
    drawSpriteFrameScaled(context, atlas, frameId, impact.x, impact.y, impact.armor ? 34 : 27, impact.armor ? 34 : 27);
  }

  private drawBossDefeat(context: CanvasRenderingContext2D) {
    const animation = this.bossDefeat;
    const atlas = this.sprites.boss.destruction;
    if (!animation || !atlas) return;
    const frame = Math.min(12, Math.floor((animation.age / 1.28) * 12) + 1);
    drawSpriteFrameScaled(context, atlas, `destroy-${frame}`, animation.x, animation.y, 108, 88);
  }

  private drawMilestoneEffect(context: CanvasRenderingContext2D) {
    const effect = this.milestoneEffect;
    const atlas = this.sprites.learningEffects;
    if (!effect || !atlas) return;
    const frame = Math.min(4, Math.floor((effect.age / 1.28) * 4) + 1);
    const prefix = {
      setup: "publish",
      alignment: "alignment",
      enforcement: "policy",
      monitoring: "monitor",
    }[this.level.id];
    drawSpriteFrameScaled(context, atlas, `${prefix}-${frame}`, effect.x, effect.y, 76, 76);
  }

  private pixelText(
    context: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    color: string,
    align: CanvasTextAlign = "left",
    size = 8,
  ) {
    context.save();
    context.font = `700 ${size}px "Signal Pixel Text", monospace`;
    context.textAlign = align;
    context.textBaseline = "middle";
    context.fillStyle = "#020710";
    context.fillText(text, Math.round(x + 1), Math.round(y + 1));
    context.fillStyle = color;
    context.fillText(text, Math.round(x), Math.round(y));
    context.restore();
  }
}
