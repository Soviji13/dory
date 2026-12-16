import { useLayoutEffect, useReducer, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type ThreadView } from "../../api/client";
import { qk } from "../../api/queries/keys";
import { useAnswerQuestion } from "../../api/queries/threads";
import { askAnswerText, draftFromAnswer } from "../chat/ask";
import { currentGroup, isBlocking, pendingGroups, questionsKey, stepAnswer, type QuestionGroup } from "../chat/question-stack";
import { revokePreview, type DraftFile } from "./composer-files";
import type { Tokens } from "./composer-tokens";

// The stack of pending questions on top of the composer. The text box has one
// target at a time: the message to the agent or the free answer of a question.
// Each target keeps its own text and files, swapped when the target changes.

export type Box = { text: string; tokens: Tokens; files: DraftFile[] };
type Progress = { step: number; picked: string[][] };
type Stack = {
  current: string;
  folded: boolean;
  progress: Map<string, Progress>;
  // writing is the target the user chose for a group; without it, the default.
  writing: Map<string, boolean>;
  boxes: Map<string, Box>;
};

const MESSAGE = "message";
const emptyBox: Box = { text: "", tokens: {}, files: [] };
const boxKey = (group: string, step: number) => `${group}:${step}`;

// Half-written answers outlive the composer: changing thread unmounts it.
const stacks = new Map<string, Stack>();
function stackOf(thread: string): Stack {
  let s = stacks.get(thread);
  if (!s) stacks.set(thread, s = { current: "", folded: false, progress: new Map(), writing: new Map(), boxes: new Map() });
  return s;
}

export type QuestionStack = ReturnType<typeof useQuestionStack>;

