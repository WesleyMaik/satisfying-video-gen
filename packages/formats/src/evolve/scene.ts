import { clamp, createRng, easeOutBack, easeOutCubic, progress } from "@sve/core";
import { drawConfetti, drawGlow, drawPopText, drawRays, drawShards, drawShockwave, drawText, lighten, mix, withAlpha, type Ctx } from "@sve/render";
import type { Skin } from "@sve/skins";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawFlask, FLASK, flaskOutline } from "../flask";
import { fillCopy } from "../overlays";
import { FINAL_RADIUS, HOLD_SEC, radiusOf, RECORD_SEC, type EvolveResult, type Fighter } from "./simulate";

const TITLE_SEC = 2.7;
const ANNOUNCE_SEC = 1.7;
/** Characters are drawn a little larger than the circle that carries them. */
const OVERDRAW = 1.13;

function positionOf(fighter: Fighter, simSec: number): { x: number; y: number; drift: number } {
  const position = Math.max(0, (simSec - fighter.fromSec) / RECORD_SEC);
  const last = Math.max(0, fighter.path.length / 2 - 1);
  const index = Math.min(last, Math.floor(position));
  const next = Math.min(last, index + 1);
  const t = clamp(position - index, 0, 1);
  const at = (i: number, axis: number): number => fighter.path[i * 2 + axis] ?? 0;
  return {
    x: at(index, 0) + (at(next, 0) - at(index, 0)) * t,
    y: at(index, 1) + (at(next, 1) - at(index, 1)) * t,
    drift: at(next, 0) - at(Math.max(0, index - 6), 0),
  };
}

const bestAt = (result: EvolveResult, simSec: number): number =>
  result.reachedSec.reduce((best, sec, tier) => (sec <= simSec ? tier : best), 0);

const colorOf = (skin: Skin, tier: number): string => skin.factions[tier]?.color ?? skin.theme.accent;

