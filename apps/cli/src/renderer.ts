import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition, type CancelSignal } from "@remotion/renderer";
import type { VideoSpec } from "@sve/formats";
import type { Skin } from "@sve/skins";
import { join } from "node:path";
import { ASSETS_DIR, ROOT } from "./workspace";

export interface RenderInput {
  spec: VideoSpec;
  skin: Skin;
  fps: number;
  expectedDurationSec: number;
}

/** Hooks for a caller that shows or stops a render in progress. */
export interface PictureOptions {
  onProgress?: (progress: { fraction: number; renderedFrames: number }) => void;
  cancelSignal?: CancelSignal;
}

const chromiumOptions = { gl: "angle" } as const;

/** Bundles the studio once and renders any number of outputs from it. */
export async function createRenderer() {
  const serveUrl = await bundle({
    entryPoint: join(ROOT, "apps/studio/src/index.ts"),
    publicDir: ASSETS_DIR,
    rootDir: ROOT,
  });
  const browser = await openBrowser("chrome", { chromiumOptions });
  const compose = (input: RenderInput) =>
    selectComposition({ serveUrl, id: "Video", inputProps: { ...input }, puppeteerInstance: browser });

  return {
    /** Writes one JPEG per requested video time. */
    async stills(input: RenderInput, timesSec: readonly number[], pathOf: (index: number) => string, scale: number): Promise<void> {
      const composition = await compose(input);
      const queue = timesSec.map((timeSec, index) => ({ timeSec, index }));
      const worker = async (): Promise<void> => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          await renderStill({
            serveUrl,
            composition,
            inputProps: { ...input },
            frame: Math.min(composition.durationInFrames - 1, Math.round(job.timeSec * composition.fps)),
            output: pathOf(job.index),
            imageFormat: "jpeg",
            jpegQuality: 88,
            scale,
            puppeteerInstance: browser,
          });
        }
      };
      await Promise.all(Array.from({ length: 4 }, worker));
    },
    /** Renders the silent picture track. */
    async video(input: RenderInput, output: string, scale: number, { onProgress, cancelSignal }: PictureOptions = {}): Promise<void> {
      await renderMedia({
        serveUrl,
        composition: await compose(input),
        inputProps: { ...input },
        codec: "h264",
        crf: 17,
        x264Preset: "veryfast",
        imageFormat: "jpeg",
        jpegQuality: 92,
        muted: true,
        outputLocation: output,
        scale,
        chromiumOptions,
        concurrency: 6,
        ...(cancelSignal ? { cancelSignal } : {}),
        ...(onProgress ? { onProgress: ({ progress, renderedFrames }) => onProgress({ fraction: progress, renderedFrames }) } : {}),
      });
    },
    close: () => browser.close({ silent: true }),
  };
}

export type Renderer = Awaited<ReturnType<typeof createRenderer>>;
