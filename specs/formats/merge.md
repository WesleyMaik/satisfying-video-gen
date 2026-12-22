# Merge ladder

- Reference: `DhAy2p3tN9E`
- Code: `packages/formats/src/merge`

## Must reproduce

- Small flag balls drop in single file into a neon flask.
- Equal neighbors merge into the next country by land area.
- Ladder of discovered tiers under the flask, `?` for the rest.

## Good seed

The complete ladder is visible when the last ball starts the chain.

## Options

- `drift` (0 to 1, default 0): 0 keeps the perfect column of the reference.
  Above 0 the balls fall off center and pile up in the flask. See
  `specs/videos/countries-pile.json`.
