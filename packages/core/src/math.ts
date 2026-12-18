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
