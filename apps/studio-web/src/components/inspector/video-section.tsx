import { Search01Icon, StopIcon, Video01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { rankReports } from "@sve/cli/mine";
import { clockStyleSchema, dressSkin, FORMATS, getFormat, type SeedReport } from "@sve/formats";
import { cn } from "cn";
import { useEffect, useMemo, useRef, useState } from "react";
import { messageOf } from "../../lib/api";
import { parseDocument, lengthWarning } from "../../lib/document";
import { useEditor } from "../../lib/editor-context";
import { mineSeeds } from "../../lib/engine";
import { asObject } from "../../lib/json";
import { castRange, exampleOf, looksFor } from "../../lib/skins";
import { Button } from "../../ui/button";
import { Progress } from "../../ui/progress";
import { toast } from "../../ui/toast";
import { ControlRow, Notice, Section, SelectControl, SwitchControl, TextControl } from "../controls";
import { OptionPicker } from "../option-picker";
import { FormatThumbnail } from "../thumbnail";

const FORMAT_DEFAULT = "default";
const CLOCK_LABELS = { none: "None", countdown: "Countdown", bar: "Progress bar", both: "Countdown and bar" } as const;

export function VideoSection() {
  const { document, library, video, setSpec, replace } = useEditor();
  const warning = video ? lengthWarning(video.report) : null;
  const { spec } = document;
  const formatId = String(spec.format);
  const format = FORMATS.find(({ id }) => id === formatId);
  const clock = clockStyleSchema.safeParse(spec.clock);

  const changeFormat = (id: string): void => {
    const next = getFormat(id);
    const looks = looksFor(next, library);
    const replacement = looks.some((entry) => entry.id === spec.skin) ? null : looks[0];
    if (replacement === undefined) {
      toast.add({ title: `No look fits ${next.name}`, description: `It needs ${castRange(next)}.`, type: "error" });
      return;
    }
    if (replacement) toast.add({ title: `Look changed to ${String(asObject(replacement.skin).name)}`, description: `The last one does not fit ${next.name}.` });
    replace((current) => {
      // Parameters and seeds belong to one format.
      const { params: _params, ...rest } = current.spec;
      return replacement
        ? { spec: { ...rest, format: id, seed: `${id}-0`, skin: replacement.id }, skin: asObject(replacement.skin) }
        : { ...current, spec: { ...rest, format: id, seed: `${id}-0` } };
    });
  };

  return (
    <Section title="Video" icon={Video01Icon} defaultOpen>
      {warning && <Notice tone="warning">{warning} You can still save and render it.</Notice>}
      <ControlRow label="Game">
        <OptionPicker
          label="Game"
          layout="tile"
          value={formatId}
          options={FORMATS.map(({ id, name, summary }) => ({ value: id, label: name, hint: summary, picture: <FormatThumbnail formatId={id} library={library} /> }))}
          onChange={(id) => id !== formatId && changeFormat(id)}
        />
      </ControlRow>
      <TextControl label="Run code" mono value={String(spec.seed ?? "")} onChange={(seed) => setSpec(["seed"], seed)} hint="Any text. The same code always gives the same run; another code gives another run." />
      <SeedFinder />
      {format?.uses.coldOpen && (
        <SwitchControl
          label="Teaser at the start"
          hint="Opens on a glimpse of the climax, then rewinds."
          checked={spec.coldOpen !== false}
          onChange={(checked) => setSpec(["coldOpen"], checked ? undefined : false)}
        />
      )}
      <SelectControl
        label="Clock"
        value={clock.success ? clock.data : FORMAT_DEFAULT}
        options={[
          { value: FORMAT_DEFAULT, label: `Automatic (${CLOCK_LABELS[format?.defaultClock ?? "none"].toLowerCase()})` },
          ...clockStyleSchema.options.map((value) => ({ value, label: CLOCK_LABELS[value] })),
        ]}
        onChange={(value) => setSpec(["clock"], value === FORMAT_DEFAULT ? undefined : value)}
      />
    </Section>
  );
}

const SHOWN_SEEDS = 8;
const ANYONE = "";

function SeedFinder() {
  const { document, video, setSpec } = useEditor();
  const [count, setCount] = useState("60");
  const [reports, setReports] = useState<SeedReport[] | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Results belong to the rules they were tried with.
  const rules = JSON.stringify([document.spec.format, document.spec.params, document.spec.coldOpen, document.spec.clock, document.skin.factions, asObject(document.spec.audio).song]);
  const contenders = useMemo(() => {
    const parsed = parseDocument(document);
    if (!parsed.ok) return [];
    const { spec, skin } = parsed.parsed;
    try {
      return getFormat(spec.format).contenders(spec, dressSkin(skin, spec));
    } catch {
      // Parameters halfway through an edit; the preview reports them.
      return [];
    }
  }, [rules]);
  const [favorite, setFavorite] = useState(ANYONE);
  // A name of another look or game means nobody in particular.
  const wanted = contenders.indexOf(favorite);
  const winner = video?.session.result.winner ?? null;
  useEffect(() => {
    setReports(null);
    return () => controller.current?.abort();
  }, [rules]);

  const start = async (): Promise<void> => {
    const result = parseDocument(document);
    if (!result.ok) {
      toast.add({ title: "Fix the video first", description: result.error, type: "error" });
      return;
    }
    const current = new AbortController();
    controller.current = current;
    setRunning(current);
    setReports([]);
    try {
      await mineSeeds(result.parsed, Number(count), (report) => setReports((list) => [...(list ?? []), report]), current.signal);
    } catch (error) {
      if (!current.signal.aborted) toast.add({ title: "Search failed", description: messageOf(error), type: "error" });
      // One failed worker must not leave the others running.
      current.abort();
    } finally {
      setRunning(null);
    }
  };

  const ranked = reports ? rankReports(reports, wanted < 0 ? undefined : wanted).slice(0, SHOWN_SEEDS) : [];
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface-1/60 p-2.5">
      {contenders.length > 1 && (
        <SelectControl
          label="Who should win?"
          value={wanted < 0 ? ANYONE : favorite}
          onChange={setFavorite}
          options={[{ value: ANYONE, label: "Anyone" }, ...contenders.map((name) => ({ value: name, label: name }))]}
          hint={`${winner === null ? "" : `${contenders[winner] ?? "Nobody"} wins the run on screen. `}Pick a name and press Find to list only runs it really wins.`}
        />
      )}
      <div className="flex items-end gap-2 [&>:first-child]:flex-1">
        <SelectControl label="Find a better run" value={count} onChange={setCount} options={["20", "60", "120", "240"].map((value) => ({ value, label: `Try ${value} runs` }))} />
        {running ? (
          <Button variant="outline" onClick={() => running.abort()}>
            <HugeiconsIcon icon={StopIcon} strokeWidth={2} />
            Stop
          </Button>
        ) : (
          <Button variant="secondary" onClick={() => void start()}>
            <HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
            Find
          </Button>
        )}
      </div>
      {running && <Progress aria-label="Runs tried" value={((reports?.length ?? 0) / Number(count)) * 100} />}
      {reports && (
        <ControlRow label="Most exciting first" readout={`${reports.length} tried`}>
          {ranked.length === 0 && !running && <p className="text-xs text-muted-foreground">{wanted < 0 ? "No run reached an ending. Change the parameters and try again." : `${favorite} won none of these runs. Try more runs, or change the parameters.`}</p>}
          <ul className="flex flex-col gap-1">
            {ranked.map((report) => {
              const warning = lengthWarning(report);
              const stats = Object.entries(report.stats)
                .map(([key, value]) => `${key} ${typeof value === "number" ? Number(value.toFixed(1)) : value}`)
                .join(" · ");
              return (
                <li key={report.seed}>
                  <button
                    type="button"
                    aria-pressed={document.spec.seed === report.seed}
                    title={warning ?? stats}
                    onClick={() => setSpec(["seed"], report.seed)}
                    className="flex w-full flex-col rounded-lg border border-transparent px-2 py-1.5 text-left outline-none hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-primary/40 aria-pressed:bg-primary/8"
                  >
                    <span className="flex w-full justify-between gap-2 font-mono text-xs">
                      <span>{report.seed}</span>
                      <span className="tabular-nums">
                        {report.score.toFixed(1)} · <span className={cn(warning && "text-warning")}>{report.videoSec.toFixed(1)}s</span>
                      </span>
                    </span>
                    <span className="w-full truncate text-[0.7rem] text-muted-foreground">{stats}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </ControlRow>
      )}
    </div>
  );
}
