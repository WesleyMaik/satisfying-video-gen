/** Procedural voxel animals: one ellipsoid shell plus colored features. */
export interface Voxel {
  x: number;
  y: number;
  z: number;
  color: string;
}

interface Recipe {
  label: string;
  radii: readonly [number, number, number];
  body: readonly [string, string];
  belly: readonly [string, string];
  face: string;
  eye: string;
  beak: string;
  feet: string;
  ears: "tufts" | "round" | "bumps" | "crest" | "none";
  ear: string;
}

const RECIPES = {
  owl: { label: "OWL", radii: [6.4, 8.2, 5.4], body: ["#8a5f43", "#7a5139"], belly: ["#c9a075", "#b98d62"], face: "#f4ecd8", eye: "#f5c431", beak: "#ef8f3a", feet: "#f5c431", ears: "tufts", ear: "#5d3b2b" },
  penguin: { label: "PENGUIN", radii: [6, 8.4, 5.2], body: ["#28303d", "#1f2631"], belly: ["#f5f7fa", "#e6ebf1"], face: "#f5f7fa", eye: "#f5f7fa", beak: "#ff9d2e", feet: "#ff9d2e", ears: "none", ear: "#28303d" },
  frog: { label: "FROG", radii: [7.4, 6.2, 6], body: ["#58b947", "#4aa53b"], belly: ["#d8efa0", "#c9e48d"], face: "#6fcb5b", eye: "#ffffff", beak: "#d85a6a", feet: "#3f9433", ears: "bumps", ear: "#58b947" },
  chick: { label: "CHICK", radii: [6.6, 7, 6], body: ["#ffd84a", "#f7c92f"], belly: ["#ffe98a", "#ffe071"], face: "#ffe98a", eye: "#ffffff", beak: "#ff8a2a", feet: "#ff8a2a", ears: "crest", ear: "#ff5a4a" },
  bear: { label: "BEAR", radii: [7, 7.8, 5.8], body: ["#7b4b2a", "#6d4124"], belly: ["#d7a873", "#c99a65"], face: "#d7a873", eye: "#ffffff", beak: "#2a1a12", feet: "#5a351c", ears: "round", ear: "#7b4b2a" },
} as const satisfies Record<string, Recipe>;

export type CreatureId = keyof typeof RECIPES;
export const CREATURE_IDS = Object.keys(RECIPES) as [CreatureId, ...CreatureId[]];
export const CREATURES = CREATURE_IDS.map((value) => ({ value, label: RECIPES[value].label.charAt(0) + RECIPES[value].label.slice(1).toLowerCase() }));

/** Builds the shell of an animal facing +z, centered on the origin. */
export function buildCreature(id: CreatureId): { label: string; voxels: Voxel[] } {
  const recipe: Recipe = RECIPES[id];
  const [rx, ry, rz] = recipe.radii;
  const inside = (x: number, y: number, z: number): boolean => (x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2 <= 1;
  const voxels = new Map<string, Voxel>();
  const put = (x: number, y: number, z: number, color: string): void => {
    voxels.set(`${x},${y},${z}`, { x, y, z, color });
  };
  const eyeY = Math.round(ry * 0.38);
  for (let x = -8; x <= 8; x += 1) {
    for (let y = -9; y <= 9; y += 1) {
      for (let z = -7; z <= 7; z += 1) {
        if (!inside(x, y, z)) continue;
        const hidden = inside(x + 1, y, z) && inside(x - 1, y, z) && inside(x, y + 1, z) && inside(x, y - 1, z) && inside(x, y, z + 1) && inside(x, y, z - 1);
        if (hidden) continue;
        const tone = (x * 7 + y * 13 + z * 5) & 1;
        let color = recipe.body[tone] ?? recipe.body[0];
        const front = z > 0 && !inside(x, y, z + 1);
        if (front && y < eyeY - 2 && (x / (rx * 0.62)) ** 2 + ((y + ry * 0.25) / (ry * 0.6)) ** 2 < 1) color = recipe.belly[tone] ?? recipe.belly[0];
        if (front && Math.abs(y - eyeY) <= 2 && Math.abs(x) <= 4) color = recipe.face;
        if (front && Math.abs(y - eyeY) <= 1 && Math.abs(Math.abs(x) - 2.5) <= 1.5 && Math.abs(x) >= 1) {
          color = Math.abs(x) === 2 && y <= eyeY && y >= eyeY - 1 ? "#1b1d24" : recipe.eye;
        }
        put(x, y, z, color);
      }
    }
  }
  const surfaceZ = (x: number, y: number): number => Math.floor(rz * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2 - (y / ry) ** 2)));
  for (const x of [-1, 0, 1]) put(x, eyeY - 2, surfaceZ(x, eyeY - 2) + 1, recipe.beak);
  put(0, eyeY - 3, surfaceZ(0, eyeY - 3) + 1, recipe.beak);
  const floor = -Math.floor(ry);
  for (const side of [-1, 1]) {
    for (const dx of [2, 3, 4]) {
      for (const dz of [0, 1, 2, 3]) put(side * dx, floor, dz + 1, recipe.feet);
    }
    const top = Math.floor(ry * 0.8);
    if (recipe.ears === "tufts" || recipe.ears === "round" || recipe.ears === "bumps") {
      const height = recipe.ears === "tufts" ? 4 : 3;
      for (let dy = 0; dy < height; dy += 1) {
        for (const dx of [2, 3, 4]) {
          for (const dz of recipe.ears === "bumps" ? [1, 2, 3] : [0, 1]) {
            if (recipe.ears === "tufts" && dy === height - 1 && dx === 2) continue;
            put(side * dx, top + dy, dz, recipe.ears === "bumps" && dz === 3 && dy === 1 && dx === 3 ? "#1b1d24" : recipe.ear);
          }
        }
      }
    }
  }
  if (recipe.ears === "crest") {
    for (const z of [-1, 0, 1]) for (let dy = 0; dy < 3 - Math.abs(z); dy += 1) put(0, Math.floor(ry) + dy, z, recipe.ear);
  }
  return { label: recipe.label, voxels: [...voxels.values()] };
}
