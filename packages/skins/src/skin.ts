import { z } from "zod";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "expected #rrggbb");

/**
 * How a contestant is drawn. `image` is the customization door for logos,
 * photos and characters; `license` and `source` are optional notes.
 */
export const spriteSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("emoji"), name: z.string().min(1) }),
  z.object({ kind: z.literal("flag"), code: z.string().length(2) }),
  z.object({ kind: z.literal("ball") }),
  z.object({
    kind: z.literal("image"),
    /** Path relative to `assets/`. */
    src: z.string().min(1),
    license: z.string().optional(),
    source: z.string().optional(),
  }),
]);
export type SpriteSpec = z.infer<typeof spriteSchema>;

export const factionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  color,
  sprite: spriteSchema,
  /** Draws expressive eyes on the sprite; position is relative to its size. */
  eyes: z
    .object({
      y: z.number().min(-0.5).max(0.5).default(0),
      spacing: z.number().positive().default(0.34),
      size: z.number().positive().default(0.17),
    })
    .optional(),
});
export type Faction = z.infer<typeof factionSchema>;

export const FONT_IDS = ["inter", "montserrat", "condensed", "rounded"] as const;

export const themeSchema = z.object({
  background: z.tuple([color, color]),
  arena: color,
  accent: color,
  text: color,
  font: z.enum(FONT_IDS).default("inter"),
  backdrop: z.enum(["plain", "stars", "bricks", "nebula", "grid", "checker"]).default("plain"),
});
export type Theme = z.infer<typeof themeSchema>;

/** Event types that a skin may map to a sound. */
export const SOUND_EVENTS = [
  "bounce", "hit", "convert", "merge", "cut", "break", "spawn", "tick", "clock", "note",
  "powerup", "eliminate", "milestone", "reveal", "victory",
] as const;

export const audioSchema = z.object({
  /** Sound bed under the action. */
  music: z.enum(["arcade", "phonk", "marimba", "suspense", "none"]).default("arcade"),
  bpm: z.number().min(60).max(180).default(120),
  /** MIDI note of the tonic. */
  root: z.number().int().min(36).max(72).default(57),
  /** Public-domain tune played one note per collision, when set. */
  melody: z.enum(["ode-to-joy", "fur-elise", "mountain-king", "turkish-march", "canon"]).optional(),
  /** Event to sound id: a built-in, or a file in `assets/sfx` by base name. */
  sounds: z.partialRecord(z.enum(SOUND_EVENTS), z.string()).default({}),
  /** Sound of merging into each ladder step, by position; `null` keeps `sounds.merge`. */
  voices: z.array(z.string().nullable()).default([]),
  /** Semitones added to the sound of merging into each ladder step, by position. */
  pitches: z.array(z.number().int().min(-24).max(24)).default([]),
  /** Meme stingers on dramatic moments; any sound id. */
  memes: z
    .object({
      eliminate: z.string().optional(),
      spotlight: z.string().optional(),
      victory: z.string().optional(),
      hook: z.string().optional(),
    })
    .default({}),
});
export type AudioIdentity = z.infer<typeof audioSchema>;

/**
 * On-screen copy. Text between asterisks takes the accent color;
 * `{winner}`, `{alive}` and `{others}` are replaced by the format.
 */
export const copySchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().default(""),
  winner: z.string().default("{winner} WINS"),
  winnerSub: z.string().default(""),
  handle: z.string().default(""),
});
export type SkinCopy = z.infer<typeof copySchema>;

export const skinSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** True when the skin shows real people or third-party IP. */
  requiresRightsReview: z.boolean().default(false),
  factions: z.array(factionSchema).min(1),
  theme: themeSchema,
  copy: copySchema,
  audio: audioSchema.prefault({}),
});
export type Skin = z.infer<typeof skinSchema>;

/** Parses untrusted JSON into a skin, naming the file on failure. */
export function parseSkin(value: unknown, origin: string): Skin {
  const parsed = skinSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid skin ${origin}:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

/** Asset path, relative to `assets/`, for a sprite; undefined when procedural. */
export function spritePath(sprite: SpriteSpec): string | undefined {
  switch (sprite.kind) {
    case "emoji":
      return `emoji/${sprite.name}.svg`;
    case "flag":
      return `flags/${sprite.code}.svg`;
    case "image":
      return sprite.src;
    case "ball":
      return undefined;
  }
}
