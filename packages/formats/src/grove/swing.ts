import { deterministicSinCos, type Vec2 } from "@sve/core";

export const PIVOT = { x: 540, y: 590 };
export const ARM = 148;
export const STEP_SEC = 1 / 240;
const GRAVITY = 1500;
export const REACH = 46;
/** The joint is thinner than the tip. */
export const JOINT_REACH = REACH - 12;
/** Pods stay below the counter. */
export const POD_TOP = 390;

/** Where the arm is at one step. */
export interface Pose {
  joint: Vec2;
  tip: Vec2;
}

/** Something to hit, and when. */
export interface Pod {
  x: number;
  y: number;
  fromSec: number;
  hitSec: number;
}

export type State = readonly [a1: number, a2: number, w1: number, w2: number];

/** Equations of motion of two equal rods with equal masses. */
function derivative([a1, a2, w1, w2]: State): State {
  const g = GRAVITY / ARM;
  const delta = deterministicSinCos(a1 - a2);
  const first = deterministicSinCos(a1).sin;
  const skew = deterministicSinCos(a1 - 2 * a2).sin;
  const denominator = 3 - deterministicSinCos(2 * a1 - 2 * a2).cos;
  const acceleration1 = (-3 * g * first - g * skew - 2 * delta.sin * (w2 * w2 + w1 * w1 * delta.cos)) / denominator;
  const acceleration2 = (2 * delta.sin * (2 * w1 * w1 + 2 * g * deterministicSinCos(a1).cos + w2 * w2 * delta.cos)) / denominator;
  return [w1, w2, acceleration1, acceleration2];
}

function advance(state: State, dt: number): State {
  const offset = (slope: State, scale: number): State => [
    state[0] + slope[0] * scale, state[1] + slope[1] * scale, state[2] + slope[2] * scale, state[3] + slope[3] * scale,
  ];
  const k1 = derivative(state);
  const k2 = derivative(offset(k1, dt / 2));
  const k3 = derivative(offset(k2, dt / 2));
  const k4 = derivative(offset(k3, dt));
  const blend = (i: 0 | 1 | 2 | 3): number => state[i] + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return [blend(0), blend(1), blend(2), blend(3)];
}

/** Free swing of the arm; nothing it hits slows it down. */
export function swing(start: State, seconds: number): Pose[] {
  let state = start;
  return Array.from({ length: Math.ceil(seconds / STEP_SEC) + 2 }, () => {
    const first = deterministicSinCos(state[0]);
    const second = deterministicSinCos(state[1]);
    const joint = { x: PIVOT.x + first.sin * ARM, y: PIVOT.y + first.cos * ARM };
    const tip = { x: joint.x + second.sin * ARM, y: joint.y + second.cos * ARM };
    state = advance(state, STEP_SEC);
    return { joint, tip };
  });
}
