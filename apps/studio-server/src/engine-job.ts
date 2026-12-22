import { makeCancelSignal } from "@remotion/renderer";
import { openSpec, renderVideo } from "@sve/cli/produce";
import { deliveryProblems, measureDelivery } from "@sve/cli/qa";
import { createRenderer } from "@sve/cli/renderer";
import { listenTo, writeSoundtrack } from "@sve/cli/soundtrack";
import { loadSpec, renderRunDir } from "@sve/cli/workspace";
import { dressSkin, getFormat, videoSpecSchema } from "@sve/formats";
import { parseSkin } from "@sve/skins";
import { mkdirSync } from "node:fs";
import { basename, dirname } from "node:path";
import { messageOf } from "./errors";
import type { CheckOutcome, JobMessage, JobReply, JobRequest, RenderEvent, RenderOutcome } from "./job-protocol";

/**
 * Child process entry. Simulation, synthesis and `execFileSync` block, so
 * they never run in the server, whose event stream must keep flowing.
 */
const { cancel, cancelSignal } = makeCancelSignal();
let canceled = false;
const stop = (): void => {
  canceled = true;
  cancel();
};
const stopIfCanceled = (): void => {
  if (canceled) throw new Error("canceled");
};

/** Lets a pending cancel message in between two blocking stages. */
const breathe = async (): Promise<void> => {
  await new Promise((resolve) => setImmediate(resolve));
  stopIfCanceled();
};

function open(spec: unknown, skin: unknown) {
  const parsed = videoSpecSchema.parse(spec);
  const dressed = dressSkin(parseSkin(skin, parsed.skin), parsed);
  return { parsed, dressed, format: getFormat(parsed.format) };
}

function check(spec: unknown, skin: unknown): CheckOutcome {
  const { parsed, dressed, format } = open(spec, skin);
  const report = format.evaluate(parsed, dressed);
  const ended = Number.isFinite(report.score);
  const inRange = report.videoSec >= 30 && report.videoSec <= 60;
  const reason = !ended
    ? "This run never reaches an ending. Use “Find a better run” in the Video section."
    : inRange
      ? null
      : `The video lasts ${report.videoSec.toFixed(1)}s; published videos last 30 to 60s.`;
  // JSON turns -Infinity into null, so the score is only kept when it means something.
  return { reason, report: { ...report, score: ended ? report.score : 0 } };
}

async function render(videoId: string, fps: number, emit: (event: RenderEvent) => void): Promise<RenderOutcome> {
  const spec = loadSpec(videoId);
  const runDir = renderRunDir(new Date());
  const totalFrames = Math.ceil(openSpec(spec).session.timeline.durationSec * fps);
  emit({ step: "Bundling the composition" });
  // A bundle copies `assets/`, so a fresh one is what makes new uploads visible.
  const renderer = await createRenderer();
  try {
    await breathe();
    const { output, skin } = await renderVideo(renderer, spec, {
      runDir,
      fps,
      cancelSignal,
      onStage: (stage) => {
        stopIfCanceled();
        if (stage === "soundtrack") emit({ step: "Writing the soundtrack" });
        if (stage === "picture") emit({ step: "Starting the browser", progress: 0 });
        if (stage === "mux") emit({ step: "Joining picture and sound", progress: 1 });
      },
      onProgress: ({ fraction, renderedFrames }) =>
        emit({ step: renderedFrames < totalFrames ? `Rendering frames ${renderedFrames}/${totalFrames}` : "Encoding", progress: fraction }),
    });
    emit({ step: "Checking the delivery", progress: 1 });
    return { run: basename(runDir), problems: deliveryProblems(measureDelivery(output)), rightsReview: skin.requiresRightsReview };
  } finally {
    await renderer.close();
  }
}

async function run(request: JobRequest, emit: (event: RenderEvent) => void): Promise<unknown> {
  switch (request.type) {
    case "check":
      return request.items.map(({ spec, skin }) => check(spec, skin));
    case "audio": {
      const { parsed, dressed, format } = open(request.spec, request.skin);
      mkdirSync(dirname(request.output), { recursive: true });
      writeSoundtrack(format.open(parsed, dressed), dressed.audio, request.output);
      return null;
    }
    case "listen":
      return listenTo(request.file);
    case "render":
      return render(request.videoId, request.fps, emit);
  }
}

const send = (reply: JobReply): void => {
  process.send?.(reply);
};

process.on("message", (message: JobMessage) => {
  if (message.type === "cancel") {
    stop();
    return;
  }
  run(message, (event) => send({ kind: "event", event }))
    .then((result) => send({ kind: "result", result }))
    .catch((error: unknown) => send({ kind: "error", message: messageOf(error) }));
});

// The server is gone: stop the browser instead of leaving it behind.
process.on("disconnect", () => {
  stop();
  setTimeout(() => process.exit(0), 4000).unref();
});
