import type { SongAnalysis } from "@sve/audio";
import { execFile, fork, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { StudioError } from "./errors";
import type { CheckOutcome, JobMessage, JobReply, JobRequest, RenderEvent, RenderOutcome } from "./job-protocol";

const ENTRY = fileURLToPath(new URL("./engine-job.ts", import.meta.url));
const TSX = import.meta.resolve("tsx");
/** Time a job gets to close its browser before it is ended from outside. */
const CANCEL_GRACE_MS = 10_000;

/**
 * One child process that runs jobs in order. It stays alive between jobs, so
 * a check takes milliseconds, and is replaced after a crash or an abort.
 */
export class EngineProcess {
  #child: ChildProcess | null = null;
  #last: Promise<unknown> = Promise.resolve();

  check(items: { spec: unknown; skin: unknown }[]): Promise<CheckOutcome[]> {
    return this.#enqueue({ type: "check", items }, { timeoutMs: 60_000 }) as Promise<CheckOutcome[]>;
  }

  async audio(spec: unknown, skin: unknown, output: string, signal?: AbortSignal): Promise<void> {
    await this.#enqueue({ type: "audio", spec, skin, output }, { timeoutMs: 120_000, signal });
  }

  listen(file: string): Promise<SongAnalysis> {
    return this.#enqueue({ type: "listen", file }, { timeoutMs: 120_000 }) as Promise<SongAnalysis>;
  }

  render(videoId: string, fps: number, onEvent: (event: RenderEvent) => void): Promise<RenderOutcome> {
    return this.#enqueue({ type: "render", videoId, fps }, { onEvent }) as Promise<RenderOutcome>;
  }

  /** Asks the running job to stop, and ends the process if it does not. */
  cancel(): void {
    const child = this.#child;
    if (!child) return;
    child.send({ type: "cancel" } satisfies JobMessage);
    const timer = setTimeout(() => this.#kill(child), CANCEL_GRACE_MS);
    child.once("exit", () => clearTimeout(timer));
  }

  dispose(): void {
    if (this.#child?.connected) this.#child.disconnect();
    this.#child = null;
  }

  #enqueue(request: JobRequest, options: { timeoutMs?: number; signal?: AbortSignal; onEvent?: (event: RenderEvent) => void }): Promise<unknown> {
    const job = this.#last.then(() => this.#run(request, options));
    this.#last = job.catch(() => undefined);
    return job;
  }

  #run(request: JobRequest, { timeoutMs, signal, onEvent }: { timeoutMs?: number; signal?: AbortSignal; onEvent?: (event: RenderEvent) => void }): Promise<unknown> {
    if (signal?.aborted) return Promise.reject(new StudioError("canceled", 400));
    const child = this.#spawn();
    return new Promise((resolve, reject) => {
      const settle = (finish: () => void): void => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
        child.off("message", onMessage);
        child.off("exit", onExit);
        finish();
      };
      const fail = (message: string): void => {
        settle(() => reject(new StudioError(message, 400)));
        this.#kill(child);
      };
      const abort = (): void => fail("canceled");
      const timer = timeoutMs ? setTimeout(() => fail("The simulation took too long. Check the parameters."), timeoutMs) : undefined;
      const onExit = (code: number | null): void => settle(() => reject(new Error(`The engine process ended (${code ?? "killed"})`)));
      const onMessage = (reply: JobReply): void => {
        if (reply.kind === "event") onEvent?.(reply.event);
        else if (reply.kind === "result") settle(() => resolve(reply.result));
        else settle(() => reject(new StudioError(reply.message, 400)));
      };
      signal?.addEventListener("abort", abort);
      child.on("message", onMessage);
      child.on("exit", onExit);
      child.send(request satisfies JobMessage);
    });
  }

  #spawn(): ChildProcess {
    if (this.#child?.connected) return this.#child;
    const child = fork(ENTRY, [], { execArgv: ["--import", TSX], stdio: ["ignore", "inherit", "inherit", "ipc"] });
    child.once("exit", () => {
      if (this.#child === child) this.#child = null;
    });
    this.#child = child;
    return child;
  }

  /** Ends the child and the browser it may have opened. */
  #kill(child: ChildProcess): void {
    if (this.#child === child) this.#child = null;
    if (process.platform === "win32" && child.pid) execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], () => undefined);
    else child.kill("SIGKILL");
  }
}
