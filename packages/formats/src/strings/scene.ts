import { progress, vectorLength } from "@sve/core";
import { drawGlow, drawPopText, drawShards, drawShockwave, drawText, FRAME, lighten, withAlpha } from "@sve/render";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, drawTitle, drawWinner } from "../overlays";
import { ARENA, ORB_RADIUS, type StringsResult } from "./simulate";

const SNAP_SEC = 0.22;

export function drawStringsWorld({ ctx, result, skin, sprites, simSec, camera }: Scene<StringsResult>): void {
  const position = (index: number) => ({ x: result.orbs.sample(simSec, index * 2), y: result.orbs.sample(simSec, index * 2 + 1) });
  ctx.fillStyle = skin.theme.arena;
  ctx.beginPath();
  ctx.arc(ARENA.x, ARENA.y, ARENA.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.lineWidth = 1.8;
  skin.factions.forEach((faction, index) => {
    const orb = position(index);
    ctx.strokeStyle = withAlpha(faction.color, 0.72);
    ctx.beginPath();
    for (const line of result.strings) {
      if (line.owner !== index || line.fromSec > simSec || line.toSec <= simSec) continue;
      ctx.moveTo(line.x, line.y);
      ctx.lineTo(orb.x, orb.y);
    }
    ctx.stroke();
    // A cut string recoils to the wall instead of vanishing.
    for (const line of result.strings) {
      const age = simSec - line.toSec;
      if (line.owner !== index || age < 0 || age > SNAP_SEC) continue;
      const left = (1 - age / SNAP_SEC) * 0.6;
      ctx.beginPath();
      ctx.moveTo(line.x, line.y);
      ctx.lineTo(line.x + (orb.x - line.x) * left, line.y + (orb.y - line.y) * left + age * 160);
      ctx.stroke();
    }
  });
  ctx.restore();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4 / Math.sqrt(camera.zoom);
  ctx.beginPath();
  ctx.arc(ARENA.x, ARENA.y, ARENA.radius, 0, Math.PI * 2);
  ctx.stroke();

  const counts = result.counts.at(simSec);
  skin.factions.forEach((faction, index) => {
    if ((result.outSec[index] ?? Infinity) <= simSec) return;
    const { x, y } = position(index);
    for (let i = 7; i >= 1; i -= 1) {
      const past = simSec - i * 0.022;
      if (past < 0) continue;
      ctx.fillStyle = withAlpha(faction.color, 0.05 + (7 - i) * 0.018);
      ctx.beginPath();
      ctx.arc(result.orbs.sample(past, index * 2), result.orbs.sample(past, index * 2 + 1), ORB_RADIUS * (1 - i * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }
    drawGlow(ctx, faction.color, x, y, ORB_RADIUS * 1.9, 0.5);
    const vx = result.orbs.sample(simSec + 0.05, index * 2) - x;
    const vy = result.orbs.sample(simSec + 0.05, index * 2 + 1) - y;
    const speed = vectorLength(vx, vy) || 1;
    const count = counts[index] ?? 0;
    sprites.drawBall(ctx, faction, x, y, ORB_RADIUS * 2, { look: { x: vx / speed, y: vy / speed }, mood: count <= 11 ? "scared" : "angry" });
    ctx.strokeStyle = lighten(faction.color, 0.1);
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(x, y, ORB_RADIUS - 2, 0, Math.PI * 2);
    ctx.stroke();
    drawText(ctx, String(count), x, y + ORB_RADIUS + 24, { font: skin.theme.font, size: 38, color: count <= 11 ? "#ff4d5e" : "#ffffff", outline: "#05060c" });
  });

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 1.1)) {
    const [x, y] = [event.x ?? 0, event.y ?? 0];
    const color = skin.factions[event.target ?? event.actor ?? 0]?.color ?? "#ffffff";
    if (event.type === "cut") {
      drawShards(ctx, x, y, ageSec, { count: Math.min(22, 4 + (event.value ?? 0)), size: 9, speed: 520, gravity: 500, lifeSec: 0.7, colors: [color, lighten(color, 0.5)], seed: index });
    } else if (event.type === "bounce") {
      drawShockwave(ctx, x, y, 70, color, ageSec / 0.35, 6);
      if (event.value) {
        ctx.save();
        ctx.globalAlpha = 1 - progress(ageSec, 0.35, 0.8);
        drawPopText(ctx, `+${event.value}`, x + (540 - x) * 0.16, y + (980 - y) * 0.16 - ageSec * 50, ageSec, { font: skin.theme.font, size: 34, color: lighten(color, 0.35), outline: "#05060c" });
        ctx.restore();
      }
    } else if (event.type === "eliminate") {
      drawShards(ctx, x, y, ageSec, { count: 60, size: 20, speed: 1100, gravity: 700, lifeSec: 1.1, colors: [color, lighten(color, 0.5), "#ffffff"], seed: index });
      drawShockwave(ctx, x, y, 260, lighten(color, 0.4), ageSec / 0.6, 12);
    }
  }
}

export function drawStringsHud({ ctx, result, skin, sprites, simSec, phase }: Scene<StringsResult>): void {
  drawTitle(ctx, skin, { titleY: 310, titleSize: 92, subtitleY: 474, subtitleSize: 30 });
  const out = result.outSec.flatMap((sec, index) => (sec <= simSec ? [{ sec, index }] : [])).sort((a, b) => a.sec - b.sec);
  const alive = skin.factions.length - out.length;
  const left = 540 - (out.length * 50 + 150) / 2;
  out.forEach(({ index }, slot) => {
    const faction = skin.factions[index];
    if (faction) sprites.drawBall(ctx, faction, left + slot * 50 + 22, 410, 42, { alpha: 0.5 });
  });
  drawText(ctx, `${alive} LEFT`, left + out.length * 50 + 12, 410, { font: skin.theme.font, size: 40, color: alive <= 2 ? "#ff4d5e" : skin.theme.text, align: "left" });

  for (const { event, ageSec } of recentEvents(result.events, simSec, 1.3)) {
    const faction = event.type === "eliminate" ? skin.factions[event.target ?? 0] : undefined;
    if (!faction || result.winner === null || simSec >= result.decidedSec) continue;
    ctx.save();
    ctx.globalAlpha = 1 - progress(ageSec, 0.9, 1.3);
    drawPopText(ctx, `${faction.label.toUpperCase()} OUT`, FRAME.width / 2, 1520, ageSec, { font: skin.theme.font, size: 92, color: lighten(faction.color, 0.25), outline: "#05060c", maxWidth: 940 });
    ctx.restore();
  }
  drawHandle(ctx, skin, 1700);
  const winner = result.winner === null ? undefined : skin.factions[result.winner];
  if (phase === "main" && winner) drawWinner(ctx, skin, winner.label, winner.color, 1560, simSec - result.decidedSec - 0.2);
}
