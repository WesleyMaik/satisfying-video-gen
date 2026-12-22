import { loadSprites, openVideo } from "@sve/studio/video";
import { useEffect, useState } from "react";
import type { LibraryData, VideoEntry } from "./api";
import { parseDocument } from "./document";
import { asObject } from "./json";

const CACHE = "sve-thumbnails";
const WIDTH = 1080;
const HEIGHT = 1920;
const SCALE = 0.3;
/** Past the opening and before the outcome, where a run is easiest to recognize. */
const MOMENT = 0.45;

/** Skin JSON a video is drawn with: its unsaved edits first, then the file. */
export const skinOf = (entry: VideoEntry, { skins }: Pick<LibraryData, "skins">): unknown =>
  entry.skin ?? skins.find(({ id }) => id === asObject(entry.spec).skin)?.skin ?? null;

/** Thumbnails simulate on the page, so they are made one by one, between frames. */
let queue: Promise<unknown> = Promise.resolve();
const idle = (): Promise<void> => new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: 500 }));

async function hash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function draw(spec: unknown, skin: unknown): Promise<Blob | null> {
  const result = parseDocument({ spec: asObject(spec), skin: asObject(skin) });
  if (!result.ok) return null;
  const session = openVideo(result.parsed);
  const sprites = await loadSprites(result.parsed.skin, session);
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { mainStartSec, durationSec } = session.timeline;
  session.draw(ctx, sprites, mainStartSec + (durationSec - mainStartSec) * MOMENT);
  const small = Object.assign(document.createElement("canvas"), { width: WIDTH * SCALE, height: HEIGHT * SCALE });
  const target = small.getContext("2d");
  if (!target) return null;
  target.imageSmoothingQuality = "high";
  target.drawImage(canvas, 0, 0, small.width, small.height);
  return new Promise((resolve) => small.toBlob(resolve, "image/webp", 0.85));
}

async function load(spec: unknown, skin: unknown, stamp: string, wanted: () => boolean): Promise<string | null> {
  const key = `/thumbnail/${await hash(JSON.stringify([spec, skin, stamp]))}`;
  const cache = await caches.open(CACHE);
  const cached = await cache.match(key);
  if (cached) return URL.createObjectURL(await cached.blob());
  const job = queue.then(async () => {
    if (!wanted()) return null;
    await idle();
    const blob = await draw(spec, skin);
    if (blob) await cache.put(key, new Response(blob));
    return blob;
  });
  queue = job.catch(() => undefined);
  const blob = await job;
  return blob ? URL.createObjectURL(blob) : null;
}

/** A real frame of the video, kept in the browser until its spec or the engine changes. */
export function useThumbnail(entry: VideoEntry, library: LibraryData): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const skin = skinOf(entry, library);
  const content = entry.error ? null : JSON.stringify([entry.spec, skin]);
  useEffect(() => {
    if (content === null) return undefined;
    let active = true;
    let made: string | null = null;
    load(entry.spec, skin, library.engineStamp, () => active)
      .then((next) => {
        made = next;
        if (active) setUrl(next);
        else if (next) URL.revokeObjectURL(next);
      })
      // A video that cannot run has no frame; its card already says why.
      .catch(() => undefined);
    return () => {
      active = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [content, library.engineStamp]);
  return url;
}
