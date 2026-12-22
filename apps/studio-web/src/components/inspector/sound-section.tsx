import { MusicNote01Icon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { SOUND_IDS } from "@sve/audio";
import { cuesOf } from "@sve/director";
import { FORMATS } from "@sve/formats";
import { audioSchema, SOUND_EVENTS } from "@sve/skins";
import { useMemo } from "react";
import { messageOf } from "../../lib/api";
import { useEditor } from "../../lib/editor-context";
import { asObject, sameJson } from "../../lib/json";
import { playSound } from "../../lib/play-sound";
import { factionsOf, withVoice } from "../../lib/skins";
import { Button } from "../../ui/button";
import { toast } from "../../ui/toast";
import { ControlRow, Section, SelectControl, SliderControl, type SelectOption } from "../controls";
import { CharacterPicture } from "../look-picture";
import { UploadSoundDialog } from "../upload-dialogs";

const NONE = "";
const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteOf = (midi: number): string => `${NOTES[midi % 12]}${Math.floor(midi / 12) - 1}`;
const EVENT_LABELS: Record<(typeof SOUND_EVENTS)[number], string> = {
  bounce: "Bounce",
  hit: "Impact",
  convert: "Conversion",
  merge: "Merge",
  cut: "Cut",
  break: "Break",
  spawn: "Something appears",
  tick: "Tick",
  clock: "Final countdown",
  note: "Musical note",
  powerup: "Power-up",
  eliminate: "Elimination",
  milestone: "Milestone",
  reveal: "Reveal",
  victory: "Victory",
};
const MOMENT_LABELS = { hook: "Opening", spotlight: "Slow-motion moment", eliminate: "Elimination", victory: "Victory" } as const;
const { music, melody, bpm, root } = audioSchema.shape;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1).replaceAll("-", " ");

/** Sound of this video. Maps and lists replace the skin's whole value, so an edit writes the other entries too. */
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
  const format = FORMATS.find(({ id }) => id === document.spec.format);
  if (!audio.success || !format) return null;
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

  const { cast, voices, coldOpen } = format.uses;
  const steps = voices ? factionsOf(document.skin) : [];
  const events = SOUND_EVENTS.filter((event) => counts.has(event));
  const cues = new Set(video?.session.timeline ? cuesOf(video.session.timeline).map(({ type }) => type) : []);
  const moments = ([
    ["hook", coldOpen === true && cues.has("hook")],
    ["spotlight", cues.has("tension")],
    ["eliminate", counts.has("eliminate")],
    ["victory", counts.has("victory")],
  ] as const).filter(([, happens]) => happens);

  return (
    <Section title="Sound" icon={MusicNote01Icon}>
      <SelectControl label="Music" value={value.music} options={music.unwrap().options.map((id) => ({ value: id, label: capitalize(id) }))} onReset={resetOf("music")} onChange={(id) => set("music", id)} hint="Made by the engine, so it is free to publish." />
      <SliderControl label="Tempo" value={value.bpm} min={bpm.unwrap().minValue ?? 60} max={bpm.unwrap().maxValue ?? 180} step={1} format={(beats) => `${beats} bpm`} onReset={resetOf("bpm")} onChange={(beats) => set("bpm", beats)} />
      <SliderControl label="Pitch" value={value.root} min={root.unwrap().minValue ?? 36} max={root.unwrap().maxValue ?? 72} step={1} format={noteOf} onReset={resetOf("root")} onChange={(note) => set("root", note)} />
      <SelectControl
        label="Melody"
        value={value.melody ?? NONE}
        options={[...(inherited.melody === undefined ? [{ value: NONE, label: "None" }] : []), ...melody.unwrap().options.map((id) => ({ value: id, label: capitalize(id) }))]}
        onReset={resetOf("melody")}
        onChange={(id) => set("melody", id === NONE ? undefined : id)}
        hint={inherited.melody === undefined ? "A classic tune, one note per collision." : "This look comes with a melody: a video can change it but not remove it."}
      />
      <UploadSoundDialog />
      {cast && steps.length > 1 && (
        <ControlRow label={`Sound of each ${cast.one}`} onReset={resetOf("voices")} hint={`Plays when two equal ones merge into it. ${text(steps[0]?.label)} is the first, so nothing merges into it.`}>
          <ol className="flex flex-col gap-2.5 rounded-xl bg-surface-1/60 p-2.5">
            {steps.map((step, index) =>
              index === 0 ? null : (
                <li key={index} className="flex items-end gap-2 [&>:last-child]:min-w-0 [&>:last-child]:flex-1">
                  <span className="size-9 shrink-0 overflow-hidden rounded-lg">
                    <CharacterPicture faction={step} />
                  </span>
                  {picker(`${index + 1}. ${text(step.label)}`, value.voices[index] ?? undefined, "Same as Merge", (id) => set("voices", withVoice(value.voices, index, id === NONE ? null : id)))}
                </li>
              ),
            )}
          </ol>
        </ControlRow>
      )}
      <ControlRow label="Sound of each action" onReset={resetOf("sounds")} hint="Only what happens in this video. × is how many times.">
        <div className="flex flex-col gap-2.5 rounded-xl bg-surface-1/60 p-2.5">
          {events.map((event) => (
            <div key={event}>{picker(`${EVENT_LABELS[event]} ×${counts.get(event)}`, value.sounds[event], "Automatic", (id) => setEntry("sounds", event, id))}</div>
          ))}
        </div>
      </ControlRow>
      {moments.length > 0 && (
        <ControlRow label="Extra effects" onReset={resetOf("memes")} hint="A meme sound on top of the big moments.">
          <div className="flex flex-col gap-2.5 rounded-xl bg-surface-1/60 p-2.5">
            {moments.map(([moment]) => (
              <div key={moment}>{picker(MOMENT_LABELS[moment], value.memes[moment], moment === "hook" ? "Automatic" : "None", (id) => setEntry("memes", moment, id))}</div>
            ))}
          </div>
        </ControlRow>
      )}
    </Section>
  );
}
