import { Add01Icon, PaintBrush01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { FORMATS } from "@sve/formats";
import { factionSchema, FONT_IDS, spritePath, spriteSchema, themeSchema, type SpriteSpec } from "@sve/skins";
import { useState } from "react";
import { freeName } from "../../lib/document";
import { useEditor } from "../../lib/editor-context";
import { asObject, type JsonObject } from "../../lib/json";
import { factionCount, factionRange, fitsFormat } from "../../lib/skins";
import { Button } from "../../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../../ui/popover";
import { SearchField } from "../../ui/search-field";
import { ColorControl, ControlRow, Notice, RemoveButton, Section, SelectControl, SliderControl, SwitchControl, TextControl } from "../controls";
import { UploadImageDialog } from "../upload-dialogs";

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const optionsOf = (values: readonly string[]) => values.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }));
const { eyes } = factionSchema.shape;
const EYE_DEFAULTS = eyes.unwrap().parse({});
const EYE_RANGES = { y: { label: "Height", min: -0.5, max: 0.5 }, spacing: { label: "Spacing", min: 0.05, max: 1 }, size: { label: "Size", min: 0.05, max: 0.6 } } as const;

export function SkinSection() {
  const { id, document, library, save, setSkin, replace } = useEditor();
  const { spec, skin } = document;
  const format = FORMATS.find((entry) => entry.id === spec.format);
  const factions = Array.isArray(skin.factions) ? skin.factions.map(asObject) : [];
  const theme = asObject(skin.theme);
  const background = Array.isArray(theme.background) ? theme.background.map(text) : [];

  const pickSkin = (skinId: string): void => {
    const next = library.skins.find((entry) => entry.id === skinId);
    if (next) replace((current) => ({ spec: { ...current.spec, skin: skinId }, skin: asObject(next.skin) }));
  };
  const saveAsNew = (): void => {
    const newId = freeName(id, new Set(library.skins.map((entry) => entry.id)));
    replace((current) => ({ spec: { ...current.spec, skin: newId }, skin: { ...current.skin, id: newId, name: `${text(current.skin.name)} (${id})` } }));
  };
  const original = library.skins.find((entry) => entry.id === spec.skin);

  return (
    <Section title="Skin" icon={PaintBrush01Icon} defaultOpen={save.status === "choice"}>
      <SelectControl
        label="Skin"
        value={text(spec.skin)}
        options={[
          ...(original ? [] : [{ value: text(spec.skin), label: `${text(skin.name)} (new)` }]),
          ...library.skins.map((entry) => ({
            value: entry.id,
            label: entry.error ? `${entry.id} (invalid)` : `${text(asObject(entry.skin).name)} (${factionCount(entry.skin)})`,
            disabled: entry.error !== null || !format || !fitsFormat(entry.skin, format),
          })),
        ]}
        onChange={pickSkin}
        hint={format && `${format.name} takes ${factionRange(format)}.`}
      />
      {save.sharedWith.length > 0 && (
        <Notice tone="warning">
          <span>
            <strong>{text(spec.skin)}</strong> is also used by {save.sharedWith.join(", ")}. {save.status === "choice" ? (save.reason ?? "Your skin changes are not saved yet.") : "Every video that uses it is changing."}
          </span>
          <span className="flex flex-wrap gap-2">
            <Button size="xs" onClick={saveAsNew}>
              Save as new skin
            </Button>
            {save.status === "choice" && (
              <Button size="xs" variant="outline" onClick={save.updateShared}>
                Update all {save.sharedWith.length + 1}
              </Button>
            )}
            {original && (
              <Button size="xs" variant="ghost" onClick={() => pickSkin(original.id)}>
                Undo
              </Button>
            )}
          </span>
        </Notice>
      )}
      <TextControl label="Name" value={text(skin.name)} onChange={(name) => setSkin(["name"], name)} />
      <SwitchControl
        label="Needs rights review"
        hint="Turn on for real people, brands or recognizable characters. Every render then warns before posting."
        checked={skin.requiresRightsReview === true}
        onChange={(checked) => setSkin(["requiresRightsReview"], checked ? true : undefined)}
      />
      <ControlRow label="Factions" readout={factions.length}>
        <ol className="flex flex-col gap-2">
          {factions.map((faction, index) => (
            <FactionCard key={index} index={index} faction={faction} removable={factions.length > (format?.factions.min ?? 1)} />
          ))}
        </ol>
        <Button
          size="xs"
          variant="outline"
          className="self-start"
          disabled={factions.length >= (format?.factions.max ?? Infinity)}
          onClick={() => {
            const factionId = freeName("faction", new Set(factions.map((entry) => text(entry.id))));
            setSkin(["factions"], [...factions, { id: factionId, label: "New", color: "#2f6bff", sprite: { kind: "ball" } }]);
          }}
        >
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
          Add faction
        </Button>
      </ControlRow>
      <ControlRow label="Theme">
        <div className="flex flex-col gap-3 rounded-xl bg-surface-1/60 p-2.5">
          {["Background top", "Background bottom"].map((label, index) => (
            <ColorControl key={label} label={label} value={background[index] ?? ""} onChange={(color) => setSkin(["theme", "background"], [0, 1].map((side) => (side === index ? color : (background[side] ?? "#000000"))))} />
          ))}
          {(["arena", "accent", "text"] as const).map((key) => (
            <ColorControl key={key} label={key.charAt(0).toUpperCase() + key.slice(1)} value={text(theme[key])} onChange={(color) => setSkin(["theme", key], color)} />
          ))}
          <SelectControl label="Font" value={text(theme.font) || "inter"} options={optionsOf(FONT_IDS)} onChange={(font) => setSkin(["theme", "font"], font)} />
          <SelectControl label="Backdrop" value={text(theme.backdrop) || "plain"} options={optionsOf(themeSchema.shape.backdrop.unwrap().options)} onChange={(backdrop) => setSkin(["theme", "backdrop"], backdrop)} />
        </div>
      </ControlRow>
    </Section>
  );
}

