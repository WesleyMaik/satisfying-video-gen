import { SAMPLE_RATE, type StereoMix } from "./dsp";

/** Encodes a mix as a 16-bit stereo WAV file. */
export function encodeWav({ left, right }: StereoMix): Buffer {
  const dataBytes = left.length * 4;
  const buffer = Buffer.alloc(44 + dataBytes);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(2, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);
  const encode = (value: number): number => Math.round(Math.max(-1, Math.min(1, value)) * 32767);
  for (let i = 0; i < left.length; i += 1) {
    buffer.writeInt16LE(encode(left[i] ?? 0), 44 + i * 4);
    buffer.writeInt16LE(encode(right[i] ?? 0), 46 + i * 4);
  }
  return buffer;
}
