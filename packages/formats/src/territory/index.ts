import { decisiveBeat, follow, glimpse } from "../beats";
import { defineFormat, everyFaction } from "../contract";
import { drawTerritoryHud, drawTerritoryWorld } from "./scene";
import { BOARD, simulateTerritory, territoryParamsSchema, type TerritoryParams, type TerritoryResult } from "./simulate";

/** First instant a faction holds its smallest share. */
function lowPoint(result: TerritoryResult, owner: number): number {
  let lowestSec = 0;
  let lowest = Infinity;
  for (let timeSec = 0; timeSec < result.decidedSec; timeSec += 0.1) {
    const share = result.shares.sample(timeSec, owner);
    if (share < lowest) [lowest, lowestSec] = [share, timeSec];
  }
  return lowestSec;
}

/** Two balls repaint a shared board, helped by power-ups. */
export const territory = defineFormat<TerritoryParams, TerritoryResult>({
  id: "territory",
  name: "Territory battle",
  summary: "Two balls paint the board and fight for the largest share.",
  references: ["Dg-GCP7TaLi"],
  factions: { min: 2, max: 2 },
  uses: {
    cast: { one: "side", many: "sides", fields: ["label", "color", "sprite", "eyes"] },
    theme: ["background", "accent", "text", "font", "backdrop"],
    copy: ["title", "winner", "handle"],
    coldOpen: true,
  },
  paramsSchema: territoryParamsSchema,
  stage: { x: BOARD.x, y: BOARD.y, width: BOARD.columns * BOARD.cell, height: BOARD.rows * BOARD.cell },
  clock: { style: "both", y: 234 },
  clip: true,
  simulate: simulateTerritory,
  contenders: everyFaction,

  score(result) {
    const comeback = Math.max(0, 0.5 - Number(result.stats.winnerLowestShare));
    return comeback * 170 + Math.min(8, Number(result.stats.leadChanges)) * 4 + Number(result.stats.finalShare) * 20;
  },

  direct(result, skin) {
    const winner = result.winner ?? 0;
    const label = (skin.factions[winner]?.label ?? "").toUpperCase();
    const lowSec = lowPoint(result, winner);
    const low = Math.round(result.shares.sample(lowSec, winner) * 100);
    const comeback = low <= 36;
    const loser = follow(result.balls, (1 - winner) * 3);
    return {
      beats: [
        ...(comeback && lowSec > 2 && lowSec < result.decidedSec - 4
          ? [{ fromSec: lowSec - 0.3, toSec: lowSec + 1.1, speed: 0.45, zoom: 1.7, focus: follow(result.balls, winner * 3), spotlight: 0.55, tension: true, caption: { text: `${label}: ONLY *${low}%*` } }]
          : []),
        decisiveBeat(result.decidedSec, loser, { zoom: 1.6 }),
      ],
      shake: { powerup: 9, eliminate: 16 },
      coldOpen: comeback
        ? glimpse(lowSec, follow(result.balls, winner * 3), { text: `${label}: *${low}%* LEFT`, sub: "nobody comes back from this. right?" }, 1.7)
        : glimpse(result.decidedSec - 0.6, loser, { text: "WHO TAKES IT *ALL*?" }, 1.6),
    };
  },

  drawWorld: drawTerritoryWorld,
  drawHud: drawTerritoryHud,
  describe: (_, skin) => ({
    title: `${skin.factions[0]?.label} vs ${skin.factions[1]?.label}: who takes the board?`,
    description: "Every hit steals a square. Pick a side before the first power-up.",
    hashtags: ["#simulation", "#satisfying", "#versus", "#shorts"],
  }),
});
