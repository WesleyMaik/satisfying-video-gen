import { videoSpecSchema, type VideoSpec } from "@sve/formats";
import { parseSkin, type Skin } from "@sve/skins";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { z } from "zod";

/** Repository root; the CLI always runs from there through `npm run cli`. */
export const ROOT = resolve(import.meta.dirname, "../../..");
export const ASSETS_DIR = join(ROOT, "assets");
export const OUT_DIR = join(ROOT, "out");
const SKINS_DIR = join(ROOT, "skins");
const SPECS_DIR = join(ROOT, "specs", "videos");

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function listSkins(): Skin[] {
  return readdirSync(SKINS_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => parseSkin(readJson(join(SKINS_DIR, file)), file));
}

export function loadSkin(id: string): Skin {
  const path = join(SKINS_DIR, `${id}.json`);
  if (!existsSync(path)) {
    throw new Error(`Unknown skin "${id}". Available: ${listSkins().map((skin) => skin.id).join(", ")}`);
  }
  return parseSkin(readJson(path), `${id}.json`);
}

/** Ids of every versioned video spec. */
export function listSpecs(): string[] {
  return readdirSync(SPECS_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => basename(file, ".json"));
}

/** Loads a spec by path or by id inside `specs/videos`. */
export function loadSpec(reference: string): VideoSpec {
  const path = reference.endsWith(".json") ? resolve(reference) : join(SPECS_DIR, `${reference}.json`);
  const parsed = videoSpecSchema.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`Invalid spec ${basename(path)}:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
