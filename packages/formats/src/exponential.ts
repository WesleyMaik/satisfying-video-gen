import { clamp, createRng, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/** Parameters of the exponential floor race. */
export const exponentialParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated exponential parameters. */
export type ExponentialParams = z.infer<typeof exponentialParamsSchema>;
/** Number of floors in the race. */
export const EXPONENTIAL_FLOORS = 8;
const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;

/** One recorded exponential instant. */
export interface ExponentialSnapshot {
  timeSec: number;
  floor: number;
  floorProgress: number;
  redCount: number;
  orangeCount: number;
}
/** Outcome of an exponential simulation. */
export interface ExponentialResult {
  params: ExponentialParams;
  seed: string;
  durationSec: number;
  snapshots: ExponentialSnapshot[];
  events: SimEvent[];
  stats: { orangeCount: number; overtakeFloor: number; finalRed: number; storyBeats: number };
}

/** Runs one deterministic exponential floor race. */
export function simulateExponential(input: Partial<ExponentialParams>, seed: string, recordSnapshots = true): ExponentialResult {
  const params = exponentialParamsSchema.parse(input);
  const rng = createRng(seed);
  const orangeCount = rng.int(1800, 2400);
  const events: SimEvent[] = [];
  const snapshots: ExponentialSnapshot[] = [];
  const durationSec = params.targetDurationSec;
  const floorSec = (durationSec - INTRO_SEC - 3) / EXPONENTIAL_FLOORS;
  let storyBeats = 0;
  let overtakeFloor = EXPONENTIAL_FLOORS;
  for (let floor = 0; floor < EXPONENTIAL_FLOORS; floor += 1) {
    if (10 ** floor > orangeCount) { overtakeFloor = floor; break; }
  }
  let lastTick = -1;
  for (let timeSec = 0; timeSec <= durationSec; timeSec += STEP_SEC) {
    const elapsed = clamp(timeSec - INTRO_SEC, 0, floorSec * EXPONENTIAL_FLOORS);
    const floor = Math.min(EXPONENTIAL_FLOORS - 1, Math.floor(elapsed / floorSec));
    const floorProgress = clamp((elapsed - floor * floorSec) / floorSec, 0, 1);
    const redCount = Math.round(10 ** (floor + floorProgress));
    if (timeSec >= INTRO_SEC && Math.floor(timeSec * 2) !== lastTick) {
      lastTick = Math.floor(timeSec * 2);
      events.push({ timeSec, type: "collide", position: { x: 300, y: 900 - floor * 90 }, intensity: clamp(0.3 + floor * 0.09, 0, 1) });
    }
    if (recordSnapshots) snapshots.push({ timeSec, floor, floorProgress, redCount, orangeCount });
  }
  for (let floor = 0; floor < EXPONENTIAL_FLOORS; floor += 1) {
    const at = INTRO_SEC + floor * floorSec;
    events.push({ timeSec: at, type: "milestone", position: { x: 460, y: 900 - floor * 90 }, intensity: 0.75, label: `FLOOR ${floor + 1} · RED ×10` });
    const story = (label: string): void => {
      storyBeats += 1;
      events.push({ timeSec: at + 0.4, type: "story", position: { x: 460, y: 590 }, intensity: 0.95, label });
    };
    if (floor === 1) story("ORANGE IS LAUGHING");
    if (floor === overtakeFloor) story("WAIT. MATH.");
    if (floor === EXPONENTIAL_FLOORS - 1) story("10,000,000?!");
  }
  events.push({ timeSec: durationSec - 3, type: "victory", position: { x: 460, y: 300 }, intensity: 1, label: "EXPONENTIAL WINS!" });
  events.sort((a, b) => a.timeSec - b.timeSec);
  return { params, seed, durationSec, snapshots, events, stats: { orangeCount, overtakeFloor: overtakeFloor + 1, finalRed: 10_000_000, storyBeats } };
}

/** Scores an exponential run by overtake timing and story beats. */
export function scoreExponentialResult(result: ExponentialResult): number {
  return 60 - Math.abs(result.stats.overtakeFloor - 5) * 8 + result.stats.storyBeats * 12;
}
/** Mines exponential seeds. */
export function mineExponentialSeeds(input: Partial<ExponentialParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateExponential(input, seed, false);
    return { seed, score: scoreExponentialResult(result), durationSec: result.durationSec, ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for an exponential video. */
export function describeExponential(skin: Skin, result: ExponentialResult) {
  return {
    title: `1 red vs ${result.stats.orangeCount} orange (${skin.name})`,
    description: "Red multiplies by 10 every floor. Which floor does it take over?",
    hashtags: ["#satisfying", "#math", "#exponential"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
