import { useEffect, useRef } from "react";
import { CaretLeft, CaretRight, CaretUp, Check, Question as QuestionIcon } from "@phosphor-icons/react";
import { type Message, type Question } from "../../api/client";
import { ErrorText } from "../../components/ui";
import { askQuestions, isAsk } from "./ask";
import { AnswerValue } from "./answer-value";
import { isBlocking, type QuestionGroup } from "./question-stack";
import type { QuestionStack } from "../composer/use-question-stack";

// The agent's questions are answered from the composer: QuestionPanel sits
// inside it with every pending call, one question at a time, and its text box
// gives the free answer.
// A question the harness asks natively (Claude's AskUserQuestion, Codex's
// requestUserInput) pauses the turn and the answers resolve its tool call.
// An asynchronous one (ask_user_async) does not, and travels on its own.
// The chat only shows the questions read-only, with their answers.

const primary = "inline-flex h-8 items-center rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 dark:disabled:bg-raised dark:disabled:text-muted";
const ghost = "inline-flex h-8 items-center rounded-full px-3 text-sm text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:text-text-secondary dark:hover:bg-raised";
const card = "rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-border dark:bg-surface";

const freeFormPrefix = /^optional free-form answer to:\s*/i;
export const cleanQuestionText = (text: string) => text.replace(freeFormPrefix, "").trim();

function Mark({ multi, on }: { multi: boolean; on: boolean }) {
  const b = "grid size-4 shrink-0 place-items-center border transition-colors";
  if (multi) return <span className={`${b} rounded ${on ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900" : "border-slate-300 dark:border-border-strong"}`}>{on && <Check weight="bold" className="size-3" />}</span>;
  return <span className={`${b} rounded-full ${on ? "border-slate-900 dark:border-white" : "border-slate-300 dark:border-border-strong"}`}>{on && <span className="size-2 rounded-full bg-slate-900 dark:bg-white" />}</span>;
}

function Header({ text, q, step, total }: { text: string; q?: Question; step?: number; total?: number }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-muted">
      <QuestionIcon className="size-4" />{text}
      {q?.header && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] dark:bg-raised">{q.header}</span>}
      {total !== undefined && total > 1 && <span className="ml-auto tabular-nums">{(step ?? 0) + 1}/{total}</span>}
    </div>
  );
}

// AnsweredQuestions lists the questions with the answers given, if any.
export function AnsweredQuestions({ questions, waiting, done, threadId }: { questions: Question[]; waiting?: boolean; done?: boolean; threadId?: string }) {
  return (
    <ul className="space-y-2 text-sm">
      {questions.map((x, i) => (
        <li key={i}>
          <p className="text-slate-700 dark:text-text-secondary">{cleanQuestionText(x.question)}</p>
          {x.answer?.length ? <AnswerValue answer={x.answer} threadId={threadId} />
            : waiting ? <p className="mt-0.5 text-xs text-slate-500 dark:text-muted">Esperando tu respuesta</p>
              : done && <p className="mt-0.5 text-xs italic text-slate-500 dark:text-muted">Sin respuesta</p>}
        </li>
      ))}
    </ul>
  );
}

// NativeQuestionCard is a question the harness asked as a tool: the chat
// shows it read-only, with the answers once they are in.
export function NativeQuestionCard({ m }: { m: Message }) {
  const questions = m.tool?.questions ?? [];
  const answered = questions.some((q) => q.answer?.length);
  const waiting = !answered && (m.status === "running" || m.status === "waiting");
  return (
    <div className={card}>
      <Header text="Pregunta del agente" q={questions.length === 1 ? questions[0] : undefined} />
      <AnsweredQuestions questions={questions} waiting={waiting} done={m.status === "done"} threadId={m.thread_id} />
    </div>
  );
}

const groupLabel = (g: QuestionGroup) => g.questions[0].header || cleanQuestionText(g.questions[0].question);

