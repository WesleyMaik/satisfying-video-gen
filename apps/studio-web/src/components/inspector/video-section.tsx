import { Search01Icon, StopIcon, Video01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { rankReports } from "@sve/cli/mine";
import { clockStyleSchema, FORMATS, getFormat, type SeedReport } from "@sve/formats";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { messageOf } from "../../lib/api";
import { parseDocument, publishProblem } from "../../lib/document";
import { useEditor } from "../../lib/editor-context";
import { mineSeeds } from "../../lib/engine";
import { asObject } from "../../lib/json";
import { factionRange, fitsFormat } from "../../lib/skins";
import { Button } from "../../ui/button";
import { Progress } from "../../ui/progress";
import { toast } from "../../ui/toast";
import { ControlRow, Section, SelectControl, SwitchControl, TextControl } from "../controls";

const FORMAT_DEFAULT = "default";
const CLOCK_LABELS = { none: "None", countdown: "Countdown", bar: "Progress bar", both: "Countdown and bar" } as const;

export function VideoSection() {
  const { document, library, setSpec, replace } = useEditor();
  const { spec, skin } = document;
  const formatId = String(spec.format);
  const format = FORMATS.find(({ id }) => id === formatId);
  const clock = clockStyleSchema.safeParse(spec.clock);

  const changeFormat = (id: string): void => {
    const next = getFormat(id);
    const keeps = fitsFormat(skin, next);
    const replacement = keeps ? null : library.skins.find((entry) => fitsFormat(entry.skin, next));
    if (!keeps && !replacement) {
      toast.add({ title: `No skin fits ${next.name}`, description: `It needs ${factionRange(next)}.`, type: "error" });
      return;
    }
    if (replacement) toast.add({ title: `Skin changed to ${replacement.id}`, description: `${next.name} needs ${factionRange(next)}.` });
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
      <SelectControl label="Format" value={formatId} options={FORMATS.map(({ id, name }) => ({ value: id, label: name }))} onChange={changeFormat} />
      <TextControl label="Seed" mono value={String(spec.seed ?? "")} onChange={(seed) => setSpec(["seed"], seed)} hint="The same seed always gives the same run." />
      <SeedFinder />
      <SwitchControl
        label="Cold open"
        hint="Opens on a glimpse of the climax, then rewinds. Formats without a glimpse ignore it."
        checked={spec.coldOpen !== false}
        onChange={(checked) => setSpec(["coldOpen"], checked ? undefined : false)}
      />
      <SelectControl
        label="Clock"
        value={clock.success ? clock.data : FORMAT_DEFAULT}
        options={[
          { value: FORMAT_DEFAULT, label: `Format default (${CLOCK_LABELS[format?.defaultClock ?? "none"].toLowerCase()})` },
          ...clockStyleSchema.options.map((value) => ({ value, label: CLOCK_LABELS[value] })),
        ]}
        onChange={(value) => setSpec(["clock"], value === FORMAT_DEFAULT ? undefined : value)}
      />
    </Section>
  );
}

const SHOWN_SEEDS = 8;

function SeedFinder() {
  const { document, setSpec } = useEditor();
  const [count, setCount] = useState("60");
  const [reports, setReports] = useState<SeedReport[] | null>(null);
  const [running, setRunning] = useState<AbortController | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Results belong to the rules they were tried with.
  const rules = JSON.stringify([document.spec.format, document.spec.params, document.spec.coldOpen, document.spec.clock, document.skin.factions]);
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
      if (!current.signal.aborted) toast.add({ title: "Find seeds failed", description: messageOf(error), type: "error" });
      // One failed worker must not leave the others running.
      current.abort();
    } finally {
      setRunning(null);
    }
  };

  const ranked = reports ? rankReports(reports).slice(0, SHOWN_SEEDS) : [];
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-surface-1/60 p-2.5">
      <div className="flex items-end gap-2 [&>:first-child]:flex-1">
        <SelectControl label="Find seeds" value={count} onChange={setCount} options={["20", "60", "120", "240"].map((value) => ({ value, label: `${value} candidates` }))} />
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
      {running && <Progress aria-label="Seeds simulated" value={((reports?.length ?? 0) / Number(count)) * 100} />}
      {reports && (
        <ControlRow label="Best by drama" readout={`${reports.length} tried`}>
          {ranked.length === 0 && !running && <p className="text-xs text-muted-foreground">No candidate reached an ending. Change the parameters and try again.</p>}
          <ul className="flex flex-col gap-1">
            {ranked.map((report) => {
              const problem = publishProblem(report);
              const stats = Object.entries(report.stats)
                .map(([key, value]) => `${key} ${typeof value === "number" ? Number(value.toFixed(1)) : value}`)
                .join(" · ");
              return (
                <li key={report.seed}>
                  <button
                    type="button"
                    aria-pressed={document.spec.seed === report.seed}
                    title={problem ?? stats}
                    onClick={() => setSpec(["seed"], report.seed)}
                    className="flex w-full flex-col rounded-lg border border-transparent px-2 py-1.5 text-left outline-none hover:bg-surface-2 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-primary/40 aria-pressed:bg-primary/8"
                  >
                    <span className="flex w-full justify-between gap-2 font-mono text-xs">
                      <span>{report.seed}</span>
                      <span className="tabular-nums">
                        {report.score.toFixed(1)} · <span className={cn(problem && "text-warning")}>{report.videoSec.toFixed(1)}s</span>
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
