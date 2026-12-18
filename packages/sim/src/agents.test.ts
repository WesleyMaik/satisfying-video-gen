import assert from "node:assert/strict";
import test from "node:test";
import { resolveCollisions, type Agent } from "./agents.js";

test("head-on agents separate and exchange momentum instead of passing through", () => {
  const agents: Agent[] = [
    { id: 0, factionIndex: 0, position: { x: 100, y: 100 }, velocity: { x: 180, y: 0 }, radius: 19 },
    { id: 1, factionIndex: 1, position: { x: 130, y: 100 }, velocity: { x: -180, y: 0 }, radius: 19 },
  ];
  const collisions = resolveCollisions(agents);
  assert.equal(collisions.length, 1);
  const distance = Math.hypot(
    (agents[1]?.position.x ?? 0) - (agents[0]?.position.x ?? 0),
    (agents[1]?.position.y ?? 0) - (agents[0]?.position.y ?? 0),
  );
  assert.ok(distance >= 38 - 0.001);
  assert.ok((agents[0]?.velocity.x ?? 0) < 0);
  assert.ok((agents[1]?.velocity.x ?? 0) > 0);
});
