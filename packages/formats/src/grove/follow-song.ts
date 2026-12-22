import { clamp, deterministicSinCos, vectorLength, type Rng, type Vec2 } from "@sve/core";
import { JOINT_REACH, POD_TOP, REACH, STEP_SEC, type Pod, type Pose } from "./swing";

/** Longest and shortest time a pod should wait on screen. */
const PATIENCE_SEC = 2.2;
const NOTICE_SEC = 0.55;
/** Room beyond the contact distance while a pod waits. */
const CLEARANCE = 5;
/** Side of the contact, as an angle from where the arm is heading. */
const SIDES = [0, 0.4, -0.4, 0.8, -0.8, 1.15, -1.15];
const POD_SIZE = 56;

const distance = (a: Vec2, b: Vec2): number => vectorLength(a.x - b.x, a.y - b.y);

/**
 * The physics never bends to the music. The swing is known in advance, so
 * each pod goes where the tip, or the joint, arrives exactly on a note, and
 * appears only after the last time the arm would have popped it too early.
 */
export function placeOnNotes(poses: readonly Pose[], notes: readonly number[], rng: Rng): Pod[] {
  const pods: Pod[] = [];
  for (const noteSec of notes) {
    const step = clamp(Math.round(noteSec / STEP_SEC), 1, poses.length - 1);
    const hitSec = step * STEP_SEC;
    let best: Pod | undefined;
    let bestScore = -Infinity;
    for (const [part, reach] of [["tip", REACH], ["joint", JOINT_REACH]] as const) {
      const at = poses[step]?.[part];
      const before = poses[step - 1]?.[part];
      if (!at || !before) continue;
      const travel = Math.max(distance(at, before), 1e-6);
      const heading = { x: (at.x - before.x) / travel, y: (at.y - before.y) / travel };
      for (const side of SIDES) {
        const { sin, cos } = deterministicSinCos(side);
        const spot = { x: at.x + (heading.x * cos - heading.y * sin) * reach, y: at.y + (heading.x * sin + heading.y * cos) * reach };
        const waitSec = waitBefore(poses, step, spot);
        const crowded = pods.some((pod) => pod.hitSec > hitSec - waitSec && distance(pod, spot) < POD_SIZE);
        const score = Math.min(waitSec, NOTICE_SEC) * 10 + waitSec - Math.max(0, POD_TOP - spot.y) / 12 - (crowded ? 1.5 : 0) - (part === "joint" ? 0.8 : 0) + rng.next() * 0.5;
        if (score > bestScore) [best, bestScore] = [{ ...spot, fromSec: hitSec - waitSec, hitSec }, score];
      }
    }
    if (best) pods.push(best);
  }
  return pods;
}

/** How long before `step` a spot stays out of reach of the arm. */
function waitBefore(poses: readonly Pose[], step: number, spot: Vec2): number {
  const patience = Math.min(step, Math.round(PATIENCE_SEC / STEP_SEC));
  for (let back = 1; back <= patience; back += 1) {
    const pose = poses[step - back];
    if (!pose) break;
    // Next to the contact itself the arm is close by definition; only the final approach is.
    const room = back * STEP_SEC < 0.05 ? 0 : CLEARANCE;
    if (distance(pose.tip, spot) <= REACH + room || distance(pose.joint, spot) <= JOINT_REACH + room) return (back - 1) * STEP_SEC;
  }
  return patience * STEP_SEC;
}
