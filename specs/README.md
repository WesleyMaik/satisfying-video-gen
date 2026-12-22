# Specs

- `videos/*.json`: one reproducible video per file. The schema is
  `packages/formats/src/spec.ts`.
- `formats/*.md`: what each format must reproduce from its reference.

```json
{
  "id": "brazil-argentina-territory",
  "format": "territory",
  "skin": "brazil-argentina",
  "seed": "territory-26",
  "params": {},
  "copy": { "handle": "@yourchannel" },
  "audio": { "music": "phonk" },
  "coldOpen": true
}
```

Only the first four fields are required. The file name must equal `id`. Tests
replay every spec and require an ending and 30 to 60 seconds.
