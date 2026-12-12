// @ts-nocheck -- runs with node:test; the project has no @types/node
import { test } from "node:test";
import assert from "node:assert/strict";
import { childPage, groupThreads } from "./thread-groups.js";

const parent = { id: "p", status: "working" };
const lookup = new Map([[parent.id, parent]]);
const child = (id, status, unread = false) => ({ id, parent_id: parent.id, status, unread });

test("the parent counts once, only in its own section, even when children sort first", () => {
  const working = Array.from({ length: 7 }, (_, i) => child(i, "working"));
  const active = groupThreads([...working, parent], lookup);
  assert.equal(active.count, 8);
  assert.deepEqual(active.items, [{ id: "p", parent, full: true, children: working }]);
  const error = child(7, "error"), a = child(8, "waiting"), b = child(9, "waiting");
  const attention = groupThreads([error, a, b], lookup);
  assert.equal(attention.count, 3);
  assert.deepEqual(attention.items, [{ id: "p", parent, full: false, children: [a, b, error] }]);
});

test("unread results precede read ones and an unavailable parent never hides a child", () => {
  const read = child(1, "idle"), unread = child(2, "idle", true);
  assert.deepEqual(groupThreads([read, unread], lookup).items[0].children, [unread, read]);
  assert.equal(groupThreads([read], new Map()).items[0].parent, read);
});

test("attention opens without a limit, other sections start closed and page by five", () => {
  assert.deepEqual(childPage(100, true), { visible: 100, more: 0 });
  assert.deepEqual(childPage(100, true, 0), { visible: 0, more: 0 });
  assert.deepEqual(childPage(100, true, Infinity), { visible: 100, more: 0 });
  assert.deepEqual(childPage(12, false), { visible: 0, more: 0 });
  assert.deepEqual(childPage(12, false, 5), { visible: 5, more: 5 });
  assert.deepEqual(childPage(12, false, 10), { visible: 10, more: 2 });
  assert.deepEqual(childPage(12, false, 12), { visible: 12, more: 0 });
});
