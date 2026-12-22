import { fixed, glimpse } from "../beats";
import { defineFormat } from "../contract";
import { drawMathraceHud, drawMathraceWorld } from "./scene";
import { LANES, mathraceParamsSchema, platformY, simulateMathrace, type MathraceParams, type MathraceResult } from "./simulate";

/** Formulas race down a tower of platforms; growth beats a head start, or not. */
export const mathrace = defineFormat<MathraceParams, MathraceResult>({
  id: "mathrace",
  name: "Math race",
  summary: "Formulas race down a tower, breaking platforms.",
  references: ["DgvnCqYNJ9O", "DhEY7RytTKM", "DghYwQJMUKq"],
  factions: { min: 2, max: 8 },
  uses: {
    cast: { one: "lane color", many: "lane colors", fields: ["color"] },
    theme: ["background", "accent", "text", "font", "backdrop"],
    copy: ["title", "winner", "winnerSub", "handle"],
    coldOpen: true,
  },
  paramsSchema: mathraceParamsSchema,
  stage: { x: 40, y: LANES.top, width: 1000, height: LANES.bottom - LANES.top },
  clock: { y: 46 },
  simulate: simulateMathrace,
  contenders: ({ lanes }) => lanes.map(({ label }) => label),

  score(result) {
    if (result.winner === null) return -Infinity;
    const margin = Number(result.stats.marginSec);
    return 60 - margin * 6 + Number(result.stats.leaders) * 6 - (result.stats.winnerLedEarly ? 25 : 0);
  },

  direct(result) {
    const last = platformY(result.platforms.length - 1);
    const lanes = result.lanes.length;
    const winnerX = 175 + ((result.winner ?? 0) * 730) / Math.max(1, lanes - 1);
    const onFinish = fixed((winnerX + 540) / 2, last - 150);
    return {
      beats: [
        {
          fromSec: result.decidedSec - 3, toSec: result.decidedSec + 0.1, speed: 0.75, zoom: 1.45, spotlight: 0.35,
          focus: onFinish, tension: true,
        },
      ],
      shake: { break: 7, victory: 16 },
      coldOpen: glimpse(result.decidedSec - 1.1, onFinish, { text: "WHO BREAKS IT *FIRST*?", sub: "the slowest start can still win" }, 1.6),
    };
  },

  drawWorld: drawMathraceWorld,
  drawHud: drawMathraceHud,
  describe: (result) => ({
    title: `${result.lanes.map((lane) => lane.label).join(" vs ")}: which one wins?`,
    description: "Every broken platform applies the formula again. Call it before the halfway mark.",
    hashtags: ["#math", "#simulation", "#satisfying", "#shorts"],
  }),
});
