import { clamp, lerp } from "@sve/core";
import {
  SWARM_ARENA,
  SWARM_INTRO_SEC,
  type Skin,
  type SwarmResult,
  type SwarmSnapshot,
} from "@sve/formats";

/**
 * Frame dimensions the swarm composition renders at.
 */
export interface FrameSize {
  width: number;
  height: number;
}

const glowSpriteCache = new Map<string, HTMLCanvasElement>();

function glowSprite(glowColor: string): HTMLCanvasElement {
  const cached = glowSpriteCache.get(glowColor);
  if (cached) return cached;
  const sprite = document.createElement("canvas");
  sprite.width = 128;
  sprite.height = 128;
  const ctx = sprite.getContext("2d");
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    gradient.addColorStop(0, glowColor);
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  glowSpriteCache.set(glowColor, sprite);
  return sprite;
}

function snapshotAt(result: SwarmResult, timeSec: number): { from: SwarmSnapshot; to: SwarmSnapshot; t: number } {
  const snapshots = result.snapshots;
  const last = snapshots[snapshots.length - 1] as SwarmSnapshot;
  if (timeSec >= last.timeSec) return { from: last, to: last, t: 0 };
  const first = snapshots[0] as SwarmSnapshot;
  if (timeSec <= first.timeSec) return { from: first, to: first, t: 0 };
  const step = (snapshots[1]?.timeSec ?? first.timeSec + 1) - first.timeSec;
  const index = Math.max(0, Math.floor((timeSec - first.timeSec) / step));
  const from = snapshots[Math.min(index, snapshots.length - 1)] as SwarmSnapshot;
  const to = snapshots[Math.min(index + 1, snapshots.length - 1)] as SwarmSnapshot;
  const span = to.timeSec - from.timeSec;
  return { from, to, t: span > 0 ? (timeSec - from.timeSec) / span : 0 };
}

function bannerAt(result: SwarmResult, skin: Skin, timeSec: number): string | null {
  for (let i = result.events.length - 1; i >= 0; i -= 1) {
    const event = result.events[i];
    if (!event || event.timeSec > timeSec) continue;
    if (event.type === "victory" && event.factionIndex !== undefined) {
      const winner = skin.factions[event.factionIndex]?.label ?? "Winner";
      return skin.copy.winTemplate.replace("{winner}", winner.toUpperCase());
    }
    if (event.type === "eliminate-faction" && timeSec - event.timeSec < 2.2) {
      const label = skin.factions[event.targetFactionIndex ?? -1]?.label ?? "Faction";
      return `${label.toUpperCase()} OUT`;
    }
    if (event.type === "victory") break;
  }
  return null;
}


const SPAWN_FRACTIONS = [
  { x: 0.5, y: 0.24 },
  { x: 0.24, y: 0.76 },
  { x: 0.76, y: 0.76 },
];

