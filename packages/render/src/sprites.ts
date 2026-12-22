import { clamp } from "@sve/core";
import { spritePath, type Faction } from "@sve/skins";
import { createLayer, type Ctx } from "./canvas";
import { darken, lighten, withAlpha } from "./color";

export type Mood = "calm" | "angry" | "scared" | "happy" | "dead";

export interface SpriteOptions {
  angle?: number;
  alpha?: number;
  /** White-hot overlay in [0, 1], used on conversion and impact. */
  flash?: number;
  /** Direction the eyes look at, as a unit-ish vector. */
  look?: { x: number; y: number };
  mood?: Mood;
  /** Horizontal and vertical squash. */
  squash?: number;
}

const BUCKETS = [64, 128, 256, 512, 1024];
const OUTLINE_RATIO = 0.045;

/**
 * Loaded and pre-rasterized contestant artwork. Sprites get a dark sticker
 * outline once per size bucket, so hundreds of them stay cheap per frame.
 */
export class SpriteBank {
  readonly #rasters = new Map<string, HTMLCanvasElement>();
  readonly #whites = new Map<HTMLCanvasElement, HTMLCanvasElement>();

  constructor(private readonly images: ReadonlyMap<string, HTMLImageElement>) {}

  /** Raw loaded image by asset path. */
  image(path: string): HTMLImageElement {
    const image = this.images.get(path);
    if (!image) throw new Error(`Sprite was not preloaded: ${path}`);
    return image;
  }

  /** Free-form sprite with a sticker outline. */
  draw(ctx: Ctx, faction: Faction, x: number, y: number, size: number, options: SpriteOptions = {}): void {
    if (faction.sprite.kind === "flag" || faction.sprite.kind === "ball") {
      this.drawBall(ctx, faction, x, y, size, options);
      return;
    }
    this.#stamp(ctx, this.#raster(faction, size, "sticker"), faction, x, y, size * (1 + OUTLINE_RATIO * 4), size, options);
  }

  /** Sprite inside a glossy ball, for bouncing contestants. */
  drawBall(ctx: Ctx, faction: Faction, x: number, y: number, size: number, options: SpriteOptions = {}): void {
    this.#stamp(ctx, this.#raster(faction, size, "ball"), faction, x, y, size, size, options);
  }

  #stamp(
    ctx: Ctx,
    raster: HTMLCanvasElement,
    faction: Faction,
    x: number,
    y: number,
    drawnSize: number,
    size: number,
    options: SpriteOptions,
  ): void {
    ctx.save();
    ctx.globalAlpha *= options.alpha ?? 1;
    ctx.translate(x, y);
    if (options.angle) ctx.rotate(options.angle);
    if (options.squash) ctx.scale(1 + options.squash, 1 - options.squash);
    ctx.drawImage(raster, -drawnSize / 2, -drawnSize / 2, drawnSize, drawnSize);
    if (faction.eyes) drawEyes(ctx, size, faction.eyes, options.mood ?? "calm", options.look ?? { x: 0, y: 0 });
    if (options.flash && options.flash > 0) {
      ctx.globalAlpha *= clamp(options.flash, 0, 1);
      ctx.drawImage(this.#white(raster), -drawnSize / 2, -drawnSize / 2, drawnSize, drawnSize);
    }
    ctx.restore();
  }

  #white(raster: HTMLCanvasElement): HTMLCanvasElement {
    const cached = this.#whites.get(raster);
    if (cached) return cached;
    const { canvas, ctx } = createLayer(raster.width, raster.height);
    ctx.drawImage(raster, 0, 0);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    this.#whites.set(raster, canvas);
    return canvas;
  }

  #raster(faction: Faction, size: number, shape: "sticker" | "ball"): HTMLCanvasElement {
    const bucket = BUCKETS.find((candidate) => candidate >= size) ?? 1024;
    const key = `${shape}:${faction.id}:${bucket}`;
    const cached = this.#rasters.get(key);
    if (cached) return cached;
    const canvas = shape === "sticker" ? this.#sticker(faction, bucket) : this.#ball(faction, bucket);
    this.#rasters.set(key, canvas);
    return canvas;
  }

  #sticker(faction: Faction, size: number): HTMLCanvasElement {
    const image = this.image(spritePath(faction.sprite) ?? "");
    const outline = size * OUTLINE_RATIO;
    const { canvas, ctx } = createLayer(size + outline * 4, size + outline * 4);
    const silhouette = createLayer(size, size);
    containImage(silhouette.ctx, image, size);
    silhouette.ctx.globalCompositeOperation = "source-in";
    silhouette.ctx.fillStyle = "#05060c";
    silhouette.ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 20; i += 1) {
      const angle = (i / 20) * Math.PI * 2;
      ctx.drawImage(silhouette.canvas, outline * 2 + Math.cos(angle) * outline, outline * 2 + Math.sin(angle) * outline);
    }
    ctx.translate(outline * 2, outline * 2);
    containImage(ctx, image, size);
    return canvas;
  }

  #ball(faction: Faction, size: number): HTMLCanvasElement {
    const { canvas, ctx } = createLayer(size, size);
    const radius = size / 2;
    const rim = Math.max(1.5, size * 0.03);
    ctx.save();
    ctx.beginPath();
    ctx.arc(radius, radius, radius - rim * 0.5, 0, Math.PI * 2);
    ctx.clip();
    const path = spritePath(faction.sprite);
    if (faction.sprite.kind === "flag" && path) {
      ctx.drawImage(this.image(path), 0, 0, size, size);
    } else {
      const fill = ctx.createRadialGradient(radius * 0.7, radius * 0.6, radius * 0.1, radius, radius, radius);
      fill.addColorStop(0, lighten(faction.color, 0.35));
      fill.addColorStop(0.6, faction.color);
      fill.addColorStop(1, darken(faction.color, 0.35));
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, size, size);
      if (path) {
        const inner = size * (faction.sprite.kind === "image" ? 1 : 0.72);
        ctx.translate((size - inner) / 2, (size - inner) / 2);
        containImage(ctx, this.image(path), inner);
      }
    }
    ctx.restore();
    shadeSphere(ctx, radius);
    ctx.beginPath();
    ctx.arc(radius, radius, radius - rim, 0, Math.PI * 2);
    ctx.lineWidth = rim * 2;
    ctx.strokeStyle = faction.sprite.kind === "flag" ? "#ffffff" : lighten(faction.color, 0.45);
    ctx.stroke();
    return canvas;
  }
}

