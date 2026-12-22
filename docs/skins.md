# Skins

A skin is one JSON file: contestants, colors, text and sound. The templates are
in `skins/`; yours go in `library/skins/`, out of git, and replace a template
of the same name.
Any format accepts any skin with a supported number of factions
(`npm run cli -- formats`). Formats draw only part of a skin: each one lists it in
`uses`, and the Studio, which calls a skin a "look", hides the rest.

```json
{
  "id": "my-duel",
  "name": "My duel",
  "factions": [
    { "id": "a", "label": "Fire", "color": "#ff5a1f", "sprite": { "kind": "emoji", "name": "fire" } },
    { "id": "b", "label": "Brazil", "color": "#12a150", "sprite": { "kind": "flag", "code": "br" } }
  ],
  "theme": { "background": ["#0a0614", "#04030a"], "arena": "#0b0716", "accent": "#ffd23f", "text": "#ffffff", "font": "montserrat" },
  "copy": { "title": "FIRE *vs* BRAZIL", "handle": "@yourchannel" },
  "audio": { "music": "phonk", "sounds": { "bounce": "boing" }, "memes": { "victory": "airhorn" } }
}
```

Render it with a spec that names it, for example
`{ "id": "my-duel", "format": "territory", "skin": "my-duel", "seed": "territory-26" }`.

## Sprites

| Kind | Fields | Notes |
| --- | --- | --- |
| `ball` | none | glossy ball in the faction color |
| `emoji` | `name` | file in `assets/emoji` |
| `flag` | `code` | file in `assets/flags` |
| `image` | `src` | any SVG or PNG under `assets/`; square, transparent; `license` and `source` are optional notes |

`eyes` adds expressive eyes to any sprite. The maze format draws its own.

## Using your own characters

Put the picture in `assets/uploads/characters/` and use an `image` sprite. The
`warrior-tyrant` skin is the "Goku vs Frieza" slot: it ships with original
artwork so it can be published, and accepts your own files in the same place.
Artwork of a real anime, brand or person stays your decision and risk: keep
`requiresRightsReview: true`, which prints a warning on every render.

For `evolve`, replace the seven sprites of `hero-forms` in a copy of the skin and
list your recordings in `audio.voices`: one per form, in order, `null` where the
merge sound should play. The first form is never merged into, so it stays silent.

## Text and handle

`copy` has `title`, `subtitle`, `winner`, `winnerSub` and `handle`. A spec can
override `copy` and `audio` for one video without a new skin.
