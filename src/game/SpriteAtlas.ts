export type SpriteFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
};

export type SpriteAtlas<FrameId extends string = string> = {
  source: CanvasImageSource;
  frames: Readonly<Record<FrameId, SpriteFrame>>;
};

export function drawSpriteFrame<FrameId extends string>(
  context: CanvasRenderingContext2D,
  atlas: SpriteAtlas<FrameId>,
  frameId: FrameId,
  x: number,
  y: number,
) {
  const frame = atlas.frames[frameId];
  context.drawImage(
    atlas.source,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    Math.round(x - frame.anchorX),
    Math.round(y - frame.anchorY),
    frame.width,
    frame.height,
  );
}

export function drawSpriteFrameScaled<FrameId extends string>(
  context: CanvasRenderingContext2D,
  atlas: SpriteAtlas<FrameId>,
  frameId: FrameId,
  x: number,
  y: number,
  width: number,
  height: number,
  flipX = false,
) {
  const frame = atlas.frames[frameId];
  if (!frame) return;
  context.save();
  context.translate(Math.round(x), Math.round(y));
  if (flipX) context.scale(-1, 1);
  context.drawImage(
    atlas.source,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    Math.round(-width / 2),
    Math.round(-height / 2),
    Math.round(width),
    Math.round(height),
  );
  context.restore();
}
