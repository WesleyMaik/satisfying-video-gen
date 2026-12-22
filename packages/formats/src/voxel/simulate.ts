import { clamp, createRng, deterministicSinCos, easeInOutCubic, progress, vectorLength, type SimEvent } from "@sve/core";
import { Recording } from "@sve/sim";
import { z } from "zod";
import type { SimulationResult } from "../contract";
import { buildCreature, CREATURE_IDS, type Voxel } from "./creatures";

export const voxelParamsSchema = z.object({
  /** Chosen by the seed when omitted. */
  creature: z.enum(CREATURE_IDS).optional(),
  buildSec: z.number().min(12).max(50).default(27),
  /** Rolling speed in voxels per second. */
  speed: z.number().positive().default(15),
});
export type VoxelParams = z.infer<typeof voxelParamsSchema>;

const STEP_SEC = 1 / 60;
const STAND_SEC = 1.5;
const TAIL_SEC = 4.2;
const HALF_DIAGONAL = 0.5;

export type Quaternion = readonly [w: number, x: number, y: number, z: number];

export function rotate([w, x, y, z]: Quaternion, vx: number, vy: number, vz: number): [number, number, number] {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

export function blend(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const mixed = a.map((value, i) => value * (1 - t) + sign * (b[i] ?? 0) * t);
  const length = Math.sqrt(mixed.reduce((sum, value) => sum + value * value, 0)) || 1;
  const [w = 1, x = 0, y = 0, z = 0] = mixed.map((value) => value / length);
  return [w, x, y, z];
}

/** A voxel, when it joins the clump and where it lies until then. */
export interface Piece extends Voxel {
  joinSec: number;
  restX: number;
  restZ: number;
  yaw: number;
}

export interface VoxelResult extends SimulationResult {
  label: string;
  pieces: Piece[];
  /** x, height, z, then the orientation quaternion. */
  clump: Recording;
  buildSec: number;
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
  const pieces: Piece[] = voxels.map((voxel) => ({ ...voxel, joinSec: Infinity, restX: 0, restZ: 0, yaw: rng.range(-0.5, 0.5) }));
  const slots = new Map(pieces.map((piece, index) => [`${piece.x},${piece.y},${piece.z}`, index]));
  const neighbors = pieces.map((piece) => {
    const found: number[] = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dz = -1; dz <= 1; dz += 1) {
          const other = slots.get(`${piece.x + dx},${piece.y + dy},${piece.z + dz}`);
          if (other !== undefined && (dx || dy || dz)) found.push(other);
        }
      }
    }
    return found;
  });

  const joined: number[] = [];
  const frontier = new Set<number>();
  const join = (index: number, timeSec: number, x: number, z: number): void => {
    const piece = pieces[index];
    if (!piece) return;
    piece.joinSec = timeSec;
    piece.restX = x;
    piece.restZ = z;
    joined.push(index);
    frontier.delete(index);
    for (const other of neighbors[index] ?? []) if (pieces[other]?.joinSec === Infinity) frontier.add(other);
  };

  let orientation: Quaternion = [1, 0, 0, 0];
  const tilt = deterministicSinCos(rng.range(0.4, 1.2));
  orientation = multiply([tilt.cos, tilt.sin, 0, 0], orientation);
  let [x, z] = [0, 0];
  let height = 1;
  let heading = rng.range(0, Math.PI * 2);
  let turn = rng.chance(0.5) ? 0.22 : -0.22;
  const clump = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const first = rng.int(0, pieces.length - 1);
  join(first, -1, 0, 0);
  const completeSec = params.buildSec;
  const decidedSec = completeSec + STAND_SEC;
  let settled: Quaternion = orientation;

  for (let step = 0; step * STEP_SEC <= decidedSec + TAIL_SEC; step += 1) {
    const timeSec = step * STEP_SEC;
    const built = clamp(timeSec / (completeSec - 0.6), 0, 1);
    const reach = Math.max(1.2, ...joined.map((index) => {
      const piece = pieces[index];
      return piece ? vectorLength(vectorLength(piece.x, piece.y), piece.z) : 0;
    }));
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

    const target = Math.max(3, Math.round(pieces.length * built ** 1.7));
    let added = 0;
    while (joined.length < target && added < 24) {
      let lowest = -1;
      let lowestY = Infinity;
      let spot = [0, 0];
      for (const index of frontier) {
        const piece = pieces[index];
        if (!piece) continue;
        const [px, py, pz] = rotate(orientation, piece.x, piece.y, piece.z);
        if (py < lowestY) [lowest, lowestY, spot] = [index, py, [px, pz]];
      }
      if (lowest < 0) break;
      join(lowest, timeSec, x + (spot[0] ?? 0), z + (spot[1] ?? 0));
      added += 1;
    }
    if (added > 0 && timeSec > 0.1) {
      events.push({ timeSec, type: "bounce", x: 540, y: 1100, intensity: 0.35 + 0.4 * built, actor: Math.floor(built * 6) });
    }

    let bottom = 0;
    for (const index of joined) {
      const piece = pieces[index];
      if (piece) bottom = Math.min(bottom, rotate(orientation, piece.x, piece.y, piece.z)[1]);
    }
    // Cubes tumble over edges; easing keeps the camera from jittering with them.
    const wanted = -bottom + HALF_DIAGONAL;
    height = step === 0 ? wanted : height + (wanted - height) * 0.5;
    clump.push([x, height, z, ...orientation]);
    if (step % 26 === 0 && timeSec > 0.5 && timeSec < completeSec) {
      events.push({ timeSec, type: "hit", x: 540, y: 1150, intensity: 0.25 + 0.6 * (reach / 9) });
    }
  }
  events.push({ timeSec: completeSec, type: "powerup", x: 540, y: 1000, intensity: 1 });
  events.push({ timeSec: decidedSec, type: "victory", x: 540, y: 1000, intensity: 1 });
  events.sort((a, b) => a.timeSec - b.timeSec);
  return {
    durationSec: (clump.length - 1) * STEP_SEC,
    decidedSec,
    events,
    winner: null,
    stats: { creature: label, cubes: pieces.length },
    label, pieces, clump, buildSec: completeSec,
  };
}
