import { deterministicSinCos, type Rng } from "@sve/core";
import { multiply, rotate, type Quaternion } from "./quaternion";
import type { Voxel } from "./creatures";

/** A quarter turn over one edge, along a grid axis. */
interface Heading {
  x: number;
  z: number;
}
const HEADINGS: readonly Heading[] = [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }];
const UPRIGHT: Quaternion = [1, 0, 0, 0];
const SWEEP_STEPS = 18;

/** Rolling by `angle` toward a heading. */
function rollBy({ x, z }: Heading, angle: number): Quaternion {
  const half = deterministicSinCos(angle / 2);
  return [half.cos, z * half.sin, 0, -x * half.sin];
}

/** Center height that leaves the lowest cube corner on the floor. */
export function heightOver(orientation: Quaternion, cubes: Iterable<Voxel>): number {
  let lowest = 0;
  for (const cube of cubes) lowest = Math.min(lowest, rotate(orientation, cube.x, cube.y, cube.z)[1]);
  const reach = [rotate(orientation, 1, 0, 0), rotate(orientation, 0, 1, 0), rotate(orientation, 0, 0, 1)];
  return -lowest + reach.reduce((sum, axis) => sum + Math.abs(axis[1]), 0) / 2;
}

const facing = (orientation: Quaternion): string =>
  [...rotate(orientation, 1, 0, 0), ...rotate(orientation, 0, 1, 0)].map((value) => Math.round(value) + 0).join();

/** Fewest quarter turns that leave the creature upright and facing the camera. */
export function routeHome(orientation: Quaternion): Heading[] {
  const goal = facing(UPRIGHT);
  const seen = new Set([facing(orientation)]);
  let paths: Array<{ at: Quaternion; route: Heading[] }> = [{ at: orientation, route: [] }];
  while (paths.length > 0) {
    const home = paths.find(({ at }) => facing(at) === goal);
    if (home) return home.route;
    paths = paths.flatMap(({ at, route }) =>
      HEADINGS.flatMap((heading) => {
        const next = multiply(rollBy(heading, Math.PI / 2), at);
        const key = facing(next);
        if (seen.has(key)) return [];
        seen.add(key);
        return [{ at: next, route: [...route, heading] }];
      }),
    );
  }
  return [];
}

export interface Turn {
  heading: Heading;
  /** Whole cells traveled, so every cube lands on the grid again. */
  distance: number;
  /** Pose at `t` in [0, 1] of the turn, with the distance covered so far. */
  poseAt(t: number): { orientation: Quaternion; traveled: number };
}

/**
 * Rolls without slipping: a body turning over the floor advances by its
 * center height per radian. The total is rounded to whole cells.
 */
export function planTurn(heading: Heading, from: Quaternion, cubes: readonly Voxel[]): Turn {
  const covered = [0];
  for (let i = 0; i < SWEEP_STEPS; i += 1) {
    const middle = multiply(rollBy(heading, ((i + 0.5) / SWEEP_STEPS) * (Math.PI / 2)), from);
    covered.push((covered[i] ?? 0) + heightOver(middle, cubes) * (Math.PI / 2 / SWEEP_STEPS));
  }
  const exact = covered[SWEEP_STEPS] ?? 1;
  const distance = Math.max(1, Math.round(exact));
  return {
    heading,
    distance,
    poseAt(t) {
      const position = t * SWEEP_STEPS;
      const index = Math.min(SWEEP_STEPS - 1, Math.floor(position));
      const [low = 0, high = 0] = covered.slice(index, index + 2);
      return { orientation: multiply(rollBy(heading, (t * Math.PI) / 2), from), traveled: ((low + (high - low) * (position - index)) * distance) / exact };
    },
  };
}

/** Prefers fresh floor, then going straight; never doubles back. */
export function pickHeading(previous: Heading | undefined, crowding: (heading: Heading) => number, rng: Rng): Heading {
  const ranked = HEADINGS
    .filter((heading) => !previous || heading.x !== -previous.x || heading.z !== -previous.z)
    .map((heading) => ({ heading, cost: crowding(heading) + (heading === previous ? 0 : 0.12) + rng.range(0, 0.3) }))
    .sort((a, b) => a.cost - b.cost);
  return ranked[0]?.heading ?? { x: 1, z: 0 };
}
