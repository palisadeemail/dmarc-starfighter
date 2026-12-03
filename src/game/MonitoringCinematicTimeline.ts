export type MonitoringCinematicBeatId =
  | "incident"
  | "radar-wake"
  | "classification"
  | "attack-charge"
  | "spoof-strike"
  | "spoof-collapse"
  | "vendor-repair"
  | "route-restored"
  | "unknown-evidence"
  | "watch-resumes"
  | "victory-sweep"
  | "victory-hold";

export type MonitoringCinematicBeat = {
  readonly id: MonitoringCinematicBeatId;
  readonly frame: number;
  readonly startMs: number;
  readonly endMs: number;
  readonly title: string;
  readonly teachingPoint: string;
};

/**
 * The storyboard and runtime share this beat sheet. Boundaries are contiguous so
 * a renderer can seek to any beat without having to replay the cinematic.
 */
export const MONITORING_CINEMATIC_BEATS = [
  {
    id: "incident",
    frame: 1,
    startMs: 0,
    endMs: 1_200,
    title: "Three signals break formation",
    teachingPoint: "A DMARC failure is a signal to classify, not automatic proof of an attack.",
  },
  {
    id: "radar-wake",
    frame: 2,
    startMs: 1_200,
    endMs: 2_600,
    title: "DMARC radar wakes",
    teachingPoint: "Incoming DMARC reports reveal what receivers are seeing.",
  },
  {
    id: "classification",
    frame: 3,
    startMs: 2_600,
    endMs: 4_300,
    title: "Classify before firing",
    teachingPoint: "Red is a spoof, amber is an authorized vendor fault, and violet remains unknown.",
  },
  {
    id: "attack-charge",
    frame: 4,
    startMs: 4_300,
    endMs: 5_700,
    title: "Lock the confirmed spoof",
    teachingPoint: "Only the evidence-confirmed spoof is targeted.",
  },
  {
    id: "spoof-strike",
    frame: 5,
    startMs: 5_700,
    endMs: 6_900,
    title: "Contain the spoof",
    teachingPoint: "Enforced DMARC policy contains the confirmed impersonation attempt.",
  },
  {
    id: "spoof-collapse",
    frame: 6,
    startMs: 6_900,
    endMs: 8_200,
    title: "Spoof signal collapses",
    teachingPoint: "The spoof is stopped without disrupting legitimate mail.",
  },
  {
    id: "vendor-repair",
    frame: 7,
    startMs: 8_200,
    endMs: 10_000,
    title: "Repair the friendly ship",
    teachingPoint: "The authorized vendor is repaired rather than attacked.",
  },
  {
    id: "route-restored",
    frame: 8,
    startMs: 10_000,
    endMs: 11_300,
    title: "Friendly route restored",
    teachingPoint: "Corrected authentication returns the vendor to an aligned route.",
  },
  {
    id: "unknown-evidence",
    frame: 9,
    startMs: 11_300,
    endMs: 13_000,
    title: "Hold the unknown for evidence",
    teachingPoint: "Unknown failures stay under investigation until reports provide enough evidence.",
  },
  {
    id: "watch-resumes",
    frame: 10,
    startMs: 13_000,
    endMs: 14_500,
    title: "Constant Watch resumes",
    teachingPoint: "Monitoring continues because senders and threats can change after this incident.",
  },
  {
    id: "victory-sweep",
    frame: 11,
    startMs: 14_500,
    endMs: 15_700,
    title: "Sector sweep clear",
    teachingPoint: "Fresh reports confirm the spoof is contained and the friendly route is healthy.",
  },
  {
    id: "victory-hold",
    frame: 12,
    startMs: 15_700,
    endMs: 17_000,
    title: "Constant Watch active",
    teachingPoint: "The incident ends; DMARC monitoring does not.",
  },
] as const satisfies readonly MonitoringCinematicBeat[];

export const MONITORING_CINEMATIC_DURATION_MS =
  MONITORING_CINEMATIC_BEATS[MONITORING_CINEMATIC_BEATS.length - 1].endMs;

export type CinematicLayer = {
  visible: boolean;
  opacity: number;
};

export type HydraTrackSnapshot = CinematicLayer & {
  x: number;
  y: number;
  scale: number;
  classified: number;
  threat: number;
  damage: number;
};

export type PortraitPulseSnapshot = CinematicLayer & {
  pulse: number;
  speaking: boolean;
};

