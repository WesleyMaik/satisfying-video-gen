import type { SeedReport } from "@sve/formats";
import { videoSpecSchema } from "@sve/formats";
import { parseSkin } from "@sve/skins";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, parse } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { messageOf, StudioError } from "./errors";
import { resolveInside, statOrNull } from "./files";
import { formatJson } from "./format-json";
import type { CheckOutcome } from "./job-protocol";
import type { LibraryData, OutputFile, SaveRequest, SaveResult, SkinEntry, SongFile, SoundFile, VideoEntry, VideoSource } from "./types";

export interface StudioPaths {
  /** Videos and skins of the owner; the only ones the Studio writes. */
  specs: string;
  skins: string;
  /** The ones the project ships, replaced by a file of the owner with the same name. */
  templateSpecs: string;
  templateSkins: string;
  assets: string;
  out: string;
  /** One folder per render run. */
  videos: string;
}

/** Simulates specs with their skins and says whether they can be rendered. */
export type Check = (items: { spec: unknown; skin: unknown }[]) => Promise<CheckOutcome[]>;

export const idSchema = z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase letters, numbers and single dashes");

const draftSchema = z.object({ spec: z.unknown(), skin: z.unknown().optional(), reason: z.string() });
type Draft = z.infer<typeof draftSchema>;

const RUN_FOLDER = /^[0-9_-]+$/;
const AUDIO_FILE = /\.(wav|mp3|ogg|flac|m4a)$/i;

const revisionOf = (text: string): string => createHash("sha1").update(text).digest("hex");
const readText = (path: string): string | null => (existsSync(path) ? readFileSync(path, "utf8") : null);
const namesIn = (folder: string, pattern: RegExp): string[] =>
  existsSync(folder) ? readdirSync(folder).filter((file) => pattern.test(file)).sort() : [];

const idsIn = (...folders: string[]): string[] => [...new Set(folders.flatMap((folder) => namesIn(folder, /\.json$/).map((file) => parse(file).name)))].sort();

function writeAtomic(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
}

/**
 * The files the CLI and agents use, plus drafts in `out/.studio`. Templates are
 * read and never written: editing one saves a copy for the owner, out of git.
 */
export class StudioStore {
  readonly #paths: StudioPaths;
  readonly #check: Check;
  /** Writes run one at a time, so a revision check stays true until its write. */
  #writing: Promise<unknown> = Promise.resolve();

  constructor(paths: StudioPaths, check: Check) {
    this.#paths = paths;
    this.#check = check;
  }

