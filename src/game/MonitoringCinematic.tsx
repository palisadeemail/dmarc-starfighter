"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import {
  MONITORING_LAYERED_CINEMATIC_ASSETS,
  preloadMonitoringCinematicAssets,
  resolveCinematicAsset,
} from "./layeredCinematicAssets";
import type {
  CinematicSpriteRegion,
  LoadedLayeredCinematicAssets,
  MonitoringCinematicAssetId,
} from "./layeredCinematicAssets";
import {
  getMonitoringCinematicSnapshot,
  MONITORING_CINEMATIC_DURATION_MS,
} from "./MonitoringCinematicTimeline";
import type { MonitoringCinematicSnapshot } from "./MonitoringCinematicTimeline";
import styles from "./game.module.css";

const FALLBACK_IMAGE =
  `${import.meta.env.BASE_URL}games/dmarc-starfighter/story-scenes/milestones/monitoring-hydra-cinematic/frame-05-v1.png`;
const { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT } = MONITORING_LAYERED_CINEMATIC_ASSETS.canvas;

type MonitoringAssets = LoadedLayeredCinematicAssets<typeof MONITORING_LAYERED_CINEMATIC_ASSETS>;

type MonitoringCinematicProps = {
  reducedMotion: boolean;
  ariaLabel: string;
  fallbackSrc?: string;
  onComplete?: () => void;
};

type DrawSpriteOptions = {
  alpha?: number;
  rotationDeg?: number;
  filter?: string;
  flipX?: boolean;
};

