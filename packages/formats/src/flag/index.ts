import { clamp, createRng, easeInOutCubic, easeOutBack, progress, type SimEvent } from "@sve/core";
import { createLayer, drawConfetti, drawPopText, drawShockwave, drawText, lighten, roundedRect, withAlpha, type Ctx, type SpriteBank } from "@sve/render";
import { z } from "zod";
import { fixed, recentEvents } from "../beats";
import { defineFormat, type Scene, type SimulationResult } from "../contract";
import { choice } from "../fields";
import { drawHandle, drawTitle } from "../overlays";

/** Flags with few, clearly separable colors, ordered from easy to hard. */
const POOL = [
  ["jp", "Japan"], ["fr", "France"], ["de", "Germany"], ["it", "Italy"], ["br", "Brazil"], ["ca", "Canada"], ["ch", "Switzerland"],
  ["se", "Sweden"], ["ar", "Argentina"], ["tr", "Türkiye"], ["ie", "Ireland"], ["gr", "Greece"], ["jm", "Jamaica"], ["ng", "Nigeria"],
  ["tn", "Tunisia"], ["co", "Colombia"], ["at", "Austria"], ["pe", "Peru"], ["dk", "Denmark"], ["vn", "Vietnam"], ["dz", "Algeria"],
  ["bs", "Bahamas"], ["mc", "Monaco"], ["cd", "DR Congo"], ["th", "Thailand"], ["lu", "Luxembourg"],
] as const;
const NAMES = new Map<string, string>(POOL);
const FLAGS = POOL.map(([value, label]) => ({ value, label, image: `flags/${value}.svg` }));

const paramsSchema = z.object({
  flags: z.array(choice(FLAGS)).min(3).max(5).optional().meta({ title: "Flags to guess", description: "In the order they appear. Automatic picks different ones for each run." }),
  rounds: z.number().int().min(3).max(5).default(3).meta({ title: "Number of flags", description: "From easy to hard.", unusedWith: "flags" }),
});
type FlagParams = z.infer<typeof paramsSchema>;

const ROUND_SEC = 11.4;
const POUR_FROM = 1.9;
const POUR_TO = 5.4;
const FILL_FROM = 2.9;
const FILL_TO = 8.6;
const NAME_AT = 8.9;
const TUBES = { y: 330, height: 440, width: 132, gap: 34 };
const FUNNEL = { top: 880, neck: 1060, bottom: 1130, halfTop: 258, halfNeck: 36 };
const CLOTH = { x: 213, y: 1210, width: 654, height: 436 };
const MASK = { width: 218, height: 145 };

interface FlagResult extends SimulationResult {
  rounds: Array<{ code: string; name: string }>;
}

const wide = (code: string): string => `flags-wide/${code}.svg`;

function simulateFlag(params: FlagParams, seed: string): FlagResult {
  const rng = createRng(seed);
  let codes: readonly string[] | undefined = params.flags;
  if (!codes) {
    // One pick per difficulty band, so every video gets harder.
    const band = POOL.length / params.rounds;
    codes = Array.from({ length: params.rounds }, (_, round) => POOL[Math.floor(round * band + rng.next() * band)]?.[0] ?? "jp");
  }
  const rounds = codes.map((code) => ({ code, name: NAMES.get(code) ?? code }));
  const events: SimEvent[] = rounds.flatMap((_, round) => {
    const start = round * ROUND_SEC;
    const ticks = Array.from({ length: 26 }, (_, i): SimEvent => ({
      timeSec: start + FILL_FROM + (i / 26) * (FILL_TO - FILL_FROM), type: "bounce", x: 300 + (i * 97) % 480, y: 1400, intensity: 0.25 + i / 50, actor: Math.floor(i / 4),
    }));
    const last = round === rounds.length - 1;
    return [
      { timeSec: start + 0.05, type: "powerup", intensity: 0.6 } as const,
      { timeSec: start + POUR_FROM, type: "spawn", intensity: 1 } as const,
      ...ticks,
      { timeSec: start + NAME_AT, type: last ? "victory" : "milestone", x: 540, y: 1430, intensity: 1 } as const,
    ];
  });
  return {
    durationSec: rounds.length * ROUND_SEC,
    decidedSec: (rounds.length - 1) * ROUND_SEC + NAME_AT,
    events,
    winner: null,
    stats: { flags: rounds.map((round) => round.name).join(", ") },
    rounds,
  };
}

