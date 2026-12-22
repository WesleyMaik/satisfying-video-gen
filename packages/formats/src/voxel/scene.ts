import { clamp, easeInOutCubic, easeOutCubic, lerp, progress, smoothstep } from "@sve/core";
import { darken, drawConfetti, drawPopText, drawText, lighten, mix, type Ctx } from "@sve/render";
import type { Scene } from "../contract";
import { drawHandle } from "../overlays";
import { blend, rotate, type Quaternion } from "./quaternion";
import type { VoxelResult } from "./simulate";

type Point = readonly [number, number, number];

const FOCAL = 1850;
const CENTER = { x: 540, y: 1010 };
const NEAR = 2;
/** Direction the light travels. */
const LIGHT: Point = [0.52, -0.72, 0.46];
const JOIN_SEC = 0.16;

interface View {
  eye: Point;
  right: Point;
  up: Point;
  forward: Point;
}

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function lookAt(target: Point, azimuth: number, elevation: number, distance: number): View {
  const flat = Math.cos(elevation);
  const back: Point = [Math.sin(azimuth) * flat, Math.sin(elevation), Math.cos(azimuth) * flat];
  const eye: Point = [target[0] + back[0] * distance, target[1] + back[1] * distance, target[2] + back[2] * distance];
  const forward: Point = [-back[0], -back[1], -back[2]];
  const right: Point = [Math.cos(azimuth), 0, -Math.sin(azimuth)];
  const up: Point = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  return { eye, right, up, forward };
}

function project(view: View, point: Point): { x: number; y: number; depth: number } {
  const offset: Point = [point[0] - view.eye[0], point[1] - view.eye[1], point[2] - view.eye[2]];
  const depth = dot(offset, view.forward);
  const scale = FOCAL / Math.max(NEAR, depth);
  return { x: CENTER.x + dot(offset, view.right) * scale, y: CENTER.y - dot(offset, view.up) * scale, depth };
}

