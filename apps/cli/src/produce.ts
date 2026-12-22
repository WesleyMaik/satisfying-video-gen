import { dressSkin, getFormat, type Session, type VideoSpec } from "@sve/formats";
import type { Skin } from "@sve/skins";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { measureDelivery, PEAK_LIMIT_DB } from "./qa";
import type { PictureOptions, Renderer } from "./renderer";
import { writeSoundtrack } from "./soundtrack";
import { loadSkin } from "./workspace";

/** Loads the skin of a spec, dresses it and simulates the video. */
export function openSpec(spec: VideoSpec): { skin: Skin; dressed: Skin; session: Session } {
  const skin = loadSkin(spec.skin);
  const dressed = dressSkin(skin, spec);
  return { skin, dressed, session: getFormat(spec.format).open(spec, dressed) };
}

/**
 * Joins picture and sound. AAC can overshoot the mastered peak, so a hot
 * result is encoded once more, lower by the measured excess.
 */
function mux(picture: string, sound: string, output: string): void {
  const encode = (gainDb: number): void => {
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-i", picture, "-i", sound,
      "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", `volume=${gainDb.toFixed(2)}dB`, "-c:a", "aac", "-b:a", "256k",
      "-shortest", "-movflags", "+faststart", output,
    ]);
  };
  encode(0);
  const peak = measureDelivery(output).loudness?.truePeakDb ?? -Infinity;
  if (peak > PEAK_LIMIT_DB) encode(PEAK_LIMIT_DB - 0.2 - peak);
}

export type RenderStage = "soundtrack" | "picture" | "mux";

export interface ProduceOptions extends PictureOptions {
  /** Folder that receives the video and its posting text. */
  runDir: string;
  fps: number;
  /** Called as each stage starts. */
  onStage?: (stage: RenderStage) => void;
}

/** Renders picture and sound, muxes them and writes the posting text. */
export async function renderVideo(renderer: Renderer, spec: VideoSpec, options: ProduceOptions): Promise<{ output: string; skin: Skin }> {
  const { runDir, fps, onStage, ...picture } = options;
  const { skin, dressed, session } = openSpec(spec);
  const directory = mkdtempSync(join(tmpdir(), "sve-render-"));
  const output = join(runDir, `${spec.id}.mp4`);
  mkdirSync(runDir, { recursive: true });
  try {
    const silent = join(directory, "picture.mp4");
    const sound = join(directory, "sound.wav");
    const finished = join(directory, "finished.mp4");
    onStage?.("soundtrack");
    writeSoundtrack(session, dressed.audio, sound);
    onStage?.("picture");
    await renderer.video({ spec, skin, fps, expectedDurationSec: session.timeline.durationSec }, silent, 1, picture);
    onStage?.("mux");
    mux(silent, sound, finished);
    // Copied only when complete, so an interrupted render never leaves a broken delivery.
    copyFileSync(finished, output);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  const { title, description, hashtags } = session.metadata;
  writeFileSync(join(runDir, `${spec.id}.txt`), `${title}\n\n${description}\n\n${hashtags.join(" ")}\n`);
  return { output, skin };
}
