import { getFormat, videoSpecSchema, type SeedReport, type VideoSpec } from "@sve/formats";
import { skinSchema, type Skin } from "@sve/skins";
import { z } from "zod";
import { asObject, type JsonObject } from "./json";

/** What the editor changes: raw spec and skin, exactly as they will be written. */
export interface VideoDocument {
  spec: JsonObject;
  skin: JsonObject;
}

/** The same document after validation, ready to simulate. */
export interface ParsedDocument {
  spec: VideoSpec;
  skin: Skin;
}

export type ParseResult = { ok: true; parsed: ParsedDocument } | { ok: false; error: string };

export function parseDocument(document: VideoDocument): ParseResult {
  const spec = videoSpecSchema.safeParse(document.spec);
  if (!spec.success) return { ok: false, error: z.prettifyError(spec.error) };
  const skin = skinSchema.safeParse(document.skin);
  if (!skin.success) return { ok: false, error: `Characters and colors:\n${z.prettifyError(skin.error)}` };
  try {
    const params = getFormat(spec.data.format).paramsSchema.safeParse(spec.data.params);
    if (!params.success) return { ok: false, error: `Parameters:\n${z.prettifyError(params.error)}` };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  return { ok: true, parsed: { spec: spec.data, skin: skin.data } };
}

/** Everything that changes the simulation or the edit; text and theme do not. */
export const runKeyOf = ({ spec, skin }: ParsedDocument): string =>
  JSON.stringify([spec.format, spec.seed, spec.params, spec.coldOpen, spec.clock, skin.factions, spec.audio.song ?? skin.audio.song]);

/** Why a video cannot be published yet; the server applies the same rule. */
export function publishProblem({ score, videoSec }: SeedReport): string | null {
  if (!Number.isFinite(score)) return "This run never reaches an ending.";
  if (videoSec < 30 || videoSec > 60) return `The video lasts ${videoSec.toFixed(1)}s; published videos last 30 to 60s.`;
  return null;
}

/** On-screen title without the accent marks, for lists and headings. */
export function titleOf(spec: unknown, skin: unknown, fallback: string): string {
  const title = asObject(asObject(spec).copy).title ?? asObject(asObject(skin).copy).title;
  return typeof title === "string" && title.trim() ? title.replaceAll("*", "") : fallback;
}

/** File name for a title: `Goku vs. Você` becomes `goku-vs-voce`. */
export const slugOf = (title: string): string =>
  title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");

/** `base`, or the first `base-2`, `base-3`... that is free. */
export function freeName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let suffix = 2; ; suffix += 1) if (!taken.has(`${base}-${suffix}`)) return `${base}-${suffix}`;
}
