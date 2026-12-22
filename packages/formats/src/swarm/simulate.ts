import { createRng, deterministicSinCos, vectorLength, type SimEvent } from "@sve/core";
import { Recording, resolveContacts, type Body } from "@sve/sim";
import { z } from "zod";
import type { SimulationResult } from "../contract";

export const swarmParamsSchema = z.object({
  agentsPerFaction: z.number().int().min(10).max(120).default(60).meta({ title: "Members per team" }),
  speed: z.number().positive().default(310).meta({ title: "Speed" }),
  chainDelaySec: z.number().min(0).default(0.2).meta({ title: "Conversion delay (seconds)", description: "A new convert waits this long before it can convert others." }),
  immunitySec: z.number().min(0).default(0.6).meta({ title: "Protection (seconds)", description: "A new convert cannot be converted again for this long." }),
  aggression: z.number().positive().default(0.9).meta({ title: "Chase", description: "Pull toward prey. Lower values keep teams alive for longer." }),
  fear: z.number().min(0).default(1.35).meta({ title: "Escape", description: "Push away from hunters." }),
  maxSec: z.number().positive().default(75).meta({ title: "Time limit (seconds)" }),
});
export type SwarmParams = z.infer<typeof swarmParamsSchema>;

export const SWARM_STAGE = { x: 50, y: 372, width: 980, height: 1210 };
export const SWARM_SPRITE = 60;
const STEP_SEC = 1 / 60;
const RADIUS = 21;
const TAIL_SEC = 2.8;
const FEAR_RADIUS = 125;
const CHANNELS = 3;

interface Agent extends Body {
  faction: number;
  convertedAt: number;
  prey: number;
  threat: number;
}

/** A stretch in which the eventual winner was nearly extinct. */
export interface LastStand {
  fromSec: number;
  toSec: number;
  /** Agent to follow while it is alone. */
  agent: number;
  survivors: number;
  enemies: number;
}

export interface SwarmResult extends SimulationResult {
  agents: Recording;
  agentCount: number;
  /** Convert events per agent, in order, for flashes. */
  counts: Recording;
  lastStand: LastStand | null;
  finalAgent: number;
}

/** Faction `a` converts faction `b` when b is next in the cycle. */
const beats = (a: number, b: number): boolean => (a + 1) % 3 === b;

function spawn(perFaction: number, speed: number, rng: ReturnType<typeof createRng>): Agent[] {
  // Three lattice camps already touching: the reference starts mid-contact, with no idle second.
  const camps = [
    { x: 0.17, y: 0.72, columns: 6 },
    { x: 0.5, y: 0.2, columns: 9 },
    { x: 0.83, y: 0.72, columns: 6 },
  ];
  const rotation = rng.int(0, 2);
  const agents: Agent[] = [];
  camps.forEach((camp, index) => {
    const faction = (index + rotation) % 3;
    const rows = Math.ceil(perFaction / camp.columns);
    for (let i = 0; i < perFaction; i += 1) {
      const row = Math.floor(i / camp.columns);
      const column = i % camp.columns;
      const heading = deterministicSinCos(rng.range(0, Math.PI * 2));
      agents.push({
        x: SWARM_STAGE.x + camp.x * SWARM_STAGE.width + (column - (camp.columns - 1) / 2) * 46 + (row % 2) * 22 + rng.range(-3, 3),
        y: SWARM_STAGE.y + camp.y * SWARM_STAGE.height + (row - (rows - 1) / 2) * 43 + rng.range(-3, 3),
        vx: heading.cos * speed * 0.3,
        vy: heading.sin * speed * 0.3,
        radius: RADIUS,
        faction,
        convertedAt: -1,
        prey: -1,
        threat: -1,
      });
    }
  });
  return agents;
}

function retarget(agents: Agent[], index: number): void {
  const self = agents[index];
  if (!self) return;
  let preyDistance = Infinity;
  let threatDistance = FEAR_RADIUS * FEAR_RADIUS;
  self.prey = -1;
  self.threat = -1;
  agents.forEach((other, otherIndex) => {
    if (other.faction === self.faction) return;
    const distance = (other.x - self.x) * (other.x - self.x) + (other.y - self.y) * (other.y - self.y);
    if (beats(self.faction, other.faction)) {
      if (distance < preyDistance) {
        preyDistance = distance;
        self.prey = otherIndex;
      }
    } else if (distance < threatDistance) {
      threatDistance = distance;
      self.threat = otherIndex;
    }
  });
}

