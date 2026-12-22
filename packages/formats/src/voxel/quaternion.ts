export type Quaternion = readonly [w: number, x: number, y: number, z: number];

/** Rotates a vector. */
export function rotate([w, x, y, z]: Quaternion, vx: number, vy: number, vz: number): [number, number, number] {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
}

/** Applies `b` first, then `a`. */
export function multiply(a: Quaternion, b: Quaternion): Quaternion {
  return [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ];
}

/** Normalized linear blend along the shorter arc. */
export function blend(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const mixed = a.map((value, i) => value * (1 - t) + sign * (b[i] ?? 0) * t);
  const length = Math.sqrt(mixed.reduce((sum, value) => sum + value * value, 0)) || 1;
  const [w = 1, x = 0, y = 0, z = 0] = mixed.map((value) => value / length);
  return [w, x, y, z];
}
