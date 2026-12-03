import type { LevelDefinition, LevelResult, SavedProgress } from "./types";

export const CAMPAIGN_STARTING_LIVES = 3;
export const MAX_PLAYER_LIVES = 5;

export const clamp = (value: number, minimum: number, maximum: number) =>
  Math.max(minimum, Math.min(maximum, value));

// Per-chapter score pars, anchored to what competent simulated play earns on
// a clear (see BALANCE.md). Rank asks "how close to a strong clear was this?"
// One flat threshold could never serve chapter scores (15-50k) and campaign
// totals (~100k+) at once - which is how every finish used to earn an S.
export const LEVEL_SCORE_PAR: Record<LevelDefinition["id"], number> = {
  setup: 16_000,
  alignment: 45_000,
  enforcement: 45_000,
  monitoring: 30_000,
};

export const CAMPAIGN_SCORE_PAR =
  LEVEL_SCORE_PAR.setup
  + LEVEL_SCORE_PAR.alignment
  + LEVEL_SCORE_PAR.enforcement
  + LEVEL_SCORE_PAR.monitoring;

// The thresholds as fractions of par, named rather than inlined so a surface
// that *documents* them cannot drift from the function that applies them. The
// leaderboard page publishes this table; it derives every number from here.
export const RANK_SCORE_FRACTIONS = {
  S: 1.4,
  A: 0.85,
  B: 0.5,
} as const;

// An S is the one rank you cannot buy with score alone.
export const S_RANK_MINIMUM_LIVES = 2;

export function rankForScore(
  score: number,
  livesLeft: number,
  par: number = CAMPAIGN_SCORE_PAR,
): LevelResult["rank"] {
  if (score >= par * RANK_SCORE_FRACTIONS.S && livesLeft >= S_RANK_MINIMUM_LIVES) return "S";
  if (score >= par * RANK_SCORE_FRACTIONS.A) return "A";
  if (score >= par * RANK_SCORE_FRACTIONS.B) return "B";
  return "C";
}

export function hostileScore(base: number, chain: number) {
  return base * clamp(chain, 1, 8);
}

export function cumulativeCampaignScore(scores: readonly number[]) {
  return scores.reduce((total, score) => total + Math.max(0, score), 0);
}

export function chapterClearBonus(livesLeft: number, elapsedSeconds: number) {
  const survivalBonus = clamp(livesLeft, 0, MAX_PLAYER_LIVES) * 750;
  // Par moved 75s -> 95s with the longer chapters: strong clears land in the
  // 75-90s range now, so 95 keeps the speed bonus reachable without paying
  // out for merely finishing.
  const speedBonus = Math.floor(Math.max(0, 95 - elapsedSeconds) / 5) * 250;
  return 500 + survivalBonus + speedBonus;
}

export function isCampaignRunComplete(
  levelIndex: number,
  totalLevels: number,
  livesLeft: number,
) {
  return livesLeft <= 0 || levelIndex >= totalLevels - 1;
}

// Lives carry across a chapter break exactly as they ended: finish on four and
// chapter two opens on four. A chapter clear used to hand back a free hull
// point, which made the meter lie - the HUD you finished on was never the HUD
// you restarted on. Hull repair now comes only from the heart drop, whose rate
// was raised to pay for this (see DROP_RATE_LIFE in GameRuntime.ts); the sim
// says the swap lands on the same campaign difficulty the +1 rule produced.
export function livesForNextChapter(livesLeft: number) {
  return clamp(livesLeft, 1, MAX_PLAYER_LIVES);
}

export function isDoubleTap(
  previousReleaseMs: number | null,
  nextPressMs: number,
  repeat: boolean,
  windowMs = 240,
) {
  if (repeat || previousReleaseMs === null) return false;
  const elapsed = nextPressMs - previousReleaseMs;
  return elapsed >= 0 && elapsed <= windowMs;
}

export function recordLevelCompletion(
  progress: SavedProgress,
  levelIndex: number,
  levelId: LevelDefinition["id"],
  score: number,
): SavedProgress {
  return {
    ...progress,
    unlockedLevel: Math.max(progress.unlockedLevel, Math.min(3, levelIndex + 1)),
    bestScoreByLevel: {
      ...progress.bestScoreByLevel,
      [levelId]: Math.max(progress.bestScoreByLevel[levelId] ?? 0, score),
    },
  };
}
