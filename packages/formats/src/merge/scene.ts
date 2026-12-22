import { clamp, easeOutBack, easeOutCubic, progress } from "@sve/core";
import { drawConfetti, drawRays, drawShards, drawShockwave, drawText, lighten, withAlpha } from "@sve/render";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, fillCopy } from "../overlays";
import { drawFlask, FLASK } from "../flask";
import { radiusOf, type Drop, type MergeResult } from "./simulate";

function heightAt(drop: Drop, simSec: number, stepSec: number): number {
  const position = (simSec - drop.fromSec) / stepSec;
  const index = clamp(Math.floor(position), 0, Math.max(0, drop.heights.length - 1));
  const from = drop.heights[index] ?? 0;
  const to = drop.heights[index + 1] ?? from;
  return from + (to - from) * clamp(position - index, 0, 1);
}

export function drawMergeWorld({ ctx, result, skin, sprites, simSec }: Scene<MergeResult>): void {
  let pulse = 0;
  for (const { event, ageSec } of recentEvents(result.events, simSec, 0.4)) {
    if (event.type === "merge") pulse = Math.max(pulse, event.intensity * (1 - ageSec / 0.4));
  }
  // The hue travels around the glass.
  drawFlask(ctx, pulse, "rgba(9,13,30,0.82)", (t, alpha) => `hsla(${(t * 360 - simSec * 45 + 3600) % 360},100%,60%,${alpha})`);

  for (const drop of result.drops) {
    if (simSec < drop.fromSec || simSec >= drop.toSec) continue;
    const faction = skin.factions[drop.tier];
    if (!faction) continue;
    const age = simSec - drop.fromSec;
    const pop = drop.tier === 0 ? 1 : 0.72 + 0.28 * easeOutBack(progress(age, 0, 0.26));
    const flash = drop.tier === 0 ? 0 : 1 - progress(age, 0, 0.2);
    sprites.drawBall(ctx, faction, FLASK.x, heightAt(drop, simSec, result.stepSec), radiusOf(drop.tier, result.tiers) * 2 * pop, { flash: flash * 0.8 });
  }

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 0.9)) {
    if (event.type !== "merge") continue;
    const tier = event.actor ?? 0;
    const radius = radiusOf(tier, result.tiers);
    const color = lighten(skin.factions[tier]?.color ?? "#ffffff", 0.4);
    drawShockwave(ctx, FLASK.x, event.y ?? 0, radius * 1.9, "#ffffff", ageSec / 0.55, 7);
    drawShockwave(ctx, FLASK.x, event.y ?? 0, radius * 2.8, color, ageSec / 0.85, 4);
    if (tier >= 3) drawShards(ctx, FLASK.x, event.y ?? 0, ageSec, { count: 8 + tier * 5, size: 12, speed: 500 + tier * 90, gravity: 600, lifeSec: 0.85, colors: [color, "#ffffff"], seed: index, shape: "circle" });
  }
}

export function drawMergeHud({ ctx, result, skin, sprites, simSec, phase }: Scene<MergeResult>): void {
  const { theme, copy } = skin;
  const age = simSec - result.decidedSec - 0.35;
  const done = phase === "main" && age > 0;
  drawText(ctx, copy.title, 540, 1536, { font: theme.font, size: 62, color: theme.text, accent: theme.accent, outline: "rgba(6,8,22,0.7)", maxWidth: 980 });
  const best = Math.max(0, ...result.drops.filter((drop) => drop.fromSec <= simSec).map((drop) => drop.tier));
  if (!done) {
    // The ladder so far: reached tiers in color, the rest still hidden.
    const gap = 88;
    const left = 540 - ((result.tiers - 1) * gap) / 2;
    skin.factions.forEach((faction, tier) => {
      const reached = tier <= best;
      if (reached) sprites.drawBall(ctx, faction, left + tier * gap, 1640, 66);
      else {
        ctx.fillStyle = "rgba(255,255,255,0.09)";
        ctx.beginPath();
        ctx.arc(left + tier * gap, 1640, 31, 0, Math.PI * 2);
        ctx.fill();
        drawText(ctx, "?", left + tier * gap, 1640, { font: theme.font, size: 36, color: "rgba(255,255,255,0.5)" });
      }
    });
  }
  drawHandle(ctx, skin, 1740);
  const final = skin.factions[result.tiers - 1];
  if (!done || !final) return;
  ctx.fillStyle = `rgba(3,4,14,${0.78 * progress(age, 0, 0.3)})`;
  ctx.fillRect(0, 0, 1080, 1920);
  drawRays(ctx, 540, 860, 1100, withAlpha(theme.accent, 0.55), simSec * 0.5, progress(age, 0, 0.4) * 0.8);
  sprites.drawBall(ctx, final, 540, 860, 620 * (0.4 + 0.6 * easeOutBack(progress(age, 0, 0.45))));
  drawConfetti(ctx, 540, 1200, age, [theme.accent, "#ffffff", final.color], 9);
  const rise = easeOutCubic(progress(age, 0.15, 0.5));
  ctx.save();
  ctx.globalAlpha = rise;
  drawText(ctx, copy.winner, 540, 370 - (1 - rise) * 60, { font: theme.font, size: 128, color: theme.accent, outline: "#05060c", maxWidth: 980 });
  drawText(ctx, fillCopy(copy.winnerSub, { winner: final.label }), 540, 1300, { font: theme.font, size: 96, color: "#ffffff", outline: "#05060c", maxWidth: 960 });
  ctx.restore();
}
