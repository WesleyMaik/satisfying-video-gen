import { easeOutBack, easeOutCubic, progress, vectorLength } from "@sve/core";
import { createLayer, darken, drawPopText, drawShards, drawText, lighten, roundedRect, type Ctx, type SpriteBank } from "@sve/render";
import type { Faction, Theme } from "@sve/skins";
import { recentEvents } from "../beats";
import type { Scene } from "../contract";
import { drawHandle, drawTitle, drawWinner } from "../overlays";
import type { Course } from "./map";
import { BOARD, RACER, TILE, tileCenter, type MazeResult } from "./simulate";

const WATER = "#0b1cf5";
export const KNIFE_SPRITE = "emoji/kitchen-knife.svg";
const LAUGH_SPRITE = "emoji/face-with-tears-of-joy.svg";
export const MAZE_ASSETS = [KNIFE_SPRITE, LAUGH_SPRITE];

let wallCache: { course: Course; color: string; canvas: HTMLCanvasElement } | undefined;

/** Walls with a dark outline along every open edge; static per course. */
function wallsOf(course: Course, theme: Theme): HTMLCanvasElement {
  if (wallCache?.course === course && wallCache.color === theme.accent) return wallCache.canvas;
  const { canvas, ctx } = createLayer(course.columns * TILE, course.rows * TILE);
  const isWall = (column: number, row: number): boolean =>
    column < 0 || row < 0 || column >= course.columns || row >= course.rows || course.wall[row * course.columns + column] === true;
  for (let row = 0; row < course.rows; row += 1) {
    for (let column = 0; column < course.columns; column += 1) {
      if (!isWall(column, row)) continue;
      ctx.fillStyle = theme.accent;
      ctx.fillRect(column * TILE, row * TILE, TILE + 0.6, TILE + 0.6);
    }
  }
  ctx.strokeStyle = "#07180a";
  ctx.lineWidth = 5;
  ctx.lineCap = "square";
  ctx.beginPath();
  for (let row = 0; row < course.rows; row += 1) {
    for (let column = 0; column < course.columns; column += 1) {
      if (isWall(column, row)) continue;
      const [x, y] = [column * TILE, row * TILE];
      if (isWall(column - 1, row)) { ctx.moveTo(x, y); ctx.lineTo(x, y + TILE); }
      if (isWall(column + 1, row)) { ctx.moveTo(x + TILE, y); ctx.lineTo(x + TILE, y + TILE); }
      if (isWall(column, row - 1)) { ctx.moveTo(x, y); ctx.lineTo(x + TILE, y); }
      if (isWall(column, row + 1)) { ctx.moveTo(x, y + TILE); ctx.lineTo(x + TILE, y + TILE); }
    }
  }
  ctx.stroke();
  wallCache = { course, color: theme.accent, canvas };
  return canvas;
}

