import { createRng, type SimEvent } from "@sve/core";
import { findOverlaps, spawnAgents, stepAgents, type Arena } from "@sve/sim";
import { z } from "zod";
import type { Skin } from "./skin.js";

/**
 * Parameters of the swarm battle format: three factions in a predator-prey
 * cycle (0 beats 1, 1 beats 2, 2 beats 0) converting each other on contact
 * until one faction remains. Any skin with exactly three factions can dress
 * this format.
 */
export const swarmParamsSchema = z.object({
  skinId: z.string().default("elemental-neon"),
  agentsPerFaction: z.number().int().min(5).max(200).default(60),
  /** Speed in arena units per second. */
  speed: z.number().positive().default(150),
  /** Probability per second of conversion while predator and prey overlap. */
  conversionRatePerSec: z.number().positive().default(2.2),
  targetDurationSec: z.number().positive().default(60),
  maxDurationSec: z.number().positive().default(90),
});

/** Validated swarm parameters. */
export type SwarmParams = z.infer<typeof swarmParamsSchema>;

/** Arena size in simulation units; rendering scales it to the frame. */
export const SWARM_ARENA: Arena = { width: 920, height: 1180 };

/** Simulation timestep; rendering interpolates between snapshots. */
export const SWARM_STEP_SEC = 1 / 30;

const AGENT_RADIUS = 17;
const VICTORY_TAIL_SEC = 2.5;

/**
 * One recorded simulation instant, ready for rendering.
 */
export interface SwarmSnapshot {
  timeSec: number;
  /** Flat [x, y, factionIndex] triples, one per agent. */
  agents: Float32Array;
  counts: number[];
}

/**
 * Outcome of a swarm simulation: everything rendering, audio and metadata
 * need, derived from parameters plus seed alone.
 */
export interface SwarmResult {
  params: SwarmParams;
  seed: string;
  durationSec: number;
  winnerFactionIndex: number | null;
  snapshots: SwarmSnapshot[];
  events: SimEvent[];
  stats: {
    conversions: number;
    leadChanges: number;
    /** Seconds until the first faction was eliminated. */
    firstEliminationSec: number | null;
    finalCounts: number[];
  };
}

/**
 * Runs one deterministic swarm battle.
 *
 * @param rawParams - Unvalidated parameters; parsed against the schema.
 * @param seed - Seed that fully determines the battle.
 * @param recordSnapshots - Disable during seed mining to save memory.
 */
export function simulateSwarm(
  rawParams: Partial<SwarmParams>,
  seed: string,
  recordSnapshots = true,
): SwarmResult {
  const params = swarmParamsSchema.parse(rawParams);
  const rng = createRng(seed);
  const centers = [
    { x: SWARM_ARENA.width * 0.5, y: SWARM_ARENA.height * 0.24 },
    { x: SWARM_ARENA.width * 0.24, y: SWARM_ARENA.height * 0.76 },
    { x: SWARM_ARENA.width * 0.76, y: SWARM_ARENA.height * 0.76 },
  ];
  const agents = spawnAgents(
    [params.agentsPerFaction, params.agentsPerFaction, params.agentsPerFaction],
    centers,
    AGENT_RADIUS,
    params.speed,
    rng,
  );

  const counts = [params.agentsPerFaction, params.agentsPerFaction, params.agentsPerFaction];
  const eliminated = [false, false, false];
  const events: SimEvent[] = [];
  const snapshots: SwarmSnapshot[] = [];
  let conversions = 0;
  let leadChanges = 0;
  let leader = -1;
  let firstEliminationSec: number | null = null;
  let winner: number | null = null;
  let timeSec = 0;

  const record = (): void => {
    if (!recordSnapshots) return;
    const flat = new Float32Array(agents.length * 3);
    agents.forEach((agent, index) => {
      flat[index * 3] = agent.position.x;
      flat[index * 3 + 1] = agent.position.y;
      flat[index * 3 + 2] = agent.factionIndex;
    });
    snapshots.push({ timeSec, agents: flat, counts: [...counts] });
  };
  record();

  while (timeSec < params.maxDurationSec) {
    stepAgents(agents, SWARM_ARENA, SWARM_STEP_SEC, params.speed, 1.6, rng);
    timeSec += SWARM_STEP_SEC;

    for (const [i, j] of findOverlaps(agents, AGENT_RADIUS * 2)) {
      const a = agents[i];
      const b = agents[j];
      if (!a || !b || a.factionIndex === b.factionIndex) continue;
      const predator = (a.factionIndex + 1) % 3 === b.factionIndex ? a : b;
      const prey = predator === a ? b : a;
      if (!rng.chance(params.conversionRatePerSec * SWARM_STEP_SEC)) continue;

      const preyFactionIndex = prey.factionIndex;
      counts[preyFactionIndex] = (counts[preyFactionIndex] ?? 0) - 1;
      counts[predator.factionIndex] = (counts[predator.factionIndex] ?? 0) + 1;
      prey.factionIndex = predator.factionIndex;
      conversions += 1;
      events.push({
        timeSec,
        type: "convert",
        position: { ...prey.position },
        intensity: Math.min(1, conversions / (params.agentsPerFaction * 3)),
      });

      if (counts[preyFactionIndex] === 0 && !eliminated[preyFactionIndex]) {
        eliminated[preyFactionIndex] = true;
        firstEliminationSec ??= timeSec;
        events.push({
          timeSec,
          type: "eliminate-faction",
          targetFactionIndex: preyFactionIndex,
          intensity: 1,
        });
      }
    }

    const currentLeader = counts.indexOf(Math.max(...counts));
    if (leader !== -1 && currentLeader !== leader) leadChanges += 1;
    leader = currentLeader;

    record();

    const alive = counts.filter((count) => count > 0);
    if (alive.length === 1) {
      winner = counts.findIndex((count) => count > 0);
      break;
    }
  }

  const durationSec = timeSec + VICTORY_TAIL_SEC;
  if (winner !== null) {
    events.push({ timeSec, type: "victory", factionIndex: winner, intensity: 1 });
  }

  return {
    params,
    seed,
    durationSec,
    winnerFactionIndex: winner,
    snapshots,
    events,
    stats: { conversions, leadChanges, firstEliminationSec, finalCounts: [...counts] },
  };
}

