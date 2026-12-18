import type { AudioProfile } from "@sve/audio";
import { z } from "zod";

/**
 * An external visual asset a skin may attach to a faction, for example a
 * portrait cutout for a leaders theme or a meme image. License and source
 * are required fields: a skin that cannot say where its assets came from
 * cannot be registered.
 */
export interface SkinAsset {
  kind: "image";
  /** Path relative to the assets directory, or an https URL. */
  src: string;
  /** SPDX identifier or a short license description. */
  license: string;
  /** Where the asset came from. */
  source: string;
}

/**
 * One competing side as presented by a skin. Simulation code only ever sees
 * faction indexes; everything human-facing lives here.
 */
export interface SkinFaction {
  id: string;
  label: string;
  /** Glyph drawn inside the agent: emoji, initials or a short symbol. */
  glyph: string;
  color: string;
  glowColor: string;
  asset?: SkinAsset;
}

/**
 * A skin is a complete, swappable presentation layer over a format:
 * factions, palette, copy and sound identity. Skins are how the same engine
 * becomes an elemental battle, a funny world-leaders arena, an artists
 * showdown or a meme war. They are customization, never lock-in: formats run
 * with any skin that supplies the required factions.
 */
export interface Skin {
  id: string;
  name: string;
  description: string;
  tags: readonly string[];
  palette: {
    background: string;
    arena: string;
    grid: string;
    text: string;
    accent: string;
  };
  factions: readonly SkinFaction[];
  copy: {
    title: string;
    subtitle: string;
    /** Template with a `{winner}` placeholder. */
    winTemplate: string;
    commentPrompt: string;
  };
  audio: AudioProfile;
  /**
   * True when the theme references real people (leaders, artists) or
   * third-party IP (memes, brands). Such skins are allowed as customization
   * but are flagged for rights and platform-policy review before publishing.
   */
  requiresRightsReview: boolean;
}

/**
 * Runtime schema mirroring {@link Skin}, used to validate skins loaded from
 * JSON files created by humans or agents.
 */
export const skinSchema: z.ZodType<Skin> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  tags: z.array(z.string()),
  palette: z.object({
    background: z.string(),
    arena: z.string(),
    grid: z.string(),
    text: z.string(),
    accent: z.string(),
  }),
  factions: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        glyph: z.string().min(1),
        color: z.string(),
        glowColor: z.string(),
        asset: z
          .object({
            kind: z.literal("image"),
            src: z.string().min(1),
            license: z.string().min(1),
            source: z.string().min(1),
          })
          .optional(),
      }),
    )
    .min(2),
  copy: z.object({
    title: z.string(),
    subtitle: z.string(),
    winTemplate: z.string(),
    commentPrompt: z.string(),
  }),
  audio: z.object({
    id: z.string(),
    scaleRootHz: z.number().positive(),
    scaleSemitones: z.array(z.number()),
    masterGain: z.number().min(0).max(1),
    ambience: z.object({
      chordSemitones: z.array(z.number()),
      gain: z.number().min(0),
      waveform: z.enum(["sine", "triangle", "square", "sawtooth"]),
    }),
    sfx: z.object({
      convert: sfxRecipeSchema(),
      eliminateFaction: sfxRecipeSchema(),
      milestone: sfxRecipeSchema(),
      victory: sfxRecipeSchema(),
    }),
    groove: z
      .object({
        bpm: z.number().positive(),
        kickGain: z.number().min(0),
        hatGain: z.number().min(0),
        bassGain: z.number().min(0),
        quantize: z.boolean(),
      })
      .optional(),
    reverbMix: z.number().min(0).max(1).optional(),
    collisionGain: z.number().min(0).optional(),
    samplePack: z
      .object({
        id: z.string(),
        license: z.string().min(1),
        source: z.string().min(1),
        files: z.record(z.string(), z.string()),
      })
      .optional(),
  }),
  requiresRightsReview: z.boolean(),
});

function sfxRecipeSchema() {
  return z.object({
    waveform: z.enum(["sine", "triangle", "square", "sawtooth"]),
    instrument: z.enum(["synth", "pluck", "bubble", "coin", "brass", "drum"]).optional(),
    brightness: z.number().min(0).max(1).optional(),
    baseHz: z.number().positive(),
    decaySec: z.number().positive(),
    gain: z.number().min(0).max(1),
    pitchBend: z.number().positive(),
  });
}

/**
 * Registry of available skins, keyed by id. New skins register here (or are
 * loaded from JSON and validated with {@link skinSchema}) without touching
 * format code.
 */
export class SkinRegistry {
  readonly #skins = new Map<string, Skin>();

  /**
   * Registers a skin after validating it against the schema.
   *
   * @throws If the skin is invalid or its id is already registered.
   */
  register(skin: Skin): void {
    const parsed = skinSchema.parse(skin);
    if (this.#skins.has(parsed.id)) {
      throw new Error(`Skin already registered: ${parsed.id}`);
    }
    this.#skins.set(parsed.id, parsed);
  }

  /**
   * Returns a skin by id.
   *
   * @throws If no skin with that id is registered.
   */
  get(id: string): Skin {
    const skin = this.#skins.get(id);
    if (!skin) throw new Error(`Unknown skin: ${id}`);
    return skin;
  }

  /** Lists every registered skin, in registration order. */
  list(): Skin[] {
    return [...this.#skins.values()];
  }
}
