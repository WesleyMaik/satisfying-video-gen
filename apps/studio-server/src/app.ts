import type { SongAnalysis } from "@sve/audio";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import { createHash } from "node:crypto";
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { messageOf, StudioError } from "./errors";
import { resolveInside, serveFile, statOrNull } from "./files";
import type { RenderQueue } from "./render-queue";
import { idSchema, type StudioPaths, type StudioStore } from "./store";
import { IMAGE_LIMIT_BYTES, saveImage, saveSong, saveSound, SONG_LIMIT_BYTES, SOUND_LIMIT_BYTES, type Upload } from "./uploads";

const KEPT_PREVIEWS = 20;
const FORM_OVERHEAD_BYTES = 64 * 1024;

export interface AppOptions {
  paths: StudioPaths;
  store: StudioStore;
  queue: RenderQueue;
  /** Writes the soundtrack of a spec and its skin to a WAV file. */
  writeAudio: (spec: unknown, skin: unknown, output: string, signal: AbortSignal) => Promise<void>;
  /** Analyzes a song file. */
  listen: (file: string) => Promise<SongAnalysis>;
  engineStamp: () => string;
  /** `host:port` values the Studio is served from. */
  allowedHosts: readonly string[];
}

const saveSchema = z.object({
  spec: z.unknown(),
  skin: z.unknown().optional(),
  revision: z.string().nullable(),
  skinRevision: z.string().nullable(),
  confirmShared: z.boolean().optional(),
});
const createSchema = z.object({ spec: z.unknown(), skin: z.unknown().optional() });
const renderSchema = z.object({ id: idSchema, draft: z.boolean().default(false) });
const uploadSchema = z.object({ file: z.instanceof(File), name: idSchema });

