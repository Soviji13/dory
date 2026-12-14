import { ArrowCounterClockwise, Check, CheckCircle, Clock, GitMerge, GitPullRequest, LinkBreak, Warning, X, XCircle } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useGithubAct, useGithubDetail } from "../../api/queries/github";
import { qk } from "../../api/queries/keys";
import type { CardPull } from "../../api/types.gen";
import { githubRoute } from "../../components/refs";

const actions = {
  ready: { label: "Marcar para revisión", Icon: CheckCircle },
  draft: { label: "Pasar a borrador", Icon: GitPullRequest },
  merge: { label: "Fusionar", Icon: GitMerge },
  close_pull: { label: "Cerrar sin fusionar", Icon: X },
  reopen_pull: { label: "Reabrir", Icon: ArrowCounterClockwise },
};
type Action = keyof typeof actions;
const plainButton = "grid size-6 shrink-0 place-items-center hover:text-slate-900 disabled:opacity-40 dark:hover:text-white";
const button = `${plainButton} rounded-md hover:bg-slate-200 dark:hover:bg-white/10`;

export function ThreadPull({ pr, history, onUnlink }: { pr: CardPull; history: boolean; onUnlink?: () => void }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState<Action>();
  const route = githubRoute(`https://github.com/${pr.repo}/pull/${pr.number}`);
  // Terminal PRs can be absent from the open overview. Only load visible rows.
  const detail = useGithubDetail(pr.repo, "pulls", pr.number, {
    enabled: !!route && !pr.title, staleTime: 60_000, retry: false,
  });
  const full = detail.data?.pull;
  const title = pr.title || full?.title || pr.repo;
  const state = pr.state === "unknown" && full ? (full.draft ? "draft" : full.state.toLowerCase()) : pr.state;
  const merged = state === "merged", closed = state === "closed", draft = state === "draft";
  const Glyph = merged ? GitMerge : GitPullRequest;
  const tone = merged ? "text-purple-500" : closed ? "text-red-500" : state === "open" ? "text-emerald-500" : "text-slate-400";
  const status = merged ? "Fusionada" : closed ? "Cerrada" : draft ? "Borrador" : state === "open" ? "Abierta" : "Sin estado";
  const ci = pr.ci || full?.ci;
  const conflict = (pr.mergeable || full?.mergeable) === "CONFLICTING";
  const changes = (pr.review_decision || full?.review_decision) === "CHANGES_REQUESTED";
  const failed = pr.ci_failed || full?.ci_failed || ci === "FAILURE" || ci === "ERROR";
  const pending = pr.ci_pending || full?.ci_pending || ci === "PENDING" || ci === "EXPECTED";
  const checks = conflict || changes ? { Icon: Warning, label: conflict ? "Conflictos" : "Cambios solicitados", tone: "text-orange-500" }
    : failed ? { Icon: XCircle, label: "CI fallido", tone: "text-red-500" }
    : pending ? { Icon: Clock, label: "CI en curso", tone: "text-amber-500" }
    : ci === "SUCCESS" ? { Icon: CheckCircle, label: "CI correcto", tone: "text-emerald-500" } : null;
  const options: Action[] = [];
  if (!history && route) {
    if (closed) options.push("reopen_pull");
    if (draft || state === "open") {
      options.push(draft ? "ready" : "draft");
      if (!draft && !conflict && !changes && !failed && !pending) options.push("merge");
      options.push("close_pull");
    }
  }
  const act = useGithubAct<Action>(pr.repo, "pulls", pr.number, type => ({ type }), {
    onSuccess: async () => {
      await Promise.all([qk.board(), qk.card(), qk.github(), qk.githubDetail(pr.repo, "pulls", pr.number)]
        .map(queryKey => qc.invalidateQueries({ queryKey })));
    },
  });
  const heading = <><Glyph aria-label={status} className={`mt-0.5 size-4 shrink-0 ${tone}`} />
    <span className="line-clamp-2 min-w-0 break-words text-sm font-medium leading-5">{title}</span></>;
  const link = "flex items-start gap-2.5";
  return <div className="px-4 py-1.5 hover:bg-slate-50 dark:hover:bg-raised">
    {route ? <Link to="/github/$owner/$repo/$kind/$number" params={route} title={title}
      className={`${link} hover:underline`}>{heading}</Link> : <div className={link}>{heading}</div>}
    <div className="ml-[1.625rem] flex min-h-6 items-center gap-2 text-xs text-slate-500 dark:text-muted">
      <span className="tabular-nums" title={`${pr.repo} · ${status}`}>#{pr.number}</span>
      {checks && <span title={checks.label}><checks.Icon aria-label={checks.label} className={`size-3.5 ${checks.tone}`} /></span>}
      {history && <span>Historial</span>}
      <div className="ml-auto flex items-center">
        {confirm && options.includes(confirm) ? <>
          <button type="button" className="flex items-center gap-1 rounded px-1 py-1 font-medium hover:bg-slate-200 dark:hover:bg-white/10"
            onClick={() => { act.mutate(confirm); setConfirm(undefined); }}>
            <Check className="size-3.5" />¿{actions[confirm].label}?
          </button>
          <button type="button" className={plainButton} aria-label="Cancelar" onClick={() => setConfirm(undefined)}><X weight="regular" className="size-3.5" /></button>
        </> : options.map(type => {
          const { Icon, label } = actions[type];
          return <button key={type} type="button" title={label} aria-label={`${label} #${pr.number}`} disabled={act.isPending}
            className={type === "close_pull" ? plainButton : button} onClick={() => { act.reset(); setConfirm(type); }}><Icon weight={type === "close_pull" ? "regular" : undefined} className="size-3.5" /></button>;
        })}
        {onUnlink && <button type="button" title="Desvincular del hilo" aria-label={`Desvincular #${pr.number} del hilo`}
          className={button} onClick={onUnlink}><LinkBreak className="size-3.5" /></button>}
      </div>
    </div>
    {act.error && <p role="alert" className="ml-[1.625rem] break-words text-xs text-red-500">{act.error.message}</p>}
  </div>;
}
