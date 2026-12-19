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
