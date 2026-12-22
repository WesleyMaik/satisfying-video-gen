import { createRng } from "@sve/core";
import type { Theme } from "@sve/skins";
import { createLayer, FRAME, type Ctx } from "./canvas";
import { darken, lighten, withAlpha } from "./color";
import { drawGlow } from "./sprites";

const cache = new Map<string, HTMLCanvasElement>();

/** Full-frame background for a theme; static, so it is painted only once. */
export function drawBackdrop(ctx: Ctx, theme: Theme): void {
  const key = JSON.stringify([theme.background, theme.backdrop, theme.accent]);
  let canvas = cache.get(key);
  if (!canvas) {
    const layer = createLayer(FRAME.width, FRAME.height);
    paint(layer.ctx, theme);
    canvas = layer.canvas;
    cache.set(key, canvas);
  }
  ctx.drawImage(canvas, 0, 0);
}

function paint(ctx: Ctx, theme: Theme): void {
  const { width, height } = FRAME;
  const [top, bottom] = theme.background;
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
  const rng = createRng(theme.backdrop);

  switch (theme.backdrop) {
    case "plain":
      return;
    case "grid":
      ctx.strokeStyle = withAlpha(theme.accent, 0.05);
      ctx.lineWidth = 2;
      for (let x = 0; x <= width; x += 90) line(ctx, x, 0, x, height);
      for (let y = 0; y <= height; y += 90) line(ctx, 0, y, width, y);
      return;
    case "nebula":
      drawGlow(ctx, "#3b3fae", 180, 260, 620, 0.45);
      drawGlow(ctx, "#7a2d86", 960, 320, 560, 0.45);
      drawGlow(ctx, "#5c2a7e", 140, 1640, 520, 0.4);
      drawGlow(ctx, "#3a55c4", 860, 1620, 640, 0.45);
      stars(ctx, rng, 110);
      return;
    case "stars":
      stars(ctx, rng, 220);
      return;
    case "checker":
      for (let row = 0; row < 16; row += 1) {
        for (let column = 0; column < 9; column += 1) {
          if ((row + column) % 2 === 0) continue;
          ctx.fillStyle = withAlpha(theme.accent, 0.12);
          ctx.fillRect(column * 120, row * 120, 120, 120);
        }
      }
      return;
    case "bricks":
      for (let row = -1; row < 14; row += 1) {
        for (let column = -1; column < 6; column += 1) {
          const x = column * 290 + (row % 2 === 0 ? 0 : 145) + rng.range(-10, 10);
          const y = row * 146;
          const tone = rng.next();
          ctx.fillStyle = tone > 0.5 ? withAlpha(lighten(top, 0.5), (tone - 0.5) * 0.12) : withAlpha(darken(top, 0.8), 0.2);
          ctx.beginPath();
          ctx.roundRect(x + 4, y + 4, 282, 138, 10);
          ctx.fill();
          ctx.strokeStyle = "rgba(0,0,0,0.45)";
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      }
      return;
  }
}

function stars(ctx: Ctx, rng: ReturnType<typeof createRng>, count: number): void {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.08, 0.5)})`;
    ctx.beginPath();
    ctx.arc(rng.range(0, FRAME.width), rng.range(0, FRAME.height), rng.range(0.6, 2.2), 0, Math.PI * 2);
    ctx.fill();
  }
}

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}
