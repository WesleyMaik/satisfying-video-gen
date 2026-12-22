import { MusicNote01Icon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SOUND_IDS } from "@sve/audio";
import { audioSchema, SOUND_EVENTS } from "@sve/skins";
import { useMemo } from "react";
import { messageOf } from "../../lib/api";
import { useEditor } from "../../lib/editor-context";
import { asObject, sameJson } from "../../lib/json";
import { playSound } from "../../lib/play-sound";
import { Button } from "../../ui/button";
import { toast } from "../../ui/toast";
import { ControlRow, RemoveButton, Section, SelectControl, SliderControl, type SelectOption } from "../controls";
import { UploadSoundDialog } from "../upload-dialogs";

const NONE = "";
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteOf = (midi: number): string => `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const MEMES = ["hook", "spotlight", "eliminate", "victory"] as const;
const { music, melody, bpm, root } = audioSchema.shape;
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1).replaceAll("-", " ");

/** Sound of this video. Maps replace the skin's whole map, so an edit writes the other entries too. */
export function SoundSection() {
  const { document, library, video, setSpec } = useEditor();
  const written = asObject(document.spec.audio);
  const inherited = asObject(document.skin.audio);
  const audio = audioSchema.safeParse({ ...inherited, ...written });
  const counts = useMemo(() => {
    const totals = new Map<string, number>();
    for (const { type } of video?.session.events ?? []) totals.set(type, (totals.get(type) ?? 0) + 1);
    return totals;
  }, [video?.session]);
  if (!audio.success) return null;
  const value = audio.data;

  const set = (key: string, next: unknown): void => setSpec(["audio", key], sameJson(next, inherited[key]) ? undefined : next);
  const resetOf = (key: string) => (written[key] === undefined ? undefined : () => setSpec(["audio", key], undefined));
  const setEntry = (map: "sounds" | "memes", key: string, id: string): void => {
    const { [key]: _previous, ...others } = value[map] as Record<string, string | undefined>;
    set(map, id === NONE ? others : { ...others, [key]: id });
  };

  const sounds: SelectOption[] = [...library.sounds.map(({ id }) => ({ value: id, label: `${id} (yours)` })), ...SOUND_IDS.map((id) => ({ value: id, label: id }))];
  const picker = (label: string, current: string | undefined, empty: string | null, onChange: (id: string) => void) => (
    <SelectControl
      label={label}
      value={current ?? NONE}
      options={[
        ...(empty === null ? [] : [{ value: NONE, label: empty }]),
        ...(current && !sounds.some((sound) => sound.value === current) ? [{ value: current, label: `${current} (missing)` }] : []),
        ...sounds,
      ]}
      onChange={onChange}
      action={
        <Button
          size="icon"
          variant="outline"
          aria-label={`Play ${current ?? label}`}
          disabled={!current}
          onClick={() => {
            if (current) playSound(current, library.sounds, value.root + 12).catch((error: unknown) => toast.add({ title: "Cannot play the sound", description: messageOf(error), type: "error" }));
          }}
        >
          <HugeiconsIcon icon={PlayIcon} strokeWidth={2} />
        </Button>
      }
    />
  );

  const used = SOUND_EVENTS.filter((event) => counts.has(event));
  const unused = SOUND_EVENTS.filter((event) => !counts.has(event));
  const eventPicker = (event: (typeof SOUND_EVENTS)[number]) => (
    <div key={event}>{picker(counts.has(event) ? `${capitalize(event)} ×${counts.get(event)}` : capitalize(event), value.sounds[event], "Engine default", (id) => setEntry("sounds", event, id))}</div>
  );

  return (
    <Section title="Sound" icon={MusicNote01Icon}>
      <SelectControl label="Music" value={value.music} options={music.unwrap().options.map((id) => ({ value: id, label: capitalize(id) }))} onReset={resetOf("music")} onChange={(id) => set("music", id)} hint="Every bed is synthesized here, so it is free to publish." />
      <SliderControl label="Tempo" value={value.bpm} min={bpm.unwrap().minValue ?? 60} max={bpm.unwrap().maxValue ?? 180} step={1} format={(beats) => `${beats} bpm`} onReset={resetOf("bpm")} onChange={(beats) => set("bpm", beats)} />
      <SliderControl label="Key" value={value.root} min={root.unwrap().minValue ?? 36} max={root.unwrap().maxValue ?? 72} step={1} format={noteOf} onReset={resetOf("root")} onChange={(note) => set("root", note)} />
      <SelectControl
        label="Melody"
        value={value.melody ?? NONE}
        options={[...(inherited.melody === undefined ? [{ value: NONE, label: "None" }] : []), ...melody.unwrap().options.map((id) => ({ value: id, label: capitalize(id) }))]}
        onReset={resetOf("melody")}
        onChange={(id) => set("melody", id === NONE ? undefined : id)}
        hint={inherited.melody === undefined ? "Public-domain tune played one note per collision." : "The skin sets a melody; a video can change it but not remove it."}
      />
      <UploadSoundDialog />
      <ControlRow label="Sound per event" onReset={resetOf("sounds")}>
        <div className="flex flex-col gap-2.5 rounded-xl bg-surface-1/60 p-2.5">
          {used.map(eventPicker)}
          <details>
            <summary className="py-1 text-xs text-muted-foreground">Not in this video ({unused.length})</summary>
            <div className="flex flex-col gap-2.5 pt-1.5">{unused.map(eventPicker)}</div>
          </details>
        </div>
      </ControlRow>
      <ControlRow label="Voices" onReset={resetOf("voices")} hint="One sound per step of the ladder in the merge and evolve formats, first to last. They replace the merge sound.">
        <ol className="flex flex-col gap-2">
          {value.voices.map((voice, index) => (
            <li key={index} className="flex items-end gap-1 [&>:first-child]:min-w-0 [&>:first-child]:flex-1">
              {picker(`Step ${index + 1}`, voice, null, (id) => set("voices", value.voices.map((entry, i) => (i === index ? id : entry))))}
              <RemoveButton label={`Remove step ${index + 1}`} onClick={() => set("voices", value.voices.filter((_, i) => i !== index))} />
            </li>
          ))}
        </ol>
        <Button size="xs" variant="outline" className="self-start" onClick={() => set("voices", [...value.voices, value.voices.at(-1) ?? "shout"])}>
          Add step
        </Button>
      </ControlRow>
      <ControlRow label="Memes" onReset={resetOf("memes")} hint="Extra stingers on the dramatic moments.">
        <div className="flex flex-col gap-2.5 rounded-xl bg-surface-1/60 p-2.5">
          {MEMES.map((moment) => (
            <div key={moment}>{picker(capitalize(moment), value.memes[moment], moment === "hook" ? "Engine default" : "None", (id) => setEntry("memes", moment, id))}</div>
          ))}
        </div>
      </ControlRow>
    </Section>
  );
}