function containImage(ctx: Ctx, image: HTMLImageElement, size: number): void {
  const ratio = image.naturalWidth / Math.max(1, image.naturalHeight);
  const width = ratio >= 1 ? size : size * ratio;
  const height = ratio >= 1 ? size / ratio : size;
  ctx.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
}

/** Key light, rim shade and highlight that make a flat disc read as a ball. */
function shadeSphere(ctx: Ctx, radius: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(radius, radius, radius, 0, Math.PI * 2);
  ctx.clip();
  const shade = ctx.createRadialGradient(radius * 0.72, radius * 0.62, radius * 0.3, radius, radius, radius);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.75, "rgba(0,0,0,0.08)");
  shade.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, radius * 2, radius * 2);
  const shine = ctx.createRadialGradient(radius * 0.62, radius * 0.42, 0, radius * 0.62, radius * 0.42, radius * 0.55);
  shine.addColorStop(0, "rgba(255,255,255,0.55)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = shine;
  ctx.fillRect(0, 0, radius * 2, radius * 2);
  ctx.restore();
}

function drawEyes(
  ctx: Ctx,
  size: number,
  eyes: NonNullable<Faction["eyes"]>,
  mood: Mood,
  look: { x: number; y: number },
): void {
  const radius = eyes.size * size * (mood === "scared" ? 1.18 : 1);
  const offset = (eyes.spacing * size) / 2;
  const y = eyes.y * size;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#0a0b12";
  for (const side of [-1, 1]) {
    const x = side * Math.max(offset, radius * 0.98);
    ctx.lineWidth = size * 0.045;
    if (mood === "happy" || mood === "dead") {
      ctx.beginPath();
      if (mood === "happy") {
        ctx.arc(x, y + radius * 0.4, radius * 0.75, Math.PI * 1.1, Math.PI * 1.9);
      } else {
        const arm = radius * 0.6;
        ctx.moveTo(x - arm, y - arm);
        ctx.lineTo(x + arm, y + arm);
        ctx.moveTo(x + arm, y - arm);
        ctx.lineTo(x - arm, y + arm);
      }
      ctx.lineWidth = size * 0.07;
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = size * 0.035;
    ctx.stroke();
    const pupil = radius * (mood === "scared" ? 0.36 : 0.52);
    const travel = radius - pupil;
    ctx.beginPath();
    ctx.arc(x + clamp(look.x, -1, 1) * travel * 0.8, y + clamp(look.y, -1, 1) * travel * 0.8, pupil, 0, Math.PI * 2);
    ctx.fillStyle = "#0a0b12";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + clamp(look.x, -1, 1) * travel * 0.8 - pupil * 0.3, y + clamp(look.y, -1, 1) * travel * 0.8 - pupil * 0.35, pupil * 0.32, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    if (mood === "angry") {
      ctx.beginPath();
      ctx.moveTo(x - radius * 1.05, y - radius * (side < 0 ? 1.15 : 0.45));
      ctx.lineTo(x + radius * 1.05, y - radius * (side < 0 ? 0.45 : 1.15));
      ctx.lineWidth = size * 0.065;
      ctx.stroke();
    }
  }
}

const glowCache = new Map<string, HTMLCanvasElement>();

/** Soft additive glow; far cheaper than `shadowBlur` on many objects. */
export function drawGlow(ctx: Ctx, color: string, x: number, y: number, radius: number, alpha = 1): void {
  let sprite = glowCache.get(color);
  if (!sprite) {
    const layer = createLayer(128, 128);
    const gradient = layer.ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, withAlpha(color, 0.9));
    gradient.addColorStop(0.35, withAlpha(color, 0.35));
    gradient.addColorStop(1, withAlpha(color, 0));
    layer.ctx.fillStyle = gradient;
    layer.ctx.fillRect(0, 0, 128, 128);
    sprite = layer.canvas;
    glowCache.set(color, sprite);
  }
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= clamp(alpha, 0, 1);
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}
