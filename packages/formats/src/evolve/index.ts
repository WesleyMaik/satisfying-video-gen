import { fixed } from "../beats";
import { defineFormat } from "../contract";
import { FLASK } from "../flask";
import { drawEvolveHud, drawEvolveWorld } from "./scene";
import { evolveParamsSchema, HOLD_SEC, simulateEvolve, type EvolveParams, type EvolveResult } from "./simulate";

/** Characters fall into a flask; two equal forms become the next one. */
export const evolve = defineFormat<EvolveParams, EvolveResult>({
  id: "evolve",
  name: "Character evolution",
  summary: "Characters fall into a flask; two equal ones evolve.",
  references: ["DhN-agwnYUb"],
  factions: { min: 5, max: 7 },
  uses: {
    cast: { one: "evolution", many: "evolutions", fields: ["label", "color", "sprite", "eyes"] },
    theme: ["background", "arena", "accent", "font", "backdrop"],
    copy: ["title", "subtitle", "winner", "handle"],
    voices: true,
  },
  paramsSchema: evolveParamsSchema,
  stage: { x: 0, y: 300, width: 1080, height: 1320 },
  simulate: simulateEvolve,

  score(result) {
    if (result.winner === null) return -Infinity;
    const gaps = result.reachedSec.slice(1).map((sec, i) => sec - (result.reachedSec[i] ?? 0));
    // A pair of the last-but-one form waiting on screen is the best suspense.
    const rivals = result.fighters.filter(({ tier }) => tier === result.tiers - 2);
    const suspense = Math.min(5, result.decidedSec - Math.max(0, ...rivals.map(({ fromSec }) => fromSec)));
    return 40 + suspense * 5 - Math.max(...gaps) * 0.8 - Math.abs(result.decidedSec - 44);
  },

  // The question is whether the last form appears, so no cold open spoils it.
  direct(result) {
    const decided = result.decidedSec;
    return {
      beats: result.winner === null ? [] : [
        { fromSec: decided - 0.9, toSec: decided, speed: 0.4, zoom: 1.12, focus: fixed(FLASK.x, FLASK.y + 120), spotlight: 0.2, tension: true },
        { fromSec: decided + HOLD_SEC - 0.05, toSec: decided + HOLD_SEC + 0.1, speed: 0.5, freezeSec: 0.12 },
      ],
      shake: { merge: 4, break: 26 },
    };
  },

  drawWorld: drawEvolveWorld,
  drawHud: drawEvolveHud,
  describe: (result, skin) => ({
    title: `${skin.copy.subtitle} ${skin.copy.title}`.replaceAll("*", ""),
    description: `${result.tiers} forms, ${result.stats.dropped} drops. Which form is the best? Sound on, the voice changes with every one.`,
    hashtags: ["#evolution", "#merge", "#satisfying", "#anime", "#shorts"],
  }),
});
