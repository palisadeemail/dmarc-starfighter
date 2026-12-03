"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent, PointerEvent as ReactPointerEvent } from "react";
import { track } from "@/lib/analytics";
import { AudioManager } from "./AudioManager";
import { LEVELS, SPEAKERS } from "./content";
import { CHAPTER_BACKGROUND_URLS, EMPTY_GAME_ASSETS, preloadGameAssets } from "./gameAssets";
import type { GameAssetLibrary } from "./gameAssets";
import { GameRuntime } from "./GameRuntime";
import ScanCta from "./ScanCta";
import {
  CAMPAIGN_STARTING_LIVES,
  LEVEL_SCORE_PAR,
  chapterClearBonus,
  cumulativeCampaignScore,
  isCampaignRunComplete,
  livesForNextChapter,
  rankForScore,
  recordLevelCompletion,
} from "./rules";
import {
  ensureSocialProfile,
  finishVerifiedRun,
  getLeaderboard,
  saveSocialProfile,
  startVerifiedRun,
  writeSocialProfile,
} from "./socialClient";
import { LeaderboardScreen } from "./SocialSystems";
import styles from "./game.module.css";
import {
  BOARD_SCOPES,
  normalizePilotName,
  type BoardScope,
  type LeaderboardEntry,
  type PublicScoreCard,
  type RunFinishResponse,
  type RunSession,
  type SocialProfile,
} from "./socialTypes";
import type {
  HudSnapshot,
  LevelDefinition,
  LevelResult,
  MilestoneDefinition,
  SavedProgress,
  ScreenId,
  ScriptLine,
  SpeakerId,
} from "./types";

const SAVE_KEY = "dmarc-starfighter:v1";
// Version 2 deliberately asks returning players once more: browser audio
// playback now uses a native media element, which must be started from a
// current player gesture after a page reload.
const MUSIC_CONSENT_VERSION = 2;
const PLAYER_BOMB_SLOTS = [0, 1, 2, 3, 4] as const;
// Game-over cinematic beats. The hold is long enough to read the taunt and let
// the sting breathe, but any input after the arm delay skips straight to the
// score entry underneath.
const GAME_OVER_HOLD_MS = 5200;
const GAME_OVER_SKIP_ARM_MS = 800;
const GAME_OVER_EXIT_MS = 900;

const DEFAULT_SAVE: SavedProgress = {
  version: 1,
  unlockedLevel: 0,
  bestScoreByLevel: {},
  soundEnabled: false,
  musicPreferenceSet: false,
  musicConsentVersion: 0,
  reducedMotion: false,
  rollDoubleTap: true,
  controlsSeen: false,
};

const EMPTY_HUD: HudSnapshot = {
  score: 0,
  highScore: 0,
  chain: 1,
  lives: CAMPAIGN_STARTING_LIVES,
  weapon: "twin",
  weaponLevel: 1,
  bombs: 1,
  shield: 0,
  rolling: false,
  rollReady: true,
  rollCooldown: 0,
  wave: 1,
  objective: "CLEAR CONFIRMED SPOOFS",
  threats: 0,
  bossClearance: "none",
  bossName: null,
  bossHp: 0,
  bossMaxHp: 0,
  bossIntro: false,
  bossApproach: false,
};

type ImpactState = {
  message: string;
  tone: "info" | "good" | "danger";
};

type WorldSubmission = {
  state: "idle" | "verifying" | "verified" | "local";
  message: string;
  response: RunFinishResponse | null;
};

type ScoreClaimState = "idle" | "claiming" | "claimed";

const EMPTY_BOARDS: Record<BoardScope, LeaderboardEntry[]> = { "all-time": [], daily: [] };

const EMPTY_SUBMISSION: WorldSubmission = { state: "idle", message: "", response: null };

type TouchControl = "left" | "right" | "up" | "down" | "fire";
type MovementControl = Exclude<TouchControl, "fire">;

const MOVEMENT_CONTROLS: MovementControl[] = ["left", "right", "up", "down"];
const SYNTHWAVE_SCENE_SCREENS = new Set<ScreenId>([
  "splash",
  "title",
  "controls",
  "flight",
  "comms",
  "uad",
  "milestone",
  "results",
  "epilogue",
]);
const PLAYER_LIFE_SLOTS = [0, 1, 2, 3, 4] as const;
/* The title screen is the only place a first-time visitor sees the whole DMARC
   arc at once, so each chapter names its real stage and the real mechanic that
   stage turns on. `stage` matches the chapter titles in content.ts, so the
   promise made here is the promise the campaign keeps. */
const CAMPAIGN_STEPS = [
  {
    stage: "SETUP",
    tag: "p=none",
    detail: "Publish one DNS record. Nothing is blocked yet.",
  },
  {
    stage: "ALIGNMENT",
    tag: "SPF or DKIM",
    detail: "Reports name your senders. Line them up so real mail passes.",
  },
  {
    stage: "ENFORCEMENT",
    tag: "p=quarantine → p=reject",
    detail: "Raise the policy. Spoofed mail gets junked, then rejected.",
  },
  {
    stage: "MONITORING",
    tag: "read the reports",
    detail: "New senders keep appearing. Keep reading the reports.",
  },
] as const;
const EPILOGUE_FRAMES = [
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-01-victory-v1.png`,
    imageAlt: "The three-booster star fighter clears the last hostile signals as the domain shield forms around the monitoring base",
  },
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-02-homecoming-v1.png`,
    imageAlt: "The five-person crew returns to the restored orbital monitoring station after the final battle",
  },
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-03-dmarc-loop-v1.png`,
    imageAlt: "The crew reviews the completed DMARC loop: connect the domain, align legitimate senders, enforce protection, and keep monitoring",
  },
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-04-crew-celebration-v1.png`,
    imageAlt: "The crew celebrates together while the protected monitoring station glows behind them",
  },
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-05-domain-defended-v1.png`,
    imageAlt: "Verified sender ships travel safely inside the domain shield while spoof attacks are blocked outside",
  },
  {
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/epilogue/domain-secured-celebration/frame-06-patrol-continues-v1.png`,
    imageAlt: "The full crew celebrates as the star fighter launches to continue monitoring the secured domain",
  },
] as const;
const MILESTONE_FRAME_GAP_MS = 900;
const MILESTONE_FRAME_DURATION_MS = 1_200;
const MILESTONE_UI_REVEAL_BUFFER_MS = 100;
const MISSION_TECHNICAL_TERMS = [
  "DMARC",
  "SPF",
  "DKIM",
  "p=none",
  "p=quarantine",
  "p=reject",
  "rua",
  "starbase.domain",
  "MailBridge",
] as const;
const MISSION_TECHNICAL_TERM_SET = new Set(MISSION_TECHNICAL_TERMS.map((term) => term.toLowerCase()));
const MISSION_TECHNICAL_TERM_PATTERN = /(p=(?:none|quarantine|reject)|DMARC|SPF|DKIM|rua|starbase\.domain|MailBridge)/gi;

function milestoneCinematicDurationMs(frameCount: number) {
  return Math.max(0, frameCount - 1) * MILESTONE_FRAME_GAP_MS
    + MILESTONE_FRAME_DURATION_MS
    + MILESTONE_UI_REVEAL_BUFFER_MS;
}

type ChapterStoryVisual = {
  code: string;
  world: string;
  signal: string;
  material: string;
  cue: string;
  accent: string;
  secondary: string;
  surface: string;
};

const CHAPTER_STORY_VISUALS: Record<LevelDefinition["id"], ChapterStoryVisual> = {
  setup: {
    code: "CB-01",
    world: "CINDERBELT SALVAGE ORBIT",
    signal: "DMARC RADAR",
    material: "RUST PLATE · DOCK LIGHTS",
    cue: "DOMAIN BEACON DARK",
    accent: "#e57b27",
    secondary: "#58cadd",
    surface: "#1b0d08",
  },
  alignment: {
    code: "MR-02",
    world: "MERIDIAN RELAY NETWORK",
    signal: "AUTH PAIR",
    material: "CERAMIC · CRYSTAL SIGNAL",
    cue: "SENDER IDENTITY MISMATCH",
    accent: "#829ff5",
    secondary: "#bf62dd",
    surface: "#080b2b",
  },
  enforcement: {
    code: "OC-03",
    world: "OBSIDIAN POLICY CITADEL",
    signal: "POLICY GATE",
    material: "BASALT · SIGNAL RED",
    cue: "ENFORCEMENT WINDOW OPEN",
    accent: "#eb3947",
    secondary: "#e9b435",
    surface: "#190609",
  },
  monitoring: {
    code: "AO-04",
    world: "AURIC WATCH NETWORK",
    signal: "REPORT WATCH",
    material: "BRASS · AMBER OPTICS",
    cue: "THREE SIGNALS DETECTED",
    accent: "#d2a13f",
    secondary: "#3d9fcf",
    surface: "#181005",
  },
};