function drawCover(
  context: CanvasRenderingContext2D,
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  offsetX = 0,
) {
  const scale = Math.max(LOGICAL_WIDTH / sourceWidth, LOGICAL_HEIGHT / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  const x = (LOGICAL_WIDTH - width) / 2 + offsetX;
  const y = (LOGICAL_HEIGHT - height) / 2;
  context.drawImage(source, x, y, width, height);
}

function firstFrame(frames: Readonly<Record<string, CinematicSpriteRegion>> | undefined) {
  return frames ? Object.values(frames)[0] : undefined;
}

function drawSprite(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  assetId: MonitoringCinematicAssetId,
  frameId: string,
  x: number,
  y: number,
  width: number,
  height: number,
  options: DrawSpriteOptions = {},
) {
  const resolved = resolveCinematicAsset(assets, assetId);
  if (!resolved) return false;

  const frames = resolved.definition.frames;
  const region = frames?.[frameId]
    ?? frames?.portrait
    ?? frames?.idle
    ?? firstFrame(frames)
    ?? {
      x: 0,
      y: 0,
      width: resolved.definition.width,
      height: resolved.definition.height,
      anchorX: resolved.definition.width / 2,
      anchorY: resolved.definition.height / 2,
    };
  const anchorX = width * (region.anchorX / region.width);
  const anchorY = height * (region.anchorY / region.height);

  context.save();
  context.globalAlpha = options.alpha ?? 1;
  context.filter = options.filter ?? "none";
  context.translate(Math.round(x), Math.round(y));
  context.rotate(((options.rotationDeg ?? 0) * Math.PI) / 180);
  context.scale(options.flipX ? -1 : 1, 1);
  context.drawImage(
    resolved.source,
    region.x,
    region.y,
    region.width,
    region.height,
    -anchorX,
    -anchorY,
    width,
    height,
  );
  context.restore();
  return true;
}

function drawParallax(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  assetId: "midground" | "foreground",
  offsetX: number,
  alpha: number,
) {
  const resolved = resolveCinematicAsset(assets, assetId);
  if (!resolved) return;
  context.save();
  context.globalAlpha = alpha;
  context.drawImage(resolved.source, offsetX, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  context.drawImage(
    resolved.source,
    offsetX + (offsetX <= 0 ? LOGICAL_WIDTH : -LOGICAL_WIDTH),
    0,
    LOGICAL_WIDTH,
    LOGICAL_HEIGHT,
  );
  context.restore();
}

function drawRadar(context: CanvasRenderingContext2D, snapshot: MonitoringCinematicSnapshot) {
  if (!snapshot.radar.visible) return;
  const x = 480;
  const y = 250;
  const radius = 172;
  context.save();
  context.globalAlpha = snapshot.radar.opacity;
  context.strokeStyle = "rgba(70, 205, 255, 0.56)";
  context.lineWidth = 2;
  for (let ring = 1; ring <= 4; ring += 1) {
    context.globalAlpha = snapshot.radar.opacity * (0.18 + ring * 0.09);
    context.beginPath();
    context.arc(x, y, radius * (ring / 4), 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = snapshot.radar.opacity * (0.34 + snapshot.radar.pulse * 0.42);
  context.beginPath();
  context.arc(x, y, 190 + snapshot.radar.pulse * 12, 0, Math.PI * 2);
  context.stroke();
  context.translate(x, y);
  context.rotate((snapshot.radar.rotationDeg * Math.PI) / 180);
  const sweep = context.createLinearGradient(0, 0, radius, 0);
  sweep.addColorStop(0, "rgba(95, 226, 255, 0)");
  sweep.addColorStop(1, `rgba(95, 226, 255, ${0.3 + snapshot.radar.scanStrength * 0.5})`);
  context.fillStyle = sweep;
  context.beginPath();
  context.moveTo(0, 0);
  context.arc(0, 0, radius, -0.18, 0.18);
  context.closePath();
  context.fill();
  context.restore();
}

function drawPackets(context: CanvasRenderingContext2D, snapshot: MonitoringCinematicSnapshot) {
  if (!snapshot.incomingPackets.visible) return;
  const count = Math.round(4 + snapshot.incomingPackets.density * 7);
  context.save();
  context.globalAlpha = snapshot.incomingPackets.opacity;
  for (let index = 0; index < count; index += 1) {
    const progress = (snapshot.incomingPackets.streamProgress + index / count) % 1;
    const x = 36 + progress * 888;
    const lane = index % 3;
    const y = 454 + lane * 12 - Math.sin(progress * Math.PI) * (145 + lane * 16);
    context.fillStyle = lane === 1 ? "#b8e9ff" : "#49aef7";
    context.fillRect(Math.round(x), Math.round(y), 8, 5);
    context.fillStyle = "rgba(73, 174, 247, 0.32)";
    context.fillRect(Math.round(x - 18), Math.round(y + 1), 15, 2);
  }
  context.restore();
}

function drawTrackLabel(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  label: string,
  classified: number,
) {
  context.save();
  context.globalAlpha = 0.42 + classified * 0.58;
  context.strokeStyle = color;
  context.fillStyle = "rgba(2, 7, 16, 0.88)";
  context.lineWidth = 2;
  context.strokeRect(x - 58, y - 64, 116, 22);
  context.fillRect(x - 58, y - 64, 116, 22);
  context.fillStyle = color;
  context.font = "700 12px monospace";
  context.textAlign = "center";
  context.fillText(classified > 0.65 ? label : "SIGNAL UNKNOWN", x, y - 49);
  context.restore();
}

function drawHydraTracks(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  drawSprite(context, assets, "signalHydra", snapshot.hydra.red.damage > 0.2 ? "critical-damage" : "heads-split", 480, 222, 238, 238, {
    alpha: snapshot.hydra.red.opacity * 0.4,
  });

  const tracks = [
    { state: snapshot.hydra.red, frame: "hostile-a-fire", color: "#ff4d55", label: "CONFIRMED SPOOF", filter: "none" },
    { state: snapshot.hydra.amber, frame: "vendor-unresolved", color: "#ffbf3e", label: "AUTHORIZED VENDOR", filter: "sepia(0.2) saturate(1.25)" },
    { state: snapshot.hydra.violet, frame: "hostile-b-scan", color: "#c990ff", label: "HOLD FOR EVIDENCE", filter: "hue-rotate(42deg) saturate(1.25)" },
  ] as const;

  for (const track of tracks) {
    if (!track.state.visible) continue;
    const x = (track.state.x / 100) * LOGICAL_WIDTH;
    const y = (track.state.y / 100) * LOGICAL_HEIGHT;
    context.save();
    context.globalAlpha = track.state.opacity * (0.28 + track.state.classified * 0.42);
    context.strokeStyle = track.color;
    context.lineWidth = 2;
    context.setLineDash([8, 7]);
    context.beginPath();
    context.moveTo(480, 250);
    context.lineTo(x, y);
    context.stroke();
    context.restore();
    drawSprite(context, assets, "signalHydraParts", track.frame, x, y, 116 * track.state.scale, 116 * track.state.scale, {
      alpha: track.state.opacity,
      filter: track.filter,
    });
    drawTrackLabel(context, x, y, track.color, track.label, track.state.classified);
  }
}

function drawRedFragments(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  if (!snapshot.redFragments.visible) return;
  const red = snapshot.hydra.red;
  const x = (red.x / 100) * LOGICAL_WIDTH;
  const y = (red.y / 100) * LOGICAL_HEIGHT;
  const frame = `destroy-${Math.max(1, Math.min(12, Math.round(snapshot.redFragments.spread * 11) + 1))}`;
  drawSprite(context, assets, "signalHydraDestruction", frame, x, y, 146, 146, {
    alpha: snapshot.redFragments.opacity,
    rotationDeg: snapshot.redFragments.rotationDeg * 0.12,
  });
  context.save();
  context.globalAlpha = snapshot.redFragments.opacity;
  context.fillStyle = "#ff6b55";
  for (let index = 0; index < 8; index += 1) {
    const angle = index * (Math.PI / 4) + snapshot.redFragments.rotationDeg * (Math.PI / 180);
    const distance = 18 + snapshot.redFragments.spread * (38 + index * 3);
    context.fillRect(x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 6, 6);
  }
  context.restore();
}

function drawVendor(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  const { vendor } = snapshot;
  const x = (vendor.x / 100) * LOGICAL_WIDTH;
  const y = (vendor.y / 100) * LOGICAL_HEIGHT;
  const frame = vendor.greenRoute > 0.5
    ? "restored-a"
    : vendor.repair > 0.15
      ? "repair-b"
      : "warning-a";
  if (vendor.greenRoute > 0.02) {
    context.save();
    context.globalAlpha = vendor.greenRoute;
    context.strokeStyle = "#52ef9a";
    context.lineWidth = 6;
    context.shadowColor = "#52ef9a";
    context.shadowBlur = 18;
    context.beginPath();
    context.moveTo(x - 280, y + 8);
    context.lineTo(x + 155, y - 18);
    context.stroke();
    context.restore();
  }
  drawSprite(context, assets, "legitimateSender", frame, x, y, 124, 124, { alpha: vendor.opacity });
  if (vendor.repair > 0.02) {
    const effectFrame = `repair-${Math.max(1, Math.min(4, Math.ceil(vendor.repair * 4)))}`;
    drawSprite(context, assets, "monitoringEffects", effectFrame, x, y, 148, 148, {
      alpha: Math.min(1, vendor.repair + 0.18),
    });
  }
  context.save();
  context.globalAlpha = 0.18 + vendor.shield * 0.58;
  context.strokeStyle = vendor.greenRoute > 0.4 ? "#52ef9a" : "#ffbf3e";
  context.lineWidth = 3;
  context.beginPath();
  context.arc(x, y, 58 + vendor.shield * 7, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawFighterAndShot(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  const fighterX = (snapshot.fighter.x / 100) * LOGICAL_WIDTH;
  const fighterY = (snapshot.fighter.y / 100) * LOGICAL_HEIGHT;
  const frame = snapshot.fighter.fire > 0.1
    ? "firing"
    : snapshot.fighter.bankDeg < -5
      ? "bank-left-b"
      : "thrust-b";
  drawSprite(context, assets, "playerFighter", frame, fighterX, fighterY, 78, 78, {
    alpha: snapshot.fighter.opacity,
    rotationDeg: snapshot.fighter.bankDeg,
  });
  context.save();
  context.globalAlpha = 0.22 + snapshot.fighter.enginePulse * 0.54;
  context.fillStyle = "#54cfff";
  context.shadowColor = "#54cfff";
  context.shadowBlur = 14;
  context.fillRect(fighterX - 8, fighterY + 30, 16, 10 + snapshot.fighter.enginePulse * 11);
  context.restore();

  if (snapshot.projectile.visible) {
    const x = (snapshot.projectile.x / 100) * LOGICAL_WIDTH;
    const y = (snapshot.projectile.y / 100) * LOGICAL_HEIGHT;
    context.save();
    context.globalAlpha = snapshot.projectile.opacity;
    context.strokeStyle = "#d9f7ff";
    context.lineWidth = 5;
    context.shadowColor = "#4ecbff";
    context.shadowBlur = 18;
    context.beginPath();
    context.moveTo(fighterX - 8, fighterY - 25);
    context.lineTo(x, y);
    context.stroke();
    context.restore();
  }
  if (snapshot.impact.visible) {
    const x = (snapshot.impact.x / 100) * LOGICAL_WIDTH;
    const y = (snapshot.impact.y / 100) * LOGICAL_HEIGHT;
    context.save();
    context.globalAlpha = snapshot.impact.opacity;
    context.strokeStyle = "#fff2b5";
    context.lineWidth = 5;
    context.shadowColor = "#ff634f";
    context.shadowBlur = 28;
    context.beginPath();
    context.arc(x, y, 12 + snapshot.impact.scale * 19, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }
}

function drawEvidence(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  if (!snapshot.evidenceGrid.visible) return;
  const x = (snapshot.hydra.violet.x / 100) * LOGICAL_WIDTH;
  const y = (snapshot.hydra.violet.y / 100) * LOGICAL_HEIGHT;
  const frame = snapshot.evidenceGrid.unknownHeld > 0.5 ? "investigate-4" : "investigate-2";
  drawSprite(context, assets, "monitoringEffects", frame, x, y, 160, 160, {
    alpha: snapshot.evidenceGrid.opacity,
  });
  context.save();
  context.globalAlpha = snapshot.evidenceGrid.opacity;
  context.strokeStyle = "rgba(201, 144, 255, 0.78)";
  context.lineWidth = 1;
  const width = 210 * snapshot.evidenceGrid.scanProgress;
  for (let row = -2; row <= 2; row += 1) {
    context.beginPath();
    context.moveTo(x - width / 2, y + row * 18);
    context.lineTo(x + width / 2, y + row * 18);
    context.stroke();
  }
  context.restore();
}

function drawPortraitPanel(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  assetId: "masonPortrait" | "miaPortrait",
  x: number,
  label: string,
  pulse: number,
  accent: string,
) {
  const y = 132;
  context.save();
  context.globalAlpha = 0.7 + pulse * 0.3;
  context.fillStyle = "rgba(2, 7, 16, 0.88)";
  context.strokeStyle = accent;
  context.lineWidth = pulse > 0 ? 4 : 2;
  context.shadowColor = accent;
  context.shadowBlur = pulse * 22;
  context.fillRect(x - 66, y - 66, 132, 148);
  context.strokeRect(x - 66, y - 66, 132, 148);
  context.restore();
  drawSprite(context, assets, assetId, "portrait", x, y - 2, 122, 122, {
    alpha: 0.78 + pulse * 0.22,
  });
  context.save();
  context.fillStyle = "rgba(2, 7, 16, 0.94)";
  context.fillRect(x - 62, y + 49, 124, 27);
  context.fillStyle = accent;
  context.font = "700 11px monospace";
  context.textAlign = "center";
  context.fillText(label, x, y + 67);
  context.restore();
}

function drawFrame(
  context: CanvasRenderingContext2D,
  assets: MonitoringAssets,
  snapshot: MonitoringCinematicSnapshot,
) {
  context.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  const background = resolveCinematicAsset(assets, "background");
  if (background) {
    context.save();
    context.globalAlpha = 0.94;
    drawCover(context, background.source, background.definition.width, background.definition.height, snapshot.background.farX);
    context.restore();
  }
  drawParallax(context, assets, "midground", snapshot.background.nearX * 0.45, 0.58);
  drawRadar(context, snapshot);
  drawPackets(context, snapshot);
  drawHydraTracks(context, assets, snapshot);
  drawRedFragments(context, assets, snapshot);
  drawVendor(context, assets, snapshot);
  drawEvidence(context, assets, snapshot);
  drawFighterAndShot(context, assets, snapshot);
  drawParallax(context, assets, "foreground", snapshot.background.nearX, 0.68);
  drawPortraitPanel(
    context,
    assets,
    "masonPortrait",
    94,
    "MASON · PILOT",
    snapshot.portraitComms.mason.pulse,
    "#59c9ff",
  );
  drawPortraitPanel(
    context,
    assets,
    "miaPortrait",
    866,
    "MIA · WATCH",
    snapshot.portraitComms.mia.pulse,
    "#66efbd",
  );
}

export function MonitoringCinematic({
  reducedMotion,
  ariaLabel,
  fallbackSrc = FALLBACK_IMAGE,
  onComplete,
}: MonitoringCinematicProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let assets: MonitoringAssets | null = null;
    let animationFrame = 0;
    let elapsedMs = 0;
    let startedAt = 0;
    let intersectsViewport = true;
    let completionAnnounced = false;
    let observer: IntersectionObserver | null = null;
    const context = canvas.getContext("2d", { alpha: true });
    if (!context) return;

    const configureCanvas = () => {
      const pixelRatio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const width = Math.round(LOGICAL_WIDTH * pixelRatio);
      const height = Math.round(LOGICAL_HEIGHT * pixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.imageSmoothingEnabled = false;
    };

    const renderElapsed = (nextElapsedMs: number) => {
      if (!assets) return;
      configureCanvas();
      drawFrame(context, assets, getMonitoringCinematicSnapshot(nextElapsedMs, reducedMotion));
      canvas.dataset.ready = "true";
      if (!completionAnnounced && nextElapsedMs >= MONITORING_CINEMATIC_DURATION_MS) {
        completionAnnounced = true;
        onCompleteRef.current?.();
      }
    };

    const pause = () => {
      if (!animationFrame) return;
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    };

    const tick = (now: number) => {
      animationFrame = 0;
      if (disposed || document.hidden || !intersectsViewport) return;
      elapsedMs = Math.min(MONITORING_CINEMATIC_DURATION_MS, now - startedAt);
      renderElapsed(elapsedMs);
      if (elapsedMs < MONITORING_CINEMATIC_DURATION_MS) {
        animationFrame = window.requestAnimationFrame(tick);
      }
    };

    const resume = () => {
      if (disposed || !assets || document.hidden || !intersectsViewport || animationFrame) return;
      if (reducedMotion || elapsedMs >= MONITORING_CINEMATIC_DURATION_MS) {
        renderElapsed(MONITORING_CINEMATIC_DURATION_MS);
        return;
      }
      startedAt = performance.now() - elapsedMs;
      animationFrame = window.requestAnimationFrame(tick);
    };

    const syncVisibility = () => {
      if (document.hidden || !intersectsViewport) pause();
      else resume();
    };

    const handleResize = () => renderElapsed(reducedMotion ? MONITORING_CINEMATIC_DURATION_MS : elapsedMs);

    document.addEventListener("visibilitychange", syncVisibility);
    window.addEventListener("resize", handleResize);
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(([entry]) => {
        intersectsViewport = entry?.isIntersecting ?? true;
        syncVisibility();
      }, { threshold: 0.01 });
      observer.observe(canvas);
    }

    void preloadMonitoringCinematicAssets()
      .then((loadedAssets) => {
        if (disposed) return;
        const hasUnresolvedLayer = loadedAssets.missingOptional.some((assetId) =>
          resolveCinematicAsset(loadedAssets, assetId) === null,
        );
        if (hasUnresolvedLayer) {
          canvas.dataset.ready = "false";
          return;
        }
        assets = loadedAssets;
        elapsedMs = reducedMotion ? MONITORING_CINEMATIC_DURATION_MS : 0;
        renderElapsed(elapsedMs);
        resume();
      })
      .catch(() => {
        canvas.dataset.ready = "false";
      });

    return () => {
      disposed = true;
      pause();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("resize", handleResize);
    };
  }, [reducedMotion]);

  return (
    <div className={styles.monitoringCinematic} role="img" aria-label={ariaLabel}>
      <Image
        className={styles.monitoringCinematicFallback}
        src={fallbackSrc}
        alt=""
        fill
        sizes="(max-width: 900px) 100vw, 1200px"
        priority
        unoptimized
      />
      <canvas
        className={styles.monitoringCinematicCanvas}
        ref={canvasRef}
        width={LOGICAL_WIDTH}
        height={LOGICAL_HEIGHT}
        aria-hidden="true"
      />
    </div>
  );
}
