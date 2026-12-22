import { clamp, firstEventIndex, progress, vectorLength } from "@sve/core";
import { drawGlow, drawShockwave, drawSparks, drawText, FRAME, lighten, roundedRect, withAlpha, type Mood } from "@sve/render";
import type { Scene } from "../contract";
import { drawHandle, drawTitle, drawWinner } from "../overlays";
import { SWARM_SPRITE, SWARM_STAGE, type SwarmResult } from "./simulate";

const FLASH_SEC = 0.32;
const RING_SEC = 0.55;

export function drawSwarmWorld({ ctx, result, skin, sprites, simSec, camera }: Scene<SwarmResult>): void {
  const { x, y, width, height } = SWARM_STAGE;
  if (skin.theme.backdrop !== "bricks") {
    roundedRect(ctx, x, y, width, height, 24);
    ctx.fillStyle = skin.theme.arena;
    ctx.fill();
    ctx.strokeStyle = withAlpha(skin.theme.text, 0.035);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let gx = x + 60; gx < x + width; gx += 224) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + height);
    }
    for (let gy = y + 156; gy < y + height; gy += 224) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x + width, gy);
    }
    ctx.stroke();
  }

  const convertedAt = new Map<number, number>();
  for (let i = firstEventIndex(result.events, simSec - RING_SEC); i < result.events.length; i += 1) {
    const event = result.events[i];
    if (!event || event.timeSec > simSec) break;
    if (event.type === "convert" && event.value !== undefined) convertedAt.set(event.value, event.timeSec);
  }

  const { agents } = result;
  const order = Array.from({ length: result.agentCount }, (_, i) => i).sort(
    (a, b) => agents.sample(simSec, a * 3 + 1) - agents.sample(simSec, b * 3 + 1),
  );
  const counts = result.counts.at(simSec);
  const decided = result.winner !== null && simSec >= result.decidedSec;
  for (const i of order) {
    const factionIndex = agents.at(simSec)[i * 3 + 2] ?? 0;
    const faction = skin.factions[factionIndex];
    if (!faction) continue;
    const px = agents.sample(simSec, i * 3);
    const py = agents.sample(simSec, i * 3 + 1);
    const vx = agents.sample(simSec + 0.1, i * 3) - px;
    const vy = agents.sample(simSec + 0.1, i * 3 + 1) - py;
    const age = simSec - (convertedAt.get(i) ?? -10);
    const flash = 1 - progress(age, 0, FLASH_SEC);
    const lonely = (counts[factionIndex] ?? 0) <= 2;
    if (lonely) drawGlow(ctx, lighten(faction.color, 0.3), px, py, 95, 0.75 + 0.2 * Math.sin(simSec * 9));
    const mood: Mood = decided ? "happy" : lonely ? "scared" : "angry";
    const speed = Math.max(1, vectorLength(vx, vy));
    sprites.draw(ctx, faction, px, py, SWARM_SPRITE * (1 + 0.45 * flash), {
      flash: flash * 0.9,
      angle: Math.sin(simSec * 7 + i * 1.7) * 0.12,
      look: { x: vx / speed, y: vy / speed },
      mood,
    });
  }

  for (let i = firstEventIndex(result.events, simSec - RING_SEC); i < result.events.length; i += 1) {
    const event = result.events[i];
    if (!event || event.timeSec > simSec) break;
    const age = simSec - event.timeSec;
    if (event.type !== "convert" && event.type !== "eliminate") continue;
    const color = lighten(skin.factions[event.actor ?? event.target ?? 0]?.color ?? "#ffffff", 0.45);
    const large = event.type === "eliminate" ? 3 : 1;
    drawShockwave(ctx, event.x ?? 0, event.y ?? 0, 78 * large, color, age / RING_SEC, 4 * large);
    drawSparks(ctx, event.x ?? 0, event.y ?? 0, 62 * large, color, age / 0.35, 7, i);
  }

  roundedRect(ctx, x, y, width, height, 24);
  ctx.lineWidth = 4 / camera.zoom;
  ctx.strokeStyle = withAlpha(skin.theme.accent, 0.75);
  ctx.stroke();
}

export function drawSwarmHud({ ctx, result, skin, sprites, simSec, phase }: Scene<SwarmResult>): void {
  const { x, y, width, height } = SWARM_STAGE;
  drawTitle(ctx, skin, { titleY: 228, titleSize: 128, subtitleY: 322, subtitleSize: 32 });

  const counts = result.counts.at(simSec);
  const total = Math.max(1, result.agentCount);
  const barY = y + height + 16;
  ctx.save();
  roundedRect(ctx, x, barY, width, 28, 14);
  ctx.clip();
  let cursor = x;
  skin.factions.forEach((faction, index) => {
    const segment = (width * (counts[index] ?? 0)) / total;
    ctx.fillStyle = faction.color;
    ctx.fillRect(cursor, barY, segment - 3, 28);
    cursor += segment;
  });
  ctx.restore();

  skin.factions.forEach((faction, index) => {
    const count = counts[index] ?? 0;
    const centerX = x + (width * (index + 0.5)) / skin.factions.length;
    const alive = count > 0;
    ctx.save();
    if (!alive) ctx.globalAlpha = 0.35;
    const urgency = count > 0 && count <= 5 ? 1 + 0.1 * Math.max(0, Math.sin(simSec * 12)) : 1;
    sprites.draw(ctx, faction, centerX - 62, barY + 88, 64, { mood: alive ? "calm" : "dead" });
    drawText(ctx, String(count), centerX - 14, barY + 88, {
      font: skin.theme.font,
      size: 76 * urgency,
      color: lighten(faction.color, 0.12),
      align: "left",
    });
    ctx.restore();
  });
  drawHandle(ctx, skin, 1772);

  if (phase === "main" && result.winner !== null) {
    const faction = skin.factions[result.winner];
    const stand = result.lastStand;
    if (faction) {
      const sub = stand && stand.survivors === 1 ? `1 ${faction.label.toLowerCase()} beat ${stand.enemies}` : "";
      drawWinner(ctx, skin, faction.label, faction.color, y + height * 0.5, simSec - result.decidedSec - 0.15, sub);
      const age = simSec - result.decidedSec - 0.3;
      if (age > 0) {
        sprites.draw(ctx, faction, FRAME.width / 2, y + height * 0.29, 230 * clamp(age * 6, 0, 1), {
          mood: "happy",
          angle: Math.sin(simSec * 6) * 0.12,
        });
      }
    }
  }
}
