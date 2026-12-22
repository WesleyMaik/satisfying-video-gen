import { loadSkin, listSpecs, loadSpec } from "@sve/cli/workspace";
import { dressSkin, getFormat } from "@sve/formats";
import assert from "node:assert/strict";
import { test } from "node:test";
import { sectionsOf } from "./sections";

const onePerFormat = new Map(listSpecs().map((id) => loadSpec(id)).map((spec) => [spec.format, spec]));

for (const [format, spec] of onePerFormat) {
  test(`${format} sections cover the video without gaps`, () => {
    const session = getFormat(format).open(spec, dressSkin(loadSkin(spec.skin), spec));
    const sections = sectionsOf(session);
    assert.equal(sections[0]?.fromSec, 0);
    assert.equal(sections.at(-1)?.toSec, session.timeline.durationSec);
    sections.slice(1).forEach((section, index) => assert.equal(section.fromSec, sections[index]?.toSec));
  });
}
