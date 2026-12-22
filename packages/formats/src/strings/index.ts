import { decisiveBeat, follow, glimpse } from "../beats";
import { defineFormat, everyFaction } from "../contract";
import { drawStringsHud, drawStringsWorld } from "./scene";
import { ARENA, simulateStrings, stringsParamsSchema, type StringsParams, type StringsResult } from "./simulate";

const byElimination = (result: StringsResult) =>
  result.outSec.map((sec, index) => ({ sec, index })).filter((entry) => Number.isFinite(entry.sec)).sort((a, b) => b.sec - a.sec);

/** Orbs collect strings from the wall; crossing a rival cuts them. Last with strings wins. */
export const strings = defineFormat<StringsParams, StringsResult>({
  id: "strings",
  name: "String battle royale",
  summary: "Balls in a ring cut each other's strings until one is left.",
  references: ["DgsJtVnOcWG"],
  factions: { min: 3, max: 10 },
  uses: {
    cast: { one: "fighter", many: "fighters", fields: ["label", "color", "sprite", "eyes"] },
    theme: ["background", "arena", "accent", "text", "font", "backdrop"],
    copy: ["title", "subtitle", "winner", "winnerSub", "handle"],
    coldOpen: true,
  },
  paramsSchema: stringsParamsSchema,
  stage: { x: ARENA.x - ARENA.radius, y: ARENA.y - ARENA.radius, width: ARENA.radius * 2, height: ARENA.radius * 2 },
  simulate: simulateStrings,
  contenders: everyFaction,

  score(result) {
    if (result.winner === null) return -Infinity;
    const duel = byElimination(result);
    const finalDuelSec = (duel[0]?.sec ?? 0) - (duel[1]?.sec ?? 0);
    const clutch = Math.max(0, 25 - Number(result.stats.lowestOfWinner ?? 25));
    const earlyMassacre = result.outSec.filter((sec) => sec < 4).length;
    return clutch * 1.6 + Math.min(12, finalDuelSec) * 2 - earlyMassacre * 10;
  },

  direct(result, skin) {
    const [last, previous] = byElimination(result);
    if (!last || !previous) return { beats: [] };
    const loser = follow(result.orbs, last.index * 2);
    const labels = [result.winner ?? 0, last.index].map((index) => (skin.factions[index]?.label ?? "").toUpperCase());
    return {
      beats: [
        ...(last.sec - previous.sec > 3
          ? [{
              fromSec: previous.sec + 0.15, toSec: previous.sec + 1.7, speed: 0.6, zoom: 1.25, tension: true,
              focus: follow(result.orbs, (result.winner ?? 0) * 2), spotlight: 0.4, caption: { text: "FINAL *2*" },
            }]
          : []),
        decisiveBeat(last.sec, loser, { zoom: 2, spotlight: 0.5 }),
      ],
      shake: { eliminate: 18, cut: 3 },
      coldOpen: glimpse(last.sec - 0.45, loser, { text: `*${labels[0]}* or *${labels[1]}*?`, sub: "only one keeps its strings" }, 1.9),
    };
  },

  drawWorld: drawStringsWorld,
  drawHud: drawStringsHud,
  describe: (_, skin) => ({
    title: `${skin.factions.length} fighters, last one with strings wins`,
    description: "Every wall hit adds strings. Every crossing cuts them. Who did you pick?",
    hashtags: ["#simulation", "#battleroyale", "#satisfying", "#shorts"],
  }),
});
