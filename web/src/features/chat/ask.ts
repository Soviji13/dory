import type { Attachment, Message, Question } from "../../api/types.gen.js";

// isAsk is a call to Dory's ask_user (Claude names it mcp__dory__ask_user,
// OpenCode dory_ask_user, Codex tool "ask_user"): the chat shows it as a question card.
export const isAsk = (m: Message) =>
  m.role === "tool" && !!m.tool && (m.tool.tool === "ask_user" || /(^|[_:/])ask_user$/.test(m.tool.name));

// askQuestions reads the questions of an ask_user call from its arguments.
export function askQuestions(m: Message): Question[] {
  try {
    const a = JSON.parse(m.tool?.input ?? "{}");
    const qs: Question[] = (a.questions ?? []).map((q: Question & { multiSelect?: boolean }) => ({
      ...q,
      multi_select: q.multi_select ?? q.multiSelect,
    }));
    // A lone "question" repeated in "questions" keeps the richer entry (header, options).
    return a.question && !qs.some((q) => q.question === a.question) ? [{ question: a.question }, ...qs] : qs;
  } catch {
    return [];
  }
}

function isQuestionOpen(m: Message): boolean {
  if (m.tool?.questions?.some((q) => q.answer?.length)) return false;
  return !m.status || m.status === "running" || m.status === "waiting";
}

// openAsk finds a question asked through Dory's ask_user that is still
// waiting: the call is running and nothing the user sent came after it. An
// answered or cancelled call has finished, since ask_user returns the answers itself.
export function openAsk(messages: Message[]): { id: string; questions: Question[] } | undefined {
  const viaTool = messages.some(isAsk);
  let open: Message | undefined;
  for (const m of messages) {
    if (m.role === "user") {
      open = undefined;
    } else if (isAsk(m)) {
      open = m.status === "running" || m.status === "waiting" ? m : undefined;
    } else if (m.role === "question") {
      if (!isQuestionOpen(m)) open = undefined;
      else if (!viaTool) open = m;
    }
  }
  if (!open) return undefined;
  const asked = isAsk(open) ? askQuestions(open) : open.tool?.questions ?? [];
  return { id: open.id, questions: asked.length ? asked : [{ question: open.text }] };
}

// askAnswerText writes the answers to an ask_user call as one user message.
export const askAnswerText = (questions: Question[], answers: string[][]) =>
  questions
    .map((q, i) => `${questions.length > 1 ? `**${q.header || q.question}**\n` : ""}${answers[i]?.length ? answers[i].join(", ") : "(sin respuesta)"}`)
    .join("\n\n");

// isAsyncAskCall is the tool call of ask_user_async: its card is a message of
// its own, so the call only shows when it failed.
export const isAsyncAskCall = (m: Message) =>
  m.role === "tool" && !!m.tool && m.status !== "failed" && (m.tool.tool === "ask_user_async" || /(^|[_:/])ask_user_async$/.test(m.tool.name));

// asyncState reads the card of an asynchronous question; open ones and failed
// deliveries can be answered.
export function asyncState(m: Message): { id: string; state: string; open: boolean } {
  const state = String(m.params?.state ?? "open");
  return { id: String(m.params?.request_id ?? ""), state, open: state === "open" || state === "failed" };
}

export type AsyncDraft = { picked: string[]; text: string; files?: Attachment[]; uploading?: boolean };

// asyncDraftAnswers is what a draft sends, or nothing while a question is left.
export function asyncDraftAnswers(questions: Question[], draft: AsyncDraft[]): string[][] | undefined {
  const answers = questions.map((q, i) => {
    // Files alone are an answer; the server writes their paths after it.
    const text = draft[i]?.text.trim() || (draft[i]?.files?.length && !draft[i]?.picked.length ? "(ver adjuntos)" : "");
    const picked = draft[i]?.picked ?? [];
    if (q.multi_select) return text ? [...picked, text] : picked;
    return text ? [text] : picked.slice(0, 1);
  });
  return questions.length && !draft.some((d) => d?.uploading) && answers.every((a) => a.length) ? answers : undefined;
}

const attachmentFooter = "\n\nFicheros adjuntos (léelos desde su ruta):\n";

// splitAnswer separates what the user wrote from the files listed after it.
// Only a complete footer at the end counts: anything else is the user's text.
export function splitAnswer(answer: string): { text: string; files: { id: string; name: string }[] } {
  const at = answer.lastIndexOf(attachmentFooter);
  if (at < 0) return { text: answer, files: [] };
  const lines = answer.slice(at + attachmentFooter.length).split("\n");
  const files = lines.flatMap((line) => {
    const m = /^- .*[\\/](run-[a-z0-9]+-[0-9]+)-[^\\/]* \((.*)\)$/.exec(line);
    return m ? [{ id: m[1], name: m[2] }] : [];
  });
  if (files.length !== lines.length) return { text: answer, files: [] };
  const text = answer.slice(0, at).trim();
  return { text: text === "(ver adjuntos)" ? "" : text, files };
}

// asyncEditable says whether a card takes an answer now. A sent answer blocks it
// until its state moves; a delivery that failed can be retried.
export const asyncEditable = (state: string, sending: boolean, sent: boolean) =>
  (state === "failed" && !sending) || (state === "open" && !sending && !sent);

// draftFromAnswer rebuilds what the user had chosen, written and attached from
// a stored answer, so a retry sends exactly what the card shows.
export function draftFromAnswer(q: Question): AsyncDraft {
  const labels = new Set((q.options ?? []).map((o) => o.label));
  const parts = (q.answer ?? []).map(splitAnswer);
  const texts = parts.map((p) => p.text).filter(Boolean);
  return {
    picked: texts.filter((t) => labels.has(t)),
    text: texts.filter((t) => !labels.has(t)).join(", "),
    files: parts.flatMap((p) => p.files).map((f) => ({ ...f, path: "", mime: imageMime(f.name) })),
  };
}

function imageMime(name: string): string {
  const ext = /\.(png|jpe?g|webp|gif|avif|svg)$/i.exec(name)?.[1]?.toLowerCase();
  if (!ext) return "application/octet-stream";
  return `image/${ext === "jpg" ? "jpeg" : ext === "svg" ? "svg+xml" : ext}`;
}