export function useQuestionStack(t: ThreadView, { box, load, hold, locked, hidden, onAnswered }: {
  box: Box;
  load: (box: Box) => void;
  // hold says the message has more than the box shows (quotes, a dictation).
  hold: boolean;
  // locked keeps the target: files still uploading or a dictation.
  locked: boolean;
  hidden: boolean;
  onAnswered: () => void;
}) {
  const qc = useQueryClient();
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const s = stackOf(t.id);
  const answered = useRef(new Set<string>());
  const shown = useRef(MESSAGE);
  const boxRef = useRef(box);
  boxRef.current = box;

  const groups = pendingGroups(t.requests, t.messages, answered.current);
  const group = hidden ? undefined : currentGroup(groups, s.current, s.folded);
  const folded = s.folded && group?.kind === "async";
  // A failed answer starts from what was sent, so it can be retried as it was.
  const progressOf = (g: QuestionGroup): Progress => s.progress.get(g.id) ?? { step: 0, picked: g.questions.map((q) => draftFromAnswer(q).picked) };
  const progress = group ? progressOf(group) : { step: 0, picked: [] };
  const { step } = progress;
  const q = group?.questions[step];
  const picked = progress.picked[step] ?? [];

  const messageEmpty = !box.text.trim() && !box.files.length && !hold;
  // A question that stops the agent takes the box unless a message is being
  // written; one that does not leaves the box to the messages.
  const answering = !!group && !folded && (group.kind === "message"
    || (s.writing.get(group.id) ?? (group.kind === "request" && (shown.current !== MESSAGE || messageEmpty))));
  const target = group && answering ? boxKey(group.id, step) : MESSAGE;

  const boxAt = (g: QuestionGroup, i: number): Box => {
    const key = boxKey(g.id, i);
    if (key === shown.current) return boxRef.current;
    const kept = s.boxes.get(key);
    if (kept) return kept;
    const sent = draftFromAnswer(g.questions[i]);
    return { text: sent.text, tokens: {}, files: (sent.files ?? []).map((done) => ({ key: done.id, name: done.name, mime: done.mime, preview: api.attachmentUrl(t.id, done.id), done })) };
  };
  const setBox = (key: string, next: Box) => { if (key === shown.current) load(next); else s.boxes.set(key, next); };

  useLayoutEffect(() => {
    if (group) {
      s.current = group.id;
      if (isBlocking(group)) s.folded = false;
      if (group.kind === "request" && !answering && !s.writing.has(group.id)) s.writing.set(group.id, false);
    }
    if (shown.current !== target) {
      const next = group && answering ? boxAt(group, step) : s.boxes.get(MESSAGE) ?? emptyBox;
      s.boxes.set(shown.current, boxRef.current);
      shown.current = target;
      load(next);
    }
    const pending = new Set(groups.map((g) => g.id));
    for (const [key, kept] of s.boxes) {
      if (key === MESSAGE || pending.has(key.slice(0, key.lastIndexOf(":")))) continue;
      kept.files.forEach((f) => revokePreview(f.preview));
      s.boxes.delete(key);
    }
    for (const kept of [s.progress, s.writing]) for (const id of kept.keys()) if (!pending.has(id)) kept.delete(id);
  });
  useLayoutEffect(() => () => { s.boxes.set(shown.current, boxRef.current); }, [s]);

  const reply = useAnswerQuestion(t.id, group?.kind === "message" ? undefined : group?.id, (answers) => askAnswerText(group!.questions, answers), {
    onSuccess: onAnswered,
    // A conflict or an expired question shows its real state.
    onSettled: () => qc.invalidateQueries({ queryKey: qk.thread(t.id) }),
  });

  const save = (g: QuestionGroup, next: Progress) => { s.progress.set(g.id, next); redraw(); };
  const send = (g: QuestionGroup, answers: string[][], files: string[][]) => {
    if (g.kind === "request") answered.current.add(questionsKey(g.questions));
    reply.mutate({ answers, files });
  };
  // advance stores the answer of the current question and goes to the next
  // one; the last sends them all. An asynchronous group needs every answer.
  const advance = (nextPicked: string[], nextBox: Box) => {
    if (!group || reply.isPending) return;
    const all = group.questions.map((_, i) => (i === step ? nextPicked : progress.picked[i] ?? []));
    setBox(boxKey(group.id, step), nextBox);
    if (step < group.questions.length - 1) { save(group, { step: step + 1, picked: all }); return; }
    const boxes = group.questions.map((_, i) => (i === step ? nextBox : boxAt(group, i)));
    const files = boxes.map((b) => b.files.flatMap((f) => (f.done ? [f.done.id] : [])));
    const answers = group.questions.map((x, i) => stepAnswer(x, all[i], boxes[i].text, files[i].length > 0));
    const missing = group.kind === "async" ? answers.findIndex((a) => !a.length) : -1;
    save(group, { step: missing < 0 ? step : missing, picked: all });
    if (missing < 0) send(group, answers, files);
  };
  const current = group && boxAt(group, step);
  const go = (to: number) => { if (group && to >= 0 && to < group.questions.length) save(group, { ...progress, step: to }); };

  return {
    groups, group, folded, answering, q, step, picked,
    total: group?.questions.length ?? 0,
    last: !!group && step === group.questions.length - 1,
    hasAnswer: !!q && !!current && stepAnswer(q, picked, current.text, current.files.some((f) => f.done)).length > 0,
    busy: reply.isPending || (answering && locked),
    // The target cannot change under a dictation or an upload.
    locked: reply.isPending || locked,
    sending: reply.isPending,
    error: reply.error,
    back: () => go(step - 1),
    forward: () => go(step + 1),
    select: (id: string) => { s.current = id; s.folded = false; reply.reset(); redraw(); },
    fold: (on: boolean) => { s.folded = on; redraw(); },
    write: (on: boolean) => { if (group) s.writing.set(group.id, on); redraw(); },
    choose: (label: string) => {
      if (!group || !q || !current) return;
      if (!q.multi_select) advance([label], { ...current, text: "", tokens: {} });
      else save(group, { step, picked: progress.picked.map((p, i) => (i !== step ? p : p.includes(label) ? p.filter((x) => x !== label) : [...p, label])) });
    },
    skip: () => advance([], emptyBox),
    confirm: () => { if (current) advance(picked, current); },
    // submit answers with what the box holds; draft may come from a dictation.
    submit: (draft: string) => {
      if (!q || !current || current.files.some((f) => !f.done && !f.error)) return;
      advance(draft.trim() && !q.multi_select ? [] : picked, { ...current, text: draft });
    },
    cancel: () => { if (group && !reply.isPending) send(group, group.questions.map(() => []), group.questions.map(() => [])); },
    // The message being written, also while the box holds an answer.
    showsMessage: () => shown.current === MESSAGE,
    message: () => (shown.current === MESSAGE ? boxRef.current : s.boxes.get(MESSAGE) ?? emptyBox),
    setMessage: (next: Box) => setBox(MESSAGE, next),
    // messageSent gives the box back to the question that stops the agent.
    messageSent: () => { for (const g of groups) if (g.kind === "request") s.writing.delete(g.id); redraw(); },
  };
}
