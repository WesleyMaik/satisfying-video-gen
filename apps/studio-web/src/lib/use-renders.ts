import { useEffect, useState } from "react";
import type { RenderTask } from "./api";

export type RenderFeed = {
  readonly tasks: RenderTask[];
  /** False while the studio server is unreachable (for example during a dev restart). */
  readonly connected: boolean;
};

const RETRY_MS = 2000;
/** The server pings every 5 s; a stream silent for longer than this is dead. */
const SILENCE_MS = 12_000;

let shared: EventSource | null = null;
let latest: RenderFeed = { tasks: [], connected: true };
const listeners = new Set<(feed: RenderFeed) => void>();

const publish = (next: RenderFeed) => {
  latest = next;
  for (const listener of listeners) listener(latest);
};

/**
 * When the dev server restarts, the Vite proxy may keep the browser"s stream open with nothing
 * behind it (no error event), or answer an error that makes EventSource give up for good. A
 * stream that stops pinging or closes is replaced until the server is back.
 */
const connect = () => {
  if (shared) return;
  const source = new EventSource("/api/renders/events");
  shared = source;
  let lastMessageAt = Date.now();
  const reconnect = () => {
    clearInterval(watchdog);
    source.close();
    shared = null;
    if (latest.connected) publish({ ...latest, connected: false });
    setTimeout(connect, RETRY_MS);
  };
  const watchdog = setInterval(() => {
    if (Date.now() - lastMessageAt > SILENCE_MS) reconnect();
  }, 2000);
  source.addEventListener("ping", () => {
    lastMessageAt = Date.now();
  });
  source.addEventListener("tasks", (event) => {
    lastMessageAt = Date.now();
    publish({
      tasks: JSON.parse((event as MessageEvent<string>).data) as RenderTask[],
      connected: true,
    });
  });
  source.addEventListener("error", () => {
    if (source.readyState === EventSource.CLOSED) reconnect();
    else if (latest.connected) publish({ ...latest, connected: false });
  });
};

/** Live render queue from the server (one shared EventSource for the whole app). */
export const useRenderFeed = (): RenderFeed => {
  const [feed, setFeed] = useState(latest);
  useEffect(() => {
    connect();
    listeners.add(setFeed);
    return () => {
      listeners.delete(setFeed);
    };
  }, []);
  return feed;
};

export const useRenders = (): RenderTask[] => useRenderFeed().tasks;

export const isActive = (task: RenderTask) =>
  task.status === "queued" || task.status === "preparing" || task.status === "rendering";