function easeOut(t: number): number {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

/**
 * Action region in arena coordinates around one instant: recent conversion
 * and collision positions blended with the non-majority centroid, gently
 * exaggerated toward the corners. Used only to choose where an occasional
 * camera push-in lands; the camera does not chase it continuously.
 */
function actionFocus(result: SwarmResult, timeSec: number): { x: number; y: number } {
  let eventX = 0;
  let eventY = 0;
  let eventWeight = 0;
  for (const event of result.events) {
    if (event.timeSec < timeSec - 2.5) continue;
    if (event.timeSec > timeSec + 2.5) break;
    if (!event.position || (event.type !== "convert" && event.type !== "collide")) continue;
    const weight = event.type === "convert" ? 2 : event.intensity;
    eventX += event.position.x * weight;
    eventY += event.position.y * weight;
    eventWeight += weight;
  }
  let sumX = 0;
  let sumY = 0;
  let samples = 0;
  for (const offset of [-0.6, 0, 0.6]) {
    const { from } = snapshotAt(result, Math.max(SWARM_INTRO_SEC, timeSec + offset));
    const majority = from.counts.indexOf(Math.max(...from.counts));
    let x = 0;
    let y = 0;
    let count = 0;
    for (let i = 0; i < from.agents.length / 3; i += 1) {
      if (Math.round(from.agents[i * 3 + 2] ?? 0) === majority) continue;
      x += from.agents[i * 3] ?? 0;
      y += from.agents[i * 3 + 1] ?? 0;
      count += 1;
    }
    if (count === 0) {
      x = SWARM_ARENA.width / 2;
      y = SWARM_ARENA.height / 2;
      count = 1;
    }
    sumX += x / count;
    sumY += y / count;
    samples += 1;
  }
  const minorityX = sumX / samples;
  const minorityY = sumY / samples;
  const centroidX =
    eventWeight > 0 ? (eventX / eventWeight) * 0.7 + minorityX * 0.3 : minorityX;
  const centroidY =
    eventWeight > 0 ? (eventY / eventWeight) * 0.7 + minorityY * 0.3 : minorityY;
  return {
    x: clamp(
      SWARM_ARENA.width / 2 + (centroidX - SWARM_ARENA.width / 2) * 1.12,
      270,
      SWARM_ARENA.width - 270,
    ),
    y: clamp(
      SWARM_ARENA.height / 2 + (centroidY - SWARM_ARENA.height / 2) * 1.12,
      340,
      SWARM_ARENA.height - 340,
    ),
  };
}

function smoothstep(t: number): number {
  const clamped = clamp(t, 0, 1);
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Camera state for one frame. The default shot is a static wide view of the
 * whole arena; only a few times per battle does the camera slowly push in
 * toward an action region, hold briefly, and ease back out. Push-in centers
 * sit at fixed fractions of the battle (plus the first elimination when it
 * is far from them), each lasting about five seconds with smoothstep ramps,
 * so movement reads as intentional instead of constant chasing.
 */
function cameraState(
  result: SwarmResult,
  timeSec: number,
): { focus: { x: number; y: number }; zoom: number } {
  const center = { x: SWARM_ARENA.width / 2, y: SWARM_ARENA.height / 2 };
  if (timeSec < SWARM_INTRO_SEC) {
    return { focus: center, zoom: 0.99 + 0.01 * (timeSec / SWARM_INTRO_SEC) };
  }
  const victory = result.events.find((event) => event.type === "victory");
  const battleEndSec = victory?.timeSec ?? result.durationSec;
  const battleSpanSec = Math.max(1, battleEndSec - SWARM_INTRO_SEC);
  const windowCenters = [0.28, 0.55, 0.82].map(
    (fraction) => SWARM_INTRO_SEC + battleSpanSec * fraction,
  );
  const firstEliminationSec = result.stats.firstEliminationSec;
  if (
    firstEliminationSec !== null &&
    windowCenters.every((windowCenter) => Math.abs(windowCenter - firstEliminationSec) > 9)
  ) {
    windowCenters.push(firstEliminationSec + 0.5);
  }

  let bestEnvelope = 0;
  let bestCenter = windowCenters[0] ?? center.x;
  for (const windowCenter of windowCenters) {
    const distance = Math.abs(timeSec - windowCenter);
    const envelope = smoothstep((2.5 - distance) / 1.4);
    if (envelope > bestEnvelope) {
      bestEnvelope = envelope;
      bestCenter = windowCenter;
    }
  }
  if (bestEnvelope <= 0) return { focus: center, zoom: 1 };
  const target = actionFocus(result, bestCenter);
  return {
    focus: {
      x: lerp(center.x, target.x, bestEnvelope),
      y: lerp(center.y, target.y, bestEnvelope),
    },
    zoom: 1 + 0.16 * bestEnvelope,
  };
}

/**
 * Draws one swarm battle frame: large emblems split into small agents,
 * then the battle plays in a mostly static wide shot with occasional
 * smooth push-ins toward the action, live counts and event banners,
 * dressed by the active skin.
 *
 * @param ctx - Canvas context sized to `size`.
 * @param result - Finished simulation with recorded snapshots.
 * @param skin - Presentation layer: palette, factions and copy.
 * @param timeSec - Frame time in seconds.
 * @param size - Output frame size, typically 1080x1920.
 */
export function drawSwarmFrame(
  ctx: CanvasRenderingContext2D,
  result: SwarmResult,
  skin: Skin,
  timeSec: number,
  size: FrameSize,
): void {
  const { width, height } = size;
  ctx.fillStyle = skin.palette.background;
  ctx.fillRect(0, 0, width, height);

  const arenaX = 60;
  const arenaY = 360;
  const arenaWidth = width - arenaX * 2;
  const arenaHeight = arenaWidth * (SWARM_ARENA.height / SWARM_ARENA.width);
  const scaleX = arenaWidth / SWARM_ARENA.width;
  const scaleY = arenaHeight / SWARM_ARENA.height;

  ctx.textAlign = "center";
  ctx.fillStyle = skin.palette.text;
  ctx.font = "900 92px system-ui, sans-serif";
  ctx.fillText(skin.copy.title, width / 2, 150);
  ctx.font = "500 34px system-ui, sans-serif";
  ctx.globalAlpha = 0.85;
  ctx.fillText(skin.copy.subtitle, width / 2, 215);
  ctx.globalAlpha = 1;

  const { from, to, t } = snapshotAt(result, timeSec);
  const counts = from.counts;

  ctx.font = "700 46px system-ui, sans-serif";
  skin.factions.forEach((faction, index) => {
    const x = arenaX + (arenaWidth / skin.factions.length) * (index + 0.5);
    ctx.fillStyle = faction.color;
    ctx.fillText(`${faction.glyph} ${counts[index] ?? 0}`, x, 300);
  });

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(arenaX, arenaY, arenaWidth, arenaHeight, 36);
  ctx.fillStyle = skin.palette.arena;
  ctx.fill();
  ctx.clip();

  const { focus, zoom } = cameraState(result, timeSec);
  const focusScreenX = arenaX + focus.x * scaleX;
  const focusScreenY = arenaY + focus.y * scaleY;
  ctx.translate(arenaX + arenaWidth / 2, arenaY + arenaHeight / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-focusScreenX, -focusScreenY);

  ctx.strokeStyle = skin.palette.grid;
  ctx.lineWidth = 1;
  for (let x = arenaX - 420; x <= arenaX + arenaWidth + 420; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, arenaY - 420);
    ctx.lineTo(x, arenaY + arenaHeight + 420);
    ctx.stroke();
  }
  for (let y = arenaY - 420; y <= arenaY + arenaHeight + 420; y += 60) {
    ctx.beginPath();
    ctx.moveTo(arenaX - 420, y);
    ctx.lineTo(arenaX + arenaWidth + 420, y);
    ctx.stroke();
  }

  const agentCount = from.agents.length / 3;
  const intro = timeSec < SWARM_INTRO_SEC;
  const agentScreen = (i: number): { x: number; y: number; radius: number; alpha: number } => {
    const factionIndex = Math.round(from.agents[i * 3 + 2] ?? 0);
    const targetX = arenaX + lerp(from.agents[i * 3] ?? 0, to.agents[i * 3] ?? 0, t) * scaleX;
    const targetY = arenaY + lerp(from.agents[i * 3 + 1] ?? 0, to.agents[i * 3 + 1] ?? 0, t) * scaleY;
    if (!intro) return { x: targetX, y: targetY, radius: 20, alpha: 1 };
    const fraction = SPAWN_FRACTIONS[factionIndex] ?? { x: 0.5, y: 0.5 };
    const centerX = arenaX + fraction.x * arenaWidth;
    const centerY = arenaY + fraction.y * arenaHeight;
    const perFactionIndex = i % Math.max(1, result.params.agentsPerFaction);
    const delay = (perFactionIndex / Math.max(1, result.params.agentsPerFaction)) * 0.65;
    const progress = easeOut((timeSec - 1.25 - delay) / 0.95);
    return {
      x: lerp(centerX, targetX, progress),
      y: lerp(centerY, targetY, progress),
      radius: 3 + 17 * progress * progress,
      alpha: progress,
    };
  };

  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < agentCount; i += 1) {
    const faction = skin.factions[Math.round(from.agents[i * 3 + 2] ?? 0)];
    if (!faction) continue;
    const agent = agentScreen(i);
    if (agent.alpha <= 0) continue;
    ctx.globalAlpha = agent.alpha;
    const glowSize = agent.radius * 5.2;
    ctx.drawImage(glowSprite(faction.glowColor), agent.x - glowSize / 2, agent.y - glowSize / 2, glowSize, glowSize);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  for (let i = 0; i < agentCount; i += 1) {
    const faction = skin.factions[Math.round(from.agents[i * 3 + 2] ?? 0)];
    if (!faction) continue;
    const agent = agentScreen(i);
    if (agent.alpha <= 0) continue;
    ctx.globalAlpha = agent.alpha;
    ctx.beginPath();
    ctx.arc(agent.x, agent.y, agent.radius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8,10,24,0.88)";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = faction.color;
    ctx.stroke();
    if (agent.radius > 13) {
      ctx.font = "30px system-ui, sans-serif";
      ctx.fillStyle = skin.palette.text;
      ctx.fillText(faction.glyph, agent.x, agent.y + 11);
    }
  }
  ctx.globalAlpha = 1;

  if (intro) {
    const split = easeOut((timeSec - 1.25) / 1.1);
    skin.factions.forEach((faction, index) => {
      const fraction = SPAWN_FRACTIONS[index] ?? { x: 0.5, y: 0.5 };
      const centerX = arenaX + fraction.x * arenaWidth;
      const centerY = arenaY + fraction.y * arenaHeight;
      const radius = lerp(168, 58, split) * (1 + 0.03 * Math.sin(timeSec * 5 + index));
      ctx.globalAlpha = 1 - split * 0.92;
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(glowSprite(faction.glowColor), centerX - radius * 1.7, centerY - radius * 1.7, radius * 3.4, radius * 3.4);
      ctx.globalCompositeOperation = "source-over";
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(8,10,24,0.92)";
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = faction.color;
      ctx.stroke();
      ctx.font = `${Math.round(radius * 1.05)}px system-ui, sans-serif`;
      ctx.fillStyle = skin.palette.text;
      ctx.fillText(faction.glyph, centerX, centerY + radius * 0.38);
      ctx.font = "800 40px system-ui, sans-serif";
      ctx.fillStyle = faction.color;
      ctx.fillText(faction.label.toUpperCase(), centerX, centerY + radius + 52);
    });
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(arenaX, arenaY, arenaWidth, arenaHeight, 36);
  ctx.lineWidth = 3;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 24;
  ctx.stroke();
  ctx.shadowBlur = 0;

  const total = counts.reduce((sum, count) => sum + count, 0) || 1;
  const barY = arenaY + arenaHeight + 46;
  let barX = arenaX;
  skin.factions.forEach((faction, index) => {
    const segment = (arenaWidth * (counts[index] ?? 0)) / total;
    ctx.fillStyle = faction.color;
    ctx.fillRect(barX, barY, segment, 16);
    barX += segment;
  });

  const banner = bannerAt(result, skin, timeSec);
  if (banner) {
    ctx.font = "900 76px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.accent;
    ctx.shadowColor = skin.palette.accent;
    ctx.shadowBlur = 30;
    ctx.fillText(banner, width / 2, height - 150);
    ctx.shadowBlur = 0;
  } else {
    ctx.font = "500 36px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.text;
    ctx.globalAlpha = 0.8;
    ctx.fillText(skin.copy.commentPrompt, width / 2, height - 150);
    ctx.globalAlpha = 1;
  }
}
