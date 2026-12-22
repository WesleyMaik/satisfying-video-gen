import { clamp, createRng, easeOutCubic, progress, type SimEvent } from "@sve/core";
import { bounceInsideCircle, resolveContacts, type Body } from "@sve/sim";
import type { Skin } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { FLASK, FLASK_NECK_Y } from "../flask";

export const evolveParamsSchema = z.object({
  /** Seconds between two drops. */
  dropEverySec: z.number().positive().default(0.6),
  gravity: z.number().positive().default(1500),
  bounce: z.number().min(0).max(0.9).default(0.3),
  maxSec: z.number().positive().default(62),
});
export type EvolveParams = z.infer<typeof evolveParamsSchema>;

const STEP_SEC = 1 / 240;
export const RECORD_SEC = 1 / 60;
const RECORD_EVERY = 4;
const GROW_SEC = 0.22;
/** How long the last form fills the glass before breaking it. */
export const HOLD_SEC = 1.7;
const TAIL_SEC = HOLD_SEC + 3.6;
export const FINAL_RADIUS = 425;
const FIRST_RADIUS = 58;
const LARGEST_RADIUS = 176;

/** Whole-pixel radius of a form while it is still inside the pile. */
export const radiusOf = (tier: number, tiers: number): number =>
  tier >= tiers - 1 ? FINAL_RADIUS : Math.round(FIRST_RADIUS * (LARGEST_RADIUS / FIRST_RADIUS) ** (tier / (tiers - 2)));

/** Points for reaching a form: 25, 100, 300... growing with rarity. */
const pointsFor = (tier: number): number => Math.round((25 * 3 ** (tier - 1)) / 25) * 25;

/** One character from birth to the merge that consumes it. */
export interface Fighter {
  tier: number;
  fromSec: number;
  toSec: number;
  /** x and y at `RECORD_SEC` intervals since birth. */
  path: number[];
}

export interface EvolveResult extends SimulationResult {
  fighters: Fighter[];
  tiers: number;
  scores: Array<{ timeSec: number; total: number }>;
  /** First time each form appeared. */
  reachedSec: number[];
}

interface LiveFighter extends Fighter, Body {
  landed: boolean;
}

