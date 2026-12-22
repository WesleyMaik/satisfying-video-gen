import { easeOutBack, easeOutCubic, progress } from "@sve/core";
import { drawGlow, drawShards, drawShockwave, drawText, type Ctx } from "@sve/render";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, drawTitle } from "../overlays";
import { RING, type SpringsResult } from "./simulate";

const EGG_RADIUS = 27;
const hueOf = (angle: number): number => ((angle * 180) / Math.PI + 540) % 360;

/** Block on the rim plus a coil that ends where the egg pushes it. */
function drawSpring(ctx: Ctx, angle: number, tip: number, grown: number, hit: number, coilWidth: number): void {
  const hue = hueOf(angle);
  ctx.save();
  ctx.translate(RING.x, RING.y);
  ctx.rotate(angle);
  ctx.globalAlpha = grown;
  const base = RING.radius + (1 - grown) * 90;
  const lightness = 45 + hit * 35;
  ctx.fillStyle = `hsl(${hue},85%,${lightness}%)`;
  ctx.fillRect(base, -coilWidth * 0.62, coilWidth * 1.24, coilWidth * 1.24);
  const turns = 11;
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = `hsl(${hue},95%,${62 + hit * 25}%)`;
  ctx.beginPath();
  ctx.moveTo(base, 0);
  for (let i = 0; i <= turns; i += 1) {
    const x = base - ((base - tip - 8) * (i + 0.5)) / (turns + 1);
    ctx.lineTo(x, (i % 2 === 0 ? 1 : -1) * coilWidth * 0.4);
  }
  ctx.lineTo(tip + 6, 0);
  ctx.stroke();
  ctx.fillStyle = `hsl(${hue},100%,${80 + hit * 15}%)`;
  ctx.beginPath();
  ctx.arc(tip + 6, 0, coilWidth * 0.28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawSpringsWorld({ ctx, result, skin, sprites, simSec }: Scene<SpringsResult>): void {
  const egg = skin.factions[0];
  if (!egg) return;
  const burst = simSec - result.decidedSec;
  const coilWidth = Math.min(34, (Math.PI * RING.radius) / result.eggs / 1.45);
  const hits = new Map<string, number>();
  for (const { event, ageSec } of recentEvents(result.events, simSec, 0.3)) {
    if (event.type === "note") hits.set(`${event.actor}:${event.target}`, 1 - ageSec / 0.3);
  }

  for (let index = 0; index < result.eggs; index += 1) {
    const launched = simSec - (result.launchSec[index] ?? 0);
    if (launched < -0.3) continue;
    const offset = result.offsetAt(index, simSec);
    const angle = result.angleOf(index);
    for (const side of [1, -1]) {
      // The far spring appears when the egg first reaches it.
      const grown = easeOutBack(progress(launched, side > 0 ? -0.3 : result.periodSec / 2 - 0.3, side > 0 ? 0 : result.periodSec / 2));
      if (grown <= 0) continue;
      const reach = launched >= 0 && burst < 0 ? offset * side + EGG_RADIUS : 0;
      const direction = side > 0 ? angle : angle + Math.PI;
      if (burst >= 0) {
        const away = easeOutCubic(progress(burst, 0, 1.6));
        ctx.save();
        ctx.globalAlpha = 1 - away;
        ctx.translate(Math.cos(direction) * away * 620, Math.sin(direction) * away * 620 + burst * burst * 260);
        drawSpring(ctx, direction, RING.springRest, 1 - away, 1 - progress(burst, 0, 0.3), coilWidth);
        ctx.restore();
      } else {
        drawSpring(ctx, direction, Math.max(RING.springRest, reach), Math.min(1, grown), hits.get(`${index}:${side > 0 ? 1 : 0}`) ?? 0, coilWidth);
      }
    }
  }

  if (burst < 0) {
    for (let index = 0; index < result.eggs; index += 1) {
      if (simSec < (result.launchSec[index] ?? 0)) continue;
      const angle = result.angleOf(index);
      const offset = result.offsetAt(index, simSec);
      const x = RING.x + Math.cos(angle) * offset;
      const y = RING.y + Math.sin(angle) * offset;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(0.9, 1.1);
      sprites.drawBall(ctx, egg, 0, 0, EGG_RADIUS * 2);
      ctx.restore();
    }
    return;
  }
  drawGlow(ctx, "#ffffff", RING.x, RING.y, 700, 1 - progress(burst, 0, 0.5));
  for (let ring = 0; ring < 3; ring += 1) drawShockwave(ctx, RING.x, RING.y, 520 + ring * 160, "#ffffff", (burst - ring * 0.08) / 0.8, 16);
  drawShards(ctx, RING.x, RING.y, burst, {
    count: 170, size: 26, speed: 1900, gravity: 900, lifeSec: 2.2,
    colors: ["#ffffff", "#fff3d6", "#ffd84a", "#ff5ea8", "#5ecbff", "#7dff8a"], seed: 4,
  });
}

export function drawSpringsHud({ ctx, result, skin, simSec }: Scene<SpringsResult>): void {
  drawTitle(ctx, skin, { titleY: 270, titleSize: 74, subtitleY: 342, subtitleSize: 40 });
  const springs = result.launchSec.reduce(
    (sum, launch) => sum + (simSec >= launch - 0.2 ? 1 : 0) + (simSec >= launch + result.periodSec / 2 - 0.2 ? 1 : 0),
    0,
  );
  drawText(ctx, `*${springs}* springs`, 540, 1530, { font: skin.theme.font, size: 74, color: skin.theme.text, accent: skin.theme.accent });
  drawHandle(ctx, skin, 1640);
}
