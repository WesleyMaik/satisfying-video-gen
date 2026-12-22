import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { StudioPaths } from "./store";

export const validSkin = (id: string) => ({
  id,
  name: id,
  factions: [
    { id: "a", label: "A", color: "#ff0000", sprite: { kind: "ball" } },
    { id: "b", label: "B", color: "#0000ff", sprite: { kind: "ball" } },
  ],
  theme: { background: ["#000000", "#111111"], arena: "#222222", accent: "#ffffff", text: "#ffffff" },
  copy: { title: "A *vs* B" },
});

export const validSpec = (id: string, skin = "duel") => ({ id, format: "territory", skin, seed: "territory-1" });

/** A throwaway repository layout; tests never write to the real one. */
export function createWorkspace(): { paths: StudioPaths; dispose: () => void } {
  const root = mkdtempSync(join(tmpdir(), "sve-studio-test-"));
  const paths = {
    specs: join(root, "specs"),
    skins: join(root, "skins"),
    templateSpecs: join(root, "template-specs"),
    templateSkins: join(root, "template-skins"),
    assets: join(root, "assets"),
    out: join(root, "out"),
    videos: join(root, "out", "videos"),
  };
  for (const folder of Object.values(paths)) mkdirSync(folder);
  writeFileSync(join(paths.skins, "duel.json"), JSON.stringify(validSkin("duel")));
  return { paths, dispose: () => rmSync(root, { recursive: true, force: true }) };
}
