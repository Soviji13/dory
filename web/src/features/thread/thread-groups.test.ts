// @ts-nocheck -- runs with node:test; the project has no @types/node
import { test } from "node:test";
import assert from "node:assert/strict";
import { rollupPriority, rollupThreads } from "./thread-groups.js";

const needsAttention = (t) => !t.archived_at && !t.settled_at && (t.status === "waiting" || t.status === "error");

test("subagents are excluded from root rows and roll up working state as waiting-subagents", () => {
  const parent = { id: "p", status: "idle" };
  const child = { id: "c1", parent_id: "p", status: "working" };
  const lookup = new Map([[parent.id, parent], [child.id, child]]);
  const rollups = rollupThreads([parent, child], lookup, needsAttention);

  assert.equal(rollups.size, 1);
  assert.deepEqual(rollups.get("p"), {
    thread: parent,
    state: "waiting-subagents",
    hasActiveChildren: true,
  });
});

test("working parent stays working even when subagents are also working", () => {
  const parent = { id: "p", status: "working" };
  const child = { id: "c1", parent_id: "p", status: "working" };
  const lookup = new Map([[parent.id, parent], [child.id, child]]);
  const rollups = rollupThreads([parent, child], lookup, needsAttention);

  assert.equal(rollups.get("p")?.state, "working");
});

test("subagent needing attention rolls up to parent and sorts before working", () => {
  const parent = { id: "p", status: "working" };
  const child = { id: "c1", parent_id: "p", status: "waiting" };
  const grandChild = { id: "c2", parent_id: "c1", status: "error" };
  const lookup = new Map([[parent.id, parent], [child.id, child], [grandChild.id, grandChild]]);
  const rollups = rollupThreads([parent, child, grandChild], lookup, needsAttention);

  assert.equal(rollups.get("p")?.state, "attention-waiting");
  assert.ok(rollupPriority("attention-waiting") < rollupPriority("attention-error"));
  assert.ok(rollupPriority("attention-error") < rollupPriority("working"));
  assert.equal(rollupPriority("working"), rollupPriority("waiting-subagents"));
});

test("idle parent with only idle subagents stays idle", () => {
  const parent = { id: "p", status: "idle" };
  const child = { id: "c1", parent_id: "p", status: "idle" };
  const lookup = new Map([[parent.id, parent], [child.id, child]]);
  const rollups = rollupThreads([parent, child], lookup, needsAttention);

  assert.equal(rollups.get("p")?.state, "idle");
  assert.equal(rollups.get("p")?.hasActiveChildren, true);
});
