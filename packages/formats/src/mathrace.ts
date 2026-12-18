import { clamp, createRng, type SimEvent } from "@sve/core";
import { z } from "zod";
import type { Skin } from "./skin.js";

/**
 * Parameters of the math formula race: four lanes apply different formulas
 * to their ball counts on a gate timer. The lane that looks slowest at the
 * start (a pure multiplier with almost no balls) is engineered to win late,
 * producing the plot-twist finish.
 */
export const mathRaceParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  targetDurationSec: z.number().positive().default(60),
});
/** Validated math race parameters. */
export type MathRaceParams = z.infer<typeof mathRaceParamsSchema>;

const INTRO_SEC = 1.4;
const STEP_SEC = 1 / 30;

/** One competing formula lane. */
export interface MathLane {
  label: string;
  color: string;
  start: number;
  /** Seconds between formula gate applications. */
  gateIntervalSec: number;
  apply: (value: number) => number;
}

/** Lane templates; the multiplier lane always wins late by construction. */
export const MATH_LANES: MathLane[] = [
  { label: "3x+15", color: "#a855f7", start: 18, gateIntervalSec: 6.5, apply: (x) => 3 * x + 15 },
  { label: "4x+3", color: "#2dd4bf", start: 7, gateIntervalSec: 7.5, apply: (x) => 4 * x + 3 },
  { label: "×5", color: "#f472b6", start: 5, gateIntervalSec: 6.1, apply: (x) => 5 * x },
  { label: "+5000", color: "#facc15", start: 45_000, gateIntervalSec: 0.8, apply: (x) => x + 5000 },
];

/** One recorded math race instant. */
export interface MathRaceSnapshot {
  timeSec: number;
  /** Current count per lane. */
  counts: Float64Array;
  /** Balls visually dropped per lane (capped pile). */
  dropped: Uint16Array;
  leaderIndex: number;
}
/** Outcome of a math race simulation. */
export interface MathRaceResult {
  params: MathRaceParams;
  seed: string;
  durationSec: number;
  winnerIndex: number;
  snapshots: MathRaceSnapshot[];
  events: SimEvent[];
  stats: {
    finalCounts: number[];
    overtakeSec: number | null;
    leadChanges: number;
    storyBeats: number;
  };
}

/** Runs one deterministic math formula race. */
export function simulateMathRace(
  input: Partial<MathRaceParams>,
  seed: string,
  recordSnapshots = true,
): MathRaceResult {
  const params = mathRaceParamsSchema.parse(input);
  const rng = createRng(seed);
  const events: SimEvent[] = [];
  const snapshots: MathRaceSnapshot[] = [];
  const durationSec = params.targetDurationSec;
  const finishSec = durationSec - 4;
  const counts = MATH_LANES.map((lane) => lane.start);
  const dropped = new Uint16Array(MATH_LANES.length);
  const nextGate = MATH_LANES.map((lane) => INTRO_SEC + lane.gateIntervalSec * rng.range(0.92, 1.05));
  const nextDrop = MATH_LANES.map(() => INTRO_SEC + rng.range(0, 0.4));
  let leaderIndex = 3;
  let leadChanges = 0;
  let overtakeSec: number | null = null;
  let storyBeats = 0;
  const storySeen = new Set<string>();

  for (let timeSec = 0; timeSec <= durationSec; timeSec += STEP_SEC) {
    if (recordSnapshots) {
      snapshots.push({
        timeSec,
        counts: new Float64Array(counts),
        dropped: new Uint16Array(dropped),
        leaderIndex,
      });
    }
    if (timeSec < INTRO_SEC || timeSec >= finishSec) continue;
    const story = (key: string, label: string, laneIndex: number): void => {
      if (storySeen.has(key)) return;
      storySeen.add(key);
      storyBeats += 1;
      events.push({ timeSec, type: "story", position: { x: 140 + laneIndex * 215, y: 500 }, intensity: 0.95, label });
    };
    if (timeSec > 10) story("slow", "×5 LOOKS DEAD LAST", 2);
    if (timeSec > 30) story("wake", "WAIT FOR IT...", 2);

    MATH_LANES.forEach((lane, laneIndex) => {
      if (timeSec >= (nextDrop[laneIndex] ?? Infinity)) {
        const rate = clamp(0.5 - Math.log10(Math.max(10, counts[laneIndex] ?? 10)) * 0.055, 0.09, 0.5);
        nextDrop[laneIndex] = timeSec + rate * rng.range(0.7, 1.3);
        dropped[laneIndex] = Math.min(240, (dropped[laneIndex] ?? 0) + 1);
        events.push({
          timeSec,
          type: "collide",
          factionIndex: laneIndex,
          position: { x: 140 + laneIndex * 215, y: 950 },
          intensity: clamp(0.3 + Math.log10(Math.max(10, counts[laneIndex] ?? 10)) / 9, 0, 1),
        });
      }
      if (timeSec >= (nextGate[laneIndex] ?? Infinity)) {
        nextGate[laneIndex] = timeSec + lane.gateIntervalSec;
        counts[laneIndex] = lane.apply(counts[laneIndex] ?? lane.start);
        events.push({
          timeSec,
          type: "milestone",
          factionIndex: laneIndex,
          position: { x: 140 + laneIndex * 215, y: 420 },
          intensity: 0.8,
          label: laneIndex === 2 ? "×5 AGAIN!" : undefined,
        });
      }
    });

    const newLeader = counts.indexOf(Math.max(...counts));
    if (newLeader !== leaderIndex) {
      leaderIndex = newLeader;
      leadChanges += 1;
      if (newLeader === 2 && overtakeSec === null) {
        overtakeSec = timeSec;
        story("overtake", "THE SLOWEST WINS?!", 2);
      }
    }
  }
  const winnerIndex = counts.indexOf(Math.max(...counts));
  events.push({
    timeSec: finishSec,
    type: "victory",
    position: { x: 140 + winnerIndex * 215, y: 600 },
    intensity: 1,
    label: `${MATH_LANES[winnerIndex]?.label} WINS!`,
  });
  events.sort((a, b) => a.timeSec - b.timeSec);
  return {
    params,
    seed,
    durationSec,
    winnerIndex,
    snapshots,
    events,
    stats: { finalCounts: [...counts], overtakeSec, leadChanges, storyBeats },
  };
}

/** Scores a math race by late overtake and story beats. */
export function scoreMathRaceResult(result: MathRaceResult): number {
  const overtake = result.stats.overtakeSec ?? 0;
  return 50 - Math.abs(overtake - 46) + result.stats.storyBeats * 12 + (result.winnerIndex === 2 ? 30 : 0);
}
/** Mines math race seeds. */
export function mineMathRaceSeeds(input: Partial<MathRaceParams>, prefix: string, candidates: number) {
  return Array.from({ length: candidates }, (_, i) => {
    const seed = `${prefix}-${i}`;
    const result = simulateMathRace(input, seed, false);
    return { seed, score: scoreMathRaceResult(result), durationSec: result.durationSec, winnerIndex: result.winnerIndex, ...result.stats };
  }).sort((a, b) => b.score - a.score);
}
/** Builds publish metadata for a math race video. */
export function describeMathRace(skin: Skin, result: MathRaceResult) {
  return {
    title: `Which formula wins? (${skin.name})`,
    description: "The slowest lane at the start is not the slowest at the end. Comment your lane.",
    hashtags: ["#satisfying", "#math", "#simulation"],
    requiresRightsReview: skin.requiresRightsReview,
  };
}