async function readUpload(form: unknown): Promise<Upload> {
  const { file, ...rest } = uploadSchema.parse(form);
  return { ...rest, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}

const limit = (maxSize: number) =>
  bodyLimit({ maxSize, onError: (c) => c.json({ error: `The upload is larger than ${Math.floor(maxSize / 1024 / 1024)} MB` }, 413) });

export function createApp({ paths, store, queue, writeAudio, listen, engineStamp, allowedHosts }: AppOptions) {
  const studioDir = join(paths.out, ".studio");
  const audioDir = join(studioDir, "audio");
  const temporary = join(studioDir, "tmp");

  /** Uploads change the sound of a spec too, so their files are part of the key. */
  const audioKey = (spec: unknown, skin: unknown): string => {
    // Text never changes the sound, and it is what gets edited most.
    const { copy: _text, ...run } = z.record(z.string(), z.unknown()).parse(spec);
    const stamps = (folder: string, files: { file: string }[]) => files.map(({ file }) => [file, statSync(join(paths.assets, "uploads", folder, file)).mtimeMs]);
    const samples = [stamps("sfx", store.sounds()), stamps("music", store.songs())];
    return createHash("sha1").update(JSON.stringify([run, skin, samples, engineStamp()])).digest("hex");
  };

  const analyses = new Map<string, Promise<SongAnalysis>>();
  /** A song is heard once per version of its file; a failure may be tried again. */
  const analysisOf = (id: string): Promise<SongAnalysis> => {
    const song = store.songs().find((entry) => entry.id === id);
    if (!song) throw new StudioError(`Unknown song "${id}"`, 404);
    const path = resolveInside(join(paths.assets, "uploads", "music"), song.file);
    const key = `${song.file}:${statSync(path).mtimeMs}`;
    const known = analyses.get(key) ?? listen(path);
    analyses.set(key, known);
    known.catch(() => analyses.delete(key));
    return known;
  };

  const prunePreviews = (): void => {
    const files = readdirSync(audioDir).filter((file) => file.endsWith(".wav"));
    files
      .map((file) => ({ file, usedAt: statOrNull(join(audioDir, file))?.mtimeMs ?? 0 }))
      .sort((a, b) => b.usedAt - a.usedAt)
      .slice(KEPT_PREVIEWS)
      .forEach(({ file }) => rmSync(join(audioDir, file), { force: true }));
  };

  return new Hono()
    .onError((error, c) => {
      if (error instanceof StudioError) return c.json({ error: error.message, code: error.code }, error.status);
      if (error instanceof z.ZodError) return c.json({ error: z.prettifyError(error) }, 400);
      if (error instanceof SyntaxError) return c.json({ error: "The request is not valid JSON" }, 400);
      console.error(error);
      return c.json({ error: messageOf(error) }, 500);
    })
    .use("*", async (c, next) => {
      // Another site can reach a local port through the browser: DNS rebinding shows in Host, a cross-site post in Origin.
      const origin = c.req.header("origin");
      const safeMethod = c.req.method === "GET" || c.req.method === "HEAD";
      if (!allowedHosts.includes(c.req.header("host") ?? "")) return c.json({ error: "Host not allowed" }, 403);
      if (!safeMethod && origin !== undefined && !allowedHosts.some((host) => origin === `http://${host}`)) return c.json({ error: "Origin not allowed" }, 403);
      await next();
      return undefined;
    })
    .get("/api/library", (c) => c.json(store.library(engineStamp())))
    .post("/api/videos", async (c) => {
      const body = createSchema.parse(await c.req.json());
      const { id } = z.object({ id: idSchema }).parse(body.spec);
      return c.json(await store.create(id, body), 201);
    })
    .put("/api/videos/:id", async (c) => {
      const id = idSchema.parse(c.req.param("id"));
      return c.json(await store.save(id, saveSchema.parse(await c.req.json())));
    })
    .delete("/api/videos/:id", async (c) => {
      const id = idSchema.parse(c.req.param("id"));
      if (queue.isBusy(id)) throw new StudioError(`"${id}" is rendering. Cancel the render first.`, 409);
      await store.delete(id);
      return c.json({ ok: true });
    })
    .delete("/api/videos/:id/draft", async (c) => {
      await store.discardDraft(idSchema.parse(c.req.param("id")));
      return c.json({ ok: true });
    })
    .post("/api/audio", async (c) => {
      const { spec, skin } = z.object({ spec: z.unknown(), skin: z.unknown() }).parse(await c.req.json());
      const file = `${audioKey(spec, skin)}.wav`;
      const output = join(audioDir, file);
      if (!statOrNull(output)) {
        await writeAudio(spec, skin, output, c.req.raw.signal);
        prunePreviews();
      }
      return c.json({ url: `/files/audio/${file}` });
    })
    .post("/api/skins/:id/images", limit(IMAGE_LIMIT_BYTES + FORM_OVERHEAD_BYTES), async (c) => {
      const skinId = idSchema.parse(c.req.param("id"));
      return c.json(await saveImage(paths.assets, temporary, skinId, await readUpload(await c.req.parseBody())), 201);
    })
    .post("/api/sounds", limit(SOUND_LIMIT_BYTES + FORM_OVERHEAD_BYTES), async (c) =>
      c.json(await saveSound(paths.assets, temporary, await readUpload(await c.req.parseBody())), 201),
    )
    .post("/api/songs", limit(SONG_LIMIT_BYTES + FORM_OVERHEAD_BYTES), async (c) =>
      c.json(await saveSong(paths.assets, temporary, await readUpload(await c.req.parseBody())), 201),
    )
    .get("/api/songs/:id/analysis", async (c) => c.json(await analysisOf(c.req.param("id"))))
    .post("/api/renders", async (c) => {
      const { id, draft } = renderSchema.parse(await c.req.json());
      const video = store.video(id);
      if (video.error) throw new StudioError(video.error, 400);
      if (video.draftReason) throw new StudioError(`Not ready to render: ${video.draftReason}`, 409);
      return c.json(queue.enqueue(id, draft), 202);
    })
    .post("/api/renders/clear", (c) => {
      queue.clearFinished();
      return c.json({ ok: true });
    })
    .delete("/api/renders/:id", (c) => c.json({ canceled: queue.cancel(c.req.param("id")) }))
    .get("/api/renders/events", (c) =>
      streamSSE(c, async (stream) => {
        const send = (tasks: unknown): void => void stream.writeSSE({ event: "tasks", data: JSON.stringify(tasks) });
        send(queue.list());
        const unsubscribe = queue.subscribe(send);
        const ping = setInterval(() => void stream.writeSSE({ event: "ping", data: "" }), 5000);
        await new Promise<void>((resolve) => stream.onAbort(resolve));
        clearInterval(ping);
        unsubscribe();
      }),
    )
    .get("/files/videos/:run{[0-9_-]+}/:name{[a-z0-9-]+\\.(?:mp4|txt)}", (c) => {
      const { run, name } = c.req.param();
      return serveFile(resolveInside(join(paths.videos, run), name), c.req.header("range")) ?? c.notFound();
    })
    .get("/files/audio/:name{[0-9a-f]+\\.wav}", (c) => serveFile(resolveInside(audioDir, c.req.param("name")), c.req.header("range")) ?? c.notFound());
}