/** Square racer with a cape and permanently furious eyes. */
function drawRacer(ctx: Ctx, sprites: SpriteBank, faction: Faction, trail: ReadonlyArray<{ x: number; y: number }>, happy: boolean, simSec: number, index: number): void {
  const head = trail[0];
  const mid = trail[1];
  const tail = trail[2];
  if (!head || !mid || !tail) return;
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const length = vectorLength(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const flap = Math.sin(simSec * 14 + index) * 12;
  ctx.fillStyle = darken(faction.color, 0.12);
  ctx.strokeStyle = "#050505";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(head.x + nx * 22, head.y + ny * 22);
  ctx.quadraticCurveTo(mid.x + nx * (18 + flap), mid.y + ny * (18 + flap), tail.x + nx * flap, tail.y + ny * flap);
  ctx.quadraticCurveTo(mid.x - nx * (18 - flap), mid.y - ny * (18 - flap), head.x - nx * 22, head.y - ny * 22);
  ctx.fill();
  ctx.stroke();

  const half = RACER / 2;
  ctx.fillStyle = faction.color;
  ctx.fillRect(head.x - half, head.y - half, RACER, RACER);
  ctx.strokeRect(head.x - half + 2, head.y - half + 2, RACER - 4, RACER - 4);
  if (happy) {
    ctx.drawImage(sprites.image(LAUGH_SPRITE), head.x - half - 4, head.y - half - 4, RACER + 8, RACER + 8);
    return;
  }
  if (faction.sprite.kind !== "ball") {
    sprites.draw(ctx, { ...faction }, head.x, head.y, RACER * 0.82, { mood: "angry" });
    return;
  }
  const look = Math.sign(dx) * 4;
  for (const side of [-1, 1]) {
    const x = head.x + side * 13;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(x - 11, head.y - (side < 0 ? 16 : 6));
    ctx.lineTo(x + 11, head.y - (side < 0 ? 6 : 16));
    ctx.lineTo(x + 11, head.y + 13);
    ctx.lineTo(x - 11, head.y + 13);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#050505";
    ctx.fillRect(x - 5 + look, head.y - 2, 10, 13);
  }
}

export function drawMazeWorld({ ctx, result, skin, sprites, simSec }: Scene<MazeResult>): void {
  const { course } = result;
  const width = course.columns * TILE;
  const height = course.rows * TILE;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 40;
  ctx.fillStyle = skin.theme.arena;
  ctx.fillRect(BOARD.x, BOARD.y, width, height);
  ctx.restore();
  ctx.strokeStyle = "rgba(20,120,40,0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let column = 2; column < course.columns; column += 2) {
    ctx.moveTo(BOARD.x + column * TILE, BOARD.y);
    ctx.lineTo(BOARD.x + column * TILE, BOARD.y + height);
  }
  for (let row = 2; row < course.rows; row += 2) {
    ctx.moveTo(BOARD.x, BOARD.y + row * TILE);
    ctx.lineTo(BOARD.x + width, BOARD.y + row * TILE);
  }
  ctx.stroke();

  // Death marks stay on the floor until the water covers them.
  result.outSec.forEach((out, index) => {
    if (simSec < out) return;
    const x = result.racers.sample(out, index * 2);
    const y = result.racers.sample(out, index * 2 + 1);
    drawShards(ctx, x, y, Math.min(simSec - out, 0.22), { count: 26, size: 40, speed: 620, gravity: 0, lifeSec: 2, colors: [skin.factions[index]?.color ?? "#ffffff"], seed: index + 1, shape: "circle" });
  });

  const level = result.water.sample(simSec, 0);
  ctx.fillStyle = WATER;
  course.distance.forEach((distance, tile) => {
    if (distance < 0 || distance > level + 1) return;
    const x = BOARD.x + (tile % course.columns) * TILE;
    const y = BOARD.y + Math.floor(tile / course.columns) * TILE;
    const wet = Math.min(1, level + 1 - distance);
    ctx.globalAlpha = wet;
    ctx.fillRect(x, y, TILE + 0.7, TILE + 0.7);
    if (wet < 1) {
      ctx.globalAlpha = 0.7 * (1 - wet);
      ctx.fillStyle = "#8fb4ff";
      ctx.fillRect(x, y, TILE + 0.7, TILE + 0.7);
      ctx.fillStyle = WATER;
    }
  });
  ctx.globalAlpha = 1;
  ctx.drawImage(wallsOf(course, skin.theme), BOARD.x, BOARD.y);

  const spot = tileCenter(course, course.knife);
  const knifeImage = sprites.image(KNIFE_SPRITE);
  const drawKnife = (x: number, y: number, size: number, angle: number): void => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.drawImage(knifeImage, -size / 2, -size / 2, size, size);
    ctx.restore();
  };
  for (const knife of result.knives) {
    if (simSec >= knife.fromSec && simSec < knife.takenSec) {
      drawKnife(spot.x, spot.y, 120 * easeOutBack(progress(simSec, knife.fromSec, knife.fromSec + 0.3)) * (1 + 0.05 * Math.sin(simSec * 5)), 0.2);
    }
  }

  const decided = result.winner !== null && simSec >= result.decidedSec;
  skin.factions.forEach((faction, index) => {
    if (simSec >= (result.outSec[index] ?? Infinity)) return;
    const trail = [0, 0.13, 0.27].map((delay) => ({
      x: result.racers.sample(Math.max(0, simSec - delay), index * 2),
      y: result.racers.sample(Math.max(0, simSec - delay), index * 2 + 1),
    }));
    drawRacer(ctx, sprites, faction, trail, decided && index === result.winner, simSec, index);
    const armed = result.knives.find((knife) => knife.owner === index && simSec >= knife.takenSec && simSec < knife.brokenSec);
    if (armed && trail[0]) drawKnife(trail[0].x + 40, trail[0].y + 6, 86, Math.sin(simSec * 11) * 0.5 - 0.3);
  });

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 0.6)) {
    const color = skin.factions[event.actor ?? event.target ?? 0]?.color ?? "#ffffff";
    if (event.type === "bounce") drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 4, size: 13, speed: 240, gravity: 300, lifeSec: 0.45, colors: [color], seed: index });
    if (event.type === "eliminate") drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 34, size: 24, speed: 1000, gravity: 900, lifeSec: 0.6, colors: [skin.factions[event.target ?? 0]?.color ?? color, "#ffffff"], seed: index });
  }
}

export function drawMazeHud({ ctx, result, skin, simSec, phase }: Scene<MazeResult>): void {
  const { theme } = skin;
  drawTitle(ctx, { ...skin, theme: { ...theme, accent: "#6db4ff" } }, { titleY: 172, titleSize: 128 });
  const size = 56;
  const gap = 74;
  const left = 540 - ((skin.factions.length - 1) * gap) / 2;
  skin.factions.forEach((faction, index) => {
    const x = left + index * gap;
    const dead = simSec >= (result.outSec[index] ?? Infinity);
    ctx.save();
    ctx.globalAlpha *= dead ? 0.35 : 1;
    roundedRect(ctx, x - size / 2, 264 - size / 2, size, size, 8);
    ctx.fillStyle = faction.color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#050505";
    ctx.stroke();
    if (dead) drawText(ctx, "✕", x, 264, { font: "inter", size: 58, color: "#ffffff", outline: "#050505" });
    ctx.restore();
  });
  for (const { event, ageSec } of recentEvents(result.events, simSec, 1)) {
    if (event.type !== "eliminate" || (result.winner !== null && simSec >= result.decidedSec)) continue;
    const faction = skin.factions[event.target ?? 0];
    if (!faction) continue;
    ctx.save();
    ctx.globalAlpha *= 1 - easeOutCubic(progress(ageSec, 0.7, 1));
    drawPopText(ctx, event.actor === undefined ? `${faction.label.toUpperCase()} DROWNED` : `${faction.label.toUpperCase()} GOT CUT`, 540, 1690, ageSec, { font: theme.font, size: 100, color: lighten(faction.color, 0.38), outline: "#050505", maxWidth: 960 });
    ctx.restore();
  }
  drawHandle(ctx, skin, 1780);
  const winner = result.winner === null ? undefined : skin.factions[result.winner];
  if (phase === "main" && winner) drawWinner(ctx, skin, winner.label, lighten(winner.color, 0.15), 960, simSec - result.decidedSec - 0.5);
}
