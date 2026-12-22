import { SAMPLE_RATE, type StereoMix } from "./dsp";

/** Integrated loudness target; social platforms normalize around it. */
export const TARGET_LUFS = -14;
/**
 * Ceiling for the oversampled peak. AAC encoding adds overshoot, so the
 * master stays below the -1 dBTP that delivery requires.
 */
export const TRUE_PEAK_CEILING = 10 ** (-2.2 / 20);

type Biquad = readonly [b0: number, b1: number, b2: number, a1: number, a2: number];

/** ITU-R BS.1770 K-weighting at 48 kHz. */
const K_SHELF: Biquad = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const K_HIGHPASS: Biquad = [1, -2, 1, -1.99004745483398, 0.99007225036621];

function biquad(input: Float32Array, [b0, b1, b2, a1, a2]: Biquad): Float32Array {
  const output = new Float32Array(input.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < input.length; i += 1) {
    const x = input[i] ?? 0;
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    output[i] = y;
  }
  return output;
}

/** Gated integrated loudness, in LUFS. */
export function measureLufs(mix: StereoMix): number {
  const channels = [mix.left, mix.right].map((channel) => biquad(biquad(channel, K_SHELF), K_HIGHPASS));
  const block = Math.round(0.4 * SAMPLE_RATE);
  const powers: number[] = [];
  for (let start = 0; start + block <= mix.length; start += block / 4) {
    let power = 0;
    for (const channel of channels) {
      for (let i = start; i < start + block; i += 1) power += (channel[i] ?? 0) ** 2;
    }
    powers.push(power / block);
  }
  const loudness = (power: number): number => -0.691 + 10 * Math.log10(Math.max(power, 1e-12));
  const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  const audible = powers.filter((power) => loudness(power) > -70);
  const gate = loudness(mean(audible)) - 10;
  return loudness(mean(audible.filter((power) => loudness(power) > gate)));
}

/** Peak of the curve through the middle two of four samples. */
function cubicPeak(a: number, b: number, c: number, d: number): number {
  let peak = Math.abs(b);
  for (const t of [0.25, 0.5, 0.75]) {
    const value = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    peak = Math.max(peak, Math.abs(value));
  }
  return peak;
}

/** Stereo-linked lookahead limiter on the oversampled peak. */
function limit(mix: StereoMix, ceiling: number): void {
  const gain = new Float32Array(mix.length).fill(1);
  for (const channel of [mix.left, mix.right]) {
    for (let i = 0; i < channel.length; i += 1) {
      const peak = cubicPeak(channel[i - 1] ?? 0, channel[i] ?? 0, channel[i + 1] ?? 0, channel[i + 2] ?? 0);
      if (peak > ceiling) gain[i] = Math.min(gain[i] ?? 1, ceiling / peak);
    }
  }
  const attack = 1 / (0.004 * SAMPLE_RATE);
  for (let i = gain.length - 2; i >= 0; i -= 1) gain[i] = Math.min(gain[i] ?? 1, (gain[i + 1] ?? 1) + attack);
  const release = Math.exp(-1 / (0.09 * SAMPLE_RATE));
  for (let i = 1; i < gain.length; i += 1) gain[i] = Math.min(gain[i] ?? 1, 1 - (1 - (gain[i - 1] ?? 1)) * release);
  for (const channel of [mix.left, mix.right]) {
    for (let i = 0; i < channel.length; i += 1) channel[i] = (channel[i] ?? 0) * (gain[i] ?? 1);
  }
}

/** Small-room reverb; comb lengths differ per side for width. */
export function addReverb(mix: StereoMix, amount: number): void {
  const combs = [[1557, 1617, 1491, 1422], [1580, 1640, 1514, 1445]];
  [mix.left, mix.right].forEach((channel, side) => {
    const input = Float32Array.from(channel);
    const lines = (combs[side] ?? []).map((length) => ({ buffer: new Float32Array(length * 2), cursor: 0, damp: 0 }));
    for (let i = 0; i < channel.length; i += 1) {
      let wet = 0;
      for (const line of lines) {
        const delayed = line.buffer[line.cursor] ?? 0;
        line.damp = delayed * 0.65 + line.damp * 0.35;
        line.buffer[line.cursor] = (input[i] ?? 0) + line.damp * 0.7;
        line.cursor = (line.cursor + 1) % line.buffer.length;
        wet += delayed;
      }
      channel[i] = (channel[i] ?? 0) + (wet / lines.length) * amount;
    }
  });
}

/** Brings the mix to the loudness target without exceeding the peak ceiling. */
export function master(mix: StereoMix): void {
  for (let pass = 0; pass < 3; pass += 1) {
    const gain = 10 ** ((TARGET_LUFS - measureLufs(mix)) / 20);
    for (const channel of [mix.left, mix.right]) {
      for (let i = 0; i < channel.length; i += 1) {
        const value = (channel[i] ?? 0) * gain;
        // Rounds off only the loudest peaks, so the limiter does not pump.
        channel[i] = Math.abs(value) < 0.6 ? value : Math.sign(value) * (0.6 + 0.4 * Math.tanh((Math.abs(value) - 0.6) / 0.4));
      }
    }
    limit(mix, TRUE_PEAK_CEILING);
  }
}
