import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { messageOf, StudioError } from "./errors";
import type { RenderEvent, RenderOutcome } from "./job-protocol";
import type { OutputFile, RenderStatus, RenderTask } from "./types";

/** One render in its own process. */
export interface RenderRunner {
  render(videoId: string, fps: number, onEvent: (event: RenderEvent) => void): Promise<RenderOutcome>;
  cancel(): void;
  dispose(): void;
}

const INTERRUPTED = "Interrupted: the Studio server restarted. Render again.";
const HISTORY = 30;
const EMIT_EVERY_MS = 250;
/** Below these the frame rate is still noise. */
const MIN_ELAPSED_MS = 3000;
const MIN_PROGRESS = 0.01;

const savedTasks = z.array(
  z.object({
    id: z.string(),
    videoId: z.string(),
    draft: z.boolean(),
    status: z.enum(["queued", "preparing", "rendering", "done", "failed", "canceled"]),
    progress: z.number(),
    outputs: z.array(z.object({ name: z.string(), run: z.string(), url: z.string(), bytes: z.number(), updatedAt: z.number() })),
    problems: z.array(z.string()).nullable(),
    rightsReview: z.boolean(),
    error: z.string().nullable(),
    createdAt: z.number(),
    finishedAt: z.number().nullable(),
  }),
);

/** Unfinished tasks died with the previous server, so they return as failed. */
function restore(file: string): RenderTask[] {
  try {
    return savedTasks.parse(JSON.parse(readFileSync(file, "utf8"))).map((task) => {
      const interrupted = task.finishedAt === null;
      return {
        ...task,
        step: null,
        remainingMs: null,
        ...(interrupted ? { status: "failed" as const, error: INTERRUPTED, finishedAt: Date.now() } : {}),
      };
    });
  } catch {
    return [];
  }
}

/** Remaining time at the average speed since the first frame. */
export function estimateRemainingMs(startedAt: number, progress: number, now: number): number | null {
  const elapsed = now - startedAt;
  if (elapsed < MIN_ELAPSED_MS || progress < MIN_PROGRESS) return null;
  return Math.max(0, Math.round((elapsed / progress) * (1 - progress)));
}

/** Serial queue: one render at a time keeps the computer usable. */
export class RenderQueue {
  readonly #tasks: RenderTask[];
  readonly #listeners = new Set<(tasks: readonly RenderTask[]) => void>();
  readonly #file: string;
  readonly #createRunner: () => RenderRunner;
  readonly #outputsOf: (videoId: string, run: string) => OutputFile[];
  #active: { task: RenderTask; runner: RenderRunner; canceled: boolean } | null = null;
  #emittedAt = 0;

  constructor(options: { file: string; createRunner: () => RenderRunner; outputsOf: (videoId: string, run: string) => OutputFile[] }) {
    this.#file = options.file;
    this.#createRunner = options.createRunner;
    this.#outputsOf = options.outputsOf;
    this.#tasks = restore(options.file);
  }

  list(): readonly RenderTask[] {
    return this.#tasks;
  }

  isBusy(videoId: string): boolean {
    return this.#tasks.some((task) => task.videoId === videoId && task.finishedAt === null);
  }

  subscribe(listener: (tasks: readonly RenderTask[]) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  enqueue(videoId: string, draft: boolean): RenderTask {
    if (this.isBusy(videoId)) throw new StudioError(`"${videoId}" is already in the queue`, 409);
    const task: RenderTask = {
      id: randomUUID(),
      videoId,
      draft,
      status: "queued",
      progress: 0,
      step: "Waiting for its turn",
      remainingMs: null,
      outputs: [],
      problems: null,
      rightsReview: false,
      error: null,
      createdAt: Date.now(),
      finishedAt: null,
    };
    this.#tasks.unshift(task);
    // Only finished tasks leave the history; a queued one must still run.
    for (let index = this.#tasks.length - 1; this.#tasks.length > HISTORY && index >= 0; index -= 1) {
      if (this.#tasks[index]?.finishedAt !== null) this.#tasks.splice(index, 1);
    }
    this.#emit(true);
    void this.#drain();
    return task;
  }

  cancel(id: string): boolean {
    const task = this.#tasks.find((candidate) => candidate.id === id);
    if (!task || task.finishedAt !== null) return false;
    if (this.#active?.task === task) {
      this.#active.canceled = true;
      task.step = "Canceling";
      this.#active.runner.cancel();
      this.#emit(true);
    } else {
      this.#finish(task, "canceled");
    }
    return true;
  }

  clearFinished(): void {
    this.#tasks.splice(0, this.#tasks.length, ...this.#tasks.filter((task) => task.finishedAt === null));
    this.#emit(true);
  }

  /** Lets the running child close its browser when the server stops. */
  dispose(): void {
    this.#active?.runner.dispose();
  }

  async #drain(): Promise<void> {
    if (this.#active) return;
    for (let task = this.#next(); task; task = this.#next()) await this.#run(task);
  }

  #next(): RenderTask | undefined {
    return this.#tasks.findLast((task) => task.status === "queued");
  }

  async #run(task: RenderTask): Promise<void> {
    const runner = this.#createRunner();
    const active = { task, runner, canceled: false };
    this.#active = active;
    task.status = "preparing";
    task.step = "Starting";
    this.#emit(true);
    let pictureStartedAt: number | null = null;
    try {
      const outcome = await runner.render(task.videoId, task.draft ? 30 : 60, ({ step, progress }) => {
        if (active.canceled) return;
        const started = progress !== undefined && task.status !== "rendering";
        task.step = step;
        if (progress !== undefined) {
          task.status = "rendering";
          task.progress = progress;
          if (progress > 0) pictureStartedAt ??= Date.now();
          task.remainingMs = pictureStartedAt === null ? null : estimateRemainingMs(pictureStartedAt, progress, Date.now());
        }
        this.#emit(started);
      });
      task.problems = outcome.problems;
      task.rightsReview = outcome.rightsReview;
      task.outputs = this.#outputsOf(task.videoId, outcome.run);
      task.progress = 1;
      this.#finish(task, "done");
    } catch (error) {
      if (!active.canceled) task.error = messageOf(error);
      this.#finish(task, active.canceled ? "canceled" : "failed");
    } finally {
      runner.dispose();
      this.#active = null;
    }
  }

  #finish(task: RenderTask, status: RenderStatus): void {
    task.status = status;
    task.step = null;
    task.remainingMs = null;
    task.finishedAt = Date.now();
    this.#emit(true);
  }

  /** Progress is throttled; status changes go out at once and are saved. */
  #emit(statusChanged: boolean): void {
    const now = Date.now();
    if (!statusChanged && now - this.#emittedAt < EMIT_EVERY_MS) return;
    this.#emittedAt = now;
    for (const listener of this.#listeners) listener(this.#tasks);
    if (!statusChanged) return;
    mkdirSync(dirname(this.#file), { recursive: true });
    writeFileSync(this.#file, JSON.stringify(this.#tasks));
  }
}
