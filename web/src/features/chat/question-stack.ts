import type { Message, PendingRequest, Question } from "../../api/types.gen.js";
import { asyncState, openAsk } from "./ask.js";

// Pure rules of the question stack: every call of the agent that still waits
// for an answer is a group, and the composer shows one group at a time.

// How a group is answered: a pending request of the turn, the next message of
// the user (older ask_user calls) or an asynchronous question by its own id.
export type QuestionGroup = { id: string; kind: "request" | "message" | "async"; questions: Question[]; failed: boolean; createdAt: string };

export const isBlocking = (g: QuestionGroup) => g.kind !== "async";

export const questionsKey = (questions: Question[]) => JSON.stringify(questions.map((q) => q.question));

const time = (at: string) => Date.parse(at) || 0;

// pendingGroups lists what the user can answer now, oldest first. answered
// holds the questions of requests already answered: their tool call may still
// look open for a moment and must not come back as a message question.
export function pendingGroups(requests: PendingRequest[] | null | undefined, messages: Message[], answered: ReadonlySet<string> = new Set()): QuestionGroup[] {
  const groups: QuestionGroup[] = (requests ?? []).flatMap((r) => (r.questions?.length
    ? [{ id: r.id, kind: "request" as const, questions: r.questions, failed: false, createdAt: r.created_at }] : []));
  const ask = groups.length ? undefined : openAsk(messages);
  if (ask && !answered.has(questionsKey(ask.questions))) {
    groups.push({ ...ask, kind: "message", failed: false, createdAt: messages.find((m) => m.id === ask.id)?.created_at ?? "" });
  }
  for (const m of messages) {
    if (m.role !== "async-question" || !m.tool?.questions?.length) continue;
    const { id, state, open } = asyncState(m);
    if (open && id) groups.push({ id, kind: "async", questions: m.tool.questions, failed: state === "failed", createdAt: m.created_at });
  }
  return groups.sort((a, b) => time(a.createdAt) - time(b.createdAt));
}

// currentGroup keeps the group on screen while it is pending, so a new one
// never takes its place. folded holds the groups there were when the user folded
// the stack: it only opens by itself for a later one that stops the agent.
export function currentGroup(groups: QuestionGroup[], id: string, folded: readonly string[] | null): QuestionGroup | undefined {
  const opens = folded && opensFolded(groups, folded);
  return opens || groups.find((g) => g.id === id) || groups.find(isBlocking) || groups[0];
}

export const opensFolded = (groups: QuestionGroup[], folded: readonly string[]) => groups.find((g) => isBlocking(g) && !folded.includes(g.id));

// stepAnswer joins what the user chose, wrote and attached for one question.
export function stepAnswer(q: Question, picked: string[], text: string, hasFiles: boolean): string[] {
  const written = text.trim();
  if (written) return q.multi_select ? [...picked, written] : [written];
  if (picked.length) return q.multi_select ? picked : picked.slice(0, 1);
  return hasFiles ? ["(ver adjuntos)"] : [];
}

// sameAsyncQuestions compares the asynchronous questions of two message lists,
// the only messages the composer follows while the agent writes.
export function sameAsyncQuestions(a: Message[], b: Message[]): boolean {
  if (a === b) return true;
  const of = (ms: Message[]) => ms.filter((m) => m.role === "async-question");
  const x = of(a), y = of(b);
  return x.length === y.length && x.every((m, i) => m === y[i]);
}
