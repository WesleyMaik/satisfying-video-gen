import { MIN_PART_SEC, SOUND_IDS } from "@sve/audio";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, parse } from "node:path";
import { SaxesParser } from "saxes";
import { StudioError } from "./errors";
import { resolveInside } from "./files";
import type { SongFile, SoundFile, UploadedImage } from "./types";

export const IMAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const SOUND_LIMIT_BYTES = 10 * 1024 * 1024;
export const SONG_LIMIT_BYTES = 60 * 1024 * 1024;
/** Effects are short; anything longer is a song. */
const SOUND_LIMIT_SEC = 20;
const SONG_LIMIT_SEC = 600;
const IMAGE_LIMIT_PX = 4096;
const CHECK_RATE = 8_000;

export interface Upload {
  /** Chosen base name, already checked against `idSchema`. */
  name: string;
  /** Only its extension is used; the sent name never becomes a path. */
  fileName: string;
  bytes: Uint8Array;
}

const refuse = (message: string): never => {
  throw new StudioError(message, 400);
};

/** Runs ffmpeg on one file with a fixed demuxer, so a disguised playlist cannot open others. */
function decode(input: string, demuxer: string, options: string[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    execFile(
      "ffmpeg",
      ["-v", "error", "-protocol_whitelist", "file,pipe", "-f", demuxer, "-i", input, ...options, "-"],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 30_000 },
      (error, stdout) => (error ? reject(new StudioError("The file cannot be decoded", 400)) : resolve(stdout)),
    );
  });
}

