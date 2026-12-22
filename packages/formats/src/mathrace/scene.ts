import { createRng, easeInCubic, lerp, progress } from "@sve/core";
import { compactNumber, darken, drawConfetti, drawPopText, drawShards, drawText, lighten, roundedRect, withAlpha, type Ctx } from "@sve/render";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, drawTitle, drawWinner } from "../overlays";
import { ballRhythm, FALL_SEC, LANES, platformHealth, platformY, SHOWN_BALLS, type MathraceResult, type Stint } from "./simulate";

const MARGIN = 67;
const GUTTER = 26;

function laneBox(index: number, total: number): { x: number; width: number } {
  const width = (1080 - MARGIN * 2 - GUTTER * (total - 1)) / total;
  return { x: MARGIN + index * (width + GUTTER), width };
}

const stintAt = (stints: readonly Stint[], simSec: number): Stint | undefined => stints.find((stint) => simSec < stint.toSec);

/** Triangle wave in [0, 1], for walls. */
const zigzag = (t: number): number => 1 - Math.abs(((t % 2) + 2) % 2 - 1);

function drawBalls(ctx: Ctx, stint: Stint, lane: number, box: { x: number; width: number }, color: string, simSec: number, pace: number, jump: number): void {
  const shown = Math.min(SHOWN_BALLS, stint.balls);
  const alone = shown === 1;
  const crowd = progress(shown, 20, SHOWN_BALLS);
  const radius = alone ? 32 : lerp(13, 7.5, crowd);
  const previousY = stint.platform === 0 ? LANES.top + 40 : platformY(stint.platform - 1);
  const floor = lerp(previousY, platformY(stint.platform), easeInCubic(progress(simSec, stint.fromSec, stint.fromSec + FALL_SEC))) - 6;
  const dark = darken(color, 0.35);
  const light = lighten(color, 0.55);
  for (let ball = 0; ball < shown; ball += 1) {
    const rng = createRng(lane * 104_729 + ball * 31 + 5);
    const { period, phase } = ballRhythm(lane, ball, pace, alone);
    const beat = (simSec - stint.fromSec - FALL_SEC) / period + phase;
    const cycle = beat - Math.floor(beat);
    // One gravity for all: a slower rhythm means a higher jump.
    const airtime = period * pace;
    const height = jump * airtime * airtime * 4 * cycle * (1 - cycle);
    const squash = 0.26 * Math.max(0, 1 - Math.min(cycle, 1 - cycle) * 14);
    const span = box.width - radius * 2 - 8;
    const x = box.x + 4 + radius + span * zigzag(rng.range(0, 2) + simSec * rng.range(0.25, 0.8) * (alone ? 0.9 : 1));
    const y = floor - radius * (1 - squash) - height;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 + squash, 1 - squash);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(-radius * 0.08, -radius * 0.1, radius * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(-radius * 0.3, -radius * 0.35, radius * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawMathraceWorld({ ctx, result, skin, simSec }: Scene<MathraceResult>): void {
  const total = result.lanes.length;
  const font = skin.theme.font;
  result.lanes.forEach((lane, index) => {
    const box = laneBox(index, total);
    const color = skin.factions[index]?.color ?? "#ffffff";
    roundedRect(ctx, box.x, LANES.top, box.width, LANES.bottom - LANES.top, 18);
    ctx.fillStyle = withAlpha(color, 0.075);
    ctx.fill();
    ctx.strokeStyle = withAlpha(color, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
    const tile = box.width / 12;
    for (let column = 0; column < 12; column += 1) {
      for (let row = 0; row < 2; row += 1) {
        ctx.fillStyle = (column + row) % 2 === 0 ? "#ffffff" : "#0b0b0e";
        ctx.fillRect(box.x + column * tile, LANES.bottom - 28 + row * 14, tile + 0.5, 14);
      }
    }

    const stint = stintAt(lane.stints, Math.min(simSec, result.decidedSec - 1e-4));
    const finished = simSec >= lane.finishSec;
    result.platforms.forEach((health, platform) => {
      if (finished || (stint && platform < stint.platform)) return;
      const y = platformY(platform);
      const active = stint?.platform === platform;
      ctx.fillStyle = active ? lighten(color, 0.55) : withAlpha(color, 0.5);
      if (active) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 18;
      }
      roundedRect(ctx, box.x + 5, y - 5, box.width - 10, 10, 5);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (!active) drawText(ctx, compactNumber(health), box.x + box.width / 2, y - 28, { font, size: 35, weight: "regular", color: "rgba(255,255,255,0.42)" });
    });
    if (stint && !finished) {
      drawBalls(ctx, stint, index, box, color, simSec, lane.pace, result.jump);
      const left = platformHealth(stint, index, result.platforms[stint.platform] ?? 0, lane.pace, simSec);
      drawText(ctx, compactNumber(Math.max(0, left)), box.x + box.width / 2, platformY(stint.platform) - 34, { font, size: 42, color: "#ffffff", outline: "rgba(0,0,0,0.75)", outlineWidth: 9 });
    }
  });

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 1)) {
    if (event.type !== "break") continue;
    const lane = event.actor ?? 0;
    const box = laneBox(lane, total);
    const color = skin.factions[lane]?.color ?? "#ffffff";
    for (const side of [0.2, 0.5, 0.8]) {
      drawShards(ctx, box.x + box.width * side, event.y ?? 0, ageSec, { count: 9, size: 16, speed: 520, gravity: 1300, lifeSec: 0.95, colors: [color, lighten(color, 0.5)], seed: index * 3 + side * 10 });
    }
    ctx.save();
    ctx.globalAlpha = 1 - progress(ageSec, 0.55, 0.95);
    drawPopText(ctx, result.lanes[lane]?.label ?? "", box.x + box.width / 2, (event.y ?? 0) - 90 - ageSec * 60, ageSec, { font, size: 50, color: lighten(color, 0.2), outline: "#050507" });
    ctx.restore();
  }
}

export function drawMathraceHud({ ctx, result, skin, simSec, phase }: Scene<MathraceResult>): void {
  const { theme } = skin;
  drawTitle(ctx, skin, { titleY: 104, titleSize: 62 });
  const total = result.lanes.length;
  const broken = result.lanes.map((lane, index) => {
    const stint = stintAt(lane.stints, simSec);
    if (!stint) return result.platforms.length;
    const health = result.platforms[stint.platform] ?? 1;
    return stint.platform + 1 - platformHealth(stint, index, health, lane.pace, simSec) / health;
  });
  const best = Math.max(...broken);
  result.lanes.forEach((lane, index) => {
    const box = laneBox(index, total);
    const color = skin.factions[index]?.color ?? "#ffffff";
    const stint = stintAt(lane.stints, simSec) ?? lane.stints.at(-1);
    const leads = broken[index] === best && best > 0.02;
    drawText(ctx, lane.label, box.x + box.width / 2, 212, { font: theme.font, size: leads ? 88 : 62, color, maxWidth: box.width + 18, ...(leads && { glow: withAlpha(color, 0.6) }) });
    const amount = lane.grows === "balls" ? `BALLS · ${compactNumber(stint?.balls ?? 1)}` : `POWER · ${compactNumber(stint?.power ?? 1)}`;
    drawText(ctx, amount, box.x + box.width / 2, 292, { font: theme.font, size: 32, weight: "regular", color: theme.text, maxWidth: box.width });
  });
  drawHandle(ctx, skin, 1712);
  const winner = result.winner === null ? undefined : result.lanes[result.winner];
  if (phase === "main" && winner && result.winner !== null) {
    const age = simSec - result.decidedSec - 0.1;
    const color = skin.factions[result.winner]?.color ?? "#ffffff";
    drawConfetti(ctx, 540, 1500, age, [color, "#ffffff"], 5, 90);
    drawWinner(ctx, skin, winner.label, color, 1000, age);
  }
}
