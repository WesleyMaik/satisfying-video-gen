import { createRng, easeOutBack, easeOutCubic, progress } from "@sve/core";
import type { Ctx } from "./canvas";
import { drawText, type TextStyle } from "./text";

/** Expanding ring; `t` runs from 0 to 1 over the effect's life. */
export function drawShockwave(ctx: Ctx, x: number, y: number, radius: number, color: string, t: number, width = 5): void {
  if (t <= 0 || t >= 1) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= (1 - t) * 0.9;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(0.5, width * (1 - t));
  ctx.beginPath();
  ctx.arc(x, y, radius * (0.25 + 0.75 * easeOutCubic(t)), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** Short radial strokes thrown outward from an impact. */
export function drawSparks(ctx: Ctx, x: number, y: number, radius: number, color: string, t: number, count: number, seed: number): void {
  if (t <= 0 || t >= 1) return;
  const rng = createRng(seed);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.globalAlpha *= 1 - t;
  ctx.lineWidth = Math.max(1, radius * 0.06 * (1 - t));
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const angle = rng.range(0, Math.PI * 2);
    const reach = radius * rng.range(0.55, 1);
    const head = reach * easeOutCubic(t);
    const tail = head * 0.62;
    ctx.moveTo(x + Math.cos(angle) * tail, y + Math.sin(angle) * tail);
    ctx.lineTo(x + Math.cos(angle) * head, y + Math.sin(angle) * head);
  }
  ctx.stroke();
  ctx.restore();
}

export interface ShardOptions {
  count: number;
  size: number;
  speed: number;
  gravity: number;
  lifeSec: number;
  colors: readonly string[];
  seed: number;
  /** Center direction in radians; omit for a full circle. */
  direction?: number;
  spread?: number;
  shape?: "square" | "circle";
}

/** Ballistic debris evaluated in closed form from its age. */
export function drawShards(ctx: Ctx, x: number, y: number, ageSec: number, options: ShardOptions): void {
  if (ageSec < 0 || ageSec > options.lifeSec) return;
  const rng = createRng(options.seed);
  const spread = options.spread ?? Math.PI * 2;
  ctx.save();
  for (let i = 0; i < options.count; i += 1) {
    const angle = (options.direction ?? 0) + rng.range(-spread / 2, spread / 2);
    const speed = options.speed * rng.range(0.3, 1);
    const spin = rng.range(-9, 9);
    const life = options.lifeSec * rng.range(0.55, 1);
    const size = options.size * rng.range(0.5, 1);
    const color = options.colors[rng.int(0, options.colors.length - 1)] ?? "#ffffff";
    if (ageSec > life) continue;
    const drag = (1 - Math.exp(-2.2 * ageSec)) / 2.2;
    const px = x + Math.cos(angle) * speed * drag;
    const py = y + Math.sin(angle) * speed * drag + 0.5 * options.gravity * ageSec * ageSec;
    ctx.globalAlpha = 1 - progress(ageSec, life * 0.55, life);
    ctx.fillStyle = color;
    if (options.shape === "circle") {
      ctx.beginPath();
      ctx.arc(px, py, size / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(spin * ageSec);
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** Tumbling paper confetti for victories. */
export function drawConfetti(ctx: Ctx, x: number, y: number, ageSec: number, colors: readonly string[], seed: number, count = 150): void {
  if (ageSec < 0) return;
  const rng = createRng(seed);
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const angle = rng.range(-Math.PI, 0);
    const speed = rng.range(500, 2300);
    const sway = rng.range(0, Math.PI * 2);
    const spin = rng.range(3, 11);
    const width = rng.range(12, 24);
    const color = colors[rng.int(0, colors.length - 1)] ?? "#ffffff";
    const drag = (1 - Math.exp(-3 * ageSec)) / 3;
    const px = x + Math.cos(angle) * speed * drag + Math.sin(ageSec * 3 + sway) * 26;
    const py = y + Math.sin(angle) * speed * drag + 210 * ageSec * ageSec * rng.range(0.6, 1.1);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(sway + ageSec * spin * 0.6);
    ctx.scale(1, Math.cos(ageSec * spin + sway));
    ctx.fillStyle = color;
    ctx.fillRect(-width / 2, -width * 0.28, width, width * 0.56);
    ctx.restore();
  }
  ctx.restore();
}

/** Text that pops in with overshoot, for announcements. */
export function drawPopText(ctx: Ctx, text: string, x: number, y: number, ageSec: number, style: TextStyle, popSec = 0.28): void {
  if (ageSec < 0) return;
  const t = progress(ageSec, 0, popSec);
  ctx.save();
  ctx.translate(x, y);
  const scale = 0.4 + 0.6 * easeOutBack(t);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= progress(ageSec, 0, popSec * 0.5);
  drawText(ctx, text, 0, 0, style);
  ctx.restore();
}

/** Rotating light rays behind a winner. */
export function drawRays(ctx: Ctx, x: number, y: number, radius: number, color: string, angle: number, alpha: number): void {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  const fill = ctx.createRadialGradient(0, 0, radius * 0.1, 0, 0, radius);
  fill.addColorStop(0, color);
  fill.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = fill;
  for (let i = 0; i < 14; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, radius, (i / 14) * Math.PI * 2, ((i + 0.5) / 14) * Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
