import { type Ctx } from "@sve/render";

/** Round flask with an open tube on top, shared by the merging formats. */
export const FLASK = { x: 540, y: 960, radius: 493, tubeHalfWidth: 121, floor: 1447 };

const OPENING = Math.asin(FLASK.tubeHalfWidth / FLASK.radius);
/** Height where the tube meets the circle. */
export const FLASK_NECK_Y = FLASK.y - Math.cos(OPENING) * FLASK.radius;
const START = -Math.PI / 2 + OPENING;
const SWEEP = Math.PI * 2 - OPENING * 2;

/** Points along the glass, left tube included, for shattering it. */
export function flaskOutline(count: number): Array<{ x: number; y: number }> {
  return Array.from({ length: count }, (_, i) => {
    const t = i / count;
    if (t < 0.24) return { x: FLASK.x + (i % 2 ? 1 : -1) * FLASK.tubeHalfWidth, y: (t / 0.24) * FLASK_NECK_Y };
    const angle = START + (SWEEP * (t - 0.24)) / 0.76;
    return { x: FLASK.x + Math.cos(angle) * FLASK.radius, y: FLASK.y + Math.sin(angle) * FLASK.radius };
  });
}

/**
 * Neon glass. `colorAt` receives the position along the outline in [0, 1] and
 * the opacity of the glow layer being drawn.
 */
export function drawFlask(ctx: Ctx, pulse: number, fill: string, colorAt: (t: number, alpha: number) => string): void {
  const { x, y, radius, tubeHalfWidth } = FLASK;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x - tubeHalfWidth, -20);
  ctx.lineTo(x - tubeHalfWidth, FLASK_NECK_Y);
  ctx.arc(x, y, radius, -Math.PI / 2 - OPENING, START, true);
  ctx.lineTo(x + tubeHalfWidth, -20);
  ctx.fill();

  const segments = 90;
  for (const pass of [{ width: 34, alpha: 0.1 }, { width: 20, alpha: 0.2 }, { width: 9, alpha: 1 }]) {
    ctx.lineWidth = pass.width * (1 + pulse * 0.5);
    ctx.lineCap = "butt";
    for (let i = 0; i < segments; i += 1) {
      ctx.strokeStyle = colorAt(i / segments, pass.alpha);
      ctx.beginPath();
      ctx.arc(x, y, radius, START + (SWEEP * i) / segments, START + (SWEEP * (i + 1.25)) / segments);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      const tube = ctx.createLinearGradient(0, FLASK_NECK_Y, 0, -20);
      const base = side < 0 ? 1 : 0;
      for (let stop = 0; stop <= 4; stop += 1) tube.addColorStop(stop / 4, colorAt(base - side * stop * 0.05, pass.alpha));
      ctx.strokeStyle = tube;
      ctx.beginPath();
      ctx.moveTo(x + side * tubeHalfWidth, FLASK_NECK_Y + 3);
      ctx.lineTo(x + side * tubeHalfWidth, -20);
      ctx.stroke();
    }
  }
}
