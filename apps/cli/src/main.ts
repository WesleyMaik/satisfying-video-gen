import { dressSkin, FORMATS, getFormat, videoSpecSchema, type SeedReport, type VideoSpec } from "@sve/formats";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { measureDelivery, PEAK_LIMIT_DB, reportDelivery } from "./qa";
import { createRenderer, type Renderer } from "./renderer";
import { tileImages } from "./sheet";
import { writeSoundtrack } from "./soundtrack";
import { AUDIO_DIR, listSkins, listSpecs, loadSkin, loadSpec, renderRunDir, SHEETS_DIR } from "./workspace";

const USAGE = `Usage: npm run cli -- <command>

  formats                                   list formats and faction limits
  skins                                     list skins
  mine   --format id --skin id [--count n] [--params json]
                                            rank seeds by drama
  sheet  <spec...> [--frames 24] [--from s] [--to s]
                                            contact sheet without rendering video
  audio  <spec>                             soundtrack only, as WAV
  render <spec...> | --all [--draft]        finished videos with sound, then QA;
                                            each run gets its own out/videos/<date>_<time>
  qa     <file...>                          delivery check: size, length, loudness, peak

A <spec> is an id in specs/videos or a path to a JSON file.`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    format: { type: "string" },
    skin: { type: "string" },
    seed: { type: "string" },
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

/** Seeds outside the 30 to 60 second target need far more drama to rank. */
const lengthPenalty = (videoSec: number): number => 2 * Math.max(0, 30 - videoSec, videoSec - 60);

function mine(spec: VideoSpec, count: number): SeedReport[] {
  const format = getFormat(spec.format);
  const skin = dressSkin(loadSkin(spec.skin), spec);
  return Array.from({ length: count }, (_, i) => format.evaluate({ ...spec, seed: `${spec.format}-${i}` }, skin))
    .filter((report) => Number.isFinite(report.score))
    .map((report) => ({ ...report, score: report.score - lengthPenalty(report.videoSec) }))
    .sort((a, b) => b.score - a.score);
}

function openSpec(spec: VideoSpec) {
  const skin = loadSkin(spec.skin);
  const dressed = dressSkin(skin, spec);
  return { skin, dressed, session: getFormat(spec.format).open(spec, dressed) };
}

function renderAudio(spec: VideoSpec): string {
  const { dressed, session } = openSpec(spec);
  mkdirSync(AUDIO_DIR, { recursive: true });
  const output = join(AUDIO_DIR, `${spec.id}.wav`);
  writeSoundtrack(session, dressed.audio, output);
  return output;
}

/**
 * Joins picture and sound. AAC can overshoot the mastered peak, so a hot
 * result is encoded once more, lower by the measured excess.
 */
function mux(picture: string, sound: string, output: string): void {
  const encode = (gainDb: number): void => {
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-i", picture, "-i", sound,
      "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-af", `volume=${gainDb.toFixed(2)}dB`, "-c:a", "aac", "-b:a", "256k",
      "-shortest", "-movflags", "+faststart", output,
    ]);
  };
  encode(0);
  const peak = measureDelivery(output).loudness?.truePeakDb ?? -Infinity;
  if (peak > PEAK_LIMIT_DB) encode(PEAK_LIMIT_DB - 0.2 - peak);
}

/** Renders picture and sound, muxes them and writes the posting text. */
async function renderVideo(renderer: Renderer, spec: VideoSpec, runDir: string): Promise<boolean> {
  const { skin, dressed, session } = openSpec(spec);
  const startedAt = Date.now();
  const directory = mkdtempSync(join(tmpdir(), "sve-render-"));
  const output = join(runDir, `${spec.id}.mp4`);
  mkdirSync(runDir, { recursive: true });
  try {
    const picture = join(directory, "picture.mp4");
    const sound = join(directory, "sound.wav");
    writeSoundtrack(session, dressed.audio, sound);
    const fps = values.draft ? 30 : Number(values.fps);
    await renderer.video({ spec, skin, fps, expectedDurationSec: session.timeline.durationSec }, picture, 1);
    mux(picture, sound, output);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  const { title, description, hashtags } = session.metadata;
  writeFileSync(join(runDir, `${spec.id}.txt`), `${title}\n\n${description}\n\n${hashtags.join(" ")}\n`);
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
  if (values.all) return listSpecs().map(loadSpec);
  return args.length > 1 ? args.map(loadSpec) : [specFromArgs()];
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
    for (const report of mine(specFromArgs(), Number(values.count)).slice(0, 8)) {
      console.log(`${report.seed}\tscore ${report.score.toFixed(1)}\tvideo ${report.videoSec.toFixed(1)}s\t${JSON.stringify(report.stats)}`);
    }
    break;
  case "sheet":
    await withRenderer(selectedSpecs(), sheet);
    break;
  case "audio":
    console.log(renderAudio(specFromArgs()));
    break;
  case "render": {
    const runDir = renderRunDir(new Date());
    await withRenderer(selectedSpecs(), async (renderer, spec) => {
      if (!(await renderVideo(renderer, spec, runDir))) process.exitCode = 1;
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