// QuestionPanel shows the pending questions on top of the composer, joined to
// it: one group at a time, with a tab for each when there are several. Options
// answer on click (or with their number); the text box gives any other answer.
export function QuestionPanel({ stack, onWrite }: { stack: QuestionStack; onWrite: () => void }) {
  const { groups, group, q, step, total, picked, last, busy, locked, answering } = stack;
  // The tab on screen stays in sight on phones, where they do not all fit.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => { tabs.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [group?.id]);
  if (!group || !q) return null;
  const multi = !!q.multi_select;
  const later = group.kind === "async";
  if (stack.folded) return (
    <button type="button" aria-expanded={false} onClick={() => stack.fold(false)}
      className="flex w-full items-center gap-2 rounded-t-3xl border-b border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 dark:border-border dark:text-muted dark:hover:bg-raised">
      <QuestionIcon className="size-4" />{groups.length === 1 ? "1 pregunta pendiente" : `${groups.length} preguntas pendientes`}
      <span className="ml-auto flex items-center gap-1">Mostrar<CaretUp className="size-3.5" /></span>
    </button>
  );
  const nav = "grid size-7 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 disabled:opacity-30 dark:text-muted dark:hover:bg-raised";
  return (
    <div className="border-b border-slate-200 dark:border-border">
      {groups.length > 1 && (
        <div ref={tabs} role="tablist" aria-label="Preguntas pendientes" className="flex gap-1.5 overflow-x-auto px-4 pt-3">
          {groups.map((g) => {
            const on = g.id === group.id;
            return (
              <button key={g.id} type="button" role="tab" aria-selected={on} disabled={busy} onClick={() => stack.select(g.id)} title={cleanQuestionText(g.questions[0].question)}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition disabled:opacity-50 ${on ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900" : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-border dark:text-text-secondary dark:hover:bg-raised"}`}>
                {isBlocking(g) && <span className="size-1.5 rounded-full bg-amber-500"><span className="sr-only">El agente espera:</span></span>}
                <span className="max-w-40 truncate">{groupLabel(g)}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="max-h-[45vh] overflow-y-auto px-4 pb-3 pt-3"
        onKeyDown={(e) => {
          const n = Number(e.key);
          if (!busy && n >= 1 && n <= (q.options?.length ?? 0) && !(e.target instanceof HTMLTextAreaElement)) {
            e.preventDefault();
            stack.choose(q.options![n - 1].label);
          }
        }}>
        <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-muted">
          <QuestionIcon className="size-4 shrink-0" />
          <span>{total > 1 ? `Pregunta ${step + 1} de ${total}` : "El agente te pregunta"}</span>
          {q.header && !(groups.length > 1 && q.header === groupLabel(group)) && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] dark:bg-raised">{q.header}</span>}
          <span className="ml-auto flex shrink-0 items-center gap-0.5">
            {group.failed ? <span className="text-red-600 dark:text-red-400">No se pudo enviar</span> : later ? "Puedes responder después" : groups.length > 1 && "El agente espera"}
            {total > 1 && <>
              <button type="button" className={nav} aria-label="Pregunta anterior" title="Anterior" disabled={step === 0 || busy} onClick={stack.back}><CaretLeft className="size-4" /></button>
              <button type="button" className={nav} aria-label="Pregunta siguiente" title="Siguiente" disabled={last || busy} onClick={stack.forward}><CaretRight className="size-4" /></button>
            </>}
          </span>
        </div>
        <p className="mb-1.5 text-[0.9375rem] font-medium text-slate-900 dark:text-white">{cleanQuestionText(q.question)}</p>
        {!!q.options?.length && (
          <div role={multi ? "group" : "radiogroup"} aria-label={cleanQuestionText(q.question)} className="-mx-2 space-y-0.5">
            {q.options.map((o, i) => {
              const on = picked.includes(o.label);
              return (
                <button key={o.label} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on} disabled={busy}
                  onClick={() => stack.choose(o.label)}
                  className={`flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-raised ${on ? "bg-slate-100 dark:bg-raised" : ""}`}>
                  <span className="grid size-5 shrink-0 place-items-center rounded-md border border-slate-300 text-[0.6875rem] tabular-nums text-slate-500 dark:border-border-strong dark:text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-slate-900 dark:text-white">{o.label}</span>
                    {o.description && <span className="block text-xs text-slate-500 dark:text-muted">{o.description}</span>}
                  </span>
                  {multi && <span className="pt-0.5"><Mark multi on={on} /></span>}
                </button>
              );
            })}
          </div>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {group.kind !== "message" && (later || !answering) && (
            <button type="button" className={ghost} disabled={locked} onClick={() => { stack.write(!answering); onWrite(); }}>
              {answering ? "Volver al mensaje" : q.options?.length ? "Otra respuesta" : "Escribir"}
            </button>
          )}
          {later ? <>
            <button type="button" className={ghost} disabled={locked} onClick={() => stack.fold(true)}>Ahora no</button>
            {(multi || stack.hasAnswer) && (
              <button type="button" className={primary} disabled={busy || !stack.hasAnswer} onClick={stack.confirm}>
                {!last ? "Siguiente" : group.failed ? "Reintentar" : "Responder"}
              </button>
            )}
          </> : <>
            <button type="button" className={ghost} disabled={busy} onClick={stack.cancel}>Cancelar</button>
            {multi ? (
              <button type="button" className={primary} disabled={busy} onClick={stack.confirm}>
                {stack.hasAnswer ? (last ? "Responder" : "Siguiente") : (last ? "Enviar sin responder" : "Omitir")}
              </button>
            ) : total > 1 && (
              <button type="button" className={ghost} disabled={busy} onClick={stack.skip}>
                {last ? "Enviar sin responder" : "Omitir"}
              </button>
            )}
          </>}
        </div>
        <ErrorText error={stack.error} />
      </div>
    </div>
  );
}

// QuestionCard is a question asked through Dory's ask_user (older threads and
// harnesses without native questions). The chat shows it read-only; the
// composer answers it and the answers arrive as the next user message.
export function QuestionCard({ m }: { m: Message }) {
  const asked = isAsk(m) ? askQuestions(m) : m.tool?.questions ?? [];
  const questions: Question[] = asked.length ? asked : [{ question: m.text }];
  return (
    <div className={card}>
      <Header text="Pregunta del agente" q={questions.length === 1 ? questions[0] : undefined} />
      <AnsweredQuestions questions={questions} threadId={m.thread_id} />
    </div>
  );
}