export const LEVEL_MILESTONES: Partial<Record<LevelDefinition["id"], MilestoneDefinition>> = {
  setup: {
    chapterLabel: "STEP 1 COMPLETE · MONITORING ACTIVATED",
    title: "DMARC Monitoring Activated",
    takeaway:
      "The DNS record lets participating receivers send aggregate reports for starbase.domain to the DMARC software. p=none asks for no enforcement yet.",
    status: "REPORT REQUEST PUBLISHED · NO ENFORCEMENT",
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-06-online-v3.png`,
    imageAlt:
      "The starbase.domain beacon connecting to the DMARC reporting network above the orbital shipyard",
    frames: [
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-01-offline-v3.png`,
        imageAlt:
          "The dark DMARC reporting station waiting offline above the domain while the star fighter approaches",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-02-targeting-v3.png`,
        imageAlt:
          "The star fighter targets the domain's offline reporting station before publishing the DNS record",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-03-link-forming-v3.png`,
        imageAlt:
          "A blue reporting signal begins linking starbase.domain to the DMARC monitoring station",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-04-handshake-v3.png`,
        imageAlt:
          "The published DNS record reaches the station and starts the reporting link",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-05-power-cascade-v3.png`,
        imageAlt:
          "Blue and green power spreads through the station as DMARC monitoring starts",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/setup-domain-link/frame-06-online-v3.png`,
        imageAlt:
          "The DMARC monitoring station is ready to receive aggregate reports for starbase.domain",
      },
    ],
  },
  alignment: {
    chapterLabel: "STEP 2 COMPLETE · SENDERS VERIFIED",
    title: "Authorized Senders Aligned",
    takeaway:
      "DMARC passes when either SPF or DKIM passes and its domain aligns with the domain users see in the From address. Verify a sender before treating a failure as an attack.",
    status: "AUTHORIZED SENDERS ALIGNED",
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-identified-v1.png`,
    imageAlt:
      "The verified mail fleet glowing green as aligned sender routes converge on starbase.domain",
    frames: [
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-cinematic/frame-01-unverified-v1.png`,
        imageAlt:
          "Authorized and unknown mail ships wait for their authentication routes to be checked against starbase.domain",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-cinematic/frame-02-scanning-v1.png`,
        imageAlt:
          "The DMARC scanner traces SPF and DKIM routes from each sender toward the visible From domain",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-cinematic/frame-03-verifying-v1.png`,
        imageAlt:
          "Known senders begin turning green while two remaining mail routes are still being verified",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-cinematic/frame-04-locking-v1.png`,
        imageAlt:
          "The final two authorized senders gain partial green alignment rings as their routes lock onto starbase.domain",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-cinematic/frame-05-aligned-v1.png`,
        imageAlt:
          "All authorized sender routes turn green and converge on starbase.domain",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/alignment-senders-identified-v1.png`,
        imageAlt:
          "The authorized sender fleet glows green with every verified route aligned",
      },
    ],
  },
  enforcement: {
    chapterLabel: "STEP 3 COMPLETE · DOMAIN GATE RAISED",
    title: "Policy Enforcement Active",
    takeaway:
      "After legitimate senders pass, a cautious rollout can raise policy. p=reject asks receivers to reject failures, but each receiver makes the final decision.",
    status: "POLICY GATE RAISED · p=reject REQUESTED",
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-enforced-v1.png`,
    imageAlt:
      "A bright defensive gate protecting the starbase.domain mail fleet while hostile spoof ships are turned away",
    frames: [
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-cinematic/frame-01-gate-offline-v1.png`,
        imageAlt:
          "The domain's policy gate stands offline while friendly mail and hostile spoof ships approach",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-cinematic/frame-02-gate-rising-v1.png`,
        imageAlt:
          "An amber policy shield rises across the gate after the authorized mail routes are confirmed ready",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-cinematic/frame-03-shield-impact-v1.png`,
        imageAlt:
          "Hostile spoof ships strike the policy shield while authorized green mail remains protected inside",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-cinematic/frame-04-stabilizing-v1.png`,
        imageAlt:
          "Impact ripples fade as the amber policy shield stabilizes around the authorized mail corridor",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-cinematic/frame-05-policy-lock-v1.png`,
        imageAlt:
          "The policy gate locks into place and rejected spoof ships begin turning away",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/enforcement-policy-enforced-v1.png`,
        imageAlt:
          "The fully active p=reject policy gate protects authorized mail and turns hostile spoof ships away",
      },
    ],
  },
  monitoring: {
    chapterLabel: "STEP 4 COMPLETE · MONITORING CONTINUES",
    title: "Constant Watch Active",
    takeaway:
      "Keep reviewing new reports: repair legitimate sender changes, contain confirmed spoofing, and investigate unknown failures.",
    status: "REPORT WATCH ACTIVE",
    image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-06-v1.png`,
    imageAlt:
      "The repaired vendor route runs green while new report packets reach the active DMARC monitoring array",
    frames: [
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-01-v1.png`,
        imageAlt:
          "The Signal Hydra appears as three linked incidents: a red spoof attack, an amber authorized-vendor authentication fault, and a violet unknown DMARC failure",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-02-v1.png`,
        imageAlt:
          "DMARC report scans expose the differences between the confirmed spoof, the known vendor's authentication break, and the still-unknown failure",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-03-v1.png`,
        imageAlt:
          "Mason's fighter contains the confirmed spoof head while shielding the authorized vendor mail route from friendly fire",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-04-v1.png`,
        imageAlt:
          "The crew repairs the vendor's email authentication and its mail ship returns to a green aligned route",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-05-v1.png`,
        imageAlt:
          "The Signal Hydra incident is resolved as the vendor route runs green, the unknown becomes evidence packets, and the DMARC radar keeps watch",
      },
      {
        image: `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-06-v1.png`,
        imageAlt:
          "Fresh report packets rise into the active radar while the DMARC monitoring array continues its constant watch",
      },
    ],
  },
};

const MILESTONE_GUIDES: Record<LevelDefinition["id"], { speaker: SpeakerId; message: string }> = {
  setup: { speaker: "tess", message: "Reports can reach the DMARC monitor now. Next, verify the services that send email for your domain." },
  alignment: { speaker: "rae", message: "The known senders are aligned. Next, use the clean report data to choose your policy." },
  enforcement: { speaker: "owen", message: "Protection is on. Keep reading the reports so a future sender change does not create a new failure." },
  monitoring: { speaker: "mia", message: "The domain is protected. Monitoring continues so new senders and threats can be reviewed quickly." },
};

function MissionBriefing({ text }: { text: string }) {
  return text.split(MISSION_TECHNICAL_TERM_PATTERN).map((part, index) => (
    MISSION_TECHNICAL_TERM_SET.has(part.toLowerCase())
      ? <span className={styles.missionKeyword} translate="no" key={`${part}-${index}`}>{part}</span>
      : part
  ));
}

function PixelHeart({ filled }: { filled: boolean }) {
  return (
    <svg
      className={filled ? styles.lifeHeartActive : styles.lifeHeartEmpty}
      viewBox="0 0 16 14"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={styles.lifeHeartOutline}
        d="M2 0h4v2h4V0h4v2h2v6h-2v2h-2v2h-2v2H6v-2H4v-2H2V8H0V2h2V0Z"
      />
      <path
        className={styles.lifeHeartCore}
        d="M2 2h4v2h4V2h4v6h-2v2h-2v2H6v-2H4V8H2V2Z"
      />
      <path className={styles.lifeHeartShade} d="M12 4h2v4h-2v2h-2v2H8V9h2V7h2V4Z" />
      <path className={styles.lifeHeartShine} d="M3 3h3v2H4v2H2V4h1V3Z" />
    </svg>
  );
}

function PlayerLifeMeter({ lives, compact = false }: { lives: number; compact?: boolean }) {
  const remainingLives = Math.max(0, Math.min(PLAYER_LIFE_SLOTS.length, lives));
  return (
    <span
      className={`${styles.lifeMeter} ${compact ? styles.lifeMeterCompact : ""}`}
      role="img"
      aria-label={`${remainingLives} of ${PLAYER_LIFE_SLOTS.length} lives remaining`}
    >
      {PLAYER_LIFE_SLOTS.map((slot) => (
        <PixelHeart filled={slot < remainingLives} key={slot} />
      ))}
    </span>
  );
}

function PixelBomb({ filled }: { filled: boolean }) {
  return (
    <svg
      className={filled ? styles.bombIconActive : styles.bombIconEmpty}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
    >
      <path className={styles.bombIconOutline} d="M8 0h4v2h2v2h2v3h-2V5h-2v2h1v1h2v5h-2v2h-2v1H4v-1H2v-2H0V9h2V7h2V5h4V0Z" />
      <path className={styles.bombIconBody} d="M4 7h7v2h2v4h-2v2H4v-2H2V9h2V7Z" />
      <path className={styles.bombIconShade} d="M11 9h2v4h-2v2H7v-2h2v-2h2V9Z" />
      <path className={styles.bombIconShine} d="M4 8h3v2H5v2H3V9h1V8Z" />
      <path className={styles.bombIconCap} d="M8 4h4v3H8V4Z" />
      <path className={styles.bombIconFuse} d="M10 0h2v2h2v2h-2V3h-2V0Z" />
      <path className={styles.bombIconSpark} d="M14 0h2v2h-2V0Zm-2 4h2v2h-2V4Z" />
    </svg>
  );
}

function PlayerBombMeter({ bombs, compact = false }: { bombs: number; compact?: boolean }) {
  const remainingBombs = Math.max(0, Math.min(PLAYER_BOMB_SLOTS.length, bombs));
  return (
    <span
      className={`${styles.bombMeter} ${compact ? styles.bombMeterCompact : ""}`}
      role="img"
      aria-label={`${remainingBombs} of ${PLAYER_BOMB_SLOTS.length} signal bombs remaining`}
    >
      {PLAYER_BOMB_SLOTS.map((slot) => (
        <PixelBomb filled={slot < remainingBombs} key={slot} />
      ))}
    </span>
  );
}

function CharacterPortrait({ speaker, label }: { speaker: SpeakerId; label?: string }) {
  const character = SPEAKERS[speaker];
  return (
    <Image
      src={character.portrait}
      alt={label ?? ""}
      fill
      sizes="(max-width: 900px) 70vw, 384px"
      unoptimized
    />
  );
}

function readSave(): SavedProgress {
  if (typeof window === "undefined") return DEFAULT_SAVE;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return DEFAULT_SAVE;
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    if (parsed.version !== 1) return DEFAULT_SAVE;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      bestScoreByLevel: parsed.bestScoreByLevel ?? {},
      unlockedLevel: Math.max(0, Math.min(3, parsed.unlockedLevel ?? 0)),
    };
  } catch {
    return DEFAULT_SAVE;
  }
}

function writeSave(progress: SavedProgress) {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    // Progress persistence is optional; gameplay continues without storage.
  }
}

/**
 * A score link is a link to a result, so it opens on the board rather than on
 * the splash screen. Read during render, which is safe because `GameLoader`
 * mounts this with `ssr: false` - there is no server pass to disagree with.
 */
function opensOnBoard() {
  if (typeof window === "undefined") return false;
  return window.location.pathname.includes(`${import.meta.env.BASE_URL}games/dmarc-starfighter/share/`)
    || new URLSearchParams(window.location.search).get("board") === "1";
}

/**
 * Screen Orientation lock, as much of it as exists.
 *
 * `lock()` is absent from the DOM lib TypeScript ships with, and absent from
 * Safari at runtime, so this narrows to what is actually callable instead of
 * casting the whole object away. It is only ever a bonus on top of immersive
 * mode - a phone that refuses the lock still gets a full screen.
 */
type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: "landscape") => Promise<void>;
  unlock?: () => void;
};

const screenOrientation = (): LockableOrientation | undefined =>
  typeof window === "undefined" ? undefined : (window.screen.orientation as LockableOrientation | undefined);

export default function GameClient({
  // Present when the run behind a /share/<runId> link resolved. Null covers
  // both the plain game route and a share link whose run has aged out.
  sharedCard = null,
}: {
  sharedCard?: PublicScoreCard | null;
}) {
  const [save, setSave] = useState<SavedProgress>(readSave);
  const [audio] = useState(() => new AudioManager(readSave().soundEnabled));
  const [boardLanding] = useState(opensOnBoard);
  const [screen, setScreen] = useState<ScreenId>(() => (boardLanding ? "leaderboard" : "splash"));
  const [levelIndex, setLevelIndex] = useState(0);
  const [hud, setHud] = useState<HudSnapshot>(EMPTY_HUD);
  const [dialogue, setDialogue] = useState<ScriptLine | null>(null);
  const [impact, setImpact] = useState<ImpactState | null>(null);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<LevelResult | null>(null);
  // `LeaderboardScreen` needs a pilot identity to mark "you" on the board, and
  // it is the first screen on a board landing, so the identity cannot wait for
  // the title-screen path that normally mints it.
  const [socialProfile, setSocialProfile] = useState<SocialProfile | null>(
    () => (boardLanding ? ensureSocialProfile() : null),
  );
  const [worldSubmission, setWorldSubmission] = useState<WorldSubmission>(EMPTY_SUBMISSION);
  // One board per scope. The all-time board leads, because a daily board
  // resets every UTC midnight and reads empty for most of the day.
  const [boards, setBoards] = useState<Record<BoardScope, LeaderboardEntry[]>>(EMPTY_BOARDS);
  const [boardScope, setBoardScope] = useState<BoardScope>("all-time");
  const [scoreClaimName, setScoreClaimName] = useState("");
  const [scoreClaimState, setScoreClaimState] = useState<ScoreClaimState>("idle");
  const [shareState, setShareState] = useState<"idle" | "sharing" | "copied" | "failed">("idle");
  // Shown only when copying fails, so the player can still get the link out by
  // hand. The clipboard rejects for reasons the page cannot control - an
  // unfocused document, a denied permission - and a share button that fails
  // with no recoverable link is a dead end.
  const [shareFallbackUrl, setShareFallbackUrl] = useState<string | null>(null);
  const [scoreClaimError, setScoreClaimError] = useState("");
  const [campaignScores, setCampaignScores] = useState<number[]>([0, 0, 0, 0]);
  const [campaignLives, setCampaignLives] = useState(CAMPAIGN_STARTING_LIVES);
  // Arcade continues: a fresh fighter for the current chapter, keeping the
  // campaign score banked by cleared chapters. The count is worn on the final
  // screens - finishing without one is the flex.
  const [continuesUsed, setContinuesUsed] = useState(0);
  const [portraitBlocked, setPortraitBlocked] = useState(false);
  // Mobile presentation. `isFullscreen` tracks the native Fullscreen API and
  // `immersive` tracks our own CSS-only equivalent. Both exist because the
  // native API is not available where it is needed most: iPhone Safari
  // implements no Element.requestFullscreen at all, and embedded webviews
  // silently swallow the request. The prompt used to be hidden wherever the
  // API was missing, which left a phone player with no way to fill the screen
  // - so the opt-in now drives `immersive`, which always works, and the native
  // call rides along as an enhancement.
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [touchDevice, setTouchDevice] = useState(false);
  const [fullscreenHintDismissed, setFullscreenHintDismissed] = useState(false);
  const [soundGateOpen, setSoundGateOpen] = useState(false);
  const [milestoneCinematicComplete, setMilestoneCinematicComplete] = useState(true);
  const [epilogueCinematicComplete, setEpilogueCinematicComplete] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pauseResumeRef = useRef<HTMLButtonElement | null>(null);
  const pauseExitRef = useRef<HTMLButtonElement | null>(null);
  const pauseImmersiveRef = useRef<HTMLButtonElement | null>(null);
  const musicConsentPrimaryRef = useRef<HTMLButtonElement | null>(null);
  const afterSoundChoiceRef = useRef<(() => void) | null>(null);
  const runtimeRef = useRef<GameRuntime | null>(null);
  const runSessionRef = useRef<RunSession | null>(null);
  const fullscreenStageRef = useRef<HTMLDivElement | null>(null);
  const gameRootRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobRef = useRef<HTMLSpanElement | null>(null);
  const joystickControlsRef = useRef<Set<MovementControl>>(new Set());
  const dialogueRef = useRef<ScriptLine | null>(null);
  const impactTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingGameOverResultsRef = useRef(false);
  // The arcade game-over cinematic plays as an overlay above the results
  // screen, so the score-claim flow underneath is never taken away.
  const [gameOverCinematic, setGameOverCinematic] = useState<"idle" | "playing" | "leaving">("idle");
  // "results" is a synthwave scene screen, so losing would otherwise start the
  // upbeat title theme over the game-over screens and silence the lament. This
  // marks the losing route through results so the theme stays out of the way;
  // winning a chapter still lands on results with the theme playing as before.
  const [gameOverAftermath, setGameOverAftermath] = useState(false);
  const gameAssetsRef = useRef<GameAssetLibrary>(EMPTY_GAME_ASSETS);

  const level = LEVELS[levelIndex] ?? LEVELS[0];
  const campaignScoreBeforeChapter = cumulativeCampaignScore(campaignScores.slice(0, levelIndex));
  const savedCampaignScore = cumulativeCampaignScore(campaignScores);
  const displayedCampaignScore = Math.max(
    savedCampaignScore,
    campaignScoreBeforeChapter + (result?.score ?? 0),
  );
  const campaignRunComplete = result
    ? isCampaignRunComplete(levelIndex, LEVELS.length, result.livesLeft)
    : false;
  // The results screen goes two-column only once the board is on it. Before the
  // score is claimed there is nothing to put in the second column, and the claim
  // form wants the full width for its input and button.
  const boardVisible = campaignRunComplete && scoreClaimState === "claimed";
  const briefingLines = level.id === "setup" ? level.story.uad.slice(0, 1) : level.story.uad;
  const milestone = LEVEL_MILESTONES[level.id];
  const milestoneGuide = MILESTONE_GUIDES[level.id];
  const milestoneFrames = milestone?.frames?.length
    ? milestone.frames
    : milestone
      ? [{ image: milestone.image, imageAlt: milestone.imageAlt }]
      : [];
  const displayedMilestoneFrames = save.reducedMotion && milestoneFrames.length > 1
    ? milestoneFrames.slice(-1)
    : milestoneFrames;
  const milestoneIsCinematic = displayedMilestoneFrames.length > 1;
  const milestoneCinematicPlaying = screen === "milestone" && !milestoneCinematicComplete;
  const displayedEpilogueFrames = save.reducedMotion ? EPILOGUE_FRAMES.slice(-1) : EPILOGUE_FRAMES;
  const epilogueCinematicPlaying = screen === "epilogue" && !epilogueCinematicComplete;
  const bossHealthPercent = hud.bossMaxHp > 0
    ? Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100))
    : 0;
  const shieldHealthPercent = Math.max(0, Math.min(100, hud.shield));
  const storyVisual = CHAPTER_STORY_VISUALS[level.id];
  const [storyBackdrop, storyMidground, storyForeground] = CHAPTER_BACKGROUND_URLS[level.id];
  const musicPreferenceConfirmed = save.musicPreferenceSet
    && save.musicConsentVersion >= MUSIC_CONSENT_VERSION;
  // The prompt normally rides on the splash screen. A board landing skips the
  // splash, so it moves to the moment the visitor starts a run - which is the
  // first moment audio would play anyway.
  const musicConsentOpen = (screen === "splash" || soundGateOpen) && !musicPreferenceConfirmed;
  // Landscape is a requirement of two-thumb *play*, not of reading a list of
  // scores. Gating the board on it turned every score link opened on a phone
  // held upright - which is how most of them are opened - into a rotate prompt.
  const portraitGated = portraitBlocked && screen !== "leaderboard";
  const synthwaveSceneScreen = SYNTHWAVE_SCENE_SCREENS.has(screen);
  const synthwaveMusicActive = save.soundEnabled
    && musicPreferenceConfirmed
    && synthwaveSceneScreen
    && !gameOverAftermath;
  const radarOnline = level.id !== "setup"
    || save.unlockedLevel > 0
    || typeof save.bestScoreByLevel.setup === "number";
  const missionStyle = {
    "--mission-backdrop": `url("${storyBackdrop}")`,
    "--mission-midground": `url("${storyMidground}")`,
    "--mission-foreground": `url("${storyForeground}")`,
    "--mission-accent": storyVisual.accent,
    "--story-secondary": storyVisual.secondary,
    "--story-surface": storyVisual.surface,
    "--milestone-accent": storyVisual.accent,
  } as CSSProperties;

  useEffect(() => {
    if (!musicConsentOpen) return;
    const focusFrame = window.requestAnimationFrame(() => musicConsentPrimaryRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(focusFrame);
  }, [musicConsentOpen]);

  // `block: "nearest"` rather than `"start"`: nine call sites run this, several
  // of them on ordinary in-game clicks, and `"start"` scrolls unconditionally -
  // it drags the page down to pin the cabinet's top edge under the header even
  // when the whole cabinet is already on screen. `"nearest"` is a no-op when the
  // element is fully in view and still brings it back when it is not, which is
  // all any of these call sites actually wanted.
  const scrollGameIntoView = useCallback(() => {
    window.requestAnimationFrame(() => gameRootRef.current?.scrollIntoView({ block: "nearest" }));
  }, []);

  const loadAssets = useCallback(async (levelId: (typeof LEVELS)[number]["id"]) => {
    const assets = await preloadGameAssets(levelId);
    gameAssetsRef.current = assets;
    return assets;
  }, []);

  useEffect(() => {
    void loadAssets("setup");
  }, [loadAssets]);

  useEffect(() => {
    let active = true;
    const profile = ensureSocialProfile();
    const readyTimer = window.setTimeout(() => {
      if (active) setSocialProfile(profile);
    }, 0);
    void saveSocialProfile(profile).then((saved) => {
      if (active) setSocialProfile(saved);
    }).catch(() => {
      // The anonymous local profile remains usable if the social service is offline.
    });
    return () => {
      active = false;
      window.clearTimeout(readyTimer);
    };
  }, []);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (screen !== "title" || !canvas) return;

    let disposed = false;
    let previewRuntime: GameRuntime | null = null;
    let directionTimer: ReturnType<typeof setInterval> | null = null;
    let restartTimer: ReturnType<typeof setTimeout> | null = null;
    let direction: "left" | "right" = "right";
    const previewAudio = new AudioManager(false);

    const stopPreview = () => {
      previewRuntime?.stop();
      previewRuntime = null;
      if (directionTimer) clearInterval(directionTimer);
      directionTimer = null;
    };

    const startPreview = async () => {
      const assets = await loadAssets("setup");
      if (disposed) return;
      const restart = () => {
        stopPreview();
        restartTimer = setTimeout(() => void startPreview(), 650);
      };
      const runtime = new GameRuntime(
        canvas,
        LEVELS[0],
        previewAudio,
        {
          onHud: () => undefined,
          onDialogue: () => undefined,
          onImpact: () => undefined,
          onComplete: restart,
          onGameOver: restart,
          onPauseRequest: () => undefined,
          onEscape: () => undefined,
        },
        {
          highScore: 0,
          rollDoubleTap: false,
          reducedMotion: save.reducedMotion,
          previewMode: true,
        },
        assets,
      );
      previewRuntime = runtime;
      runtime.start();
      runtime.setControl("fire", true);
      runtime.setControl(direction, true);
      directionTimer = setInterval(() => {
        if (!previewRuntime) return;
        previewRuntime.setControl(direction, false);
        direction = direction === "right" ? "left" : "right";
        previewRuntime.triggerDedicatedRoll(direction === "right" ? 1 : -1);
        previewRuntime.setControl(direction, true);
      }, 1350);
    };

    void startPreview();
    return () => {
      disposed = true;
      stopPreview();
      if (restartTimer) clearTimeout(restartTimer);
      previewAudio.destroy();
    };
  }, [loadAssets, save.reducedMotion, screen]);

  useEffect(() => {
    dialogueRef.current = dialogue;
    if (!dialogue) return;
    const timer = window.setTimeout(() => setDialogue(null), 3800);
    return () => window.clearTimeout(timer);
  }, [dialogue]);

  useEffect(
    () => () => {
      runtimeRef.current?.stop();
      audio.destroy();
      if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    },
    [audio],
  );

  const requestTitleMusic = useCallback(() => audio.startTitleMusic(), [audio]);

  useEffect(() => {
    if (!synthwaveMusicActive) {
      audio.stopTitleMusic();
      return;
    }
    void requestTitleMusic();
    const startTheme = () => void requestTitleMusic();
    window.addEventListener("pointerdown", startTheme, { once: true });
    window.addEventListener("keydown", startTheme, { once: true });
    return () => {
      window.removeEventListener("pointerdown", startTheme);
      window.removeEventListener("keydown", startTheme);
      audio.stopTitleMusic();
    };
  }, [audio, requestTitleMusic, synthwaveMusicActive]);

  useEffect(() => {
    const portraitPhone = window.matchMedia("(orientation: portrait)");
    const syncOrientation = () => {
      const blocked = portraitPhone.matches;
      setPortraitBlocked(blocked);
      if (blocked && screen === "playing") {
        runtimeRef.current?.setPaused(true);
        setPaused(true);
      } else if (!blocked && screen === "playing") {
        scrollGameIntoView();
      }
    };
    syncOrientation();
    portraitPhone.addEventListener("change", syncOrientation);
    return () => portraitPhone.removeEventListener("change", syncOrientation);
  }, [screen, scrollGameIntoView]);

  useEffect(() => {
    if (paused) pauseResumeRef.current?.focus({ preventScroll: true });
  }, [paused]);

  const showImpact = useCallback((message: string, tone: ImpactState["tone"]) => {
    setImpact({ message, tone });
    if (impactTimerRef.current) clearTimeout(impactTimerRef.current);
    impactTimerRef.current = setTimeout(() => setImpact(null), 2300);
  }, []);

  const togglePause = useCallback(() => {
    setPaused((current) => {
      const next = !current;
      runtimeRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleEscape = useCallback(() => {
    if (dialogueRef.current) {
      setDialogue(null);
      return;
    }
    togglePause();
  }, [togglePause]);

  useEffect(() => {
    if (screen !== "playing" || !canvasRef.current) return;
    const runtime = new GameRuntime(
      canvasRef.current,
      level,
      audio,
      {
        onHud: (nextHud) => setHud({
          ...nextHud,
          score: campaignScoreBeforeChapter + nextHud.score,
        }),
        onDialogue: setDialogue,
        onImpact: showImpact,
        onComplete: (nextResult) => {
          const score = nextResult.score
            + chapterClearBonus(nextResult.livesLeft, nextResult.elapsedSeconds);
          setCampaignLives(livesForNextChapter(nextResult.livesLeft));
          setResult({
            ...nextResult,
            score,
            rank: rankForScore(score, nextResult.livesLeft, LEVEL_SCORE_PAR[level.id]),
            firstTryConsole: true,
          });
          setDialogue(null);
          setPaused(false);
          setMilestoneCinematicComplete(save.reducedMotion);
          setScreen("milestone");
          track("dmarc_game_boss_reached", { level_id: level.id });
          track("dmarc_game_milestone_viewed", { level_id: level.id });
        },
        onGameOver: (nextResult) => {
          setCampaignLives(0);
          setResult(nextResult);
          setDialogue(null);
          setPaused(false);
          pendingGameOverResultsRef.current = true;
          setScreen("results");
          setGameOverAftermath(true);
          // Reduced motion skips the cinematic straight to the score screen, so
          // the lament starts here instead of on the cinematic's way out.
          if (save.reducedMotion) void audio.startGameOverLament();
          else setGameOverCinematic("playing");
          track("dmarc_game_exited", { level_id: level.id, reason: "game_over" });
        },
        onPauseRequest: togglePause,
        onEscape: handleEscape,
      },
      {
        highScore: save.bestScoreByLevel[level.id] ?? 0,
        rollDoubleTap: true,
        reducedMotion: false,
        startingLives: campaignLives,
      },
      gameAssetsRef.current,
    );
    runtimeRef.current = runtime;
    runtime.start();
    track("dmarc_game_level_started", { level_id: level.id, mode: "standard" });
    return () => {
      runtime.stop();
      runtimeRef.current = null;
    };
  }, [audio, campaignLives, campaignScoreBeforeChapter, handleEscape, level, save.bestScoreByLevel, save.reducedMotion, screen, showImpact, togglePause]);

  const persist = useCallback((updater: (previous: SavedProgress) => SavedProgress) => {
    setSave((previous) => {
      const next = updater(previous);
      writeSave(next);
      return next;
    });
  }, []);

  const beginChapter = useCallback((index: number) => {
    setLevelIndex(index);
    setDialogue(null);
    setImpact(null);
    setResult(null);
    setWorldSubmission(EMPTY_SUBMISSION);
    setBoards(EMPTY_BOARDS);
    setScoreClaimState("idle");
    setScoreClaimError("");
    runSessionRef.current = null;
    setScreen("comms");
    scrollGameIntoView();
  }, [scrollGameIntoView]);

  const launchCampaign = useCallback(() => {
    setCampaignScores([0, 0, 0, 0]);
    setCampaignLives(CAMPAIGN_STARTING_LIVES);
    setContinuesUsed(0);
    if (save.controlsSeen) {
      beginChapter(0);
      return;
    }
    setScreen("controls");
    scrollGameIntoView();
  }, [beginChapter, save.controlsSeen, scrollGameIntoView]);

  // Every route into a run passes the sound prompt exactly once. The splash
  // normally asks, but a board landing skips the splash, so the ask moves to
  // the first run - which is the first moment audio would play anyway.
  const withSoundChoice = useCallback((action: () => void) => {
    if (musicPreferenceConfirmed) {
      action();
      return;
    }
    afterSoundChoiceRef.current = action;
    setSoundGateOpen(true);
  }, [musicPreferenceConfirmed]);

  const startCampaign = useCallback(
    () => withSoundChoice(launchCampaign),
    [launchCampaign, withSoundChoice],
  );

  useEffect(() => {
    if (!boardLanding) return;
    track("dmarc_game_leaderboard_opened", {
      from: "share_link",
      shared_run: sharedCard ? "resolved" : "none",
    });
  }, [boardLanding, sharedCard]);

  const enterTitle = useCallback(() => {
    // Starting the title loop inside the explicit Start action satisfies the
    // browser's audio-gesture requirement while keeping the splash itself
    // silent only until the player has interacted or granted sound consent.
    if (synthwaveMusicActive) void requestTitleMusic();
    void audio.unlock().then(() => audio.play("start"));
    setScreen("title");
    scrollGameIntoView();
  }, [audio, requestTitleMusic, scrollGameIntoView, synthwaveMusicActive]);

  useEffect(() => {
    if (screen !== "splash") return;
    const enterWithKeyboard = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== "Enter") return;
      event.preventDefault();
      enterTitle();
    };
    window.addEventListener("keydown", enterWithKeyboard);
    return () => window.removeEventListener("keydown", enterWithKeyboard);
  }, [enterTitle, screen]);

  useEffect(() => {
    if (screen !== "title" || musicConsentOpen) return;
    const startWithKeyboard = (event: KeyboardEvent) => {
      if (event.code !== "Space" && event.key !== "Enter") return;
      event.preventDefault();
      startCampaign();
    };
    window.addEventListener("keydown", startWithKeyboard);
    return () => window.removeEventListener("keydown", startWithKeyboard);
  }, [musicConsentOpen, screen, startCampaign]);

  const confirmControls = () => {
    persist((previous) => ({ ...previous, controlsSeen: true }));
    beginChapter(0);
  };

  const openMissionComms = () => {
    audio.play("comms");
    setScreen("comms");
    scrollGameIntoView();
  };

  // `lives` is an override for the one caller that resets the campaign in the
  // same tick it launches: React has not committed the new campaignLives by
  // then, so the closure would seed the HUD with the count the last run ended
  // on. The runtime itself reads the committed state a frame later.
  const launchChapterGameplay = useCallback(async (index: number, lives?: number) => {
    const nextLevel = LEVELS[index] ?? LEVELS[0];
    const profile = socialProfile ?? ensureSocialProfile();
    if (!socialProfile) setSocialProfile(profile);
    const [, , , session] = await Promise.all([
      audio.unlock(),
      document.fonts.load('700 10px "Signal Pixel Text"'),
      loadAssets(nextLevel.id),
      startVerifiedRun(profile, nextLevel.id).catch(() => null),
    ]);
    setLevelIndex(index);
    setDialogue(null);
    setImpact(null);
    setResult(null);
    setWorldSubmission(EMPTY_SUBMISSION);
    setBoards(EMPTY_BOARDS);
    setScoreClaimState("idle");
    setScoreClaimError("");
    runSessionRef.current = session;
    setHud({
      ...EMPTY_HUD,
      lives: lives ?? campaignLives,
      highScore: save.bestScoreByLevel[nextLevel.id] ?? 0,
      objective: nextLevel.objective.toUpperCase(),
    });
    setPaused(false);
    setDialogue(nextLevel.story.launch);
    setScreen("playing");
    scrollGameIntoView();
    track("dmarc_game_started", { level_id: nextLevel.id });
  }, [audio, campaignLives, loadAssets, save.bestScoreByLevel, scrollGameIntoView, socialProfile]);

  const deploy = useCallback(() => {
    void launchChapterGameplay(levelIndex);
  }, [launchChapterGameplay, levelIndex]);

  // The arcade "another go" - straight back into chapter one, no story beats
  // and no trip through the title screen. Someone who has just played the
  // campaign has seen the briefing; what they want is to fly.
  const playAgain = useCallback(() => {
    setCampaignScores([0, 0, 0, 0]);
    setCampaignLives(CAMPAIGN_STARTING_LIVES);
    setContinuesUsed(0);
    track("dmarc_game_replayed", { from: "results" });
    void launchChapterGameplay(0, CAMPAIGN_STARTING_LIVES);
  }, [launchChapterGameplay]);

  const useContinue = useCallback(() => {
    setContinuesUsed((count) => count + 1);
    setCampaignLives(CAMPAIGN_STARTING_LIVES);
    track("dmarc_game_continue_used", {
      level_id: level.id,
      continues_used: continuesUsed + 1,
    });
    void launchChapterGameplay(levelIndex);
  }, [continuesUsed, launchChapterGameplay, level.id, levelIndex]);

  useEffect(() => {
    if (screen !== "milestone" || milestoneCinematicComplete || save.reducedMotion) return;
    const revealTimer = window.setTimeout(
      () => setMilestoneCinematicComplete(true),
      milestoneIsCinematic ? milestoneCinematicDurationMs(displayedMilestoneFrames.length) : 0,
    );
    return () => window.clearTimeout(revealTimer);
  }, [
    displayedMilestoneFrames.length,
    milestoneCinematicComplete,
    milestoneIsCinematic,
    save.reducedMotion,
    screen,
  ]);

  useEffect(() => {
    if (screen !== "epilogue" || epilogueCinematicComplete || save.reducedMotion) return;
    const revealTimer = window.setTimeout(
      () => setEpilogueCinematicComplete(true),
      milestoneCinematicDurationMs(displayedEpilogueFrames.length),
    );
    return () => window.clearTimeout(revealTimer);
  }, [displayedEpilogueFrames.length, epilogueCinematicComplete, save.reducedMotion, screen]);

  const refreshBoards = useCallback(async (playerId: string) => {
    const [allTime, daily] = await Promise.all([
      getLeaderboard("all-time", playerId).catch(() => null),
      getLeaderboard("daily", playerId).catch(() => null),
    ]);
    setBoards({
      "all-time": allTime?.top.slice(0, 5) ?? [],
      daily: daily?.top.slice(0, 5) ?? [],
    });
  }, []);

  const submitFinalResult = useCallback(async (
    finalResult: LevelResult,
    submissionProfile?: SocialProfile,
  ) => {
    const profile = submissionProfile ?? socialProfile;
    const session = runSessionRef.current;
    if (!profile || !session) {
      setWorldSubmission({
        state: "local",
        message: "SCORE SAVED ON THIS DEVICE · WORLD SIGNAL UNAVAILABLE",
        response: null,
      });
      if (profile) void refreshBoards(profile.playerId);
      return;
    }
    setWorldSubmission({ state: "verifying", message: "VERIFYING WORLD SIGNAL…", response: null });
    try {
      const response = await finishVerifiedRun(profile, session, finalResult);
      const standing = response.standing;
      setWorldSubmission({
        state: "verified",
        message: response.allTimeBestImproved
          ? `NEW PERSONAL BEST · #${standing.position} OF ${standing.totalPilots} ALL TIME · VERIFIED`
          : `#${standing.position} OF ${standing.totalPilots} ALL TIME · VERIFIED`,
        response,
      });
      track("dmarc_game_run_verification_completed", {
        mode: "standard",
        level_id: finalResult.levelId,
        verification_state: response.verification,
        percentile_band: Math.floor(standing.percentile / 10) * 10,
      });
      await refreshBoards(profile.playerId);
    } catch {
      setWorldSubmission({
        state: "local",
        message: "SCORE SAVED ON THIS DEVICE · WORLD POSITION PENDING",
        response: null,
      });
      void refreshBoards(profile.playerId);
    }
  }, [refreshBoards, socialProfile]);

  const showResults = useCallback(() => {
    if (!result) return;
    const profile = socialProfile ?? ensureSocialProfile();
    if (!socialProfile) setSocialProfile(profile);
    const nextScores = [...campaignScores];
    nextScores[levelIndex] = result.score;
    setCampaignScores(nextScores);
    setBoards(EMPTY_BOARDS);
    setBoardScope("all-time");
    const runEnded = isCampaignRunComplete(levelIndex, LEVELS.length, result.livesLeft);
    setScoreClaimName(runEnded && profile.callsignClaimed ? profile.callsign : "");
    setScoreClaimState("idle");
    setScoreClaimError("");
    persist((previous) => recordLevelCompletion(previous, levelIndex, level.id, result.score));
    setScreen("results");
    if (runEnded) void refreshBoards(profile.playerId);
    track("dmarc_game_level_completed", {
      level_id: level.id,
      rank: result.rank,
      score_band: Math.floor(result.score / 2500) * 2500,
    });
  }, [campaignScores, level.id, levelIndex, persist, refreshBoards, result, socialProfile]);

  const claimScore = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!result || !campaignRunComplete || scoreClaimState !== "idle") return;

    let callsign: string;
    try {
      callsign = normalizePilotName(scoreClaimName);
    } catch (error) {
      setScoreClaimError(error instanceof Error ? error.message : "Enter a valid pilot name.");
      return;
    }

    const profile = socialProfile ?? ensureSocialProfile();
    const claimedProfile: SocialProfile = {
      ...profile,
      callsign,
      callsignClaimed: true,
    };
    setScoreClaimState("claiming");
    const syncedProfile = await saveSocialProfile(claimedProfile).catch(() => claimedProfile);
    writeSocialProfile(syncedProfile);
    setSocialProfile(syncedProfile);
    setScoreClaimName(syncedProfile.callsign);
    setScoreClaimError("");
    const campaignResult: LevelResult = {
      ...result,
      score: displayedCampaignScore,
      rank: rankForScore(displayedCampaignScore, result.livesLeft),
    };
    await submitFinalResult(campaignResult, syncedProfile);
    setScoreClaimState("claimed");
    track("dmarc_game_score_claimed", {
      level_id: result.levelId,
      score_band: Math.floor(displayedCampaignScore / 2500) * 2500,
    });
  };

  useEffect(() => {
    if (gameOverCinematic !== "playing") return;
    void audio.startGameOverMusic();
    const dismiss = () => setGameOverCinematic("leaving");
    const holdTimer = window.setTimeout(dismiss, GAME_OVER_HOLD_MS);
    // Arm skip-to-score only after a beat, so the shot that killed the player
    // does not also dismiss the screen they never saw.
    const armTimer = window.setTimeout(() => {
      window.addEventListener("pointerdown", dismiss, { once: true });
      window.addEventListener("keydown", dismiss, { once: true });
    }, GAME_OVER_SKIP_ARM_MS);
    return () => {
      window.clearTimeout(holdTimer);
      window.clearTimeout(armTimer);
      window.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("keydown", dismiss);
    };
  }, [audio, gameOverCinematic]);

  // Leaving the score screen ends the aftermath, whichever way the player goes:
  // retrying drops into "playing", returning to the title into "title".
  useEffect(() => {
    if (!gameOverAftermath || screen === "results") return;
    setGameOverAftermath(false);
    audio.stopGameOverLament(0.35);
  }, [audio, gameOverAftermath, screen]);

  useEffect(() => {
    if (gameOverCinematic !== "leaving") return;
    // The lament fades up through the sting's tail and keeps playing under the
    // score screen, so the aftermath is never silent.
    audio.stopGameOverMusic(GAME_OVER_EXIT_MS / 1000);
    void audio.startGameOverLament();
    const timer = window.setTimeout(() => setGameOverCinematic("idle"), GAME_OVER_EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [audio, gameOverCinematic]);

  useEffect(() => {
    if (!pendingGameOverResultsRef.current || !result) return;
    const handoffTimer = window.setTimeout(() => {
      if (!pendingGameOverResultsRef.current) return;
      pendingGameOverResultsRef.current = false;
      showResults();
    }, 0);
    return () => window.clearTimeout(handoffTimer);
  }, [result, showResults]);

  /**
   * Share the run by copying a link, never through the OS share sheet. A
   * verified submission gives back a shareUrl pointing at /share/<runId>,
   * which carries this player's score card; without one the link is the plain
   * board URL. Either way it opens on the world leaderboard.
   */
  const shareScore = useCallback(async () => {
    if (!result) return;
    const origin = window.location.origin;
    // A verified run has its own score-card URL; both land on the world
    // leaderboard, so the link is always worth following.
    const verifiedUrl = worldSubmission.response?.shareUrl;
    const url = verifiedUrl
      ? new URL(verifiedUrl, origin).toString()
      : `https://www.palisade.email/games/dmarc-starfighter?board=1`;

    setShareState("sharing");
    setShareFallbackUrl(null);
    track("dmarc_game_score_shared", {
      level_id: result.levelId,
      verified: Boolean(verifiedUrl),
      score_band: Math.floor(displayedCampaignScore / 2500) * 2500,
    });

    try {
      // Copy the bare link, never the OS share sheet. Pasted anywhere that
      // unfurls a URL, the score card carries the callsign, score and standing
      // on its own, so wrapping it in a sentence only gets in the way.
      await navigator.clipboard.writeText(url);
      setShareState("copied");
    } catch {
      // The clipboard rejects for reasons the page cannot control - an
      // unfocused document, a denied permission - so hand over the raw link
      // rather than leaving the player at a dead end.
      setShareFallbackUrl(url);
      setShareState("failed");
    }
  }, [displayedCampaignScore, result, worldSubmission.response]);

  useEffect(() => {
    // The failed state persists: it owns the fallback link the player still
    // needs. Only the success states time out.
    if (shareState !== "copied") return;
    const timer = window.setTimeout(() => setShareState("idle"), 2600);
    return () => window.clearTimeout(timer);
  }, [shareState]);

  const toggleSound = () => {
    const enabled = !save.soundEnabled;
    audio.setEnabled(enabled);
    persist((previous) => ({
      ...previous,
      soundEnabled: enabled,
      musicPreferenceSet: true,
      musicConsentVersion: MUSIC_CONSENT_VERSION,
    }));
    if (enabled) {
      if (synthwaveSceneScreen) void requestTitleMusic();
      else void audio.unlock();
    } else {
      audio.stopTitleMusic();
    }
  };

  const chooseSoundPreference = (enabled: boolean) => {
    audio.setEnabled(enabled);
    persist((previous) => ({
      ...previous,
      soundEnabled: enabled,
      musicPreferenceSet: true,
      musicConsentVersion: MUSIC_CONSENT_VERSION,
    }));
    setSoundGateOpen(false);
    const deferred = afterSoundChoiceRef.current;
    afterSoundChoiceRef.current = null;
    deferred?.();
    if (enabled) {
      void requestTitleMusic();
      return;
    }
    audio.stopTitleMusic();
  };

  const flyFromBoard = useCallback(
    (index: number) => withSoundChoice(() => beginChapter(index)),
    [beginChapter, withSoundChoice],
  );

  // Entering is two independent steps, and the CSS one is the one that has to
  // work. `setImmersive(true)` alone already fills the screen everywhere,
  // including iPhone Safari; the native request that follows only adds what
  // CSS cannot do - hiding the browser's own chrome - and is allowed to fail
  // silently, because failing no longer costs the player anything.
  const enterImmersive = useCallback(() => {
    setImmersive(true);
    const stage = fullscreenStageRef.current;
    if (!stage || typeof stage.requestFullscreen !== "function") return;
    void (async () => {
      try {
        // Some embedders swallow the request: the promise neither resolves nor
        // rejects, so a bare await would hang this handler forever. Race it.
        await Promise.race([
          stage.requestFullscreen({ navigationUI: "hide" }),
          new Promise((_, reject) => {
            window.setTimeout(() => reject(new Error("fullscreen timed out")), 1500);
          }),
        ]);
        // Landscape is a hard requirement of two-thumb play, so ask for it
        // while we hold a fullscreen element - the only state in which the
        // lock is permitted. Safari rejects it outright and Firefox has it
        // behind a flag, hence the catch: it is a bonus, never a dependency.
        await screenOrientation()?.lock?.("landscape").catch(() => {});
      } catch {
        // CSS immersive is already on. Nothing to report and nothing to undo.
      }
    })();
  }, []);

  const exitImmersive = useCallback(() => {
    setImmersive(false);
    try {
      screenOrientation()?.unlock?.();
    } catch {
      // Never locked, or the browser has no orientation lock. Either way there
      // is nothing to release.
    }
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      void document.exitFullscreen().catch(() => {});
    }
  }, []);

  const immersiveActive = immersive || isFullscreen;
  const toggleImmersive = useCallback(() => {
    if (immersiveActive) exitImmersive();
    else enterImmersive();
  }, [enterImmersive, exitImmersive, immersiveActive]);

  // Mobile capability probe. Note this no longer gates the prompt on the
  // Fullscreen API's own enabled flag: that flag reads false on iPhone Safari,
  // and gating on it is what left phone players with no fullscreen at all.
  // rules.test.ts asserts the flag is absent from this file, so the gate
  // cannot quietly come back.
  useEffect(() => {
    const coarse = window.matchMedia("(pointer: coarse)");
    const syncPointer = () => setTouchDevice(coarse.matches);
    syncPointer();
    coarse.addEventListener("change", syncPointer);
    // Leaving native fullscreen by a route we do not own - Esc, the Android
    // back gesture, the browser's own affordance - has to drop the CSS half
    // too, or the player is left pinned to a stage with no way out.
    const syncFullscreen = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) setImmersive(false);
    };
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => {
      coarse.removeEventListener("change", syncPointer);
      document.removeEventListener("fullscreenchange", syncFullscreen);
    };
  }, []);

  // Scroll lock. The stage covers the page, so without this a drag aimed at the
  // joystick scrolls the article underneath and the player fights the document
  // instead of the game. `overscroll-behavior` is what stops the iOS
  // rubber-band at the extremes - `overflow: hidden` alone does not.
  //
  // Applied as inline style rather than from game.module.css because the rule
  // targets <html> and <body>: a CSS module rule built only from :global()
  // selectors is rejected by webpack's css-loader as impure and fails the
  // production build, even though Turbopack accepts it in dev. The previous
  // values are captured and put back, so this composes with anything else that
  // locks scrolling rather than clobbering it. Scroll position survives, which
  // `position: fixed` on the body would not.
  useEffect(() => {
    if (!immersive) return;
    const root = document.documentElement;
    const { body } = document;
    const previous = [root, body].map((el) => ({
      el,
      overflow: el.style.overflow,
      overscrollBehavior: el.style.overscrollBehavior,
    }));
    for (const { el } of previous) {
      el.style.overflow = "hidden";
      el.style.overscrollBehavior = "none";
    }
    // A plain state marker, so tests and debugging can see the mode from the DOM.
    root.classList.add("sf-immersive");
    return () => {
      for (const { el, overflow, overscrollBehavior } of previous) {
        el.style.overflow = overflow;
        el.style.overscrollBehavior = overscrollBehavior;
      }
      root.classList.remove("sf-immersive");
    };
  }, [immersive]);

  // Esc is the browser's own way out of native fullscreen, so it has to mean
  // the same thing in CSS immersive - where the browser has no opinion.
  //
  // Esc only means "leave fullscreen" when nothing else has claimed it. Two
  // other handlers do: the pause dialog binds it to RESUME, and GameRuntime
  // binds it to pause-during-play. Both call preventDefault, so the event
  // carries the answer - but only once every synchronous listener has run.
  //
  // Hence the deferral. Two orderings defeat a direct read. GameRuntime
  // subscribes to the same `window` keydown when a run starts, which is after
  // this effect, so on registration order it gets the key second and
  // `defaultPrevented` is still false when this handler sees it. And gating on
  // the `paused` state instead fails the other way: React flushes the resume
  // and re-subscribes this listener while that same keydown is still bubbling.
  // Reading the flag one turn later is immune to both - by then the event is
  // fully dispatched and `defaultPrevented` is final. One Esc therefore
  // pauses, or resumes, or exits fullscreen, but never two of them at once.
  useEffect(() => {
    if (!immersive) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      window.setTimeout(() => {
        if (event.defaultPrevented || document.fullscreenElement) return;
        exitImmersive();
      }, 0);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [immersive, exitImmersive]);

  // ROLL and BOMB are ordinary buttons, so a tap would otherwise move focus off
  // the canvas and take the pad's own scroll-into-view with it. FIRE and the
  // joystick already avoid this by preventing the pointerdown default.
  const keepCanvasFocused = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
  }, []);

  const pressTouchControl = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, control: TouchControl) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      runtimeRef.current?.setControl(control, true);
    },
    [],
  );

  const releaseTouchControl = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>, control: TouchControl) => {
      event.preventDefault();
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      runtimeRef.current?.setControl(control, false);
    },
    [],
  );

  const setJoystickDirections = useCallback((nextControls: Set<MovementControl>) => {
    const activeControls = joystickControlsRef.current;
    for (const control of MOVEMENT_CONTROLS) {
      const wasActive = activeControls.has(control);
      const isActive = nextControls.has(control);
      if (wasActive !== isActive) runtimeRef.current?.setControl(control, isActive);
    }
    joystickControlsRef.current = nextControls;
  }, []);

  const moveJoystick = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const bounds = event.currentTarget.getBoundingClientRect();
      const rawX = event.clientX - (bounds.left + bounds.width / 2);
      const rawY = event.clientY - (bounds.top + bounds.height / 2);
      const maxTravel = Math.min(bounds.width, bounds.height) * 0.25;
      const distance = Math.hypot(rawX, rawY);
      const scale = distance > maxTravel ? maxTravel / distance : 1;
      const x = rawX * scale;
      const y = rawY * scale;
      const deadZone = maxTravel * 0.28;

      if (joystickKnobRef.current) {
        joystickKnobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }

      const nextControls = new Set<MovementControl>();
      if (rawX < -deadZone) nextControls.add("left");
      if (rawX > deadZone) nextControls.add("right");
      if (rawY < -deadZone) nextControls.add("up");
      if (rawY > deadZone) nextControls.add("down");
      setJoystickDirections(nextControls);
    },
    [setJoystickDirections],
  );

  const engageJoystick = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      moveJoystick(event);
    },
    [moveJoystick],
  );

  const dragJoystick = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) moveJoystick(event);
    },
    [moveJoystick],
  );

  const releaseJoystick = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    setJoystickDirections(new Set());
    if (joystickKnobRef.current) joystickKnobRef.current.style.transform = "translate3d(0, 0, 0)";
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, [setJoystickDirections]);

  const nextChapter = () => {
    if (levelIndex < LEVELS.length - 1) beginChapter(levelIndex + 1);
    else setScreen("epilogue");
  };

  const returnToTitle = () => {
    setDialogue(null);
    setPaused(false);
    setScreen("title");
    runSessionRef.current = null;
    scrollGameIntoView();
  };

  const openLeaderboard = () => {
    // LeaderboardScreen needs a pilot identity to mark "you" on the board, and
    // a visitor arriving from a share link has never had one minted.
    const profile = socialProfile ?? ensureSocialProfile();
    if (!socialProfile) setSocialProfile(profile);
    setDialogue(null);
    setPaused(false);
    setScreen("leaderboard");
    scrollGameIntoView();
    track("dmarc_game_leaderboard_opened", { from: screen });
  };

  return (
    <div
      ref={fullscreenStageRef}
      className={`${styles.tvStage} ${immersive ? styles.immersive : ""}`}
      /* `styles.immersive` is a hashed name local to game.module.css, so no other
         module can scope to it. The data attribute is the same state, globally
         visible - social.module.css needs it to clear the floating chrome. */
      data-immersive={immersive || undefined}
    >
      <div className={styles.crtSonyWordmark} aria-hidden="true">SONY</div>
      <div
        ref={gameRootRef}
        className={`${styles.gameRoot} ${screen === "playing" ? styles.playingRoot : ""} ${screen === "splash" ? styles.splashRoot : ""}`}
      >
      {portraitGated ? (
        <div className={styles.rotateGate} role="status" aria-live="polite">
          <div className={styles.rotatePhone} aria-hidden="true"><i /><i /><i /></div>
          <p className={styles.kicker}>MOBILE FLIGHT MODE</p>
          <strong>ROTATE TO LANDSCAPE</strong>
          <p>DMARC Star Fighter is built for two-thumb play. Your mission pauses safely while the phone is vertical.</p>
          {/* Wrapped rather than left as loose siblings so that adding the board
              link cannot change which element `.rotateGate > p:last-child`
              matches. Its two ways out: rotate and play, or read the board,
              which is a normal page and reads fine in portrait. Until this link
              existed the gate was a dead end - it covers the whole stage at
              z-index 100, over the tab rail pinned to the stage, so a phone held
              upright had nothing to reach. */}
          <div className={styles.rotateActions}>
            {!immersiveActive ? (
              <button type="button" className={styles.rotateFullscreenButton} onClick={enterImmersive}>
                GO FULLSCREEN FIRST
              </button>
            ) : null}
            <Link className={styles.rotateBoardLink} href="https://www.palisade.email/games/dmarc-starfighter/leaderboard">
              SEE THE LEADERBOARD
            </Link>
          </div>
        </div>
      ) : null}
      <div
        className={styles.gameContent}
        aria-hidden={portraitGated || musicConsentOpen || gameOverCinematic === "playing" ? true : undefined}
        inert={portraitGated || musicConsentOpen || gameOverCinematic === "playing" ? true : undefined}
      >
      <header className={styles.gameChrome} inert={paused ? true : undefined}>
        <div
          className={styles.wordmark}
          aria-label={screen === "title" || screen === "splash" ? "Palisade presents" : "DMARC Star Fighter training link"}
        >
          <span aria-hidden="true"><i /><i /><i /></span>
          <b>{screen === "title" || screen === "splash" ? "PALISADE" : "DMARC STAR FIGHTER"}</b>
          {screen === "title" || screen === "splash" ? <em>PRESENTS</em> : null}
        </div>
        <div className={styles.chromeActions}>
          <button type="button" onClick={toggleSound} aria-pressed={save.soundEnabled}>
            {save.soundEnabled ? "SOUND ON" : "SOUND OFF"}
          </button>
          <button type="button" onClick={toggleImmersive} aria-pressed={immersiveActive}>
            {immersiveActive ? "EXIT FULLSCREEN" : "FULLSCREEN"}
          </button>
        </div>
      </header>

      {screen === "splash" ? (
        <section className={styles.splashScreen} aria-label="DMARC Star Fighter title screen">
          <button
            className={styles.splashButton}
            type="button"
            onPointerDown={() => {
              if (synthwaveMusicActive) void requestTitleMusic();
            }}
            onClick={enterTitle}
            aria-label="Enter DMARC Star Fighter"
          >
            <Image
              className={styles.splashArtwork}
              src={`${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v15/title/dmarc-star-fighter-splash-v15.png`}
              alt="The five-person DMARC crew beneath a starfighter with three cyan boosters"
              fill
              priority
              sizes="(max-width: 1200px) 100vw, 1200px"
            />
            <span className={styles.splashShade} aria-hidden="true" />
            <span className={styles.splashPrompt}>
              <b>PRESS START</b>
              <small>SPACE · ENTER · CLICK</small>
            </span>
            <span className={styles.splashCredit}>PALISADE · 16-BIT SIGNAL COMMAND</span>
          </button>
        </section>
      ) : null}

      {screen === "title" ? (
        <section className={styles.titleScreen} aria-label="DMARC Star Fighter campaign overview">
          <div className={styles.titleArt}>
            <div className={styles.gameplayPreview}>
              <canvas
                ref={previewCanvasRef}
                className={styles.previewCanvas}
                role="img"
                aria-label="Live DMARC Star Fighter gameplay with the fighter battling spoofed mail"
              />
              <div className={styles.previewHud} aria-hidden="true">
                <span>LIVE GAMEPLAY</span>
                <b>01 · SHIPYARD</b>
              </div>
              <span className={styles.previewStatus} aria-hidden="true">AUTO-FIRE · ACTIVE</span>
            </div>
          </div>
          <div className={styles.titleCopy}>
            <header className={styles.titleHeader}>
              <p className={styles.titleAlert}>PRIORITY ALERT · DOMAIN UNDER ATTACK</p>
              <h1><span translate="no">STARBASE.DOMAIN</span> NEEDS YOU</h1>
              <p className={styles.titleThreat}>
                Enemy fleets are spoofing <strong translate="no">starbase.domain</strong> so their
                fake mail lands in real inboxes. You fly four sectors. Each one is a real stage of
                a DMARC rollout, in order.
              </p>
              <div className={styles.titleLaunch}>
                <span className={styles.startHint}>PRESS <b>SPACE</b> TO START</span>
                <button
                  className={`${styles.primaryButton} ${styles.startButton}`}
                  type="button"
                  onClick={startCampaign}
                  aria-label="Start DMARC Star Fighter from Chapter 1"
                >
                  START CAMPAIGN
                </button>
                <button
                  className={styles.titleBoardButton}
                  type="button"
                  onClick={openLeaderboard}
                  aria-label="View the DMARC Star Fighter world leaderboard"
                >
                  WORLD LEADERBOARD
                </button>
              </div>
            </header>
            <section className={styles.campaignTrack} aria-labelledby="campaign-track-title">
              <p className={styles.campaignTrackTitle} id="campaign-track-title">
                FOUR CHAPTERS · THE FOUR STAGES OF DMARC
              </p>
              <ol className={styles.campaignSteps}>
                {CAMPAIGN_STEPS.map((step, index) => (
                  <li className={styles.campaignStep} key={step.stage}>
                    <p className={styles.campaignStepStage}>
                      <b aria-hidden="true">{String(index + 1).padStart(2, "0")}</b>
                      <strong>{step.stage}</strong>
                    </p>
                    <code className={styles.campaignStepTag} translate="no">{step.tag}</code>
                    <p className={styles.campaignStepCopy}>{step.detail}</p>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </section>
      ) : null}

      {screen === "leaderboard" && socialProfile ? (
        <LeaderboardScreen
          profile={socialProfile}
          onFly={flyFromBoard}
          onClose={returnToTitle}
          sharedCard={sharedCard}
        />
      ) : null}

      {screen === "controls" ? (
        <section className={styles.controlsBriefing} aria-labelledby="controls-title">
          <header className={styles.controlsHeading}>
            <p className={styles.kicker}>FIRST FLIGHT · CONTROL CHECK</p>
            <h2 id="controls-title">FLIGHT CONTROLS</h2>
            <p>Learn these six controls before defending <strong translate="no">starbase.domain</strong>.</p>
          </header>
          <div className={styles.controlsGrid} aria-label="Game controls">
            <article><kbd>↑ ↓ ← →</kbd><div><strong>MOVE</strong><p>Steer the fighter. WASD also works.</p></div></article>
            <article><kbd>SPACE</kbd><div><strong>FIRE</strong><p>Hold to shoot enemy ships. Z also works.</p></div></article>
            <article><kbd>B</kbd><div><strong>SIGNAL BOMB</strong><p>Throw it ahead for a large blast radius. X also works.</p></div></article>
            <article><kbd>R</kbd><div><strong>ROLL</strong><p>Dodge through danger. You can also double-tap Left or Right.</p></div></article>
            <article><kbd>P</kbd><div><strong>PAUSE</strong><p>Pause safely at any time. Enter also works.</p></div></article>
            <article className={styles.touchControlCard}><span aria-hidden="true">◉</span><div><strong>MOBILE</strong><p>Use the joystick and FIRE, ROLL, and BOMB buttons in landscape mode.</p></div></article>
          </div>
          <aside className={styles.controlsRule}>
            <strong>READ THE SIGNALS</strong>
            <p>You have <b>{CAMPAIGN_STARTING_LIVES} LIVES FOR THE FULL CAMPAIGN</b>. Shoot red threats, scan yellow unknowns, and protect green legitimate mail. Damage and lives carry into the next chapter.</p>
          </aside>
          <button className={`${styles.primaryButton} ${styles.controlsStart}`} type="button" onClick={confirmControls} autoFocus>
            CONTINUE TO MISSION
          </button>
        </section>
      ) : null}

      {screen === "flight" ? (
        <section
          className={`${styles.flightScreen} ${styles.missionIntroScreen}`}
          style={missionStyle}
          data-chapter={level.id}
          aria-labelledby="flight-title"
        >
          <div
            className={`${styles.missionRadar} ${radarOnline ? styles.missionRadarOnline : styles.missionRadarOffline}`}
            aria-hidden="true"
          >
            <span />
            <i /><i /><i />
            <b>{radarOnline ? "DMARC" : "OFFLINE"}</b>
          </div>
          <div className={styles.missionIntroFrame}>
            <p className={`${styles.transitionEyebrow} ${styles.missionRevealOne}`}>{storyVisual.world}</p>
            <div className={`${styles.missionChapter} ${styles.missionRevealOne}`}>
              <span>CHAPTER 0{level.chapter}</span>
              <b>{level.location.toUpperCase()}</b>
            </div>
            <h2 id="flight-title" className={styles.missionRevealTwo}>{level.title}</h2>
            <strong className={styles.missionRevealThree}>{level.verb}</strong>
            <p className={styles.missionRevealFour}><MissionBriefing text={level.briefing} /></p>
            <button
              className={`${styles.primaryButton} ${styles.missionStart} ${styles.missionRevealFive}`}
              type="button"
              onClick={openMissionComms}
            >
              START MISSION
            </button>
          </div>
        </section>
      ) : null}

      {screen === "comms" ? (
        <section
          className={`${styles.flightScreen} ${styles.missionCommsScreen}`}
          style={missionStyle}
          data-chapter={level.id}
          aria-labelledby="comms-title"
        >
          <div className={styles.flightTopline}>
            <span>{storyVisual.code} · {level.location.toUpperCase()}</span>
            <strong>MISSION COMMS</strong>
            <span>{storyVisual.cue}</span>
          </div>
          <h2 id="comms-title" className={styles.srOnly}>{level.title} mission conversation</h2>
          <div className={styles.conversationStage} aria-label="In-flight conversation">
            <div className={styles.conversationThread} role="list" aria-label="Conversation transcript">
              {level.story.flight.map((line, index) => (
                <article
                  key={line.id}
                  role="listitem"
                  className={`${styles.conversationSpeaker} ${index === 0 ? styles.conversationSpeakerLeft : styles.conversationSpeakerRight}`}
                >
                  <div className={styles.conversationPortrait}>
                    <CharacterPortrait speaker={line.speaker} label={line.name} />
                    <span>{line.name} · {line.role}</span>
                  </div>
                  <div className={styles.conversationMessage}>
                    <span className={styles.conversationTurnLabel}>
                      <b>{String(index + 1).padStart(2, "0")}</b>
                      {index === 0 ? "INCOMING CALL" : "COCKPIT REPLY"}
                    </span>
                    <strong>{line.name} · {line.role}</strong>
                    <p>{line.text}</p>
                  </div>
                </article>
              ))}
            </div>
            <div className={styles.conversationLesson}>
              <span>WHAT THIS MEANS</span>
              <p><MissionBriefing text={level.briefing} /></p>
            </div>
          </div>
          <button className={`${styles.primaryButton} ${styles.conversationAction}`} type="button" onClick={deploy}>
            LAUNCH CHAPTER 0{level.chapter}
          </button>
        </section>
      ) : null}

      {screen === "uad" ? (
        <section className={styles.uadScreen} style={missionStyle} data-chapter={level.id} aria-labelledby="uad-title">
          <div className={`${styles.uadTopline} ${styles.uadBriefTitlebar}`}>
            <span>CHAPTER {level.chapter}</span>
            <h2 id="uad-title">{level.title.toUpperCase()} · DMARC BRIEF</h2>
          </div>
          <div className={styles.uadConversation}>
            <div
              className={`${styles.uadDialogueTrack} ${briefingLines.length === 1 ? styles.uadDialogueTrackSolo : ""}`}
              aria-label="DMARC mission lesson"
            >
              {briefingLines.map((line) => (
                <article className={styles.uadDialogueCard} key={line.id}>
                  <div className={styles.uadConversationPortrait}>
                    <CharacterPortrait speaker={line.speaker} label={`${line.name}, ${line.role}`} />
                    <i aria-hidden="true" />
                  </div>
                  <div className={styles.uadDialogueCopy}>
                    <span>{line.tag}</span>
                    <strong>{line.name}</strong>
                    <p>{line.text}</p>
                  </div>
                </article>
              ))}
            </div>
            <div className={styles.uadLessonBand} aria-label="Key lesson signals">
              <span>KEY SIGNALS</span>
              <div>
                {level.lessonTags.map((tag) => <b key={tag}>{tag}</b>)}
              </div>
            </div>
          </div>
          <div className={styles.uadConversationFooter}>
            <div>
              <span>YOUR MISSION</span>
              <strong>{level.objective}</strong>
            </div>
            <button className={`${styles.primaryButton} ${styles.uadConversationAction}`} type="button" onClick={deploy}>
              LAUNCH MISSION
            </button>
          </div>
        </section>
      ) : null}

      {screen === "playing" ? (
        <section className={styles.playScreen} aria-label={`${level.title} gameplay`}>
          <div className={styles.canvasFrame} inert={paused ? true : undefined}>
            <canvas
              ref={canvasRef}
              className={styles.canvas}
              tabIndex={0}
              aria-label={`Top-down training game. ${level.objective}. Move with Arrow keys or WASD. Fire with Space or Z. Use a Signal Bomb with B or X. Double-tap Left or Right to roll.`}
            />
            <div className={styles.scoreBanner} aria-label={`Score ${hud.score}`} aria-live="off">
              <span>SCORE</span>
              <strong>{hud.score.toString().padStart(6, "0")}</strong>
              {hud.chain > 1 ? <em>CHAIN ×{hud.chain}</em> : null}
            </div>
            {hud.bossClearance !== "none" ? (
              <div
                className={`${styles.bossClearance} ${hud.bossClearance === "secured" ? styles.bossClearanceSecured : ""}`}
                role="status"
                aria-live="assertive"
              >
                <span>{hud.bossClearance === "secured" ? "SECTOR CLEAR" : "FINAL WAVE"}</span>
                <strong>
                  {hud.bossClearance === "secured"
                    ? "SCANNING DEEP SPACE…"
                    : `${hud.threats} ${hud.threats === 1 ? "THREAT" : "THREATS"} REMAIN`}
                </strong>
                <i aria-hidden="true">{hud.bossClearance === "secured" ? "SIGNAL SEARCH ACTIVE" : "NO ESCAPE · DESTROY ALL"}</i>
              </div>
            ) : null}
            {hud.bossName ? (
              <div
                className={styles.bossMeter}
                aria-label={`${hud.bossName} boss health: ${Math.max(0, Math.ceil(hud.bossHp))} of ${hud.bossMaxHp}`}
              >
                <div className={styles.bossMeterHeader}>
                  <span>BOSS HP · {hud.bossName}</span>
                  <strong>{Math.max(0, Math.ceil(hud.bossHp))}/{hud.bossMaxHp} HP</strong>
                </div>
                <div
                  className={styles.bossHealthTrack}
                  role="progressbar"
                  aria-label={`${hud.bossName} HP`}
                  aria-valuemin={0}
                  aria-valuemax={hud.bossMaxHp}
                  aria-valuenow={Math.max(0, Math.ceil(hud.bossHp))}
                >
                  <i style={{ width: `${bossHealthPercent}%` }} />
                </div>
              </div>
            ) : null}
            {hud.bossIntro && hud.bossName ? (
              <div
                className={`${styles.bossIntro} ${styles.bossIntroApproach}`}
                role="status"
                aria-live="assertive"
              >
                <span>BOSS SIGNAL DETECTED · CLOSING FAST</span>
                <h2>{hud.bossName}</h2>
                <strong>{level.id === "setup" ? "SHIPYARD SIEGE ENGINE" : "HOSTILE COMMAND SIGNAL"}</strong>
                <p>APPROACH VECTOR LOCKED · HOLD FORMATION</p>
              </div>
            ) : null}
            {impact ? (
              <div className={`${styles.impactToast} ${styles[impact.tone]}`} role="status">
                {impact.message}
              </div>
            ) : null}
          </div>
          <div className={styles.hudDock} aria-label="Bottom fighter command HUD" inert={paused ? true : undefined}>
            <div className={styles.commandHud}>
              <div className={`${styles.hudCell} ${styles.hpCell}`}>
                <span>LIVES</span>
                <PlayerLifeMeter lives={hud.lives} />
                <div className={`${styles.shieldReadout} ${shieldHealthPercent > 0 ? styles.shieldReadoutActive : ""}`}>
                  <span>SHIELD</span>
                  <span
                    className={styles.shieldTrack}
                    role="progressbar"
                    aria-label="Fighter shield health"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={shieldHealthPercent}
                  >
                    <i style={{ width: `${shieldHealthPercent}%` }} />
                  </span>
                  <strong>{shieldHealthPercent}%</strong>
                </div>
              </div>
              <div className={`${styles.hudCell} ${styles.shotCell}`}>
                <span>SHOT</span>
                <strong>{hud.weapon.toUpperCase()}</strong>
                <em>LEVEL {hud.weaponLevel}</em>
              </div>
              <div className={`${styles.hudCell} ${styles.bombCell}`}>
                <span>BOMBS</span>
                <PlayerBombMeter bombs={hud.bombs} />
                <em>{hud.bombs > 0 ? "PRESS B" : "EMPTY"}</em>
              </div>
              <div className={`${styles.hudComms} ${dialogue ? styles.hudCommsActive : styles.hudCommsIdle}`} aria-live="polite">
                {dialogue ? (
                  <div>
                    <div className={styles.hudCommsHeader}>
                      <span>COMMS</span>
                      <strong>{dialogue.name}</strong>
                    </div>
                    <p>{dialogue.text}</p>
                  </div>
                ) : (
                  <div className={styles.hudObjectiveBlock}>
                    <div className={styles.hudCommsHeader}>
                      <span>STAGE {level.chapter}</span>
                      <strong>DMARC MISSION</strong>
                    </div>
                    <p>{level.dashboardObjective}</p>
                    <small><b>CURRENT TASK</b><span>{hud.objective}</span></small>
                  </div>
                )}
              </div>
              <button className={styles.hudPause} type="button" onClick={togglePause} disabled={paused} aria-hidden={paused || undefined}>
                <span>PAUSE</span>
                <small>ESC</small>
              </button>
            </div>
          </div>
          <div
            className={`${styles.touchControls} ${paused ? styles.touchControlsPaused : ""}`}
            aria-label="Touch game controls"
            aria-hidden={paused ? true : undefined}
            inert={paused ? true : undefined}
          >
            <div className={styles.mobileQuickHud} aria-label="Mobile fighter status">
              <span>LIVES <PlayerLifeMeter lives={hud.lives} compact /></span>
              <span>SHIELD <b>{shieldHealthPercent}%</b></span>
              <span>SCORE <b>{hud.score}</b></span>
              <span>WAVE <b>{hud.wave < 4 ? `${hud.wave}/3` : "BOSS"}</b></span>
              <span>SHOT <b>{hud.weapon.toUpperCase()} {hud.weaponLevel}</b></span>
              <span>BOMBS <PlayerBombMeter bombs={hud.bombs} compact /></span>
            </div>
            <div
              className={styles.joystick}
              role="group"
              tabIndex={0}
              aria-label="Movement joystick. Drag in any direction to move."
              onPointerDown={engageJoystick}
              onPointerMove={dragJoystick}
              onPointerUp={releaseJoystick}
              onPointerCancel={releaseJoystick}
              onLostPointerCapture={releaseJoystick}
              onKeyDown={(event) => {
                const control = event.key === "ArrowLeft" ? "left"
                  : event.key === "ArrowRight" ? "right"
                  : event.key === "ArrowUp" ? "up"
                  : event.key === "ArrowDown" ? "down"
                  : null;
                if (!control) return;
                event.preventDefault();
                runtimeRef.current?.setControl(control, true);
              }}
              onKeyUp={(event) => {
                const control = event.key === "ArrowLeft" ? "left"
                  : event.key === "ArrowRight" ? "right"
                  : event.key === "ArrowUp" ? "up"
                  : event.key === "ArrowDown" ? "down"
                  : null;
                if (!control) return;
                event.preventDefault();
                runtimeRef.current?.setControl(control, false);
              }}
              onContextMenu={(event) => event.preventDefault()}
            >
              <span className={styles.joystickCardinals} aria-hidden="true">↑<i>→</i><b>↓</b><em>←</em></span>
              <span ref={joystickKnobRef} className={styles.joystickKnob} aria-hidden="true">
                <i /><i /><i />
              </span>
              <span className={styles.joystickLabel} aria-hidden="true">MOVE</span>
            </div>
            <div className={styles.actionPad} aria-label="Action buttons">
              <button
                type="button"
                className={styles.fireButton}
                onPointerDown={(event) => pressTouchControl(event, "fire")}
                onPointerUp={(event) => releaseTouchControl(event, "fire")}
                onPointerCancel={(event) => releaseTouchControl(event, "fire")}
                onLostPointerCapture={(event) => releaseTouchControl(event, "fire")}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") runtimeRef.current?.setControl("fire", true);
                }}
                onKeyUp={(event) => {
                  if (event.key === "Enter" || event.key === " ") runtimeRef.current?.setControl("fire", false);
                }}
                onContextMenu={(event) => event.preventDefault()}
              >FIRE</button>
              <button
                className={styles.rollButton}
                type="button"
                onPointerDown={keepCanvasFocused}
                onClick={() => runtimeRef.current?.triggerDedicatedRoll()}
              >ROLL</button>
              <button
                className={styles.bombButton}
                type="button"
                onPointerDown={keepCanvasFocused}
                onClick={() => runtimeRef.current?.triggerBomb()}
              >BOMB</button>
            </div>
          </div>
          {paused ? (
            <div
              className={styles.pauseOverlay}
              role="dialog"
              aria-modal="true"
              aria-label="Game paused"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  togglePause();
                  return;
                }
                if (event.key !== "Tab") return;
                const buttons = [
                  pauseResumeRef.current,
                  pauseImmersiveRef.current,
                  pauseExitRef.current,
                ].filter(
                  (button): button is HTMLButtonElement => Boolean(button),
                );
                const activeIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
                const nextIndex = event.shiftKey
                  ? (activeIndex - 1 + buttons.length) % buttons.length
                  : (activeIndex + 1) % buttons.length;
                event.preventDefault();
                // preventScroll, like every other focus() in this file:
                // focus() scrolls its target into view by default, so Tabbing
                // between RESUME and EXIT TO TITLE moved the page under the
                // player. Same defect class as the unconditional
                // scrollGameIntoView fixed in #389.
                buttons[nextIndex]?.focus({ preventScroll: true });
              }}
            >
              <h2>PAUSED</h2>
              <button ref={pauseResumeRef} type="button" onClick={togglePause}>RESUME</button>
              {/* The game chrome that normally carries the fullscreen toggle is
                  display:none during play on a phone, so without this the only
                  way out of immersive mode mid-run would be abandoning the run. */}
              {immersiveActive ? (
                <button ref={pauseImmersiveRef} type="button" onClick={exitImmersive}>EXIT FULLSCREEN</button>
              ) : null}
              <button ref={pauseExitRef} type="button" onClick={returnToTitle}>EXIT TO TITLE</button>
            </div>
          ) : null}
        </section>
      ) : null}

      {screen === "milestone" && result && milestone ? (
        <section
          className={`${styles.milestoneScreen} ${milestoneCinematicPlaying ? styles.milestoneCinematicPlaying : styles.milestoneCinematicComplete}`}
          aria-busy={milestoneCinematicPlaying || undefined}
          aria-label={milestoneCinematicPlaying ? `Chapter ${level.chapter} transition` : undefined}
          aria-labelledby={milestoneCinematicPlaying ? undefined : "milestone-title"}
          style={missionStyle}
          data-chapter={level.id}
        >
          <div className={styles.milestoneVisual}>
            {displayedMilestoneFrames.map((frame, frameIndex) => (
              <Image
                className={
                  milestoneIsCinematic
                    ? styles.milestoneCinematicFrame
                    : save.reducedMotion
                      ? styles.milestoneStaticImage
                      : styles.milestoneImage
                }
                src={frame.image}
                alt={frame.imageAlt}
                fill
                sizes="(max-width: 900px) 100vw, 1200px"
                priority={frameIndex === 0}
                style={
                  milestoneIsCinematic
                    ? { "--milestone-frame-delay": `${frameIndex * MILESTONE_FRAME_GAP_MS}ms` } as CSSProperties
                    : undefined
                }
                unoptimized
                key={frame.image}
              />
            ))}
            <div className={styles.milestonePulse} aria-hidden="true" />
          </div>
          {milestoneCinematicPlaying ? (
            <button
              className={styles.milestoneSkipButton}
              type="button"
              onClick={() => setMilestoneCinematicComplete(true)}
            >
              SKIP ANIMATION
            </button>
          ) : null}
          <div className={styles.milestoneTopline} aria-hidden="true">
            <span>MISSION MILESTONE</span>
            <strong>CHAPTER 0{level.chapter} SECURED</strong>
          </div>
          <div
            className={styles.milestoneCopy}
            aria-hidden={milestoneCinematicPlaying || undefined}
            inert={milestoneCinematicPlaying ? true : undefined}
          >
            <p className={styles.kicker}>{milestone.chapterLabel}</p>
            <h2 id="milestone-title">{milestone.title}</h2>
            <p><MissionBriefing text={milestone.takeaway} /></p>
            <div className={styles.milestoneGuide}>
              <span><CharacterPortrait speaker={milestoneGuide.speaker} /></span>
              <p>{milestoneGuide.message}</p>
            </div>
            <div className={styles.milestoneStatus}>
              <span>DMARC STATUS</span>
              <strong>{milestone.status}</strong>
            </div>
            <button
              className={styles.primaryButton}
              type="button"
              onClick={() => {
                if (campaignRunComplete && result.livesLeft > 0) {
                  setEpilogueCinematicComplete(save.reducedMotion);
                  setScreen("epilogue");
                  return;
                }
                showResults();
              }}
            >
              {campaignRunComplete && result.livesLeft > 0 ? "VIEW FINAL TRANSMISSION" : "VIEW SCORE"}
            </button>
          </div>
        </section>
      ) : null}

      {screen === "results" && result ? (
        <section className={styles.resultsScreen} aria-labelledby="results-title">
          {/* Three fixed rows - headline, panels, hand-off - so the screen is
              sized by the cabinet rather than by its own content. Only the
              leaderboard scrolls; everything else is always reachable. */}
          <div className={`${styles.resultsCopy} ${boardVisible ? styles.resultsCopyWithBoard : ""}`}>
            <div className={styles.resultsPanels}>
              <div className={styles.resultsPilot}>
                <div className={styles.resultsHeadline}>
                  <p className={styles.kicker}>
                    {campaignRunComplete
                      ? result.livesLeft > 0 ? "CAMPAIGN COMPLETE" : "RUN OVER"
                      : `CHAPTER 0${level.chapter} COMPLETE · CAMPAIGN TOTAL`}
                  </p>
                  <h2 id="results-title"><span>{displayedCampaignScore.toLocaleString()}</span> POINTS</h2>
                  <p className={styles.resultScoreBreakdown}>
                    CHAPTER 0{level.chapter} · +{result.score.toLocaleString()} POINTS
                  </p>
                </div>
                {!campaignRunComplete ? (
                  <div className={styles.chapterScoreSaved} aria-live="polite">
                    <span>RUN CONTINUES</span>
                    <strong>YOUR TOTAL CARRIES INTO CHAPTER 0{level.chapter + 1}</strong>
                  </div>
                ) : scoreClaimState === "claimed" ? (
                  <div className={styles.scoreClaimed} aria-live="polite">
                    <span>SCORE CLAIMED BY</span>
                    <strong>{socialProfile?.callsign}</strong>
                    <b>
                      {worldSubmission.response
                        ? `#${worldSubmission.response.standing.position} OF ${worldSubmission.response.standing.totalPilots} ALL TIME`
                        : "SAVED TO THIS DEVICE"}
                    </b>
                  </div>
                ) : (
                  <form className={styles.scoreClaimForm} onSubmit={claimScore}>
                    <label htmlFor="score-claim-name">
                      <span>NAME YOURSELF FOR THE BOARD</span>
                      <small>OPTIONAL · 3–24 LETTERS, NUMBERS, SPACES, OR HYPHENS</small>
                    </label>
                    <div className={styles.scoreClaimControls}>
                      <input
                        id="score-claim-name"
                        name="pilotName"
                        type="text"
                        value={scoreClaimName}
                        onChange={(event) => setScoreClaimName(event.target.value)}
                        maxLength={24}
                        autoComplete="nickname"
                        spellCheck={false}
                        disabled={scoreClaimState === "claiming"}
                        aria-invalid={scoreClaimError ? true : undefined}
                        aria-describedby={scoreClaimError ? "score-claim-error" : undefined}
                        placeholder="PILOT NAME"
                      />
                      <button type="submit" disabled={scoreClaimState === "claiming"}>
                        {scoreClaimState === "claiming" ? "CLAIMING…" : "CLAIM SCORE"}
                      </button>
                    </div>
                    {scoreClaimError ? <p id="score-claim-error" role="alert">{scoreClaimError}</p> : null}
                  </form>
                )}
                {scoreClaimState === "claimed" ? (
                  <div className={styles.shareRow}>
                    <button
                      type="button"
                      className={styles.shareButton}
                      onClick={shareScore}
                      disabled={shareState === "sharing"}
                    >
                      {shareState === "sharing" ? "COPYING…"
                        : shareState === "copied" ? "LINK COPIED"
                        : shareState === "failed" ? "COPY BLOCKED · USE THE LINK BELOW"
                        : "COPY MY SCORE LINK"}
                    </button>
                    {shareFallbackUrl ? (
                      <input
                        className={styles.shareFallbackLink}
                        type="text"
                        readOnly
                        value={shareFallbackUrl}
                        aria-label="Your score link, copy it manually"
                        onFocus={(event) => event.currentTarget.select()}
                        /* eslint-disable-next-line jsx-a11y/no-autofocus */
                        autoFocus
                      />
                    ) : null}
                    <small aria-live="polite">
                      {worldSubmission.response
                        ? "SHARES YOUR VERIFIED SCORE CARD"
                        : "CLAIM A VERIFIED RUN FOR YOUR SCORE CARD"}
                    </small>
                  </div>
                ) : null}
              </div>

              {boardVisible ? (
                <div className={styles.topScores} aria-live="polite">
                  <div className={styles.topScoresHead}><span>WORLD LEADERBOARD</span><b>{worldSubmission.state === "verifying" ? "UPDATING…" : "VERIFIED"}</b></div>
                  <div className={styles.boardScopeTabs} role="tablist" aria-label="Leaderboard range">
                    {BOARD_SCOPES.map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        role="tab"
                        id={`board-tab-${scope}`}
                        aria-selected={boardScope === scope}
                        aria-controls="board-panel"
                        className={boardScope === scope ? styles.boardScopeTabActive : ""}
                        onClick={() => setBoardScope(scope)}
                      >
                        {scope === "all-time" ? "ALL TIME" : "TODAY"}
                      </button>
                    ))}
                  </div>
                  <div className={styles.boardRows} id="board-panel" role="tabpanel" aria-labelledby={`board-tab-${boardScope}`} tabIndex={0}>
                    {boards[boardScope].length > 0 ? boards[boardScope].map((entry) => (
                      <p key={`${boardScope}-${entry.position}-${entry.callsign}`} className={entry.isPlayer ? styles.topScorePlayer : ""}>
                        <span>#{entry.position} · {entry.callsign}</span><strong>{entry.score.toLocaleString()}</strong>
                      </p>
                    )) : (
                      <p className={styles.topScoreLoading}>
                        {boardScope === "all-time" ? "NO VERIFIED RUNS YET · YOURS COULD BE FIRST" : "NO RUNS CLAIMED TODAY YET"}
                      </p>
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className={styles.resultsHandoff}>
              {campaignRunComplete ? (
                <ScanCta levelId={level.id} chapter={level.chapter} />
              ) : null}
              {campaignRunComplete ? (
                <div className={styles.resultsExits}>
                  <button
                    type="button"
                    className={`${styles.primaryButton} ${styles.resultContinue}`}
                    onClick={playAgain}
                  >
                    PLAY AGAIN
                  </button>
                  <button
                    type="button"
                    className={styles.resultExitSecondary}
                    onClick={returnToTitle}
                  >
                    RETURN TO TITLE
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`${styles.primaryButton} ${styles.resultContinue}`}
                  onClick={nextChapter}
                >
                  START CHAPTER 0{levelIndex + 2}
                </button>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {screen === "epilogue" ? (
        <section
          className={`${styles.epilogueScreen} ${epilogueCinematicPlaying ? styles.epilogueCinematicPlaying : styles.epilogueCinematicComplete}`}
          style={missionStyle}
          aria-busy={epilogueCinematicPlaying || undefined}
          aria-label={epilogueCinematicPlaying ? "Final crew celebration and DMARC campaign recap" : undefined}
          aria-labelledby={epilogueCinematicPlaying ? undefined : "epilogue-title"}
        >
          <div className={styles.epilogueFrames} aria-hidden={epilogueCinematicPlaying || undefined}>
            {displayedEpilogueFrames.map((frame, frameIndex) => (
              <Image
                src={frame.image}
                alt={epilogueCinematicPlaying ? "" : frame.imageAlt}
                fill
                sizes="(max-width: 900px) 100vw, 1200px"
                className={`${styles.epilogueVisual} ${displayedEpilogueFrames.length > 1 ? styles.milestoneCinematicFrame : styles.milestoneStaticImage}`}
                style={displayedEpilogueFrames.length > 1
                  ? { "--milestone-frame-delay": `${frameIndex * MILESTONE_FRAME_GAP_MS}ms` } as CSSProperties
                  : undefined}
                priority={frameIndex === 0}
                key={frame.image}
              />
            ))}
          </div>
          {epilogueCinematicPlaying ? (
            <button
              className={styles.milestoneSkipButton}
              type="button"
              onClick={() => setEpilogueCinematicComplete(true)}
            >
              SKIP CINEMATIC
            </button>
          ) : null}
          <div
            className={styles.epilogueCopy}
            aria-hidden={epilogueCinematicPlaying || undefined}
            inert={epilogueCinematicPlaying ? true : undefined}
          >
            <p className={styles.kicker}>
              CAMPAIGN COMPLETE · THE DEFENSE LOOP IS CLOSED
              {continuesUsed > 0 ? ` · ${continuesUsed} CONTINUE${continuesUsed === 1 ? "" : "S"} USED` : " · NO CONTINUES"}
            </p>
            <h2 id="epilogue-title">STARBASE.DOMAIN SECURED</h2>
            <p className={styles.epilogueCrewLine}><strong>TESS:</strong> “The domain is protected.” <strong>MASON:</strong> “And the watch continues.”</p>
            <ol className={styles.epilogueLessons} aria-label="What you learned about DMARC">
              <li><b>1</b><span><strong>CONNECT</strong> Publish a DMARC DNS record so receivers can send reports.</span></li>
              <li><b>2</b><span><strong>IDENTIFY</strong> Use those reports to find legitimate senders and align SPF or DKIM.</span></li>
              <li><b>3</b><span><strong>PROTECT</strong> Raise enforcement only after legitimate senders pass.</span></li>
              <li><b>4</b><span><strong>DEFEND</strong> Keep monitoring for new senders, changes, and spoofing.</span></li>
            </ol>
            <button type="button" className={styles.primaryButton} onClick={showResults}>CLAIM FINAL SCORE</button>
          </div>
        </section>
      ) : null}

      {screen === "gameover" && result ? (
        <section className={styles.gameOverScreen} aria-labelledby="game-over-title">
          <p className={styles.kicker}>SIGNAL LOST · CHAPTER 0{level.chapter}</p>
          <h2 id="game-over-title">FIGHTER DOWN</h2>
          <p>
            All lives lost. A continue deploys a fresh fighter into this
            chapter and keeps the score your cleared chapters banked.
          </p>
          <strong>{result.score.toLocaleString()} POINTS · {result.enemiesDefeated} THREATS</strong>
          {continuesUsed > 0 ? (
            <p className={styles.kicker}>CONTINUES USED · {continuesUsed}</p>
          ) : null}
          <div>
            <button className={styles.primaryButton} type="button" onClick={useContinue}>
              USE CONTINUE · REDEPLOY
            </button>
            <button type="button" onClick={returnToTitle}>RETURN TO TITLE</button>
          </div>
        </section>
      ) : null}
      </div>
      {/* The splash screen hides the game chrome at every viewport, and the
          chrome is what carries the fullscreen toggle - so immersive mode
          entered from the hint would have no way out on a phone, with the page
          behind it scroll-locked. Every other screen is covered: the pause menu
          during play (where the chrome is hidden too on a landscape phone) and
          the chrome button everywhere else. */}
      {immersiveActive && screen === "splash" ? (
        <button type="button" className={styles.immersiveExit} onClick={exitImmersive}>
          EXIT FULLSCREEN
        </button>
      ) : null}
      {touchDevice && !immersiveActive && !portraitBlocked && screen !== "leaderboard" && !fullscreenHintDismissed ? (
        <div className={styles.fullscreenHint} role="status">
          <p>PLAY FULLSCREEN FOR THE FULL COCKPIT</p>
          <div>
            <button type="button" className={styles.hintPrimaryButton} onClick={enterImmersive}>
              GO FULLSCREEN
            </button>
            <button type="button" onClick={() => setFullscreenHintDismissed(true)}>NOT NOW</button>
          </div>
        </div>
      ) : null}
      {gameOverCinematic !== "idle" ? (
        <div
          className={`${styles.gameOverCinematic} ${gameOverCinematic === "leaving" ? styles.gameOverCinematicLeaving : ""}`}
          role="status"
          aria-label="Game over"
        >
          <div className={styles.gameOverStars} aria-hidden="true" />
          <div className={styles.gameOverFlash} aria-hidden="true" />
          <div className={styles.gameOverStage}>
            <div className={styles.gameOverWarlord} aria-hidden="true" />
            <p className={styles.gameOverWord} aria-hidden="true">
              <span>G</span><span>A</span><span>M</span><span>E</span>
              <b />
              <span>O</span><span>V</span><span>E</span><span>R</span>
            </p>
            <p className={styles.gameOverCaption}>
              CHAPTER 0{level.chapter} · {result ? `${result.score.toLocaleString()} POINTS` : "SIGNAL LOST"}
            </p>
            <p className={styles.gameOverSkip}>PRESS ANY KEY TO CLAIM YOUR SCORE</p>
          </div>
        </div>
      ) : null}
      {musicConsentOpen ? (
        <div className={styles.musicConsentOverlay} role="presentation">
          <div
            className={styles.musicConsentDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sound-consent-title"
          >
            <div className={styles.musicConsentSignal} aria-hidden="true">
              <span className={styles.musicBars}><i /><i /><i /><i /></span>
            </div>
            <p className={styles.kicker}>FIRST LAUNCH · SOUND</p>
            <h2 id="sound-consent-title">Allow sound?</h2>
            <p>Allow game music and sound effects?</p>
            <div className={styles.musicConsentActions}>
              <button
                ref={musicConsentPrimaryRef}
                className={styles.primaryButton}
                type="button"
                onClick={() => chooseSoundPreference(true)}
              >
                ALLOW SOUND
              </button>
              <button type="button" onClick={() => chooseSoundPreference(false)}>
                NO SOUND
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
    </div>
  );
}
