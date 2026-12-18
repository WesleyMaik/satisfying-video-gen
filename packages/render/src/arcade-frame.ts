import { clamp, lerp, type SimEvent } from "@sve/core";
import {
  DICE_GRID,
  EXPONENTIAL_FLOORS,
  FICTIONAL_FLAGS,
  FLAG_GRID,
  MAZE_GRID,
  SPRINGS_BALL_RADIUS,
  SPRINGS_CONTAINER,
  type DiceResult,
  type ExponentialResult,
  type FlagResult,
  type MazeResult,
  type Skin,
  type SpringsResult,
} from "@sve/formats";
import type { FrameSize } from "./swarm-frame.js";

const ARENA_X = 60;
const ARENA_Y = 360;
const ARENA_WIDTH = 960;
const ARENA_HEIGHT = 1231;
const SCALE = ARENA_WIDTH / 920;


/** Cubic bezier ease-out used by camera moves. */
function easeOutBezier(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) ** 3;
}
/** Darkens or lightens a hex color by a factor. */
function shade(hex: string, factor: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number): number => clamp(Math.round(((value >> shift) & 255) * factor), 0, 255);
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`;
}
/** Draws a glossy sphere with key light, rim and contact shadow. */
function glossyBall(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.beginPath();
  ctx.ellipse(x, y + radius * 0.92, radius * 0.82, radius * 0.28, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,0.38)";
  ctx.fill();
  const gradient = ctx.createRadialGradient(x - radius * 0.38, y - radius * 0.42, radius * 0.12, x, y, radius * 1.08);
  gradient.addColorStop(0, "#ffffff");
  gradient.addColorStop(0.28, shade(color, 1.35));
  gradient.addColorStop(0.68, color);
  gradient.addColorStop(1, shade(color, 0.42));
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x - radius * 0.36, y - radius * 0.44, radius * 0.24, radius * 0.14, -0.6, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fill();
}
function background(ctx: CanvasRenderingContext2D, skin: Skin, size: FrameSize): void {
  ctx.fillStyle = skin.palette.background;
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.textAlign = "center";
}
function header(ctx: CanvasRenderingContext2D, skin: Skin, size: FrameSize, title: string, subtitle: string): void {
  ctx.font = "900 72px system-ui, sans-serif";
  ctx.fillStyle = skin.palette.text;
  ctx.fillText(title, size.width / 2, 132);
  ctx.font = "500 34px system-ui, sans-serif";
  ctx.fillStyle = "#9aa7bd";
  ctx.fillText(subtitle, size.width / 2, 190);
}
function panel(ctx: CanvasRenderingContext2D, skin: Skin): void {
  ctx.fillStyle = skin.palette.arena;
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.fill();
}
function border(ctx: CanvasRenderingContext2D, skin: Skin): void {
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.lineWidth = 4;
  ctx.strokeStyle = skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = 22;
  ctx.stroke();
  ctx.shadowBlur = 0;
}
function footer(ctx: CanvasRenderingContext2D, skin: Skin, size: FrameSize, events: readonly SimEvent[], timeSec: number, prompt: string, progress: number): void {
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 28, ARENA_WIDTH, 12);
  ctx.fillStyle = skin.palette.accent;
  ctx.fillRect(ARENA_X, ARENA_Y + ARENA_HEIGHT + 28, ARENA_WIDTH * clamp(progress, 0, 1), 12);
  let label = prompt;
  for (const event of events) {
    if (event.label && !event.label.startsWith("-") && timeSec >= event.timeSec && timeSec - event.timeSec < 2.2) label = event.label;
  }
  ctx.font = label === prompt ? "500 34px system-ui, sans-serif" : "900 52px system-ui, sans-serif";
  ctx.fillStyle = label === prompt ? "#9aa7bd" : skin.palette.accent;
  ctx.shadowColor = skin.palette.accent;
  ctx.shadowBlur = label === prompt ? 0 : 24;
  ctx.fillText(label, size.width / 2, ARENA_Y + ARENA_HEIGHT + 128);
  ctx.shadowBlur = 0;
}
function snapshotAt<T extends { timeSec: number }>(snapshots: readonly T[], timeSec: number): { from: T; to: T; t: number; index: number } {
  const index = clamp(Math.floor(timeSec * 30), 0, snapshots.length - 1);
  const from = snapshots[index] ?? snapshots[0];
  const to = snapshots[Math.min(snapshots.length - 1, index + 1)] ?? from;
  if (!from || !to) throw new Error("Missing snapshot");
  return { from, to, t: clamp(timeSec * 30 - index, 0, 1), index };
}
function toScreen(x: number, y: number): { x: number; y: number } {
  return { x: ARENA_X + x * SCALE, y: ARENA_Y + y * SCALE };
}
function particles(ctx: CanvasRenderingContext2D, events: readonly SimEvent[], timeSec: number, color: string): void {
  events.forEach((event, eventIndex) => {
    if (!event.position || !["milestone", "story", "victory", "eliminate-faction"].includes(event.type)) return;
    const age = timeSec - event.timeSec;
    if (age < 0 || age > 0.75) return;
    const point = toScreen(event.position.x, event.position.y);
    for (let i = 0; i < 20; i += 1) {
      const angle = (i / 20) * Math.PI * 2 + eventIndex;
      const speed = 100 + ((i * 47) % 160);
      ctx.globalAlpha = (1 - age / 0.75) * 0.9;
      ctx.beginPath();
      ctx.arc(point.x + Math.cos(angle) * speed * age, point.y + Math.sin(angle) * speed * age + 120 * age * age, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  });
}

/** Draws one radial springs frame. */
export function drawSpringsFrame(ctx: CanvasRenderingContext2D, result: SpringsResult, skin: Skin, timeSec: number, size: FrameSize): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "EGG vs SPRINGS", "the egg bounces · every full lap adds 2 springs");
  const { from, to, t, index } = snapshotAt(result.snapshots, timeSec);
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.fillStyle = skin.palette.accent;
  ctx.fillText(`LAP ${from.laps} · ${from.springAngles.length} SPRINGS · ${from.hits} HITS`, size.width / 2, 282);
  panel(ctx, skin);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36); ctx.clip();
  const center = toScreen(SPRINGS_CONTAINER.x, SPRINGS_CONTAINER.y);
  ctx.beginPath(); ctx.arc(center.x, center.y, SPRINGS_CONTAINER.radius * SCALE, 0, Math.PI * 2);
  ctx.lineWidth = 6; ctx.strokeStyle = skin.palette.accent; ctx.shadowColor = skin.palette.accent; ctx.shadowBlur = 26; ctx.stroke(); ctx.shadowBlur = 0;
  for (const angle of from.springAngles) {
    const inner = toScreen(SPRINGS_CONTAINER.x + Math.cos(angle) * (SPRINGS_CONTAINER.radius - 132), SPRINGS_CONTAINER.y + Math.sin(angle) * (SPRINGS_CONTAINER.radius - 132));
    const outer = toScreen(SPRINGS_CONTAINER.x + Math.cos(angle) * (SPRINGS_CONTAINER.radius - 16), SPRINGS_CONTAINER.y + Math.sin(angle) * (SPRINGS_CONTAINER.radius - 16));
    ctx.beginPath();
    for (let step = 0; step <= 8; step += 1) {
      const progress = step / 8;
      const wave = Math.sin(progress * Math.PI * 6) * 13;
      const x = lerp(inner.x, outer.x, progress) + Math.cos(angle + Math.PI / 2) * wave;
      const y = lerp(inner.y, outer.y, progress) + Math.sin(angle + Math.PI / 2) * wave;
      if (step === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineWidth = 5; ctx.strokeStyle = "#facc15"; ctx.shadowColor = "#facc15"; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;
  }
  ctx.beginPath();
  for (let trail = 90; trail >= 0; trail -= 3) {
    const past = result.snapshots[Math.max(0, index - trail)];
    if (!past) continue;
    const point = toScreen(past.ball[0] ?? 0, past.ball[1] ?? 0);
    if (trail === 90) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(125,211,252,0.4)";
  ctx.stroke();
  for (let trail = 8; trail >= 2; trail -= 2) {
    const past = result.snapshots[Math.max(0, index - trail)];
    if (!past) continue;
    const point = toScreen(past.ball[0] ?? 0, past.ball[1] ?? 0);
    ctx.globalAlpha = 0.05 + (8 - trail) * 0.025;
    ctx.beginPath(); ctx.arc(point.x, point.y, SPRINGS_BALL_RADIUS * SCALE, 0, Math.PI * 2); ctx.fillStyle = "#f8fafc"; ctx.fill();
  }
  ctx.globalAlpha = 1;
  const ball = toScreen(lerp(from.ball[0] ?? 0, to.ball[0] ?? 0, t), lerp(from.ball[1] ?? 0, to.ball[1] ?? 0, t));
  ctx.beginPath(); ctx.arc(ball.x, ball.y, SPRINGS_BALL_RADIUS * SCALE, 0, Math.PI * 2);
  ctx.fillStyle = "#111827"; ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 30; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 5; ctx.strokeStyle = "#ffffff"; ctx.stroke();
  ctx.font = "64px system-ui, sans-serif"; ctx.fillText("🥚", ball.x, ball.y + 23);
  particles(ctx, result.events, timeSec, "#facc15");
  ctx.restore(); border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment your lap", timeSec / result.durationSec);
}

/** Draws one flag guessing frame. */
export function drawFlagFrame(ctx: CanvasRenderingContext2D, result: FlagResult, skin: Skin, timeSec: number, size: FrameSize): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "GUESS THE FLAG", "only the color percentages · comment before it fills");
  const { from } = snapshotAt(result.snapshots, timeSec);
  const flag = FICTIONAL_FLAGS[result.flagIndex] ?? FICTIONAL_FLAGS[0];
  flag.colors.forEach((color, i) => {
    const x = 250 + i * 290;
    ctx.beginPath(); ctx.arc(x, 278, 28, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill();
    ctx.font = "900 42px system-ui, sans-serif"; ctx.fillStyle = skin.palette.text;
    ctx.fillText(`${Math.round(from.percents[i] ?? 0)}%`, x + 76, 294);
  });
  panel(ctx, skin);
  ctx.save(); ctx.beginPath(); ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36); ctx.clip();
  flag.colors.forEach((color, i) => {
    const cannon = toScreen(180 + i * 280, 0);
    const aim = Math.sin(timeSec * 1.7 + i * 2.1) * 0.35;
    ctx.save();
    ctx.translate(cannon.x, ARENA_Y + 96);
    ctx.rotate(aim);
    const barrel = ctx.createLinearGradient(-34, 0, 34, 0);
    barrel.addColorStop(0, "#334155"); barrel.addColorStop(0.5, "#cbd5e1"); barrel.addColorStop(1, "#1e293b");
    ctx.fillStyle = barrel;
    ctx.beginPath(); ctx.roundRect(-34, -78, 68, 150, 18); ctx.fill();
    ctx.fillStyle = "#0f172a";
    ctx.beginPath(); ctx.ellipse(0, 72, 34, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    glossyBall(ctx, cannon.x, ARENA_Y + 30, 30, color);
  });
  const flagX = ARENA_X + 92 * SCALE;
  const flagY = ARENA_Y + 330 * SCALE;
  const flagW = 736 * SCALE;
  const flagH = 520 * SCALE;
  ctx.fillStyle = "rgba(255,255,255,0.05)"; ctx.fillRect(flagX, flagY, flagW, flagH);
  for (let i = 0; i < from.particles.length / 4; i += 1) {
    const point = toScreen(from.particles[i * 4] ?? 0, from.particles[i * 4 + 1] ?? 0);
    glossyBall(ctx, point.x, point.y, (from.particles[i * 4 + 3] ?? 0) > 0 ? 13 : 10, flag.colors[Math.round(from.particles[i * 4 + 2] ?? 0)] ?? "#ffffff");
  }
  ctx.lineWidth = 5; ctx.strokeStyle = "#ffffff"; ctx.shadowColor = skin.palette.accent; ctx.shadowBlur = 20; ctx.strokeRect(flagX, flagY, flagW, flagH); ctx.shadowBlur = 0;
  ctx.font = "900 54px system-ui, sans-serif"; ctx.fillStyle = skin.palette.text;
  ctx.fillText(from.progress >= 1 ? flag.name : `${Math.round(from.progress * 100)}% FILLED`, size.width / 2, flagY + flagH + 150);
  particles(ctx, result.events, timeSec, skin.palette.accent);
  ctx.restore(); border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment your guess", from.progress);
}

/** Draws one dice puzzle frame. */
export function drawDiceFrame(ctx: CanvasRenderingContext2D, result: DiceResult, skin: Skin, timeSec: number, size: FrameSize): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "FIND THE COUNTDOWN", "one die counts 6 → 1 · comment its coordinate");
  const { from } = snapshotAt(result.snapshots, timeSec);
  ctx.font = "900 46px system-ui, sans-serif"; ctx.fillStyle = skin.palette.accent;
  ctx.fillText(from.phase === "reveal" ? "REVEAL!" : `ROUND ${from.round + 1} · ${Math.ceil(from.secondsLeft)}s`, size.width / 2, 282);
  panel(ctx, skin);
  const cellW = ARENA_WIDTH / DICE_GRID.cols;
  const cellH = ARENA_HEIGHT / DICE_GRID.rows;
  const pips: Record<number, [number, number][]> = {
    1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]],
    4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
    6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  for (let row = 0; row < DICE_GRID.rows; row += 1) {
    for (let col = 0; col < DICE_GRID.cols; col += 1) {
      const index = row * DICE_GRID.cols + col;
      const x = ARENA_X + col * cellW + 10;
      const y = ARENA_Y + row * cellH + 10;
      const isTarget = index === from.targetIndex;
      const rollPhase = (timeSec % 1.6) / 1.6;
      const flip = rollPhase < 0.22 ? Math.abs(Math.cos((rollPhase / 0.22) * Math.PI)) : 1;
      ctx.save();
      ctx.translate(x + (cellW - 20) / 2, y + (cellH - 20) / 2);
      ctx.scale(Math.max(0.18, flip), 1);
      ctx.translate(-(x + (cellW - 20) / 2), -(y + (cellH - 20) / 2));
      ctx.beginPath(); ctx.roundRect(x, y, cellW - 20, cellH - 20, 28);
      const dieGradient = ctx.createLinearGradient(x, y, x + cellW, y + cellH);
      dieGradient.addColorStop(0, from.phase === "reveal" && isTarget ? "#fef08a" : "#f8fafc");
      dieGradient.addColorStop(1, from.phase === "reveal" && isTarget ? "#eab308" : "#94a3b8");
      ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
      ctx.fillStyle = dieGradient; ctx.fill(); ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.lineWidth = from.phase === "reveal" && isTarget ? 7 : 2;
      ctx.strokeStyle = from.phase === "reveal" && isTarget ? "#ffffff" : "rgba(255,255,255,0.22)"; ctx.stroke();
      const value = from.values[index] ?? 1;
      for (const [px, py] of pips[value] ?? []) {
        ctx.beginPath(); ctx.arc(x + (cellW - 20) / 2 + px * 42, y + (cellH - 20) / 2 + py * 42, 17, 0, Math.PI * 2);
        ctx.fillStyle = "#111827"; ctx.fill();
      }
      ctx.font = "700 26px system-ui, sans-serif"; ctx.fillStyle = "#475569";
      ctx.fillText(`${String.fromCharCode(65 + col)}${row + 1}`, x + (cellW - 20) / 2, y + cellH - 34);
      ctx.restore();
    }
  }
  border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment the coordinate", timeSec / result.durationSec);
}

/** Draws one exponential race frame. */
export function drawExponentialFrame(ctx: CanvasRenderingContext2D, result: ExponentialResult, skin: Skin, timeSec: number, size: FrameSize): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "1 vs 2,000", "red ×10 every floor · orange never grows");
  const { from } = snapshotAt(result.snapshots, timeSec);
  ctx.font = "900 52px system-ui, sans-serif";
  ctx.fillStyle = "#ef4444"; ctx.fillText(`🔴 ${from.redCount.toLocaleString("en-US")}`, size.width / 2 - 245, 292);
  ctx.fillStyle = "#fb923c"; ctx.fillText(`🟠 ${from.orangeCount.toLocaleString("en-US")}`, size.width / 2 + 245, 292);
  panel(ctx, skin);
  const floorH = ARENA_HEIGHT / EXPONENTIAL_FLOORS;
  for (let floor = 0; floor < EXPONENTIAL_FLOORS; floor += 1) {
    const y = ARENA_Y + ARENA_HEIGHT - (floor + 1) * floorH;
    const active = floor === from.floor;
    ctx.fillStyle = active ? "rgba(239,68,68,0.16)" : floor < from.floor ? "rgba(255,255,255,0.05)" : "transparent";
    ctx.fillRect(ARENA_X + 18, y + 8, ARENA_WIDTH - 36, floorH - 16);
    ctx.lineWidth = active ? 5 : 2; ctx.strokeStyle = active ? "#ef4444" : "rgba(255,255,255,0.16)";
    ctx.strokeRect(ARENA_X + 18, y + 8, ARENA_WIDTH - 36, floorH - 16);
    ctx.font = "900 34px system-ui, sans-serif"; ctx.fillStyle = skin.palette.text; ctx.textAlign = "left";
    ctx.fillText(`F${floor + 1}`, ARENA_X + 42, y + floorH / 2 + 12);
    ctx.textAlign = "center";
    const reached = floor <= from.floor;
    ctx.globalAlpha = reached ? 1 : 0.22;
    const redDots = reached ? Math.min(90, Math.round(8 + floor * 12 + (active ? from.floorProgress * 12 : 0))) : 0;
    for (let i = 0; i < redDots; i += 1) {
      const x = ARENA_X + 150 + (i % 30) * 15;
      const yy = y + 34 + Math.floor(i / 30) * 30;
      glossyBall(ctx, x, yy, 7, "#ef4444");
    }
    for (let i = 0; i < 54; i += 1) {
      const x = ARENA_X + 640 + (i % 18) * 15;
      const yy = y + 34 + Math.floor(i / 18) * 30;
      glossyBall(ctx, x, yy, 7, "#fb923c");
    }
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.fillStyle = "#ef4444"; ctx.fillText(reached ? (10 ** floor).toLocaleString("en-US") : "?", ARENA_X + 360, y + floorH - 24);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fb923c"; ctx.fillText(from.orangeCount.toLocaleString("en-US"), ARENA_X + 770, y + floorH - 24);
  }
  border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment the takeover floor", timeSec / result.durationSec);
}

/** Draws one maze hunter frame. */
export function drawMazeFrame(ctx: CanvasRenderingContext2D, result: MazeResult, skin: Skin, timeSec: number, size: FrameSize): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "MAZE HUNTER", "last alive wins · the water is rising");
  const { from, to, t } = snapshotAt(result.snapshots, timeSec);
  ctx.font = "900 48px system-ui, sans-serif"; ctx.fillStyle = skin.palette.accent;
  ctx.fillText(`${from.alive} ALIVE`, size.width / 2, 282);
  panel(ctx, skin);
  ctx.save(); ctx.beginPath(); ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36); ctx.clip();
  const cellW = ARENA_WIDTH / MAZE_GRID.cols;
  const cellH = ARENA_HEIGHT / MAZE_GRID.rows;
  for (let row = 0; row < MAZE_GRID.rows; row += 1) {
    for (let col = 0; col < MAZE_GRID.cols; col += 1) {
      if ((row + col) % 2 === 0) continue;
      ctx.fillStyle = "rgba(255,255,255,0.045)";
      ctx.fillRect(ARENA_X + col * cellW, ARENA_Y + row * cellH, cellW, cellH);
    }
  }
  const water = toScreen(0, from.waterY);
  ctx.fillStyle = "rgba(14,165,233,0.42)"; ctx.fillRect(ARENA_X, water.y, ARENA_WIDTH, ARENA_Y + ARENA_HEIGHT - water.y);
  ctx.beginPath();
  for (let x = ARENA_X; x <= ARENA_X + ARENA_WIDTH; x += 24) {
    const waveY = water.y + Math.sin(x / 55 + timeSec * 3.2) * 7;
    if (x === ARENA_X) ctx.moveTo(x, waveY); else ctx.lineTo(x, waveY);
  }
  ctx.lineWidth = 5; ctx.strokeStyle = "rgba(125,211,252,0.9)"; ctx.stroke();
  ctx.lineWidth = 7; ctx.strokeStyle = skin.palette.accent; ctx.shadowColor = skin.palette.accent; ctx.shadowBlur = 10;
  for (let row = 0; row < MAZE_GRID.rows; row += 1) {
    for (let col = 0; col < MAZE_GRID.cols; col += 1) {
      const walls = result.walls[row * MAZE_GRID.cols + col] ?? 15;
      const x = ARENA_X + col * cellW;
      const y = ARENA_Y + row * cellH;
      ctx.beginPath();
      if (walls & 1) { ctx.moveTo(x, y); ctx.lineTo(x + cellW, y); }
      if (walls & 2) { ctx.moveTo(x + cellW, y); ctx.lineTo(x + cellW, y + cellH); }
      if (walls & 4) { ctx.moveTo(x, y + cellH); ctx.lineTo(x + cellW, y + cellH); }
      if (walls & 8) { ctx.moveTo(x, y); ctx.lineTo(x, y + cellH); }
      ctx.stroke();
    }
  }
  ctx.shadowBlur = 0;
  const glyphs = ["🐱", "🐸", "🍌", "🦊", "🐰", "🐼", "🦁", "🐷", "🐵", "🦄", "🐢", "🦉"];
  for (let i = 0; i < 12; i += 1) {
    if ((from.agents[i * 3 + 2] ?? 0) < 1) continue;
    const point = toScreen(lerp(from.agents[i * 3] ?? 0, to.agents[i * 3] ?? 0, t), lerp(from.agents[i * 3 + 1] ?? 0, to.agents[i * 3 + 1] ?? 0, t));
    ctx.beginPath(); ctx.arc(point.x, point.y, 27, 0, Math.PI * 2); ctx.fillStyle = "rgba(0,0,0,0.72)"; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#ffffff"; ctx.stroke();
    ctx.font = "44px system-ui, sans-serif"; ctx.fillText(glyphs[i] ?? "●", point.x, point.y + 15);
  }
  const hunter = toScreen(lerp(from.agents[36] ?? 0, to.agents[36] ?? 0, t), lerp(from.agents[37] ?? 0, to.agents[37] ?? 0, t));
  ctx.beginPath(); ctx.arc(hunter.x, hunter.y, 36, 0, Math.PI * 2); ctx.fillStyle = "#450a0a"; ctx.shadowColor = "#ef4444"; ctx.shadowBlur = 30; ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 5; ctx.strokeStyle = "#ef4444"; ctx.stroke();
  ctx.font = "52px system-ui, sans-serif"; ctx.fillText("🔪", hunter.x, hunter.y + 18);
  particles(ctx, result.events, timeSec, "#ef4444");
  ctx.restore(); border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment your survivor", timeSec / result.durationSec);
}

import { MATH_LANES, type MathRaceResult } from "@sve/formats";

/** Formats a large count compactly, like the reference counters. */
function compactCount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  return Math.round(value).toLocaleString("en-US");
}

/**
 * Draws one math formula race frame. In the final seconds the camera
 * slow-zooms into the winning lane with letterbox bars, so the plot-twist
 * overtake lands like a photo finish.
 */
export function drawMathRaceFrame(
  ctx: CanvasRenderingContext2D,
  result: MathRaceResult,
  skin: Skin,
  timeSec: number,
  size: FrameSize,
): void {
  background(ctx, skin, size);
  header(ctx, skin, size, "WHICH ONE WINS?", "balls break platforms · formula = power");
  const { from } = snapshotAt(result.snapshots, timeSec);
  const finishSec = result.durationSec - 4;
  const slowMo = clamp((timeSec - (finishSec - 8)) / 8, 0, 1);
  const zoom = 1 + easeOutBezier(slowMo) * 0.52;
  panel(ctx, skin);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(ARENA_X, ARENA_Y, ARENA_WIDTH, ARENA_HEIGHT, 36);
  ctx.clip();
  const winnerX = ARENA_X + (140 + result.winnerIndex * 215) * SCALE;
  const focusY = ARENA_Y + ARENA_HEIGHT * 0.44;
  ctx.translate(winnerX, focusY);
  ctx.scale(zoom, zoom);
  ctx.translate(-winnerX, -focusY);

  MATH_LANES.forEach((lane, laneIndex) => {
    const laneX = ARENA_X + (42 + laneIndex * 215) * SCALE;
    const laneW = 196 * SCALE;
    const isLeader = laneIndex === from.leaderIndex;
    ctx.fillStyle = isLeader ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.03)";
    ctx.fillRect(laneX, ARENA_Y + 16, laneW, ARENA_HEIGHT - 32);
    ctx.lineWidth = isLeader ? 5 : 2;
    ctx.strokeStyle = lane.color;
    ctx.shadowColor = lane.color;
    ctx.shadowBlur = isLeader ? 22 : 6;
    ctx.strokeRect(laneX, ARENA_Y + 16, laneW, ARENA_HEIGHT - 32);
    ctx.shadowBlur = 0;
    ctx.font = "900 52px system-ui, sans-serif";
    ctx.fillStyle = lane.color;
    ctx.fillText(lane.label, laneX + laneW / 2, ARENA_Y + 92);
    ctx.font = "800 25px system-ui, sans-serif";
    ctx.fillStyle = "#9aa7bd";
    ctx.fillText(laneIndex === 3 ? "POWER" : "BALLS", laneX + laneW / 2, ARENA_Y + 132);
    ctx.font = "900 44px system-ui, sans-serif";
    ctx.fillStyle = skin.palette.text;
    ctx.fillText(compactCount(from.counts[laneIndex] ?? 0), laneX + laneW / 2, ARENA_Y + 188);
    if (isLeader) {
      ctx.font = "40px system-ui, sans-serif";
      ctx.fillText("👑", laneX + laneW / 2, ARENA_Y + 244);
    }
    for (let platform = 0; platform < 6; platform += 1) {
      const platformY = ARENA_Y + 430 + platform * 118;
      const hp = Math.max(0, Math.round((platform + 1) * 900 - (from.counts[laneIndex] ?? 0) / 14));
      if (hp <= 0) continue;
      const crack = clamp(1 - hp / ((platform + 1) * 900), 0, 1);
      ctx.fillStyle = crack > 0.72 ? "#7f1d1d" : "#334155";
      ctx.beginPath(); ctx.roundRect(laneX + 12, platformY, laneW - 24, 26, 10); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = lane.color; ctx.stroke();
      if (crack > 0.35) {
        ctx.beginPath();
        ctx.moveTo(laneX + laneW * 0.3, platformY + 2);
        ctx.lineTo(laneX + laneW * 0.45, platformY + 14);
        ctx.lineTo(laneX + laneW * 0.38, platformY + 24);
        ctx.lineWidth = 3; ctx.strokeStyle = "#f8fafc"; ctx.stroke();
      }
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(compactCount(hp), laneX + laneW / 2, platformY - 10);
    }
    const pile = Math.min(150, from.dropped[laneIndex] ?? 0);
    for (let i = 0; i < pile; i += 1) {
      const col = i % 9;
      const row = Math.floor(i / 9);
      const jitter = Math.sin(i * 12.9898 + laneIndex * 7.7) * 5;
      const x = laneX + 24 + col * ((laneW - 48) / 8) + jitter;
      const y = ARENA_Y + ARENA_HEIGHT - 42 - row * 25;
      glossyBall(ctx, x, y, 13, lane.color);
    }
    for (let i = 0; i < 5; i += 1) {
      const fall = (timeSec * (0.55 + i * 0.13) + i * 0.37 + laneIndex * 0.21) % 1;
      const gravity = fall * fall;
      const bounce = fall > 0.92 ? Math.sin((fall - 0.92) / 0.08 * Math.PI) * -26 : 0;
      const x = laneX + laneW / 2 + Math.sin(i * 9.1 + laneIndex) * laneW * 0.3;
      const y = ARENA_Y + 280 + gravity * (ARENA_HEIGHT - 560) + bounce;
      glossyBall(ctx, x, y, 15, lane.color);
    }
  });
  particles(ctx, result.events, timeSec, "#f472b6");
  ctx.restore();
  if (slowMo > 0) {
    const barHeight = easeOutBezier(slowMo) * 56;
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, ARENA_Y, size.width, barHeight);
    ctx.fillRect(0, ARENA_Y + ARENA_HEIGHT - barHeight, size.width, barHeight);
  }
  border(ctx, skin);
  footer(ctx, skin, size, result.events, timeSec, "Comment your lane", timeSec / result.durationSec);
}
