import { clamp, easeOutBack, envelope, lerp, progress } from "@sve/core";
import type { CameraState, Stage } from "@sve/director";
import { drawConfetti, drawText, FRAME, roundedRect, withAlpha, type Ctx } from "@sve/render";
import type { Skin, Theme } from "@sve/skins";

/** Moves the subject to the stage center while zooming around it. */
export function applyCamera(ctx: Ctx, camera: CameraState, stage: Stage): void {
  const centerX = stage.x + stage.width / 2;
  const centerY = stage.y + stage.height / 2;
  ctx.translate(
    lerp(camera.focus.x, centerX, camera.pull) + camera.shake.x,
    lerp(camera.focus.y, centerY, camera.pull) + camera.shake.y,
  );
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.focus.x, -camera.focus.y);
}

export function drawSpotlight(ctx: Ctx, camera: CameraState, stage: Stage): void {
  if (camera.spotlight <= 0) return;
  const x = stage.x + stage.width / 2;
  const y = stage.y + stage.height / 2;
  const shade = ctx.createRadialGradient(x, y, 120, x, y, 760);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.28, `rgba(0,0,0,${camera.spotlight * 0.45})`);
  shade.addColorStop(1, `rgba(0,0,0,${camera.spotlight})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, FRAME.width, FRAME.height);
}

export function drawCaption(ctx: Ctx, camera: CameraState, stage: Stage, theme: Theme): void {
  const { caption } = camera;
  if (!caption) return;
  const y = stage.y + stage.height * 0.83;
  const scale = 0.7 + 0.3 * easeOutBack(progress(caption.ageSec, 0, 0.3));
  ctx.save();
  ctx.globalAlpha = clamp(caption.opacity * 1.6, 0, 1);
  const shade = ctx.createLinearGradient(0, y - 190, 0, y + 150);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(0.5, "rgba(0,0,0,0.55)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(stage.x, y - 190, stage.width, 340);
  ctx.translate(FRAME.width / 2, y);
  ctx.scale(scale, scale);
  drawText(ctx, caption.text, 0, 0, {
    font: theme.font,
    size: 118,
    color: "#ffffff",
    accent: theme.accent,
    outline: "#05060c",
    maxWidth: 940,
  });
  if (caption.sub) {
    drawText(ctx, caption.sub, 0, 88, { font: theme.font, size: 42, weight: "regular", color: "#ffffff", outline: "#05060c", maxWidth: 900 });
  }
  ctx.restore();
}

/** Tape-rewind treatment between the cold open and the real start. */
export function drawRewind(ctx: Ctx, t: number, videoSec: number): void {
  const strength = envelope(t, 0, 1, 0.12, 0.2);
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.fillStyle = "rgba(20,32,60,0.28)";
  ctx.fillRect(0, 0, FRAME.width, FRAME.height);
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  for (let i = 0; i < 5; i += 1) {
    const y = ((videoSec * 2600 + i * 431) % (FRAME.height + 200)) - 100;
    ctx.fillRect(0, FRAME.height - y, FRAME.width, 26 + i * 11);
  }
  ctx.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < FRAME.height; y += 8) ctx.fillRect(0, y, FRAME.width, 3);
  ctx.fillStyle = "#ffffff";
  for (const x of [470, 545]) {
    ctx.beginPath();
    ctx.moveTo(x + 66, FRAME.height / 2 - 48);
    ctx.lineTo(x, FRAME.height / 2);
    ctx.lineTo(x + 66, FRAME.height / 2 + 48);
    ctx.fill();
  }
  ctx.restore();
}

export interface TitleLayout {
  titleY: number;
  titleSize: number;
  subtitleY?: number;
  subtitleSize?: number;
}

export function drawTitle(ctx: Ctx, skin: Skin, layout: TitleLayout): void {
  const { theme, copy } = skin;
  drawText(ctx, copy.title, FRAME.width / 2, layout.titleY, {
    font: theme.font,
    size: layout.titleSize,
    color: theme.text,
    accent: theme.accent,
    maxWidth: 980,
  });
  if (copy.subtitle && layout.subtitleY) {
    drawText(ctx, copy.subtitle, FRAME.width / 2, layout.subtitleY, {
      font: theme.font,
      size: layout.subtitleSize ?? 30,
      weight: "regular",
      color: withAlpha(theme.text, 0.78),
      accent: theme.accent,
      maxWidth: 980,
    });
  }
}

export function drawHandle(ctx: Ctx, skin: Skin, y: number): void {
  if (!skin.copy.handle) return;
  drawText(ctx, skin.copy.handle, FRAME.width / 2, y, {
    font: skin.theme.font,
    size: 30,
    weight: "regular",
    color: withAlpha(skin.theme.text, 0.7),
  });
}

/** Fills `{winner}` and other placeholders in skin copy. */
export function fillCopy(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => String(values[key] ?? match));
}

/** Winner banner with confetti; `ageSec` counts from the decisive moment. */
export function drawWinner(ctx: Ctx, skin: Skin, label: string, color: string, y: number, ageSec: number, sub = ""): void {
  if (ageSec < 0) return;
  const { theme, copy } = skin;
  drawConfetti(ctx, FRAME.width / 2, y + 60, ageSec, [color, "#ffffff", theme.accent], 77);
  const scale = 0.5 + 0.5 * easeOutBack(progress(ageSec, 0, 0.35));
  ctx.save();
  ctx.globalAlpha = progress(ageSec, 0, 0.15);
  ctx.translate(FRAME.width / 2, y);
  ctx.scale(scale, scale);
  roundedRect(ctx, -440, -92, 880, 184, 92);
  ctx.fillStyle = "rgba(4,6,12,0.86)";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = 40;
  ctx.stroke();
  ctx.shadowBlur = 0;
  drawText(ctx, fillCopy(copy.winner.replace("{winner}", "*{winner}*"), { winner: label.toUpperCase() }), 0, 0, {
    font: theme.font,
    size: 104,
    color: "#ffffff",
    accent: color,
    maxWidth: 780,
  });
  const line = sub || copy.winnerSub;
  if (line) {
    drawText(ctx, line, 0, 138, { font: theme.font, size: 46, weight: "regular", color: "#ffffff", outline: "#05060c", maxWidth: 860 });
  }
  ctx.restore();
}