/** Flame tongues and lightning around the final form; closed-form per frame. */
function drawAura(ctx: Ctx, x: number, y: number, radius: number, color: string, simSec: number, power: number): void {
  drawGlow(ctx, color, x, y, radius * 1.75, 0.95 * power);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 64; i += 1) {
    const angle = (i / 64) * Math.PI * 2;
    const life = (simSec * 1.9 + ((i * 0.618) % 1)) % 1;
    const lift = Math.max(0, -Math.sin(angle)) * 0.5 + 0.2;
    const baseX = x + Math.cos(angle) * radius * 0.94;
    const baseY = y + Math.sin(angle) * radius * 0.94;
    const length = radius * (0.25 + lift) * Math.sin(life * Math.PI) * power;
    ctx.fillStyle = withAlpha(i % 3 === 0 ? "#ffffff" : lighten(color, 0.2), 0.34 * (1 - life));
    ctx.beginPath();
    ctx.moveTo(baseX - Math.sin(angle) * 26, baseY + Math.cos(angle) * 26);
    ctx.lineTo(baseX + Math.cos(angle) * length * 0.7, baseY + Math.sin(angle) * length * 0.55 - length * 0.8);
    ctx.lineTo(baseX + Math.sin(angle) * 26, baseY - Math.cos(angle) * 26);
    ctx.fill();
  }
  const flicker = createRng(`bolt-${Math.floor(simSec * 16)}`);
  ctx.lineJoin = "round";
  for (let bolt = 0; bolt < 5; bolt += 1) {
    const from = flicker.range(0, Math.PI * 2);
    ctx.beginPath();
    for (let i = 0; i <= 12; i += 1) {
      const angle = from + i * 0.085;
      const reach = radius * flicker.range(1, 1.14);
      ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }
    for (const [width, alpha] of [[14, 0.18], [4, 0.9]] as const) {
      ctx.strokeStyle = withAlpha(lighten(color, 0.6), alpha * power);
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawEvolveWorld({ ctx, result, skin, sprites, simSec }: Scene<EvolveResult>): void {
  const best = bestAt(result, simSec);
  const sinceFinal = simSec - result.decidedSec;
  const sinceBreak = result.winner === null ? -1 : sinceFinal - HOLD_SEC;
  const reached = result.reachedSec[best] ?? 0;
  const glass = mix(colorOf(skin, Math.max(0, best - 1)), colorOf(skin, best), progress(simSec, reached, reached + 0.5));
  let pulse = 0;
  for (const { event, ageSec } of recentEvents(result.events, simSec, 0.4)) {
    if (event.type === "merge") pulse = Math.max(pulse, event.intensity * (1 - ageSec / 0.4));
  }
  if (sinceBreak < 0) {
    // Cracks of light build up before the glass gives in.
    const strain = result.winner === null ? 0 : progress(sinceFinal, 0.5, HOLD_SEC);
    drawFlask(ctx, pulse + strain, withAlpha(skin.theme.arena, 0.88), (t, alpha) =>
      withAlpha(mix(glass, "#ffffff", 0.12 + 0.35 * Math.max(0, Math.sin(t * Math.PI * 8 - simSec * 2.4)) ** 6 + strain * 0.5), alpha));
  }

  const final = skin.factions[result.tiers - 1];
  const showFinal = result.winner !== null && sinceFinal >= 0 && final;
  for (const fighter of result.fighters) {
    if (simSec < fighter.fromSec || simSec >= fighter.toSec || fighter.tier === result.tiers - 1) continue;
    if (sinceBreak > 0) continue;
    const faction = skin.factions[fighter.tier];
    if (!faction) continue;
    const { x, y, drift } = positionOf(fighter, simSec);
    const age = simSec - fighter.fromSec;
    const pop = fighter.tier === 0 ? 1 : 0.55 + 0.45 * easeOutBack(progress(age, 0, 0.3));
    const shrink = sinceFinal > 0 ? 1 - 0.35 * progress(sinceFinal, 0, 0.3) : 1;
    const size = radiusOf(fighter.tier, result.tiers) * 2 * OVERDRAW * pop * shrink;
    ctx.save();
    ctx.globalAlpha *= sinceFinal > 0 ? 1 - 0.65 * progress(sinceFinal, 0, 0.6) : 1;
    drawGlow(ctx, faction.color, x, y, size * 0.8, 0.8);
    sprites.draw(ctx, faction, x, y, size, {
      angle: clamp(drift / 130, -0.32, 0.32),
      flash: fighter.tier === 0 ? 0 : 0.95 * (1 - progress(age, 0, 0.22)),
    });
    ctx.restore();
  }

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 0.9)) {
    if (event.type !== "merge") continue;
    const tier = event.actor ?? 0;
    const color = lighten(colorOf(skin, tier), 0.25);
    const radius = Math.min(250, radiusOf(tier, result.tiers));
    drawShockwave(ctx, event.x ?? 0, event.y ?? 0, radius * 2, color, ageSec / 0.6, 9);
    if (tier >= 2) drawShockwave(ctx, event.x ?? 0, event.y ?? 0, radius * 3, "#ffffff", ageSec / 0.85, 4);
    drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 8 + tier * 5, size: 12 + tier * 2, speed: 460 + tier * 110, gravity: 500, lifeSec: 0.8, colors: [color, "#ffffff"], seed: index, shape: "circle" });
  }

  if (!showFinal) return;
  const fighter = result.fighters.find(({ tier }) => tier === result.tiers - 1);
  const place = fighter ? positionOf(fighter, simSec) : { x: FLASK.x, y: FLASK.y };
  const grow = 0.3 + 0.7 * easeOutBack(progress(sinceFinal, 0, 0.45));
  const breathe = 1 + 0.012 * Math.sin(simSec * 7);
  const jitter = sinceBreak < 0 ? progress(sinceFinal, 0.5, HOLD_SEC) * 9 : 0;
  const x = place.x + Math.sin(simSec * 71) * jitter;
  const y = place.y + Math.cos(simSec * 83) * jitter;
  drawAura(ctx, x, y, FINAL_RADIUS * grow, final.color, simSec, progress(sinceFinal, 0, 0.4));
  sprites.draw(ctx, final, x, y, FINAL_RADIUS * 2 * grow * breathe, { flash: 1 - progress(sinceFinal, 0.03, 0.4) });

  if (sinceBreak < 0) return;
  flaskOutline(46).forEach((point, index) => {
    drawShards(ctx, point.x, point.y, sinceBreak, {
      count: 5, size: 40, speed: 900, gravity: 1300, lifeSec: 2.4, colors: ["#ffffff", lighten(final.color, 0.5), "#b9c4ff"],
      seed: index + 1, direction: Math.atan2(point.y - FLASK.y, point.x - FLASK.x), spread: 1.6,
    });
  });
  for (const [delay, width] of [[0, 14], [0.09, 7], [0.2, 4]] as const) {
    drawShockwave(ctx, FLASK.x, FLASK.y, 1150, "#ffffff", (sinceBreak - delay) / 0.9, width);
  }
}