const SPRITE_LABELS: Record<SpriteSpec["kind"], string> = { emoji: "Emoji", flag: "Flag", ball: "Ball", image: "Your image" };

function FactionCard({ index, faction, removable }: { index: number; faction: JsonObject; removable: boolean }) {
  const { document, library, setSkin } = useEditor();
  const path = ["factions", index] as const;
  const sprite = spriteSchema.safeParse(faction.sprite);
  const current = sprite.success ? sprite.data : null;
  const [uploading, setUploading] = useState(false);
  const setSprite = (next: SpriteSpec): void => setSkin([...path, "sprite"], next);
  const changeKind = (kind: string): void => {
    if (kind === "ball") setSprite({ kind });
    if (kind === "emoji") setSprite({ kind, name: library.sprites.emoji[0] ?? "star" });
    if (kind === "flag") setSprite({ kind, code: library.sprites.flags[0] ?? "br" });
    // An image has no default: the dialog asks for the file, its license and its source.
    if (kind === "image") setUploading(true);
  };
  const picture = current ? spritePath(current) : undefined;
  const eyeValues = faction.eyes === undefined ? null : { ...EYE_DEFAULTS, ...asObject(faction.eyes) };

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-surface-1/60 p-2.5">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg" style={{ background: `${text(faction.color)}33` }}>
          {picture ? <img src={`/${picture}`} alt="" className="size-7 object-contain" /> : <span className="size-6 rounded-full" style={{ background: text(faction.color) }} />}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{text(faction.label)}</span>
        <RemoveButton label={`Remove ${text(faction.label)}`} disabled={!removable} onClick={() => setSkin(path, undefined)} />
      </div>
      <TextControl label="Label" value={text(faction.label)} onChange={(label) => setSkin([...path, "label"], label)} />
      <ColorControl label="Color" value={text(faction.color)} onChange={(color) => setSkin([...path, "color"], color)} />
      <SelectControl
        label="Sprite"
        value={current?.kind ?? ""}
        options={[...(current ? [] : [{ value: "", label: "Invalid sprite" }]), ...Object.entries(SPRITE_LABELS).map(([value, label]) => ({ value, label }))]}
        onChange={changeKind}
        action={
          current?.kind === "emoji" ? (
            <PicturePicker label="emoji" folder="emoji" names={library.sprites.emoji} selected={current.name} onSelect={(name) => setSprite({ kind: "emoji", name })} />
          ) : current?.kind === "flag" ? (
            <PicturePicker label="flag" folder="flags" names={library.sprites.flags} selected={current.code} onSelect={(code) => setSprite({ kind: "flag", code })} />
          ) : current?.kind === "image" ? (
            <Button variant="outline" onClick={() => setUploading(true)}>
              Replace
            </Button>
          ) : undefined
        }
      />
      {current?.kind === "image" && (
        <>
          <p className="font-mono text-[0.7rem] break-all text-muted-foreground">assets/{current.src}</p>
          <TextControl label="License" value={text(asObject(faction.sprite).license)} onChange={(license) => setSkin([...path, "sprite", "license"], license)} />
          <TextControl label="Source" value={text(asObject(faction.sprite).source)} onChange={(source) => setSkin([...path, "sprite", "source"], source)} />
        </>
      )}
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
      <SwitchControl label="Eyes" checked={eyeValues !== null} onChange={(checked) => setSkin([...path, "eyes"], checked ? { ...EYE_DEFAULTS } : undefined)} />
      {eyeValues &&
        (["y", "spacing", "size"] as const).map((key) => (
          <SliderControl key={key} {...EYE_RANGES[key]} step={0.01} value={eyeValues[key]} onChange={(value) => setSkin([...path, "eyes"], { ...eyeValues, [key]: value })} />
        ))}
    </li>
  );
}

function PicturePicker({ label, folder, names, selected, onSelect }: { label: string; folder: string; names: readonly string[]; selected: string; onSelect: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const visible = names.filter((name) => name.includes(query.trim().toLowerCase().replaceAll(" ", "-")));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" aria-label={`Choose ${label}, now ${selected}`} />}>
        <img src={`/${folder}/${selected}.svg`} alt="" className="size-5" />
        Choose
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <SearchField label={`Find ${label}`} value={query} onValueChange={setQuery} />
        <ul className="grid max-h-72 grid-cols-6 gap-1 overflow-y-auto">
          {visible.map((name) => (
            <li key={name}>
              <button
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={name === selected}
                onClick={() => {
                  onSelect(name);
                  setOpen(false);
                }}
                className="grid aspect-square w-full place-items-center rounded-lg border border-transparent outline-none hover:bg-surface-3 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-primary/60 aria-pressed:bg-primary/10"
              >
                <img src={`/${folder}/${name}.svg`} alt="" loading="lazy" className="size-8" />
              </button>
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Nothing matches.</p>}
      </PopoverContent>
    </Popover>
  );
}
