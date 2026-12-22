import type { AudioIdentity } from "@sve/skins";

/** i - VI - III - VII: the loop every bed and every pitched event shares. */
const CHORDS = [
  [0, 3, 7],
  [-4, 0, 3],
  [3, 7, 10],
  [-2, 2, 5],
] as const;

export const BEATS_PER_BAR = 4;

export function chordAt(bar: number): readonly number[] {
  return CHORDS[((bar % CHORDS.length) + CHORDS.length) % CHORDS.length] ?? CHORDS[0];
}

/** Note of the current chord, `step` counting upward through octaves. */
export function chordNote(root: number, bar: number, step: number): number {
  const chord = chordAt(bar);
  return root + (chord[step % chord.length] ?? 0) + 12 * Math.floor(step / chord.length);
}

/** Minor pentatonic degree; always consonant with the loop. */
export function pentatonic(root: number, degree: number): number {
  const scale = [0, 3, 5, 7, 10];
  return root + (scale[degree % scale.length] ?? 0) + 12 * Math.floor(degree / scale.length);
}

/** Public-domain themes as MIDI notes, played one note per collision. */
export const MELODIES: Record<NonNullable<AudioIdentity["melody"]>, readonly number[]> = {
  "ode-to-joy": [64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62, 64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 62, 60, 60],
  "fur-elise": [76, 75, 76, 75, 76, 71, 74, 72, 69, 60, 64, 69, 71, 64, 68, 71, 72, 64, 76, 75, 76, 75, 76, 71, 74, 72, 69, 60, 64, 69, 71, 64, 72, 71, 69],
  "mountain-king": [57, 59, 60, 62, 64, 60, 64, 63, 59, 63, 62, 58, 62, 57, 59, 60, 62, 64, 60, 64, 69, 67, 64, 60, 64, 67],
  "turkish-march": [71, 69, 68, 69, 72, 74, 72, 71, 72, 76, 77, 76, 75, 76, 83, 81, 80, 81, 83, 81, 80, 81, 84, 81, 84],
  canon: [78, 76, 74, 73, 71, 69, 71, 73, 74, 73, 71, 69, 67, 66, 67, 64, 62, 66, 69, 67, 66, 62, 66, 64, 62, 59, 62, 69, 67, 71, 69, 67],
};
