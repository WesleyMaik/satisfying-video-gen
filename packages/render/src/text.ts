import type { Theme } from "@sve/skins";
import type { Ctx } from "./canvas";

const FAMILIES: Record<Theme["font"], { family: string; bold: number; regular: number }> = {
  inter: { family: "Inter", bold: 900, regular: 600 },
  montserrat: { family: "Montserrat", bold: 900, regular: 600 },
  condensed: { family: "Barlow Condensed", bold: 700, regular: 600 },
  rounded: { family: "Fredoka", bold: 700, regular: 500 },
};

/** Font files to load before the first frame, relative to `assets/`. */
export const FONT_FILES = [
  { family: "Inter", weight: "600", path: "fonts/inter-latin-600-normal.woff2" },
  { family: "Inter", weight: "900", path: "fonts/inter-latin-900-normal.woff2" },
  { family: "Montserrat", weight: "600", path: "fonts/montserrat-latin-600-normal.woff2" },
  { family: "Montserrat", weight: "900", path: "fonts/montserrat-latin-900-normal.woff2" },
  { family: "Barlow Condensed", weight: "600", path: "fonts/barlow-condensed-latin-600-normal.woff2" },
  { family: "Barlow Condensed", weight: "700", path: "fonts/barlow-condensed-latin-700-normal.woff2" },
  { family: "Fredoka", weight: "500", path: "fonts/fredoka-latin-500-normal.woff2" },
  { family: "Fredoka", weight: "700", path: "fonts/fredoka-latin-700-normal.woff2" },
] as const;

export interface TextStyle {
  font: Theme["font"];
  size: number;
  color: string;
  /** Color of segments wrapped in asterisks. */
  accent?: string;
  weight?: "bold" | "regular";
  align?: "left" | "center" | "right";
  /** Shrinks the text until it fits. */
  maxWidth?: number;
  outline?: string;
  outlineWidth?: number;
  glow?: string;
  glowSize?: number;
  letterSpacing?: number;
}

interface Segment {
  text: string;
  accented: boolean;
}

function segments(text: string): Segment[] {
  return text
    .split("*")
    .map((part, index) => ({ text: part, accented: index % 2 === 1 }))
    .filter((segment) => segment.text.length > 0);
}

/**
 * Draws one line of text, vertically centered on `y`. Segments wrapped in
 * asterisks use the accent color.
 */
export function drawText(ctx: Ctx, text: string, x: number, y: number, style: TextStyle): void {
  const { family, bold, regular } = FAMILIES[style.font];
  const weight = style.weight === "regular" ? regular : bold;
  const parts = segments(text);
  ctx.save();
  const apply = (size: number): number => {
    ctx.font = `${weight} ${size}px "${family}"`;
    ctx.letterSpacing = `${style.letterSpacing ?? 0}px`;
    return parts.reduce((sum, part) => sum + ctx.measureText(part.text).width, 0);
  };
  let size = style.size;
  let width = apply(size);
  if (style.maxWidth && width > style.maxWidth) {
    size *= style.maxWidth / width;
    width = apply(size);
  }
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const align = style.align ?? "center";
  const startX = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  const baseline = y + size * 0.36;

  if (style.outline) {
    ctx.strokeStyle = style.outline;
    ctx.lineWidth = style.outlineWidth ?? size * 0.16;
    ctx.lineJoin = "round";
    let cursor = startX;
    for (const part of parts) {
      ctx.strokeText(part.text, cursor, baseline);
      cursor += ctx.measureText(part.text).width;
    }
  }
  if (style.glow) {
    ctx.shadowColor = style.glow;
    ctx.shadowBlur = style.glowSize ?? size * 0.4;
  }
  let cursor = startX;
  for (const part of parts) {
    ctx.fillStyle = part.accented ? (style.accent ?? style.color) : style.color;
    ctx.fillText(part.text, cursor, baseline);
    cursor += ctx.measureText(part.text).width;
  }
  ctx.restore();
}

/** Compact number labels: 4200, 45k, 9.8M, 768B, 150T. */
export function compactNumber(value: number): string {
  const units = [
    [1e15, "Q"],
    [1e12, "T"],
    [1e9, "B"],
    [1e6, "M"],
    [1e3, "k"],
  ] as const;
  if (value < 10_000) return String(Math.max(0, Math.ceil(value)));
  for (const [size, suffix] of units) {
    if (value >= size) {
      const scaled = value / size;
      return `${scaled >= 100 ? Math.round(scaled) : Number(scaled.toFixed(1))}${suffix}`;
    }
  }
  return String(Math.round(value));
}
