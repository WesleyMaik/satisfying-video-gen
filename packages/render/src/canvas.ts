/** Output frame; every format draws in these coordinates. */
export const FRAME = { width: 1080, height: 1920 } as const;

export type Ctx = CanvasRenderingContext2D;

/** Creates an offscreen canvas for cached artwork. */
export function createLayer(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is unavailable");
  return { canvas, ctx };
}

/** Runs `draw` and restores every canvas state change it made. */
export function isolated(ctx: Ctx, draw: () => void): void {
  ctx.save();
  draw();
  ctx.restore();
}

export function roundedRect(ctx: Ctx, x: number, y: number, width: number, height: number, radius: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, width), Math.max(0, height), radius);
}
