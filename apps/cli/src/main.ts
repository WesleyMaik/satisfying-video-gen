import { encodeWav, renderEventAudio } from "@sve/audio";
import {
  createBuiltinSkinRegistry,
  describeDice,
  describeExponential,
  describeFlag,
  describeMathRace,
  describeMaze,
  describeMerge,
  describeOrb,
  describeSprings,
  describeSwarm,
  describeTerritory,
  mineDiceSeeds,
  mineExponentialSeeds,
  mineFlagSeeds,
  mineMathRaceSeeds,
  mineMazeSeeds,
  mineMergeSeeds,
  mineOrbSeeds,
  mineSpringsSeeds,
  mineSwarmSeeds,
  mineTerritorySeeds,
  simulateDice,
  simulateExponential,
  simulateFlag,
  simulateMathRace,
  simulateMaze,
  simulateMerge,
  simulateOrb,
  simulateSprings,
  simulateSwarm,
  simulateTerritory,
  type Skin,
} from "@sve/formats";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { runQa } from "./qa.js";

/**
 * Command-line entry point used by humans and agents alike:
 *
 * - `formats` lists implemented formats.
 * - `skins` lists registered skins and their audio identities.
 * - `mine --format <id> --skin <id> --candidates <n> --target <sec>` ranks seeds.
 * - `simulate --format <id> --skin <id> --seed <seed> --out <dir>` writes
 *   summary JSON and the procedural audio stem for one battle.
 * - `qa [--contact-sheets <dir>] <file.mp4>...` gates rendered previews on
 *   9:16, duration, fps, loudness and true peak; exits 1 on any failure.
 */
function flag(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? (process.argv[index + 1] ?? fallback) : fallback;
}

const FORMATS = ["swarm", "merge", "orb", "territory", "springs", "flag", "dice", "exponential", "maze", "mathrace"] as const;
type FormatId = (typeof FORMATS)[number];

function formatFlag(): FormatId {
  const value = flag("format", "swarm");
  if (!(FORMATS as readonly string[]).includes(value)) {
    throw new Error(`Unknown format: ${value}. Expected one of ${FORMATS.join(", ")}`);
  }
  return value as FormatId;
}

const command = process.argv[2] ?? "help";
const registry = createBuiltinSkinRegistry();

