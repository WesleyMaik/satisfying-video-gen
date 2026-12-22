import assert from "node:assert/strict";
import { basename, dirname } from "node:path";
import { test } from "node:test";
import { renderRunDir } from "./workspace";

test("render runs get a folder that sorts by local time", () => {
  const early = renderRunDir(new Date(2026, 0, 5, 9, 7));
  const late = renderRunDir(new Date(2026, 10, 12, 18, 30));
  assert.equal(basename(early), "2026-01-05_09-07");
  assert.equal(basename(dirname(early)), "videos");
  assert.ok(early < late);
});
