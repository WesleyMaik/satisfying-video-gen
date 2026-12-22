/** Procedural soundtrack: event sounds, music beds, tension and mastering. */
export { SAMPLE_RATE, StereoMix } from "./dsp";
export { SoundBank, SOUND_IDS, type SoundId } from "./sounds";
export { measureLufs, TARGET_LUFS, TRUE_PEAK_CEILING } from "./master";
export { pentatonic } from "./harmony";
export { DEFAULT_MERGE_SOUND, renderSoundtrack, sectionsOf, type SoundtrackInput } from "./soundtrack";
export { encodeWav } from "./wav";
