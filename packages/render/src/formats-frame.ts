import { clamp, lerp, type SimEvent } from "@sve/core";
import {
  MERGE_CONTAINER,
  MERGE_TIERS,
  ORB_CONTAINER,
  ORB_IDENTITIES,
  ORB_RADIUS,
  TERRITORY_BALL_RADIUS,
  TERRITORY_POWER_UPS,
  type MergeResult,
  type MergeSnapshot,
  type OrbResult,
  type OrbSnapshot,
  type Skin,
  type TerritoryResult,
  type TerritorySnapshot,
} from "@sve/formats";
import type { FrameSize } from "./swarm-frame.js";

const ARENA_X = 60;
const ARENA_Y = 360;
const ARENA_WIDTH = 960;
const ARENA_HEIGHT = 1231;
const SCALE = ARENA_WIDTH / 920;

/** Cold-open teaser + rewind length added before every directed format. */
export const DIRECTOR_TEASER_SEC = 2.2;

const glowCache = new Map<string, HTMLCanvasElement>();

function glowSprite(color: string): HTMLCanvasElement {
  const cached = glowCache.get(color);
  if (cached) return cached;
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const ctx = sprite.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  glowCache.set(color, sprite);
  return sprite;
}

function snapshotPair<T extends { timeSec: number }>(
  snapshots: readonly T[],
  timeSec: number,
): { from: T; to: T; t: number; index: number } {
  const first = snapshots[0] as T;
  const last = snapshots[snapshots.length - 1] as T;
  if (timeSec <= first.timeSec) return { from: first, to: first, t: 0, index: 0 };
  if (timeSec >= last.timeSec) {
    return { from: last, to: last, t: 0, index: snapshots.length - 1 };
  }
  const step = (snapshots[1]?.timeSec ?? first.timeSec + 1) - first.timeSec;
  const index = clamp(Math.floor((timeSec - first.timeSec) / step), 0, snapshots.length - 2);
  const from = snapshots[index] as T;
  const to = snapshots[index + 1] as T;
  const span = to.timeSec - from.timeSec;
  return { from, to, t: span > 0 ? (timeSec - from.timeSec) / span : 0, index };
}

function header(
  ctx: CanvasRenderingContext2D,
  skin: Skin,
  size: FrameSize,
  title: string,
  subtitle: string,
): void {
  ctx.fillStyle = skin.palette.background;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.textAlign = "center";
  ctx.fillStyle = skin.palette.text;
  ctx.font = "900 84px system-ui, sans-serif";
  ctx.fillText(title, size.width / 2, 145);
  ctx.font = "500 34px system-ui, sans-serif";
  ctx.globalAlpha = 0.85;
  ctx.fillText(subtitle, size.width / 2, 212);
  ctx.globalAlpha = 1;
}

function arenaPanel(ctx: CanvasRenderingContext2D, skin: Skin): void {
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.fillStyle = skin.palette.arena;
  ctx.fill();
}

function arenaBorder(ctx: CanvasRenderingContext2D, skin: Skin): void {
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.lineWidth = 3;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 24;
  ctx.stroke();
  ctx.shadowBlur = 0;
}

function bannerLabel(events: readonly SimEvent[], timeSec: number): string | null {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const event = events[i];
    if (!event || event.timeSec > timeSec) continue;
    if (event.type === "victory" && event.label) return event.label;
    if (event.label && !event.label.startsWith("-") && timeSec - event.timeSec < 2.1) return event.label;
    if (event.type === "victory") break;
  }
  return null;
}

function footer(
  ctx: CanvasRenderingContext2D,
  skin: Skin,
  size: FrameSize,
  banner: string | null,
  prompt: string,
): void {
  if (banner) {
    ctx.font = "900 72px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.accent;
    ctx.shadowColor = skin.palette.accent;
    ctx.shadowBlur = 30;
    ctx.fillText(banner, size.width / 2, size.height - 145);
    ctx.shadowBlur = 0;
  } else {
    ctx.font = "500 36px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.text;
    ctx.globalAlpha = 0.8;
    ctx.fillText(prompt, size.width / 2, size.height - 145);
    ctx.globalAlpha = 1;
  }
}

