import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Question as QuestionIcon } from "@phosphor-icons/react";
import type { Message, Question } from "../../api/types.gen.js";
import { qk } from "../../api/queries/keys";
import { useAnswerQuestion } from "../../api/queries/threads";
import { ErrorText } from "../../components/ui";
import { api } from "../../api/client";
import { useComposerFiles } from "../composer/composer-files";
import { AnswerValue } from "./answer-value";
import { asyncDraftAnswers, asyncEditable, asyncState, draftFromAnswer, type AsyncDraft } from "./ask";

const stateLabel: Record<string, string> = {
  dispatching: "Enviando",
  queued: "En cola",
  delivered: "Entregada",
  failed: "No se pudo enviar",
  uncertain: "Entrega sin confirmar",
  cancelled: "Cancelada",
  history: "Del historial",
};

// Drafts outlive the card: changing thread unmounts it.
const drafts = new Map<string, { stored: string; draft: AsyncDraft[] }>();

const primary = "inline-flex h-8 items-center rounded-full bg-slate-900 px-4 text-sm font-medium text-white transition hover:bg-slate-700 disabled:bg-slate-200 disabled:text-slate-400 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 dark:disabled:bg-raised dark:disabled:text-muted";

// AsyncQuestionCard is a question the agent did not stop for. It is answered
// in place, apart from the composer, which stays free.
export function AsyncQuestionCard({ m, threadId }: { m: Message; threadId: string }) {
  const questions = m.tool?.questions ?? [];
  const { id, state, open } = asyncState(m);
  // A draft belongs to the stored answer it started from: when that changes,
  // here or on another client, the card starts again from it.
  const stored = JSON.stringify(questions.map((q) => q.answer ?? []));
  const start = () => (drafts.get(id)?.stored === stored ? drafts.get(id)!.draft : questions.map(draftFromAnswer));
  const [local, setLocal] = useState(() => ({ stored, draft: start() }));
  if (local.stored !== stored) setLocal({ stored, draft: start() });
  const draft = local.draft;
  const qc = useQueryClient();
  const reply = useAnswerQuestion(threadId, id, () => "", {
    onSuccess: () => drafts.delete(id),
    // A conflict shows the answer that won.
    onSettled: () => qc.invalidateQueries({ queryKey: qk.thread(threadId) }),
  });
  const editable = !!threadId && asyncEditable(state, reply.isPending, reply.isSuccess);
  const change = (i: number, patch: Partial<AsyncDraft>) => setLocal((current) => {
    const all = questions.map((_, j) => {
      const value = current.draft[j] ?? { picked: [], text: "" };
      return j === i ? { ...value, ...patch } : value;
    });
    drafts.set(id, { stored: current.stored, draft: all });
    return { stored: current.stored, draft: all };
  });
  const answers = asyncDraftAnswers(questions, draft);
  return (
    <div data-message className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-border dark:bg-surface">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-muted">
        <QuestionIcon className="size-4" />Pregunta del agente
        <span className="ml-auto" role="status">{state === "open" ? "Puedes responder después" : stateLabel[state]}</span>
      </div>
      <form className="space-y-3 text-sm" onSubmit={(e) => { e.preventDefault(); if (editable && answers) reply.mutate({ answers, files: draft.map((d) => (d.files ?? []).map((f) => f.id)) }); }}>
        {questions.map((q, i) => <Field key={`${i}:${local.stored}`} q={q} threadId={threadId} editable={editable} value={draft[i] ?? { picked: [], text: "" }} onChange={(patch) => change(i, patch)} />)}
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

function Field({ q, threadId, value, editable, onChange }: { q: Question; threadId: string; value: AsyncDraft; editable: boolean; onChange: (patch: Partial<AsyncDraft>) => void }) {
  // Each question has its own files: pasted, dropped or picked inside it.
  const attach = useComposerFiles((file) => api.upload(threadId, file), {
    initial: value.files,
    previewUrl: (a) => api.attachmentUrl(threadId, a.id),
  });
  const report = useRef(onChange);
  report.current = onChange;
  useEffect(() => {
    report.current({ files: attach.files.flatMap((f) => (f.done ? [f.done] : [])), uploading: attach.uploading });
  }, [attach.files, attach.uploading]);
  const toggle = (label: string) => {
    if (!q.multi_select) onChange({ picked: [label], text: "" });
    else onChange({ picked: value.picked.includes(label) ? value.picked.filter((x) => x !== label) : [...value.picked, label] });
  };
  return (
    <fieldset className="min-w-0" {...(editable ? attach.formProps : {})}>
      <legend className="mb-1.5 font-medium text-slate-900 dark:text-white">
        {q.header && <span className="mr-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[0.6875rem] dark:bg-raised">{q.header}</span>}
        {q.question}
      </legend>
      {!editable ? (
        !!q.answer?.length && <AnswerValue answer={q.answer} threadId={threadId} />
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
          {attach.tray}
          <div className="flex items-start gap-1.5">
          <textarea rows={1} aria-label={`Respuesta libre: ${q.question}`} placeholder={q.options?.length ? "Otra respuesta" : "Tu respuesta"} value={value.text}
            onChange={(e) => onChange(q.multi_select || !e.target.value ? { text: e.target.value } : { picked: [], text: e.target.value })}
            className="w-full resize-y rounded-lg border border-slate-200 bg-transparent px-2.5 py-1.5 dark:border-border" />
          {attach.attachButton}
          </div>
        </div>
      )}
    </fieldset>
  );
}
