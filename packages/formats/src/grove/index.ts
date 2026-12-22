import { createRng, easeInCubic, easeOutBack, easeOutCubic, progress } from "@sve/core";
import { createLayer, drawConfetti, drawGlow, drawShards, drawShockwave, drawText, withAlpha, type Ctx } from "@sve/render";
import { fixed, glimpse, recentEvents } from "../beats";
import { defineFormat, type Scene } from "../contract";
import { drawHandle } from "../overlays";
import { groveParamsSchema, ISLAND, SEED_FALL_SEC, simulateGrove, type GroveParams, type GroveResult } from "./simulate";
import { ARM, PIVOT } from "./swing";

const PLANTS = ["deciduous-tree", "palm-tree", "evergreen-tree", "hibiscus", "cherry-blossom", "sunflower"].map((name) => `emoji/${name}.svg`);
const FLOWER_FROM = 3;
const POD = "emoji/green-apple.svg";
const HORIZON = 905;
/** Extra sea around the frame for camera moves. */
const MARGIN = 420;

/** Shoreline as a wobbly ellipse; `grow` offsets it outward. */
function shore(ctx: Ctx, grow: number): void {
  ctx.beginPath();
  for (let i = 0; i <= 90; i += 1) {
    const angle = (i / 90) * Math.PI * 2;
    const wobble = 1 + 0.035 * Math.sin(angle * 3 + 1) + 0.02 * Math.sin(angle * 5 + 2);
    const x = ISLAND.x + Math.cos(angle) * (ISLAND.halfWidth * wobble + grow);
    const y = ISLAND.y + Math.sin(angle) * (ISLAND.halfHeight * wobble * 1.08 + grow);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

let scenery: { sand: string; canvas: HTMLCanvasElement } | undefined;

/** Sea, shore and sand never move, so they are painted once per sand color. */
function sceneryLayer(sand: string): HTMLCanvasElement {
  if (scenery?.sand === sand) return scenery.canvas;
  const { canvas, ctx } = createLayer(1080 + 2 * MARGIN, 1920 + MARGIN);
  ctx.translate(MARGIN, 0);
  const sea = ctx.createLinearGradient(0, HORIZON, 0, 1920);
  sea.addColorStop(0, "#1f7fb8");
  sea.addColorStop(0.35, "#1fa3b8");
  sea.addColorStop(0.62, "#176a92");
  sea.addColorStop(1, "#0c3f69");
  ctx.fillStyle = sea;
  ctx.fillRect(-MARGIN, HORIZON, 1080 + 2 * MARGIN, 1920 + MARGIN - HORIZON);
  for (const [grow, alpha] of [[46, 0.18], [28, 0.3], [13, 0.55]] as const) {
    shore(ctx, grow);
    ctx.fillStyle = `rgba(120,240,225,${alpha})`;
    ctx.fill();
  }
  shore(ctx, 5);
  ctx.fillStyle = "#fff8e2";
  ctx.fill();
  shore(ctx, 0);
  ctx.fillStyle = sand;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const rng = createRng("sand");
  for (let i = 0; i < 420; i += 1) {
    ctx.fillStyle = rng.chance(0.5) ? "rgba(255,255,255,0.45)" : "rgba(170,130,70,0.28)";
    ctx.beginPath();
    ctx.arc(rng.range(40, 1040), rng.range(ISLAND.y - 230, ISLAND.y + 230), rng.range(1.5, 4), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  scenery = { sand, canvas };
  return canvas;
}

function drawSky(ctx: Ctx, simSec: number, golden: number): void {
  drawGlow(ctx, "#fff3c4", 860, 420, 330 + golden * 500, 0.55 + golden * 0.35);
  ctx.fillStyle = "#fff6d0";
  ctx.beginPath();
  ctx.arc(860, 420, 52, 0, Math.PI * 2);
  ctx.fill();
  const rng = createRng("clouds");
  for (let i = 0; i < 8; i += 1) {
    const y = rng.range(90, 840);
    const scale = rng.range(0.5, 1.15);
    const x = ((rng.range(0, 1500) + simSec * rng.range(8, 22)) % 1500) - 210;
    ctx.fillStyle = `rgba(255,255,255,${rng.range(0.55, 0.9)})`;
    ctx.beginPath();
    for (const [dx, dy, radius] of [[-70, 8, 34], [-26, -10, 46], [30, -4, 40], [74, 10, 28]] as const) {
      ctx.moveTo(x + dx * scale + radius * scale, y + dy * scale);
      ctx.ellipse(x + dx * scale, y + dy * scale, radius * scale * 1.3, radius * scale * 0.72, 0, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  if (golden <= 0) return;
  ["#ff5964", "#ff9f43", "#ffe66d", "#6bdc8b", "#4cb8ff", "#9b6bff"].forEach((color, band) => {
    ctx.strokeStyle = withAlpha(color, 0.75 * golden);
    ctx.lineWidth = 27;
    ctx.beginPath();
    ctx.arc(540, HORIZON + 30, 520 - band * 26, Math.PI, Math.PI * (1 + easeOutCubic(golden)));
    ctx.stroke();
  });
}

function drawWorld({ ctx, result, skin, sprites, simSec }: Scene<GroveResult>): void {
  const golden = progress(simSec, result.decidedSec, result.decidedSec + 1);
  drawSky(ctx, simSec, golden);
  ctx.drawImage(sceneryLayer(skin.theme.arena), -MARGIN, 0);

  const grown = result.trees
    .map((tree, index) => ({ ...tree, index, age: simSec - tree.hitSec - SEED_FALL_SEC }))
    .filter((tree) => tree.age > 0)
    .sort((a, b) => a.y - b.y);
  ctx.save();
  shore(ctx, 0);
  ctx.clip();
  for (const tree of grown) {
    const spread = easeOutCubic(progress(tree.age, 0, 0.8));
    ctx.fillStyle = tree.index % 2 === 0 ? "#57b947" : "#49a83e";
    ctx.beginPath();
    ctx.ellipse(tree.x, tree.y + 6, 78 * spread, 40 * spread, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  for (const tree of grown) {
    const isFlower = tree.kind >= FLOWER_FROM;
    const cheer = golden > 0 ? Math.abs(Math.sin(simSec * 7 + tree.x)) * 14 : 0;
    const size = (isFlower ? 62 : 132) * tree.size * easeOutBack(progress(tree.age, 0, 0.45));
    const image = sprites.image(PLANTS[tree.kind] ?? POD);
    ctx.save();
    ctx.translate(tree.x, tree.y + 12 - cheer);
    ctx.rotate(Math.sin(simSec * 1.8 + tree.x) * 0.035);
    ctx.drawImage(image, -size / 2, -size, size, size);
    ctx.restore();
  }

  for (const tree of result.trees) {
    const t = progress(simSec, tree.hitSec, tree.hitSec + SEED_FALL_SEC);
    if (t <= 0 || t >= 1) continue;
    const x = tree.fromX + (tree.x - tree.fromX) * t;
    const y = tree.fromY + (tree.y - tree.fromY) * easeInCubic(t) - Math.sin(t * Math.PI) * 60;
    drawGlow(ctx, "#ffe66d", x, y, 44, 0.9);
    ctx.fillStyle = "#fff6c9";
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  const podImage = sprites.image(POD);
  for (const pod of result.pods) {
    if (simSec < pod.fromSec || simSec >= pod.hitSec || golden > 0) continue;
    const size = 52 * easeOutBack(progress(simSec, pod.fromSec, pod.fromSec + 0.35));
    ctx.save();
    ctx.translate(pod.x, pod.y + Math.sin(simSec * 3 + pod.x) * 5);
    ctx.rotate(Math.sin(simSec * 2.4 + pod.y) * 0.2);
    ctx.drawImage(podImage, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  const at = (channel: number, sec = simSec): number => result.arm.sample(Math.max(0, sec), channel);
  ctx.lineCap = "round";
  for (let i = 26; i >= 1; i -= 1) {
    ctx.strokeStyle = `rgba(255,255,255,${0.32 * (1 - i / 27)})`;
    ctx.lineWidth = 13 * (1 - i / 34);
    ctx.beginPath();
    ctx.moveTo(at(2, simSec - i * 0.012), at(3, simSec - i * 0.012));
    ctx.lineTo(at(2, simSec - (i - 1) * 0.012), at(3, simSec - (i - 1) * 0.012));
    ctx.stroke();
  }
  const joints = [{ ...PIVOT }, { x: at(0), y: at(1) }, { x: at(2), y: at(3) }] as const;
  for (const [width, color] of [[23, "#7d2a22"], [15, "#d2574a"]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(joints[0].x, joints[0].y);
    ctx.lineTo(joints[1].x, joints[1].y);
    ctx.lineTo(joints[2].x, joints[2].y);
    ctx.stroke();
  }
  [[joints[0], 13, "#6b4a2f"], [joints[1], 15, "#a8392d"], [joints[2], 29, "#e23b3b"]].forEach((entry) => {
    const [joint, radius, color] = entry as [{ x: number; y: number }, number, string];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(joint.x, joint.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.arc(joint.x - radius * 0.3, joint.y - radius * 0.35, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
  });

  for (const { event, ageSec, index } of recentEvents(result.events, simSec, 0.8)) {
    if (event.type === "note") {
      drawShockwave(ctx, event.x ?? 0, event.y ?? 0, ARM, "#ffffff", ageSec / 0.7, 7);
      drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 14, size: 15, speed: 520, gravity: 700, lifeSec: 0.8, colors: ["#8ee85a", "#ffe66d", "#ffffff"], seed: index, shape: "circle" });
    } else if (event.type === "spawn") {
      drawShards(ctx, event.x ?? 0, event.y ?? 0, ageSec, { count: 8, size: 13, speed: 260, gravity: 500, lifeSec: 0.6, colors: ["#8ee85a", "#ecd9a0"], seed: index, direction: -Math.PI / 2, spread: 2 });
    }
  }
  if (golden > 0) {
    ctx.fillStyle = `rgba(255,205,90,${0.2 * golden})`;
    ctx.fillRect(-MARGIN, -MARGIN, 1080 + 2 * MARGIN, 1920 + 2 * MARGIN);
  }
}

function drawHud({ ctx, result, skin, simSec }: Scene<GroveResult>): void {
  const { theme, copy } = skin;
  const hits = result.trees.filter((tree) => tree.hitSec + SEED_FALL_SEC <= simSec).length;
  const latest = result.trees[hits - 1];
  const pulse = latest ? 1 + 0.12 * (1 - progress(simSec - latest.hitSec - SEED_FALL_SEC, 0, 0.25)) : 1;
  const shadow = { outline: "rgba(20,60,110,0.55)" };
  drawText(ctx, copy.title, 540, 196, { font: theme.font, size: 62, color: "#ffffff", ...shadow });
  drawText(ctx, `${Math.round((hits / result.goal) * 100)}% *green*`, 540, 288, { font: theme.font, size: 104 * pulse, color: "#ffffff", accent: theme.accent, ...shadow });
  drawHandle(ctx, skin, 1540);
  const age = simSec - result.decidedSec;
  if (age > 0) drawConfetti(ctx, 540, 900, age, ["#ff5964", "#ffe66d", "#6bdc8b", "#4cb8ff", "#ffffff"], 21, 130);
}

/** The physics plays the tune: every collision is a note and a tree. */
export const grove = defineFormat<GroveParams, GroveResult>({
  id: "grove",
  name: "Musical grove",
  summary: "Each bounce plants a tree until the island is green.",
  references: ["Dg5KBgjtBDG"],
  factions: { min: 1, max: 1 },
  uses: {
    theme: ["background", "arena", "accent", "font", "backdrop"],
    copy: ["title", "handle"],
    coldOpen: true,
    song: { hit: "pod", hits: "pods" },
  },
  paramsSchema: groveParamsSchema,
  stage: { x: 0, y: 300, width: 1080, height: 1200 },
  simulate: simulateGrove,
  score: (result) => (result.stats.finished ? 60 - Number(result.stats.slowestGapSec) * 6 - Number(result.stats.rushed ?? 0) * 4 - Math.abs(result.decidedSec - 36) * 1.2 : -Infinity),
  direct(result) {
    const last = result.trees.at(-1);
    if (!last) return { beats: [] };
    return {
      beats: [
        { fromSec: last.hitSec - 0.7, toSec: last.hitSec + 0.35, speed: result.followsSong ? 1 : 0.35, zoom: 1.45, focus: fixed(last.fromX, last.fromY), spotlight: 0.25 },
      ],
      shake: { note: 2 },
      coldOpen: glimpse(result.decidedSec + 0.7, fixed(540, 1000), { text: "IT STARTED AS *SAND*" }, 1.08),
    };
  },
  assets: () => [...PLANTS, POD],
  drawWorld,
  drawHud,
  describe: (result) => ({
    title: "Every hit grows a tree",
    description: `The pendulum plays ${result.followsSong ? "the song" : "a tune"} one collision at a time. Wait for the last tree.`,
    hashtags: ["#satisfying", "#physics", "#music", "#shorts"],
  }),
});
