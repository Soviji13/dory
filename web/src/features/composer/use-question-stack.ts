import { useLayoutEffect, useReducer, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, type ThreadView } from "../../api/client";
import { qk } from "../../api/queries/keys";
import { useAnswerQuestion } from "../../api/queries/threads";
import { askAnswerText, draftFromAnswer } from "../chat/ask";
import { currentGroup, opensFolded, pendingGroups, questionsKey, stepAnswer, type QuestionGroup } from "../chat/question-stack";
import { revokePreview, type DraftFile } from "./composer-files";
import type { Tokens } from "./composer-tokens";

// The stack of pending questions on top of the composer. The text box
// always writes the message to the agent, whatever the kind of question, until
// the user asks to write the answer of the one on screen.
// Each target keeps its own text and files, swapped when the target changes.

export type Box = { text: string; tokens: Tokens; files: DraftFile[] };
type Progress = { step: number; picked: string[][] };
type Stack = {
  current: string;
  folded: string[] | null;
  progress: Map<string, Progress>;
  // writing holds the questions whose answer the user chose to write.
  writing: Set<string>;
  boxes: Map<string, Box>;
};

const MESSAGE = "message";
const emptyBox: Box = { text: "", tokens: {}, files: [] };
const boxKey = (group: string, step: number) => `${group}:${step}`;

// Half-written answers outlive the composer: changing thread unmounts it.
const stacks = new Map<string, Stack>();
function stackOf(thread: string): Stack {
  let s = stacks.get(thread);
  if (!s) stacks.set(thread, s = { current: "", folded: null, progress: new Map(), writing: new Set(), boxes: new Map() });
  return s;
}

export type QuestionStack = ReturnType<typeof useQuestionStack>;

export function useQuestionStack(t: ThreadView, { box, load, locked, hidden, onAnswered }: {
  box: Box;
  load: (box: Box) => void;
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
  const folded = !!s.folded && !opensFolded(groups, s.folded);
  // A failed answer starts from what was sent, so it can be retried as it was.
  const progressOf = (g: QuestionGroup): Progress => s.progress.get(g.id) ?? { step: 0, picked: g.questions.map((q) => draftFromAnswer(q).picked) };
  const progress = group ? progressOf(group) : { step: 0, picked: [] };
  const { step } = progress;
  const q = group?.questions[step];
  const picked = progress.picked[step] ?? [];

  const answering = !!group && !folded && s.writing.has(boxKey(group.id, step));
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
      if (!folded) s.folded = null;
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
    for (const id of s.progress.keys()) if (!pending.has(id)) s.progress.delete(id);
    for (const key of s.writing) if (!pending.has(key.slice(0, key.lastIndexOf(":")))) s.writing.delete(key);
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
    select: (id: string) => { s.current = id; s.folded = null; reply.reset(); redraw(); },
    fold: (on: boolean) => { s.folded = on ? groups.map((g) => g.id) : null; redraw(); },
    write: (on: boolean) => {
      if (group && on) s.writing.add(boxKey(group.id, step));
      else if (group) s.writing.delete(boxKey(group.id, step));
      redraw();
    },
    written: current?.text.trim() ?? "",
    choose: (label: string) => {
      if (!group || !q || !current) return;
      if (!q.multi_select) {
        advance([label], { ...current, text: "", tokens: {} });
        s.writing.delete(boxKey(group.id, step));
      }
      else save(group, { step, picked: progress.picked.map((p, i) => (i !== step ? p : p.includes(label) ? p.filter((x) => x !== label) : [...p, label])) });
    },
    skip: () => { advance([], emptyBox); if (group) s.writing.delete(boxKey(group.id, step)); },
    confirm: () => { if (current) advance(picked, current); },
    // submit answers with what the box holds; draft may come from a dictation.
    submit: (draft: string) => {
      if (!q || !current || current.files.some((f) => !f.done && !f.error)) return;
      if (!stepAnswer(q, picked, draft, current.files.some((f) => f.done)).length) return;
      advance(draft.trim() && !q.multi_select ? [] : picked, { ...current, text: draft });
    },
    cancel: () => { if (group && !reply.isPending) send(group, group.questions.map(() => []), group.questions.map(() => [])); },
    // The message being written, also while the box holds an answer.
    showsMessage: () => shown.current === MESSAGE,
    message: () => (shown.current === MESSAGE ? boxRef.current : s.boxes.get(MESSAGE) ?? emptyBox),
    setMessage: (next: Box) => setBox(MESSAGE, next),
  };
}
