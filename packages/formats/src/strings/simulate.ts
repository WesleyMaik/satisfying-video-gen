import { createRng, deterministicSinCos, vectorLength, type SimEvent } from "@sve/core";
import { bounceInsideCircle, Recording, resolveContacts, setSpeed, type Body } from "@sve/sim";
import type { Skin } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "../contract";

export const stringsParamsSchema = z.object({
  stringsPerBounce: z.number().int().min(1).max(20).default(11).meta({ title: "Strings per bounce" }),
  speed: z.number().positive().default(520).meta({ title: "Ball speed" }),
  suddenDeathSec: z.number().positive().default(26).meta({ title: "Sudden death (seconds)", description: "After this, bounces give no more strings, so the match must end." }),
  maxSec: z.number().positive().default(60).meta({ title: "Time limit (seconds)" }),
});
export type StringsParams = z.infer<typeof stringsParamsSchema>;

export const ARENA = { x: 540, y: 980, radius: 442 };
export const ORB_RADIUS = 60;
const STEP_SEC = 1 / 120;
const TAIL_SEC = 2.8;
const MAX_STRINGS = 110;

/** A string from the wall to its owner, alive during `[fromSec, toSec)`. */
export interface StringLine {
  owner: number;
  x: number;
  y: number;
  fromSec: number;
  toSec: number;
}

export interface StringsResult extends SimulationResult {
  /** x and y per orb. */
  orbs: Recording;
  counts: Recording;
  strings: StringLine[];
  /** Elimination time per orb; Infinity for the winner. */
  outSec: number[];
}

function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return vectorLength(px - ax - dx * t, py - ay - dy * t);
}

/** Orbs gain strings on every wall bounce and cut the strings they cross. */
export function simulateStrings(params: StringsParams, seed: string, skin: Skin): StringsResult {
  const rng = createRng(seed);
  const total = skin.factions.length;
  const phase = rng.range(0, Math.PI * 2);
  const orbs: Body[] = skin.factions.map((_, index) => {
    const place = deterministicSinCos(phase + (index / total) * Math.PI * 2);
    const heading = deterministicSinCos(rng.range(0, Math.PI * 2));
    return {
      x: ARENA.x + place.cos * 270,
      y: ARENA.y + place.sin * 270,
      vx: heading.cos * params.speed,
      vy: heading.sin * params.speed,
      radius: ORB_RADIUS,
    };
  });
  const orbRecording = new Recording(STEP_SEC);
  const countRecording = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const strings: StringLine[] = [];
  const active: StringLine[][] = orbs.map(() => []);
  const outSec = orbs.map(() => Infinity);
  let winner: number | null = null;
  let decidedSec = params.maxSec;
  let lowestOfWinner = Infinity;
  const lowest = orbs.map(() => Infinity);

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    orbRecording.push(orbs.flatMap((orb) => [orb.x, orb.y]));
    countRecording.push(active.map((lines) => lines.length));
    if (winner !== null ? timeSec >= decidedSec + TAIL_SEC : timeSec >= params.maxSec) break;

    const living = orbs.map((_, index) => index).filter((index) => outSec[index] === Infinity);
    const bodies = living.flatMap((index) => orbs[index] ?? []);
    for (const orb of bodies) {
      orb.x += orb.vx * STEP_SEC;
      orb.y += orb.vy * STEP_SEC;
    }
    for (const contact of resolveContacts(bodies, ORB_RADIUS * 2, 1)) {
      events.push({ timeSec, type: "hit", x: contact.x, y: contact.y, intensity: Math.min(1, contact.speed / 900) });
    }
    for (const index of living) {
      const orb = orbs[index];
      const lines = active[index];
      if (!orb || !lines) continue;
      const impact = bounceInsideCircle(orb, ARENA.x, ARENA.y, ARENA.radius, 1);
      if (impact > 0) {
        const turn = deterministicSinCos(rng.range(-0.22, 0.22));
        [orb.vx, orb.vy] = [orb.vx * turn.cos - orb.vy * turn.sin, orb.vx * turn.sin + orb.vy * turn.cos];
        const nx = (orb.x - ARENA.x) / (ARENA.radius - ORB_RADIUS);
        const ny = (orb.y - ARENA.y) / (ARENA.radius - ORB_RADIUS);
        const gain = timeSec < params.suddenDeathSec ? Math.min(params.stringsPerBounce, MAX_STRINGS - lines.length) : 0;
        for (let i = 0; i < gain; i += 1) {
          const spread = deterministicSinCos(rng.range(-0.24, 0.24));
          const line = {
            owner: index,
            x: ARENA.x + (nx * spread.cos - ny * spread.sin) * ARENA.radius,
            y: ARENA.y + (nx * spread.sin + ny * spread.cos) * ARENA.radius,
            fromSec: timeSec,
            toSec: Infinity,
          };
          lines.push(line);
          strings.push(line);
        }
        events.push({
          timeSec, type: "bounce", x: ARENA.x + nx * ARENA.radius, y: ARENA.y + ny * ARENA.radius,
          intensity: Math.min(1, impact / params.speed), actor: index, value: gain,
        });
      }
      setSpeed(orb, params.speed);
    }

    if (winner !== null) continue;
    for (const index of living) {
      const owner = orbs[index];
      const lines = active[index];
      if (!owner || !lines) continue;
      for (const other of living) {
        const cutter = orbs[other];
        if (other === index || !cutter || outSec[index] !== Infinity || outSec[other] !== Infinity) continue;
        const kept = lines.filter(
          (line) => distanceToSegment(cutter.x, cutter.y, line.x, line.y, owner.x, owner.y) > ORB_RADIUS * 0.4,
        );
        if (kept.length === lines.length) continue;
        for (const line of lines) if (!kept.includes(line)) line.toSec = timeSec;
        events.push({
          timeSec, type: "cut", x: cutter.x, y: cutter.y,
          intensity: Math.min(1, 0.35 + (lines.length - kept.length) / 30), actor: other, target: index, value: lines.length - kept.length,
        });
        lines.splice(0, lines.length, ...kept);
        lowest[index] = Math.min(lowest[index] ?? Infinity, kept.length || Infinity);
        if (kept.length > 0) continue;
        outSec[index] = timeSec;
        events.push({ timeSec, type: "eliminate", x: owner.x, y: owner.y, intensity: 1, target: index, actor: other });
        const alive = outSec.flatMap((out, i) => (out === Infinity ? [i] : []));
        if (alive.length === 1) {
          winner = alive[0] ?? null;
          decidedSec = timeSec;
          lowestOfWinner = lowest[winner ?? 0] ?? Infinity;
          events.push({ timeSec, type: "victory", intensity: 1, ...(winner !== null && { actor: winner }) });
        }
      }
    }
  }

  return {
    durationSec: (orbRecording.length - 1) * STEP_SEC,
    decidedSec,
    events,
    winner,
    stats: { decidedSec, winner: winner === null ? null : (skin.factions[winner]?.label ?? null), lowestOfWinner: Number.isFinite(lowestOfWinner) ? lowestOfWinner : null },
    orbs: orbRecording,
    counts: countRecording,
    strings,
    outSec,
  };
}
