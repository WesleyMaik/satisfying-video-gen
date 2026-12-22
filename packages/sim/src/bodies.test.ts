import assert from "node:assert/strict";
import test from "node:test";
import { bounceInsideCircle, resolveContacts, type Body } from "./bodies";

test("head-on bodies separate and exchange momentum", () => {
  const bodies: Body[] = [
    { x: 100, y: 100, vx: 50, vy: 0, radius: 20 },
    { x: 130, y: 100, vx: -50, vy: 0, radius: 20 },
  ];
  const [contact] = resolveContacts(bodies, 64, 1);
  assert.equal(contact?.speed, 100);
  assert.ok(Math.abs((bodies[1]?.x ?? 0) - (bodies[0]?.x ?? 0) - 40) < 1e-9);
  assert.equal(bodies[0]?.vx, -50);
  assert.equal(bodies[1]?.vx, 50);
});

test("circular wall reflects outward velocity only", () => {
  const body: Body = { x: 95, y: 0, vx: 30, vy: 0, radius: 10 };
  assert.equal(bounceInsideCircle(body, 0, 0, 100, 1), 30);
  assert.equal(body.vx, -30);
  assert.equal(bounceInsideCircle(body, 0, 0, 100, 1), 0);
});