export type MonitoringCinematicSnapshot = {
  elapsedMs: number;
  progress: number;
  activeBeat: MonitoringCinematicBeat;
  complete: boolean;
  reducedMotion: boolean;
  background: {
    farX: number;
    nearX: number;
    starPulse: number;
  };
  radar: CinematicLayer & {
    rotationDeg: number;
    pulse: number;
    scanStrength: number;
  };
  incomingPackets: CinematicLayer & {
    streamProgress: number;
    density: number;
  };
  hydra: {
    red: HydraTrackSnapshot;
    amber: HydraTrackSnapshot;
    violet: HydraTrackSnapshot;
  };
  fighter: CinematicLayer & {
    x: number;
    y: number;
    bankDeg: number;
    enginePulse: number;
    fire: number;
  };
  projectile: CinematicLayer & {
    x: number;
    y: number;
    travel: number;
  };
  impact: CinematicLayer & {
    x: number;
    y: number;
    scale: number;
  };
  redFragments: CinematicLayer & {
    spread: number;
    rotationDeg: number;
  };
  vendor: CinematicLayer & {
    x: number;
    y: number;
    shield: number;
    repair: number;
    greenRoute: number;
  };
  evidenceGrid: CinematicLayer & {
    scanProgress: number;
    revealedTracks: number;
    unknownHeld: number;
  };
  portraitComms: {
    mason: PortraitPulseSnapshot;
    mia: PortraitPulseSnapshot;
    casey: PortraitPulseSnapshot;
  };
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(maximum, Math.max(minimum, value));

const clamp01 = (value: number) => clamp(value, 0, 1);

const lerp = (from: number, to: number, progress: number) =>
  from + (to - from) * clamp01(progress);

const segment = (elapsedMs: number, startMs: number, endMs: number) =>
  clamp01((elapsedMs - startMs) / (endMs - startMs));

const smooth = (progress: number) => {
  const value = clamp01(progress);
  return value * value * (3 - 2 * value);
};

const windowOpacity = (
  elapsedMs: number,
  fadeInStart: number,
  fadeInEnd: number,
  fadeOutStart: number,
  fadeOutEnd: number,
) => Math.min(
  segment(elapsedMs, fadeInStart, fadeInEnd),
  1 - segment(elapsedMs, fadeOutStart, fadeOutEnd),
);

const wave = (elapsedMs: number, periodMs: number, minimum = 0, maximum = 1) =>
  lerp(minimum, maximum, (Math.sin((elapsedMs / periodMs) * Math.PI * 2) + 1) / 2);

const makeLayer = (opacity: number): CinematicLayer => ({
  visible: opacity > 0.001,
  opacity: clamp01(opacity),
});

const makePortraitPulse = (
  elapsedMs: number,
  windows: ReadonlyArray<readonly [number, number]>,
): PortraitPulseSnapshot => {
  const active = windows.some(([startMs, endMs]) => elapsedMs >= startMs && elapsedMs < endMs);
  const opacity = active ? 1 : 0;
  return {
    ...makeLayer(opacity),
    pulse: active ? wave(elapsedMs, 520, 0.35, 1) : 0,
    speaking: active,
  };
};

export function getMonitoringCinematicBeat(elapsedMs: number): MonitoringCinematicBeat {
  const safeElapsed = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const clampedElapsed = clamp(safeElapsed, 0, MONITORING_CINEMATIC_DURATION_MS);
  return MONITORING_CINEMATIC_BEATS.find((beat) => clampedElapsed < beat.endMs)
    ?? MONITORING_CINEMATIC_BEATS[MONITORING_CINEMATIC_BEATS.length - 1];
}

/**
 * Produces a renderer-agnostic cinematic pose. Positions use scene percentages,
 * rotations use degrees, and all other animated magnitudes are normalized 0..1.
 */
export function getMonitoringCinematicSnapshot(
  elapsedMs: number,
  reducedMotion = false,
): MonitoringCinematicSnapshot {
  const requestedElapsed = Number.isFinite(elapsedMs) ? elapsedMs : 0;
  const effectiveElapsed = reducedMotion
    ? MONITORING_CINEMATIC_DURATION_MS
    : clamp(requestedElapsed, 0, MONITORING_CINEMATIC_DURATION_MS);
  const progress = effectiveElapsed / MONITORING_CINEMATIC_DURATION_MS;
  const complete = effectiveElapsed >= MONITORING_CINEMATIC_DURATION_MS;

  const radarWake = smooth(segment(effectiveElapsed, 1_200, 2_600));
  const classification = smooth(segment(effectiveElapsed, 2_600, 4_300));
  const attackCharge = smooth(segment(effectiveElapsed, 4_300, 5_700));
  const strike = smooth(segment(effectiveElapsed, 5_700, 6_900));
  const collapse = smooth(segment(effectiveElapsed, 6_900, 8_200));
  const repair = smooth(segment(effectiveElapsed, 8_200, 10_000));
  const restored = smooth(segment(effectiveElapsed, 10_000, 11_300));
  const evidence = smooth(segment(effectiveElapsed, 11_300, 13_000));
  const watch = smooth(segment(effectiveElapsed, 13_000, 14_500));

  const earlyPacketOpacity = windowOpacity(effectiveElapsed, 1_200, 1_600, 4_000, 4_500);
  const watchPacketOpacity = segment(effectiveElapsed, 13_000, 13_500);
  const packetOpacity = Math.max(earlyPacketOpacity, watchPacketOpacity);

  const redOpacity = 1 - collapse;
  const amberOpacity = lerp(1, 0.2, restored);
  const violetOpacity = lerp(1, 0.58, watch);
  const projectileOpacity = windowOpacity(effectiveElapsed, 5_580, 5_720, 6_300, 6_480);
  const projectileTravel = smooth(segment(effectiveElapsed, 5_700, 6_350));
  const impactOpacity = windowOpacity(effectiveElapsed, 6_200, 6_340, 6_780, 7_100);
  const fragmentOpacity = windowOpacity(effectiveElapsed, 6_650, 6_900, 8_200, 9_000);
  const fragmentSpread = smooth(segment(effectiveElapsed, 6_650, 8_500));
  const firstGridOpacity = windowOpacity(effectiveElapsed, 2_350, 2_700, 4_050, 4_500);
  const evidenceGridOpacity = windowOpacity(effectiveElapsed, 11_100, 11_400, 12_700, 13_400);
  const gridOpacity = Math.max(firstGridOpacity, evidenceGridOpacity);

  const fighterAttackX = lerp(50, 42, attackCharge);
  const fighterAttackY = lerp(84, 57, attackCharge);
  const fighterReturn = smooth(segment(effectiveElapsed, 7_000, 10_300));

  return {
    elapsedMs: effectiveElapsed,
    progress,
    activeBeat: getMonitoringCinematicBeat(effectiveElapsed),
    complete,
    reducedMotion,
    background: {
      farX: lerp(0, -6, progress),
      nearX: lerp(0, -14, progress),
      starPulse: complete ? 0.72 : wave(effectiveElapsed, 2_800, 0.46, 0.88),
    },
    radar: {
      ...makeLayer(radarWake),
      rotationDeg: lerp(-24, 420, segment(effectiveElapsed, 1_200, 15_700)),
      pulse: complete ? 0.78 : wave(effectiveElapsed, 1_350, 0.42, 1),
      scanStrength: Math.max(radarWake * (1 - classification * 0.25), watch),
    },
    incomingPackets: {
      ...makeLayer(packetOpacity),
      streamProgress: complete ? 1 : (effectiveElapsed % 950) / 950,
      density: lerp(0.2, 1, Math.max(classification, watch)),
    },
    hydra: {
      red: {
        ...makeLayer(redOpacity),
        x: lerp(22, 18, strike),
        y: lerp(28, 25, strike),
        scale: lerp(1, 0.72, collapse),
        classified: classification,
        threat: classification * (1 - strike),
        damage: Math.max(strike, collapse),
      },
      amber: {
        ...makeLayer(amberOpacity),
        x: lerp(77, 72, restored),
        y: lerp(32, 38, restored),
        scale: lerp(1, 0.82, restored),
        classified: classification,
        threat: 0,
        damage: 0,
      },
      violet: {
        ...makeLayer(violetOpacity),
        x: lerp(51, 57, evidence),
        y: lerp(22, 27, evidence),
        scale: lerp(1, 0.86, watch),
        classified: classification,
        threat: 0,
        damage: 0,
      },
    },
    fighter: {
      ...makeLayer(1),
      x: lerp(fighterAttackX, 50, fighterReturn),
      y: lerp(fighterAttackY, 76, fighterReturn),
      bankDeg: lerp(lerp(0, -18, attackCharge), 4, fighterReturn),
      enginePulse: complete ? 0.7 : wave(effectiveElapsed, 420, 0.42, 1),
      fire: windowOpacity(effectiveElapsed, 5_350, 5_600, 6_260, 6_520),
    },
    projectile: {
      ...makeLayer(projectileOpacity),
      x: lerp(42, 22, projectileTravel),
      y: lerp(56, 29, projectileTravel),
      travel: projectileTravel,
    },
    impact: {
      ...makeLayer(impactOpacity),
      x: 22,
      y: 29,
      scale: lerp(0.3, 1.8, strike),
    },
    redFragments: {
      ...makeLayer(fragmentOpacity),
      spread: fragmentSpread,
      rotationDeg: lerp(0, 210, fragmentSpread),
    },
    vendor: {
      ...makeLayer(1),
      x: lerp(80, 74, restored),
      y: lerp(70, 66, restored),
      shield: lerp(0.12, 1, repair),
      repair,
      greenRoute: restored,
    },
    evidenceGrid: {
      ...makeLayer(gridOpacity),
      scanProgress: Math.max(classification, evidence),
      revealedTracks: Math.round(classification * 3),
      unknownHeld: evidence,
    },
    portraitComms: {
      mason: makePortraitPulse(effectiveElapsed, [
        [4_300, 6_900],
        [14_500, 15_700],
      ]),
      mia: makePortraitPulse(effectiveElapsed, [[8_200, 11_300]]),
      casey: makePortraitPulse(effectiveElapsed, [
        [1_200, 4_300],
        [11_300, 14_500],
      ]),
    },
  };
}
