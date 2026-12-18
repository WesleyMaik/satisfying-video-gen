import { lerp } from "@sve/core";
import { SWARM_ARENA, type Skin, type SwarmResult, type SwarmSnapshot } from "@sve/formats";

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
  const index = Math.max(0, Math.floor(timeSec / (snapshots[1]?.timeSec ?? 1)));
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

/**
 * Draws one swarm battle frame: neon arena, glowing glyph agents, live
 * counts and event banners, all dressed by the active skin.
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
  const arenaY = 330;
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

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(arenaX, arenaY, arenaWidth, arenaHeight, 36);
  ctx.fillStyle = skin.palette.arena;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = skin.palette.grid;
  ctx.lineWidth = 1;
  for (let x = arenaX; x <= arenaX + arenaWidth; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, arenaY);
    ctx.lineTo(x, arenaY + arenaHeight);
    ctx.stroke();
  }
  for (let y = arenaY; y <= arenaY + arenaHeight; y += 60) {
    ctx.beginPath();
    ctx.moveTo(arenaX, y);
    ctx.lineTo(arenaX + arenaWidth, y);
    ctx.stroke();
  }

  const { from, to, t } = snapshotAt(result, timeSec);
  const agentCount = from.agents.length / 3;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < agentCount; i += 1) {
    const factionIndex = Math.round(from.agents[i * 3 + 2] ?? 0);
    const faction = skin.factions[factionIndex];
    if (!faction) continue;
    const x = arenaX + lerp(from.agents[i * 3] ?? 0, to.agents[i * 3] ?? 0, t) * scaleX;
    const y = arenaY + lerp(from.agents[i * 3 + 1] ?? 0, to.agents[i * 3 + 1] ?? 0, t) * scaleY;
    ctx.drawImage(glowSprite(faction.glowColor), x - 52, y - 52, 104, 104);
  }
  ctx.globalCompositeOperation = "source-over";

  ctx.font = "34px system-ui, sans-serif";
  for (let i = 0; i < agentCount; i += 1) {
    const factionIndex = Math.round(from.agents[i * 3 + 2] ?? 0);
    const faction = skin.factions[factionIndex];
    if (!faction) continue;
    const x = arenaX + lerp(from.agents[i * 3] ?? 0, to.agents[i * 3] ?? 0, t) * scaleX;
    const y = arenaY + lerp(from.agents[i * 3 + 1] ?? 0, to.agents[i * 3 + 1] ?? 0, t) * scaleY;
    ctx.beginPath();
    ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(8,10,24,0.88)";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = faction.color;
    ctx.stroke();
    ctx.fillStyle = skin.palette.text;
    ctx.fillText(faction.glyph, x, y + 12);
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

  const counts = from.counts;
  const total = counts.reduce((sum, count) => sum + count, 0) || 1;
  const barY = arenaY + arenaHeight + 46;
  let barX = arenaX;
  skin.factions.forEach((faction, index) => {
    const segment = (arenaWidth * (counts[index] ?? 0)) / total;
    ctx.fillStyle = faction.color;
    ctx.fillRect(barX, barY, segment, 16);
    barX += segment;
  });

  ctx.font = "700 44px system-ui, sans-serif";
  skin.factions.forEach((faction, index) => {
    const x = arenaX + (arenaWidth / skin.factions.length) * (index + 0.5);
    ctx.fillStyle = faction.color;
    ctx.fillText(`${faction.glyph} ${counts[index] ?? 0}`, x, barY + 84);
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
