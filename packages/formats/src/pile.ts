import { clamp, easeOutCubic, progress, type Rng } from "@sve/core";
import { bounceInsideCircle, resolveContacts, type Body } from "@sve/sim";
import { FLASK, FLASK_NECK_Y } from "./flask";

const STEP_SEC = 1 / 240;
export const PILE_RECORD_SEC = 1 / 60;
const RECORD_EVERY = 4;
const GROW_SEC = 0.22;
/** Impacts slower than this are silent. */
const LOUD_SPEED = 260;

export interface PileRules {
  tiers: number;
  radiusOf(tier: number): number;
  /** Seconds between two drops. */
  dropEverySec: number;
  dropSpeed: number;
  /** Sideways offset and speed of a drop, each picked within plus or minus. */
  spread: { x: number; vx: number };
  gravity: number;
  bounce: number;
  /** Upward speed of a newborn form. */
  pop: number;
  maxSec: number;
  tailSec: number;
  /** The last form takes the center and the others shrink away from it. */
  finalTakesOver: boolean;
}

/** One piece from birth to the merge that consumes it. */
export interface PilePiece {
  tier: number;
  fromSec: number;
  toSec: number;
  /** x and y at `PILE_RECORD_SEC` intervals since birth. */
  path: number[];
}

export interface PileMoment {
  timeSec: number;
  tier: number;
  x: number;
  y: number;
}

export interface Pile {
  pieces: PilePiece[];
  merges: PileMoment[];
  impacts: Array<PileMoment & { against: "piece" | "glass"; speed: number }>;
  /** Birth of the last tier; Infinity when time ran out. */
  decidedSec: number;
}

/** Position of a piece at an instant, with its recent sideways motion. */
export function piecePosition(piece: PilePiece, simSec: number): { x: number; y: number; drift: number } {
  const position = Math.max(0, (simSec - piece.fromSec) / PILE_RECORD_SEC);
  const last = Math.max(0, piece.path.length / 2 - 1);
  const index = Math.min(last, Math.floor(position));
  const next = Math.min(last, index + 1);
  const t = clamp(position - index, 0, 1);
  const at = (i: number, axis: number): number => piece.path[i * 2 + axis] ?? 0;
  return {
    x: at(index, 0) + (at(next, 0) - at(index, 0)) * t,
    y: at(index, 1) + (at(next, 1) - at(index, 1)) * t,
    drift: at(next, 0) - at(Math.max(0, index - 6), 0),
  };
}

/** Equal pieces merge on touch, in free 2D physics, until the last tier appears. */
export function simulatePile(rules: PileRules, rng: Rng): Pile {
  const { tiers, radiusOf, bounce } = rules;
  const lastTier = tiers - 1;
  let live: Array<PilePiece & Body> = [];
  const pile: Pile = { pieces: [], merges: [], impacts: [], decidedSec: Infinity };
  let nextDropSec = 0;

  const add = (tier: number, timeSec: number, x: number, y: number, vx: number, vy: number): void => {
    const piece = { tier, fromSec: timeSec, toSec: Infinity, path: [], x, y, vx, vy, radius: radiusOf(0) };
    live.push(piece);
    pile.pieces.push(piece);
  };

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    const decided = pile.decidedSec !== Infinity;
    if (timeSec >= pile.decidedSec + rules.tailSec || timeSec > rules.maxSec) break;
    const crowded = live.some((piece) => piece.y < 60 && piece.vy < 60);
    if (timeSec >= nextDropSec && !decided && !crowded) {
      const { x, vx } = rules.spread;
      add(0, timeSec, FLASK.x + rng.range(-x, x), -70, rng.range(-vx, vx), rules.dropSpeed);
      nextDropSec = timeSec + rules.dropEverySec * rng.range(0.85, 1.15);
    }

    const takeover = decided && rules.finalTakesOver;
    for (const piece of live) {
      const target = takeover && piece.tier < lastTier ? Math.min(radiusOf(piece.tier), 40) : radiusOf(piece.tier);
      const from = piece.tier === 0 ? target : radiusOf(piece.tier - 1);
      piece.radius = from + (target - from) * easeOutCubic(progress(timeSec, piece.fromSec, piece.fromSec + GROW_SEC));
      piece.vy += rules.gravity * STEP_SEC;
      piece.vx *= 0.9992;
      if (takeover && piece.tier === lastTier) {
        piece.x += (FLASK.x - piece.x) * 0.03;
        piece.y += (FLASK.y - piece.y) * 0.03;
        piece.vx = 0;
        piece.vy = 0;
        continue;
      }
      piece.x += piece.vx * STEP_SEC;
      piece.y += piece.vy * STEP_SEC;
    }

    // Several passes keep a tall pile from sinking into itself.
    let touching: Array<[number, number]> = [];
    const cell = radiusOf(lastTier) * 2;
    for (let pass = 0; pass < 4; pass += 1) {
      const contacts = resolveContacts(live, cell, pass === 0 ? bounce : 0);
      if (pass === 0) {
        touching = contacts.map(({ a, b }) => [a, b]);
        for (const { a, x, y, speed } of contacts) {
          if (speed > LOUD_SPEED) pile.impacts.push({ timeSec, against: "piece", tier: live[a]?.tier ?? 0, x, y, speed });
        }
      }
      for (const piece of live) {
        const slack = FLASK.tubeHalfWidth - piece.radius;
        const offset = piece.x - FLASK.x;
        if (slack > 0 && piece.y < FLASK_NECK_Y + piece.radius && Math.abs(offset) <= slack + 14) {
          if (Math.abs(offset) > slack) {
            const side = Math.sign(offset);
            piece.x = FLASK.x + side * slack;
            if (piece.vx * side > 0) piece.vx *= -0.5;
          }
          continue;
        }
        const speed = bounceInsideCircle(piece, FLASK.x, FLASK.y, FLASK.radius - 6, bounce);
        if (speed > LOUD_SPEED) pile.impacts.push({ timeSec, against: "glass", tier: piece.tier, x: piece.x, y: piece.y, speed });
      }
    }

    const gone = new Set<number>();
    for (const [a, b] of touching) {
      const first = live[a];
      const second = live[b];
      if (!first || !second || first.tier !== second.tier || gone.has(a) || gone.has(b) || pile.decidedSec !== Infinity) continue;
      // A newborn form is shown before it can merge again.
      if (timeSec - Math.max(first.fromSec, second.fromSec) < GROW_SEC) continue;
      const tier = first.tier + 1;
      const [x, y] = [(first.x + second.x) / 2, (first.y + second.y) / 2];
      gone.add(a).add(b);
      first.toSec = timeSec;
      second.toSec = timeSec;
      add(tier, timeSec, x, y, (first.vx + second.vx) / 2 + rng.range(-60, 60), -rules.pop);
      pile.merges.push({ timeSec, tier, x, y });
      if (tier === lastTier) pile.decidedSec = timeSec;
    }
    if (gone.size > 0) live = live.filter((_, index) => !gone.has(index));
    if (step % RECORD_EVERY === 0) for (const piece of live) piece.path.push(piece.x, piece.y);
  }
  return pile;
}