interface Cloth {
  pixels: Uint8ClampedArray;
  /** Dominant colors, largest first, as they pour. */
  colors: Array<{ css: string; share: number }>;
  /** Share of the fill at which each pixel appears. */
  threshold: Float32Array;
  layer: ReturnType<typeof createLayer>;
}
const cloths = new Map<string, Cloth>();

/** Reads the flag's real pixels: the tubes show measured color shares. */
function clothOf(code: string, sprites: SpriteBank): Cloth {
  const cached = cloths.get(code);
  if (cached) return cached;
  const { width, height } = MASK;
  const source = createLayer(width, height);
  source.ctx.drawImage(sprites.image(wide(code)), 0, 0, width, height);
  const { data } = source.ctx.getImageData(0, 0, width, height);
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
    const key = ((r >> 6) << 4) | ((g >> 6) << 2) | (b >> 6);
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    buckets.set(key, { count: bucket.count + 1, r: bucket.r + r, g: bucket.g + g, b: bucket.b + b });
  }
  const main = [...buckets.values()].filter((bucket) => bucket.count > width * height * 0.022).sort((a, b) => b.count - a.count).slice(0, 5);
  const total = main.reduce((sum, bucket) => sum + bucket.count, 0);
  const noise = createRng(code);
  const waves = Array.from({ length: 5 }, () => ({ frequency: noise.range(0.02, 0.11), phase: noise.range(0, 6.28), size: noise.range(0.015, 0.05) }));
  const threshold = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const front = waves.reduce((sum, wave) => sum + Math.sin(x * wave.frequency + wave.phase + y * 0.02) * wave.size, 0);
      threshold[y * width + x] = clamp(0.06 + (1 - y / height) * 0.84 + front + (noise.next() - 0.5) * 0.12, 0.01, 0.985);
    }
  }
  const cloth: Cloth = {
    pixels: data,
    colors: main.map(({ count, r, g, b }) => ({ css: `rgb(${Math.round(r / count)},${Math.round(g / count)},${Math.round(b / count)})`, share: count / total })),
    threshold,
    layer: createLayer(width, height),
  };
  cloths.set(code, cloth);
  return cloth;
}

function drawTube(ctx: Ctx, x: number, y: number, level: number, color: string, tilt: number, simSec: number): void {
  const { width, height } = TUBES;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(-width / 2, 0);
    ctx.lineTo(-width / 2, height - width / 2);
    ctx.arc(0, height - width / 2, width / 2, Math.PI, 0, true);
    ctx.lineTo(width / 2, 0);
  };
  ctx.shadowColor = "rgba(40,55,80,0.35)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 10;
  outline();
  ctx.fillStyle = "#dfe7f0";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.save();
  outline();
  ctx.clip();
  if (level > 0.001) {
    const top = height - 14 - (height - 50) * level;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-width, height + 20);
    for (let px = -width; px <= width; px += 12) ctx.lineTo(px, top + Math.sin(px * 0.07 + simSec * 5) * 5);
    ctx.lineTo(width, height + 20);
    ctx.fill();
  }
  const shine = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
  shine.addColorStop(0, "rgba(60,80,110,0.28)");
  shine.addColorStop(0.16, "rgba(255,255,255,0.75)");
  shine.addColorStop(0.3, "rgba(255,255,255,0.08)");
  shine.addColorStop(0.85, "rgba(255,255,255,0)");
  shine.addColorStop(1, "rgba(60,80,110,0.3)");
  ctx.fillStyle = shine;
  ctx.fillRect(-width / 2, 0, width, height);
  ctx.restore();
  outline();
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#8b9ab3";
  ctx.stroke();
  ctx.restore();
}

function funnelPath(ctx: Ctx): void {
  ctx.beginPath();
  ctx.moveTo(540 - FUNNEL.halfTop, FUNNEL.top);
  ctx.lineTo(540 - FUNNEL.halfNeck, FUNNEL.neck);
  ctx.lineTo(540 - FUNNEL.halfNeck, FUNNEL.bottom);
  ctx.lineTo(540 + FUNNEL.halfNeck, FUNNEL.bottom);
  ctx.lineTo(540 + FUNNEL.halfNeck, FUNNEL.neck);
  ctx.lineTo(540 + FUNNEL.halfTop, FUNNEL.top);
  ctx.closePath();
}

