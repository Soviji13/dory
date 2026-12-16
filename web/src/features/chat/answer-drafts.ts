import type { Attachment } from "../../api/types.gen.js";

// The half-written answers of a thread as its draft stores them. Only what is
// worth keeping is written: a question left untouched leaves nothing behind.

export type AnswerProgress = { step: number; picked: string[][] };
export type AnswerBox<T> = { text: string; tokens: T; files: Attachment[] };
export type AnswerDrafts<T = unknown> = {
  current: string;
  progress: [string, AnswerProgress][];
  writing: string[];
  boxes: [string, AnswerBox<T>][];
};

export function packAnswers<T>(current: string, progress: Iterable<[string, AnswerProgress]>, writing: Iterable<string>, boxes: Iterable<[string, AnswerBox<T>]>): AnswerDrafts<T> | null {
  const keptBoxes = [...boxes].filter(([, b]) => b.text.trim() || b.files.length);
  const keptProgress = [...progress].filter(([, p]) => p.step > 0 || p.picked.some((x) => x.length));
  if (!keptBoxes.length && !keptProgress.length) return null;
  const written = new Set(keptBoxes.map(([key]) => key));
  return { current, progress: keptProgress, writing: [...writing].filter((key) => written.has(key)), boxes: keptBoxes };
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const pairs = (v: unknown): [string, Record<string, unknown>][] =>
  Array.isArray(v) ? v.filter((x) => Array.isArray(x) && typeof x[0] === "string" && !!x[1] && typeof x[1] === "object") : [];

// readAnswers takes what the browser stored, leaving out anything malformed.
export function readAnswers(raw: unknown): AnswerDrafts | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  return packAnswers(
    typeof d.current === "string" ? d.current : "",
    pairs(d.progress).flatMap(([id, p]): [string, AnswerProgress][] =>
      (Number.isInteger(p.step) && (p.step as number) >= 0 && Array.isArray(p.picked) && p.picked.every(strings) ? [[id, { step: p.step as number, picked: p.picked }]] : [])),
    strings(d.writing) ? d.writing : [],
    pairs(d.boxes).flatMap(([key, b]): [string, AnswerBox<unknown>][] =>
      (typeof b.text === "string" ? [[key, { text: b.text, tokens: b.tokens && typeof b.tokens === "object" ? b.tokens : {}, files: Array.isArray(b.files) ? b.files as Attachment[] : [] }]] : [])),
  );
}
