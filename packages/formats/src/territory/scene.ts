import { clamp, easeOutCubic, progress } from "@sve/core";
import { darken, drawGlow, drawShards, drawShockwave, drawText, lighten, mix, roundedRect, withAlpha, type Ctx } from "@sve/render";
import type { Faction, Theme } from "@sve/skins";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, drawTitle, drawWinner } from "../overlays";
import { BOARD, cellCenter, POWERS, type Power, type TerritoryResult } from "./simulate";

const WIDTH = BOARD.columns * BOARD.cell;
const HEIGHT = BOARD.rows * BOARD.cell;

/** A plain ball needs a color that stands out from its own territory. */
function ballOf(faction: Faction, rival: Faction): Faction {
  return faction.sprite.kind === "ball" ? { ...faction, id: `${faction.id}-ball`, color: rival.color } : faction;
}

export function drawTerritoryWorld({ ctx, result, skin, sprites, simSec }: Scene<TerritoryResult>): void {
  const [first, second] = skin.factions;
  if (!first || !second) return;
  const colors = [first.color, second.color];
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  roundedRect(ctx, BOARD.x - 8, BOARD.y - 8, WIDTH + 16, HEIGHT + 16, 12);
  ctx.fill();

  result.history.forEach((changes, cell) => {
    let entry = changes[0];
    for (const change of changes) {
      if (change.timeSec > simSec) break;
      entry = change;
    }
    if (!entry) return;
    const column = cell % BOARD.columns;
    const row = Math.floor(cell / BOARD.columns);
    const base = colors[entry.owner] ?? "#ffffff";
    const age = simSec - entry.timeSec;
    const shade = darken(base, 0.02 + 0.1 * (row / BOARD.rows));
    ctx.fillStyle = entry.timeSec >= 0 && age < 0.4 ? mix("#ffffff", shade, easeOutCubic(age / 0.4)) : shade;
    ctx.fillRect(BOARD.x + column * BOARD.cell, BOARD.y + row * BOARD.cell, BOARD.cell + 0.7, BOARD.cell + 0.7);
  });

  for (const active of result.powers) {
    if (simSec < active.fromSec || simSec >= active.toSec) continue;
    const t = progress(simSec, active.fromSec, active.toSec);
    const color = lighten(colors[active.owner] ?? "#ffffff", 0.3);
    if (active.power === "tidal") {
      const y = BOARD.y + t * HEIGHT;
      const band = ctx.createLinearGradient(0, y - 110, 0, y + 10);
      band.addColorStop(0, withAlpha(color, 0));
      band.addColorStop(1, withAlpha("#ffffff", 0.55));
      ctx.fillStyle = band;
      ctx.fillRect(BOARD.x, Math.max(BOARD.y, y - 110), WIDTH, Math.min(120, BOARD.y + HEIGHT - y + 110));
    } else if (active.power === "blackhole") {
      const radius = 3.1 * BOARD.cell * Math.min(1, t * 1.4) * (1 - progress(t, 0.8, 1));
      ctx.fillStyle = "rgba(5,2,14,0.85)";
      ctx.beginPath();
      ctx.arc(active.x, active.y, radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#b46bff";
      ctx.lineWidth = 7;
      for (let i = 0; i < 3; i += 1) {
        ctx.beginPath();
        ctx.arc(active.x, active.y, radius * (0.6 + i * 0.16), simSec * (7 - i) + i, simSec * (7 - i) + i + 3.6);
        ctx.stroke();
      }
    } else if (active.power === "infiltrator") {
      drawShockwave(ctx, active.x, active.y, 190, color, t, 9);
    }
  }

  for (const pickup of result.pickups) {
    if (simSec < pickup.fromSec || simSec >= pickup.toSec) continue;
    const { x, y } = cellCenter(pickup.cell);
    const pop = easeOutCubic(progress(simSec, pickup.fromSec, pickup.fromSec + 0.3));
    drawPower(ctx, pickup.power, x, y, 58 * pop * (1 + 0.06 * Math.sin(simSec * 6)));
  }

  ctx.lineCap = "round";
  for (const shot of result.shots) {
    if (simSec < shot.fromSec || simSec > shot.toSec) continue;
    const t = progress(simSec, shot.fromSec, shot.toSec);
    const x = shot.x0 + (shot.x1 - shot.x0) * t;
    const y = shot.y0 + (shot.y1 - shot.y0) * t;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - (shot.x1 - shot.x0) * 0.08, y - (shot.y1 - shot.y0) * 0.08);
    ctx.stroke();
  }

  [first, second].forEach((faction, owner) => {
    const sprite = ballOf(faction, owner === 0 ? second : first);
    const channel = owner * 3;
    const nitro = result.powers.some((active) => active.owner === owner && active.power === "nitro" && active.fromSec <= simSec && simSec < active.toSec);
    const samples = nitro ? 26 : 12;
    for (let i = samples; i >= 1; i -= 1) {
      const past = simSec - i * 0.012;
      if (past < 0) continue;
      ctx.fillStyle = withAlpha(sprite.color, 0.3 * (1 - i / (samples + 1)));
      ctx.beginPath();
      ctx.arc(result.balls.sample(past, channel), result.balls.sample(past, channel + 1), result.balls.sample(past, channel + 2) * (1 - (i / samples) * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
    const x = result.balls.sample(simSec, channel);
    const y = result.balls.sample(simSec, channel + 1);
    const radius = result.balls.sample(simSec, channel + 2);
    drawGlow(ctx, lighten(sprite.color, 0.3), x, y, radius * 2.2, 0.55);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.arc(x + 4, y + 7, radius + 4, 0, Math.PI * 2);
    ctx.fill();
    sprites.drawBall(ctx, sprite, x, y, radius * 2.3, { mood: "angry" });
  });

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 0.9)) {
    const color = lighten(colors[event.actor ?? 0] ?? "#ffffff", 0.25);
    if (event.type === "bounce") drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 5, size: 14, speed: 300, gravity: 500, lifeSec: 0.45, colors: [color], seed: index });
    if (event.type === "powerup") {
      drawShockwave(ctx, event.x ?? 0, event.y ?? 0, 230, "#ffffff", ageSec / 0.6, 12);
      drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 26, size: 15, speed: 800, gravity: 300, lifeSec: 0.8, colors: ["#ff5a5a", "#ffffff"], seed: index });
    }
  }
}

