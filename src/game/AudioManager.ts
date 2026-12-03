import type { LevelDefinition } from "./types";

export type SoundCue =
  | "start"
  | "fire"
  | "spread"
  | "rail"
  | "hit"
  | "destroy"
  | "enemyFire"
  | "playerHit"
  | "shield"
  | "shieldBreak"
  | "pickup"
  | "bomb"
  | "roll"
  | "rollReady"
  | "scan"
  | "resolveGood"
  | "resolveThreat"
  | "warning"
  | "boss"
  | "correct"
  | "wrong"
  | "comms"
  | "life"
  | "launch"
  | "coreConnect"
  | "publish"
  | "bossAlarm"
  | "sourceResolved"
  | "friendlySaved"
  | "friendlyHit"
  | "alignmentLock"
  | "armorHit"
  | "gateLock"
  | "safeLane"
  | "policyConfirmed"
  | "batchArrival"
  | "scanResult"
  | "repair"
  | "hydraSplit"
  | "campaignClear";

const AUDIO_ROOT = `${import.meta.env.BASE_URL}games/dmarc-starfighter/production-v3/audio`;
const TITLE_MUSIC_FILE = "8bit-epic-space-shooter";
const GAME_OVER_MUSIC_FILE = "game-over-theme";
const GAME_OVER_LAMENT_FILE = "game-over-lament";
const BOSS_MUSIC_FILE = "boss-theme";

const CUE_FILES: Record<SoundCue, string> = {
  start: "start",
  fire: "fire",
  spread: "spread",
  rail: "rail",
  hit: "hit",
  destroy: "destroy",
  enemyFire: "enemy-fire",
  playerHit: "player-hit",
  shield: "shield",
  shieldBreak: "shield-break",
  pickup: "pickup",
  bomb: "bomb",
  roll: "roll",
  rollReady: "roll-ready",
  scan: "scan",
  resolveGood: "resolve-good",
  resolveThreat: "resolve-threat",
  warning: "warning",
  boss: "boss",
  correct: "correct",
  wrong: "wrong",
  comms: "comms",
  life: "life",
  launch: "launch",
  coreConnect: "core-connect",
  publish: "publish",
  bossAlarm: "boss-alarm",
  sourceResolved: "source-resolved",
  friendlySaved: "friendly-saved",
  friendlyHit: "friendly-hit",
  alignmentLock: "alignment-lock",
  armorHit: "armor-hit",
  gateLock: "gate-lock",
  safeLane: "safe-lane",
  policyConfirmed: "policy-confirmed",
  batchArrival: "batch-arrival",
  scanResult: "scan-result",
  repair: "repair",
  hydraSplit: "hydra-split",
  campaignClear: "campaign-clear",
};

const CORE_CUES: SoundCue[] = [
  "start", "fire", "spread", "rail", "hit", "destroy", "enemyFire", "playerHit",
  "shield", "shieldBreak", "pickup", "bomb", "roll", "rollReady", "scan",
  "resolveGood", "resolveThreat", "warning", "boss", "correct", "wrong", "comms", "life",
];

const LEVEL_MUSIC_FILES: Record<LevelDefinition["id"], string> = {
  setup: "setup-synthwave",
  alignment: "alignment-synthwave",
  enforcement: "enforcement-synthwave",
  monitoring: "monitoring-synthwave",
};

const TITLE_MUSIC_GAIN = 0.35;
// The game-over sting is authored at the same level as the chapter loops.
const GAME_OVER_MUSIC_GAIN = 1;
// The lament plays under the score form, so it sits well below the sting.
const GAME_OVER_LAMENT_GAIN = 0.62;
const GAME_OVER_LAMENT_FADE_IN = 1.6;
// The chapter loops are authored about 9 dB quieter than the opening MP3.
// Their full-scale gain matches the title loop's 0.35 gain at the listener.
const LEVEL_MUSIC_GAIN = 1;

