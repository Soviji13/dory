// @ts-nocheck -- runs with node:test; the project has no @types/node
import assert from "node:assert/strict";
import test from "node:test";
import { isAsk, openAsk, isAsyncAskCall, asyncDraftAnswers, asyncEditable, draftFromAnswer, splitAnswer } from "./ask.js";

const questionMsg = (id: string, status: string, answer?: string[]) => ({
  id,
  role: "question",
  text: "¿Qué color prefieres?",
  status,
  tool: {
    kind: "question",
    name: "ask_user",
    questions: [{ question: "¿Qué color prefieres?", options: [{ label: "Rojo" }, { label: "Azul" }], ...(answer ? { answer } : {}) }],
  },
});

const askToolMsg = (id: string, status: string, name = "mcp__dory__ask_user", tool = "ask_user") => ({
  id,
  role: "tool",
  text: "",
  status,
  tool: {
    kind: tool ? "mcp" : "other",
    server: tool ? "dory" : undefined,
    tool: tool || undefined,
    name,
    input: JSON.stringify({ questions: [{ question: "¿Qué color prefieres?", options: [{ label: "Rojo" }, { label: "Azul" }] }] }),
  },
});

test("isAsk recognizes ask_user across providers (Claude, Codex, OpenCode, ACP)", () => {
  assert.equal(isAsk(askToolMsg("1", "running", "mcp__dory__ask_user", "ask_user")), true);
  assert.equal(isAsk(askToolMsg("2", "running", "ask_user", "ask_user")), true);
  assert.equal(isAsk(askToolMsg("3", "running", "dory_ask_user", "")), true);
  assert.equal(isAsk(askToolMsg("4", "running", "dory:ask_user", "")), true);
  assert.equal(isAsk(askToolMsg("5", "running", "dory/ask_user", "")), true);
  assert.equal(isAsk(askToolMsg("6", "running", "read_file", "")), false);
});

test("openAsk does not reopen answered or cancelled role=question messages (Antigravity/ACP)", () => {
  assert.equal(openAsk([questionMsg("q1", "done", ["Rojo"])]), undefined);
  assert.equal(openAsk([questionMsg("q1", "done")]), undefined);
  assert.equal(openAsk([questionMsg("q1", "cancelled")]), undefined);
  assert.equal(openAsk([questionMsg("q1", "waiting", ["Rojo"])]), undefined);
});

test("openAsk keeps waiting or legacy role=question open until user replies", () => {
  const waiting = openAsk([questionMsg("q1", "waiting")]);
  assert.equal(waiting?.id, "q1");
  assert.equal(waiting?.questions[0]?.question, "¿Qué color prefieres?");

  const legacy = openAsk([questionMsg("q2", "")]);
  assert.equal(legacy?.id, "q2");

  assert.equal(openAsk([questionMsg("q1", "waiting"), { id: "u1", role: "user", text: "Rojo" }]), undefined);
});

test("openAsk closes tool ask_user when Manager.Ask already marked question done/cancelled", () => {
  // Race window: native request resolved and Manager.Ask saved role=question done,
  // while the harness has not yet marked the tool_use message as completed.
  assert.equal(openAsk([askToolMsg("t1", "running"), questionMsg("q1", "done", ["Rojo"])]), undefined);
  assert.equal(openAsk([askToolMsg("t1", "running"), questionMsg("q1", "cancelled")]), undefined);

  // Still open while both tool call is running and question is waiting.
  assert.equal(openAsk([askToolMsg("t1", "running"), questionMsg("q1", "waiting")])?.id, "t1");

  // Second question in the same thread works cleanly.
  assert.equal(
    openAsk([
      askToolMsg("t1", "completed"),
      questionMsg("q1", "done", ["Rojo"]),
      askToolMsg("t2", "running"),
      questionMsg("q2", "waiting"),
    ])?.id,
    "t2",
  );
});

test("an asynchronous question is neither a blocking ask nor sends partial answers", () => {
  const call = askToolMsg("9", "running", "mcp__dory__ask_user_async", "ask_user_async");
  assert.equal(isAsk(call), false);
  assert.equal(isAsyncAskCall(call), true);
  const questions = [{ question: "¿Resolución?" }, { question: "¿Cuáles?", multi_select: true }];
  assert.equal(asyncDraftAnswers(questions, [{ picked: ["1440p"], text: "" }]), undefined);
  assert.deepEqual(
    asyncDraftAnswers(questions, [{ picked: ["1440p"], text: "" }, { picked: ["a"], text: " b " }]),
    [["1440p"], ["a", "b"]],
  );
});

test("a delivery that failed after the request succeeded can be retried", () => {
  assert.equal(asyncEditable("open", false, true), false);
  assert.equal(asyncEditable("failed", false, true), true);
  assert.equal(asyncEditable("failed", true, false), false);
  for (const state of ["dispatching", "queued", "delivered", "uncertain", "history"]) assert.equal(asyncEditable(state, false, false), false);
});

test("a stored answer is rebuilt into what a retry sends", () => {
  const footer = "\n\nFicheros adjuntos (léelos desde su ruta):\n- /data/attachments/t1/run-abc-1-a.png (a.png)";
  const options = [{ label: "1080p" }, { label: "1440p" }];
  const cases = [
    { q: { question: "libre", answer: ["otra cosa"] }, sent: ["otra cosa"], files: [] },
    { q: { question: "opción y archivo", options, answer: ["1440p" + footer] }, sent: ["1440p"], files: ["run-abc-1"] },
    { q: { question: "solo archivo", options, answer: ["(ver adjuntos)" + footer] }, sent: ["(ver adjuntos)"], files: ["run-abc-1"] },
    { q: { question: "múltiple", options, multi_select: true, answer: ["1080p", "1440p", "y 4K" + footer] }, sent: ["1080p", "1440p", "y 4K"], files: ["run-abc-1"] },
  ];
  for (const c of cases) {
    const draft = draftFromAnswer(c.q);
    assert.deepEqual(asyncDraftAnswers([c.q], [draft]), [c.sent], c.q.question);
    assert.deepEqual((draft.files ?? []).map((f) => f.id), c.files, c.q.question);
  }
});

test("text that only looks like an attachment footer is kept whole", () => {
  const head = "mira esto\n\nFicheros adjuntos (léelos desde su ruta):\n";
  const line = "- /data/attachments/t1/run-abc-1-a.png (a.png)";
  for (const answer of [head, head + "ninguno", head + line + "\ny sigo escribiendo", "Ficheros adjuntos (léelos desde su ruta):\n" + line]) {
    const q = { question: "libre", answer: [answer] };
    assert.deepEqual(splitAnswer(answer), { text: answer, files: [] });
    assert.deepEqual(asyncDraftAnswers([q], [draftFromAnswer(q)]), [[answer.trim()]]);
  }
  const real = head + "nada\n\nFicheros adjuntos (léelos desde su ruta):\n" + line;
  assert.equal(splitAnswer(real).text, (head + "nada").trim());
});
