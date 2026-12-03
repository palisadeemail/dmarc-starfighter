import type { PlayerFighterFrameId } from "./gameAssets";

export type PlayerVisualInput = {
  elapsed: number;
  hitTime: number;
  invulnerable: number;
  lives: number;
  movingX: -1 | 0 | 1;
  movingY: boolean;
  firing: boolean;
  rolling: boolean;
  rollDirection: -1 | 1;
  rollProgress: number;
  shield: boolean;
  reducedMotion: boolean;
};

export type PlayerVisual = {
  frameId: PlayerFighterFrameId;
  hidden: boolean;
  shieldOverlay: boolean;
};

const ROLL_LEFT: PlayerFighterFrameId[] = [
  "thrust-a",
  "bank-left-a",
  "side-left",
  "edge-left",
  "edge-right",
  "side-right",
  "bank-right-b",
  "bank-left-b",
  "thrust-b",
  "thrust-a",
];

const ROLL_RIGHT: PlayerFighterFrameId[] = [
  "thrust-a",
  "bank-right-a",
  "side-right",
  "edge-right",
  "edge-left",
  "side-left",
  "bank-left-b",
  "bank-right-b",
  "thrust-b",
  "thrust-a",
];

function steppedFrame(
  frames: readonly PlayerFighterFrameId[],
  elapsed: number,
  framesPerSecond: number,
) {
  return frames[Math.floor(elapsed * framesPerSecond) % frames.length] ?? frames[0];
}

function rollFrame(input: PlayerVisualInput): PlayerFighterFrameId {
  const sequence = input.rollDirection < 0 ? ROLL_LEFT : ROLL_RIGHT;
  const step = Math.min(sequence.length - 1, Math.floor(input.rollProgress * sequence.length));
  if (!input.reducedMotion) return sequence[step] ?? sequence[0];

  if (input.rollProgress < 0.33) return sequence[1] ?? sequence[0];
  if (input.rollProgress < 0.66) return sequence[3] ?? sequence[0];
  return sequence[7] ?? sequence[0];
}

export function selectPlayerVisual(input: PlayerVisualInput): PlayerVisual {
  const blinkHidden = input.invulnerable > 0 && Math.floor(input.elapsed * 12) % 2 === 0;
  if (blinkHidden) return { frameId: "idle-a", hidden: true, shieldOverlay: false };

  if (input.rolling) {
    return { frameId: rollFrame(input), hidden: false, shieldOverlay: input.shield };
  }

  if (input.hitTime > 0) {
    return { frameId: "hit", hidden: false, shieldOverlay: input.shield };
  }

  if (input.firing) {
    return { frameId: "firing", hidden: false, shieldOverlay: input.shield };
  }

  if (input.movingX < 0) {
    return {
      frameId: steppedFrame(["bank-left-a", "bank-left-b"], input.elapsed, 5),
      hidden: false,
      shieldOverlay: input.shield,
    };
  }

  if (input.movingX > 0) {
    return {
      frameId: steppedFrame(["bank-right-a", "bank-right-b"], input.elapsed, 5),
      hidden: false,
      shieldOverlay: input.shield,
    };
  }

  if (input.movingY) {
    return {
      frameId: steppedFrame(["thrust-a", "thrust-b"], input.elapsed, 8),
      hidden: false,
      shieldOverlay: input.shield,
    };
  }

  if (input.shield) return { frameId: "shield", hidden: false, shieldOverlay: false };
  if (input.lives <= 2) return { frameId: "damaged", hidden: false, shieldOverlay: false };

  return {
    frameId: steppedFrame(["idle-a", "idle-b"], input.elapsed, 1.5),
    hidden: false,
    shieldOverlay: false,
  };
}