function toScreen(x: number, y: number): { x: number; y: number } {
  return { x: ARENA_X + x * SCALE, y: ARENA_Y + y * SCALE };
}

function cameraTransform(
  ctx: CanvasRenderingContext2D,
  events: readonly SimEvent[],
  timeSec: number,
): void {
  let shake = 0;
  let zoom = 1;
  for (const event of events) {
    const age = timeSec - event.timeSec;
    if (age < 0 || age > 0.55) continue;
    const weight =
      event.type === "victory" || event.type === "eliminate-faction"
        ? 1
        : event.type === "merge" || event.type === "power-up" || event.type === "story"
          ? 0.55 + event.intensity * 0.45
          : event.type === "collide" && event.intensity > 0.72
            ? 0.3
            : 0;
    if (weight === 0) continue;
    const decay = Math.exp(-age * 7);
    shake = Math.max(shake, weight * decay * 13);
    zoom = Math.max(zoom, 1 + weight * decay * 0.045);
  }
  const frame = Math.floor(timeSec * 30);
  const shakeX = Math.sin(frame * 12.9898) * shake;
  const shakeY = Math.cos(frame * 7.233) * shake * 0.72;
  const centerX = ARENA_X + ARENA_WIDTH / 2;
  const centerY = ARENA_Y + ARENA_HEIGHT / 2;
  ctx.translate(centerX + shakeX, centerY + shakeY);
  ctx.scale(zoom, zoom);
  ctx.translate(-centerX, -centerY);
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  events: readonly SimEvent[],
  timeSec: number,
  color: string,
): void {
  events.forEach((event, eventIndex) => {
    if (!event.position) return;
    if (!["merge", "power-up", "eliminate-faction", "story", "victory"].includes(event.type)) return;
    const age = timeSec - event.timeSec;
    if (age < 0 || age > 0.75) return;
    const point = toScreen(event.position.x, event.position.y);
    const count = event.type === "victory" ? 42 : 18;
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + eventIndex * 0.37;
      const speed = 90 + ((i * 53 + eventIndex * 29) % 170);
      const x = point.x + Math.cos(angle) * speed * age;
      const y = point.y + Math.sin(angle) * speed * age + 130 * age * age;
      ctx.globalAlpha = (1 - age / 0.75) * 0.9;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.5, 5 - age * 4), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

function drawGlowBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  glyph: string,
  glyphScale = 0.95,
): void {
  ctx.globalCompositeOperation = "lighter";
  const glowSize = radius * 4.6;
  ctx.drawImage(glowSprite(color), x - glowSize / 2, y - glowSize / 2, glowSize, glowSize);
  ctx.globalCompositeOperation = "source-over";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8,10,24,0.9)";
  ctx.fill();
  ctx.lineWidth = Math.max(2.5, radius * 0.07);
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.font = `${Math.round(radius * glyphScale)}px system-ui, sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(glyph, x, y + radius * glyphScale * 0.36);
}

/**
 * Draws one merge ladder frame: balls pile and merge inside a neon circle,
 * with the evolution ladder and live tier counts across the top.
 */
export function drawMergeFrame(
  ctx: CanvasRenderingContext2D,
  result: MergeResult,
  skin: Skin,
  timeSec: number,
  size: FrameSize,
): void {
  header(ctx, skin, size, "MERGE TO PLANET?", "same balls merge · how far can it climb?");
  const { from, index } = snapshotPair<MergeSnapshot>(result.snapshots, timeSec);

  MERGE_TIERS.forEach((tier, index) => {
    const x = ARENA_X + (ARENA_WIDTH / MERGE_TIERS.length) * (index + 0.5);
    const reached = index <= from.maxTier;
    ctx.globalAlpha = reached ? 1 : 0.32;
    ctx.font = "40px system-ui, sans-serif";
    ctx.fillText(tier.glyph, x, 282);
    ctx.font = "700 25px system-ui, sans-serif";
    ctx.fillStyle = tier.color;
    ctx.fillText(String(from.counts[index] ?? 0), x, 322);
    ctx.globalAlpha = 1;
  });

  arenaPanel(ctx, skin);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.clip();
  cameraTransform(ctx, result.events, timeSec);

  const center = toScreen(MERGE_CONTAINER.x, MERGE_CONTAINER.y);
  ctx.beginPath();
  ctx.arc(center.x, center.y, MERGE_CONTAINER.radius * SCALE, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 28;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const chuteWidth = 124;
  const chuteX = center.x - chuteWidth / 2;
  const chuteTop = ARENA_Y + 8;
  const chuteBottom = center.y - MERGE_CONTAINER.radius * SCALE + 74;
  const chuteGradient = ctx.createLinearGradient(chuteX, 0, chuteX + chuteWidth, 0);
  chuteGradient.addColorStop(0, "rgba(139,233,253,0.05)");
  chuteGradient.addColorStop(0.5, "rgba(139,233,253,0.20)");
  chuteGradient.addColorStop(1, "rgba(139,233,253,0.05)");
  ctx.fillStyle = chuteGradient;
  ctx.fillRect(chuteX, chuteTop, chuteWidth, chuteBottom - chuteTop);
  ctx.lineWidth = 4;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(chuteX, chuteTop);
  ctx.lineTo(chuteX, chuteBottom);
  ctx.moveTo(chuteX + chuteWidth, chuteTop);
  ctx.lineTo(chuteX + chuteWidth, chuteBottom);
  ctx.stroke();
  ctx.shadowBlur = 0;
  for (let ring = 0; ring < 3; ring += 1) {
    const ringY = chuteTop + 34 + ring * 58;
    ctx.beginPath();
    ctx.ellipse(center.x, ringY, chuteWidth / 2, 13, 0, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(139,233,253,0.55)";
    ctx.stroke();
  }
  const nextTier = MERGE_TIERS[from.nextTier] ?? MERGE_TIERS[0];
  ctx.globalAlpha = 0.92;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText(nextTier.glyph, center.x, chuteTop + 52);
  ctx.globalAlpha = 1;
  ctx.font = "800 21px system-ui, sans-serif";
  ctx.fillStyle = skin.palette.accent;
  ctx.fillText("NEXT", center.x, chuteTop + 84);

  for (let trailStep = 6; trailStep >= 2; trailStep -= 2) {
    const past = result.snapshots[Math.max(0, index - trailStep)];
    if (!past) continue;
    for (let i = 0; i < past.balls.length / 4; i += 1) {
      const tier = MERGE_TIERS[Math.round(past.balls[i * 4 + 3] ?? 0)] ?? MERGE_TIERS[0];
      const point = toScreen(past.balls[i * 4] ?? 0, past.balls[i * 4 + 1] ?? 0);
      ctx.globalAlpha = 0.05 + (6 - trailStep) * 0.018;
      ctx.beginPath();
      ctx.arc(point.x, point.y, (past.balls[i * 4 + 2] ?? 20) * SCALE, 0, Math.PI * 2);
      ctx.fillStyle = tier.color;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  for (const event of result.events) {
    if (event.type !== "merge" || !event.position) continue;
    const age = timeSec - event.timeSec;
    if (age < 0 || age > 0.45) continue;
    const point = toScreen(event.position.x, event.position.y);
    ctx.globalAlpha = 1 - age / 0.45;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 34 + age * 190, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = skin.palette.accent;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const balls: Array<{ x: number; y: number; radius: number; tier: number }> = [];
  for (let i = 0; i < from.balls.length / 4; i += 1) {
    balls.push({
      x: from.balls[i * 4] ?? 0,
      y: from.balls[i * 4 + 1] ?? 0,
      radius: from.balls[i * 4 + 2] ?? 20,
      tier: Math.round(from.balls[i * 4 + 3] ?? 0),
    });
  }
  balls.sort((a, b) => b.radius - a.radius);
  for (const ball of balls) {
    const tier = MERGE_TIERS[ball.tier] ?? MERGE_TIERS[0];
    const point = toScreen(ball.x, ball.y);
    drawGlowBall(ctx, point.x, point.y, ball.radius * SCALE, tier.color, tier.glyph);
    if (ball.tier >= 3) {
      ctx.font = "800 24px system-ui, sans-serif";
      ctx.fillStyle = tier.color;
      ctx.fillText(tier.label.toUpperCase(), point.x, point.y + ball.radius * SCALE + 28);
    }
  }
  drawParticles(ctx, result.events, timeSec, skin.palette.accent);
  ctx.restore();
  arenaBorder(ctx, skin);

  const progress = (from.maxTier + 1) / MERGE_TIERS.length;
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 42, ARENA_WIDTH, 16);
  ctx.fillStyle = MERGE_TIERS[from.maxTier]?.color ?? skin.palette.accent;
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 42, ARENA_WIDTH * progress, 16);
  footer(ctx, skin, size, bannerLabel(result.events, timeSec), "Comment the final form");
}

/**
 * Draws one orb arena frame: eight glowing orbs with trails, health arcs
 * and scores inside a shrinking neon circle.
 */
export function drawOrbFrame(
  ctx: CanvasRenderingContext2D,
  result: OrbResult,
  skin: Skin,
  timeSec: number,
  size: FrameSize,
): void {
  const orbResult = result;
  header(ctx, skin, size, "8 ORBS ENTER", "hard hits deal damage · last orb wins");
  const { from, to, t, index } = snapshotPair<OrbSnapshot>(orbResult.snapshots, timeSec);
  const orbCount = from.orbs.length / 5;

  for (let i = 0; i < orbCount; i += 1) {
    const identity = ORB_IDENTITIES[i] ?? ORB_IDENTITIES[0];
    const health = from.orbs[i * 5 + 2] ?? 0;
    const alive = (from.orbs[i * 5 + 4] ?? 0) > 0;
    const x = ARENA_X + (ARENA_WIDTH / orbCount) * (i + 0.5);
    ctx.globalAlpha = alive ? 1 : 0.28;
    ctx.font = "900 38px system-ui, sans-serif";
    ctx.fillStyle = identity.color;
    ctx.fillText(identity.label, x, 282);
    ctx.font = "700 24px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.text;
    ctx.fillText(alive ? `${Math.round(health)}♥` : "OUT", x, 320);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x - 42, 330, 84, 7);
    ctx.fillStyle = identity.color;
    ctx.fillRect(x - 42, 330, (84 * clamp(health, 0, 100)) / 100, 7);
    ctx.globalAlpha = 1;
  }

  arenaPanel(ctx, skin);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.clip();
  cameraTransform(ctx, orbResult.events, timeSec);

  const center = toScreen(ORB_CONTAINER.x, ORB_CONTAINER.y);
  const arenaRadius = lerp(from.arenaRadius, to.arenaRadius, t) * SCALE;
  ctx.beginPath();
  ctx.arc(center.x, center.y, arenaRadius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 28;
  ctx.stroke();
  ctx.shadowBlur = 0;

  for (let trailStep = 10; trailStep >= 2; trailStep -= 2) {
    const past = orbResult.snapshots[Math.max(0, index - trailStep)];
    if (!past) continue;
    for (let i = 0; i < orbCount; i += 1) {
      if ((past.orbs[i * 5 + 4] ?? 0) <= 0) continue;
      const identity = ORB_IDENTITIES[i] ?? ORB_IDENTITIES[0];
      const point = toScreen(past.orbs[i * 5] ?? 0, past.orbs[i * 5 + 1] ?? 0);
      ctx.globalAlpha = 0.05 + (10 - trailStep) * 0.012;
      ctx.beginPath();
      ctx.arc(point.x, point.y, ORB_RADIUS * SCALE * (0.55 + (10 - trailStep) * 0.045), 0, Math.PI * 2);
      ctx.fillStyle = identity.color;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < orbCount; i += 1) {
    if ((from.orbs[i * 5 + 4] ?? 0) <= 0) continue;
    const identity = ORB_IDENTITIES[i] ?? ORB_IDENTITIES[0];
    const x = lerp(from.orbs[i * 5] ?? 0, to.orbs[i * 5] ?? 0, t);
    const y = lerp(from.orbs[i * 5 + 1] ?? 0, to.orbs[i * 5 + 1] ?? 0, t);
    const health = from.orbs[i * 5 + 2] ?? 0;
    const score = from.orbs[i * 5 + 3] ?? 0;
    const point = toScreen(x, y);
    const radius = ORB_RADIUS * SCALE;
    drawGlowBall(ctx, point.x, point.y, radius, identity.color, identity.label, 0.82);
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius + 9, -Math.PI / 2, -Math.PI / 2 + (health / 100) * Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = identity.color;
    ctx.stroke();
    ctx.font = "800 25px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.text;
    ctx.fillText(`${Math.round(score)} pts`, point.x, point.y + radius + 34);
  }
  for (const event of orbResult.events) {
    if (!event.position || !event.label?.startsWith("-")) continue;
    const age = timeSec - event.timeSec;
    if (age < 0 || age > 0.85) continue;
    const point = toScreen(event.position.x, event.position.y);
    ctx.globalAlpha = 1 - age / 0.85;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 58 + age * 90, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.font = "900 38px system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.shadowColor = "#ff3355";
    ctx.shadowBlur = 16;
    ctx.fillText(event.label, point.x, point.y - 74 - age * 54);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
  }
  drawParticles(ctx, orbResult.events, timeSec, skin.palette.accent);
  ctx.restore();
  arenaBorder(ctx, skin);

  const aliveFraction = from.aliveCount / Math.max(1, orbCount);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 42, ARENA_WIDTH, 16);
  ctx.fillStyle = skin.palette.accent;
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 42, ARENA_WIDTH * aliveFraction, 16);
  footer(ctx, skin, size, bannerLabel(orbResult.events, timeSec), skin.copy.commentPrompt);
}

/**
 * Draws one territory frame: a painted grid, two bouncing painters,
 * live percentages and the active power-up.
 */
export function drawTerritoryFrame(
  ctx: CanvasRenderingContext2D,
  result: TerritoryResult,
  skin: Skin,
  timeSec: number,
  size: FrameSize,
): void {
  const factionA = skin.factions[0];
  const factionB = skin.factions[1];
  header(
    ctx,
    skin,
    size,
    "TERRITORY WAR",
    `${factionA?.label ?? "A"} vs ${factionB?.label ?? "B"} · most paint wins`,
  );
  const { from, to, t, index } = snapshotPair<TerritorySnapshot>(result.snapshots, timeSec);
  const [percentA, percentB] = from.percents;

  ctx.font = "900 52px system-ui, sans-serif";
  ctx.fillStyle = factionA?.color ?? "#ffffff";
  ctx.fillText(`${factionA?.glyph ?? ""} ${percentA.toFixed(1)}%`, ARENA_X + ARENA_WIDTH * 0.25, 300);
  ctx.fillStyle = factionB?.color ?? "#ffffff";
  ctx.fillText(`${percentB.toFixed(1)}% ${factionB?.glyph ?? ""}`, ARENA_X + ARENA_WIDTH * 0.75, 300);

  arenaPanel(ctx, skin);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.clip();
  cameraTransform(ctx, result.events, timeSec);

  const cols = result.params.cols;
  const rows = result.params.rows;
  const cellWidth = ARENA_WIDTH / cols;
  const cellHeight = ARENA_HEIGHT / rows;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const owner = from.grid[row * cols + col] ?? 0;
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = owner === 0 ? (factionA?.color ?? "#38b6ff") : (factionB?.color ?? "#ff7a18");
      ctx.fillRect(ARENA_X + col * cellWidth, ARENA_Y + row * cellHeight, cellWidth - 1, cellHeight - 1);
    }
  }
  ctx.globalAlpha = 1;

  if (from.powerUp) {
    const kind = TERRITORY_POWER_UPS[from.powerUp.typeIndex];
    const point = toScreen(from.powerUp.x, from.powerUp.y);
    const pulse = 1 + 0.12 * Math.sin(timeSec * 6);
    ctx.beginPath();
    ctx.arc(point.x, point.y, 34 * pulse, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8,10,24,0.92)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = skin.palette.accent;
    ctx.shadowColor = skin.palette.accent;
    ctx.shadowBlur = 24;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.font = "38px system-ui, sans-serif";
    ctx.fillText(kind?.glyph ?? "⭐", point.x, point.y + 14);
  }

  for (let trailStep = 8; trailStep >= 2; trailStep -= 2) {
    const past = result.snapshots[Math.max(0, index - trailStep)];
    if (!past) continue;
    for (let i = 0; i < 2; i += 1) {
      const faction = skin.factions[i];
      if (!faction) continue;
      const point = toScreen(past.balls[i * 3] ?? 0, past.balls[i * 3 + 1] ?? 0);
      ctx.globalAlpha = 0.06 + (8 - trailStep) * 0.025;
      ctx.beginPath();
      ctx.arc(point.x, point.y, TERRITORY_BALL_RADIUS * SCALE * (0.6 + (8 - trailStep) * 0.06), 0, Math.PI * 2);
      ctx.fillStyle = faction.color;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 2; i += 1) {
    const faction = skin.factions[i];
    if (!faction) continue;
    const x = lerp(from.balls[i * 3] ?? 0, to.balls[i * 3] ?? 0, t);
    const y = lerp(from.balls[i * 3 + 1] ?? 0, to.balls[i * 3 + 1] ?? 0, t);
    const paintRadius = (from.balls[i * 3 + 2] ?? 60) * SCALE;
    const point = toScreen(x, y);
    ctx.globalAlpha = 0.16;
    ctx.beginPath();
    ctx.arc(point.x, point.y, paintRadius, 0, Math.PI * 2);
    ctx.fillStyle = faction.color;
    ctx.fill();
    ctx.globalAlpha = 1;
    drawGlowBall(ctx, point.x, point.y, TERRITORY_BALL_RADIUS * SCALE, faction.color, faction.glyph);
  }
  drawParticles(ctx, result.events, timeSec, skin.palette.accent);
  ctx.restore();
  arenaBorder(ctx, skin);

  const barY = ARENA_Y + ARENA_HEIGHT + 42;
  ctx.fillStyle = factionA?.color ?? "#38b6ff";
  ctx.fillRect(ARENA_X, barY, (ARENA_WIDTH * percentA) / 100, 16);
  ctx.fillStyle = factionB?.color ?? "#ff7a18";
  ctx.fillRect(ARENA_X + (ARENA_WIDTH * percentA) / 100, barY, (ARENA_WIDTH * percentB) / 100, 16);
  footer(ctx, skin, size, bannerLabel(result.events, timeSec), "Comment your side");
}


/**
 * Draws the cold-open director overlay: an impossible climax moment first,
 * then a rewind into the start, mirroring the reference hook structure.
 */
export function drawDirectorOverlay(
  ctx: CanvasRenderingContext2D,
  skin: Skin,
  size: FrameSize,
  caption: string,
  phase: "teaser" | "rewind",
  progress: number,
): void {
  ctx.fillStyle = phase === "teaser" ? "rgba(0,0,0,0.34)" : "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 0, size.width, size.height);
  if (phase === "rewind") {
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = skin.palette.accent;
    for (let y = 0; y < size.height; y += 46) {
      const offset = Math.sin(y * 0.11 + progress * 22) * 18;
      ctx.fillRect(offset, y, size.width, 3);
    }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = "center";
  ctx.font = "900 64px system-ui, sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 30;
  const lines = caption.split("\n");
  lines.forEach((line, index) => {
    ctx.fillText(line, size.width / 2, size.height * 0.46 + index * 76);
  });
  ctx.shadowBlur = 0;
  ctx.font = "900 46px system-ui, sans-serif";
  ctx.fillStyle = skin.palette.accent;
  ctx.fillText(
    phase === "teaser" ? "HOW DID WE GET HERE?" : "◀◀ REWINDING",
    size.width / 2,
    size.height * 0.46 + lines.length * 76 + 28,
  );
}
