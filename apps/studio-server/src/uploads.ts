import { SOUND_IDS } from "@sve/audio";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, extname, join, parse } from "node:path";
import { SaxesParser } from "saxes";
import { StudioError } from "./errors";
import { resolveInside } from "./files";
import type { SoundFile, UploadedImage } from "./types";

export const IMAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const SOUND_LIMIT_BYTES = 10 * 1024 * 1024;
/** Effects are short; anything longer is music, which the project does not accept. */
const SOUND_LIMIT_SEC = 20;
const IMAGE_LIMIT_PX = 4096;
const SAMPLE_RATE = 48_000;

export interface Upload {
  /** Chosen base name, already checked against `idSchema`. */
  name: string;
  /** Only its extension is used; the sent name never becomes a path. */
  fileName: string;
  bytes: Uint8Array;
  license: string;
  source: string;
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

/** Checks an image and stores it as `characters/<skin>/<name>`. */
export async function saveImage(assets: string, temporary: string, skinId: string, upload: Upload): Promise<UploadedImage> {
  const extension = extname(upload.fileName).toLowerCase();
  const bytes = Buffer.from(upload.bytes);
  if (bytes.length > IMAGE_LIMIT_BYTES) refuse("The image is larger than 5 MB");
  if (extension !== ".svg" && extension !== ".png") refuse("Use an SVG or PNG image");
  const size = extension === ".svg" ? inspectSvg(decodeUtf8(bytes)) : await inspectPng(bytes, temporary);
  const src = `characters/${skinId}/${upload.name}${extension}`;
  const target = resolveInside(join(assets, "characters"), skinId, `${upload.name}${extension}`);
  if (existsSync(target)) throw new StudioError(`assets/${src} already exists. Choose another name.`, 409);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes, { flag: "wx" });
  return { sprite: { kind: "image", src, license: upload.license, source: upload.source }, ...size };
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return refuse("The SVG is not UTF-8 text");
  }
}

const DEMUXERS: Record<string, string> = { ".wav": "wav", ".mp3": "mp3", ".ogg": "ogg", ".flac": "flac", ".m4a": "mov" };

const tableCell = (value: string): string => value.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();

/** Checks a sound, stores it in `assets/sfx` and records where it came from. */
export async function saveSound(assets: string, temporary: string, upload: Upload): Promise<SoundFile> {
  const folder = join(assets, "sfx");
  const extension = extname(upload.fileName).toLowerCase();
  const demuxer = DEMUXERS[extension];
  if (!demuxer) return refuse("Use a wav, mp3, ogg, flac or m4a file");
  if (upload.bytes.length > SOUND_LIMIT_BYTES) refuse("The sound is larger than 10 MB");
  const { name } = upload;
  // The engine finds sounds by name alone, so either clash would change other videos.
  if ((SOUND_IDS as readonly string[]).includes(name)) throw new StudioError(`"${name}" is a built-in sound. Choose another name.`, 409);
  mkdirSync(folder, { recursive: true });
  if (readdirSync(folder).some((file) => extname(file) !== ".md" && parse(file).name.toLowerCase() === name)) {
    throw new StudioError(`A sound named "${name}" already exists. Choose another name.`, 409);
  }
  const samples = await withTemporary(temporary, upload.bytes, extension, (path) =>
    decode(path, demuxer, ["-vn", "-ac", "1", "-ar", String(SAMPLE_RATE), "-t", String(SOUND_LIMIT_SEC + 1), "-f", "f32le"]),
  );
  const seconds = samples.length / 4 / SAMPLE_RATE;
  if (seconds < 0.005) refuse("The sound is empty");
  if (seconds > SOUND_LIMIT_SEC) refuse(`Effects last up to ${SOUND_LIMIT_SEC}s. Music comes from the built-in beds.`);
  const file = `${name}${extension}`;
  writeFileSync(resolveInside(folder, file), upload.bytes, { flag: "wx" });
  const readme = join(folder, "README.md");
  const text = existsSync(readme) ? readFileSync(readme, "utf8") : "# Your own sounds\n\n| File | Source | License |\n| --- | --- | --- |\n";
  writeFileSync(readme, `${text.trimEnd()}\n| \`${file}\` | ${tableCell(upload.source)} | ${tableCell(upload.license)} |\n`);
  return { id: name, file };
}
