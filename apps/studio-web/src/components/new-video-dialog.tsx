import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { rankReports } from "@sve/cli/mine";
import { FORMATS, getFormat, type SeedReport } from "@sve/formats";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api, messageOf, type LibraryData } from "../lib/api";
import { freeName, parseDocument, publishProblem, slugOf } from "../lib/document";
import { mineSeeds } from "../lib/engine";
import { asObject } from "../lib/json";
import { factionCount, factionRange, fitsFormat } from "../lib/skins";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { OptionCardGroup } from "../ui/option-card";
import { Spinner } from "../ui/spinner";
import { toast } from "../ui/toast";
import { Notice, SelectControl, TextControl } from "./controls";

/** Enough to usually find a run that lasts 30 to 60 seconds without a long wait. */
const FIRST_SEEDS = 12;

const formatOptions = FORMATS.map((format) => ({ value: format.id, label: format.name, hint: factionRange(format) }));

/** Creates a spec whose seed already reaches an ending, then opens it. */
export function NewVideoDialog({ library }: { library: LibraryData }) {
  const navigate = useNavigate();
  const [formatId, setFormatId] = useState(FORMATS[0]?.id ?? "");
  const [skinChoice, setSkinChoice] = useState("");
  const [title, setTitle] = useState("");
  const [typedId, setTypedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const format = getFormat(formatId);
  const skins = library.skins.filter((entry) => entry.error === null && fitsFormat(entry.skin, format));
  const skin = skins.find(({ id }) => id === skinChoice) ?? skins[0];
  const taken = new Set(library.videos.map(({ id }) => id));
  const suggested = slugOf(title);
  const id = typedId ?? (suggested && freeName(suggested, taken));

  const submit = async (): Promise<void> => {
    if (!skin) return;
    const current = new AbortController();
    controller.current = current;
    setBusy(true);
    setError(null);
    try {
      const spec = { id, format: formatId, skin: skin.id, seed: `${id}-0`, copy: { title: title.trim() } };
      const result = parseDocument({ spec, skin: asObject(skin.skin) });
      if (!result.ok) throw new Error(result.error);
      const reports: SeedReport[] = [];
      await mineSeeds(result.parsed, FIRST_SEEDS, (report) => reports.push(report), current.signal);
      const best = rankReports(reports).find((report) => publishProblem(report) === null);
      await api.create({ ...spec, seed: best?.seed ?? spec.seed });
      if (!best) toast.add({ title: "Created as a draft", description: "None of the first seeds lasts 30 to 60 seconds. Use Find seeds, or change the parameters.", type: "warning" });
      navigate(`/videos/${id}`);
    } catch (cause) {
      if (!current.signal.aborted) setError(messageOf(cause));
      current.abort();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) controller.current?.abort();
      }}
    >
      <DialogTrigger render={<Button />}>
        <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
        New video
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">New video</DialogTitle>
          <DialogDescription>Pick a game and a look. The Studio tries a few seeds and opens the best one.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <OptionCardGroup label="Format" layout="row" columns={3} options={formatOptions} value={formatId} onValueChange={setFormatId} />
          <SelectControl
            label="Skin"
            value={skin?.id ?? ""}
            options={skins.map((entry) => ({ value: entry.id, label: `${String(asObject(entry.skin).name)} (${factionCount(entry.skin)})` }))}
            onChange={setSkinChoice}
            hint={skins.length === 0 ? "No skin has the right number of factions for this format." : "Only skins with the right number of factions are listed."}
          />
          <TextControl label="Title" value={title} onChange={setTitle} placeholder="Who *survives*?" hint="Shown on screen. Text between *asterisks* takes the accent color." />
          <TextControl label="File name" mono value={id} onChange={setTypedId} hint={taken.has(id) ? <span className="text-destructive">This name is taken.</span> : "Lowercase letters, numbers and dashes."} />
          {error && <Notice tone="error">{error}</Notice>}
          <DialogFooter>
            <Button type="submit" disabled={busy || !skin || !title.trim() || !id || taken.has(id)}>
              {busy && <Spinner />}
              {busy ? "Trying seeds…" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