function drawCloth(ctx: Ctx, cloth: Cloth, fill: number, local: number): void {
  const { width, height } = MASK;
  const image = cloth.layer.ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i += 1) {
    const wet = fill - (cloth.threshold[i] ?? 1);
    if (wet <= 0) continue;
    // Freshly landed grains are pale, then soak to the full color.
    const soak = clamp(wet / 0.07, 0, 1);
    for (let channel = 0; channel < 3; channel += 1) {
      const value = cloth.pixels[i * 4 + channel] ?? 0;
      image.data[i * 4 + channel] = value + (255 - value) * (1 - soak) * 0.55;
    }
    image.data[i * 4 + 3] = 255 * Math.min(1, 0.35 + soak);
  }
  cloth.layer.ctx.putImageData(image, 0, 0);
  ctx.save();
  ctx.shadowColor = "rgba(40,55,80,0.4)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 12;
  roundedRect(ctx, CLOTH.x, CLOTH.y, CLOTH.width, CLOTH.height, 12);
  ctx.fillStyle = "#e3e9f0";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(cloth.layer.canvas, CLOTH.x, CLOTH.y, CLOTH.width, CLOTH.height);
  ctx.restore();

  if (fill <= 0 || fill >= 1) return;
  const rng = createRng(91);
  const surface = CLOTH.y + CLOTH.height * (1 - fill);
  for (let i = 0; i < 620; i += 1) {
    const column = rng.next();
    const drop = ((local * rng.range(1.2, 2.1) + rng.next()) % 1) ** 1.6;
    const y = CLOTH.y - 62 + (surface - CLOTH.y + 72) * drop;
    const pixel = (Math.min(height - 1, Math.floor((1 - fill) * height)) * width + Math.floor(column * width)) * 4;
    ctx.fillStyle = `rgb(${cloth.pixels[pixel]},${cloth.pixels[pixel + 1]},${cloth.pixels[pixel + 2]})`;
    const size = rng.range(3, 8);
    ctx.fillRect(CLOTH.x + column * CLOTH.width + Math.sin(local * 6 + i) * 4, y, size, size);
  }
}

function drawWorld({ ctx, result, skin, sprites, simSec }: Scene<FlagResult>): void {
  const index = Math.min(result.rounds.length - 1, Math.floor(simSec / ROUND_SEC));
  const round = result.rounds[index];
  if (!round) return;
  const local = simSec - index * ROUND_SEC;
  const cloth = clothOf(round.code, sprites);
  const { font, text } = skin.theme;
  const count = cloth.colors.length;
  const slot = (POUR_TO - POUR_FROM) / count;
  const enter = easeOutBack(progress(local, 0, 0.45));

  cloth.colors.forEach((color, tube) => {
    const restX = 540 + (tube - (count - 1) / 2) * (TUBES.width + TUBES.gap);
    const t = progress(local, POUR_FROM + tube * slot, POUR_FROM + (tube + 1) * slot);
    const travel = easeInOutCubic(progress(t, 0, 0.3)) - easeInOutCubic(progress(t, 0.76, 1));
    const level = color.share ** 0.75 * (1 - progress(t, 0.28, 0.74));
    const side = restX <= 540 ? -1 : 1;
    const x = restX + (540 + side * 96 - restX) * travel;
    const y = TUBES.y + (FUNNEL.top - 90 - TUBES.y) * travel + (1 - enter) * -500;
    if (t > 0.3 && t < 0.76) {
      ctx.fillStyle = color.css;
      const width = 30 * Math.sin(progress(t, 0.3, 0.76) * Math.PI) ** 0.5;
      ctx.beginPath();
      ctx.moveTo(x - side * 40, y + 30);
      ctx.quadraticCurveTo(x - side * 80, y + 60, x - side * 84, FUNNEL.top + 100);
      ctx.lineTo(x - side * (84 - width), FUNNEL.top + 100);
      ctx.quadraticCurveTo(x - side * (78 - width), y + 70, x, y + 52);
      ctx.fill();
    }
    drawTube(ctx, x, y, level, color.css, -side * travel * 2.4, simSec);
    ctx.save();
    ctx.globalAlpha *= clamp(enter, 0, 1) * (1 - travel * 0.7);
    drawText(ctx, `${(color.share * 100).toFixed(1)}%`, restX, 284, { font, size: 42, weight: "regular", color: text });
    ctx.restore();
  });

  const poured = progress(local, POUR_FROM + slot * 0.3, POUR_TO - slot * 0.24);
  const drained = progress(local, FILL_FROM, FILL_TO - 0.3);
  const level = clamp((poured - drained) * 2.6, 0, 0.94);
  const flowing = local > FILL_FROM - 0.35 && local < FILL_TO - 0.2;
  funnelPath(ctx);
  ctx.fillStyle = "rgba(214,223,234,0.75)";
  ctx.fill();
  if (level > 0 || flowing) {
    ctx.save();
    funnelPath(ctx);
    ctx.clip();
    const top = FUNNEL.neck - (FUNNEL.neck - FUNNEL.top) * level;
    const layers = cloth.colors.filter((_, tube) => local > POUR_FROM + (tube + 0.3) * slot);
    layers.forEach((color, layer) => {
      ctx.fillStyle = color.css;
      const from = top + ((FUNNEL.bottom - top) * layer) / layers.length;
      ctx.beginPath();
      ctx.moveTo(200, FUNNEL.bottom + 10);
      for (let x = 200; x <= 880; x += 20) ctx.lineTo(x, from + Math.sin(x * 0.045 + simSec * 6 + layer) * 7);
      ctx.lineTo(880, FUNNEL.bottom + 10);
      ctx.fill();
    });
    ctx.restore();
  }
  funnelPath(ctx);
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#8b9ab3";
  ctx.stroke();

  const fill = progress(local, FILL_FROM, FILL_TO);
  ctx.save();
  ctx.globalAlpha = progress(local, FILL_FROM - 0.6, FILL_FROM);
  drawCloth(ctx, cloth, fill, local);
  drawText(ctx, `${(fill * 100).toFixed(1)}%`, 540, 1166, { font, size: 44, weight: "regular", color: text, outline: "#e6edf4", outlineWidth: 14 });
  ctx.restore();
  if (local >= NAME_AT) {
    drawPopText(ctx, round.name.toUpperCase(), 540, 1722, local - NAME_AT, { font, size: 104, color: skin.theme.accent, outline: "#ffffff", maxWidth: 900 });
    drawConfetti(ctx, 540, 1500, local - NAME_AT, cloth.colors.map(() => lighten(skin.theme.accent, 0.3)).concat("#ffb938", "#38bdf8"), index + 3, 80);
  }
  for (const { event, ageSec } of recentEvents(result.events, simSec, 0.7)) {
    if (event.type === "milestone" || event.type === "victory") drawShockwave(ctx, 540, 1428, 620, skin.theme.accent, ageSec / 0.7, 12);
  }
}

