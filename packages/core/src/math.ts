/** A 2D vector in arena coordinates. */
export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Clamps a value into the inclusive range [min, max].
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Linearly interpolates between two values.
 *
 * @param t - Interpolation factor, typically in [0, 1].
 */
export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

const HALF_PI = Math.PI / 2;

function sinSmall(x: number): number {
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 / 362880))));
}

function cosSmall(x: number): number {
  const x2 = x * x;
  return 1 + x2 * (-1 / 2 + x2 * (1 / 24 + x2 * (-1 / 720 + x2 * (1 / 40320 - x2 / 3628800))));
}

/**
 * Deterministic sine and cosine using only IEEE arithmetic and quadrant
 * reduction. Unlike `Math.sin`/`Math.cos`, whose last bits may differ
 * between Node and Chromium, this returns identical results everywhere, so
 * a battle simulated for audio and seed mining matches the rendered video
 * frame for frame.
 */
export function deterministicSinCos(angle: number): { sin: number; cos: number } {
  const quadrant = Math.round(angle / HALF_PI);
  const remainder = angle - quadrant * HALF_PI;
  const sin = sinSmall(remainder);
  const cos = cosSmall(remainder);
  switch (((quadrant % 4) + 4) % 4) {
    case 0:
      return { sin, cos };
    case 1:
      return { sin: cos, cos: -sin };
    case 2:
      return { sin: -sin, cos: -cos };
    default:
      return { sin: -cos, cos: sin };
  }
}

/**
 * Euclidean length via `Math.sqrt`, which IEEE 754 requires to be correctly
 * rounded, keeping simulations identical across JavaScript engines.
 */
export function vectorLength(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
