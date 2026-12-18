import { clamp, deterministicSinCos, vectorLength, type Rng, type Vec2 } from "@sve/core";

/**
 * A circular agent moving inside a rectangular arena.
 */
export interface Agent {
  id: number;
  factionIndex: number;
  position: Vec2;
  velocity: Vec2;
  radius: number;
}

/**
 * Rectangular arena bounds in simulation coordinates.
 */
export interface Arena {
  width: number;
  height: number;
}

/**
 * Creates agents clustered around per-faction spawn centers, so battles start
 * readable (three camps) instead of uniformly mixed noise.
 *
 * @param counts - Agents per faction, indexed by faction.
 * @param spawnCenters - One spawn center per faction, in arena coordinates.
 * @param radius - Agent radius in arena units.
 * @param speed - Initial speed in arena units per second.
 * @param rng - Seeded generator; the only source of randomness allowed.
 */
export function spawnAgents(
  counts: readonly number[],
  spawnCenters: readonly Vec2[],
  radius: number,
  speed: number,
  rng: Rng,
): Agent[] {
  const agents: Agent[] = [];
  let id = 0;
  counts.forEach((count, factionIndex) => {
    const center = spawnCenters[factionIndex] ?? { x: 0, y: 0 };
    for (let i = 0; i < count; i += 1) {
      let position = { x: center.x, y: center.y };
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const angle = rng.range(0, Math.PI * 2);
        const distance = Math.sqrt(rng.next()) * 210;
        const direction = deterministicSinCos(angle);
        position = {
          x: center.x + direction.cos * distance,
          y: center.y + direction.sin * distance,
        };
        const clear = agents.every(
          (other) =>
            vectorLength(other.position.x - position.x, other.position.y - position.y) >=
            radius * 2.02,
        );
        if (clear) break;
      }
      const heading = deterministicSinCos(rng.range(0, Math.PI * 2));
      agents.push({
        id: id++,
        factionIndex,
        position,
        velocity: { x: heading.cos * speed, y: heading.sin * speed },
        radius,
      });
    }
  });
  return agents;
}

/**
 * Advances every agent by one fixed timestep: gentle steering noise keeps the
 * motion organic, speed relaxes slowly toward the target so collision
 * impulses stay visible, and walls reflect velocity with restitution.
 *
 * @param steering - Radians of random heading change per second.
 */
export function stepAgents(
  agents: Agent[],
  arena: Arena,
  dtSec: number,
  speed: number,
  steering: number,
  rng: Rng,
): void {
  for (const agent of agents) {
    const currentSpeed = vectorLength(agent.velocity.x, agent.velocity.y) || speed;
    const relaxedSpeed = currentSpeed + (speed - currentSpeed) * Math.min(1, dtSec * 0.6);
    const turn = deterministicSinCos(rng.range(-steering, steering) * dtSec);
    const scale = relaxedSpeed / currentSpeed;
    const velocityX = agent.velocity.x * scale;
    const velocityY = agent.velocity.y * scale;
    agent.velocity.x = velocityX * turn.cos - velocityY * turn.sin;
    agent.velocity.y = velocityX * turn.sin + velocityY * turn.cos;
    agent.position.x += agent.velocity.x * dtSec;
    agent.position.y += agent.velocity.y * dtSec;

    if (agent.position.x < agent.radius || agent.position.x > arena.width - agent.radius) {
      agent.velocity.x *= -0.92;
      agent.position.x = clamp(agent.position.x, agent.radius, arena.width - agent.radius);
    }
    if (agent.position.y < agent.radius || agent.position.y > arena.height - agent.radius) {
      agent.velocity.y *= -0.92;
      agent.position.y = clamp(agent.position.y, agent.radius, arena.height - agent.radius);
    }
  }
}

/**
 * Finds overlapping agent pairs with a uniform spatial hash, avoiding the
 * quadratic cost that would make seed mining impractical.
 *
 * @param cellSize - Hash cell size; use at least twice the agent radius.
 * @returns Index pairs [i, j] with i < j whose circles overlap.
 */
export function findOverlaps(agents: readonly Agent[], cellSize: number): Array<[number, number]> {
  const grid = new Map<string, number[]>();
  agents.forEach((agent, index) => {
    const key = `${Math.floor(agent.position.x / cellSize)},${Math.floor(agent.position.y / cellSize)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(index);
    else grid.set(key, [index]);
  });

  const pairs: Array<[number, number]> = [];
  agents.forEach((agent, index) => {
    const cellX = Math.floor(agent.position.x / cellSize);
    const cellY = Math.floor(agent.position.y / cellSize);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const bucket = grid.get(`${cellX + dx},${cellY + dy}`);
        if (!bucket) continue;
        for (const otherIndex of bucket) {
          if (otherIndex <= index) continue;
          const other = agents[otherIndex];
          if (!other) continue;
          const distX = agent.position.x - other.position.x;
          const distY = agent.position.y - other.position.y;
          const minDist = agent.radius + other.radius;
          if (distX * distX + distY * distY < minDist * minDist) {
            pairs.push([index, otherIndex]);
          }
        }
      }
    }
  });
  return pairs;
}

/**
 * A resolved circle collision, reported for gameplay rules and sound.
 */
export interface Collision {
  aIndex: number;
  bIndex: number;
  /** Closing speed along the contact normal, in arena units per second. */
  impactSpeed: number;
  position: Vec2;
}

/**
 * Resolves overlapping circles as equal-mass elastic bodies: positional
 * separation removes interpenetration, and an impulse along the contact
 * normal exchanges momentum with the given restitution. Agents bounce off
 * each other instead of passing through.
 *
 * @param restitution - Bounciness in [0, 1]; 1 is perfectly elastic.
 * @returns Collisions that were approaching, strongest first.
 */
export function resolveCollisions(agents: Agent[], restitution = 0.94): Collision[] {
  const collisions: Collision[] = [];
  for (const [i, j] of findOverlaps(agents, 64)) {
    const a = agents[i];
    const b = agents[j];
    if (!a || !b) continue;
    let dx = b.position.x - a.position.x;
    let dy = b.position.y - a.position.y;
    let distance = vectorLength(dx, dy);
    if (distance === 0) {
      dx = 1;
      dy = 0;
      distance = 1;
    }
    const nx = dx / distance;
    const ny = dy / distance;
    const overlap = a.radius + b.radius - distance;
    if (overlap > 0) {
      const push = overlap / 2;
      a.position.x -= nx * push;
      a.position.y -= ny * push;
      b.position.x += nx * push;
      b.position.y += ny * push;
    }
    const relativeNormalVelocity =
      (b.velocity.x - a.velocity.x) * nx + (b.velocity.y - a.velocity.y) * ny;
    if (relativeNormalVelocity >= 0) continue;
    const impulse = (-(1 + restitution) * relativeNormalVelocity) / 2;
    a.velocity.x -= impulse * nx;
    a.velocity.y -= impulse * ny;
    b.velocity.x += impulse * nx;
    b.velocity.y += impulse * ny;
    collisions.push({
      aIndex: i,
      bIndex: j,
      impactSpeed: -relativeNormalVelocity,
      position: {
        x: (a.position.x + b.position.x) / 2,
        y: (a.position.y + b.position.y) / 2,
      },
    });
  }
  return collisions.sort((x, y) => y.impactSpeed - x.impactSpeed);
}