function drawPower(ctx: Ctx, power: Power, x: number, y: number, size: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 58, size / 58);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 14;
  roundedRect(ctx, -29, -29, 58, 58, 10);
  ctx.fillStyle = "#e5484d";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  switch (power) {
    case "nitro":
      ctx.moveTo(5, -19);
      ctx.lineTo(-11, 3);
      ctx.lineTo(1, 3);
      ctx.lineTo(-5, 19);
      ctx.lineTo(12, -4);
      ctx.lineTo(0, -4);
      ctx.closePath();
      ctx.fill();
      break;
    case "colossus":
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "wrecking":
      ctx.arc(3, 6, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-18, -18);
      ctx.lineTo(-2, 0);
      ctx.stroke();
      break;
    case "turret":
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.moveTo(4, 0);
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case "tidal":
      for (const row of [-10, 2, 14]) {
        ctx.moveTo(-18, row);
        ctx.quadraticCurveTo(-9, row - 10, 0, row);
        ctx.quadraticCurveTo(9, row + 10, 18, row);
      }
      ctx.stroke();
      break;
    case "infiltrator":
      ctx.moveTo(-15, 13);
      ctx.lineTo(13, -13);
      ctx.moveTo(-2, -14);
      ctx.lineTo(14, -14);
      ctx.lineTo(14, 3);
      ctx.stroke();
      break;
    case "blackhole":
      for (let i = 0; i < 40; i += 1) {
        const angle = i * 0.35;
        ctx.lineTo(Math.cos(angle) * i * 0.44, Math.sin(angle) * i * 0.44);
      }
      ctx.stroke();
      break;
  }
  ctx.restore();
}

function drawBanners(ctx: Ctx, result: TerritoryResult, factions: readonly Faction[], theme: Theme, simSec: number): void {
  const active = result.powers.filter((power) => power.fromSec <= simSec && simSec < power.toSec).slice(-3);
  active.forEach((power, index) => {
    const color = factions[power.owner]?.color ?? "#ffffff";
    const y = BOARD.y - 74 - (active.length - 1 - index) * 66;
    const enter = easeOutCubic(progress(simSec, power.fromSec, power.fromSec + 0.25));
    ctx.save();
    ctx.globalAlpha = enter;
    ctx.translate(0, (1 - enter) * 30);
    ctx.fillStyle = darken(color, 0.25);
    ctx.fillRect(BOARD.x, y, WIDTH, 58);
    ctx.fillStyle = color;
    ctx.fillRect(BOARD.x, y, WIDTH * (1 - progress(simSec, power.fromSec, power.toSec)), 58);
    drawText(ctx, POWERS[power.power].label, 540, y + 29, { font: theme.font, size: 34, color: "#ffffff", outline: "rgba(0,0,0,0.65)", outlineWidth: 7 });
    ctx.restore();
  });
}

export function drawTerritoryHud({ ctx, result, skin, simSec, phase }: Scene<TerritoryResult>): void {
  const { theme, factions } = skin;
  const banners = result.powers.filter((power) => power.fromSec <= simSec && simSec < power.toSec).length;
  ctx.save();
  ctx.globalAlpha = banners > 1 ? 0 : 1;
  drawTitle(ctx, skin, { titleY: 190, titleSize: 76 });
  ctx.restore();
  drawBanners(ctx, result, factions, theme, simSec);

  const barX = BOARD.x + 190;
  const barWidth = WIDTH - 290;
  factions.slice(0, 2).forEach((faction, owner) => {
    const share = result.shares.sample(simSec, owner);
    const y = BOARD.y + HEIGHT + 48 + owner * 54;
    drawText(ctx, faction.label.toUpperCase(), barX - 20, y, { font: theme.font, size: 34, color: theme.text, align: "right", maxWidth: 175 });
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(barX, y - 17, barWidth, 34);
    ctx.fillStyle = faction.color;
    ctx.fillRect(barX, y - 17, barWidth * share, 34);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(barX, y - 17, barWidth, 34);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(barX + barWidth * result.threshold - 2, y - 24, 4, 48);
    drawText(ctx, `${Math.round(share * 100)}%`, barX + barWidth + 14, y, { font: theme.font, size: 38, color: theme.text, align: "left" });
  });
  drawHandle(ctx, skin, 1790);

  const winner = result.winner === null ? undefined : factions[result.winner];
  if (phase === "main" && winner) {
    const age = simSec - result.decidedSec - 0.2;
    ctx.fillStyle = `rgba(0,0,0,${clamp(age * 2, 0, 0.5)})`;
    ctx.fillRect(0, 0, 1080, 1920);
    const shares = factions.slice(0, 2).map((faction, owner) => `${faction.label} ${Math.round(result.shares.sample(result.durationSec, owner) * 100)}%`);
    drawWinner(ctx, skin, winner.label, lighten(winner.color, 0.15), 900, age, shares.join("  ·  "));
  }
}
