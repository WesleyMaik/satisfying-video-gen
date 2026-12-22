import { analyzeSong, encodeWav, renderSoundtrack, SAMPLE_RATE, type SongAnalysis, type SoundtrackInput } from "@sve/audio";
import { cuesOf, retimeEvents } from "@sve/director";
import type { Session } from "@sve/formats";
import type { AudioIdentity } from "@sve/skins";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import { UPLOADS_DIR } from "./workspace";

const SFX_DIR = join(UPLOADS_DIR, "sfx");
const MUSIC_DIR = join(UPLOADS_DIR, "music");
const AUDIO_FILE = /\.(wav|mp3|ogg|flac|m4a)$/i;

/** Decodes a file to interleaved samples at the rate of the engine. */
function decode(path: string, channels: 1 | 2): Float32Array {
  const raw = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", path, "-vn", "-ac", String(channels), "-ar", String(SAMPLE_RATE), "-f", "f32le", "-"],
    { maxBuffer: 1024 * 1024 * 1024 },
  );
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
}

const audioFilesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder).filter((file) => AUDIO_FILE.test(file)) : []);

/** Decodes user sounds in `assets/uploads/sfx`, keyed by file name without extension. */
const loadSamples = (): Map<string, Float32Array> => new Map(audioFilesIn(SFX_DIR).map((file) => [parse(file).name, decode(join(SFX_DIR, file), 1)]));

/** Path of a song by id. */
export function songPath(id: string): string {
  const files = audioFilesIn(MUSIC_DIR);
  const file = files.find((entry) => parse(entry).name === id);
  if (!file) throw new Error(`Unknown song "${id}". In assets/uploads/music: ${files.map((entry) => parse(entry).name).join(", ") || "nothing yet"}`);
  return join(MUSIC_DIR, file);
}

function loadSong(id: string): NonNullable<SoundtrackInput["song"]> {
  const samples = decode(songPath(id), 2);
  const length = samples.length / 2;
  const [left, right] = [new Float32Array(length), new Float32Array(length)];
  for (let i = 0; i < length; i += 1) {
    left[i] = samples[2 * i] ?? 0;
    right[i] = samples[2 * i + 1] ?? 0;
  }
  return { left, right };
}

/** Listens to a song file: tempo, beats, key and what each instant plays. */
export const listenTo = (path: string): SongAnalysis => analyzeSong(decode(path, 1));

/** Renders the soundtrack of an opened session to a WAV file. */
export function writeSoundtrack(session: Session, identity: AudioIdentity, output: string): void {
  const { timeline, events } = session;
  const mix = renderSoundtrack({
    events: retimeEvents(events, timeline),
    cues: cuesOf(timeline),
    durationSec: timeline.durationSec,
    identity,
    samples: loadSamples(),
    ...(identity.song ? { song: loadSong(identity.song.id) } : {}),
  });
  writeFileSync(output, encodeWav(mix));
}
