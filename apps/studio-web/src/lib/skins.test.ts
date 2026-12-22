import { getFormat } from "@sve/formats";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SkinEntry, VideoEntry } from "./api";
import { castRange, exampleOf, looksFor, withStep } from "./skins";

const look = (id: string, count: number, error: string | null = null): SkinEntry => ({ id, skin: { factions: Array.from({ length: count }, () => ({})) }, revision: "1", error, usedBy: [] });
const video = (id: string, format: string, skin: string, draftReason: string | null = null): VideoEntry => ({ id, spec: { id, format, skin }, source: "own", skin: null, revision: "1", draftReason, error: null, outputs: [], updatedAt: 0 });
const skins = [look("quiz", 1), look("dice", 1), look("spare", 1), look("trio", 3), look("broken", 1, "bad")];
const videos = [video("draft", "flag", "quiz", "too short"), video("a", "flag", "quiz"), video("b", "dice", "dice")];
const idsFor = (format: string, current?: string) => looksFor(getFormat(format), { skins, videos }, current).map(({ id }) => id);

test("a format without characters offers only the looks made for it", () => {
  assert.deepEqual(idsFor("flag"), ["quiz", "spare"]);
  assert.deepEqual(idsFor("flag", "dice"), ["quiz", "dice", "spare"]);
});

test("a format with characters offers every look with the right number of them", () => {
  assert.deepEqual(idsFor("swarm"), ["trio"]);
  assert.equal(castRange(getFormat("swarm")), "3 teams");
  assert.equal(castRange(getFormat("evolve")), "5 to 7 evolutions");
});

test("one step gets a sound without touching the others", () => {
  assert.deepEqual(withStep<string | null>([], 3, "shout", null), [null, null, null, "shout"]);
  assert.deepEqual(withStep(["a", null, "c"], 1, "b", null), ["a", "b", "c"]);
  assert.deepEqual(withStep(["a", null, "c"], 2, null, null), ["a"]);
  assert.deepEqual(withStep([null, "b"], 1, null, null), []);
  assert.deepEqual(withStep([], 2, -5, 0), [0, 0, -5]);
});

test("a finished video represents its format before a draft", () => {
  assert.equal(exampleOf("flag", { videos })?.id, "a");
  assert.equal(exampleOf("maze", { videos }), undefined);
});
