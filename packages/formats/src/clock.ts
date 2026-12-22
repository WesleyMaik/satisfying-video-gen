import { clamp, progress, type SimEvent } from "@sve/core";
import { drawText, mix, roundedRect, withAlpha, type Ctx } from "@sve/render";
import type { Theme } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "./contract";

/** `countdown` shows the time left, `bar` fills up toward the end. */
export const clockStyleSchema = z.enum(["none", "countdown", "bar", "both"]);
export type ClockStyle = z.infer<typeof clockStyleSchema>;

/** The clock turns red, shakes and ticks out loud from here on. */
const PANIC_SEC = 10;
const BAR = { width: 820, height: 26 };
const COLORS = ["#37d67a", "#ffd23f", "#ff2e3e"] as const;

/** Instant the clock runs out: the rule's time limit, or else the outcome. */
const endOf = (result: SimulationResult): number => result.limitSec ?? result.decidedSec;

/** One audible tick per second of the final countdown. */
export function clockEvents(result: SimulationResult): SimEvent[] {
  return Array.from({ length: PANIC_SEC }, (_, i) => PANIC_SEC - i)
    .map((left): SimEvent => ({ timeSec: endOf(result) - left, type: "clock", intensity: 1 - (left - 1) / PANIC_SEC, value: left }))
    .filter(({ timeSec }) => timeSec > 0 && timeSec < result.decidedSec);
}

function label(leftSec: number): string {
  if (leftSec < PANIC_SEC) return leftSec.toFixed(1);
  const whole = Math.ceil(leftSec);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** Draws the clock centered at `y`; it stops at the outcome and fades away. */
export function drawClock(ctx: Ctx, style: ClockStyle, result: SimulationResult, theme: Theme, y: number, simSec: number): void {
  if (style === "none") return;
  const endSec = endOf(result);
  const nowSec = Math.min(simSec, result.decidedSec);
  const opacity = 1 - progress(simSec, result.decidedSec + 0.4, result.decidedSec + 0.8);
  if (opacity <= 0) return;
  const left = Math.max(0, endSec - nowSec);
  const filled = clamp(nowSec / endSec, 0, 1);
  const panic = left < PANIC_SEC ? 1 - left / PANIC_SEC : 0;
  const inPanic = left < PANIC_SEC;
  const color = inPanic ? COLORS[2] : filled < 0.5 ? mix(COLORS[0], COLORS[1], filled * 2) : mix(COLORS[1], COLORS[2], (filled - 0.5) * 1.2);
  // Every whole second lands as a hit that decays before the next one.
  const beat = inPanic && left > 0 ? Math.exp(-(1 - (left % 1)) * 5) : 0;

  ctx.save();
  ctx.globalAlpha *= opacity;
  if (inPanic) {
    const edge = ctx.createRadialGradient(540, 960, 620, 540, 960, 1150);
    edge.addColorStop(0, withAlpha(color, 0));
    edge.addColorStop(1, withAlpha(color, (0.16 + 0.3 * beat) * (0.4 + 0.6 * panic)));
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 1080, 1920);
  }
  const tremble = inPanic ? 2 + panic * 7 : 0;
  ctx.translate(540 + Math.sin(simSec * 61) * tremble, y + Math.cos(simSec * 53) * tremble * 0.6);
  ctx.rotate(Math.sin(simSec * 37) * panic * 0.035);

  if (style !== "countdown") {
    roundedRect(ctx, -BAR.width / 2, -BAR.height / 2, BAR.width, BAR.height, BAR.height / 2);
    ctx.fillStyle = "rgba(4,6,14,0.7)";
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(-BAR.width / 2, -BAR.height / 2, BAR.width * filled, BAR.height);
    ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.55 * beat})`;
    ctx.fillRect(-BAR.width / 2 + BAR.width * filled - 10, -BAR.height / 2, 10, BAR.height);
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.stroke();
  }
  if (style !== "bar") {
    const scale = 1 + panic * 0.2 + beat * 0.22;
    ctx.scale(scale, scale);
    roundedRect(ctx, -92, -38, 184, 76, 38);
    ctx.fillStyle = inPanic ? mix("#2a0208", color, 0.25 + 0.6 * beat) : "rgba(4,6,14,0.92)";
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = color;
    ctx.stroke();
    drawText(ctx, label(left), 0, 2, { font: theme.font, size: 58, color: "#ffffff", maxWidth: 160 });
  }
  ctx.restore();
}
