import { getFormat, type RunOptions, type SeedReport, type VideoSpec } from "@sve/formats";
import type { Skin } from "@sve/skins";

/** Seeds outside the 30 to 60 second target need far more drama to rank. */
const lengthPenalty = (videoSec: number): number => 2 * Math.max(0, 30 - videoSec, videoSec - 60);

/**
 * Best first; seeds that never reach an ending are dropped. With `winner`,
 * only runs that contender really wins remain: the seed is chosen, the simulation stays untouched.
 */
export function rankReports(reports: readonly SeedReport[], winner?: number): SeedReport[] {
  return reports
    .filter((report) => Number.isFinite(report.score) && (winner === undefined || report.winner === winner))
    .map((report) => ({ ...report, score: report.score - lengthPenalty(report.videoSec) }))
    .sort((a, b) => b.score - a.score);
}

/** The `index`-th candidate seed of a format, simulated. */
export function mineSeed(spec: RunOptions & Pick<VideoSpec, "format">, skin: Skin, index: number): SeedReport {
  return getFormat(spec.format).evaluate({ ...spec, seed: `${spec.format}-${index}` }, skin);
}

/** Index of a contender by name, whatever the case. */
export function findContender(spec: Pick<VideoSpec, "format" | "params">, skin: Skin, name: string): number {
  const contenders = getFormat(spec.format).contenders(spec, skin);
  const index = contenders.findIndex((contender) => contender.toLowerCase() === name.toLowerCase());
  if (index >= 0) return index;
  throw new Error(contenders.length > 0 ? `No contender "${name}". Choose one of: ${contenders.join(", ")}` : `Format "${spec.format}" has no winner to choose`);
}

/**
 * Simulates `count` candidate seeds and ranks them by drama. This module has
 * no Node imports, so the Studio mines with it in a browser worker.
 */
export function mine(spec: VideoSpec, skin: Skin, count: number, winner?: number): SeedReport[] {
  return rankReports(Array.from({ length: count }, (_, index) => mineSeed(spec, skin, index)), winner);
}
