import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Question as QuestionIcon } from "@phosphor-icons/react";
import type { Message, Question } from "../../api/types.gen.js";
import { qk } from "../../api/queries/keys";
import { useAnswerQuestion } from "../../api/queries/threads";
import { ErrorText } from "../../components/ui";
import { asyncDraftAnswers, asyncState, type AsyncDraft } from "./ask";

const stateLabel: Record<string, string> = {
  dispatching: "Enviando",
  queued: "En cola",
  delivered: "Entregada",
  failed: "No se pudo enviar",
  uncertain: "Entrega sin confirmar",
  cancelled: "Cancelada",
};

// Drafts outlive the card: changing thread unmounts it.
const drafts = new Map<string, AsyncDraft[]>();

const primary = "inline-flex h-8 items-center rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 dark:disabled:bg-raised dark:disabled:text-muted";

// AsyncQuestionCard is a question the agent did not stop for. It is answered
// in place, apart from the composer, which stays free.
export function AsyncQuestionCard({ m, threadId }: { m: Message; threadId: string }) {
  const questions = m.tool?.questions ?? [];
  const { id, state, open } = asyncState(m);
  const [draft, setDraft] = useState<AsyncDraft[]>(() => drafts.get(id) ?? questions.map((q) => ({ picked: q.answer ?? [], text: "" })));
  const qc = useQueryClient();
  const reply = useAnswerQuestion(threadId, id, () => "", {
    onSuccess: () => drafts.delete(id),
    // A conflict shows the answer that won.
    onSettled: () => qc.invalidateQueries({ queryKey: qk.thread(threadId) }),
  });
  const editable = open && !!threadId && !reply.isPending && !reply.isSuccess;
  const change = (i: number, next: AsyncDraft) => {
    const all = questions.map((_, j) => (j === i ? next : draft[j] ?? { picked: [], text: "" }));
    drafts.set(id, all);
    setDraft(all);
  };
  const answers = asyncDraftAnswers(questions, draft);
  return (
    <div data-message className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-border dark:bg-surface">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-muted">
        <QuestionIcon className="size-4" />Pregunta del agente
        <span className="ml-auto" role="status">{state === "open" ? "Puedes responder después" : stateLabel[state]}</span>
      </div>
      <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (editable && answers) reply.mutate({ answers, files: [] }); }}>
        {questions.map((q, i) => <Field key={i} q={q} editable={editable} value={draft[i] ?? { picked: [], text: "" }} onChange={(v) => change(i, v)} />)}
        {open && !!threadId && (
          <div className="flex justify-end">
            <button type="submit" className={primary} disabled={!editable || !answers}>{state === "failed" ? "Reintentar" : "Responder"}</button>
          </div>
        )}
      </form>
      <ErrorText error={reply.error} />
    </div>
  );
}

function Field({ q, value, editable, onChange }: { q: Question; value: AsyncDraft; editable: boolean; onChange: (v: AsyncDraft) => void }) {
  const toggle = (label: string) => {
    if (!q.multi_select) onChange({ picked: [label], text: "" });
    else onChange({ ...value, picked: value.picked.includes(label) ? value.picked.filter((x) => x !== label) : [...value.picked, label] });
  };
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 font-medium text-slate-900 dark:text-white">
        {q.header && <span className="mr-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] dark:bg-raised">{q.header}</span>}
        {q.question}
      </legend>
      {!editable ? (
        !!q.answer?.length && <p className="flex items-start gap-1.5 whitespace-pre-wrap font-medium text-slate-900 dark:text-white"><Check weight="bold" className="mt-1 size-3.5 shrink-0" />{q.answer.join(", ")}</p>
      ) : (
        <div className="space-y-1">
          {q.options?.map((o) => {
            const on = value.picked.includes(o.label);
            return (
              <button key={o.label} type="button" aria-pressed={on} onClick={() => toggle(o.label)}
                className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors hover:bg-slate-100 dark:hover:bg-raised ${on ? "border-slate-900 bg-slate-100 dark:border-white dark:bg-raised" : "border-slate-200 dark:border-border"}`}>
                <span className="min-w-0 flex-1">
                  <span className="block text-slate-900 dark:text-white">{o.label}</span>
                  {o.description && <span className="block text-xs text-slate-500 dark:text-muted">{o.description}</span>}
                </span>
                {on && <Check weight="bold" className="mt-1 size-3.5 shrink-0" />}
              </button>
            );
          })}
          <textarea rows={1} aria-label={`Respuesta libre: ${q.question}`} placeholder={q.options?.length ? "Otra respuesta" : "Tu respuesta"} value={value.text}
            onChange={(e) => onChange({ picked: q.multi_select ? value.picked : [], text: e.target.value })}
            className="w-full resize-y rounded-lg border border-slate-200 bg-transparent px-2.5 py-1.5 dark:border-border" />
        </div>
      )}
    </fieldset>
  );
}
