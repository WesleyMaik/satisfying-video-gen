import { clamp } from "@sve/core";
import { createLayer, type Ctx } from "@sve/render";
import type { Course } from "./map";
import { BOARD, TILE } from "./simulate";

/** Vertical strip of square animation frames. */
export const WATER_FRAMES = "objects/water-frames.png";
const FRAMES_PER_SEC = 14;
/** Tiles covered by one repetition of the texture. */
const TEXTURE_TILES = 2;
const FLAT = "#0b1cf5";
const FOAM = "#e4f8ff";

const frameCache = new WeakMap<HTMLImageElement, HTMLCanvasElement[]>();

function framesOf(strip: HTMLImageElement): HTMLCanvasElement[] {
  const cached = frameCache.get(strip);
  if (cached) return cached;
  const side = strip.naturalWidth;
  const frames = Array.from({ length: Math.floor(strip.naturalHeight / side) }, (_, index) => {
    const size = TILE * TEXTURE_TILES;
    const { canvas, ctx } = createLayer(size, size);
    ctx.drawImage(strip, 0, index * side, side, side, 0, 0, size, size);
    return canvas;
  });
  frameCache.set(strip, frames);
  return frames;
}

let layer: ReturnType<typeof createLayer> | undefined;

/** Flooded tiles up to `level` in walking distance, with foam at the front. */
export function drawWater(ctx: Ctx, course: Course, level: number, simSec: number, strip: HTMLImageElement | undefined): void {
  const { columns, rows, distance } = course;
  const width = columns * TILE;
  const height = rows * TILE;
  if (layer?.canvas.width !== width || layer.canvas.height !== height) layer = createLayer(width, height);
  const water = layer.ctx;
  water.setTransform(1, 0, 0, 1, 0, 0);
  water.globalCompositeOperation = "source-over";
  water.globalAlpha = 1;
  water.clearRect(0, 0, width, height);

  const wetness = (tile: number): number => {
    const away = distance[tile] ?? -1;
    return away < 0 ? 0 : clamp(level + 1 - away, 0, 1);
  };
  const wet = distance.flatMap((_, tile) => (wetness(tile) > 0 ? [{ tile, x: (tile % columns) * TILE, y: Math.floor(tile / columns) * TILE }] : []));
  /** Offset toward the flooded neighbor the water comes from. */
  const upstream = (tile: number): [number, number] => {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const other = distance[tile + dy * columns + dx] ?? -1;
      if (other >= 0 && other < (distance[tile] ?? 0)) return [dx, dy];
    }
    return [0, 0];
  };
  // The front pours out of its neighbor as swelling blobs, never a staircase.
  const trace = (target: Ctx, grow: number): void => {
    target.beginPath();
    for (const { tile, x, y } of wet) {
      const amount = wetness(tile);
      if (amount >= 1 && grow === 0) target.rect(x, y, TILE, TILE);
      if (amount < 1 || grow > 0) {
        const [dx, dy] = upstream(tile);
        const centerX = x + TILE * (0.5 + dx * (1 - amount));
        const centerY = y + TILE * (0.5 + dy * (1 - amount));
        const radius = TILE * 0.7 * (1 + 0.07 * Math.sin(simSec * 5 + tile * 1.7)) + grow;
        target.moveTo(centerX + radius, centerY);
        target.arc(centerX, centerY, radius, 0, Math.PI * 2);
      }
    }
  };

  ctx.save();
  ctx.translate(BOARD.x, BOARD.y);
  if (strip) {
    ctx.fillStyle = FOAM;
    ctx.globalAlpha *= 0.85;
    trace(ctx, 9);
    ctx.fill();
    ctx.globalAlpha /= 0.85;
  }
  water.fillStyle = FLAT;
  trace(water, 0);
  water.fill();

  if (strip) {
    water.globalCompositeOperation = "source-atop";
    const frames = framesOf(strip);
    const position = simSec * FRAMES_PER_SEC;
    const index = Math.floor(position) % frames.length;
    [frames[index], frames[(index + 1) % frames.length]].forEach((frame, step) => {
      const pattern = frame && water.createPattern(frame, "repeat");
      if (!pattern) return;
      water.globalAlpha = step === 0 ? 1 : position % 1;
      water.fillStyle = pattern;
      water.fillRect(0, 0, width, height);
    });
    water.globalAlpha = 1;
    // Deeper behind the front, bright where it has just arrived.
    for (const { tile, x, y } of wet) {
      const depth = level - (distance[tile] ?? 0);
      water.fillStyle = depth < 5 ? `rgba(150,232,255,${0.34 * (1 - Math.max(0, depth) / 5)})` : `rgba(4,28,120,${Math.min(0.42, (depth - 5) * 0.016)})`;
      water.fillRect(x, y, TILE, TILE);
    }
    drawCaustics(water, width, height, simSec);
    drawShore(water, course, wet, wetness, simSec);
  }
  ctx.drawImage(layer.canvas, 0, 0);
  ctx.restore();
}

/** Slow bands of light, the cue that reads as a liquid surface. */
function drawCaustics(water: Ctx, width: number, height: number, simSec: number): void {
  water.lineCap = "round";
  for (let band = 0; band < 17; band += 1) {
    const base = (band / 17) * (height + 80) - 40;
    water.strokeStyle = `rgba(214,246,255,${0.1 + 0.1 * Math.sin(band * 2.3 + simSec * 1.3)})`;
    water.lineWidth = 5 + 3 * Math.sin(band * 1.7);
    water.beginPath();
    for (let x = 0; x <= width; x += 24) {
      const y = base + 15 * Math.sin(x * 0.017 + band * 1.9 + simSec * 1.6) + 8 * Math.sin(x * 0.041 - simSec * 2.2 + band);
      water.lineTo(x, y);
    }
    water.stroke();
  }
}

/** Foam lapping against the walls. */
function drawShore(water: Ctx, course: Course, wet: ReadonlyArray<{ tile: number; x: number; y: number }>, wetness: (tile: number) => number, simSec: number): void {
  water.strokeStyle = FOAM;
  water.globalAlpha = 0.55;
  water.lineWidth = 5;
  water.beginPath();
  for (const { tile, x, y } of wet) {
    if (wetness(tile) < 1) continue;
    const column = tile % course.columns;
    const isWall = (dx: number, dy: number): boolean => course.wall[tile + dy * course.columns + dx] !== false || column + dx < 0 || column + dx >= course.columns;
    const lap = (along: number): number => 7 + 4 * Math.sin(along * 0.07 + simSec * 3.2);
    for (const side of [-1, 1]) {
      const edgeX = side < 0 ? x : x + TILE;
      const edgeY = side < 0 ? y : y + TILE;
      for (let step = 0; step <= 4 && isWall(side, 0); step += 1) {
        const along = y + (step * TILE) / 4;
        if (step === 0) water.moveTo(edgeX - side * lap(along), along);
        else water.lineTo(edgeX - side * lap(along), along);
      }
      for (let step = 0; step <= 4 && isWall(0, side); step += 1) {
        const along = x + (step * TILE) / 4;
        if (step === 0) water.moveTo(along, edgeY - side * lap(along));
        else water.lineTo(along, edgeY - side * lap(along));
      }
    }
  }
  water.stroke();
  water.globalAlpha = 1;
}
