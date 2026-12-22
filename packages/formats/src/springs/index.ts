import { fixed, glimpse } from "../beats";
import { defineFormat } from "../contract";
import { drawSpringsHud, drawSpringsWorld } from "./scene";
import { RING, simulateSprings, springsParamsSchema, type SpringsParams, type SpringsResult } from "./simulate";

const center = fixed(RING.x, RING.y);

/** Eggs swing between rainbow springs and draw ever more complex figures. */
export const springs = defineFormat<SpringsParams, SpringsResult>({
  id: "springs",
  name: "Spring ring",
  summary: "Balls swing between springs and draw hypnotic figures.",
  references: ["DfHX-emo5Dy"],
  factions: { min: 1, max: 1 },
  uses: {
    cast: { one: "ball", many: "balls", fields: ["color", "sprite", "eyes"] },
    theme: ["background", "accent", "text", "font", "backdrop"],
    copy: ["title", "subtitle", "handle"],
    coldOpen: true,
  },
  paramsSchema: springsParamsSchema,
  stage: { x: 0, y: 435, width: 1080, height: 1000 },
  simulate: simulateSprings,
  score: (result) => 40 + String(result.stats.figures).length * 2 - Math.abs(result.durationSec - 42),

  direct(result) {
    const { decidedSec, periodSec } = result;
    return {
      beats: [
        { fromSec: decidedSec - periodSec * 1.4, toSec: decidedSec + 0.04, speed: 0.62, freezeSec: 0.45, freezeAtSec: decidedSec - 0.03, zoom: 1.32, focus: center, spotlight: 0.4, tension: true },
      ],
      shake: { victory: 26 },
      coldOpen: glimpse(decidedSec - periodSec * 6, center, { text: "IT STARTED WITH *ONE EGG*", sub: "wait for what they draw" }, 1.15),
    };
  },

  drawWorld: drawSpringsWorld,
  drawHud: drawSpringsHud,
  describe: (result) => ({
    title: "The egg adds two springs every round trip",
    description: `${result.stats.springs} springs later it stops looking like physics. Which figure was your favorite?`,
    hashtags: ["#satisfying", "#physics", "#oddlysatisfying", "#shorts"],
  }),
});
