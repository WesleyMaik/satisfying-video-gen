import { clamp, lerp } from "@sve/core";

/**
 * Fixed-rate recording of numeric state. Frames are rendered out of order,
 * so every visual must be a pure function of time over this recording.
 */
export class Recording {
  readonly #frames: Float32Array[] = [];

  constructor(readonly stepSec: number) {}

  push(values: ArrayLike<number>): void {
    this.#frames.push(Float32Array.from(values));
  }

  get length(): number {
    return this.#frames.length;
  }

  /** Frame at or before `timeSec`. */
  at(timeSec: number): Float32Array {
    const index = clamp(Math.floor(timeSec / this.stepSec + 1e-6), 0, this.#frames.length - 1);
    const frame = this.#frames[index];
    if (!frame) throw new Error("Recording is empty; simulate with record enabled before drawing");
    return frame;
  }

  /** Interpolated value of one channel. */
  sample(timeSec: number, channel: number): number {
    const position = timeSec / this.stepSec;
    const from = this.at(timeSec)[channel] ?? 0;
    const to = this.at(timeSec + this.stepSec)[channel] ?? from;
    return lerp(from, to, clamp(position - Math.floor(position + 1e-6), 0, 1));
  }
}
