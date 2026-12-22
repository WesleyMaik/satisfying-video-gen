import { defineFormat, everyFaction } from "../contract";
import { drawSwarmHud, drawSwarmWorld } from "./scene";
import { simulateSwarm, SWARM_STAGE, swarmParamsSchema, type SwarmParams, type SwarmResult } from "./simulate";

/** Three factions convert each other in a rock-paper-scissors cycle. */
export const swarm = defineFormat<SwarmParams, SwarmResult>({
  id: "swarm",
  name: "Swarm conversion battle",
  summary: "Three teams convert each other, like rock, paper, scissors.",
  references: ["DgQx5BhyGSp", "Dg8RxzSBj6S", "Df1UvSrMw-K", "DhDO_T5yjlL"],
  factions: { min: 3, max: 3 },
  uses: {
    cast: { one: "team", many: "teams", fields: ["label", "color", "sprite", "eyes"] },
    theme: ["background", "arena", "accent", "text", "font", "backdrop"],
    copy: ["title", "subtitle", "winner", "winnerSub", "handle"],
    coldOpen: true,
  },
  paramsSchema: swarmParamsSchema,
  stage: SWARM_STAGE,
  clip: true,
  simulate: simulateSwarm,
  contenders: everyFaction,

  score(result) {
    if (result.winner === null) return -Infinity;
    const stand = result.lastStand;
    const clutch = stand ? (stand.survivors === 1 ? 45 : 25) + Math.min(10, (stand.toSec - stand.fromSec) * 3) : 0;
    const leads = Math.min(14, Number(result.stats.leadChanges)) * 2;
    return clutch + leads - Math.abs(result.decidedSec - 30) * 1.4;
  },

  direct(result, skin) {
    const agentAt = (index: number) => (simSec: number) => ({
      x: result.agents.sample(simSec, index * 3),
      y: result.agents.sample(simSec, index * 3 + 1),
    });
    const beats = [];
    const stand = result.lastStand;
    const label = result.winner === null ? "" : (skin.factions[result.winner]?.label ?? "").toUpperCase();
    if (stand) {
      beats.push({
        fromSec: stand.fromSec,
        toSec: Math.min(stand.toSec, stand.fromSec + 2.6),
        speed: 0.5,
        zoom: 2.5,
        focus: agentAt(stand.agent),
        spotlight: 0.7,
        tension: true,
        caption: { text: `ONLY *${stand.survivors} ${label}* LEFT!` },
      });
    }
    if (result.winner !== null) {
      beats.push({
        fromSec: result.decidedSec - 0.55,
        toSec: result.decidedSec + 0.12,
        speed: 0.3,
        zoom: 1.7,
        focus: agentAt(result.finalAgent),
        spotlight: 0.3,
      });
    }
    return {
      beats,
      shake: { eliminate: 14 },
      ...(stand && {
        coldOpen: {
          atSec: stand.fromSec + (stand.toSec - stand.fromSec) * 0.35,
          holdSec: 1.9,
          zoom: 2.7,
          focus: agentAt(stand.agent),
          caption: { text: `*${stand.survivors}* vs *${stand.enemies}*`, sub: `last ${label.toLowerCase()} standing` },
          rewindCaption: { text: "HOW DID IT GET HERE?", sub: "rewinding..." },
        },
      }),
    };
  },

  drawWorld: drawSwarmWorld,
  drawHud: drawSwarmHud,

  describe(result, skin) {
    const names = skin.factions.map((faction) => faction.label).join(" vs ");
    return {
      title: `${names}: who wins?`,
      description: result.lastStand ? "It came down to the very last one. Did you call it?" : "Pick your side before it starts.",
      hashtags: ["#satisfying", "#simulation", "#whowins", "#shorts"],
    };
  },
});
