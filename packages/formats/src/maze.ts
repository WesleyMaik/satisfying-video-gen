import { clamp, createRng, vectorLength, type SimEvent, type Vec2 } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/** Parameters of the maze hunter format. */
export const mazeParamsSchema = z.object({
  skinId: z.string().default("meme-arena"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated maze parameters. */
export type MazeParams = z.infer<typeof mazeParamsSchema>;
/** Maze dimensions in cells. */
export const MAZE_GRID = { cols: 15, rows: 19 };
const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;
const CELL = 920 / MAZE_GRID.cols;

interface MazeAgent {
  index: number;
  position: Vec2;
  path: Vec2[];
  alive: boolean;
  repathAt: number;
}

/** One recorded maze instant. */
export interface MazeSnapshot {
  timeSec: number;
  /** Flat [x, y, alive] triples for runners, then hunter [x, y]. */
  agents: Float32Array;
  waterY: number;
  alive: number;
}
/** Outcome of a maze simulation. */
export interface MazeResult {
  params: MazeParams;
  seed: string;
  durationSec: number;
  /** Wall bitmask per cell: 1 top, 2 right, 4 bottom, 8 left. */
  walls: Uint8Array;
  snapshots: MazeSnapshot[];
  events: SimEvent[];
  stats: { eliminations: number; firstEliminationSec: number | null; survivors: number; storyBeats: number };
}

function generateMaze(rng: ReturnType<typeof createRng>): Uint8Array {
  const { cols, rows } = MAZE_GRID;
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [0];
  visited[0] = 1;
  const directions = [
    { dx: 0, dy: -1, wall: 1, opposite: 4 },
    { dx: 1, dy: 0, wall: 2, opposite: 8 },
    { dx: 0, dy: 1, wall: 4, opposite: 1 },
    { dx: -1, dy: 0, wall: 8, opposite: 2 },
  ];
  while (stack.length > 0) {
    const current = stack[stack.length - 1] ?? 0;
    const x = current % cols;
    const y = Math.floor(current / cols);
    const options = directions.filter((direction) => {
      const nx = x + direction.dx;
      const ny = y + direction.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny * cols + nx];
    });
    if (options.length === 0) { stack.pop(); continue; }
    const direction = options[rng.int(0, options.length - 1)] ?? directions[0];
    if (!direction) break;
    const next = (y + direction.dy) * cols + x + direction.dx;
    walls[current] = (walls[current] ?? 15) & ~direction.wall;
    walls[next] = (walls[next] ?? 15) & ~direction.opposite;
    visited[next] = 1;
    stack.push(next);
  }
  // Knock out extra walls so runners have escape loops, not only dead ends.
  for (let i = 0; i < 42; i += 1) {
    const x = rng.int(0, cols - 2);
    const y = rng.int(0, rows - 1);
    const cell = y * cols + x;
    walls[cell] = (walls[cell] ?? 15) & ~2;
    walls[cell + 1] = (walls[cell + 1] ?? 15) & ~8;
  }
  return walls;
}

function cellOf(position: Vec2): number {
  const x = clamp(Math.floor(position.x / CELL), 0, MAZE_GRID.cols - 1);
  const y = clamp(Math.floor(position.y / (1180 / MAZE_GRID.rows)), 0, MAZE_GRID.rows - 1);
  return y * MAZE_GRID.cols + x;
}
function cellCenter(cell: number): Vec2 {
  return {
    x: ((cell % MAZE_GRID.cols) + 0.5) * CELL,
    y: (Math.floor(cell / MAZE_GRID.cols) + 0.5) * (1180 / MAZE_GRID.rows),
  };
}
function findPath(walls: Uint8Array, from: number, to: number): Vec2[] {
  if (from === to) return [cellCenter(to)];
  const previous = new Int32Array(MAZE_GRID.cols * MAZE_GRID.rows).fill(-2);
  previous[from] = -1;
  const queue = [from];
  const directions = [
    { dx: 0, dy: -1, wall: 1 },
    { dx: 1, dy: 0, wall: 2 },
    { dx: 0, dy: 1, wall: 4 },
    { dx: -1, dy: 0, wall: 8 },
  ];
  while (queue.length > 0) {
    const current = queue.shift() ?? 0;
    if (current === to) break;
    const x = current % MAZE_GRID.cols;
    const y = Math.floor(current / MAZE_GRID.cols);
    for (const direction of directions) {
      if ((walls[current] ?? 15) & direction.wall) continue;
      const nx = x + direction.dx;
      const ny = y + direction.dy;
      if (nx < 0 || ny < 0 || nx >= MAZE_GRID.cols || ny >= MAZE_GRID.rows) continue;
      const next = ny * MAZE_GRID.cols + nx;
      if (previous[next] !== -2) continue;
      previous[next] = current;
      queue.push(next);
    }
  }
  if (previous[to] === -2) return [];
  const cells: number[] = [];
  let current = to;
  while (current >= 0) {
    cells.push(current);
    current = previous[current] ?? -1;
  }
  return cells.reverse().slice(1).map(cellCenter);
}
function moveAlong(agent: MazeAgent, speed: number, dt: number): void {
  let remaining = speed * dt;
  while (remaining > 0 && agent.path.length > 0) {
    const target = agent.path[0];
    if (!target) break;
    const dx = target.x - agent.position.x;
    const dy = target.y - agent.position.y;
    const distance = vectorLength(dx, dy);
    if (distance <= remaining) {
      agent.position = { ...target };
      agent.path.shift();
      remaining -= distance;
    } else {
      agent.position.x += (dx / distance) * remaining;
      agent.position.y += (dy / distance) * remaining;
      remaining = 0;
    }
  }
}

/** Runs one deterministic maze hunter chase. */
export function simulateMaze(input: Partial<MazeParams>, seed: string, recordSnapshots = true): MazeResult {
  const params = mazeParamsSchema.parse(input);
  const rng = createRng(seed);
  const walls = generateMaze(rng);
  const events: SimEvent[] = [];
  const snapshots: MazeSnapshot[] = [];
  const runners: MazeAgent[] = Array.from({ length: 12 }, (_, index) => {
    const cell = rng.int(0, MAZE_GRID.cols * 8);
    return { index, position: cellCenter(cell), path: [], alive: true, repathAt: 0 };
  });
  const hunter: MazeAgent = { index: 99, position: cellCenter(MAZE_GRID.cols * MAZE_GRID.rows - 1), path: [], alive: true, repathAt: 0 };
  let eliminations = 0;
  let firstEliminationSec: number | null = null;
  let storyBeats = 0;
  let finishedAtSec: number | null = null;
  const storySeen = new Set<string>();
  const maxDurationSec = params.targetDurationSec;

  for (let timeSec = 0; timeSec <= maxDurationSec; timeSec += STEP_SEC) {
    const aliveRunners = runners.filter((runner) => runner.alive);
    const waterY = 1180 - clamp((timeSec - 18) / 42, 0, 0.72) * 1180;
    if (recordSnapshots) {
      const flat = new Float32Array(runners.length * 3 + 2);
      runners.forEach((runner, i) => {
        flat[i * 3] = runner.position.x;
        flat[i * 3 + 1] = runner.position.y;
        flat[i * 3 + 2] = runner.alive ? 1 : 0;
      });
      flat[runners.length * 3] = hunter.position.x;
      flat[runners.length * 3 + 1] = hunter.position.y;
      snapshots.push({ timeSec, agents: flat, waterY, alive: aliveRunners.length });
    }
    if (finishedAtSec !== null && timeSec >= finishedAtSec + 2.5) break;
    if (timeSec < INTRO_SEC || finishedAtSec !== null) continue;

    const story = (key: string, label: string, position: Vec2): void => {
      if (storySeen.has(key)) return;
      storySeen.add(key);
      storyBeats += 1;
      events.push({ timeSec, type: "story", position, intensity: 0.95, label });
    };
    if (timeSec > 18) story("water", "THE WATER IS RISING!", { x: 460, y: waterY });
    if (aliveRunners.length === 3) story("three", "ONLY 3 LEFT?!", { x: 460, y: 300 });
    if (aliveRunners.length === 1) story("last", "LAST ONE STANDING!", { x: 460, y: 300 });

    for (const runner of aliveRunners) {
      if (timeSec >= runner.repathAt || runner.path.length === 0) {
        runner.repathAt = timeSec + 0.7;
        let bestCell = cellOf(runner.position);
        let bestScore = -Infinity;
        for (let sample = 0; sample < 26; sample += 1) {
          const cell = rng.int(0, MAZE_GRID.cols * MAZE_GRID.rows - 1);
          const center = cellCenter(cell);
          if (center.y > waterY - 30) continue;
          const hunterDistance = vectorLength(center.x - hunter.position.x, center.y - hunter.position.y);
          const travel = vectorLength(center.x - runner.position.x, center.y - runner.position.y);
          const score = hunterDistance - travel * 0.35 + rng.range(0, 90);
          if (score > bestScore) { bestScore = score; bestCell = cell; }
        }
        runner.path = findPath(walls, cellOf(runner.position), bestCell);
      }
      moveAlong(runner, 190, STEP_SEC);
      if (runner.position.y > waterY + 8) {
        runner.alive = false;
        eliminations += 1;
        firstEliminationSec ??= timeSec;
        events.push({ timeSec, type: "eliminate-faction", factionIndex: runner.index, position: { ...runner.position }, intensity: 0.9, label: "SWALLOWED BY WATER!" });
      }
    }
    const targets = runners.filter((runner) => runner.alive);
    if (targets.length > 0) {
      if (timeSec >= hunter.repathAt || hunter.path.length === 0) {
        hunter.repathAt = timeSec + 0.85;
        const nearest = targets.reduce((best, runner) =>
          vectorLength(runner.position.x - hunter.position.x, runner.position.y - hunter.position.y) <
          vectorLength(best.position.x - hunter.position.x, best.position.y - hunter.position.y) ? runner : best,
        );
        hunter.path = findPath(walls, cellOf(hunter.position), cellOf(nearest.position));
      }
      moveAlong(hunter, 160 + timeSec * 0.62, STEP_SEC);
      for (const runner of targets) {
        if (vectorLength(runner.position.x - hunter.position.x, runner.position.y - hunter.position.y) < 34) {
          runner.alive = false;
          eliminations += 1;
          firstEliminationSec ??= timeSec;
          events.push({ timeSec, type: "eliminate-faction", factionIndex: runner.index, position: { ...runner.position }, intensity: 1, label: `${targets.length - 1} LEFT!` });
        }
      }
    }
    if (runners.filter((runner) => runner.alive).length <= 1) {
      finishedAtSec = timeSec;
      events.push({ timeSec, type: "victory", position: { ...hunter.position }, intensity: 1, label: "LAST ALIVE WINS!" });
    }
  }
  const durationSec = finishedAtSec !== null ? finishedAtSec + 2.5 : maxDurationSec;
  if (finishedAtSec === null) {
    events.push({ timeSec: durationSec - 2.5, type: "victory", position: { x: 460, y: 300 }, intensity: 1, label: "THEY SURVIVED THE MAZE!" });
  }
  return {
    params, seed, durationSec, walls, snapshots, events,
    stats: { eliminations, firstEliminationSec, survivors: runners.filter((runner) => runner.alive).length, storyBeats },
  };
}

/** Scores a maze run by duration, eliminations and story beats. */
export function scoreMazeResult(result: MazeResult): number {
  return 60 - Math.abs(result.durationSec - 60) + result.stats.eliminations * 5 + result.stats.storyBeats * 10;
}
/** Mines maze seeds. */
export function mineMazeSeeds(input: Partial<MazeParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateMaze(input, seed, false);
    return { seed, score: scoreMazeResult(result), durationSec: result.durationSec, ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for a maze video. */
export function describeMaze(skin: Skin, result: MazeResult) {
  return {
    title: `Maze hunter: last alive wins (${skin.name})`,
    description: "The hunter is coming and the water is rising. Who survives?",
    hashtags: ["#satisfying", "#maze", "#lastalive"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
