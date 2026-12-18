/**
 * Deterministic pseudo-random number generator.
 *
 * Every simulation receives an explicit seed so any rendered video can be
 * reproduced byte-for-byte from its parameters plus seed.
 */
export interface Rng {
  /** Returns the next float in the half-open interval [0, 1). */
  next(): number;
  /** Returns a float in [min, max). */
  range(min: number, max: number): number;
  /** Returns an integer in [min, max], inclusive on both ends. */
  int(min: number, max: number): number;
  /** Returns true with the given probability. */
  chance(probability: number): boolean;
}

/**
 * Hashes a string seed into a 32-bit unsigned integer (FNV-1a).
 *
 * @param seed - Human-readable seed, for example a video slug.
 * @returns A stable 32-bit hash suitable for {@link createRng}.
 */
export function hashSeed(seed: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Creates a mulberry32 generator. Small, fast and good enough for gameplay
 * randomness; not suitable for cryptography.
 *
 * @param seed - Numeric seed, or a string that is hashed first.
 */
export function createRng(seed: number | string): Rng {
  let state = (typeof seed === "string" ? hashSeed(seed) : seed) >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (probability) => next() < probability,
  };
}
