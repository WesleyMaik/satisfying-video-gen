import { MusicNote01Icon, PlayIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cutSong, DEFAULT_MERGE_SOUND, MIN_PART_SEC, pentatonic, SOUND_IDS, type SongAnalysis } from "@sve/audio";
import { cuesOf } from "@sve/director";
import { FORMATS } from "@sve/formats";
import { audioSchema, SOUND_EVENTS } from "@sve/skins";
import { useEffect, useMemo, useState } from "react";
import { api, messageOf } from "../../lib/api";
import { useEditor } from "../../lib/editor-context";
import { asObject, sameJson } from "../../lib/json";
import { playSound } from "../../lib/play-sound";
import { factionsOf, withStep } from "../../lib/skins";
import { Button } from "../../ui/button";
import { toast } from "../../ui/toast";
import { ControlRow, Section, SelectControl, SliderControl, type SelectOption } from "../controls";
import { CharacterPicture } from "../look-picture";
import { UploadSongDialog, UploadSoundDialog } from "../upload-dialogs";

const NONE = "";
/** Tells songs from beds in the music list. */
const SONG = "song:";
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
const { music, melody, bpm, root: tonic } = audioSchema.shape;
const PITCH_RANGE = 24;
const semitonesOf = (shift: number): string => (shift === 0 ? "Original" : `${shift > 0 ? "+" : ""}${shift} semitones`);
const clockOf = (sec: number): string => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, "0")}`;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1).replaceAll("-", " ");

/** What the engine heard in a song; null until it answers, or when the file is gone. */
function useSongAnalysis(id: string | undefined): SongAnalysis | null {
  const [heard, setHeard] = useState<{ id: string; analysis: SongAnalysis } | null>(null);
  useEffect(() => {
    if (id === undefined) return undefined;
    let current = true;
    api
      .songAnalysis(id)
      .then((analysis) => current && setHeard({ id, analysis }))
      .catch((error: unknown) => current && toast.add({ title: "Cannot listen to the song", description: messageOf(error), type: "error" }));
    return () => {
      current = false;
    };
  }, [id]);
  return heard?.id === id ? (heard?.analysis ?? null) : null;
}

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
  const analysis = useSongAnalysis(audio.data?.song?.id);
  const [listening, setListening] = useState(false);
  if (!audio.success || !format) return null;
  const value = audio.data;
  const { song } = value;
  const root = song?.root ?? value.root;

  const set = (key: string, next: unknown): void => setSpec(["audio", key], sameJson(next, inherited[key]) ? undefined : next);
  const resetOf = (key: string) => (written[key] === undefined ? undefined : () => setSpec(["audio", key], undefined));
  const chooseSong = async (id: string): Promise<void> => {
    setListening(true);
    try {
      setSpec(["audio", "song"], cutSong(id, await api.songAnalysis(id)));
    } catch (error) {
      toast.add({ title: "Cannot use the song", description: messageOf(error), type: "error" });
    } finally {
      setListening(false);
    }
  };
  const chooseBed = (id: string): void => {
    setSpec(["audio", "song"], undefined);
    set("music", id);
  };
  const setEntry = (map: "sounds" | "memes", key: string, id: string): void => {
    const { [key]: _previous, ...others } = value[map] as Record<string, string | undefined>;
    set(map, id === NONE ? others : { ...others, [key]: id });
  };

  const sounds: SelectOption[] = [...library.sounds.map(({ id }) => ({ value: id, label: `${id} (yours)` })), ...SOUND_IDS.map((id) => ({ value: id, label: id }))];
  const picker = (label: string, current: string | undefined, empty: string | null, onChange: (id: string) => void, heard: { sound?: string | undefined; midi?: number; semitones?: number } = {}) => {
    const sound = heard.sound ?? current;
    return (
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
          aria-label={`Play ${label}`}
          disabled={!sound}
          onClick={() => {
            if (sound) playSound(sound, library.sounds, heard.midi ?? root + 12, heard.semitones).catch((error: unknown) => toast.add({ title: "Cannot play the sound", description: messageOf(error), type: "error" }));
          }}
        >
          <HugeiconsIcon icon={PlayIcon} strokeWidth={2} />
        </Button>
      }
    />
    );
  };

  /** The note and sound a merge into this step has in the video. */
  const mergeInto = (step: number) => {
    const degree = video?.session.events.find(({ type, actor }) => type === "merge" && actor === step)?.value ?? 0;
    return { sound: value.voices[step] ?? value.sounds.merge ?? DEFAULT_MERGE_SOUND, midi: pentatonic(root + 12, Math.round(degree)), semitones: value.pitches[step] ?? 0 };
  };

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
      <SelectControl
        label="Music"
        value={song ? SONG + song.id : value.music}
        options={[
          ...(song && !library.songs.some(({ id }) => id === song.id) ? [{ value: SONG + song.id, label: `${song.id} (missing)` }] : []),
          ...library.songs.map(({ id }) => ({ value: SONG + id, label: `${id} (yours)` })),
          ...music.unwrap().options.map((id) => ({ value: id, label: capitalize(id) })),
        ]}
        onReset={resetOf("song") ?? resetOf("music")}
        onChange={(id) => (id.startsWith(SONG) ? void chooseSong(id.slice(SONG.length)) : chooseBed(id))}
        hint={listening ? "Listening to the song…" : song ? "The effects are tuned to the key of this song." : "Made by the engine, so it is free to publish."}
      />
      <UploadSongDialog onUploaded={(id) => void chooseSong(id)} />
      {song ? (
        analysis && (
          <SliderControl
            label="Song starts at"
            value={song.fromSec}
            min={0}
            max={Math.max(0.1, Math.floor((analysis.durationSec - MIN_PART_SEC) * 10) / 10)}
            step={0.1}
            format={clockOf}
            onReset={song.fromSec === analysis.suggestedSec ? undefined : () => setSpec(["audio", "song"], cutSong(song.id, analysis))}
            onChange={(sec) => setSpec(["audio", "song"], cutSong(song.id, analysis, sec))}
            hint={format.uses.song ? `Every ${format.uses.song.hit} is popped exactly on a note of the song. If some appear too late, use “Find a better run”.` : "Starts at the liveliest part. A short song repeats on the beat."}
          />
        )
      ) : (
        <>
          <SliderControl label="Tempo" value={value.bpm} min={bpm.unwrap().minValue ?? 60} max={bpm.unwrap().maxValue ?? 180} step={1} format={(beats) => `${beats} bpm`} onReset={resetOf("bpm")} onChange={(beats) => set("bpm", beats)} />
          <SliderControl label="Pitch" value={value.root} min={tonic.unwrap().minValue ?? 36} max={tonic.unwrap().maxValue ?? 72} step={1} format={noteOf} onReset={resetOf("root")} onChange={(note) => set("root", note)} />
          <SelectControl
            label="Melody"
            value={value.melody ?? NONE}
            options={[...(inherited.melody === undefined ? [{ value: NONE, label: "None" }] : []), ...melody.unwrap().options.map((id) => ({ value: id, label: capitalize(id) }))]}
            onReset={resetOf("melody")}
            onChange={(id) => set("melody", id === NONE ? undefined : id)}
            hint={inherited.melody === undefined ? "A classic tune, one note per collision." : "This look comes with a melody: a video can change it but not remove it."}
          />
        </>
      )}
      <UploadSoundDialog />
      {cast && steps.length > 1 && (
        <ControlRow label={`Sound of each ${cast.one}`} onReset={resetOf("voices") ?? resetOf("pitches") ? () => {
          setSpec(["audio", "voices"], undefined);
          setSpec(["audio", "pitches"], undefined);
        } : undefined} hint={`Plays when two equal ones merge into it. A lower pitch also plays slower. ${text(steps[0]?.label)} is the first, so nothing merges into it.`}>
          <ol className="flex flex-col gap-4 rounded-xl bg-surface-1/60 p-2.5">
            {steps.map((step, index) =>
              index === 0 ? null : (
                <li key={index} className="flex items-start gap-2">
                  <span className="mt-5.5 size-9 shrink-0 overflow-hidden rounded-lg">
                    <CharacterPicture faction={step} />
                  </span>
                  <div role="group" aria-label={text(step.label)} className="flex min-w-0 flex-1 flex-col gap-2">
                    {picker(`${index + 1}. ${text(step.label)}`, value.voices[index] ?? undefined, "Same as Merge", (id) => set("voices", withStep(value.voices, index, id === NONE ? null : id, null)), mergeInto(index))}
                    <SliderControl label="Pitch" value={value.pitches[index] ?? 0} min={-PITCH_RANGE} max={PITCH_RANGE} step={1} format={semitonesOf} onChange={(shift) => set("pitches", withStep(value.pitches, index, shift, 0))} />
                  </div>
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
