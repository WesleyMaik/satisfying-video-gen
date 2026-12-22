import { clamp, createRng, deterministicSinCos, easeInOutCubic, progress, vectorLength, type Rng, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { choice } from "../fields";
import { buildCreature, CREATURE_IDS, CREATURES, type Voxel } from "./creatures";
import { blend, multiply, rotate, type Quaternion } from "./quaternion";
import { heightOver, pickHeading, planTurn, routeHome } from "./tumble";

export const voxelParamsSchema = z.object({
  creature: choice(CREATURES).optional().meta({ title: "Animal", description: "Automatic picks one for each run." }),
  buildSec: z.number().min(12).max(50).default(27).meta({ title: "Seconds to complete the animal" }),
  speed: z.number().positive().default(15).meta({ title: "Rolling speed" }),
  gridLocked: z.boolean().default(true).meta({ title: "Roll in straight steps", description: "Off, it rolls in any direction." }),
  jelly: z.number().min(0).max(1).default(0).meta({ title: "Jelly", description: "0 is solid cubes, 1 is wobbling gelatin." }),
});
export type VoxelParams = z.infer<typeof voxelParamsSchema>;

const STEP_SEC = 1 / 60;
const STAND_SEC = 1.5;
const TAIL_SEC = 4.2;
const HALF_DIAGONAL = 0.5;

/** A voxel, when it joins the clump and where it lies until then. */
export interface Piece extends Voxel {
  joinSec: number;
  restX: number;
  restZ: number;
  yaw: number;
}

/** A thump against the floor; `x` and `z` point where the clump was going. */
export interface Landing {
  timeSec: number;
  strength: number;
  x: number;
  z: number;
}

export interface VoxelResult extends SimulationResult {
  label: string;
  pieces: Piece[];
  /** x, height, z, then the orientation quaternion. */
  clump: Recording;
  buildSec: number;
  landings: Landing[];
  jelly: number;
}

/** What both ways of rolling produce. */
interface Roll {
  clump: Recording;
  events: SimEvent[];
  landings: Landing[];
  completeSec: number;
  decidedSec: number;
}

/** Cubes still to join, and the slots next to the clump. */
class Assembly {
  readonly joined: Piece[] = [];
  readonly #open = new Set<Piece>();
  readonly #neighbors = new Map<Piece, Piece[]>();

  constructor(readonly pieces: Piece[]) {
    const slots = new Map(pieces.map((piece) => [`${piece.x},${piece.y},${piece.z}`, piece]));
    const steps = [-1, 0, 1];
    for (const piece of pieces) {
      const around = steps.flatMap((dx) => steps.flatMap((dy) => steps.map((dz) => slots.get(`${piece.x + dx},${piece.y + dy},${piece.z + dz}`))));
      this.#neighbors.set(piece, around.filter((other) => other !== undefined && other !== piece) as Piece[]);
    }
  }

  get open(): Iterable<Piece> {
    return this.#open;
  }

  join(piece: Piece, timeSec: number, x: number, z: number): void {
    piece.joinSec = timeSec;
    piece.restX = x;
    piece.restZ = z;
    this.joined.push(piece);
    this.#open.delete(piece);
    for (const other of this.#neighbors.get(piece) ?? []) if (other.joinSec === Infinity) this.#open.add(other);
  }

  /** Cubes that should be on board: a slow start, then an avalanche. */
  target(timeSec: number, completeSec: number): number {
    const built = clamp(timeSec / (completeSec - 0.6), 0, 1);
    return Math.max(3, Math.round(this.pieces.length * built * (0.28 + 0.72 * built)));
  }
}

/**
 * A clump rolls across the floor and picks up whatever lies under it. The
 * route and rotation are simulated first, so each loose cube already waits
 * exactly where its slot will touch the ground.
 */
export function simulateVoxel(params: VoxelParams, seed: string): VoxelResult {
  const rng = createRng(seed);
  const id = params.creature ?? CREATURE_IDS[rng.int(0, CREATURE_IDS.length - 1)] ?? "owl";
  const { label, voxels } = buildCreature(id);
  const pieces: Piece[] = voxels.map((voxel) => ({ ...voxel, joinSec: Infinity, restX: 0, restZ: 0, yaw: params.gridLocked ? 0 : rng.range(-0.5, 0.5) }));
  const assembly = new Assembly(pieces);
  const { clump, events, landings, completeSec, decidedSec } = params.gridLocked ? tumble(assembly, params, rng) : wander(assembly, params, rng);
  events.push({ timeSec: completeSec, type: "powerup", x: 540, y: 1000, intensity: 1 });
  events.push({ timeSec: decidedSec, type: "victory", x: 540, y: 1000, intensity: 1 });
  events.sort((a, b) => a.timeSec - b.timeSec);
  return {
    durationSec: (clump.length - 1) * STEP_SEC,
    decidedSec,
    events,
    winner: null,
    stats: { creature: label, cubes: pieces.length },
    label, pieces, clump, landings, buildSec: completeSec, jelly: params.jelly,
  };
}

/** Quarter turns over the floor grid; every cube lies and lands on a cell. */
function tumble(assembly: Assembly, params: VoxelParams, rng: Rng): Roll {
  const clump = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const landings: Landing[] = [];
  const { joined, pieces } = assembly;
  const total = pieces.length;
  /** Cells the clump has stood on, and cells that hold a loose cube. */
  const trodden = new Set<string>();
  const taken = new Set<string>();
  const cellOf = (x: number, z: number): string => `${Math.round(x - 0.5)},${Math.round(z - 0.5)}`;
  let orientation: Quaternion = [1, 0, 0, 0];
  let [x, z] = [0.5, 0.5];
  const first = pieces[rng.int(0, total - 1)];
  if (!first) throw new Error("A creature needs at least one voxel");
  assembly.join(first, -1, x, z);
  // The body turns around its own center, so the first cube starts off it.
  let height = heightOver(orientation, joined);

  const slotAt = (piece: Piece): { x: number; z: number; level: number } => {
    const [px, py, pz] = rotate(orientation, piece.x, piece.y, piece.z);
    return { x: x + Math.round(px), z: z + Math.round(pz), level: Math.round(py + height - 0.5) };
  };
  const place = slotAt(first);
  first.restX = place.x;
  first.restZ = place.z;

  /** The slot's own cell, or the closest one still free. */
  const restNear = (slot: { x: number; z: number }): { x: number; z: number } => {
    for (let ring = 0; ring < 14; ring += 1) {
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (let dz = -ring; dz <= ring; dz += 1) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const key = cellOf(slot.x + dx, slot.z + dz);
          if (!taken.has(key) && !trodden.has(key)) return { x: slot.x + dx, z: slot.z + dz };
        }
      }
    }
    return slot;
  };

  const pickUp = (timeSec: number, wanted: number): number => {
    let added = 0;
    while (joined.length < wanted) {
      const slots = [...assembly.open].map((piece) => ({ piece, slot: slotAt(piece) })).filter(({ slot }) => slot.level >= 0);
      // Slots under the floor wait until a turn brings them up.
      slots.sort((a, b) => a.slot.level - b.slot.level);
      const lowest = slots[0]?.slot.level;
      const layer = slots.filter(({ slot }) => slot.level === lowest).slice(0, wanted - joined.length);
      if (layer.length === 0) break;
      for (const { piece, slot } of layer) {
        const rest = restNear(slot);
        taken.add(cellOf(rest.x, rest.z));
        assembly.join(piece, timeSec, rest.x, rest.z);
        added += 1;
      }
    }
    for (const piece of joined) {
      const slot = slotAt(piece);
      if (slot.level <= 2) trodden.add(cellOf(slot.x, slot.z));
    }
    return added;
  };

  const record = (frames: number): void => {
    for (let i = 0; i < frames; i += 1) clump.push([x, height, z, ...orientation]);
  };
  const now = (): number => clump.length * STEP_SEC;
  record(18);
  let previous: { x: number; z: number } | undefined;
  let home: Array<{ x: number; z: number }> | undefined;
  while (!home || home.length > 0) {
    const paceSec = Math.max(0.2, height / params.speed) * 1.5;
    if (!home) {
      const route = routeHome(orientation);
      if (now() + route.length * paceSec >= params.buildSec) home = route;
      if (home?.length === 0) break;
    }
    const crowding = (heading: { x: number; z: number }): number => {
      const reach = Math.max(1, Math.round(height * 1.6));
      let used = 0;
      for (let side = -3; side <= 3; side += 1) {
        const key = cellOf(x + heading.x * reach + heading.z * side, z + heading.z * reach + heading.x * side);
        if (trodden.has(key) || taken.has(key)) used += 1;
      }
      return used / 7;
    };
    const heading = home?.shift() ?? pickHeading(previous, crowding, rng);
    previous = heading;
    const turn = planTurn(heading, orientation, joined);
    const frames = Math.max(13, Math.round((turn.distance / params.speed) * 60));
    const [fromX, fromZ] = [x, z];
    for (let frame = 1; frame <= frames; frame += 1) {
      const t = frame / frames;
      // Tips over slowly and falls onto the next face.
      const pose = turn.poseAt(t * (0.55 + 0.45 * t));
      orientation = pose.orientation;
      x = fromX + heading.x * pose.traveled;
      z = fromZ + heading.z * pose.traveled;
      height = heightOver(orientation, joined);
      if (frame < frames) clump.push([x, height, z, ...orientation]);
    }
    x = fromX + heading.x * turn.distance;
    z = fromZ + heading.z * turn.distance;
    height = Math.round(height - 0.5) + 0.5;
    clump.push([x, height, z, ...orientation]);
    const timeSec = now();
    const lastTurn = home?.length === 0;
    const added = pickUp(timeSec, lastTurn ? total : assembly.target(timeSec, params.buildSec));
    height = heightOver(orientation, joined);
    const size = joined.length / total;
    landings.push({ timeSec, strength: 0.45 + 0.55 * size, x: heading.x, z: heading.z });
    events.push({ timeSec, type: "hit", x: 540, y: 1150, intensity: 0.3 + 0.6 * size });
    if (added > 0) events.push({ timeSec: timeSec + 0.03, type: "bounce", x: 540, y: 1100, intensity: 0.35 + 0.4 * size, actor: Math.floor(size * 6) });
    record(size > 0.3 ? 4 : 2);
  }
  // Slots that stayed under the floor join from the ground as it lands.
  const completeSec = now();
  for (const piece of [...pieces].filter(({ joinSec }) => joinSec === Infinity)) {
    const rest = restNear(slotAt(piece));
    taken.add(cellOf(rest.x, rest.z));
    assembly.join(piece, completeSec, rest.x, rest.z);
  }
  const standing = heightOver(orientation, joined);
  const decidedSec = completeSec + 0.55;
  while (now() <= decidedSec + TAIL_SEC) {
    height += (standing - height) * 0.3;
    record(1);
  }
  return { clump, events, landings, completeSec, decidedSec };
}

