import type { FormatHandle } from "@sve/formats";
import { spritePath, spriteSchema } from "@sve/skins";
import { asObject, type JsonObject } from "../lib/json";
import { factionsOf } from "../lib/skins";
import { AssetImage } from "./option-picker";

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A contestant as its skin draws it: picture over its color, or a plain ball. */
export function CharacterPicture({ faction }: { faction: JsonObject }) {
  const sprite = spriteSchema.safeParse(faction.sprite);
  const path = sprite.success ? spritePath(sprite.data) : undefined;
  const color = text(faction.color);
  return (
    <span aria-hidden="true" className="grid size-full place-items-center p-0.5" style={{ background: `${color}33` }}>
      {path ? <AssetImage path={path} /> : <span className="size-3/4 rounded-full" style={{ background: color }} />}
    </span>
  );
}

/** What sets a look apart in a format: its first characters, or its colors. */
export function LookPicture({ skin, format }: { skin: unknown; format: FormatHandle }) {
  if (format.uses.cast?.fields.includes("sprite")) {
    return (
      <span className="grid size-full grid-cols-2 gap-px">
        {factionsOf(skin).slice(0, 4).map((faction, index) => <CharacterPicture key={index} faction={faction} />)}
      </span>
    );
  }
  const { background, accent } = asObject(asObject(skin).theme);
  const [top, bottom] = Array.isArray(background) ? background.map(text) : [];
  return (
    <span className="grid size-full place-items-center" style={{ background: `linear-gradient(${top}, ${bottom})` }}>
      <span className="size-2/5 rounded-full" style={{ background: text(accent) }} />
    </span>
  );
}
