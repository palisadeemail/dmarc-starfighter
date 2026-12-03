const LENGTH_PATTERN = [0, 3, 1, 4] as const;

export type ThrusterPulse = {
  frame: number;
  outerLength: number;
  middleLength: number;
  coreLength: number;
  sparkOffset: -1 | 0 | 1;
};

export function selectThrusterPulse(
  elapsed: number,
  seed = 0,
  intensity = 1,
): ThrusterPulse {
  const frame = Math.abs(Math.floor(elapsed * 18 + seed * 7)) % LENGTH_PATTERN.length;
  const flicker = LENGTH_PATTERN[frame] ?? 0;
  const scaledIntensity = Math.max(0.55, intensity);

  return {
    frame,
    outerLength: Math.round((7 + flicker) * scaledIntensity),
    middleLength: Math.round((5 + Math.floor(flicker / 2)) * scaledIntensity),
    coreLength: Math.round((3 + (frame % 2)) * scaledIntensity),
    sparkOffset: (frame % 3 - 1) as -1 | 0 | 1,
  };
}