/** Rolls along a curve in any direction, like the reference. */
function wander(assembly: Assembly, params: VoxelParams, rng: Rng): Roll {
  const { joined, pieces } = assembly;
  let orientation: Quaternion = [1, 0, 0, 0];
  const tilt = deterministicSinCos(rng.range(0.4, 1.2));
  orientation = multiply([tilt.cos, tilt.sin, 0, 0], orientation);
  let [x, z] = [0, 0];
  let height = 1;
  let heading = rng.range(0, Math.PI * 2);
  let turn = rng.chance(0.5) ? 0.22 : -0.22;
  const clump = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const landings: Landing[] = [];
  const first = pieces[rng.int(0, pieces.length - 1)];
  if (first) assembly.join(first, -1, 0, 0);
  const completeSec = params.buildSec;
  const decidedSec = completeSec + STAND_SEC;
  let settled: Quaternion = orientation;

  for (let step = 0; step * STEP_SEC <= decidedSec + TAIL_SEC; step += 1) {
    const timeSec = step * STEP_SEC;
    const built = clamp(timeSec / (completeSec - 0.6), 0, 1);
    const reach = Math.max(1.2, ...joined.map((piece) => vectorLength(vectorLength(piece.x, piece.y), piece.z)));
    if (timeSec < completeSec) {
      const pace = params.speed * (0.45 + 0.55 * progress(timeSec, 0, 4)) * (1 - easeInOutCubic(progress(timeSec, completeSec - 1.2, completeSec)));
      if (rng.chance(0.006)) turn = -turn;
      heading += turn * STEP_SEC;
      const direction = deterministicSinCos(heading);
      x += direction.cos * pace * STEP_SEC;
      z += direction.sin * pace * STEP_SEC;
      // Rolling without slipping around the horizontal axis across the path.
      const spin = deterministicSinCos((pace * STEP_SEC) / Math.max(2.2, height) / 2);
      orientation = multiply([spin.cos, direction.sin * spin.sin, 0, -direction.cos * spin.sin], orientation);
      settled = orientation;
    } else {
      orientation = blend(settled, [1, 0, 0, 0], easeInOutCubic(progress(timeSec, completeSec, decidedSec)));
    }

    const target = assembly.target(timeSec, completeSec);
    let added = 0;
    while (joined.length < target && added < 24) {
      let lowest: Piece | undefined;
      let lowestY = Infinity;
      let spot = { x: 0, z: 0 };
      for (const piece of assembly.open) {
        const [px, py, pz] = rotate(orientation, piece.x, piece.y, piece.z);
        if (py < lowestY) [lowest, lowestY, spot] = [piece, py, { x: px, z: pz }];
      }
      if (!lowest) break;
      assembly.join(lowest, timeSec, x + spot.x, z + spot.z);
      added += 1;
    }
    if (added > 0 && timeSec > 0.1) {
      events.push({ timeSec, type: "bounce", x: 540, y: 1100, intensity: 0.35 + 0.4 * built, actor: Math.floor(built * 6) });
    }

    let bottom = 0;
    for (const piece of joined) bottom = Math.min(bottom, rotate(orientation, piece.x, piece.y, piece.z)[1]);
    // Cubes tumble over edges; easing keeps the camera from jittering with them.
    const wanted = -bottom + HALF_DIAGONAL;
    height = step === 0 ? wanted : height + (wanted - height) * 0.5;
    clump.push([x, height, z, ...orientation]);
    if (step % 26 === 0 && timeSec > 0.5 && timeSec < completeSec) {
      const direction = deterministicSinCos(heading);
      events.push({ timeSec, type: "hit", x: 540, y: 1150, intensity: 0.25 + 0.6 * (reach / 9) });
      landings.push({ timeSec, strength: 0.6 * built, x: direction.cos, z: direction.sin });
    }
  }
  return { clump, events, landings, completeSec, decidedSec };
}
