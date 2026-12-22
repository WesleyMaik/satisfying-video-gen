import type { SeedReport } from "@sve/formats";

export type JobRequest =
  | { type: "check"; items: { spec: unknown; skin: unknown }[] }
  | { type: "audio"; spec: unknown; skin: unknown; output: string }
  | { type: "listen"; file: string }
  | { type: "render"; videoId: string; fps: number };

export type JobMessage = JobRequest | { type: "cancel" };

export interface CheckOutcome {
  /** Why the video cannot be rendered; null when it can. Length is only a warning, shown by the editor. */
  reason: string | null;
  report: SeedReport;
}

export interface RenderEvent {
  step: string;
  /** Absent before the picture starts. */
  progress?: number;
}

export interface RenderOutcome {
  /** Folder in `out/videos` with the files. */
  run: string;
  problems: string[];
  rightsReview: boolean;
}

export type JobReply =
  | { kind: "event"; event: RenderEvent }
  | { kind: "result"; result: unknown }
  | { kind: "error"; message: string };
