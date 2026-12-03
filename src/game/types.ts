export type WeaponId = "twin" | "spread" | "rail";

export type ScreenId =
  | "splash"
  | "title"
  | "controls"
  | "leaderboard"
  | "dispatch"
  | "flight"
  | "comms"
  | "uad"
  | "playing"
  | "milestone"
  | "results"
  | "epilogue"
  | "gameover";

export type SpeakerId =
  | "mason"
  | "casey"
  | "eddie"
  | "tess"
  | "rae"
  | "owen"
  | "mia";

export type ScriptLine = {
  id: string;
  speaker: SpeakerId;
  name: string;
  role: string;
  tag: string;
  text: string;
};

export type DialogueLine = ScriptLine & {
  at: number;
};

export type LevelStory = {
  flight: readonly [ScriptLine, ScriptLine];
  uad: readonly [ScriptLine, ScriptLine];
  launch: ScriptLine;
};

export type LevelDefinition = {
  id: "setup" | "alignment" | "enforcement" | "monitoring";
  chapter: number;
  title: string;
  location: string;
  verb: string;
  briefing: string;
  objective: string;
  dashboardObjective: string;
  waveObjectives: [string, string, string];
  lessonTags: [string, string, string];
  bossName: string;
  bossHp: number;
  theme: {
    sky: string;
    panel: string;
    accent: string;
    hazard: string;
  };
  backdrop: string;
  story: LevelStory;
  dialogues: DialogueLine[];
};

export type MilestoneDefinition = {
  chapterLabel: string;
  title: string;
  takeaway: string;
  status: string;
  image: string;
  imageAlt: string;
  frames?: readonly MilestoneFrame[];
};

export type MilestoneFrame = {
  image: string;
  imageAlt: string;
};

export type HudSnapshot = {
  score: number;
  highScore: number;
  chain: number;
  lives: number;
  weapon: WeaponId;
  weaponLevel: number;
  bombs: number;
  shield: number;
  rolling: boolean;
  rollReady: boolean;
  rollCooldown: number;
  wave: number;
  objective: string;
  threats: number;
  bossClearance: "none" | "threats" | "secured";
  bossName: string | null;
  bossHp: number;
  bossMaxHp: number;
  bossIntro: boolean;
  bossApproach: boolean;
};

export type LevelResult = {
  levelId: LevelDefinition["id"];
  score: number;
  rank: "S" | "A" | "B" | "C";
  enemiesDefeated: number;
  friendliesSaved: number;
  threadTheNeedle: number;
  bombsUsed: number;
  livesLeft: number;
  firstTryConsole: boolean;
  spoofsDelivered: number;
  legitimateMailLost: number;
  sourcesClassified: number;
  elapsedSeconds: number;
};

export type SavedProgress = {
  version: 1;
  unlockedLevel: number;
  bestScoreByLevel: Partial<Record<LevelDefinition["id"], number>>;
  soundEnabled: boolean;
  musicPreferenceSet: boolean;
  musicConsentVersion: number;
  reducedMotion: boolean;
  rollDoubleTap: boolean;
  controlsSeen: boolean;
};