function steer(agents: Agent[], self: Agent, params: SwarmParams, speed: number, rng: ReturnType<typeof createRng>): void {
  let ax = rng.range(-1, 1) * 0.9;
  let ay = rng.range(-1, 1) * 0.9;
  const pull = (target: Agent | undefined, weight: number): void => {
    if (!target) return;
    const dx = target.x - self.x;
    const dy = target.y - self.y;
    const distance = vectorLength(dx, dy) || 1;
    ax += (dx / distance) * weight;
    ay += (dy / distance) * weight;
  };
  pull(agents[self.prey], params.aggression);
  pull(agents[self.threat], -params.fear);
  const margin = 70;
  const right = SWARM_STAGE.x + SWARM_STAGE.width;
  const bottom = SWARM_STAGE.y + SWARM_STAGE.height;
  if (self.x < SWARM_STAGE.x + margin) ax += 0.8;
  if (self.x > right - margin) ax -= 0.8;
  if (self.y < SWARM_STAGE.y + margin) ay += 0.8;
  if (self.y > bottom - margin) ay -= 0.8;
  self.vx += ax * speed * 5 * STEP_SEC;
  self.vy += ay * speed * 5 * STEP_SEC;
  const current = vectorLength(self.vx, self.vy);
  if (current > speed) {
    self.vx *= speed / current;
    self.vy *= speed / current;
  }
  self.x = Math.min(right - 26, Math.max(SWARM_STAGE.x + 26, self.x + self.vx * STEP_SEC));
  self.y = Math.min(bottom - 28, Math.max(SWARM_STAGE.y + 28, self.y + self.vy * STEP_SEC));
}

/** Three factions hunt each other in a cycle until one remains. */
export function simulateSwarm(params: SwarmParams, seed: string): SwarmResult {
  const rng = createRng(seed);
  const agents = spawn(params.agentsPerFaction, params.speed, rng);
  const recording = new Recording(STEP_SEC);
  const countRecording = new Recording(STEP_SEC);
  const events: SimEvent[] = [];
  const counts = [params.agentsPerFaction, params.agentsPerFaction, params.agentsPerFaction];
  const stands: LastStand[] = [];
  const open: Array<LastStand | null> = [null, null, null];
  let winner: number | null = null;
  let decidedSec = params.maxSec;
  let leader = 0;
  let leadChanges = 0;
  let finalAgent = 0;

  for (let step = 0; ; step += 1) {
    const timeSec = step * STEP_SEC;
    recording.push(agents.flatMap((agent) => [agent.x, agent.y, agent.faction]));
    countRecording.push(counts);
    if (winner !== null ? timeSec >= decidedSec + TAIL_SEC : timeSec >= params.maxSec) break;

    agents.forEach((agent, index) => {
      if ((step + index) % 6 === 0) retarget(agents, index);
      steer(agents, agent, params, winner === null ? params.speed : params.speed * 0.5, rng);
    });

    for (const contact of resolveContacts(agents, RADIUS * 2, 0.2)) {
      const a = agents[contact.a];
      const b = agents[contact.b];
      if (!a || !b || a.faction === b.faction) continue;
      const hunterIsA = beats(a.faction, b.faction);
      const hunter = hunterIsA ? a : b;
      const prey = hunterIsA ? b : a;
      if (timeSec - prey.convertedAt < params.immunitySec || timeSec - hunter.convertedAt < params.chainDelaySec) continue;
      const lost = prey.faction;
      counts[lost] = (counts[lost] ?? 0) - 1;
      counts[hunter.faction] = (counts[hunter.faction] ?? 0) + 1;
      prey.faction = hunter.faction;
      prey.convertedAt = timeSec;
      finalAgent = hunterIsA ? contact.b : contact.a;
      events.push({
        timeSec, type: "convert", x: prey.x, y: prey.y,
        intensity: 0.5, actor: hunter.faction, target: lost, value: finalAgent,
      });
      if (counts[lost] === 0) {
        const alive = counts.filter((count) => count > 0).length;
        events.push({ timeSec, type: "eliminate", x: prey.x, y: prey.y, intensity: 1, target: lost });
        if (alive === 1) {
          winner = hunter.faction;
          decidedSec = timeSec;
          events.push({ timeSec, type: "victory", intensity: 1, actor: winner });
        }
      }
    }

    counts.forEach((count, faction) => {
      const current = open[faction];
      if (count === current?.survivors) {
        current.toSec = timeSec;
        return;
      }
      // Any change starts a new stand, so its caption is true from first to last frame.
      const stand = count === 0 || count > 2 ? null : {
        fromSec: timeSec,
        toSec: timeSec,
        agent: agents.findIndex((agent) => agent.faction === faction),
        survivors: count,
        enemies: agents.length - count,
      };
      open[faction] = stand;
      if (stand) stands.push(stand);
    });
    const nowLeading = counts.indexOf(Math.max(...counts));
    if (nowLeading !== leader) {
      leader = nowLeading;
      leadChanges += 1;
    }
  }

  const factionAt = (stand: LastStand): number => recording.at(stand.fromSec)[stand.agent * CHANNELS + 2] ?? -1;
  const lastStand =
    stands
      .filter((stand) => winner !== null && factionAt(stand) === winner && stand.toSec - stand.fromSec > 0.8)
      .sort((a, b) => a.survivors - b.survivors || b.toSec - b.fromSec - (a.toSec - a.fromSec))[0] ?? null;

  return {
    durationSec: recording.length * STEP_SEC - STEP_SEC,
    decidedSec,
    events,
    winner,
    stats: {
      winner,
      leadChanges,
      conversions: events.filter((event) => event.type === "convert").length,
      lastStandSurvivors: lastStand?.survivors ?? null,
      lastStandSec: lastStand ? lastStand.toSec - lastStand.fromSec : null,
      decidedSec,
    },
    agents: recording,
    agentCount: agents.length,
    counts: countRecording,
    lastStand,
    finalAgent,
  };
}
