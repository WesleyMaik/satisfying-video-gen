import { getFormat, type RunOptions, type SeedReport, type VideoSpec } from "@sve/formats";
import type { Skin } from "@sve/skins";

/** Seeds outside the 30 to 60 second target need far more drama to rank. */
const lengthPenalty = (videoSec: number): number => 2 * Math.max(0, 30 - videoSec, videoSec - 60);

/** Best first; seeds that never reach an ending are dropped. */
export function rankReports(reports: readonly SeedReport[]): SeedReport[] {
  return reports
    .filter((report) => Number.isFinite(report.score))
    .map((report) => ({ ...report, score: report.score - lengthPenalty(report.videoSec) }))
    .sort((a, b) => b.score - a.score);
}

/** The `index`-th candidate seed of a format, simulated. */
export function mineSeed(spec: RunOptions & Pick<VideoSpec, "format">, skin: Skin, index: number): SeedReport {
  return getFormat(spec.format).evaluate({ ...spec, seed: `${spec.format}-${index}` }, skin);
}

/**
 * Simulates `count` candidate seeds and ranks them by drama. This module has
 * no Node imports, so the Studio mines with it in a browser worker.
 */
export function mine(spec: VideoSpec, skin: Skin, count: number): SeedReport[] {
  return rankReports(Array.from({ length: count }, (_, index) => mineSeed(spec, skin, index)));
}
