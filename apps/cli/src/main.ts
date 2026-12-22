import { cutSong } from "@sve/audio";
import { dressSkin, FORMATS, videoSpecSchema, type SeedReport, type VideoSpec } from "@sve/formats";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { findContender, mine } from "./mine";
import { openSpec, renderVideo } from "./produce";
import { reportDelivery } from "./qa";
import { createRenderer, type Renderer } from "./renderer";
import { tileImages } from "./sheet";
import { listenTo, songPath, writeSoundtrack } from "./soundtrack";
import { AUDIO_DIR, listSkins, listSpecs, loadSkin, loadSpec, renderRunDir, SHEETS_DIR } from "./workspace";

const USAGE = `Usage: npm run cli -- <command>

  formats                                   list formats and faction limits
  skins                                     list skins
  mine   <spec> | --format id --skin id [--count n] [--params json] [--winner name]
                                            rank seeds by drama, or only the ones
                                            that a contender wins
  sheet  <spec...> [--frames 24] [--from s] [--to s]
                                            contact sheet without rendering video
  audio  <spec>                             soundtrack only, as WAV
  song   <id> [--from s]                    listens to a song in assets/uploads/music
                                            and prints the "song" to paste in the "audio" of a spec
  render <spec...> | --all [--draft]        finished videos with sound, then QA;
                                            each run gets its own out/videos/<date>_<time>
  qa     <file...>                          delivery check: size, length, loudness, peak

A <spec> is an id in library/videos or specs/videos, or a path to a JSON file.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    format: { type: "string" },
    skin: { type: "string" },
    seed: { type: "string" },
    winner: { type: "string" },
    params: { type: "string", default: "{}" },
    count: { type: "string", default: "60" },
    frames: { type: "string", default: "24" },
    from: { type: "string" },
    to: { type: "string" },
    fps: { type: "string", default: "60" },
    all: { type: "boolean", default: false },
    draft: { type: "boolean", default: false },
  },
});
const [command, ...args] = positionals;

function specFromArgs(): VideoSpec {
  const [reference] = args;
  if (reference) return loadSpec(reference);
  if (!values.format || !values.skin) throw new Error("Pass a spec, or --format and --skin");
  return videoSpecSchema.parse({
    id: `${values.format}-${values.skin}`,
    format: values.format,
    skin: values.skin,
    seed: values.seed ?? `${values.format}-0`,
    params: JSON.parse(values.params),
  });
}

function mineSpec(spec: VideoSpec, count: number): SeedReport[] {
  const skin = dressSkin(loadSkin(spec.skin), spec);
  return mine(spec, skin, count, values.winner === undefined ? undefined : findContender(spec, skin, values.winner));
}

function renderAudio(spec: VideoSpec): string {
  const { dressed, session } = openSpec(spec);
  mkdirSync(AUDIO_DIR, { recursive: true });
  const output = join(AUDIO_DIR, `${spec.id}.wav`);
  writeSoundtrack(session, dressed.audio, output);
  return output;
}

async function renderAndReport(renderer: Renderer, spec: VideoSpec, runDir: string): Promise<boolean> {
  const startedAt = Date.now();
  const { output, skin } = await renderVideo(renderer, spec, { runDir, fps: values.draft ? 30 : Number(values.fps) });
  console.log(`${spec.id} rendered in ${((Date.now() - startedAt) / 1000).toFixed(0)}s${skin.requiresRightsReview ? "  (RIGHTS REVIEW before posting)" : ""}`);
  return reportDelivery(output);
}

/** Bundles once and runs a job per spec with the same browser. */
async function withRenderer(specs: readonly VideoSpec[], job: (renderer: Renderer, spec: VideoSpec) => Promise<void>): Promise<void> {
  const renderer = await createRenderer();
  try {
    for (const spec of specs) await job(renderer, spec);
  } finally {
    await renderer.close();
  }
}

/** Specs named on the command line, every spec with `--all`, or one built from flags. */
function selectedSpecs(): VideoSpec[] {
  if (values.all) return listSpecs().map((id) => loadSpec(id));
  return args.length > 1 ? args.map((reference) => loadSpec(reference)) : [specFromArgs()];
}

async function sheet(renderer: Renderer, spec: VideoSpec): Promise<void> {
  const { skin, session } = openSpec(spec);
  const durationSec = session.timeline.durationSec;
  const from = Number(values.from ?? 0);
  const to = Number(values.to ?? durationSec);
  const frames = Number(values.frames);
  const times = Array.from({ length: frames }, (_, i) => from + ((to - from) * (i + 0.5)) / frames);
  const directory = mkdtempSync(join(tmpdir(), "sve-sheet-"));
  mkdirSync(SHEETS_DIR, { recursive: true });
  const output = join(SHEETS_DIR, `${spec.id}.jpg`);
  try {
    await renderer.stills(
      { spec, skin, fps: 60, expectedDurationSec: durationSec },
      times,
      (index) => join(directory, `${String(index + 1).padStart(3, "0")}.jpeg`),
      frames <= 4 ? 0.6 : 0.3,
    );
    const columns = Math.min(6, frames);
    tileImages(join(directory, "%03d.jpeg"), columns, Math.ceil(frames / columns), frames <= 4 ? 540 : 270, output);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  console.log(`${output}\t${durationSec.toFixed(1)}s\t${JSON.stringify(session.result.stats)}`);
}

switch (command) {
  case "formats":
    for (const format of FORMATS) {
      console.log(`${format.id}\t${format.name}\tfactions ${format.factions.min}-${format.factions.max}`);
    }
    break;
  case "skins":
    for (const skin of listSkins()) {
      console.log(`${skin.id}\t${skin.name}\t${skin.factions.length} factions${skin.requiresRightsReview ? "\tRIGHTS REVIEW" : ""}`);
    }
    break;
  case "mine":
    for (const report of mineSpec(specFromArgs(), Number(values.count)).slice(0, 8)) {
      console.log(`${report.seed}\tscore ${report.score.toFixed(1)}\tvideo ${report.videoSec.toFixed(1)}s\t${JSON.stringify(report.stats)}`);
    }
    break;
  case "sheet":
    await withRenderer(selectedSpecs(), sheet);
    break;
  case "audio":
    console.log(renderAudio(specFromArgs()));
    break;
  case "song": {
    const [id] = args;
    if (!id) throw new Error("Pass the name of a file in assets/uploads/music");
    const analysis = listenTo(songPath(id));
    const song = cutSong(id, analysis, values.from === undefined ? undefined : Number(values.from));
    console.log(JSON.stringify({ song }));
    console.error(`${analysis.durationSec.toFixed(1)}s, ${analysis.bpm.toFixed(0)} bpm, ${song.notes.length} notes from ${song.fromSec}s`);
    break;
  }
  case "render": {
    const runDir = renderRunDir(new Date());
    await withRenderer(selectedSpecs(), async (renderer, spec) => {
      if (!(await renderAndReport(renderer, spec, runDir))) process.exitCode = 1;
    });
    console.log(`Videos in ${runDir}`);
    break;
  }
  case "qa":
    if (!args.map(reportDelivery).every(Boolean)) process.exitCode = 1;
    break;
  default:
    console.log(USAGE);
    process.exitCode = command ? 1 : 0;
}
