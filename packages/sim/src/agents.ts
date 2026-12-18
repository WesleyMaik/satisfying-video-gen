import { clamp, type Rng, type Vec2 } from "@sve/core";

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
      const angle = rng.range(0, Math.PI * 2);
      const distance = Math.sqrt(rng.next()) * 190;
      const heading = rng.range(0, Math.PI * 2);
      agents.push({
        id: id++,
        factionIndex,
        position: {
          x: center.x + Math.cos(angle) * distance,
          y: center.y + Math.sin(angle) * distance,
        },
        velocity: { x: Math.cos(heading) * speed, y: Math.sin(heading) * speed },
        radius,
      });
    }
  });
  return agents;
}

/**
 * Advances every agent by one fixed timestep: gentle steering noise keeps the
 * motion organic, speed is renormalized so energy never decays, and walls
 * reflect velocity.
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
    const heading = Math.atan2(agent.velocity.y, agent.velocity.x);
    const turned = heading + rng.range(-steering, steering) * dtSec;
    agent.velocity.x = Math.cos(turned) * speed;
    agent.velocity.y = Math.sin(turned) * speed;
    agent.position.x += agent.velocity.x * dtSec;
    agent.position.y += agent.velocity.y * dtSec;

    if (agent.position.x < agent.radius || agent.position.x > arena.width - agent.radius) {
      agent.velocity.x *= -1;
      agent.position.x = clamp(agent.position.x, agent.radius, arena.width - agent.radius);
    }
    if (agent.position.y < agent.radius || agent.position.y > arena.height - agent.radius) {
      agent.velocity.y *= -1;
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
