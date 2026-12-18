import { clamp, createRng, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/** Parameters of the flag color-breakdown guessing format. */
export const flagParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated flag parameters. */
export type FlagParams = z.infer<typeof flagParamsSchema>;
/** Flag grid dimensions. */
export const FLAG_GRID = { cols: 30, rows: 20 };
const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;

/** Fictional flags used by the format; no real country is copied. */
export const FICTIONAL_FLAGS = [
  { name: "SOLMARA", colors: ["#ffcf3f", "#ff5a3c", "#273c8f"], pattern: "circle" },
  { name: "VERDANIA", colors: ["#22c55e", "#f8fafc", "#0ea5e9"], pattern: "stripes" },
  { name: "NOCTARA", colors: ["#111827", "#a855f7", "#f472b6"], pattern: "cross" },
  { name: "BRISA", colors: ["#38bdf8", "#fef08a", "#fb7185"], pattern: "diagonal" },
  { name: "KARUMI", colors: ["#f97316", "#7c2d12", "#fde68a"], pattern: "circle" },
] as const;

function cellColor(pattern: string, col: number, row: number): number {
  const x = col / FLAG_GRID.cols;
  const y = row / FLAG_GRID.rows;
  if (pattern === "stripes") return y < 0.38 ? 0 : y < 0.62 ? 1 : 2;
  if (pattern === "cross") return Math.abs(x - 0.42) < 0.09 || Math.abs(y - 0.5) < 0.11 ? 1 : x < 0.42 ? 0 : 2;
  if (pattern === "diagonal") return Math.abs(y - x * 0.72 - 0.12) < 0.13 ? 1 : y < x * 0.72 ? 0 : 2;
  const dx = x - 0.5;
  const dy = (y - 0.5) * 1.35;
  return dx * dx + dy * dy < 0.055 ? 1 : y < 0.52 ? 0 : 2;
}

/** One recorded flag instant. */
export interface FlagSnapshot {
  timeSec: number;
  /** Flat [x, y, colorIndex, settled] particles in arena units. */
  particles: Float32Array;
  percents: [number, number, number];
  progress: number;
}
/** Outcome of a flag simulation. */
export interface FlagResult {
  params: FlagParams;
  seed: string;
  durationSec: number;
  flagIndex: number;
  snapshots: FlagSnapshot[];
  events: SimEvent[];
  stats: { percents: [number, number, number]; storyBeats: number; particles: number };
}

/** Runs one deterministic flag reveal. */
export function simulateFlag(input: Partial<FlagParams>, seed: string, recordSnapshots = true): FlagResult {
  const params = flagParamsSchema.parse(input);
  const rng = createRng(seed);
  const flagIndex = rng.int(0, FICTIONAL_FLAGS.length - 1);
  const flag = FICTIONAL_FLAGS[flagIndex] ?? FICTIONAL_FLAGS[0];
  const cells: { col: number; row: number; color: number; order: number }[] = [];
  for (let row = 0; row < FLAG_GRID.rows; row += 1) {
    for (let col = 0; col < FLAG_GRID.cols; col += 1) {
      cells.push({ col, row, color: cellColor(flag.pattern, col, row), order: rng.next() });
    }
  }
  cells.sort((a, b) => a.order - b.order);
  const counts = [0, 0, 0];
  cells.forEach((cell) => { counts[cell.color] = (counts[cell.color] ?? 0) + 1; });
  const percents = counts.map((count) => (count / cells.length) * 100) as [number, number, number];
  const events: SimEvent[] = [];
  const snapshots: FlagSnapshot[] = [];
  const durationSec = params.targetDurationSec;
  const pourEndSec = durationSec - 7;
  let storyBeats = 0;
  const storySeen = new Set<string>();
  let lastNoteParticle = 0;

  for (let timeSec = 0; timeSec <= durationSec; timeSec += STEP_SEC) {
    const progress = clamp((timeSec - INTRO_SEC) / (pourEndSec - INTRO_SEC), 0, 1);
    const spawned = Math.floor(progress * cells.length);
    if (spawned - lastNoteParticle >= 18) {
      lastNoteParticle = spawned;
      const cell = cells[Math.max(0, spawned - 1)];
      events.push({ timeSec, type: "collide", position: { x: 150 + (cell?.color ?? 0) * 310, y: 180 }, intensity: 0.55 });
    }
    const story = (key: string, label: string): void => {
      if (storySeen.has(key)) return;
      storySeen.add(key);
      storyBeats += 1;
      events.push({ timeSec, type: "story", position: { x: 460, y: 590 }, intensity: 0.9, label });
    };
    if (progress > 0.45) story("guess", "GUESS BEFORE IT FILLS!");
    if (progress > 0.78) story("lying", "ONE COLOR IS LYING?");
    if (recordSnapshots) {
      const particles = new Float32Array(spawned * 4);
      for (let i = 0; i < spawned; i += 1) {
        const cell = cells[i];
        if (!cell) continue;
        const spawnSec = INTRO_SEC + (i / cells.length) * (pourEndSec - INTRO_SEC);
        const travel = clamp((timeSec - spawnSec) / 1.15, 0, 1);
        const eased = 1 - (1 - travel) ** 3;
        const targetX = 92 + (cell.col + 0.5) * (736 / FLAG_GRID.cols);
        const targetY = 330 + (cell.row + 0.5) * (520 / FLAG_GRID.rows);
        const tubeX = 180 + cell.color * 280;
        particles[i * 4] = tubeX + (targetX - tubeX) * eased;
        particles[i * 4 + 1] = 150 + (targetY - 150) * eased * eased;
        particles[i * 4 + 2] = cell.color;
        particles[i * 4 + 3] = travel >= 1 ? 1 : 0;
      }
      snapshots.push({ timeSec, particles, percents, progress });
    }
  }
  events.push({ timeSec: pourEndSec + 1.2, type: "victory", position: { x: 460, y: 590 }, intensity: 1, label: `IT WAS ${flag.name}!` });
  return { params, seed, durationSec, flagIndex, snapshots, events, stats: { percents, storyBeats, particles: cells.length } };
}

/** Scores a flag run by color balance and story beats. */
export function scoreFlagResult(result: FlagResult): number {
  const spread = Math.max(...result.stats.percents) - Math.min(...result.stats.percents);
  return 100 - spread + result.stats.storyBeats * 10;
}
/** Mines flag seeds. */
export function mineFlagSeeds(input: Partial<FlagParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateFlag(input, seed, false);
    return { seed, score: scoreFlagResult(result), durationSec: result.durationSec, flag: FICTIONAL_FLAGS[result.flagIndex]?.name ?? "?", ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for a flag video. */
export function describeFlag(skin: Skin, result: FlagResult) {
  return {
    title: `Guess the flag from its colors (${skin.name})`,
    description: `${result.stats.percents.map((value) => `${value.toFixed(0)}%`).join(" / ")} — comment before the reveal.`,
    hashtags: ["#satisfying", "#guess", "#flag"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
