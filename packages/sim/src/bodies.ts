import { vectorLength } from "@sve/core";

/** A circular rigid body. Mass is proportional to area. */
export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

/** A resolved contact between two bodies. */
export interface Contact {
  a: number;
  b: number;
  x: number;
  y: number;
  /** Closing speed along the contact normal. */
  speed: number;
}

/**
 * Overlapping index pairs, found with a uniform grid so seed mining stays
 * cheap. `cellSize` must be at least the largest body diameter.
 */
export function overlappingPairs(bodies: readonly Body[], cellSize: number): Array<[number, number]> {
  const grid = new Map<number, number[]>();
  const keyOf = (cx: number, cy: number): number => (cx + 512) * 4096 + (cy + 512);
  const pairs: Array<[number, number]> = [];
  bodies.forEach((body, index) => {
    const cx = Math.floor(body.x / cellSize);
    const cy = Math.floor(body.y / cellSize);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        for (const other of grid.get(keyOf(cx + dx, cy + dy)) ?? []) {
          const candidate = bodies[other];
          if (!candidate) continue;
          const reach = body.radius + candidate.radius;
          const ox = body.x - candidate.x;
          const oy = body.y - candidate.y;
          if (ox * ox + oy * oy < reach * reach) pairs.push([other, index]);
        }
      }
    }
    const key = keyOf(cx, cy);
    const bucket = grid.get(key);
    if (bucket) bucket.push(index);
    else grid.set(key, [index]);
  });
  return pairs;
}

/**
 * Separates overlapping bodies and exchanges momentum along the contact
 * normal, so bodies bounce instead of passing through each other.
 */
export function resolveContacts(bodies: Body[], cellSize: number, restitution: number): Contact[] {
  const contacts: Contact[] = [];
  for (const [i, j] of overlappingPairs(bodies, cellSize)) {
    const a = bodies[i];
    const b = bodies[j];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = vectorLength(dx, dy) || 1e-6;
    const nx = dx / distance;
    const ny = dy / distance;
    const massA = a.radius * a.radius;
    const massB = b.radius * b.radius;
    const total = massA + massB;
    const overlap = a.radius + b.radius - distance;
    if (overlap > 0) {
      a.x -= nx * overlap * (massB / total);
      a.y -= ny * overlap * (massB / total);
      b.x += nx * overlap * (massA / total);
      b.y += ny * overlap * (massA / total);
    }
    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (closing > 0) {
      const impulse = ((1 + restitution) * closing) / total;
      a.vx -= impulse * massB * nx;
      a.vy -= impulse * massB * ny;
      b.vx += impulse * massA * nx;
      b.vy += impulse * massA * ny;
    }
    contacts.push({ a: i, b: j, x: a.x + nx * a.radius, y: a.y + ny * a.radius, speed: Math.max(0, closing) });
  }
  return contacts;
}

/**
 * Keeps a body inside a circular wall.
 *
 * @returns Impact speed, or 0 when the wall was not hit.
 */
export function bounceInsideCircle(
  body: Body,
  centerX: number,
  centerY: number,
  wallRadius: number,
  restitution: number,
): number {
  const dx = body.x - centerX;
  const dy = body.y - centerY;
  const distance = vectorLength(dx, dy);
  const limit = wallRadius - body.radius;
  if (distance <= limit || distance === 0) return 0;
  const nx = dx / distance;
  const ny = dy / distance;
  body.x = centerX + nx * limit;
  body.y = centerY + ny * limit;
  const outward = body.vx * nx + body.vy * ny;
  if (outward <= 0) return 0;
  body.vx -= (1 + restitution) * outward * nx;
  body.vy -= (1 + restitution) * outward * ny;
  return outward;
}

/** Rescales a velocity to an exact speed, preserving direction. */
export function setSpeed(body: Body, speed: number): void {
  const current = vectorLength(body.vx, body.vy);
  if (current === 0) {
    body.vx = speed;
    return;
  }
  body.vx *= speed / current;
  body.vy *= speed / current;
}
