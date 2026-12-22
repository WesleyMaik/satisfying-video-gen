import type { Song } from "@sve/skins";
import { SAMPLE_RATE, StereoMix } from "./dsp";
import { measureLufs } from "./master";

/** A decoded recording at `SAMPLE_RATE`. */
export interface SongAudio {
  left: Float32Array;
  right: Float32Array;
}

/** Edit instants, in video time. */
interface SongPlacement {
  /** The simulation starts here, and the song with it. */
  startSec: number;
  /** Length of the opening glimpse; 0 without one. */
  hookSec: number;
  victorySec: number;
}

/** Level that lets effects through, whatever the recording was mastered to. */
const BED_LUFS = -17;
const SEAM_SEC = 0.012;

/**
 * Plays a song from the start of the simulation on, so instants of the song
 * are instants of the run. The opening glimpse gets the bars before the end:
 * the ear is shown the climax along with the eye.
 */
export function writeSong(mix: StereoMix, audio: SongAudio, song: Song, { startSec, hookSec, victorySec }: SongPlacement): void {
  const available = audio.left.length / SAMPLE_RATE - song.fromSec;
  if (available <= 0) throw new Error(`The song "${song.id}" ends before ${song.fromSec}s`);
  const loop = Math.max(1, Math.round(Math.min(song.loopSec ?? available, available) * SAMPLE_RATE));
  const offset = Math.round(song.fromSec * SAMPLE_RATE);
  const seam = Math.round(SEAM_SEC * SAMPLE_RATE);

  const play = (fromSec: number, toSec: number, songSec: number): void => {
    const first = Math.round(fromSec * SAMPLE_RATE);
    const last = Math.min(mix.length, Math.round(toSec * SAMPLE_RATE));
    const skipped = Math.round(Math.max(0, songSec) * SAMPLE_RATE);
    for (let i = first; i < last; i += 1) {
      const at = (skipped + i - first) % loop;
      // Short fades hide the click of a cut, at both ends and at each repetition.
      const gain = Math.min(1, (i - first) / seam, (last - i) / seam, at / seam, (loop - at) / seam);
      mix.left[i] = (audio.left[offset + at] ?? 0) * gain;
      mix.right[i] = (audio.right[offset + at] ?? 0) * gain;
    }
  };
  if (hookSec > 0) play(0, hookSec, victorySec - startSec - hookSec);
  play(startSec, mix.length / SAMPLE_RATE, 0);

  const loudness = measureLufs(mix);
  const gain = Number.isFinite(loudness) && loudness > -60 ? 10 ** ((BED_LUFS - loudness) / 20) : 1;
  for (const channel of [mix.left, mix.right]) channel.forEach((value, i) => (channel[i] = value * gain));
}
