import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { StudioError } from "./errors";
import { StudioStore, type Check } from "./store";
import { createWorkspace, validSkin, validSpec } from "./testing";

let workspace: ReturnType<typeof createWorkspace>;
/** Specs whose seed is listed here behave as videos without an ending. */
let endless: Set<string>;
let store: StudioStore;

const check: Check = async (items) =>
  items.map(({ spec }) => {
    const { seed } = spec as { seed: string };
    return { reason: endless.has(seed) ? "no ending" : null, report: { seed, score: 1, videoSec: 40, winner: null, stats: {} } };
  });
const specFile = (id: string): string => join(workspace.paths.specs, `${id}.json`);
const skinFile = (id: string): string => join(workspace.paths.skins, `${id}.json`);
const revisions = (id: string, skin = "duel") => {
  const { videos, skins } = store.library("");
  return { revision: videos.find((video) => video.id === id)?.revision ?? null, skinRevision: skins.find((entry) => entry.id === skin)?.revision ?? null };
};
const refused = (code: string | undefined, pattern: RegExp) => (error: unknown) => {
  assert.ok(error instanceof StudioError);
  assert.equal(error.code, code);
  assert.match(error.message, pattern);
  return true;
};

beforeEach(() => {
  workspace = createWorkspace();
  endless = new Set();
  store = new StudioStore(workspace.paths, check);
});
afterEach(() => workspace.dispose());

test("reading a hand-written spec leaves its bytes alone", async () => {
  const text = '{ "id":"a",   "format":"territory","skin":"duel","seed":"x" }';
  writeFileSync(specFile("a"), text);
  const [video] = store.library("").videos;
  assert.equal(video?.error, null);
  // Saving without a change must not reformat it either.
  await store.save("a", { spec: video?.spec, ...revisions("a") });
  assert.equal(readFileSync(specFile("a"), "utf8"), text);
});

test("a video without an ending stays a draft and the published file is kept", async () => {
  await store.create("a", { spec: validSpec("a") });
  const before = readFileSync(specFile("a"), "utf8");
  endless.add("bad");
  const saved = await store.save("a", { spec: { ...validSpec("a"), seed: "bad" }, ...revisions("a") });
  assert.deepEqual([saved.published, saved.reason], [false, "no ending"]);
  assert.equal(readFileSync(specFile("a"), "utf8"), before);
  assert.equal(store.video("a").draftReason, "no ending");
  assert.equal((store.video("a").spec as { seed: string }).seed, "bad");

  const fixed = await store.save("a", { spec: { ...validSpec("a"), seed: "good" }, ...revisions("a") });
  assert.ok(fixed.published);
  assert.equal(store.video("a").draftReason, null);
});

test("discarding a draft returns to the published file, never to nothing", async () => {
  endless.add("bad");
  await store.create("a", { spec: { ...validSpec("a"), seed: "bad" } });
  assert.ok(!existsSync(specFile("a")));
  await assert.rejects(store.discardDraft("a"), refused(undefined, /no published version/));
});

test("a file edited by someone else is not overwritten", async () => {
  await store.create("a", { spec: validSpec("a") });
  const opened = revisions("a");
  writeFileSync(specFile("a"), JSON.stringify({ ...validSpec("a"), seed: "by-an-agent" }));
  await assert.rejects(store.save("a", { spec: { ...validSpec("a"), seed: "mine" }, ...opened }), refused("conflict", /changed on disk/));
  assert.match(readFileSync(specFile("a"), "utf8"), /by-an-agent/);
});

test("a shared skin needs consent and cannot break the other videos", async () => {
  await store.create("a", { spec: validSpec("a") });
  await store.create("b", { spec: { ...validSpec("b"), seed: "b-seed" } });
  const skin = { ...validSkin("duel"), name: "New name" };
  const request = { spec: validSpec("a"), skin, ...revisions("a") };
  await assert.rejects(store.save("a", request), refused("shared", /also used by b/));
  endless.add("b-seed");
  await assert.rejects(store.save("a", { ...request, confirmShared: true }), refused("shared", /would break b/));
  endless.clear();
  assert.ok((await store.save("a", { ...request, confirmShared: true })).published);
  assert.match(readFileSync(skinFile("duel"), "utf8"), /New name/);
});

test("a new skin is written with the video that uses it", async () => {
  await store.create("a", { spec: validSpec("a") });
  const saved = await store.save("a", { spec: validSpec("a", "duel-2"), skin: validSkin("duel-2"), revision: revisions("a").revision, skinRevision: null });
  assert.ok(saved.published && saved.skinRevision);
  assert.ok(existsSync(skinFile("duel-2")));
});

test("a draft keeps its skin edits out of the skin file", async () => {
  await store.create("a", { spec: validSpec("a") });
  endless.add("bad");
  const skin = { ...validSkin("duel"), name: "Pending" };
  await store.save("a", { spec: { ...validSpec("a"), seed: "bad" }, skin, ...revisions("a") });
  assert.doesNotMatch(readFileSync(skinFile("duel"), "utf8"), /Pending/);
  assert.equal((store.video("a").skin as { name: string }).name, "Pending");
});

test("ids cannot leave their folder or disagree with the file", async () => {
  await assert.rejects(store.create("a", { spec: validSpec("a", "../../evil") }));
  await assert.rejects(store.create("a", { spec: validSpec("b") }), refused(undefined, /must be "a"/));
  assert.throws(() => store.video("../store"), refused(undefined, /leaves/));
});

test("finished files come from every render run, newest first", () => {
  for (const run of ["2026-01-05_09-07", "2026-02-01_10-00", "notes"]) {
    mkdirSync(join(workspace.paths.videos, run));
    writeFileSync(join(workspace.paths.videos, run, "a.mp4"), run);
  }
  assert.deepEqual(store.outputs("a").map(({ run }) => run), ["2026-02-01_10-00", "2026-01-05_09-07"]);
  assert.deepEqual(store.outputs("a", ["2026-01-05_09-07"]).map(({ run }) => run), ["2026-01-05_09-07"]);
});