/** Equal forms merge on touch, in free 2D physics, until the last form appears. */
export function simulateEvolve(params: EvolveParams, seed: string, skin: Skin): EvolveResult {
  const tiers = skin.factions.length;
  const rng = createRng(seed);
  let live: LiveFighter[] = [];
  const fighters: Fighter[] = [];
  const events: SimEvent[] = [];
  const scores: EvolveResult["scores"] = [{ timeSec: 0, total: 0 }];
  const reachedSec = Array.from({ length: tiers }, (_, tier) => (tier === 0 ? 0 : Infinity));
  let total = 0;
  let nextDropSec = 0;
  let decidedSec = Infinity;

  const add = (tier: number, timeSec: number, x: number, y: number, vx: number, vy: number): void => {
    const fighter = { tier, fromSec: timeSec, toSec: Infinity, path: [], x, y, vx, vy, radius: radiusOf(0, tiers), landed: tier > 0 };
    live.push(fighter);
    fighters.push(fighter);
  };

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    const crowded = live.some((fighter) => fighter.y < 60 && fighter.vy < 60);
    if (timeSec >= decidedSec + TAIL_SEC || timeSec > params.maxSec) break;
    if (timeSec >= nextDropSec && decidedSec === Infinity && !crowded) {
      add(0, timeSec, FLASK.x + rng.range(-58, 58), -70, rng.range(-90, 90), 420);
      nextDropSec = timeSec + params.dropEverySec * rng.range(0.85, 1.15);
    }

    for (const fighter of live) {
      const target = Math.min(radiusOf(fighter.tier, tiers), decidedSec < Infinity && fighter.tier < tiers - 1 ? 40 : Infinity);
      const from = fighter.tier === 0 ? target : radiusOf(fighter.tier - 1, tiers);
      fighter.radius = from + (target - from) * easeOutCubic(progress(timeSec, fighter.fromSec, fighter.fromSec + GROW_SEC));
      fighter.vy += params.gravity * STEP_SEC;
      fighter.vx *= 0.9992;
      if (fighter.tier === tiers - 1) {
        // The final form takes the center of the glass.
        fighter.x += (FLASK.x - fighter.x) * 0.03;
        fighter.y += (FLASK.y - fighter.y) * 0.03;
        fighter.vx = 0;
        fighter.vy = 0;
        continue;
      }
      fighter.x += fighter.vx * STEP_SEC;
      fighter.y += fighter.vy * STEP_SEC;
    }

    // Several passes keep a tall pile from sinking into itself.
    let touching: Array<[number, number]> = [];
    for (let pass = 0; pass < 4; pass += 1) {
      const contacts = resolveContacts(live, FINAL_RADIUS * 2, pass === 0 ? params.bounce : 0);
      if (pass === 0) {
        touching = contacts.map(({ a, b }) => [a, b]);
        for (const { a, b, x, y, speed } of contacts) {
          const newcomer = [live[a], live[b]].find((fighter) => fighter && !fighter.landed);
          if (newcomer) newcomer.landed = true;
          if (speed > 260) events.push({ timeSec, type: "bounce", x, y, intensity: clamp(speed / 1400, 0.15, 0.7), actor: live[a]?.tier ?? 0 });
        }
      }
      for (const fighter of live) {
        const slack = FLASK.tubeHalfWidth - fighter.radius;
        const inTube = slack > 0 && fighter.y < FLASK_NECK_Y + fighter.radius && Math.abs(fighter.x - FLASK.x) <= slack + 14;
        if (inTube) {
          if (Math.abs(fighter.x - FLASK.x) > slack) {
            const side = Math.sign(fighter.x - FLASK.x);
            fighter.x = FLASK.x + side * slack;
            if (fighter.vx * side > 0) fighter.vx *= -0.5;
          }
          continue;
        }
        const impact = bounceInsideCircle(fighter, FLASK.x, FLASK.y, FLASK.radius - 6, params.bounce);
        if (impact > 260) {
          fighter.landed = true;
          events.push({ timeSec, type: "hit", x: fighter.x, y: fighter.y, intensity: clamp(impact / 1500, 0.15, 0.7), actor: fighter.tier });
        }
      }
    }

    const gone = new Set<number>();
    for (const [a, b] of touching) {
      const first = live[a];
      const second = live[b];
      if (!first || !second || first.tier !== second.tier || gone.has(a) || gone.has(b) || decidedSec !== Infinity) continue;
      // A newborn form is shown before it can merge again.
      if (timeSec - Math.max(first.fromSec, second.fromSec) < GROW_SEC) continue;
      const tier = first.tier + 1;
      const [x, y] = [(first.x + second.x) / 2, (first.y + second.y) / 2];
      gone.add(a).add(b);
      first.toSec = timeSec;
      second.toSec = timeSec;
      add(tier, timeSec, x, y, (first.vx + second.vx) / 2 + rng.range(-60, 60), -260);
      total += pointsFor(tier);
      scores.push({ timeSec, total });
      // Higher forms speak lower.
      events.push({ timeSec, type: "merge", x, y, intensity: 0.55 + (0.45 * tier) / tiers, actor: tier, value: tiers - 1 - tier });
      if (reachedSec[tier] === Infinity) {
        reachedSec[tier] = timeSec;
        if (tier > 1) events.push({ timeSec: timeSec + 0.05, type: "powerup", x, y, intensity: 0.6, actor: tier });
      }
      if (tier === tiers - 1) {
        decidedSec = timeSec;
        events.push({ timeSec: timeSec + HOLD_SEC, type: "break", x: FLASK.x, y: FLASK.y, intensity: 1 });
        events.push({ timeSec: timeSec + HOLD_SEC, type: "victory", x: FLASK.x, y: FLASK.y, intensity: 1, actor: tier });
      }
    }
    if (gone.size > 0) live = live.filter((_, index) => !gone.has(index));
    if (step % RECORD_EVERY === 0) for (const fighter of live) fighter.path.push(fighter.x, fighter.y);
  }
  events.sort((a, b) => a.timeSec - b.timeSec);
  const finished = decidedSec !== Infinity;
  return {
    durationSec: finished ? decidedSec + TAIL_SEC : params.maxSec,
    decidedSec: finished ? decidedSec : params.maxSec,
    events,
    winner: finished ? tiers - 1 : null,
    stats: { finished, decidedSec: finished ? decidedSec : null, score: total, reached: reachedSec.filter(Number.isFinite).length, dropped: fighters.filter(({ tier }) => tier === 0).length },
    fighters, tiers, scores, reachedSec,
  };
}
