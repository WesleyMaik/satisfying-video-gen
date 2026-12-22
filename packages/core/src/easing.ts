import { clamp } from "./math";

/** Maps `value` from [from, to] to a clamped [0, 1] progress. */
export function progress(value: number, from: number, to: number): number {
  if (to === from) return value >= to ? 1 : 0;
  return clamp((value - from) / (to - from), 0, 1);
}

// Products instead of `**`, whose last digits differ between JS engines.
export const easeInCubic = (t: number): number => t * t * t;
export const easeOutCubic = (t: number): number => 1 - easeInCubic(1 - t);
export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - easeInCubic(-2 * t + 2) / 2;
export const smoothstep = (t: number): number => t * t * (3 - 2 * t);

/** Overshooting pop used for captions and spawned sprites. */
export const easeOutBack = (t: number): number => {
  const overshoot = 1.9;
  return 1 + (overshoot + 1) * easeInCubic(t - 1) + overshoot * (t - 1) * (t - 1);
};

/** Rises over `attack`, holds, then falls over `release`; eased on both ends. */
export function envelope(
  time: number,
  start: number,
  end: number,
  attack: number,
  release: number,
): number {
  if (time <= start || time >= end) return 0;
  return Math.min(
    smoothstep(progress(time, start, start + attack)),
    smoothstep(1 - progress(time, end - release, end)),
  );
}
