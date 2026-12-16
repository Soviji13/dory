// @ts-nocheck -- runs with node:test; the project has no @types/node
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fileBuffers, filesExpandedStorageKey } from "./buffers.js";

const savedValues = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: {
    getItem: (key: string) => savedValues.get(key) ?? null,
    setItem: (key: string, value: string) => savedValues.set(key, value),
    removeItem: (key: string) => savedValues.delete(key),
    get length() {
      return savedValues.size;
    },
    key: (index: number) => [...savedValues.keys()][index] ?? null,
  },
});

describe("files/buffers", () => {
  it("uses legacy thread and distinct project storage keys", () => {
    assert.equal(filesExpandedStorageKey("thread:thread-1"), "dory-thread-files-expanded:thread-1");
    assert.equal(filesExpandedStorageKey("project:project-1"), "dory-project-files-expanded:project-1");
  });

  it("tracks open, dirty, save, own-save echo, and disk conflict", () => {
    const tid = "thread:test-thread-1";
    fileBuffers.reset(tid);

    fileBuffers.open(tid, "a.ts", { preview: true });
    assert.deepEqual(fileBuffers.get(tid).tabs, ["a.ts"]);
    assert.equal(fileBuffers.get(tid).files["a.ts"].preview, true);

    fileBuffers.loaded(tid, "a.ts", { content: "hello", version: "v1", size: 5 });
    assert.equal(fileBuffers.hasDirty(tid), false);

    // Editing marks dirty and pins the preview tab.
    fileBuffers.edit(tid, "a.ts", "hello world");
    assert.equal(fileBuffers.hasDirty(tid), true);
    assert.equal(fileBuffers.get(tid).files["a.ts"].preview, false);

    // Disk change while dirty sets disk banner without overwriting buffer.
    fileBuffers.diskChanged(tid, "a.ts", "v2");
    assert.equal(fileBuffers.get(tid).files["a.ts"].text, "hello world");
    assert.equal(fileBuffers.get(tid).files["a.ts"].disk?.version, "v2");

    // Saving clears dirty and records own-save version.
    fileBuffers.saved(tid, "a.ts", "hello world", "v3");
    assert.equal(fileBuffers.hasDirty(tid), false);
    assert.equal(fileBuffers.isOwnSave(tid, "a.ts", "v3"), true);
    assert.equal(fileBuffers.isOwnSave(tid, "a.ts", "v4"), false);

    // Renaming moves the tab.
    fileBuffers.renamed(tid, "a.ts", "b.ts");
    assert.deepEqual(fileBuffers.get(tid).tabs, ["b.ts"]);
    assert.equal(fileBuffers.get(tid).active, "b.ts");

    fileBuffers.close(tid, "b.ts");
    assert.deepEqual(fileBuffers.get(tid).tabs, []);
    assert.equal(fileBuffers.get(tid).active, null);
  });

  it("reorders tabs and persists their new order", () => {
    const key = "thread:reorder-tabs";
    fileBuffers.reset(key);
    fileBuffers.open(key, "a.ts");
    fileBuffers.open(key, "b.ts");
    fileBuffers.open(key, "c.ts");

    fileBuffers.reorder(key, "b.ts", 2);

    assert.deepEqual(fileBuffers.get(key).tabs, ["a.ts", "c.ts", "b.ts"]);
    assert.deepEqual(
      JSON.parse(savedValues.get("dory-thread-files:reorder-tabs")!),
      { tabs: ["a.ts", "c.ts", "b.ts"], active: "c.ts", split: null },
    );
  });

  it("clamps reorder indices and leaves an unchanged order intact", () => {
    const key = "thread:reorder-clamp";
    fileBuffers.reset(key);
    fileBuffers.open(key, "one.ts");
    fileBuffers.open(key, "two.ts");
    fileBuffers.open(key, "three.ts");

    const unchanged = fileBuffers.get(key);
    fileBuffers.reorder(key, "two.ts", 1);
    assert.equal(fileBuffers.get(key), unchanged);

    fileBuffers.reorder(key, "two.ts", -10);
    assert.deepEqual(fileBuffers.get(key).tabs, ["two.ts", "one.ts", "three.ts"]);
    fileBuffers.reorder(key, "two.ts", 100);
    assert.deepEqual(fileBuffers.get(key).tabs, ["one.ts", "three.ts", "two.ts"]);
    fileBuffers.reorder(key, "missing.ts", 0);
    assert.deepEqual(fileBuffers.get(key).tabs, ["one.ts", "three.ts", "two.ts"]);
  });

  it("sets and persists the split tab, including the active tab", () => {
    const key = "thread:set-split";
    fileBuffers.reset(key);
    fileBuffers.open(key, "a.ts");
    fileBuffers.open(key, "b.ts");

    fileBuffers.setSplit(key, "missing.ts");
    assert.equal(fileBuffers.get(key).split, null);

    fileBuffers.setSplit(key, "b.ts");
    assert.equal(fileBuffers.get(key).split, "b.ts");
    assert.deepEqual(
      JSON.parse(savedValues.get("dory-thread-files:set-split")!),
      { tabs: ["a.ts", "b.ts"], active: "b.ts", split: "b.ts" },
    );

    fileBuffers.setSplit(key, null);
    assert.equal(fileBuffers.get(key).split, null);
  });

  it("clears the split when its tab is closed", () => {
    const key = "thread:close-split";
    fileBuffers.reset(key);
    fileBuffers.open(key, "a.ts");
    fileBuffers.open(key, "b.ts");
    fileBuffers.setSplit(key, "a.ts");

    fileBuffers.close(key, "a.ts");

    assert.deepEqual(fileBuffers.get(key).tabs, ["b.ts"]);
    assert.equal(fileBuffers.get(key).split, null);
  });

  it("restores a split tab from storage only when it is still open", () => {
    const key = "thread:restore-split";
    savedValues.set(
      "dory-thread-files:restore-split",
      JSON.stringify({ tabs: ["a.ts", "b.ts"], active: "a.ts", split: "b.ts" }),
    );
    fileBuffers.reset(key);

    assert.equal(fileBuffers.get(key).split, "b.ts");
  });
});
