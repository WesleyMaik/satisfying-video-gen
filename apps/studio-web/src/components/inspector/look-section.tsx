import { Add01Icon, PaintBrush01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { FORMATS } from "@sve/formats";
import { factionSchema, FONT_IDS, spriteSchema, themeSchema, type SpriteSpec } from "@sve/skins";
import { useMemo, useState } from "react";
import { freeName } from "../../lib/document";
import { useEditor } from "../../lib/editor-context";
import { asObject, type JsonObject } from "../../lib/json";
import { castRange, factionsOf, looksFor } from "../../lib/skins";
import { Button } from "../../ui/button";
import { ColorControl, ControlRow, Notice, RemoveButton, Section, SelectControl, SliderControl, SwitchControl, TextControl } from "../controls";
import { CharacterPicture, LookPicture } from "../look-picture";
import { AssetImage, OptionPicker, type PickerOption } from "../option-picker";
import { UploadImageDialog } from "../upload-dialogs";

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const capitalize = (value: string): string => value.charAt(0).toUpperCase() + value.slice(1);
const optionsOf = (values: readonly string[]) => values.map((value) => ({ value, label: capitalize(value) }));
const { eyes } = factionSchema.shape;
const EYE_DEFAULTS = eyes.unwrap().parse({});
const EYE_RANGES = { y: { label: "Eye height", min: -0.5, max: 0.5 }, spacing: { label: "Eye spacing", min: 0.05, max: 1 }, size: { label: "Eye size", min: 0.05, max: 0.6 } } as const;
const COLOR_LABELS = { arena: "Play area color", accent: "Highlight color", text: "Text color" } as const;

/** Characters, colors and font. Shows only what the format draws. */
export function LookSection() {
  const { id, document, library, save, setSkin, replace } = useEditor();
  const { spec, skin } = document;
  const format = FORMATS.find((entry) => entry.id === spec.format);
  if (!format) return null;
  const { cast, theme: themeKeys } = format.uses;
  const pictured = cast?.fields.includes("sprite") === true;
  const factions = factionsOf(skin);
  const theme = asObject(skin.theme);
  const background = Array.isArray(theme.background) ? theme.background.map(text) : [];
  const original = library.skins.find((entry) => entry.id === spec.skin);
  const looks: PickerOption[] = looksFor(format, library, spec.skin).map((entry) => ({
    value: entry.id,
    label: text(asObject(entry.skin).name),
    picture: <LookPicture skin={entry.skin} format={format} />,
  }));
  if (!original) looks.unshift({ value: text(spec.skin), label: text(skin.name), hint: "New", picture: <LookPicture skin={skin} format={format} /> });

  const pickLook = (skinId: string): void => {
    const next = library.skins.find((entry) => entry.id === skinId);
    if (next) replace((current) => ({ spec: { ...current.spec, skin: skinId }, skin: asObject(next.skin) }));
  };
  const separate = (): void => {
    const newId = freeName(id, new Set(library.skins.map((entry) => entry.id)));
    replace((current) => ({ spec: { ...current.spec, skin: newId }, skin: { ...current.skin, id: newId, name: `${text(current.skin.name)} (${id})` } }));
  };

  return (
    <Section title={cast && pictured ? `${capitalize(cast.many)} and colors` : "Colors and font"} icon={PaintBrush01Icon} defaultOpen={save.status === "choice"}>
      {looks.length > 1 && (
        <ControlRow label="Start from" hint={pictured ? `Every ready-made set with ${castRange(format)}.` : "Every ready-made set of colors for this game."}>
          <OptionPicker label="Look" value={text(spec.skin)} options={looks} onChange={pickLook} />
        </ControlRow>
      )}
      {save.sharedWith.length > 0 && (
        <Notice tone="warning">
          <span>
            {save.status === "choice"
              ? `Not saved yet. These characters or colors are also used by ${save.sharedWith.join(", ")}. Who gets the change?`
              : `The change also goes to ${save.sharedWith.join(", ")}.`}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button size="xs" onClick={separate}>
              Only this video
            </Button>
            {save.status === "choice" && (
              <Button size="xs" variant="outline" onClick={save.updateShared}>
                All {save.sharedWith.length + 1} videos
              </Button>
            )}
            {original && (
              <Button size="xs" variant="ghost" onClick={() => pickLook(original.id)}>
                Undo
              </Button>
            )}
          </span>
        </Notice>
      )}
      {cast && (
        <ControlRow label={capitalize(cast.many)} readout={factions.length}>
          <ol className="flex flex-col gap-2">
            {factions.map((faction, index) => (
              <CharacterCard key={index} index={index} faction={faction} noun={cast.one} fields={cast.fields} removable={factions.length > format.factions.min} />
            ))}
          </ol>
          {format.factions.max > format.factions.min && (
            <Button
              size="xs"
              variant="outline"
              className="self-start"
              disabled={factions.length >= format.factions.max}
              onClick={() => {
                const factionId = freeName("character", new Set(factions.map((entry) => text(entry.id))));
                setSkin(["factions"], [...factions, { id: factionId, label: "New", color: "#2f6bff", sprite: { kind: "ball" } }]);
              }}
            >
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
              Add {cast.one}
            </Button>
          )}
        </ControlRow>
      )}
      <ControlRow label="Background and text">
        <div className="flex flex-col gap-3 rounded-xl bg-surface-1/60 p-2.5">
          {themeKeys.includes("background") &&
            ["Background, top", "Background, bottom"].map((label, index) => (
              <ColorControl key={label} label={label} value={background[index] ?? ""} onChange={(color) => setSkin(["theme", "background"], [0, 1].map((side) => (side === index ? color : (background[side] ?? "#000000"))))} />
            ))}
          {(["arena", "accent", "text"] as const)
            .filter((key) => themeKeys.includes(key))
            .map((key) => (
              <ColorControl key={key} label={COLOR_LABELS[key]} value={text(theme[key])} onChange={(color) => setSkin(["theme", key], color)} />
            ))}
          {themeKeys.includes("font") && <SelectControl label="Font" value={text(theme.font) || "inter"} options={optionsOf(FONT_IDS)} onChange={(font) => setSkin(["theme", "font"], font)} />}
          {themeKeys.includes("backdrop") && (
            <SelectControl label="Background pattern" value={text(theme.backdrop) || "plain"} options={optionsOf(themeSchema.shape.backdrop.unwrap().options)} onChange={(backdrop) => setSkin(["theme", "backdrop"], backdrop)} />
          )}
        </div>
      </ControlRow>
      {pictured && (
        <SwitchControl
          label="Shows a real person, brand or known character"
          hint="Every render then reminds you to check the rights before posting."
          checked={skin.requiresRightsReview === true}
          onChange={(checked) => setSkin(["requiresRightsReview"], checked ? true : undefined)}
        />
      )}
      <TextControl label="Name of this look" value={text(skin.name)} onChange={(name) => setSkin(["name"], name)} hint="Only to find it again in the Studio." />
    </Section>
  );
}

const PICTURE_LABELS: Record<SpriteSpec["kind"], string> = { emoji: "Emoji", flag: "Country flag", ball: "Plain ball", image: "Your picture" };
const countries = new Intl.DisplayNames("en", { type: "region" });

function CharacterCard({ index, faction, noun, fields, removable }: { index: number; faction: JsonObject; noun: string; fields: readonly string[]; removable: boolean }) {
  const { document, library, setSkin } = useEditor();
  const path = ["factions", index] as const;
  const sprite = spriteSchema.safeParse(faction.sprite);
  const current = sprite.success ? sprite.data : null;
  const [uploading, setUploading] = useState(false);
  const flags = useMemo(() => library.sprites.flags.map((code) => ({ value: code, label: countries.of(code.toUpperCase()) ?? code, picture: <AssetImage path={`flags/${code}.svg`} /> })), [library.sprites.flags]);
  const emoji = useMemo(() => library.sprites.emoji.map((name) => ({ value: name, label: capitalize(name.replaceAll("-", " ")), picture: <AssetImage path={`emoji/${name}.svg`} /> })), [library.sprites.emoji]);
  const setSprite = (next: SpriteSpec): void => setSkin([...path, "sprite"], next);
  const changeKind = (kind: string): void => {
    if (kind === "ball") setSprite({ kind });
    if (kind === "emoji") setSprite({ kind, name: library.sprites.emoji[0] ?? "star" });
    if (kind === "flag") setSprite({ kind, code: library.sprites.flags[0] ?? "br" });
    // A picture has no default: the dialog asks for the file.
    if (kind === "image") setUploading(true);
  };
  const eyeValues = faction.eyes === undefined ? null : { ...EYE_DEFAULTS, ...asObject(faction.eyes) };
  const named = fields.includes("label");
  const title = named ? text(faction.label) : `${capitalize(noun)} ${index + 1}`;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface-1/60 p-2.5">
      <div className="flex items-center gap-2">
        <span className="size-9 shrink-0 overflow-hidden rounded-lg">
          <CharacterPicture faction={fields.includes("sprite") ? faction : { color: faction.color }} />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
        {removable && <RemoveButton label={`Remove ${title}`} onClick={() => setSkin(path, undefined)} />}
      </div>
      {named && <TextControl label="Name" value={text(faction.label)} onChange={(label) => setSkin([...path, "label"], label)} />}
      {fields.includes("color") && <ColorControl label="Color" value={text(faction.color)} onChange={(color) => setSkin([...path, "color"], color)} />}
      {fields.includes("sprite") && (
        <SelectControl
          label="Picture"
          value={current?.kind ?? ""}
          options={[...(current ? [] : [{ value: "", label: "Invalid picture" }]), ...Object.entries(PICTURE_LABELS).map(([value, label]) => ({ value, label }))]}
          onChange={changeKind}
          action={
            current?.kind === "image" ? (
              <Button variant="outline" onClick={() => setUploading(true)}>
                Replace
              </Button>
            ) : undefined
          }
        />
      )}
      {fields.includes("sprite") && current?.kind === "emoji" && <OptionPicker label="Emoji" options={emoji} value={current.name} onChange={(name) => setSprite({ kind: "emoji", name })} />}
      {fields.includes("sprite") && current?.kind === "flag" && <OptionPicker label="Country" options={flags} value={current.code} onChange={(code) => setSprite({ kind: "flag", code })} />}
      <UploadImageDialog
        open={uploading}
        onOpenChange={setUploading}
        skinId={text(document.skin.id)}
        suggestedName={text(faction.label)}
        onUploaded={(next, needsReview) => {
          setSprite(next);
          if (needsReview) setSkin(["requiresRightsReview"], true);
        }}
      />
      {fields.includes("eyes") && <SwitchControl label="Eyes" checked={eyeValues !== null} onChange={(checked) => setSkin([...path, "eyes"], checked ? { ...EYE_DEFAULTS } : undefined)} />}
      {fields.includes("eyes") &&
        eyeValues &&
        (["y", "spacing", "size"] as const).map((key) => (
          <SliderControl key={key} {...EYE_RANGES[key]} step={0.01} value={eyeValues[key]} onChange={(value) => setSkin([...path, "eyes"], { ...eyeValues, [key]: value })} />
        ))}
    </li>
  );
}