function scoreAt(result: EvolveResult, simSec: number): number {
  const index = result.scores.findLastIndex(({ timeSec }) => timeSec <= simSec);
  const current = result.scores[index];
  const before = result.scores[index - 1]?.total ?? 0;
  return current ? Math.round(before + (current.total - before) * easeOutCubic(progress(simSec, current.timeSec, current.timeSec + 0.35))) : 0;
}

export function drawEvolveHud({ ctx, result, skin, sprites, simSec, phase }: Scene<EvolveResult>): void {
  const { theme, copy } = skin;
  const best = bestAt(result, simSec);
  const color = lighten(colorOf(skin, best), 0.15);
  const outline = "#070716";
  const sinceBreak = result.winner === null ? -1 : simSec - result.decidedSec - HOLD_SEC;
  if (copy.handle) drawText(ctx, copy.handle, 60, 166, { font: theme.font, size: 40, color: theme.text, align: "left" });

  if (sinceBreak >= 0) {
    if (phase !== "main") return;
    ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - progress(sinceBreak, 0, 0.35))})`;
    ctx.fillRect(0, 0, 1080, 1920);
    drawRays(ctx, 540, 960, 1300, withAlpha(color, 0.35), simSec * 0.3, 0.45);
    drawConfetti(ctx, 540, 1000, sinceBreak, [color, "#ffffff", theme.accent], 31, 120);
    const label = skin.factions[result.tiers - 1]?.label ?? "";
    drawPopText(ctx, fillCopy(copy.winner, { winner: label.toUpperCase() }), 540, 1500, sinceBreak - 0.15, { font: theme.font, size: 170, color: "#ffffff", accent: theme.accent, outline, maxWidth: 980 });
    if (sinceBreak > 0.5) drawText(ctx, `SCORE  *${scoreAt(result, simSec).toLocaleString("en-US")}*`, 540, 1622, { font: theme.font, size: 56, color: "#c9cbe8", accent: "#ffffff" });
    return;
  }

  drawText(ctx, `LV. *0${best + 1}*`, 1020, 162, { font: theme.font, size: 56, color: "#a9add0", accent: "#ffffff", align: "right" });
  for (let i = 0; i < result.tiers; i += 1) {
    ctx.fillStyle = i <= best ? color : "rgba(255,255,255,0.14)";
    ctx.fillRect(1020 - (result.tiers - i) * 25, 204, 20, 7);
  }

  if (phase === "main" && simSec < TITLE_SEC) {
    ctx.save();
    ctx.globalAlpha *= 1 - progress(simSec, TITLE_SEC - 0.35, TITLE_SEC);
    ctx.translate(540, 770);
    ctx.rotate(-0.045);
    drawText(ctx, copy.subtitle, 0, -76, { font: theme.font, size: 92, color: theme.accent, outline, maxWidth: 820 });
    drawText(ctx, copy.title, 0, 40, { font: theme.font, size: 160, color: "#ffffff", outline, maxWidth: 860 });
    ctx.restore();
  }

  const age = simSec - (result.reachedSec[best] ?? 0);
  if (best > 0 && age < ANNOUNCE_SEC && simSec < result.decidedSec) {
    drawGlow(ctx, color, 540, 1532, 300, 0.45 * (1 - progress(age, ANNOUNCE_SEC - 0.3, ANNOUNCE_SEC)));
    drawPopText(ctx, `${(skin.factions[best]?.label ?? "").toUpperCase()}!`, 540, 1532, age, { font: theme.font, size: 92, color: lighten(color, 0.4), outline, maxWidth: 940 });
  } else {
    drawText(ctx, `SCORE  *${scoreAt(result, simSec).toLocaleString("en-US")}*`, 540, 1532, { font: theme.font, size: 66, color: "#a9add0", accent: "#ffffff" });
  }

  const gap = 126;
  const left = 540 - ((result.tiers - 1) * gap) / 2;
  skin.factions.forEach((faction, tier) => {
    const x = left + tier * gap;
    const known = tier <= best;
    const fresh = tier === best && age < 0.6 ? 1 + 0.3 * (1 - age / 0.6) : 1;
    ctx.fillStyle = known ? withAlpha(faction.color, 0.22) : "rgba(255,255,255,0.06)";
    ctx.strokeStyle = known ? faction.color : "rgba(255,255,255,0.16)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, 1664, 50 * fresh, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (known) sprites.draw(ctx, faction, x, 1664, 84 * fresh);
    else drawText(ctx, "?", x, 1666, { font: theme.font, size: 52, color: tier === result.tiers - 1 ? "#ffffff" : "rgba(255,255,255,0.3)" });
  });
}
