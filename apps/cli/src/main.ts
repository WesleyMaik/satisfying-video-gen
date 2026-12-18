import { encodeWav, renderEventAudio } from "@sve/audio";
import {
  createBuiltinSkinRegistry,
  describeSwarm,
  mineSwarmSeeds,
  simulateSwarm,
} from "@sve/formats";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Command-line entry point used by humans and agents alike:
 *
 * - `skins` lists registered skins and their audio identities.
 * - `mine --skin <id> --candidates <n> --target <sec>` ranks seeds.
 * - `simulate --skin <id> --seed <seed> --out <dir>` writes summary JSON and
 *   the procedural audio stem for one battle.
 */
function flag(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

const command = process.argv[2] ?? "help";
const registry = createBuiltinSkinRegistry();

if (command === "skins") {
  for (const skin of registry.list()) {
    console.log(
      `${skin.id}\t${skin.name}\taudio=${skin.audio.id}\trightReview=${skin.requiresRightsReview}`,
    );
  }
} else if (command === "mine") {
  const skin = registry.get(flag("skin", "elemental-neon"));
  const candidates = Number(flag("candidates", "40"));
  const target = Number(flag("target", "60"));
  const mined = mineSwarmSeeds(
    { skinId: skin.id, targetDurationSec: target },
    flag("prefix", skin.id),
    candidates,
  );
  for (const entry of mined.slice(0, 10)) {
    const winner =
      entry.winnerFactionIndex !== null
        ? (skin.factions[entry.winnerFactionIndex]?.label ?? "?")
        : "unfinished";
    console.log(
      `${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\twinner=${winner}\tleadChanges=${entry.leadChanges}\tfirstElimination=${entry.firstEliminationSec?.toFixed(1) ?? "-"}s\tcounts=${entry.finalCounts.join("/")}`,
    );
  }
} else if (command === "simulate") {
  const skin = registry.get(flag("skin", "elemental-neon"));
  const seed = flag("seed", `${skin.id}-0`);
  const outDir = flag("out", "out");
  const result = simulateSwarm({ skinId: skin.id }, seed, false);
  const summary = {
    skinId: skin.id,
    seed,
    durationSec: result.durationSec,
    winner:
      result.winnerFactionIndex !== null
        ? (skin.factions[result.winnerFactionIndex]?.label ?? null)
        : null,
    stats: result.stats,
    metadata: describeSwarm(skin, result),
    requiresRightsReview: skin.requiresRightsReview,
  };
  const summaryPath = `${outDir}/${seed}.json`;
  const audioPath = `${outDir}/${seed}.wav`;
  mkdirSync(dirname(summaryPath), { recursive: true });
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(
    audioPath,
    encodeWav(renderEventAudio(result.events, result.durationSec, skin.audio)),
  );
  console.log(JSON.stringify({ ...summary, summaryPath, audioPath }, null, 2));
} else {
  console.log("Usage: cli <skins|mine|simulate> [--skin id] [--seed seed] [--candidates n] [--target sec] [--out dir]");
}
