import { createReadStream, statSync, type Stats } from "node:fs";
import { extname, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { StudioError } from "./errors";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".txt": "text/plain; charset=utf-8",
};

/** Resolves a path inside `root`, refusing anything that escapes it. */
export function resolveInside(root: string, ...parts: string[]): string {
  const base = resolve(root);
  const target = resolve(base, ...parts);
  if (!target.startsWith(base + sep)) throw new StudioError(`Path leaves ${relative(process.cwd(), base) || base}`, 400);
  return target;
}

export function statOrNull(path: string): Stats | null {
  return statSync(path, { throwIfNoEntry: false }) ?? null;
}

/** Streams a file with byte ranges, which media elements need to seek. */
export function serveFile(path: string, range: string | undefined): Response | null {
  const info = statOrNull(path);
  if (!info?.isFile()) return null;
  const headers = new Headers({
    "content-type": MIME[extname(path).toLowerCase()] ?? "application/octet-stream",
    "accept-ranges": "bytes",
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
  });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  let start = 0;
  let end = info.size - 1;
  if (match && (match[1] || match[2])) {
    start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
    if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${info.size}` } });
    headers.set("content-range", `bytes ${start}-${end}/${info.size}`);
  }
  headers.set("content-length", String(end - start + 1));
  const stream = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>;
  return new Response(stream, { status: headers.has("content-range") ? 206 : 200, headers });
}
