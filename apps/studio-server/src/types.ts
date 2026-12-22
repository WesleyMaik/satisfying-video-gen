import type { SeedReport } from "@sve/formats";
import type { SpriteSpec } from "@sve/skins";

/** A file the Studio offers for download. */
export interface OutputFile {
  name: string;
  /** Folder of the render run in `out/videos`, named by its local time. */
  run: string;
  url: string;
  bytes: number;
  updatedAt: number;
}

/**
 * `template`: as the project ships it. `edited`: a template with changes of
 * the owner, in `library/`. `own`: made by the owner.
 */
export type VideoSource = "template" | "edited" | "own";

/** One video: its spec file, its unfinished draft, or both. */
export interface VideoEntry {
  id: string;
  /** Raw JSON as written, so opening a file never rewrites it. Null when unreadable. */
  spec: unknown;
  /** Skin edits held back with a draft; null when the skin file is current. */
  skin: unknown;
  source: VideoSource;
  /** Hash of the spec file in use; null while only a draft exists. */
  revision: string | null;
  /** Why the latest edit is only a draft; null when it is saved. */
  draftReason: string | null;
  /** Why the file cannot be opened. */
  error: string | null;
  outputs: OutputFile[];
  updatedAt: number;
}

export interface SkinEntry {
  id: string;
  skin: unknown;
  revision: string;
  error: string | null;
  /** Saved videos that use this skin. */
  usedBy: string[];
}

/** A user sound in `assets/uploads/sfx`. */
export interface SoundFile {
  id: string;
  file: string;
}

/** An accepted character image, ready to use in a faction. */
export interface UploadedImage {
  sprite: Extract<SpriteSpec, { kind: "image" }>;
  width: number;
  height: number;
}

/** A song in `assets/uploads/music`. */
export type SongFile = SoundFile;

export interface LibraryData {
  videos: VideoEntry[];
  skins: SkinEntry[];
  sounds: SoundFile[];
  songs: SongFile[];
  /** Emoji and flag names available as sprites. */
  sprites: { emoji: string[]; flags: string[] };
  /** Changes when engine code changes; keys cached thumbnails. */
  engineStamp: string;
}

export interface SaveRequest {
  spec: unknown;
  /** Present when the skin differs from its file or is new. */
  skin?: unknown;
  revision: string | null;
  skinRevision: string | null;
  /** The user agreed to change a skin other videos use. */
  confirmShared?: boolean;
}

export interface SaveResult {
  /** False when the video was kept as a draft. */
  published: boolean;
  reason: string | null;
  revision: string | null;
  skinRevision: string | null;
  report: SeedReport;
}

export type RenderStatus = "queued" | "preparing" | "rendering" | "done" | "failed" | "canceled";

export interface RenderTask {
  id: string;
  videoId: string;
  /** 30 fps instead of 60. */
  draft: boolean;
  status: RenderStatus;
  /** From 0 to 1 while the picture renders. */
  progress: number;
  /** What is happening now; null once finished. */
  step: string | null;
  remainingMs: number | null;
  outputs: OutputFile[];
  /** Delivery check; empty problems means the file can be posted. */
  problems: string[] | null;
  rightsReview: boolean;
  error: string | null;
  createdAt: number;
  finishedAt: number | null;
}