/** Keeps the upload outside `assets/` until it is accepted. */
async function withTemporary<T>(folder: string, bytes: Uint8Array, extension: string, job: (path: string) => Promise<T>): Promise<T> {
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${randomUUID()}${extension}`);
  writeFileSync(path, bytes);
  try {
    return await job(path);
  } finally {
    rmSync(path, { force: true });
  }
}

const SAFE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,/i;
const FORBIDDEN_ELEMENTS = new Set(["script", "foreignobject", "iframe", "embed", "object", "audio", "video", "handler", "listener"]);

function checkCss(css: string): void {
  if (css.includes("\\") || /@import|expression\s*\(|javascript:/i.test(css)) refuse("The SVG has unsafe CSS");
  for (const [, target = ""] of css.matchAll(/url\(\s*["']?([^"')]*)/gi)) {
    if (!target.startsWith("#") && !SAFE_DATA_URL.test(target)) refuse("The SVG refers to an external file");
  }
}

/** Parses an SVG and refuses scripts, handlers and external references. */
export function inspectSvg(text: string): { width: number; height: number } {
  let size: { width: number; height: number } | null = null;
  let depth = 0;
  let style = "";
  const parser = new SaxesParser({ xmlns: false });
  parser.on("error", () => refuse("The SVG is not well-formed XML"));
  parser.on("doctype", () => refuse("The SVG has a DOCTYPE; export it without one"));
  parser.on("processinginstruction", () => refuse("The SVG has a processing instruction"));
  parser.on("opentag", ({ name, attributes }) => {
    const element = name.toLowerCase().replace(/^.*:/, "");
    if (depth === 0) {
      if (element !== "svg") refuse("The file is not an SVG");
      const [, , boxWidth, boxHeight] = (attributes.viewBox ?? "").trim().split(/[\s,]+/).map(Number);
      const width = Number.parseFloat(attributes.width ?? "");
      const height = Number.parseFloat(attributes.height ?? "");
      size = { width: width || boxWidth || 0, height: height || boxHeight || 0 };
    }
    depth += 1;
    if (FORBIDDEN_ELEMENTS.has(element)) refuse(`The SVG has a <${element}> element`);
    for (const [key, value] of Object.entries(attributes)) {
      const attribute = key.toLowerCase().replace(/^.*:/, "");
      if (attribute.startsWith("on")) refuse("The SVG has an event handler");
      if ((attribute === "href" || attribute === "src") && !value.startsWith("#") && !SAFE_DATA_URL.test(value)) refuse("The SVG refers to an external file");
      // An animation could swap in a link after this check.
      if (attribute === "attributename" && /href|^on/i.test(value)) refuse("The SVG animates a link");
      checkCss(value);
    }
  });
  parser.on("closetag", () => {
    depth -= 1;
  });
  parser.on("text", (value) => (style += value));
  parser.on("cdata", (value) => (style += value));
  parser.write(text).close();
  checkCss(style);
  const found = size as { width: number; height: number } | null;
  if (!found || !(found.width > 0) || !(found.height > 0)) return refuse("The SVG needs a viewBox or a width and height");
  return found;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

async function inspectPng(bytes: Buffer, folder: string): Promise<{ width: number; height: number }> {
  if (bytes.length < 33 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) refuse("The file is not a PNG");
  const size = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (size.width > IMAGE_LIMIT_PX || size.height > IMAGE_LIMIT_PX) refuse(`The image is larger than ${IMAGE_LIMIT_PX}px`);
  const pixel = await withTemporary(folder, bytes, ".png", (path) => decode(path, "png_pipe", ["-xerror", "-frames:v", "1", "-vf", "scale=1:1", "-pix_fmt", "rgba", "-f", "rawvideo"]));
  if (pixel.length !== 4) refuse("The PNG cannot be decoded");
  return size;
}

/** Checks an image and stores it as `uploads/characters/<skin>/<name>`. */
export async function saveImage(assets: string, temporary: string, skinId: string, upload: Upload): Promise<UploadedImage> {
  const extension = extname(upload.fileName).toLowerCase();
  const bytes = Buffer.from(upload.bytes);
  if (bytes.length > IMAGE_LIMIT_BYTES) refuse("The image is larger than 5 MB");
  if (extension !== ".svg" && extension !== ".png") refuse("Use an SVG or PNG image");
  const size = extension === ".svg" ? inspectSvg(decodeUtf8(bytes)) : await inspectPng(bytes, temporary);
  const src = `uploads/characters/${skinId}/${upload.name}${extension}`;
  const target = resolveInside(join(assets, "uploads", "characters"), skinId, `${upload.name}${extension}`);
  if (existsSync(target)) throw new StudioError(`assets/${src} already exists. Choose another name.`, 409);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: "wx" });
  return { sprite: { kind: "image", src }, ...size };
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return refuse("The SVG is not UTF-8 text");
  }
}

const DEMUXERS: Record<string, string> = { ".wav": "wav", ".mp3": "mp3", ".ogg": "ogg", ".flac": "flac", ".m4a": "mov" };

interface AudioRules {
  /** Folder in `assets/uploads/`, which git ignores. */
  folder: string;
  limitBytes: number;
  minSec: number;
  maxSec: number;
  tooShort: string;
  tooLong: string;
}

/** Checks an audio file by decoding it, then stores it under a name of its own. */
async function saveAudio(assets: string, temporary: string, upload: Upload, rules: AudioRules): Promise<SoundFile> {
  const folder = join(assets, "uploads", rules.folder);
  const extension = extname(upload.fileName).toLowerCase();
  const demuxer = DEMUXERS[extension];
  if (!demuxer) return refuse("Use a wav, mp3, ogg, flac or m4a file");
  if (upload.bytes.length > rules.limitBytes) refuse(`The file is larger than ${rules.limitBytes / 1024 / 1024} MB`);
  const { name } = upload;
  mkdirSync(folder, { recursive: true });
  // The engine finds audio by name alone, so a clash would change other videos.
  if (readdirSync(folder).some((file) => extname(file) !== ".md" && parse(file).name.toLowerCase() === name)) {
    throw new StudioError(`"${name}" already exists. Choose another name.`, 409);
  }
  // Enough to know the length; the engine decodes at full quality later.
  const samples = await withTemporary(temporary, upload.bytes, extension, (path) =>
    decode(path, demuxer, ["-vn", "-ac", "1", "-ar", String(CHECK_RATE), "-t", String(rules.maxSec + 1), "-f", "s16le"]),
  );
  const seconds = samples.length / 2 / CHECK_RATE;
  if (seconds < rules.minSec) refuse(rules.tooShort);
  if (seconds > rules.maxSec) refuse(rules.tooLong);
  const file = `${name}${extension}`;
  writeFileSync(resolveInside(folder, file), upload.bytes, { flag: "wx" });
  return { id: name, file };
}

/** Checks a sound effect and stores it in `assets/uploads/sfx`. */
export async function saveSound(assets: string, temporary: string, upload: Upload): Promise<SoundFile> {
  if ((SOUND_IDS as readonly string[]).includes(upload.name)) throw new StudioError(`"${upload.name}" is a built-in sound. Choose another name.`, 409);
  return saveAudio(assets, temporary, upload, {
    folder: "sfx",
    limitBytes: SOUND_LIMIT_BYTES,
    minSec: 0.005,
    maxSec: SOUND_LIMIT_SEC,
    tooShort: "The sound is empty",
    tooLong: `Effects last up to ${SOUND_LIMIT_SEC}s. Upload it as a song instead.`,
  });
}

/** Checks a song and stores it in `assets/uploads/music`. */
export const saveSong = (assets: string, temporary: string, upload: Upload): Promise<SongFile> =>
  saveAudio(assets, temporary, upload, {
    folder: "music",
    limitBytes: SONG_LIMIT_BYTES,
    minSec: MIN_PART_SEC,
    maxSec: SONG_LIMIT_SEC,
    tooShort: `A song needs at least ${MIN_PART_SEC}s`,
    tooLong: `Songs last up to ${SONG_LIMIT_SEC / 60} minutes`,
  });
