/**
 * Oscillator shapes available to procedural sound recipes.
 */
export type Waveform = "sine" | "triangle" | "square" | "sawtooth";

/**
 * Recipe for one family of sound effects inside an {@link AudioProfile}.
 * Skins override these values to sound funny, epic, cute or retro without
 * touching simulation or rendering code.
 */
export interface SfxRecipe {
  waveform: Waveform;
  /**
   * Synthesis instrument. `pluck` is a Karplus-Strong string, `bubble` a
   * pitch-swept pop, `coin` a two-tone arcade blip, `brass` detuned saws
   * through a low-pass filter, `drum` a pitched membrane hit.
   */
  instrument?: "synth" | "pluck" | "bubble" | "coin" | "brass" | "drum";
  /** Low-pass openness in [0, 1]; lower is warmer and less harsh. */
  brightness?: number;
  /** Base frequency in Hz before scale transposition. */
  baseHz: number;
  /** Note length in seconds. */
  decaySec: number;
  /** Peak gain in [0, 1] before the master gain. */
  gain: number;
  /** Pitch multiplier reached at the end of the note (1 = no bend). */
  pitchBend: number;
}

/**
 * A licensed set of external samples a skin may map onto events instead of
 * (or layered over) procedural synthesis. License metadata is mandatory so
 * rights review is part of the data, not tribal knowledge.
 */
export interface SamplePack {
  id: string;
  /** SPDX identifier or a short license description. */
  license: string;
  /** Where the samples came from. */
  source: string;
  /** Event type to file path, relative to the assets directory. */
  files: Partial<Record<string, string>>;
}

/**
 * Complete sound identity of a skin: musical scale, ambience and per-event
 * recipes. Two videos with identical simulation can feel unrelated purely by
 * swapping the profile.
 */
export interface AudioProfile {
  id: string;
  /** Root note frequency in Hz; event notes walk the scale from here. */
  scaleRootHz: number;
  /** Semitone offsets of the scale, for example a major pentatonic. */
  scaleSemitones: readonly number[];
  /** Master gain in [0, 1] applied before soft clipping. */
  masterGain: number;
  ambience: {
    /** Chord tones as semitone offsets from the scale root. */
    chordSemitones: readonly number[];
    gain: number;
    waveform: Waveform;
  };
  sfx: {
    convert: SfxRecipe;
    eliminateFaction: SfxRecipe;
    milestone: SfxRecipe;
    victory: SfxRecipe;
  };
  /** Optional licensed samples layered over synthesis. */
  samplePack?: SamplePack;
  /**
   * Optional rhythmic bed. Event notes quantize to the sixteenth-note grid
   * so conversions land as music instead of random beeps.
   */
  groove?: {
    bpm: number;
    kickGain: number;
    hatGain: number;
    bassGain: number;
    quantize: boolean;
  };
  /** Feedback-delay ambience mix in [0, 1]. */
  reverbMix?: number;
  /** Gain of soft physical collision ticks. */
  collisionGain?: number;
}
