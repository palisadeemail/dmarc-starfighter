import type { LevelDefinition, LevelResult } from "./types";

export const SIGNAL_SHIELD_VERSIONS = {
  game: "2",
  ruleset: "2",
  content: "1",
} as const;

export type SignalShieldLevelId = LevelDefinition["id"];

// Every claimed score is a whole campaign run, so the board never splits by
// chapter. It splits by how far back it reaches: "all-time" is every run ever
// played on the current ruleset, "daily" is today's UTC board.
export type BoardScope = "all-time" | "daily";

export const BOARD_SCOPES: readonly BoardScope[] = ["all-time", "daily"] as const;

export function isBoardScope(value: unknown): value is BoardScope {
  return value === "all-time" || value === "daily";
}

export type SocialProfile = {
  version: 1;
  playerId: string;
  callsign: string;
  callsignClaimed?: boolean;
};

const PILOT_NAME_RE = /^[A-Z0-9][A-Z0-9 -]{1,22}[A-Z0-9]$/;
const RESERVED_PILOT_NAME = /^(?:PALISADE|ADMIN|MODERATOR|STAFF|SUPPORT)$|(?:^|[ -])(?:ADMIN|MODERATOR|STAFF|SUPPORT)(?:$|[ -])|\b(?:FUCK|SHIT|BITCH|CUNT)\b/i;
const PHONE_LIKE_PILOT_NAME = /(?:\d[ -]?){7,}/;

export function normalizePilotName(value: unknown) {
  if (typeof value !== "string") throw new Error("Enter a valid pilot name.");
  const name = value.toUpperCase().trim().replace(/\s+/g, " ");
  if (
    !PILOT_NAME_RE.test(name) ||
    RESERVED_PILOT_NAME.test(name) ||
    PHONE_LIKE_PILOT_NAME.test(name)
  ) {
    throw new Error("Use 3–24 letters, numbers, spaces, or hyphens. Personal contact details are not allowed.");
  }
  return name;
}

// The all-time board opened with a single claimed run on it, so the count label
// has to read "1 PILOT". Locale is passed in rather than fixed: the in-game
// labels sit beside scores formatted with the visitor's locale, while the OG
// share card renders server-side and pins en-US.
export function pilotCount(total: number, locale?: string) {
  return `${total.toLocaleString(locale)} ${total === 1 ? "PILOT" : "PILOTS"}`;
}

export type RunSession = {
  runId: string;
  seed: number;
  token: string;
  issuedAt: string;
  expiresAt: string;
  versions: typeof SIGNAL_SHIELD_VERSIONS;
};

export type LeaderboardEntry = {
  position: number;
  callsign: string;
  score: number;
  rank: LevelResult["rank"];
  elapsedSeconds: number;
  verification: "verified-basic" | "verified-replay";
  isPlayer: boolean;
};

export type PlayerStanding = LeaderboardEntry & {
  totalPilots: number;
  percentile: number;
  provisional: boolean;
};

export type LeaderboardResponse = {
  scope: BoardScope;
  // Both null on the all-time board, which never closes.
  day: string | null;
  closesAt: string | null;
  mode: "standard";
  top: LeaderboardEntry[];
  playerWindow: LeaderboardEntry[];
  standing: PlayerStanding | null;
  totalPilots: number;
  versions: typeof SIGNAL_SHIELD_VERSIONS;
  demo: boolean;
};

export type RunFinishResponse = {
  verification: "verified-basic";
  accepted: true;
  dailyBestImproved: boolean;
  allTimeBestImproved: boolean;
  // Standing on the all-time board, which is what the results screen leads
  // with. The daily standing rides along for the "TODAY" tab.
  standing: PlayerStanding;
  dailyStanding: PlayerStanding | null;
  shareUrl: string;
  shareCardUrl: string;
  demo: boolean;
};

export type PublicScoreCard = {
  runId: string;
  callsign: string;
  score: number;
  rank: LevelResult["rank"];
  levelId: SignalShieldLevelId;
  levelTitle: string;
  boardDay: string;
  elapsedSeconds: number;
  verification: "verified-basic" | "verified-replay";
  position: number | null;
  totalPilots: number;
  topPercent: number | null;
};

export type DailyDispatch = {
  day: string;
  callsign: string;
  score: number;
  rank: LevelResult["rank"];
  finalPosition: number;
  percentile: number;
  totalPilots: number;
  movement: number;
  medals: string[];
  finalizedAt: string;
};

export type DispatchResponse = {
  dispatch: DailyDispatch | null;
  demo: boolean;
};
