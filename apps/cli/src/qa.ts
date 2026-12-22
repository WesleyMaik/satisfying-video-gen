import { spawnSync } from "node:child_process";
import { basename } from "node:path";
import { z } from "zod";

/** Highest true peak platforms re-encode without clipping. */
export const PEAK_LIMIT_DB = -1;

/** Measured facts about one delivered file. */
export interface DeliveryFacts {
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  /** Null when there is no audio stream to measure. */
  loudness: { lufs: number; truePeakDb: number } | null;
}

/** Problems that block posting; empty means the file is ready. */
export function deliveryProblems({ durationSec, width, height, fps, loudness }: DeliveryFacts): string[] {
  const problems: string[] = [];
  if (width !== 1080 || height !== 1920) problems.push(`${width}x${height} is not 1080x1920`);
  if (durationSec < 15 || durationSec > 60) problems.push(`${durationSec.toFixed(1)}s is outside 15-60s`);
  if (fps < 30) problems.push(`${fps} fps is below 30`);
  if (!loudness) problems.push("no audio");
  else {
    if (Math.abs(loudness.lufs + 14) > 2) problems.push(`${loudness.lufs} LUFS is not within -16 to -12`);
    if (loudness.truePeakDb > PEAK_LIMIT_DB) problems.push(`true peak ${loudness.truePeakDb} dBTP is above ${PEAK_LIMIT_DB}`);
  }
  return problems;
}

const probeSchema = z.object({
  streams: z.array(z.object({ codec_type: z.string(), width: z.number().optional(), height: z.number().optional(), avg_frame_rate: z.string() })),
  format: z.object({ duration: z.coerce.number() }),
});

function run(command: string, args: string[]): { stdout: string; stderr: string } {
  const { status, stdout, stderr, error } = spawnSync(command, args, { encoding: "utf8" });
  if (error || status !== 0) throw new Error(`${command} failed: ${error?.message ?? stderr}`);
  return { stdout, stderr };
}

export function measureDelivery(file: string): DeliveryFacts {
  const probe = probeSchema.parse(
    JSON.parse(run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]).stdout),
  );
  const video = probe.streams.find((stream) => stream.codec_type === "video");
  const [numerator = 0, denominator = 1] = (video?.avg_frame_rate ?? "0/1").split("/").map(Number);
  let loudness: DeliveryFacts["loudness"] = null;
  if (probe.streams.some((stream) => stream.codec_type === "audio")) {
    const report = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr;
    const summary = report.slice(report.lastIndexOf("Summary:"));
    loudness = {
      lufs: Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1] ?? NaN),
      truePeakDb: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1] ?? NaN),
    };
  }
  return { durationSec: probe.format.duration, width: video?.width ?? 0, height: video?.height ?? 0, fps: numerator / denominator, loudness };
}

/** Prints the verdict of one file; returns whether it can be posted. */
export function reportDelivery(file: string): boolean {
  const facts = measureDelivery(file);
  const problems = deliveryProblems(facts);
  const { loudness } = facts;
  console.log(
    `${problems.length === 0 ? "PASS" : "FAIL"}\t${basename(file)}\t${facts.durationSec.toFixed(1)}s\t${loudness ? `${loudness.lufs} LUFS\t${loudness.truePeakDb} dBTP` : "silent"}${problems.length ? `\t${problems.join("; ")}` : ""}`,
  );
  return problems.length === 0;
}
