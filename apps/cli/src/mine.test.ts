import { dressSkin } from "@sve/formats";
import assert from "node:assert/strict";
import { test } from "node:test";
import { findContender, mine } from "./mine";
import { loadSkin, loadSpec, SKINS_DIR, SPECS_DIR } from "./workspace";

const spec = loadSpec("brazil-argentina-territory", [SPECS_DIR]);
const skin = dressSkin(loadSkin(spec.skin, [SKINS_DIR]), spec);

test("a search for a winner returns only runs it wins, for either side", () => {
  for (const name of ["brazil", "Argentina"]) {
    const winner = findContender(spec, skin, name);
    const reports = mine(spec, skin, 12, winner);
    assert.ok(reports.length > 0, name);
    assert.ok(reports.every((report) => report.winner === winner), name);
  }
});

test("a search for an unknown winner names the choices", () => {
  assert.throws(() => findContender(spec, skin, "France"), /Brazil, Argentina/);
  assert.throws(() => findContender({ ...spec, format: "evolve" }, skin, "Brazil"), /no winner to choose/);
});
