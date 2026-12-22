import { decisiveBeat, follow, glimpse } from "../beats";
import { defineFormat, everyFaction } from "../contract";
import { drawMazeHud, drawMazeWorld, MAZE_ASSETS } from "./scene";
import { WATER_FRAMES } from "./water";
import { BOARD, mazeParamsSchema, simulateMaze, TILE, type MazeParams, type MazeResult } from "./simulate";

const eliminations = (result: MazeResult) =>
  result.outSec.map((sec, index) => ({ sec, index })).filter(({ sec }) => Number.isFinite(sec)).sort((a, b) => b.sec - a.sec);

/** Square racers flee a rising flood toward a knife. */
export const maze = defineFormat<MazeParams, MazeResult>({
  id: "maze",
  name: "Flooded maze",
  summary: "Racers escape a maze while the water rises.",
  references: ["DgSlQLgzoZ8"],
  factions: { min: 4, max: 9 },
  uses: {
    cast: { one: "racer", many: "racers", fields: ["label", "color", "sprite"] },
    theme: ["background", "arena", "accent", "text", "font", "backdrop"],
    copy: ["title", "winner", "winnerSub", "handle"],
    coldOpen: true,
  },
  paramsSchema: mazeParamsSchema,
  stage: { x: BOARD.x, y: BOARD.y, width: 20 * TILE, height: 26 * TILE },
  clip: true,
  simulate: simulateMaze,
  contenders: everyFaction,

  score(result) {
    if (result.winner === null) return -Infinity;
    const outs = eliminations(result);
    const spread = new Set(outs.map(({ sec }) => Math.floor(sec / 4))).size;
    const early = outs.filter(({ sec }) => sec < 5).length;
    return spread * 7 + Math.min(4, Number(result.stats.stabbed)) * 6 - early * 6 - Math.abs(result.decidedSec - 36) * 0.8;
  },

  direct(result) {
    const [last, previous] = eliminations(result);
    if (!last || !previous || result.winner === null) return { beats: [] };
    const victim = follow(result.racers, last.index * 2);
    const survivor = follow(result.racers, result.winner * 2);
    return {
      beats: [
        ...(last.sec - previous.sec > 3
          ? [{ fromSec: previous.sec + 0.2, toSec: previous.sec + 1.9, speed: 0.55, zoom: 1.7, focus: survivor, spotlight: 0.45, tension: true, caption: { text: "FINAL *2*" } }]
          : []),
        decisiveBeat(last.sec, victim, { zoom: 1.9, spotlight: 0.45 }),
      ],
      shake: { eliminate: 14 },
      coldOpen: glimpse(last.sec - 0.4, victim, { text: `${result.outSec.length} WENT IN. *1* GETS OUT.`, sub: "pick a color now" }, 1.8),
    };
  },

  assets: ({ waterLook }) => (waterLook === "textured" ? [...MAZE_ASSETS, WATER_FRAMES] : MAZE_ASSETS),
  drawWorld: drawMazeWorld,
  drawHud: drawMazeHud,
  describe: (_, skin) => ({
    title: `${skin.factions.length} squares, one flood, one knife`,
    description: "Pick a color before the water moves. Did yours make it to the last room?",
    hashtags: ["#simulation", "#maze", "#survival", "#shorts"],
  }),
});