  library(engineStamp: string): LibraryData {
    const { specs, templateSpecs, skins, templateSkins, assets } = this.#paths;
    const stem = (file: string): string => parse(file).name;
    const own = (video: VideoEntry): number => (video.source === "template" ? 0 : 1);
    return {
      videos: idsIn(specs, templateSpecs, this.#draftsDir).map((id) => this.video(id)).sort((a, b) => own(b) - own(a) || b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)),
      skins: idsIn(skins, templateSkins).map((id) => this.#skin(id)),
      sounds: this.sounds(),
      songs: this.songs(),
      sprites: { emoji: namesIn(join(assets, "emoji"), /\.svg$/).map(stem), flags: namesIn(join(assets, "flags"), /\.svg$/).map(stem) },
      engineStamp,
    };
  }

  sounds(): SoundFile[] {
    return namesIn(join(this.#paths.assets, "uploads", "sfx"), AUDIO_FILE).map((file) => ({ id: parse(file).name, file }));
  }

  songs(): SongFile[] {
    return namesIn(join(this.#paths.assets, "uploads", "music"), AUDIO_FILE).map((file) => ({ id: parse(file).name, file }));
  }

  video(id: string): VideoEntry {
    const path = this.#specInUse(id);
    const text = readText(path);
    const draft = this.#draft(id);
    if (text === null && !draft) throw new StudioError(`Unknown video "${id}"`, 404);
    const base = {
      id,
      source: this.#source(id),
      skin: draft?.skin ?? null,
      revision: text === null ? null : revisionOf(text),
      draftReason: draft?.reason ?? null,
      outputs: this.outputs(id),
      updatedAt: Math.round(Math.max(statOrNull(path)?.mtimeMs ?? 0, statOrNull(this.#draftPath(id))?.mtimeMs ?? 0)),
    };
    try {
      const spec: unknown = draft ? draft.spec : JSON.parse(text ?? "");
      const parsed = videoSpecSchema.safeParse(spec);
      const error = !parsed.success
        ? z.prettifyError(parsed.error)
        : parsed.data.id !== id
          ? `The file is ${id}.json but its id is "${parsed.data.id}"`
          : null;
      return { ...base, spec, error };
    } catch (error) {
      return { ...base, spec: null, error: messageOf(error) };
    }
  }

  /** Finished files of a video, newest run first. */
  outputs(id: string, runs: readonly string[] = namesIn(this.#paths.videos, RUN_FOLDER).reverse()): OutputFile[] {
    return runs.flatMap((run) =>
      ["mp4", "txt"].flatMap((extension) => {
        const name = `${id}.${extension}`;
        const info = statOrNull(join(this.#paths.videos, run, name));
        if (!info) return [];
        const updatedAt = Math.round(info.mtimeMs);
        return [{ name, run, url: `/files/videos/${run}/${name}?v=${updatedAt}`, bytes: info.size, updatedAt }];
      }),
    );
  }

  /** Creates a video; it starts as a draft when it cannot be rendered yet. */
  create(id: string, request: Pick<SaveRequest, "spec" | "skin">): Promise<SaveResult> {
    return this.#exclusive(() => {
      if (existsSync(this.#specInUse(id)) || existsSync(this.#draftPath(id))) throw new StudioError(`"${id}" already exists`, 409);
      return this.#save(id, { ...request, revision: null, skinRevision: null });
    });
  }

  save(id: string, request: SaveRequest): Promise<SaveResult> {
    return this.#exclusive(() => {
      this.video(id);
      return this.#save(id, request);
    });
  }

  /**
   * Removes the spec and its draft; skins and finished renders stay. An edited
   * template returns to how it was, with its look if no other video uses it.
   */
  delete(id: string): Promise<void> {
    return this.#exclusive(async () => {
      const { source } = this.video(id);
      if (source === "template") throw new StudioError(`"${id}" is a template of the project and cannot be deleted`, 409);
      const look = source === "edited" ? this.#editedLook(id) : null;
      if (look) rmSync(look, { force: true });
      rmSync(this.#specPath(id), { force: true });
      rmSync(this.#draftPath(id), { force: true });
    });
  }

  /** Returns to the saved file. */
  discardDraft(id: string): Promise<void> {
    return this.#exclusive(async () => {
      if (!existsSync(this.#specInUse(id))) throw new StudioError(`"${id}" has no saved version to return to`, 409);
      rmSync(this.#draftPath(id), { force: true });
    });
  }

  async #save(id: string, request: SaveRequest): Promise<SaveResult> {
    const spec = this.#parseSpec(id, request.spec);
    const specPath = this.#specPath(id);
    const skinPath = this.#skinPath(spec.skin);
    const specText = readText(this.#specInUse(id));
    const skinText = readText(this.#skinInUse(spec.skin));
    const conflict = (path: string): StudioError =>
      new StudioError(`${basename(path)} changed on disk since it was opened. Reload to see the new version.`, 409, "conflict");
    if (specText !== null && revisionOf(specText) !== request.revision) throw conflict(specPath);

    const currentSkin: unknown = skinText === null ? undefined : JSON.parse(skinText);
    const skin = request.skin ?? currentSkin;
    if (skin === undefined) throw new StudioError(`Unknown skin "${spec.skin}"`, 400);
    if (parseSkin(skin, `${spec.skin}.json`).id !== spec.skin) throw new StudioError(`The skin id must be "${spec.skin}"`, 400);
    const skinChanged = !isDeepStrictEqual(skin, currentSkin);
    if (skinChanged && skinText !== null && revisionOf(skinText) !== request.skinRevision) throw conflict(skinPath);
    if (skinChanged) await this.#guardShared(id, spec.skin, skin, request.confirmShared === true);

    const [outcome] = await this.#check([{ spec: request.spec, skin }]);
    if (!outcome) throw new Error("The engine returned no report");
    const { reason, report } = outcome;
    if (reason !== null) {
      const draft: Draft = { spec: request.spec, reason, ...(skinChanged ? { skin } : {}) };
      writeAtomic(this.#draftPath(id), formatJson(draft));
      return this.#result(false, reason, report, specText, skinText);
    }
    // The skin goes first: a spec must never name a skin that is not there.
    const nextSkin = skinChanged ? formatJson(skin) : skinText;
    if (skinChanged && nextSkin !== null) writeAtomic(skinPath, nextSkin);
    const unchanged = specText !== null && isDeepStrictEqual(JSON.parse(specText), request.spec);
    const nextSpec = unchanged ? specText : formatJson(request.spec);
    if (!unchanged) writeAtomic(specPath, nextSpec);
    rmSync(this.#draftPath(id), { force: true });
    return this.#result(true, null, report, nextSpec, nextSkin);
  }

  #result(published: boolean, reason: string | null, report: SeedReport, spec: string | null, skin: string | null): SaveResult {
    return { published, reason, report, revision: spec === null ? null : revisionOf(spec), skinRevision: skin === null ? null : revisionOf(skin) };
  }

  #parseSpec(id: string, value: unknown) {
    const parsed = videoSpecSchema.safeParse(value);
    if (!parsed.success) throw new StudioError(z.prettifyError(parsed.error), 400);
    if (parsed.data.id !== id) throw new StudioError(`The spec id must be "${id}"`, 400);
    idSchema.parse(parsed.data.skin);
    return parsed.data;
  }

  /** A shared skin changes only on request, and never breaks another video. */
  async #guardShared(id: string, skinId: string, skin: unknown, confirmed: boolean): Promise<void> {
    const others = this.#savedUsing(skinId).filter((other) => other.id !== id);
    if (others.length === 0) return;
    const names = (list: { id: string }[]): string => list.map((other) => other.id).join(", ");
    if (!confirmed) throw new StudioError(`"${skinId}" is also used by ${names(others)}`, 409, "shared");
    const outcomes = await this.#check(others.map(({ spec }) => ({ spec, skin })));
    const broken = others.filter((_, index) => outcomes[index]?.reason !== null);
    if (broken.length > 0) throw new StudioError(`This change would break ${names(broken)}. Save it as a new skin.`, 409, "shared");
  }

  #savedUsing(skinId: string): { id: string; spec: unknown }[] {
    return idsIn(this.#paths.specs, this.#paths.templateSpecs).flatMap((id) => {
      try {
        const spec: unknown = JSON.parse(readFileSync(this.#specInUse(id), "utf8"));
        const parsed = videoSpecSchema.safeParse(spec);
        return parsed.success && parsed.data.skin === skinId ? [{ id: parsed.data.id, spec }] : [];
      } catch {
        return [];
      }
    });
  }

  #source(id: string): VideoSource {
    if (!existsSync(this.#templateSpecPath(id))) return "own";
    return existsSync(this.#specPath(id)) || this.#editedLook(id) ? "edited" : "template";
  }

  /** The owner's version of a template skin that only this video uses. */
  #editedLook(id: string): string | null {
    for (const skinId of idsIn(this.#paths.skins)) {
      if (!existsSync(this.#templateSkinPath(skinId))) continue;
      const users = this.#savedUsing(skinId);
      if (users.length === 1 && users[0]?.id === id) return this.#skinPath(skinId);
    }
    return null;
  }

  #skin(id: string): SkinEntry {
    const text = readFileSync(this.#skinInUse(id), "utf8");
    const base = { id, revision: revisionOf(text), usedBy: this.#savedUsing(id).map((video) => video.id) };
    try {
      const skin: unknown = JSON.parse(text);
      parseSkin(skin, `${id}.json`);
      return { ...base, skin, error: null };
    } catch (error) {
      return { ...base, skin: null, error: messageOf(error) };
    }
  }

  #draft(id: string): Draft | null {
    const text = readText(this.#draftPath(id));
    if (text === null) return null;
    try {
      return draftSchema.parse(JSON.parse(text));
    } catch {
      // A damaged draft must not hide the saved file.
      return null;
    }
  }

  get #draftsDir(): string {
    return join(this.#paths.out, ".studio", "drafts");
  }
  #draftPath(id: string): string {
    return resolveInside(this.#draftsDir, `${id}.json`);
  }
  #specPath(id: string): string {
    return resolveInside(this.#paths.specs, `${id}.json`);
  }
  #templateSpecPath(id: string): string {
    return resolveInside(this.#paths.templateSpecs, `${id}.json`);
  }
  #specInUse(id: string): string {
    const own = this.#specPath(id);
    const template = this.#templateSpecPath(id);
    return !existsSync(own) && existsSync(template) ? template : own;
  }
  #skinPath(id: string): string {
    return resolveInside(this.#paths.skins, `${id}.json`);
  }
  #templateSkinPath(id: string): string {
    return resolveInside(this.#paths.templateSkins, `${id}.json`);
  }
  #skinInUse(id: string): string {
    const own = this.#skinPath(id);
    const template = this.#templateSkinPath(id);
    return !existsSync(own) && existsSync(template) ? template : own;
  }

  #exclusive<T>(job: () => Promise<T>): Promise<T> {
    const result = this.#writing.then(job);
    this.#writing = result.catch(() => undefined);
    return result;
  }
}
