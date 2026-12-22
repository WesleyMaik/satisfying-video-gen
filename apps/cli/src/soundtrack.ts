import { encodeWav, renderSoundtrack, SAMPLE_RATE } from "@sve/audio";
import { cuesOf, retimeEvents } from "@sve/director";
import type { Session } from "@sve/formats";
import type { AudioIdentity } from "@sve/skins";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { ASSETS_DIR } from "./workspace";

const SFX_DIR = join(ASSETS_DIR, "sfx");
const AUDIO_FILE = /\.(wav|mp3|ogg|flac|m4a)$/i;

/** Decodes user sounds in `assets/sfx`, keyed by file name without extension. */
function loadSamples(): Map<string, Float32Array> {
  if (!existsSync(SFX_DIR)) return new Map();
  return new Map(
    readdirSync(SFX_DIR)
      .filter((file) => AUDIO_FILE.test(file))
      .map((file) => {
        const raw = execFileSync(
          "ffmpeg",
          ["-loglevel", "error", "-i", join(SFX_DIR, file), "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "f32le", "-"],
          { maxBuffer: 256 * 1024 * 1024 },
        );
        return [parse(file).name, new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))];
      }),
  );
}

/** Renders the soundtrack of an opened session to a WAV file. */
export function writeSoundtrack(session: Session, identity: AudioIdentity, output: string): void {
  const { timeline, events } = session;
  const mix = renderSoundtrack({
    events: retimeEvents(events, timeline),
    cues: cuesOf(timeline),
    durationSec: timeline.durationSec,
    identity,
    samples: loadSamples(),
  });
  writeFileSync(output, encodeWav(mix));
}
