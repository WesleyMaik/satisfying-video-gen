import { createRng, vectorLength, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import type { Skin } from "@sve/skins";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { choice } from "../fields";
import { loadCourse, type Course } from "./map";

export const mazeParamsSchema = z.object({
  course: choice([{ value: "rooms", label: "Rooms" }, { value: "switchback", label: "Zigzag" }]).default("rooms").meta({ title: "Course" }),
  speed: z.number().positive().default(330).meta({ title: "Racer speed" }),
  floodSec: z.number().positive().default(33).meta({ title: "Seconds until the flood", description: "Time the water needs to reach the knife room." }),
  maxSec: z.number().positive().default(62).meta({ title: "Time limit (seconds)" }),
  waterLook: choice([{ value: "textured", label: "Animated waves" }, { value: "flat", label: "Flat color" }]).default("textured").meta({ title: "Water style" }),
});
export type MazeParams = z.infer<typeof mazeParamsSchema>;

export const TILE = 49;
export const BOARD = { x: 50, y: 330 };
export const RACER = 62;
const HALF = RACER / 2;
const STEP_SEC = 1 / 120;
const TAIL_SEC = 2.8;
/** Kills before a knife breaks and a new one appears. */
const KNIFE_USES = 2;

export interface Knife {
  fromSec: number;
  takenSec: number;
  brokenSec: number;
  owner: number;
}

export interface MazeResult extends SimulationResult {
  course: Course;
  /** x and y per racer. */
  racers: Recording;
  /** Tiles flooded so far, measured in walking distance. */
  water: Recording;
  waterLook: MazeParams["waterLook"];
  outSec: number[];
  knives: Knife[];
}

export const tileCenter = (course: Course, tile: number) => ({
  x: BOARD.x + ((tile % course.columns) + 0.5) * TILE,
  y: BOARD.y + (Math.floor(tile / course.columns) + 0.5) * TILE,
});
const tileAt = (course: Course, x: number, y: number): number =>
  Math.floor((y - BOARD.y) / TILE) * course.columns + Math.floor((x - BOARD.x) / TILE);

/** Racers bounce through a flooding maze; whoever finds the knife hunts the rest. */
export function simulateMaze(params: MazeParams, seed: string, skin: Skin): MazeResult {
  const rng = createRng(seed);
  const course = loadCourse(params.course, rng);
  const start = tileCenter(course, course.start);
  const total = skin.factions.length;
  const racers = skin.factions.map((_, index) => ({
    x: start.x + ((index % 3) - 1) * (RACER + 6),
    y: start.y + (Math.floor(index / 3) - 1) * (RACER + 6),
    vx: (rng.chance(0.5) ? 1 : -1) * params.speed * 0.7,
    vy: (rng.chance(0.5) ? 1 : -1) * params.speed * 0.7,
    best: 0,
  }));
  const blocked = (x: number, y: number): boolean => course.wall[tileAt(course, x, y)] !== false;
  const overlapsWall = (x: number, y: number): boolean =>
    blocked(x - HALF, y - HALF) || blocked(x + HALF, y - HALF) || blocked(x - HALF, y + HALF) || blocked(x + HALF, y + HALF);
  // Spawns squeezed against a wall slide back inside.
  for (const racer of racers) {
    while (overlapsWall(racer.x, racer.y)) {
      racer.x += Math.sign(540 - racer.x) * 4;
      racer.y += Math.sign(BOARD.y + (course.rows * TILE) / 2 - racer.y) * 4;
    }
  }

  const recording = new Recording(STEP_SEC);
  const water = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const outSec = racers.map(() => Infinity);
  const knives: Knife[] = [{ fromSec: 0, takenSec: Infinity, brokenSec: Infinity, owner: -1 }];
  const knifeSpot = tileCenter(course, course.knife);
  const dryFrom = (course.distance[course.knife] ?? 0) - 7;
  let kills = 0;
  let drowned = 0;
  let winner: number | null = null;
  let decidedSec = params.maxSec;

  const eliminate = (index: number, timeSec: number, actor?: number): void => {
    const racer = racers[index];
    if (!racer || winner !== null || outSec[index] !== Infinity) return;
    outSec[index] = timeSec;
    events.push({ timeSec, type: "eliminate", x: racer.x, y: racer.y, intensity: 1, target: index, ...(actor !== undefined && { actor }) });
    const alive = outSec.flatMap((out, i) => (out === Infinity ? [i] : []));
    if (alive.length === 1) {
      winner = alive[0] ?? null;
      decidedSec = timeSec;
      events.push({ timeSec, type: "victory", intensity: 1, ...(winner !== null && { actor: winner }) });
    }
  };

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    const flood = Math.min(1, Math.max(0, timeSec - 2.2) / params.floodSec);
    // Slow at first, then relentless.
    const level = -1 + (dryFrom + 1) * flood * (0.88 + 0.12 * flood);
    recording.push(racers.flatMap((racer) => [racer.x, racer.y]));
    water.push([level]);
    if (winner !== null ? timeSec >= decidedSec + TAIL_SEC : timeSec >= params.maxSec) break;

    const knife = knives.at(-1);
    racers.forEach((racer, index) => {
      if (outSec[index] !== Infinity) return;
      const armed = knife?.owner === index;
      const pace = armed ? 1.12 : 1;
      let bounced = false;
      const nextX = racer.x + racer.vx * pace * STEP_SEC;
      if (overlapsWall(nextX, racer.y)) {
        racer.vx = -racer.vx;
        bounced = true;
      } else racer.x = nextX;
      const nextY = racer.y + racer.vy * pace * STEP_SEC;
      if (overlapsWall(racer.x, nextY)) {
        racer.vy = -racer.vy;
        bounced = true;
      } else racer.y = nextY;
      if (bounced) {
        events.push({ timeSec, type: "bounce", x: racer.x, y: racer.y, intensity: 0.4, actor: index });
        aim(course, racer, params.speed, rng);
      }
      const distance = course.distance[tileAt(course, racer.x, racer.y)] ?? 0;
      racer.best = Math.max(racer.best, distance);
      if (distance < level) {
        if (winner === null) drowned += 1;
        eliminate(index, timeSec);
      }
      if (knife && knife.owner === -1 && timeSec >= knife.fromSec && vectorLength(racer.x - knifeSpot.x, racer.y - knifeSpot.y) < RACER) {
        knife.owner = index;
        knife.takenSec = timeSec;
        kills = 0;
        events.push({ timeSec, type: "powerup", x: racer.x, y: racer.y, intensity: 1, actor: index });
      }
    });

    for (let a = 0; a < total; a += 1) {
      for (let b = a + 1; b < total; b += 1) {
        const first = racers[a];
        const second = racers[b];
        if (!first || !second || outSec[a] !== Infinity || outSec[b] !== Infinity) continue;
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        if (Math.abs(dx) > RACER || Math.abs(dy) > RACER) continue;
        const holder = knife?.brokenSec === Infinity ? knife.owner : -1;
        if (knife && (holder === a || holder === b)) {
          const victim = holder === a ? b : a;
          events.push({ timeSec, type: "cut", x: racers[victim]?.x ?? 0, y: racers[victim]?.y ?? 0, intensity: 1, actor: holder });
          eliminate(victim, timeSec, holder);
          kills += 1;
          if (kills >= KNIFE_USES && winner === null) {
            knife.brokenSec = timeSec + 0.4;
            knives.push({ fromSec: timeSec + 1.6, takenSec: Infinity, brokenSec: Infinity, owner: -1 });
          }
          continue;
        }
        // Early on they squeeze past each other; shoving is for the open rooms.
        const axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        const direction = Math.sign(axis === "x" ? dx : dy) || 1;
        const speed = axis === "x" ? ("vx" as const) : ("vy" as const);
        if ((first[speed] - second[speed]) * direction <= 0) continue;
        [first[speed], second[speed]] = [second[speed], first[speed]];
      }
    }
  }

  return {
    durationSec: (recording.length - 1) * STEP_SEC,
    decidedSec,
    events,
    winner,
    stats: { decidedSec, drowned, stabbed: total - 1 - drowned, winner: winner === null ? null : (skin.factions[winner]?.label ?? null) },
    course,
    racers: recording,
    water,
    waterLook: params.waterLook,
    outSec,
    knives,
  };
}

/** After a bounce, most racers read the maze correctly; some panic. */
function aim(course: Course, racer: { x: number; y: number; vx: number; vy: number }, speed: number, rng: ReturnType<typeof createRng>): void {
  const tile = tileAt(course, racer.x, racer.y);
  const options = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ sx, sy })));
  const scored = options.map((option) => {
    let reach = course.distance[tile] ?? 0;
    for (let cells = 1; cells <= 4; cells += 1) {
      const next = tileAt(course, racer.x + option.sx * cells * TILE * 0.7, racer.y + option.sy * cells * TILE * 0.7);
      const distance = course.distance[next] ?? -1;
      if (distance < 0) break;
      reach = Math.max(reach, distance);
    }
    return { ...option, score: reach + rng.range(0, 4.5) };
  });
  // Only headings the wall just allowed, so a racer never pushes back into it.
  const legal = scored.filter((option) => (Math.sign(racer.vx) === option.sx) || (Math.sign(racer.vy) === option.sy));
  const best = legal.sort((a, b) => b.score - a.score)[0];
  if (!best) return;
  const slant = rng.range(0.55, 0.83);
  racer.vx = best.sx * speed * slant;
  racer.vy = best.sy * speed * Math.sqrt(1 - slant * slant);
}
