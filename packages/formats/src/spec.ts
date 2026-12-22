import { audioSchema, copySchema, type Skin } from "@sve/skins";
import { z } from "zod";
import { clockStyleSchema } from "./clock";

/**
 * Same fields, all optional and without defaults: an override must hold only
 * what the spec wrote, or defaults would erase the skin's own values.
 */
function overridesOf<TShape extends z.ZodRawShape>(schema: z.ZodObject<TShape>): z.ZodType<Partial<z.output<z.ZodObject<TShape>>>> {
  const fields = Object.entries(schema.shape).map(([key, field]) => [key, (field instanceof z.ZodDefault ? field.removeDefault() : (field as z.ZodType)).optional()]);
  return z.object(Object.fromEntries(fields)) as unknown as z.ZodType<Partial<z.output<z.ZodObject<TShape>>>>;
}

/**
 * A reproducible video: format + skin + seed + overrides. Specs are
 * versioned in `specs/`; rendered files are not.
 */
export const videoSpecSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  format: z.string().min(1),
  /** Skin id, resolved to `skins/<id>.json`. */
  skin: z.string().min(1),
  seed: z.string().min(1),
  params: z.record(z.string(), z.unknown()).default({}),
  copy: overridesOf(copySchema).default({}),
  audio: overridesOf(audioSchema).default({}),
  /** Opens on a glimpse of the climax, then rewinds. */
  coldOpen: z.boolean().default(true),
  /** Countdown, progress bar, both or none; the format decides when omitted. */
  clock: clockStyleSchema.optional(),
});
export type VideoSpec = z.infer<typeof videoSpecSchema>;

/** Drops keys the spec left undefined so they cannot erase skin values. */
function defined<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<T>;
}

/** Applies a spec's copy and audio overrides on top of its skin. */
export function dressSkin(skin: Skin, spec: VideoSpec): Skin {
  return {
    ...skin,
    copy: { ...skin.copy, ...defined(spec.copy) },
    audio: { ...skin.audio, ...defined(spec.audio) },
  };
}
