import { Cancel01Icon, Film01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { cn } from "cn";
import { api, messageOf, type OutputFile, type RenderTask } from "../lib/api";
import { formatRemaining } from "../lib/format-remaining";
import { isActive, useRenderFeed } from "../lib/use-renders";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Progress } from "../ui/progress";
import { toast } from "../ui/toast";

const STATUS_LABEL: Record<RenderTask["status"], string> = {
  queued: "Queued",
  preparing: "Preparing",
  rendering: "Rendering",
  done: "Done",
  failed: "Failed",
  canceled: "Canceled",
};

const report = (title: string) => (error: unknown) => {
  toast.add({ title, description: messageOf(error), type: "error" });
};

/** Header button with the live render queue. */
export function RendersPopover() {
  const { tasks, connected } = useRenderFeed();
  const active = tasks.filter(isActive).length;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="relative" />}>
        <HugeiconsIcon icon={Film01Icon} strokeWidth={2} />
        Renders
        {active > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[0.65rem] font-bold text-primary-foreground">{active}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 gap-3 p-3">
        <div className="flex items-center justify-between">
          <span className="font-heading text-sm font-semibold">Render queue</span>
          {tasks.some((task) => !isActive(task)) && (
            <Button size="xs" variant="ghost" onClick={() => void api.clearRenders().catch(report("Clear failed"))}>
              Clear finished
            </Button>
          )}
        </div>
        {!connected && (
          <p className="rounded-lg bg-destructive/10 px-2.5 py-1.5 text-[0.7rem] text-destructive">Lost the studio server; reconnecting. A restart stops the render in progress.</p>
        )}
        {tasks.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No renders yet. Use Render in the editor.</p>
        ) : (
          <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto">
            {tasks.map((task) => (
              <RenderCard key={task.id} task={task} />
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function RenderCard({ task }: { task: RenderTask }) {
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border bg-surface-1 p-2.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {task.videoId}
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">{task.draft ? "quick, 30 fps" : "60 fps"}</span>
        </span>
        <span className={cn("text-[0.7rem] font-semibold", task.status === "done" && "text-success", task.status === "failed" && "text-destructive", isActive(task) && "text-primary")}>
          {STATUS_LABEL[task.status]}
          {task.status === "rendering" && ` ${Math.round(task.progress * 100)}%`}
        </span>
        {isActive(task) && (
          <Button size="icon-xs" variant="ghost" aria-label={`Cancel render of ${task.videoId}`} onClick={() => void api.cancelRender(task.id).catch(report("Cancel failed"))}>
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
          </Button>
        )}
      </div>
      {(task.status === "rendering" || task.status === "preparing") && <Progress aria-label="Render progress" value={task.status === "preparing" ? null : task.progress * 100} />}
      {isActive(task) && (
        <p className="flex justify-between gap-2 text-[0.7rem] text-muted-foreground tabular-nums" aria-live="polite">
          <span className="min-w-0 truncate">{task.step}</span>
          {task.status === "rendering" && <span className="shrink-0">{formatRemaining(task.remainingMs)}</span>}
        </p>
      )}
      {task.problems && (
        <div className="text-[0.7rem]">
          <span className={cn("font-semibold", task.problems.length === 0 ? "text-success" : "text-destructive")}>{task.problems.length === 0 ? "QA PASS" : "QA FAIL"}</span>
          <ul className="text-destructive">
            {task.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      {task.rightsReview && <p className="text-[0.7rem] text-warning">Rights review needed: check the characters before posting.</p>}
      {task.outputs.length > 0 && <OutputList files={task.outputs} />}
      {task.error && <p className="line-clamp-4 font-mono text-[0.7rem] text-destructive">{task.error}</p>}
    </li>
  );
}

const sizeOf = (bytes: number): string => (bytes < 100_000 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Links to finished files. */
export function OutputList({ files }: { files: readonly OutputFile[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {files.map((file) => (
        <li key={file.url}>
          <a href={file.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-surface-3">
            <span className="min-w-0 truncate font-mono" title={`out/videos/${file.run}/${file.name}`}>
              {file.name} <span className="text-muted-foreground">{file.run.replace("_", " ")}</span>
            </span>
            <span className="shrink-0 text-muted-foreground">{sizeOf(file.bytes)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