if (command === "formats") {
  for (const format of FORMATS) console.log(format);
} else if (command === "skins") {
  for (const skin of registry.list()) {
    console.log(
      `${skin.id}\t${skin.name}\taudio=${skin.audio.id}\trightReview=${skin.requiresRightsReview}`,
    );
  }
} else if (command === "mine") {
  const format = formatFlag();
  const skin = registry.get(flag("skin", format === "orb" ? "world-leaders" : format === "maze" ? "meme-arena" : "elemental-neon"));
  const candidates = Number(flag("candidates", "40"));
  const target = Number(flag("target", "60"));
  const prefix = flag("prefix", `${format}-${skin.id}`);
  if (format === "swarm") {
    const mined = mineSwarmSeeds({ skinId: skin.id, targetDurationSec: target }, prefix, candidates);
    for (const entry of mined.slice(0, 10)) {
      const winner =
        entry.winnerFactionIndex !== null
          ? (skin.factions[entry.winnerFactionIndex]?.label ?? "?")
          : "unfinished";
      console.log(
        `${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\twinner=${winner}\tleadChanges=${entry.leadChanges}\tfirstElimination=${entry.firstEliminationSec?.toFixed(1) ?? "-"}s\tcounts=${entry.finalCounts.join("/")}`,
      );
    }
  } else if (format === "merge") {
    const mined = mineMergeSeeds({ skinId: skin.id, targetDurationSec: target }, prefix, candidates);
    for (const entry of mined.slice(0, 10)) {
      console.log(
        `${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\tmaxTier=${entry.maxTier}\tmerges=${entry.merges}\tfinalForm=${entry.reachedFinalForm}`,
      );
    }
  } else if (format === "orb") {
    const mined = mineOrbSeeds({ skinId: skin.id, targetDurationSec: target }, prefix, candidates);
    for (const entry of mined.slice(0, 10)) {
      console.log(
        `${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\twinner=${entry.winnerIndex ?? "-"}\teliminations=${entry.eliminations}\tfirstElimination=${entry.firstEliminationSec?.toFixed(1) ?? "-"}s`,
      );
    }
  } else if (format === "springs" || format === "flag" || format === "dice" || format === "exponential" || format === "maze" || format === "mathrace") {
    const miners = {
      springs: mineSpringsSeeds,
      flag: mineFlagSeeds,
      dice: mineDiceSeeds,
      exponential: mineExponentialSeeds,
      maze: mineMazeSeeds,
      mathrace: mineMathRaceSeeds,
    } as const;
    const mined = miners[format]({ skinId: skin.id, targetDurationSec: target }, prefix, candidates);
    for (const entry of mined.slice(0, 10)) {
      console.log(`${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\t${JSON.stringify(entry)}`);
    }
  } else {
    const mined = mineTerritorySeeds(
      { skinId: skin.id, targetDurationSec: target },
      prefix,
      candidates,
    );
    for (const entry of mined.slice(0, 10)) {
      console.log(
        `${entry.seed}\tscore=${entry.score.toFixed(1)}\tduration=${entry.durationSec.toFixed(1)}s\twinner=${entry.winnerFactionIndex}\tpercents=${entry.finalPercents.map((value) => value.toFixed(1)).join("/")}\tleadChanges=${entry.leadChanges}\tpowerUps=${entry.powerUpsCollected}`,
      );
    }
  }
} else if (command === "simulate") {
  const format = formatFlag();
  const skin: Skin = registry.get(flag("skin", format === "orb" ? "world-leaders" : format === "maze" ? "meme-arena" : "elemental-neon"));
  const seed = flag("seed", `${format}-${skin.id}-0`);
  const outDir = flag("out", "out");

  const run = (): {
    durationSec: number;
    events: Parameters<typeof renderEventAudio>[0];
    summary: Record<string, unknown>;
  } => {
    if (format === "merge") {
      const result = simulateMerge({ skinId: skin.id }, seed, false);
      return {
        durationSec: result.durationSec,
        events: result.events,
        summary: {
          winnerTier: result.winnerTier,
          reachedFinalForm: result.reachedFinalForm,
          stats: result.stats,
          metadata: describeMerge(skin, result),
        },
      };
    }
    if (format === "orb") {
      const result = simulateOrb({ skinId: skin.id }, seed, false);
      return {
        durationSec: result.durationSec,
        events: result.events,
        summary: {
          winnerIndex: result.winnerIndex,
          stats: result.stats,
          metadata: describeOrb(skin, result),
        },
      };
    }
    if (format === "territory") {
      const result = simulateTerritory({ skinId: skin.id }, seed, false);
      return {
        durationSec: result.durationSec,
        events: result.events,
        summary: {
          winner:
            skin.factions[result.winnerFactionIndex]?.label ?? result.winnerFactionIndex,
          stats: result.stats,
          metadata: describeTerritory(skin, result),
        },
      };
    }
    if (format === "springs" || format === "flag" || format === "dice" || format === "exponential" || format === "maze" || format === "mathrace") {
      const simulators = {
        springs: simulateSprings,
        flag: simulateFlag,
        dice: simulateDice,
        exponential: simulateExponential,
        maze: simulateMaze,
        mathrace: simulateMathRace,
      } as const;
      const describers = {
        springs: describeSprings,
        flag: describeFlag,
        dice: describeDice,
        exponential: describeExponential,
        maze: describeMaze,
        mathrace: describeMathRace,
      } as const;
      const result = simulators[format]({ skinId: skin.id }, seed, false) as {
        durationSec: number;
        events: Parameters<typeof renderEventAudio>[0];
        stats: Record<string, unknown>;
      };
      return {
        durationSec: result.durationSec,
        events: result.events,
        summary: {
          stats: result.stats,
          metadata: (describers[format] as (skin: Skin, result: never) => unknown)(skin, result as never),
        },
      };
    }
    const result = simulateSwarm({ skinId: skin.id }, seed, false);
    return {
      durationSec: result.durationSec,
      events: result.events,
      summary: {
        winner:
          result.winnerFactionIndex !== null
            ? (skin.factions[result.winnerFactionIndex]?.label ?? null)
            : null,
        stats: result.stats,
        metadata: describeSwarm(skin, result),
      },
    };
  };

  const { durationSec: simDurationSec, events: simEvents, summary: formatSummary } = run();
  const directorOffsetSec = format === "swarm" ? 0 : 2.2;
  const durationSec = simDurationSec + directorOffsetSec;
  const events =
    directorOffsetSec === 0
      ? simEvents
      : [
          { timeSec: 0.12, type: "story" as const, intensity: 1, label: "HOW DID WE GET HERE?" },
          { timeSec: 1.45, type: "milestone" as const, intensity: 0.9, label: "REWIND" },
          ...simEvents.map((event) => ({ ...event, timeSec: event.timeSec + directorOffsetSec })),
        ];
  const summary = {
    format,
    skinId: skin.id,
    seed,
    durationSec,
    ...formatSummary,
    requiresRightsReview: skin.requiresRightsReview,
  };
  const summaryPath = `${outDir}/${seed}.json`;
  const audioPath = `${outDir}/${seed}.wav`;
  mkdirSync(dirname(summaryPath), { recursive: true });
  writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(audioPath, encodeWav(renderEventAudio(events, durationSec, skin.audio)));
  console.log(JSON.stringify({ ...summary, summaryPath, audioPath }, null, 2));
} else if (command === "qa") {
  const args = process.argv.slice(3);
  const sheetIndex = args.indexOf("--contact-sheets");
  const sheetDir = sheetIndex >= 0 ? args[sheetIndex + 1] : undefined;
  const files = args.filter(
    (arg, i) => !arg.startsWith("--") && (sheetIndex < 0 || i !== sheetIndex + 1),
  );
  if (files.length === 0) throw new Error("qa needs at least one video file");
  const { verdicts, sheets } = runQa(files, sheetDir);
  for (const verdict of verdicts) {
    const f = verdict.facts;
    console.log(
      `${verdict.ok ? "PASS" : "FAIL"}\t${verdict.file}\t${f.width}x${f.height}\t${f.fps}fps\t${f.durationSec.toFixed(1)}s\t${f.integratedLufs?.toFixed(1) ?? "?"} LUFS\t${f.truePeakDbtp?.toFixed(2) ?? "?"} dBTP` +
        (verdict.failures.length ? `\n  failures: ${verdict.failures.join("; ")}` : "") +
        (verdict.warnings.length ? `\n  warnings: ${verdict.warnings.join("; ")}` : ""),
    );
  }
  for (const sheet of sheets) console.log(`contact-sheet\t${sheet}`);
  if (verdicts.some((verdict) => !verdict.ok)) process.exitCode = 1;
} else {
  console.log(
    "Usage: cli <formats|skins|mine|simulate|qa> [--format swarm|merge|orb|territory|springs|flag|dice|exponential|maze|mathrace] [--skin id] [--seed seed] [--candidates n] [--target sec] [--out dir] [files...]",
  );
}