function polygon(ctx: Ctx, view: View, points: readonly Point[]): void {
  points.forEach((point, index) => {
    const { x, y } = project(view, point);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

const SKY = "#8796a6";
const TILES = ["#6d7e90", "#76889a"] as const;

function drawFloor(ctx: Ctx, view: View, target: Point): void {
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, 1080, 1920);
  const horizon = CENTER.y - (Math.tan(Math.asin(-view.forward[1])) * FOCAL);
  const ground = ctx.createLinearGradient(0, Math.max(-200, horizon), 0, 1920);
  ground.addColorStop(0, SKY);
  ground.addColorStop(0.35, mix(SKY, TILES[0], 0.8));
  ground.addColorStop(1, TILES[0]);
  ctx.fillStyle = ground;
  ctx.fillRect(0, Math.max(0, horizon), 1080, 1920);
  const size = 3;
  const reach = 26;
  const [baseX, baseZ] = [Math.round(target[0] / size), Math.round(target[2] / size)];
  for (let i = -reach; i <= reach; i += 1) {
    for (let j = -reach; j <= reach; j += 1) {
      const column = baseX + i;
      const row = baseZ + j;
      if (((column + row) & 1) === 0) continue;
      const corners: Point[] = [[column, row], [column + 1, row], [column + 1, row + 1], [column, row + 1]].map(([cx = 0, cz = 0]) => [cx * size, 0, cz * size]);
      if (corners.some((corner) => project(view, corner).depth < NEAR)) continue;
      const fade = 1 - smoothstep(clamp(Math.sqrt(i * i + j * j) / reach, 0, 1));
      if (fade <= 0.02) continue;
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = TILES[1];
      ctx.beginPath();
      polygon(ctx, view, corners);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

const FACES: ReadonlyArray<{ normal: Point; corners: readonly Point[] }> = [
  { normal: [1, 0, 0], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { normal: [-1, 0, 0], corners: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
  { normal: [0, 1, 0], corners: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { normal: [0, -1, 0], corners: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
  { normal: [0, 0, 1], corners: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { normal: [0, 0, -1], corners: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

interface Cube {
  center: Point;
  orientation: Quaternion;
  color: string;
  flash: number;
  /** Gelatin deformation of the clump this cube belongs to. */
  bend?: (point: Point) => Point;
}

/** World corners of one cube face, deformed when the clump is gelatin. */
function cornersOf(cube: Cube, corners: readonly Point[]): Point[] {
  return corners.map((corner) => {
    const [x, y, z] = rotate(cube.orientation, corner[0] / 2, corner[1] / 2, corner[2] / 2);
    const point: Point = [cube.center[0] + x, cube.center[1] + y, cube.center[2] + z];
    return cube.bend ? cube.bend(point) : point;
  });
}

/** Squash and sway after each landing; the wave takes time to climb. */
function gelatin({ landings, jelly }: VoxelResult, simSec: number, cx: number, cz: number, tall: number): (point: Point) => Point {
  const recent = landings.filter(({ timeSec }) => timeSec <= simSec && simSec - timeSec < 1.9);
  return ([x, y, z]) => {
    const climb = y / tall;
    let squash = 0;
    let [swayX, swayZ] = [0, 0];
    for (const landing of recent) {
      const age = simSec - landing.timeSec - climb * 0.09;
      if (age <= 0) continue;
      const fade = Math.exp(-age * 3) * landing.strength * jelly;
      squash += fade * 0.3 * Math.sin(age * 19);
      const sway = fade * climb * climb * tall * 0.24 * Math.sin(age * 14);
      swayX += landing.x * sway;
      swayZ += landing.z * sway;
    }
    const lean = clamp(squash, -0.35, 0.35);
    // Gelatin keeps its volume: what it loses in height it gains in width.
    const wide = 1 + lean * 0.55 * (1.25 - climb * 0.5);
    return [cx + (x - cx) * wide + swayX, y * (1 - lean), cz + (z - cz) * wide + swayZ];
  };
}

function drawShadows(ctx: Ctx, view: View, cubes: readonly Cube[]): void {
  ctx.fillStyle = "rgba(38,50,66,0.42)";
  ctx.beginPath();
  for (const cube of cubes) {
    for (const face of FACES) {
      if (dot(rotate(cube.orientation, ...face.normal), LIGHT) >= 0) continue;
      // Lit faces share a winding, so one nonzero fill merges every shadow.
      polygon(ctx, view, cornersOf(cube, face.corners).map(([x, y, z]): Point => {
        const drop = Math.max(0, y) / -LIGHT[1];
        return [x + LIGHT[0] * drop, 0, z + LIGHT[2] * drop];
      }));
    }
  }
  ctx.fill("nonzero");
}

const shadeCache = new Map<string, string>();
function shaded(color: string, light: number): string {
  const step = Math.round(light * 24);
  const key = `${color}${step}`;
  const cached = shadeCache.get(key);
  if (cached) return cached;
  const amount = step / 24;
  const result = amount >= 0.72 ? lighten(color, (amount - 0.72) * 0.5) : darken(color, (0.72 - amount) * 0.62);
  shadeCache.set(key, result);
  return result;
}

function drawCubes(ctx: Ctx, view: View, cubes: readonly Cube[], jelly: number): void {
  const ordered = cubes
    .map((cube) => ({ cube, screen: project(view, cube.center) }))
    .filter(({ screen }) => screen.depth > NEAR + 1 && screen.x > -160 && screen.x < 1240 && screen.y > -160 && screen.y < 2080)
    .sort((a, b) => b.screen.depth - a.screen.depth);
  ctx.lineJoin = "round";
  for (const { cube } of ordered) {
    const toEye: Point = [view.eye[0] - cube.center[0], view.eye[1] - cube.center[1], view.eye[2] - cube.center[2]];
    for (const face of FACES) {
      const normal = rotate(cube.orientation, ...face.normal);
      if (dot(normal, toEye) <= 0.5) continue;
      const light = 0.45 + 0.55 * Math.max(0, -dot(normal, LIGHT));
      const color = shaded(cube.flash > 0 ? mix(cube.color, "#ffffff", cube.flash * 0.7) : cube.color, light);
      const corners = cornersOf(cube, face.corners);
      ctx.fillStyle = color;
      // Gelatin has soft, seamless edges and a wet highlight.
      ctx.strokeStyle = jelly > 0 ? color : shaded(cube.color, light * 0.86);
      ctx.lineWidth = 1.2 + jelly * 4;
      ctx.beginPath();
      polygon(ctx, view, corners);
      ctx.fill();
      ctx.stroke();
      if (jelly <= 0) continue;
      const middle = corners.reduce<Point>((sum, corner) => [sum[0] + corner[0] / 4, sum[1] + corner[1] / 4, sum[2] + corner[2] / 4], [0, 0, 0]);
      const inset = (amount: number, lift: number): Point[] =>
        corners.map((corner): Point => [lerp(middle[0], corner[0], amount), lerp(middle[1], corner[1], amount) + lift, lerp(middle[2], corner[2], amount)]);
      ctx.fillStyle = `rgba(255,255,255,${0.17 * jelly * light})`;
      ctx.beginPath();
      polygon(ctx, view, inset(0.66, 0));
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.5 * jelly * light * light})`;
      ctx.beginPath();
      polygon(ctx, view, inset(0.2, normal[1] > 0.5 ? 0 : 0.2));
      ctx.fill();
    }
  }
}

export function drawVoxelWorld({ ctx, result, simSec }: Scene<VoxelResult>): void {
  const channel = (index: number): number => result.clump.sample(simSec, index);
  const [cx, height, cz] = [channel(0), channel(1), channel(2)];
  const orientation = blend([channel(3), channel(4), channel(5), channel(6)], [1, 0, 0, 0], 0);
  const built = clamp(simSec / result.buildSec, 0, 1);
  const finale = easeInOutCubic(progress(simSec, result.buildSec - 0.6, result.decidedSec + 0.4));
  // Until the body fills out, its cubes sit far from the creature's center.
  const weights = result.pieces.map((piece) => smoothstep(progress(simSec, piece.joinSec, piece.joinSec + 0.7)));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const mean = (axis: "x" | "y" | "z"): number => result.pieces.reduce((sum, piece, i) => sum + piece[axis] * (weights[i] ?? 0), 0) / total;
  const [offsetX, , offsetZ] = rotate(orientation, mean("x"), mean("y"), mean("z"));
  const target: Point = [cx + offsetX * (1 - finale), lerp(height * 0.7, 8.5, finale), cz + offsetZ * (1 - finale)];
  // The orbit ends in front of the creature, which faces +z.
  const azimuth = lerp(-2.6 + simSec * 0.055, 0.42 - 0.3 * progress(simSec, result.decidedSec, result.durationSec), finale);
  const view = lookAt(target, azimuth, lerp(0.62, 0.33, finale), lerp(26 + 24 * smoothstep(built), 46, finale));
  drawFloor(ctx, view, target);

  const bend = result.jelly > 0 ? gelatin(result, simSec, cx, cz, Math.max(1, height * 2)) : undefined;
  const cubes: Cube[] = result.pieces.map((piece) => {
    const age = simSec - piece.joinSec;
    const rest: Point = [piece.restX, 0.5, piece.restZ];
    const flat: Quaternion = [Math.cos(piece.yaw / 2), 0, Math.sin(piece.yaw / 2), 0];
    if (age < 0) return { center: rest, orientation: flat, color: piece.color, flash: 0 };
    const [x, y, z] = rotate(orientation, piece.x, piece.y, piece.z);
    const t = easeOutCubic(progress(age, 0, JOIN_SEC));
    return {
      center: [lerp(rest[0], cx + x, t), lerp(rest[1], height + y, t), lerp(rest[2], cz + z, t)],
      orientation: t < 1 ? blend(flat, orientation, t) : orientation,
      color: piece.color,
      flash: 1 - progress(age, 0, 0.25),
      ...(bend && { bend }),
    };
  });
  const near = cubes.filter((cube) => (cube.center[0] - cx) ** 2 + (cube.center[2] - cz) ** 2 < 75 * 75);
  drawShadows(ctx, view, near);
  drawCubes(ctx, view, near, result.jelly);
}

export function drawVoxelHud({ ctx, result, skin, simSec, phase }: Scene<VoxelResult>): void {
  const { theme, copy } = skin;
  const text = { font: theme.font, color: theme.text, outline: "rgba(25,34,48,0.75)" };
  if (phase === "main" && simSec < 3) {
    ctx.save();
    ctx.globalAlpha *= 1 - progress(simSec, 2.4, 3);
    drawText(ctx, copy.title, 540, 420, { ...text, size: 92, maxWidth: 960 });
    if (copy.subtitle) drawText(ctx, copy.subtitle, 540, 510, { ...text, size: 46, weight: "regular" });
    ctx.restore();
  }
  drawHandle(ctx, skin, 1660);
  const age = simSec - result.decidedSec;
  if (age <= 0) return;
  drawConfetti(ctx, 540, 1200, age, ["#ffffff", theme.accent, "#5ecbff", "#ff7aa8"], 13, 110);
  drawPopText(ctx, result.label, 540, 420, age, { ...text, size: 190, color: "#ffffff" });
}