function drawHud({ ctx, result, skin, simSec }: Scene<FlagResult>): void {
  const index = Math.min(result.rounds.length - 1, Math.floor(simSec / ROUND_SEC));
  const local = simSec - index * ROUND_SEC;
  drawTitle(ctx, skin, { titleY: 150, titleSize: 78 });
  drawText(ctx, `${index + 1} / ${result.rounds.length}`, 540, 216, { font: skin.theme.font, size: 38, weight: "regular", color: withAlpha(skin.theme.text, 0.6) });
  drawHandle(ctx, skin, 1800);
  if (local < 0.18 && index > 0) {
    ctx.fillStyle = `rgba(255,255,255,${1 - local / 0.18})`;
    ctx.fillRect(0, 0, 1080, 1920);
  }
}

/** Colors pour through a funnel and settle into a flag to recognize. */
export const flag = defineFormat<FlagParams, FlagResult>({
  id: "flag",
  name: "Guess the flag",
  summary: "Colors pour into a flag that viewers try to guess.",
  references: ["DhDwflqhY6k"],
  factions: { min: 1, max: 1 },
  uses: {
    theme: ["background", "accent", "text", "font", "backdrop"],
    copy: ["title", "handle"],
  },
  paramsSchema,
  stage: { x: 0, y: 240, width: 1080, height: 1520 },
  simulate: simulateFlag,
  score: () => 0,
  direct: (result) => ({
    beats: result.rounds.map((_, round) => ({
      fromSec: round * ROUND_SEC + FILL_TO - 2.4,
      toSec: round * ROUND_SEC + NAME_AT + 0.9,
      zoom: 1.05,
      focus: fixed(540, 1250),
    })),
  }),
  assets: () => POOL.map(([code]) => wide(code)),
  drawWorld,
  drawHud,
  describe: (result) => ({
    title: `Guess the flag from its colors (${result.rounds.length} rounds)`,
    description: "Say it before the last grain lands. How many did you get?",
    hashtags: ["#guesstheflag", "#geography", "#quiz", "#shorts"],
  }),
});
