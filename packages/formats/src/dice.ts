import { clamp, createRng, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/** Parameters of the odd-one-out dice puzzle. */
export const diceParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated dice parameters. */
export type DiceParams = z.infer<typeof diceParamsSchema>;
/** Dice grid dimensions. */
export const DICE_GRID = { cols: 8, rows: 10 };
const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;
const ROUNDS = 3;

/** One recorded dice instant. */
export interface DiceSnapshot {
  timeSec: number;
  values: Uint8Array;
  round: number;
  targetIndex: number;
  targetValue: number;
  phase: "guess" | "reveal";
  secondsLeft: number;
}
/** Outcome of a dice simulation. */
export interface DiceResult {
  params: DiceParams;
  seed: string;
  durationSec: number;
  snapshots: DiceSnapshot[];
  events: SimEvent[];
  stats: { rounds: number; coordinates: string[]; storyBeats: number };
}

function coordinate(index: number): string {
  return `${String.fromCharCode(65 + (index % DICE_GRID.cols))}${Math.floor(index / DICE_GRID.cols) + 1}`;
}

/** Runs one deterministic odd-one-out dice puzzle. */
export function simulateDice(input: Partial<DiceParams>, seed: string, recordSnapshots = true): DiceResult {
  const params = diceParamsSchema.parse(input);
  const rng = createRng(seed);
  const events: SimEvent[] = [];
  const snapshots: DiceSnapshot[] = [];
  const durationSec = params.targetDurationSec;
  const roundSec = (durationSec - INTRO_SEC - 2.5) / ROUNDS;
  const rounds = Array.from({ length: ROUNDS }, () => ({
    targetIndex: rng.int(0, DICE_GRID.cols * DICE_GRID.rows - 1),
    baseValues: Array.from({ length: DICE_GRID.cols * DICE_GRID.rows }, () => rng.int(1, 6)),
  }));
  let storyBeats = 0;
  let lastTickSec = -1;

  for (let timeSec = 0; timeSec <= durationSec; timeSec += STEP_SEC) {
    const elapsed = Math.max(0, timeSec - INTRO_SEC);
    const round = Math.min(ROUNDS - 1, Math.floor(elapsed / roundSec));
    const roundElapsed = elapsed - round * roundSec;
    const revealAt = roundSec - 3.2;
    const phase = roundElapsed >= revealAt ? "reveal" : "guess";
    const countdown = clamp(6 - Math.floor(roundElapsed / (revealAt / 6)), 1, 6);
    const current = rounds[round] ?? rounds[0];
    const rollIndex = Math.floor(roundElapsed / 1.6);
    const values = new Uint8Array(
      (current?.baseValues ?? []).map((value, index) =>
        1 + ((value + rollIndex * (index + 3) + round * 7) % 6),
      ),
    );
    if (current) values[current.targetIndex] = phase === "reveal" ? 1 : countdown;
    if (timeSec >= INTRO_SEC && Math.floor(timeSec) !== lastTickSec && phase === "guess") {
      lastTickSec = Math.floor(timeSec);
      events.push({ timeSec, type: "collide", position: { x: 460, y: 180 }, intensity: 0.45 });
    }
    if (recordSnapshots) {
      snapshots.push({ timeSec, values, round, targetIndex: current?.targetIndex ?? 0, targetValue: countdown, phase, secondsLeft: Math.max(0, revealAt - roundElapsed) });
    }
  }
  rounds.forEach((roundData, round) => {
    const start = INTRO_SEC + round * roundSec;
    events.push({ timeSec: start, type: "milestone", position: { x: 460, y: 180 }, intensity: 0.8, label: `ROUND ${round + 1} · FIND THE COUNTDOWN` });
    if (round === 1) {
      storyBeats += 1;
      events.push({ timeSec: start + 2, type: "story", position: { x: 460, y: 590 }, intensity: 0.9, label: "IT MOVED?!" });
    }
    events.push({ timeSec: start + roundSec - 3.2, type: "story", position: { x: 460, y: 590 }, intensity: 0.95, label: `IT WAS ${coordinate(roundData.targetIndex)}!` });
    storyBeats += 1;
  });
  events.push({ timeSec: durationSec - 2.5, type: "victory", position: { x: 460, y: 590 }, intensity: 1, label: "DID YOU FIND ALL 3?" });
  events.sort((a, b) => a.timeSec - b.timeSec);
  return { params, seed, durationSec, snapshots, events, stats: { rounds: ROUNDS, coordinates: rounds.map((round) => coordinate(round.targetIndex)), storyBeats } };
}

/** Scores a dice run by target spread and story beats. */
export function scoreDiceResult(result: DiceResult): number {
  return 50 + result.stats.storyBeats * 10 + new Set(result.stats.coordinates).size * 8;
}
/** Mines dice seeds. */
export function mineDiceSeeds(input: Partial<DiceParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateDice(input, seed, false);
    return { seed, score: scoreDiceResult(result), durationSec: result.durationSec, ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for a dice video. */
export function describeDice(skin: Skin, result: DiceResult) {
  return {
    title: `Find the countdown die (${skin.name})`,
    description: "One die counts down. Comment its coordinate before the reveal.",
    hashtags: ["#satisfying", "#puzzle", "#dice"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
