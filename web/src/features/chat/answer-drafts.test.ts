// @ts-nocheck -- runs with node:test; the project has no @types/node
import assert from "node:assert/strict";
import test from "node:test";
import { packAnswers, readAnswers } from "./answer-drafts.js";

const box = (text, files = []) => ({ text, tokens: {}, files });

test("half-written answers survive being stored", () => {
  const file = { id: "f1", name: "a.txt", mime: "text/plain", path: "" };
  const kept = packAnswers("g1", [["g1", { step: 1, picked: [["Rojo"], []] }]], ["g1:1"], [["g1:1", box("Verde", [file])]]);
  assert.deepEqual(readAnswers(JSON.parse(JSON.stringify(kept))), kept);
});

test("an untouched question leaves no draft", () => {
  assert.equal(packAnswers("g1", [["g1", { step: 0, picked: [[]] }]], ["g1:0"], [["g1:0", box("  ")]]), null);
  assert.deepEqual(packAnswers("", [], ["g1:0", "g2:0"], [["g1:0", box("a")]]).writing, ["g1:0"]);
});

test("malformed drafts are left out", () => {
  for (const raw of [null, 3, "x", {}, { boxes: [["a"]], progress: [["b", { step: -1, picked: [] }], ["c", { step: 1, picked: [3] }]] }]) assert.equal(readAnswers(raw), null);
});
