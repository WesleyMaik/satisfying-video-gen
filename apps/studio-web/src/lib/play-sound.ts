import { SAMPLE_RATE, SOUND_IDS, SoundBank } from "@sve/audio";
import type { SoundFile } from "./api";

const bank = new SoundBank();
let context: AudioContext | undefined;
let playing: AudioBufferSourceNode | undefined;

export const isBuiltIn = (id: string): boolean => (SOUND_IDS as readonly string[]).includes(id);

/** Plays a sound id the way the engine resolves it: a file first, then the built-in. */
export async function playSound(id: string, files: readonly SoundFile[], midi = 69, semitones = 0): Promise<void> {
  context ??= new AudioContext();
  await context.resume();
  const file = files.find((entry) => entry.id === id);
  let buffer: AudioBuffer;
  if (file) {
    const response = await fetch(`/uploads/sfx/${encodeURIComponent(file.file)}`);
    buffer = await context.decodeAudioData(await response.arrayBuffer());
  } else {
    const samples = new Float32Array(bank.get(id, midi));
    buffer = context.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.copyToChannel(samples, 0);
  }
  playing?.stop();
  playing = new AudioBufferSourceNode(context, { buffer, detune: semitones * 100 });
  playing.connect(new GainNode(context, { gain: 0.6 })).connect(context.destination);
  playing.start();
}
