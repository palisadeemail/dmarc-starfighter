import type { LevelResult } from "./types";
import type {
  BoardScope,
  DispatchResponse,
  LeaderboardResponse,
  RunFinishResponse,
  RunSession,
  SignalShieldLevelId,
  SocialProfile,
} from "./socialTypes";

const SOCIAL_KEY = "dmarc-starfighter:social:v1";
const ADJECTIVES = ["ORBITAL", "SOLAR", "NOVA", "COSMIC", "RAPID", "STEADY", "VECTOR", "LUNAR"];
const CREWS = ["FOX", "HAWK", "LYNX", "MANTIS", "RAVEN", "VIPER", "COMET", "RANGER"];

function generatedCallsign() {
  const values = new Uint32Array(3);
  window.crypto.getRandomValues(values);
  return `${ADJECTIVES[values[0] % ADJECTIVES.length]} ${CREWS[values[1] % CREWS.length]} ${(values[2] % 90) + 10}`;
}

/**
 * The stored profile, or null when this browser has never flown. Unlike
 * `ensureSocialProfile` it never writes one: the standalone /leaderboard page
 * is readable by anyone, and a passive visitor who only came to look at the
 * board should not be handed a pilot identity for it.
 */
export function readSocialProfile(): SocialProfile | null {
  try {
    const raw = window.localStorage.getItem(SOCIAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SocialProfile>;
    if (
      parsed.version === 1 &&
      typeof parsed.playerId === "string" &&
      typeof parsed.callsign === "string"
    ) {
      return parsed as SocialProfile;
    }
  } catch {
    // A private browser simply has no saved pilot.
  }
  return null;
}

export function ensureSocialProfile(): SocialProfile {
  try {
    const raw = window.localStorage.getItem(SOCIAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SocialProfile>;
      if (
        parsed.version === 1 &&
        typeof parsed.playerId === "string" &&
        typeof parsed.callsign === "string"
      ) {
        return parsed as SocialProfile;
      }
    }
  } catch {
    // A private browser can still play with an in-memory profile.
  }

  const profile: SocialProfile = {
    version: 1,
    playerId: window.crypto.randomUUID(),
    callsign: generatedCallsign(),
  };
  writeSocialProfile(profile);
  return profile;
}

export function writeSocialProfile(profile: SocialProfile) {
  try {
    window.localStorage.setItem(SOCIAL_KEY, JSON.stringify(profile));
  } catch {
    // Social persistence is optional; the game remains fully playable.
  }
}

async function requestJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  void input;
  void init;
  throw new Error(
    "The world leaderboard lives at palisade.email/games/dmarc-starfighter. This copy keeps your runs on this device only.",
  );
}

export async function saveSocialProfile(profile: SocialProfile) {
  const response = await requestJson<{ callsign: string }>(
    "/api/games/dmarc-starfighter/profile",
    { method: "POST", body: JSON.stringify(profile) },
  );
  const next = { ...profile, callsign: response.callsign };
  writeSocialProfile(next);
  return next;
}

export async function startVerifiedRun(
  profile: SocialProfile,
  levelId: SignalShieldLevelId,
): Promise<RunSession> {
  return requestJson<RunSession>("/api/games/dmarc-starfighter/runs/start", {
    method: "POST",
    body: JSON.stringify({ ...profile, levelId, mode: "standard" }),
    signal: AbortSignal.timeout(2500),
  });
}

export async function finishVerifiedRun(
  profile: SocialProfile,
  session: RunSession,
  result: LevelResult,
): Promise<RunFinishResponse> {
  return requestJson<RunFinishResponse>(
    `/api/games/dmarc-starfighter/runs/${encodeURIComponent(session.runId)}/finish`,
    {
      method: "POST",
      body: JSON.stringify({ token: session.token, profile, result }),
      signal: AbortSignal.timeout(4500),
    },
  );
}

export function getLeaderboard(
  scope: BoardScope,
  playerId?: string,
  day?: string,
) {
  const query = new URLSearchParams({ scope, mode: "standard" });
  if (playerId) query.set("player", playerId);
  if (day) query.set("day", day);
  return requestJson<LeaderboardResponse>(
    `/api/games/dmarc-starfighter/leaderboard?${query.toString()}`,
    { cache: "no-store" },
  );
}

export function getLatestDispatch(playerId: string) {
  const query = new URLSearchParams({ player: playerId });
  return requestJson<DispatchResponse>(
    `/api/games/dmarc-starfighter/dispatches?${query.toString()}`,
    { cache: "no-store" },
  );
}

function loadImage(source: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = source;
  });
}

export async function createScoreCard(
  profile: SocialProfile,
  result: LevelResult,
  levelTitle: string,
  standing: RunFinishResponse["standing"] | null,
  verifiedCardUrl?: string,
) {
  if (verifiedCardUrl) {
    const response = await fetch(verifiedCardUrl, { cache: "no-store" });
    if (response.ok && response.headers.get("content-type")?.startsWith("image/")) {
      return new File([await response.blob()], "signal-shield-score.png", { type: "image/png" });
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Score card rendering is unavailable.");

  const background = await loadImage(
    `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v4/social/share-card-flight-bg-v2.png`,
  );
  context.imageSmoothingEnabled = false;
  context.drawImage(background, 0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(1, 8, 18, 0.82)";
  context.fillRect(54, 52, 620, 526);
  context.strokeStyle = "#78b8f3";
  context.lineWidth = 6;
  context.strokeRect(54, 52, 620, 526);

  const font = '"Signal Pixel Text", monospace';
  context.fillStyle = "#55dc84";
  context.font = `700 26px ${font}`;
  context.fillText("PALISADE · VERIFIED FLIGHT", 90, 104);
  context.fillStyle = "#f2f6fa";
  context.font = `800 70px ${font}`;
  context.fillText(result.score.toLocaleString("en-US"), 88, 210);
  context.fillStyle = "#78b8f3";
  context.font = `700 24px ${font}`;
  context.fillText("POINTS", 92, 248);

  context.fillStyle = "#ffd65a";
  context.font = `800 46px ${font}`;
  context.fillText(standing ? `#${standing.position} ALL TIME` : `RANK ${result.rank}`, 88, 330);
  context.fillStyle = "#f2f6fa";
  context.font = `700 25px ${font}`;
  context.fillText(profile.callsign, 90, 392);
  context.fillStyle = "#b7d8f6";
  context.font = `700 20px ${font}`;
  context.fillText(levelTitle.toUpperCase(), 90, 438);
  const topPercent = standing
    ? Math.max(1, Math.ceil((standing.position / standing.totalPilots) * 100))
    : null;
  // The all-time board never closes, so a placing on it is final, not provisional.
  context.fillText(topPercent ? `TOP ${topPercent}% OF ALL RUNS` : "LOCAL FLIGHT", 90, 477);
  context.fillStyle = "#55dc84";
  context.fillText("CAN YOU BEAT MY SIGNAL?", 90, 538);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("Could not render score card."))), "image/png");
  });
  return new File([blob], "signal-shield-score.png", { type: "image/png" });
}

export function buildChallengeLink(result: LevelResult, origin: string) {
  const challenge = btoa(JSON.stringify({
    v: 1,
    level: result.levelId,
    score: result.score,
    rank: result.rank,
  }));
  return `https://www.palisade.email/games/dmarc-starfighter?challenge=${encodeURIComponent(challenge)}`;
}