const CUE_GAIN: Partial<Record<SoundCue, number>> = {
  fire: 0.34,
  enemyFire: 0.32,
  hit: 0.38,
  spread: 0.46,
  rail: 0.58,
  boss: 0.68,
  bossAlarm: 0.62,
  bomb: 0.7,
  campaignClear: 0.72,
};

export class AudioManager {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled: boolean;
  private activeVoices = 0;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly bufferPromises = new Map<string, Promise<AudioBuffer | null>>();
  private levelMusicSource: AudioBufferSourceNode | null = null;
  private levelMusicGain: GainNode | null = null;
  private levelMusicLevel: LevelDefinition["id"] | null = null;
  private levelMusicFile: string | null = null;
  // Guards the async load against a later start winning the race, which is how
  // the chapter loop could otherwise stomp the boss loop it just handed over to.
  private levelMusicToken = 0;
  private levelMusicPaused = false;
  private titleMusicElement: HTMLAudioElement | null = null;
  private gameOverMusicSource: AudioBufferSourceNode | null = null;
  private gameOverMusicGain: GainNode | null = null;
  private lamentSource: AudioBufferSourceNode | null = null;
  private lamentGain: GainNode | null = null;
  private lamentWanted = false;
  private mode: "idle" | "title" | "level" | "gameover" = "idle";

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (this.master) this.master.gain.value = enabled ? 0.72 : 0;
    if (!enabled) this.stopTitleMusic();
    // Resume whichever loop was current, so unmuting mid-boss does not drop
    // the player back onto the chapter theme.
    if (enabled && this.levelMusicFile && !this.levelMusicSource) {
      void this.playLevelLoop(this.levelMusicFile);
    }
    // Unmuting on the score screen should bring the lament back with it.
    if (enabled && this.lamentWanted && !this.lamentSource) {
      void this.startGameOverLament();
    }
  }

  async unlock(): Promise<boolean> {
    if (!this.enabled || typeof window === "undefined") return false;
    const Context = window.AudioContext;
    if (!Context) return false;
    try {
      if (!this.context) {
        this.context = new Context();
        this.master = this.context.createGain();
        this.master.gain.value = 0.72;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === "suspended") await this.context.resume();
      if (this.context.state !== "running") return false;
      void Promise.all(CORE_CUES.map((cue) => this.loadCue(CUE_FILES[cue])));
      return true;
    } catch {
      await this.closeContext();
      return false;
    }
  }

  play(cue: SoundCue) {
    if (!this.enabled || !this.context || !this.master) return;
    const fileId = CUE_FILES[cue];
    const buffer = this.buffers.get(fileId);
    if (buffer) {
      this.startBuffer(buffer, CUE_GAIN[cue] ?? 0.52);
      return;
    }
    void this.loadCue(fileId).then((loaded) => {
      if (loaded && this.enabled) this.startBuffer(loaded, CUE_GAIN[cue] ?? 0.52);
    });
  }

  async startLevelMusic(levelId: LevelDefinition["id"]) {
    this.levelMusicLevel = levelId;
    await this.playLevelLoop(LEVEL_MUSIC_FILES[levelId]);
  }

  /** Swap the chapter loop for the boss loop when the boss enters. */
  async startBossMusic() {
    await this.playLevelLoop(BOSS_MUSIC_FILE);
  }

  private async playLevelLoop(fileId: string) {
    this.mode = "level";
    this.stopTitleMusic();
    // Retrying a chapter leaves the game-over screens behind.
    this.stopGameOverLament(0.35);
    this.stopGameOverMusic(0.35);
    if (this.levelMusicFile === fileId && this.levelMusicSource) return;
    this.levelMusicFile = fileId;
    const token = ++this.levelMusicToken;
    if (!this.enabled) return;
    await this.unlock();
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.mode !== "level" || token !== this.levelMusicToken) return;
    const buffer = await this.loadFile(fileId, `${AUDIO_ROOT}/music/${fileId}.wav`);
    if (!buffer || !this.enabled || token !== this.levelMusicToken) return;
    this.stopLevelMusicSource();
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = this.levelMusicPaused ? 0 : LEVEL_MUSIC_GAIN;
    source.connect(gain);
    gain.connect(master);
    source.start();
    this.levelMusicSource = source;
    this.levelMusicGain = gain;
  }

  async startTitleMusic() {
    this.stopLevelMusic();
    // Returning to the title leaves the game-over screens behind.
    this.stopGameOverLament(0.35);
    this.stopGameOverMusic(0.35);
    this.mode = "title";
    if (!this.enabled || typeof Audio === "undefined") return false;

    // HTMLAudioElement.play() is invoked immediately from the player's Allow
    // Sound or Start gesture. Browsers reliably honour that gesture for media
    // playback, while waiting for AudioContext decoding can lose it.
    const music = this.titleMusicElement
      ?? new Audio(`${AUDIO_ROOT}/music/${TITLE_MUSIC_FILE}.mp3`);
    music.loop = true;
    music.preload = "auto";
    music.volume = TITLE_MUSIC_GAIN;
    this.titleMusicElement = music;
    try {
      await music.play();
      return true;
    } catch {
      return false;
    }
  }

  stopTitleMusic() {
    if (this.mode === "title") this.mode = "idle";
    const music = this.titleMusicElement;
    if (!music) return;
    music.pause();
    music.currentTime = 0;
  }

  /** One-shot sting for the game-over cinematic. Does not loop. */
  async startGameOverMusic() {
    this.stopTitleMusic();
    this.stopLevelMusic();
    this.mode = "gameover";
    if (!this.enabled) return;
    await this.unlock();
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.mode !== "gameover") return;
    const buffer = await this.loadFile(
      GAME_OVER_MUSIC_FILE,
      `${AUDIO_ROOT}/music/${GAME_OVER_MUSIC_FILE}.wav`,
    );
    if (!buffer || !this.enabled || this.mode !== "gameover") return;
    this.stopGameOverMusicSource();
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = false;
    gain.gain.value = GAME_OVER_MUSIC_GAIN;
    source.connect(gain);
    gain.connect(master);
    source.start();
    this.gameOverMusicSource = source;
    this.gameOverMusicGain = gain;
  }

  /**
   * The quiet loop that carries the game-over screen into the score screen.
   * Fades in over the sting's tail rather than cutting to it.
   */
  async startGameOverLament() {
    this.mode = "gameover";
    this.lamentWanted = true;
    if (!this.enabled || this.lamentSource) return;
    await this.unlock();
    const context = this.context;
    const master = this.master;
    if (!context || !master || !this.lamentWanted || this.lamentSource) return;
    const buffer = await this.loadFile(
      GAME_OVER_LAMENT_FILE,
      `${AUDIO_ROOT}/music/${GAME_OVER_LAMENT_FILE}.wav`,
    );
    if (!buffer || !this.enabled || !this.lamentWanted || this.lamentSource) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(GAME_OVER_LAMENT_GAIN, context.currentTime, GAME_OVER_LAMENT_FADE_IN / 3);
    source.connect(gain);
    gain.connect(master);
    source.start();
    this.lamentSource = source;
    this.lamentGain = gain;
  }

  stopGameOverLament(fadeSeconds = 0.5) {
    this.lamentWanted = false;
    const context = this.context;
    const gain = this.lamentGain;
    const source = this.lamentSource;
    this.lamentSource = null;
    this.lamentGain = null;
    if (!context || !gain || !source) return;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setTargetAtTime(0, context.currentTime, Math.max(fadeSeconds / 3, 0.01));
    window.setTimeout(() => {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
      gain.disconnect();
    }, fadeSeconds * 1000);
  }

  /** Fade the sting out rather than cutting it, for the exit transition. */
  stopGameOverMusic(fadeSeconds = 0.4) {
    if (this.mode === "gameover") this.mode = "idle";
    const context = this.context;
    const gain = this.gameOverMusicGain;
    const source = this.gameOverMusicSource;
    if (!context || !gain || !source) {
      this.stopGameOverMusicSource();
      return;
    }
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setTargetAtTime(0, context.currentTime, Math.max(fadeSeconds / 3, 0.01));
    this.gameOverMusicSource = null;
    this.gameOverMusicGain = null;
    window.setTimeout(() => {
      try {
        source.stop();
      } catch {
        // Already ended on its own.
      }
      source.disconnect();
      gain.disconnect();
    }, fadeSeconds * 1000);
  }

  setLevelMusicPaused(paused: boolean) {
    this.levelMusicPaused = paused;
    const context = this.context;
    const gain = this.levelMusicGain;
    if (!context || !gain) return;
    gain.gain.cancelScheduledValues(context.currentTime);
    gain.gain.setTargetAtTime(paused ? 0 : LEVEL_MUSIC_GAIN, context.currentTime, 0.035);
  }

  stopLevelMusic() {
    if (this.mode === "level") this.mode = "idle";
    this.levelMusicLevel = null;
    this.levelMusicFile = null;
    this.levelMusicToken += 1;
    this.stopLevelMusicSource();
  }

  destroy() {
    this.mode = "idle";
    this.stopTitleMusic();
    if (this.titleMusicElement) {
      this.titleMusicElement.src = "";
      this.titleMusicElement.load();
      this.titleMusicElement = null;
    }
    this.stopLevelMusic();
    this.stopGameOverMusicSource();
    this.lamentWanted = false;
    this.lamentSource?.disconnect();
    this.lamentGain?.disconnect();
    this.lamentSource = null;
    this.lamentGain = null;
    void this.closeContext();
  }

  private stopGameOverMusicSource() {
    const source = this.gameOverMusicSource;
    const gain = this.gameOverMusicGain;
    this.gameOverMusicSource = null;
    this.gameOverMusicGain = null;
    if (source) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    gain?.disconnect();
  }

  private loadCue(fileId: string) {
    return this.loadFile(fileId, `${AUDIO_ROOT}/sfx/${fileId}.wav`);
  }

  private loadFile(fileId: string, url: string): Promise<AudioBuffer | null> {
    const cached = this.buffers.get(fileId);
    if (cached) return Promise.resolve(cached);
    const pending = this.bufferPromises.get(fileId);
    if (pending) return pending;
    const context = this.context;
    if (!context) return Promise.resolve(null);
    const promise = fetch(url, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`Could not fetch audio asset: ${url}`);
        return response.arrayBuffer();
      })
      .then((bytes) => context.decodeAudioData(bytes))
      .then((buffer) => {
        this.buffers.set(fileId, buffer);
        return buffer;
      })
      .catch(() => null);
    this.bufferPromises.set(fileId, promise);
    return promise;
  }

  private startBuffer(buffer: AudioBuffer, gainAmount: number) {
    const context = this.context;
    const master = this.master;
    if (!context || !master || this.activeVoices >= 18) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = gainAmount;
    source.connect(gain);
    gain.connect(master);
    this.activeVoices += 1;
    source.addEventListener(
      "ended",
      () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        source.disconnect();
        gain.disconnect();
      },
      { once: true },
    );
    source.start();
  }

  private stopLevelMusicSource() {
    const source = this.levelMusicSource;
    const gain = this.levelMusicGain;
    this.levelMusicSource = null;
    this.levelMusicGain = null;
    if (source) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
      source.disconnect();
    }
    gain?.disconnect();
  }

  private async closeContext() {
    const context = this.context;
    this.context = null;
    this.master = null;
    this.buffers.clear();
    this.bufferPromises.clear();
    if (context && context.state !== "closed") {
      await context.close().catch(() => undefined);
    }
  }
}
