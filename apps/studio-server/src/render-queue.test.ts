import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import type { RenderOutcome } from "./job-protocol";
import { estimateRemainingMs, RenderQueue, type RenderRunner } from "./render-queue";
import { createWorkspace } from "./testing";

let workspace: ReturnType<typeof createWorkspace>;
let file: string;
let started: { videoId: string; finish: (outcome: RenderOutcome) => void; fail: (error: Error) => void }[];
const outcome = { run: "2026-01-05_09-07", problems: [], rightsReview: false };
const settled = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

const createRunner = (): RenderRunner => {
  let fail: (error: Error) => void = () => undefined;
  return {
    render: (videoId) =>
      new Promise((finish, reject) => {
        fail = reject;
        started.push({ videoId, finish, fail: reject });
      }),
    cancel: () => fail(new Error("stopped")),
    dispose: () => undefined,
  };
};
const createQueue = (): RenderQueue => new RenderQueue({ file, createRunner, outputsOf: () => [] });

beforeEach(() => {
  workspace = createWorkspace();
  file = join(workspace.paths.out, ".studio/render-queue.json");
  started = [];
});
afterEach(() => workspace.dispose());

test("renders run one at a time, in order", async () => {
  const queue = createQueue();
  queue.enqueue("a", false);
  queue.enqueue("b", false);
  await settled();
  assert.deepEqual(started.map(({ videoId }) => videoId), ["a"]);
  assert.throws(() => queue.enqueue("a", false), /already in the queue/);
  started[0]?.finish(outcome);
  await settled();
  assert.deepEqual(started.map(({ videoId }) => videoId), ["a", "b"]);
  assert.deepEqual(queue.list().map(({ status }) => status), ["preparing", "done"]);
});

test("a canceled render is not a failure and the next one starts", async () => {
  const queue = createQueue();
  const first = queue.enqueue("a", false);
  const second = queue.enqueue("b", false);
  queue.enqueue("c", false);
  await settled();
  assert.ok(queue.cancel(second.id));
  assert.ok(queue.cancel(first.id));
  await settled();
  assert.deepEqual([first.status, first.error, second.status], ["canceled", null, "canceled"]);
  assert.equal(started.at(-1)?.videoId, "c");
  assert.ok(!queue.cancel(first.id));
});

test("a restart reports the render it interrupted", async () => {
  createQueue().enqueue("a", false);
  const [task] = createQueue().list();
  assert.equal(task?.status, "failed");
  assert.match(task?.error ?? "", /Interrupted/);
  writeFileSync(file, "broken");
  assert.deepEqual(createQueue().list(), []);
  assert.ok(readFileSync(file));
});

test("remaining time waits for a steady speed", () => {
  assert.equal(estimateRemainingMs(0, 0.5, 1000), null);
  assert.equal(estimateRemainingMs(0, 0.25, 10_000), 30_000);
});
