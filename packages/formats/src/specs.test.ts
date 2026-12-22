import { parseSkin } from "@sve/skins";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { FORMATS, getFormat } from "./registry";
import { dressSkin, videoSpecSchema } from "./spec";

const ROOT = join(import.meta.dirname, "../../..");
const readJson = (path: string): unknown => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const specs = readdirSync(join(ROOT, "specs/videos")).map((file) => ({
  file,
  spec: videoSpecSchema.parse(readJson(`specs/videos/${file}`)),
}));

test("every skin is valid and named after its file", () => {
  for (const file of readdirSync(join(ROOT, "skins"))) {
    assert.equal(`${parseSkin(readJson(`skins/${file}`), file).id}.json`, file);
  }
});

test("overrides change only the fields a spec writes", () => {
  const skin = parseSkin(readJson("skins/hero-forms.json"), "hero-forms");
  const spec = videoSpecSchema.parse({ id: "x", format: "evolve", skin: "hero-forms", seed: "1", copy: { handle: "@me" }, audio: { music: "phonk" } });
  const dressed = dressSkin(skin, spec);
  assert.deepEqual(dressed.copy, { ...skin.copy, handle: "@me" });
  assert.deepEqual(dressed.audio, { ...skin.audio, music: "phonk" });
});

test("every format has at least one published spec", () => {
  const covered = new Set(specs.map(({ spec }) => spec.format));
  assert.deepEqual(FORMATS.map(({ id }) => id).filter((id) => !covered.has(id)), []);
});

for (const { file, spec } of specs) {
  test(`${file} is reproducible, decided and 30 to 60 seconds long`, () => {
    assert.equal(`${spec.id}.json`, file);
    const skin = dressSkin(parseSkin(readJson(`skins/${spec.skin}.json`), spec.skin), spec);
    const evaluate = () => getFormat(spec.format).evaluate(spec, skin);
    const report = evaluate();
    assert.deepEqual(evaluate(), report);
    assert.ok(Number.isFinite(report.score), "the seed never reaches an ending");
    assert.ok(report.videoSec >= 30 && report.videoSec <= 60, `${report.videoSec.toFixed(1)} s`);
  });
}
