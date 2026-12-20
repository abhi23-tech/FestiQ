import test from "node:test";
import assert from "node:assert/strict";
import {
  parseQR,
  warmState,
  advice,
  pollIntervalMs,
  staleThresholdMs,
  withJitter,
} from "./rules.js";
import { dijkstraRoute } from "./routing.js";

test("trusted stall routes", () => {
  const scan = (v) => parseQR(v, "https://fest.test", [{ id: "pizza" }]);
  assert.equal(scan("https://fest.test/stall/pizza"), "/stall/pizza");
  for (const v of [
    "bad",
    "https://fest.test/stall/x",
    "https://fest.test.evil/stall/pizza",
    "https://fest.test/stall/pizza?a",
  ])
    assert.equal(scan(v), null);
});

test("WarmWindow state transitions and stale withdrawal", () => {
  assert.equal(
    warmState({ state: "INDOOR_BREAK", plan: { id: "cocoa" } }, { state: "WAITING", eta: 15 }, false),
    "CONNECTION_STALE",
  );
  assert.match(advice({ state: "WAITING", eta: 15 }, { id: "cocoa" }, false), /Stay nearby/);
  assert.equal(warmState(null, { state: "CALLED" }, true), "RETURN_NOW");
  assert.equal(advice({ state: "CALLED" }, null, true), "Return now");
  assert.equal(
    warmState({ state: "INDOOR_BREAK", plan: { id: "cocoa" } }, { state: "WAITING", eta: 15, ahead: 6 }, true),
    "INDOOR_BREAK",
  );
  assert.equal(
    warmState({ state: "STAY_NEARBY", plan: null }, { state: "WAITING", eta: 8, ahead: 6 }, true),
    "STAY_NEARBY",
  );
  assert.equal(
    warmState(null, { state: "SERVING" }, true),
    "SERVING",
  );
});

test("adaptive polling intervals and stale thresholds", () => {
  assert.equal(pollIntervalMs("/explore", null), 16000);
  assert.equal(pollIntervalMs("/queue", { state: "WAITING", eta: 15, ahead: 6 }), 12000);
  assert.equal(pollIntervalMs("/queue", { state: "WAITING", eta: 4, ahead: 1 }), 4000);
  assert.equal(pollIntervalMs("/queue", { state: "CALLED", eta: 0, ahead: 0 }), 2500);
  assert.ok(staleThresholdMs(16000) > 32000);
  assert.ok(staleThresholdMs(2500) >= 20000);
  assert.equal(withJitter(10000, 0), 9000);
  assert.equal(withJitter(10000, 1), 11000);
});

test("Dijkstra festival map routing finds shortest paths", () => {
  const same = dijkstraRoute("pizza", "pizza");
  assert.equal(same.minutes, 0);
  assert.deepEqual(same.path, ["pizza"]);

  const toCocoa = dijkstraRoute("pizza", "cocoa");
  assert.equal(toCocoa.path[0], "pizza");
  assert.equal(toCocoa.path.at(-1), "cocoa");
  assert.equal(toCocoa.minutes, 2);
  assert.ok(toCocoa.coords.length >= 2);

  const toCrafts = dijkstraRoute("pizza", "crafts");
  assert.equal(toCrafts.path.at(-1), "crafts");
  assert.ok(toCrafts.minutes > 0 && toCrafts.minutes <= 4);

  const bad = dijkstraRoute("unknown", "pizza");
  assert.deepEqual(bad.path, []);
});
