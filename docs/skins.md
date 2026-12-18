# Skins

A skin is a deliverable feature, not a lock-in: it is the customization layer
that turns one format engine into many different videos. The swarm engine
alone becomes an elemental battle, a classic rock-paper-scissors war, a funny
world-leaders arena, an artists showdown or a meme fight by swapping skins.

## What a skin controls

- **Factions**: labels, glyphs (emoji, initials, symbols), colors, glow, and
  optional image assets (portrait cutouts, meme images).
- **Palette**: background, arena, grid, text and accent colors (neon themes
  included).
- **Copy**: title, subtitle, win banner template, comment prompt.
- **Audio identity**: musical scale, ambience chord, per-event SFX recipes
  (instrument — plucked string, bubble pop, arcade coin, brass, drum or raw
  synth — pitch, decay, gain, brightness), an optional rhythmic groove
  (kick, hats, bass, with event notes quantized to its sixteenth-note grid),
  collision ticks, reverb, plus an optional licensed sample pack layered
  over synthesis. A leaders skin can sound like a brass anthem over a slow
  drum groove, a meme skin like arcade coins, an elemental skin like glass
  bubbles — same events, different feeling.

## Built-in skins

| Skin | Theme | Audio identity | Rights review |
|------|-------|----------------|---------------|
| `elemental-neon` | Fire / leaf / water | Glass-bubble conversions, arcade-coin accents, 108 BPM groove | No |
| `classic-rps` | Rock / paper / scissors | Marimba plucks, 112 BPM groove | No |
| `world-leaders` | Satirical leaders template | Filtered brass, drums, 96 BPM groove | Yes |
| `meme-arena` | Cat / frog / banana archetypes | Arcade coins, 124 BPM groove | Yes |

## Creating a leaders, artists or meme skin

1. Copy a built-in skin in `packages/formats/src/builtin-skins.ts` or load one
   from JSON validated by `skinSchema`.
2. Set faction labels and glyphs; attach portrait/meme images via
   `asset: { kind: "image", src, license, source }`. License and source are
   mandatory — the schema rejects assets without them. Portraits are
   operator-supplied per video; the engine bundles none.
3. Tune the audio profile, or attach a `samplePack` with license metadata to
   layer real samples over synthesis.
4. Set `requiresRightsReview: true` whenever the theme references real
   people or third-party IP. The flag travels into CLI summaries and
   metadata so publishing checks rights and platform policy first.
5. Register the skin in `createBuiltinSkinRegistry` (or a runtime registry)
   and run `npm run cli -- mine --skin <id>` to verify it end to end.

## Design rules

- Formats never import a concrete skin; they receive one.
- Skins never contain simulation rules; they only present outcomes.
- Every external asset or sample carries license + source, no exceptions.
