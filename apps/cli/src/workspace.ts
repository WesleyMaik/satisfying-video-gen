import { videoSpecSchema, type VideoSpec } from "@sve/formats";
import { parseSkin, type Skin } from "@sve/skins";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { z } from "zod";

/** Repository root; the CLI always runs from there through `npm run cli`. */
export const ROOT = resolve(import.meta.dirname, "../../..");
export const ASSETS_DIR = join(ROOT, "assets");
/** Files of the owner, out of git: `sfx`, `music` and `characters`. */
export const UPLOADS_DIR = join(ASSETS_DIR, "uploads");
export const OUT_DIR = join(ROOT, "out");
export const SHEETS_DIR = join(OUT_DIR, "sheets");
export const AUDIO_DIR = join(OUT_DIR, "audio");
export const VIDEOS_DIR = join(OUT_DIR, "videos");
/** Templates of the project, in git. */
export const SKINS_DIR = join(ROOT, "skins");
export const SPECS_DIR = join(ROOT, "specs", "videos");
/** Files of the owner, out of git; one with the name of a template replaces it. */
export const OWN_SKINS_DIR = join(ROOT, "library", "skins");
export const OWN_SPECS_DIR = join(ROOT, "library", "videos");
const SKIN_FOLDERS = [OWN_SKINS_DIR, SKINS_DIR];
const SPEC_FOLDERS = [OWN_SPECS_DIR, SPECS_DIR];

/**
 * Folder of one render run, named by local time so that runs sort by age and
 * a new take never replaces an older one.
 */
export function renderRunDir(startedAt: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  const day = [startedAt.getFullYear(), pad(startedAt.getMonth() + 1), pad(startedAt.getDate())].join("-");
  return join(VIDEOS_DIR, `${day}_${pad(startedAt.getHours())}-${pad(startedAt.getMinutes())}`);
}

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function idsIn(folders: readonly string[]): string[] {
  const files = folders.filter((folder) => existsSync(folder)).flatMap((folder) => readdirSync(folder));
  return [...new Set(files.filter((file) => file.endsWith(".json")).map((file) => basename(file, ".json")))].sort();
}

/** The first folder that has the file wins. */
const findIn = (folders: readonly string[], id: string): string | undefined => folders.map((folder) => join(folder, `${id}.json`)).find((path) => existsSync(path));

export function listSkins(): Skin[] {
  return idsIn(SKIN_FOLDERS).map((id) => loadSkin(id));
}

/** `folders` narrows the search; tests read only the templates. */
export function loadSkin(id: string, folders: readonly string[] = SKIN_FOLDERS): Skin {
  const path = findIn(folders, id);
  if (!path) throw new Error(`Unknown skin "${id}". Available: ${idsIn(folders).join(", ")}`);
  return parseSkin(readJson(path), `${id}.json`);
}

/** Ids of every video: the templates and the ones of the owner. */
export const listSpecs = (folders: readonly string[] = SPEC_FOLDERS): string[] => idsIn(folders);

/** Loads a spec by path or by id. */
export function loadSpec(reference: string, folders: readonly string[] = SPEC_FOLDERS): VideoSpec {
  const path = reference.endsWith(".json") ? resolve(reference) : findIn(folders, reference);
  if (!path) throw new Error(`Unknown video "${reference}". It is not in library/videos or specs/videos`);
  const parsed = videoSpecSchema.safeParse(readJson(path));
  if (!parsed.success) throw new Error(`Invalid spec ${basename(path)}:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
