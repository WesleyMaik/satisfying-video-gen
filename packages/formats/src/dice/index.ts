import { createRng, deterministicSinCos, easeOutBack, easeOutCubic, envelope, progress, type SimEvent } from "@sve/core";
import { darken, drawText, roundedRect, withAlpha, type Ctx } from "@sve/render";
import { z } from "zod";
import { fixed } from "../beats";
import { defineFormat, type Scene, type SimulationResult } from "../contract";
import { drawHandle, drawTitle } from "../overlays";

const paramsSchema = z.object({
  columns: z.number().int().min(3).max(8).default(6).meta({ title: "Columns", description: "Fewer dice make the puzzle easier." }),
  rows: z.number().int().min(3).max(10).default(6).meta({ title: "Rows" }),
  rollSec: z.number().positive().default(0.95).meta({ title: "Seconds between rolls" }),
  rolls: z.number().int().min(18).max(70).default(38).meta({ title: "Number of rolls" }),
  reveal: z.boolean().default(false).meta({ title: "Show the answer at the end", description: "Hiding it earns comments, like the reference." }),
});
type DiceParams = z.infer<typeof paramsSchema>;

/** Off-center on purpose: the app's buttons cover the right edge. */
const AREA = { left: 102, top: 641, width: 792, height: 990 };

interface Grid {
  columns: number;
  rows: number;
  /** Center of the first die. */
  x: number;
  y: number;
  gap: number;
}

/** Largest square cells that fit the area; a small board means big dice. */
function layGrid(columns: number, rows: number): Grid {
  const gap = Math.min(AREA.width / columns, AREA.height / rows, 170);
  return {
    columns, rows, gap,
    x: AREA.left + (AREA.width - gap * (columns - 1)) / 2,
    y: AREA.top + (AREA.height - gap * (rows - 1)) / 2,
  };
}

const FLIP_SEC = 0.32;
const REVEAL_SEC = 3;

interface DiceResult extends SimulationResult {
  grid: Grid;
  /** Face per roll and die. */
  faces: number[][];
  target: number;
  rollSec: number;
  revealSec: number;
}

const letter = (column: number): string => String.fromCharCode(65 + column);
const nameOf = ({ columns }: Grid, die: number): string => `${letter(die % columns)}${Math.floor(die / columns) + 1}`;
const centerOf = ({ columns, x, y, gap }: Grid, die: number) => ({ x: x + (die % columns) * gap, y: y + Math.floor(die / columns) * gap });
const nextDown = (face: number): number => (face === 1 ? 6 : face - 1);

function simulateDice(params: DiceParams, seed: string): DiceResult {
  const rng = createRng(seed);
  const grid = layGrid(params.columns, params.rows);
  const total = params.columns * params.rows;
  const target = rng.int(0, total - 1);
  const faces: number[][] = [Array.from({ length: total }, () => rng.int(1, 6))];
  const streaks = Array.from({ length: total }, () => 0);
  for (let roll = 1; roll < params.rolls; roll += 1) {
    const previous = faces[roll - 1] ?? [];
    faces.push(
      previous.map((face, die) => {
        if (die === target) return nextDown(face);
        let next = rng.int(1, 6);
        // Decoys may count down twice in a row, never long enough to be a second answer.
        while (next === face || (next === nextDown(face) && (streaks[die] ?? 0) >= 2)) next = rng.int(1, 6);
        streaks[die] = next === nextDown(face) ? (streaks[die] ?? 0) + 1 : 0;
        return next;
      }),
    );
  }
  const revealSec = params.rolls * params.rollSec;
  const events: SimEvent[] = faces.slice(1).flatMap((_, index) => {
    const timeSec = (index + 1) * params.rollSec;
    return [0, 0.035, 0.08].map((delay, i): SimEvent => ({ timeSec: timeSec + delay, type: "tick", x: 200 + i * 340, intensity: 0.9 - i * 0.2, actor: i }));
  });
  if (params.reveal) events.push({ timeSec: revealSec, type: "reveal", ...centerOf(grid, target), intensity: 1 });
  return {
    durationSec: revealSec + (params.reveal ? REVEAL_SEC : 0),
    decidedSec: revealSec,
    events,
    winner: null,
    stats: { answer: nameOf(grid, target) },
    grid, faces, target, rollSec: params.rollSec, revealSec,
  };
}

