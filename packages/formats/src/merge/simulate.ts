import { clamp, createRng, type SimEvent } from "@sve/core";
import type { Skin } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { FLASK } from "../flask";
import { PILE_RECORD_SEC, simulatePile, type PilePiece } from "../pile";

export const mergeParamsSchema = z.object({
  /** Falling speed of the queue, in pixels per second. */
  dropSpeed: z.number().positive().default(760),
  /** Distance between queued balls. */
  spacing: z.number().min(76).default(98),
  /** 0 stacks a perfect column; above it, balls drift sideways and pile up in the flask. */
  drift: z.number().min(0).max(1).default(0),
});
export type MergeParams = z.infer<typeof mergeParamsSchema>;

const RECORD_EVERY = 2;
const STEP_SEC = PILE_RECORD_SEC / RECORD_EVERY;
const GRAVITY = 5200;
const MERGE_DELAY_SEC = 0.05;
const TAIL_SEC = 3.4;
const RADII = [36, 40, 50, 66, 86, 110, 140, 176, 232, 280] as const;

/** Tier radii fitted so the full ladder still leaves room for the last drop. */
export function radiusOf(tier: number, tiers: number): number {
  return RADII[tier + (9 - tiers)] ?? RADII[0];
}

export interface MergeResult extends SimulationResult {
  drops: PilePiece[];
  tiers: number;
  /** Balls share one column, so the queue is an exact countdown. */
  stacked: boolean;
  /** Instant the ball that triggers the final chain lands. */
  triggerSec: number;
}

/** Balls with a sideways nudge fill the flask and merge wherever equals meet. */
function simulateLoose(params: MergeParams, seed: string, tiers: number): MergeResult {
  const { pieces, merges, impacts, decidedSec } = simulatePile(
    {
      tiers, radiusOf: (tier) => radiusOf(tier, tiers),
      dropEverySec: (params.spacing / params.dropSpeed) * 1.05, dropSpeed: params.dropSpeed,
      spread: { x: params.drift * 70, vx: params.drift * 260 },
      gravity: 2600, bounce: 0.22, pop: 120, maxSec: 75, tailSec: TAIL_SEC, finalTakesOver: false,
    },
    createRng(seed),
  );
  const finished = decidedSec !== Infinity;
  const events: SimEvent[] = [
    ...impacts.filter(({ against }) => against === "glass").map(({ timeSec, tier, x, y, speed }): SimEvent => ({ timeSec, type: "hit", x, y, intensity: clamp(speed / 2200, 0.15, 0.6), actor: tier })),
    ...merges.map(({ timeSec, tier, x, y }): SimEvent => ({ timeSec, type: "merge", x, y, intensity: 0.45 + 0.55 * (tier / tiers), actor: tier, value: tier })),
  ];
  const last = merges.at(-1);
  if (finished && last) events.push({ timeSec: decidedSec, type: "victory", x: last.x, y: last.y, intensity: 1, actor: tiers - 1 });
  events.sort((a, b) => a.timeSec - b.timeSec);
  const balls = pieces.filter(({ tier }) => tier === 0).length;
  return {
    durationSec: finished ? decidedSec + TAIL_SEC : 75,
    decidedSec: finished ? decidedSec : 75,
    events,
    winner: finished ? tiers - 1 : null,
    stats: { decidedSec, tiers, balls },
    drops: pieces, tiers, stacked: false,
    triggerSec: decidedSec - 0.8,
  };
}

/** Equal neighbors in a single column merge into the next tier, like a binary counter. */
export function simulateMerge(params: MergeParams, seed: string, skin: Skin): MergeResult {
  const tiers = skin.factions.length;
  if (params.drift > 0) return simulateLoose(params, seed, tiers);
  const rng = createRng(seed);
  const needed = 2 ** (tiers - 1);
  const drops: PilePiece[] = [];
  const events: SimEvent[] = [];
  /** Bottom to top. */
  const column: Array<PilePiece & { y: number; speed: number; settledSec: number }> = [];
  let spawned = 0;
  let nextSpawnSec = 0;
  let winner: number | null = null;
  let decidedSec = Infinity;

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    if (timeSec >= decidedSec + TAIL_SEC || timeSec > 90) break;
    if (spawned < needed && timeSec >= nextSpawnSec) {
      column.push({ tier: 0, fromSec: timeSec, toSec: Infinity, path: [], y: -60, speed: params.dropSpeed, settledSec: Infinity });
      spawned += 1;
      // The last ball hangs back, so the full ladder is seen before it falls.
      const pause = spawned === needed - 1 ? 1.1 : 0;
      nextSpawnSec = timeSec + (params.spacing / params.dropSpeed) * rng.range(0.92, 1.08) + pause;
    }

    let support = FLASK.floor;
    let grounded = true;
    column.forEach((ball) => {
      const rest = support - radiusOf(ball.tier, tiers);
      if (ball.settledSec !== Infinity || ball.tier > 0) ball.speed += GRAVITY * STEP_SEC;
      ball.y = Math.min(rest, ball.y + ball.speed * STEP_SEC);
      if (ball.y >= rest && !grounded) {
        // Caught up with a ball still in the air: keep falling behind it.
        ball.speed = params.dropSpeed;
      } else if (ball.y >= rest) {
        if (ball.settledSec === Infinity) {
          ball.settledSec = timeSec;
          if (ball.speed > 300) events.push({ timeSec, type: "hit", x: FLASK.x, y: rest, intensity: 0.25 + ball.tier * 0.08, actor: ball.tier });
        }
        ball.speed = 0;
      }
      grounded = ball.settledSec !== Infinity;
      support = ball.y - radiusOf(ball.tier, tiers);
    });

    // Bottom first: a pair higher up must never overtake the one it rests on.
    for (let i = 1; i < column.length; i += 1) {
      const upper = column[i];
      const lower = column[i - 1];
      if (!upper || !lower || upper.tier !== lower.tier) continue;
      const settled = Math.max(upper.settledSec, lower.settledSec);
      if (timeSec - settled < MERGE_DELAY_SEC) continue;
      const tier = lower.tier + 1;
      const y = (upper.y + lower.y) / 2;
      upper.toSec = timeSec;
      lower.toSec = timeSec;
      const merged = { tier, fromSec: timeSec, toSec: Infinity, path: [], y, speed: 0, settledSec: Infinity };
      column.splice(i - 1, 2, merged);
      drops.push(upper, lower);
      events.push({ timeSec, type: "merge", x: FLASK.x, y, intensity: 0.45 + 0.55 * (tier / tiers), actor: tier, value: tier });
      if (tier === tiers - 1) {
        winner = tier;
        decidedSec = timeSec;
        events.push({ timeSec, type: "victory", x: FLASK.x, y, intensity: 1, actor: tier });
      }
      break;
    }
    if (step % RECORD_EVERY === 0) for (const ball of column) ball.path.push(FLASK.x, ball.y);
  }
  drops.push(...column);
  // The chain starts when the last tier-0 ball merges.
  const triggerSec = events.filter((event) => event.type === "merge" && event.value === 1).at(-1)?.timeSec ?? 0;

  return {
    durationSec: decidedSec + TAIL_SEC,
    decidedSec,
    events,
    winner,
    stats: { decidedSec, tiers, balls: needed, triggerSec },
    drops,
    tiers,
    stacked: true,
    triggerSec,
  };
}
