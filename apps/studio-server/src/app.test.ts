import type { SongAnalysis } from "@sve/audio";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "./app";
import { RenderQueue } from "./render-queue";
import { StudioStore } from "./store";
import { createWorkspace, validSpec } from "./testing";

const HOST = "127.0.0.1:5274";
let workspace: ReturnType<typeof createWorkspace>;
let app: ReturnType<typeof createApp>;
let audioRuns = 0;
const heard: string[] = [];

before(() => {
  workspace = createWorkspace();
  const { paths } = workspace;
  const store = new StudioStore(paths, async (items) => items.map(() => ({ reason: null, report: { seed: "s", score: 1, videoSec: 40, winner: null, stats: {} } })));
  const queue = new RenderQueue({
    file: join(paths.out, "queue.json"),
    createRunner: () => ({ render: async () => ({ run: "2026-01-05_09-07", problems: [], rightsReview: false }), cancel: () => undefined, dispose: () => undefined }),
    outputsOf: (id, run) => store.outputs(id, [run]),
  });
  const writeAudio = async (_spec: unknown, _skin: unknown, output: string): Promise<void> => {
    audioRuns += 1;
    mkdirSync(join(paths.out, ".studio/audio"), { recursive: true });
    writeFileSync(output, "0123456789");
  };
  const listen = async (file: string): Promise<SongAnalysis> => {
    heard.push(file);
    return { durationSec: 10, bpm: 120, root: 57, beats: [], onsets: [], suggestedSec: 0 };
  };
  app = createApp({ paths, store, queue, writeAudio, listen, engineStamp: () => "1", allowedHosts: [HOST] });
});
after(() => workspace.dispose());

const call = (path: string, init: RequestInit = {}) => app.request(`http://${HOST}${path}`, { ...init, headers: { host: HOST, ...init.headers } });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  call(path, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
const form = (fields: Record<string, string>, fileName = "a.svg"): FormData => {
  const data = new FormData();
  data.set("file", new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'], fileName));
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};

test("requests from other sites and rebound hosts are refused", async () => {
  assert.equal((await call("/api/library", { headers: { host: "evil.example" } })).status, 403);
  assert.equal((await post("/api/videos", { spec: validSpec("x") }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/api/videos", { spec: validSpec("x") }, { origin: `http://${HOST}` })).status, 201);
});

test("uploads need only a file and a safe name", async () => {
  const send = (skin: string, fields: Record<string, string>) => call(`/api/skins/${skin}/images`, { method: "POST", body: form(fields) });
  assert.equal((await send("duel", { name: "../../hero" })).status, 400);
  assert.equal((await send("..%2F..", { name: "hero" })).status, 400);
  assert.equal((await send("duel", {})).status, 400);
  assert.equal((await send("duel", { name: "hero" })).status, 201);
  assert.ok(existsSync(join(workspace.paths.assets, "uploads/characters/duel/hero.svg")));
});

test("a song is analyzed once, and only by a name in the library", async () => {
  mkdirSync(join(workspace.paths.assets, "uploads", "music"), { recursive: true });
  writeFileSync(join(workspace.paths.assets, "uploads", "music", "Tune 1.mp3"), "x");
  assert.equal((await call("/api/songs/Tune%201/analysis")).status, 200);
  assert.equal((await call("/api/songs/Tune%201/analysis")).status, 200);
  assert.deepEqual(heard, [join(workspace.paths.assets, "uploads", "music", "Tune 1.mp3")]);
  assert.equal((await call("/api/songs/..%2F..%2Fsecret/analysis")).status, 404);
});

test("an upload over the limit is refused", async () => {
  const data = form({ name: "big" });
  data.set("file", new File([new Uint8Array(6 * 1024 * 1024)], "big.png"));
  assert.equal((await call("/api/skins/duel/images", { method: "POST", body: data })).status, 413);
});

test("only finished renders are served, never other files", async () => {
  const run = join(workspace.paths.videos, "2026-01-05_09-07");
  mkdirSync(run);
  writeFileSync(join(run, "x.mp4"), "video");
  assert.equal((await call("/files/videos/2026-01-05_09-07/x.mp4")).status, 200);
  for (const path of ["/files/videos/2026-01-05_09-07/queue.json", "/files/videos/..%2F..%2Fskins/duel.txt", "/files/videos/2026-01-05_09-07/..%2F..%2Fx.mp4", "/files/videos/%2e%2e/skins/duel.json", "/files/audio/..%2F..%2Fx.mp4"]) {
    assert.equal((await call(path)).status, 404, path);
  }
});

test("a soundtrack is written once until something audible changes, and can be seeked", async () => {
  const request = { spec: validSpec("x"), skin: {} };
  const { url } = (await (await post("/api/audio", request)).json()) as { url: string };
  await post("/api/audio", { ...request, spec: { ...request.spec, copy: { title: "Other" } } });
  assert.equal(audioRuns, 1);
  await post("/api/audio", { ...request, spec: { ...request.spec, seed: "other" } });
  assert.equal(audioRuns, 2);
  const part = await call(url, { headers: { range: "bytes=2-4" } });
  assert.deepEqual([part.status, await part.text(), part.headers.get("content-range")], [206, "234", "bytes 2-4/10"]);
});