/**
 * Scores a simulated battle for watchability: near the target duration,
 * several lead changes, a late first elimination and a decisive finish.
 * Higher is better; unfinished battles are heavily penalized.
 */
export function scoreSwarmResult(result: SwarmResult): number {
  if (result.winnerFactionIndex === null) return -1000;
  const target = result.params.targetDurationSec;
  const durationScore = -Math.abs(result.durationSec - target) * 2;
  const leadScore = Math.min(result.stats.leadChanges, 12) * 2;
  const eliminationScore = Math.min(result.stats.firstEliminationSec ?? 0, target * 0.8) * 0.4;
  return durationScore + leadScore + eliminationScore;
}

/**
 * Summary of one mined seed, without snapshots.
 */
export interface MinedSeed {
  seed: string;
  score: number;
  durationSec: number;
  winnerFactionIndex: number | null;
  leadChanges: number;
  firstEliminationSec: number | null;
  finalCounts: number[];
}

/**
 * Simulates many seeds cheaply and ranks them, so production picks a battle
 * that is already dramatic instead of hoping a single render gets lucky.
 *
 * @param params - Battle parameters shared by every candidate.
 * @param seedPrefix - Candidate seeds are `${seedPrefix}-${index}`.
 * @param candidates - How many seeds to evaluate.
 */
export function mineSwarmSeeds(
  params: Partial<SwarmParams>,
  seedPrefix: string,
  candidates: number,
): MinedSeed[] {
  const mined: MinedSeed[] = [];
  for (let index = 0; index < candidates; index += 1) {
    const seed = `${seedPrefix}-${index}`;
    const result = simulateSwarm(params, seed, false);
    mined.push({
      seed,
      score: scoreSwarmResult(result),
      durationSec: result.durationSec,
      winnerFactionIndex: result.winnerFactionIndex,
      leadChanges: result.stats.leadChanges,
      firstEliminationSec: result.stats.firstEliminationSec,
      finalCounts: result.stats.finalCounts,
    });
  }
  return mined.sort((a, b) => b.score - a.score);
}

/**
 * Builds publishable metadata for a finished battle under a given skin.
 */
export function describeSwarm(
  skin: Skin,
  result: SwarmResult,
): { title: string; description: string; hashtags: string[] } {
  const winner =
    result.winnerFactionIndex !== null
      ? skin.factions[result.winnerFactionIndex]?.label ?? "Someone"
      : "Nobody";
  return {
    title: `${skin.copy.title} ${skin.factions.map((faction) => faction.glyph).join(" vs ")}`,
    description: `${skin.copy.commentPrompt}. ${winner} takes it in ${Math.round(result.durationSec)}s.`,
    hashtags: ["#satisfying", "#simulation", "#whowins", "#shorts"],
  };
}
