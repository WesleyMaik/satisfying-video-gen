import { fixed, glimpse } from "../beats";
import { defineFormat } from "../contract";
import { drawMergeHud, drawMergeWorld } from "./scene";
import { FLASK } from "../flask";
import { mergeParamsSchema, simulateMerge, type MergeParams, type MergeResult } from "./simulate";

/** Equal balls merge up a ladder defined by the skin's factions, in order. */
export const merge = defineFormat<MergeParams, MergeResult>({
  id: "merge",
  name: "Merge ladder",
  summary: "Equal balls merge into the next one, up to the last.",
  references: ["DhAy2p3tN9E"],
  factions: { min: 6, max: 9 },
  uses: {
    cast: { one: "ball", many: "balls", fields: ["label", "color", "sprite", "eyes"] },
    theme: ["background", "accent", "text", "font", "backdrop"],
    copy: ["title", "winner", "winnerSub", "handle"],
    coldOpen: true,
    voices: true,
  },
  paramsSchema: mergeParamsSchema,
  stage: { x: 0, y: 300, width: 1080, height: 1320 },
  simulate: simulateMerge,
  score: (result) => (result.winner === null ? -Infinity : 50 - Math.abs(result.decidedSec - 38)),

  direct(result, skin) {
    const last = skin.factions[result.tiers - 1]?.label ?? "";
    const { triggerSec, decidedSec } = result;
    return {
      beats: [
        { fromSec: triggerSec - 1.5, toSec: triggerSec - 0.05, speed: 0.6, zoom: 1.22, focus: fixed(FLASK.x, 560), spotlight: 0.25, tension: true, caption: { text: result.stacked ? "ONE MORE*...*" : "SO *CLOSE*..." } },
        { fromSec: triggerSec, toSec: decidedSec + 0.05, speed: 0.4, zoom: 1.12, focus: fixed(FLASK.x, 1000) },
      ],
      shake: { merge: 5, victory: 18 },
      coldOpen: glimpse(triggerSec - 0.5, fixed(FLASK.x, 620), { text: result.stacked ? `1 DROP FROM *${last.toUpperCase()}*` : `ALMOST *${last.toUpperCase()}*`, sub: "watch the whole chain go" }, 1.25),
    };
  },

  drawWorld: drawMergeWorld,
  drawHud: drawMergeHud,
  describe: (result, skin) => ({
    title: `${skin.copy.title.replaceAll("*", "")} ${result.stats.balls} drops to the final form`,
    description: "Two of a kind become the next one up. Guess the last ball before the chain starts.",
    hashtags: ["#merge", "#satisfying", "#geography", "#shorts"],
  }),
});
