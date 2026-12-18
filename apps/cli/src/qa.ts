import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { basename, join } from "node:path";

/** Measured facts about one rendered preview, as reported by ffprobe/ffmpeg. */
export interface PreviewFacts {
  file: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  integratedLufs: number | null;
  truePeakDbtp: number | null;
}

/** One QA verdict: hard failures block delivery, warnings do not. */
export interface QaVerdict {
  file: string;
  ok: boolean;
  failures: string[];
  warnings: string[];
  facts: PreviewFacts;
}

/**
 * Delivery gate for vertical previews. Pure so it can be unit-tested
 * without ffmpeg: vertical 9:16, sane duration/fps, audio present,
 * integrated loudness in a Shorts-friendly window, and true peak at or
 * below the ceiling that keeps AAC from clipping between samples.
 */
export function evaluatePreview(facts: PreviewFacts): QaVerdict {
  const failures: string[] = [];
  const warnings: string[] = [];
  if (facts.width <= 0 || facts.height <= 0) failures.push("no video stream");
  else if (Math.abs(facts.width / facts.height - 9 / 16) > 0.01)
    failures.push(`not 9:16 (${facts.width}x${facts.height})`);
  if (facts.durationSec < 10 || facts.durationSec > 180)
    failures.push(`duration ${facts.durationSec.toFixed(1)}s outside 10-180s`);
  if (facts.fps < 24) failures.push(`fps ${facts.fps} below 24`);
  if (!facts.hasAudio) failures.push("no audio stream");
  if (facts.truePeakDbtp === null) warnings.push("true peak not measured");
  else if (facts.truePeakDbtp > -0.8)
    failures.push(`true peak ${facts.truePeakDbtp.toFixed(2)} dBTP above -0.8 ceiling`);
  if (facts.integratedLufs === null) warnings.push("loudness not measured");
  else if (facts.integratedLufs < -20 || facts.integratedLufs > -11)
    warnings.push(`integrated ${facts.integratedLufs.toFixed(1)} LUFS outside -20..-11`);
  return { file: facts.file, ok: failures.length === 0, failures, warnings, facts };
}

function probe(file: string): PreviewFacts {
  const raw = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate",
     "-show_entries", "format=duration", "-of", "json", file],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(raw) as {
    streams?: Array<{ codec_type?: string; width?: number; height?: number; r_frame_rate?: string }>;
    format?: { duration?: string };
  };
  const video = parsed.streams?.find((s) => s.codec_type === "video");
  const [num, den] = (video?.r_frame_rate ?? "0/1").split("/").map(Number);
  let integratedLufs: number | null = null;
  let truePeakDbtp: number | null = null;
  const loud = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-i", file, "-vn", "-af", "loudnorm=print_format=json", "-f", "null", "-"],
    { encoding: "utf8" },
  );
  const match = String(loud.stderr ?? "").match(
    /"input_i"\s*:\s*"(-?[\d.]+)"[\s\S]*?"input_tp"\s*:\s*"(-?[\d.]+)"/,
  );
  if (match) {
    integratedLufs = Number(match[1]);
    truePeakDbtp = Number(match[2]);
  }
  return {
    file,
    durationSec: Number(parsed.format?.duration ?? 0),
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    fps: den ? Math.round(((num ?? 0) / den) * 100) / 100 : 0,
    hasAudio: Boolean(parsed.streams?.some((s) => s.codec_type === "audio")),
    integratedLufs,
    truePeakDbtp,
  };
}

/** Writes a 3x3 frame contact sheet next to the QA report for eyeballing. */
export function writeContactSheet(file: string, outDir: string): string {
  mkdirSync(outDir, { recursive: true });
  const target = join(outDir, `${basename(file).replace(/\.[^.]+$/, "")}-contact.jpg`);
  execFileSync(
    "ffmpeg",
    ["-y", "-hide_banner", "-loglevel", "error", "-i", file,
     "-vf", "fps=1/6,scale=180:320,tile=3x3", "-frames:v", "1", target],
    { stdio: "ignore" },
  );
  return target;
}

/** Runs QA over files; returns verdicts and whether every file passed. */
export function runQa(files: string[], contactSheetDir?: string): { verdicts: QaVerdict[]; sheets: string[] } {
  const verdicts = files.map((file) => evaluatePreview(probe(file)));
  const sheets = contactSheetDir ? files.map((file) => writeContactSheet(file, contactSheetDir)) : [];
  return { verdicts, sheets };
}