const PIPS: Record<number, ReadonlyArray<readonly [number, number]>> = {
  1: [[0, 0]],
  2: [[1, -1], [-1, 1]],
  3: [[1, -1], [0, 0], [-1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

function drawDie(ctx: Ctx, x: number, y: number, size: number, face: number, squash: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, Math.max(0.04, Math.abs(squash)));
  roundedRect(ctx, -size / 2, -size / 2, size, size, size * 0.2);
  ctx.fillStyle = "#fbfbff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#c5c8dc";
  ctx.stroke();
  ctx.fillStyle = face === 1 ? "#e11d2e" : "#23253a";
  for (const [px, py] of PIPS[face] ?? []) {
    ctx.beginPath();
    ctx.arc(px * size * 0.25, py * size * 0.25, size * (face === 1 ? 0.13 : 0.085), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWorld({ ctx, result, skin, simSec }: Scene<DiceResult>): void {
  const { theme } = skin;
  const { grid } = result;
  const cell = grid.gap * 0.91;
  const roll = Math.min(result.faces.length - 1, Math.floor(simSec / result.rollSec));
  const age = simSec - roll * result.rollSec;
  const revealed = simSec >= result.revealSec && result.durationSec > result.revealSec;
  for (let column = 0; column < grid.columns; column += 1) {
    drawText(ctx, letter(column), grid.x + column * grid.gap, grid.y - grid.gap / 2 - 27, { font: theme.font, size: 34, color: withAlpha(theme.text, 0.85) });
  }
  for (let row = 0; row < grid.rows; row += 1) {
    drawText(ctx, String(row + 1), grid.x - grid.gap / 2 - 33, grid.y + row * grid.gap, { font: theme.font, size: 34, color: withAlpha(theme.text, 0.85) });
  }
  const total = grid.columns * grid.rows;
  for (let die = 0; die < total; die += 1) {
    const { x, y } = centerOf(grid, die);
    // The roll ripples diagonally, so the board reads as one wave.
    const delay = ((die % grid.columns) + Math.floor(die / grid.columns)) * 0.007;
    const t = roll === 0 ? 1 : progress(age, delay, delay + FLIP_SEC);
    const face = (t < 0.5 ? result.faces[roll - 1] : result.faces[roll])?.[die] ?? 1;
    ctx.save();
    if (revealed && die !== result.target) ctx.globalAlpha = 1 - 0.8 * progress(simSec, result.revealSec, result.revealSec + 0.4);
    roundedRect(ctx, x - cell / 2, y - cell / 2, cell, cell, cell * 0.18);
    ctx.fillStyle = theme.arena;
    ctx.fill();
    ctx.strokeStyle = darken(theme.arena, 0.3);
    ctx.lineWidth = 3;
    ctx.stroke();
    const lift = Math.sin(t * Math.PI);
    drawDie(ctx, x, y - lift * 10, grid.gap * 0.65 * (1 + lift * 0.16), face, deterministicSinCos(easeOutCubic(t) * Math.PI).cos);
    ctx.restore();
  }
  if (revealed) {
    const { x, y } = centerOf(grid, result.target);
    const pop = easeOutBack(progress(simSec, result.revealSec + 0.2, result.revealSec + 0.6));
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(x, y, grid.gap * 0.65 * pop, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawHud({ ctx, result, skin, simSec }: Scene<DiceResult>): void {
  drawTitle(ctx, skin, { titleY: 372, titleSize: 70, subtitleY: 460, subtitleSize: 40 });
  const { theme } = skin;
  roundedRect(ctx, AREA.left, 545, AREA.width, 10, 5);
  ctx.fillStyle = withAlpha(theme.text, 0.12);
  ctx.fill();
  roundedRect(ctx, AREA.left, 545, AREA.width * (1 - progress(simSec, 0, result.revealSec)), 10, 5);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  drawHandle(ctx, skin, 1690);

  const { grid } = result;
  const row = Math.floor(result.target / grid.columns);
  const column = result.target % grid.columns;
  const [middleColumn, middleRow] = [Math.ceil(grid.columns / 2), Math.ceil(grid.rows / 2)];
  const hints = [
    { atSec: result.revealSec * 0.42, text: `HINT: columns *${column < middleColumn ? `A to ${letter(middleColumn - 1)}` : `${letter(middleColumn)} to ${letter(grid.columns - 1)}`}*` },
    { atSec: result.revealSec * 0.72, text: `HINT: rows *${row < middleRow ? `1 to ${middleRow}` : `${middleRow + 1} to ${grid.rows}`}*` },
  ];
  for (const hint of hints) {
    const alpha = envelope(simSec, hint.atSec, hint.atSec + 3.2, 0.25, 0.4);
    if (alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha *= alpha;
    drawText(ctx, hint.text, 540, 1762, { font: theme.font, size: 58, color: theme.text, accent: theme.accent, outline: "#0c0c22", maxWidth: 940 });
    ctx.restore();
  }
}

/** Observation puzzle: one die of the board secretly counts down. */
export const dice = defineFormat<DiceParams, DiceResult>({
  id: "dice",
  name: "Counting-down die",
  summary: "One die counts down among many. Can viewers find it?",
  references: ["DgdD_CXBCUj"],
  factions: { min: 1, max: 1 },
  uses: {
    theme: ["background", "arena", "accent", "text", "font", "backdrop"],
    copy: ["title", "subtitle", "handle"],
  },
  paramsSchema,
  stage: { x: 0, y: 560, width: 1080, height: 1160 },
  simulate: simulateDice,
  score: () => 0,
  direct: (result) => ({
    beats: result.durationSec > result.revealSec
      ? [{ fromSec: result.revealSec, toSec: result.durationSec, zoom: 1.6, focus: fixed(centerOf(result.grid, result.target).x, centerOf(result.grid, result.target).y), caption: { text: `IT WAS *${nameOf(result.grid, result.target)}*` } }]
      : [],
  }),
  drawWorld,
  drawHud,
  describe: (result) => ({
    title: "Which die is counting down?",
    description: `One of these ${result.grid.columns * result.grid.rows} dice only ever counts down. Comment the spot, like C4.`,
    hashtags: ["#puzzle", "#brainteaser", "#dice", "#shorts"],
  }),
});
