import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Card, CardPull } from "../../api/types.gen";
import { githubRoute } from "../../components/refs";
import { MarkReadyButton, MergeButton, ThreadDot } from "./task-card";

const labels: Record<string,string> = { merged:"Fusionada", open:"Abierta", draft:"Borrador", closed:"Cerrada", unknown:"Sin estado" };
const states: Record<string,string> = { working:"Trabajando", waiting:"Necesita respuesta", error:"Error", idle:"En pausa" };
const key = (p: CardPull) => p.repo + "#" + p.number;

function PullRow({p, actions}: {p: CardPull; actions: boolean}) {
  const route = githubRoute(p.url || `https://github.com/${p.repo}/pull/${p.number}`);
  const issue = p.state==="merged" || p.state==="closed" ? "" : p.mergeable === "CONFLICTING" ? "Conflictos" : p.ci_failed || p.ci === "FAILURE" || p.ci === "ERROR" ? "CI fallido" : p.review_decision === "CHANGES_REQUESTED" ? "Cambios solicitados" : "";
  const text = <><span className="font-medium">{key(p)}</span> {p.title}</>;
  return <div className="flex flex-wrap items-center gap-2 py-2 text-xs">
    {route ? <Link to="/github/$owner/$repo/$kind/$number" params={route} className="min-w-24 flex-1 truncate hover:underline" title={p.title}>{text}</Link> : text}
    <span className={issue ? "text-orange-600" : "text-slate-500 dark:text-muted"}>{issue || labels[p.state]}</span>
    {actions && route && p.state === "draft" && <MarkReadyButton pull={p} />}
    {actions && route && !!p.url && p.state === "open" && !issue && !p.ci_pending && !["PENDING","EXPECTED"].includes(p.ci ?? "") && (p.review_decision === "APPROVED" || (!p.review_decision && !p.review_requests?.length)) && <MergeButton pull={p} />}
  </div>;
}

export function TaskWork({c, tab}: {c: Card; tab: string}) {
  const [repo,setRepo] = useState("");
  const [state,setState] = useState("");
  const [thread,setThread] = useState("");
  const all = [...c.threads,...(c.archived_threads ?? [])];
  const history = tab === "Historial";
  const pulls = history ? c.history ?? [] : c.pulls;
  if (tab === "PRs") {
    const filtered = pulls.filter(p => (!repo || repo === p.repo) && (!state || p.state === state) && (!thread || p.thread_ids?.includes(thread)));
    return <section className="space-y-3">
      <div className="flex flex-wrap gap-2 text-xs [&>select]:max-w-full [&>select]:rounded-md [&>select]:border [&>select]:border-slate-200 [&>select]:p-1.5 dark:[&>select]:border-border dark:[&>select]:bg-raised">
        <select aria-label="Repositorio" value={repo} onChange={e=>setRepo(e.target.value)}><option value="">Repositorios</option>{[...new Set(pulls.map(p=>p.repo))].map(r=><option key={r}>{r}</option>)}</select>
        <select aria-label="Estado" value={state} onChange={e=>setState(e.target.value)}><option value="">Estados</option>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="Hilo" value={thread} onChange={e=>setThread(e.target.value)}><option value="">Todos los hilos</option>{all.map(t=><option key={t.id} value={t.id}>{t.title || t.id}</option>)}</select>
      </div>
      {!filtered.length && <p className="text-sm text-slate-500">Sin PRs para estos filtros.</p>}
      <div className="divide-y divide-slate-200 dark:divide-border">{filtered.map(p=><PullRow key={key(p)} p={p} actions />)}</div>
    </section>;
  }
  const threads = history ? all.filter(t=>t.archived_at || pulls.some(p=>p.thread_ids?.includes(t.id))) : all;
  return <section className="divide-y divide-slate-200 dark:divide-border">
    {!threads.length && <p className="text-sm text-slate-500">{history ? "Sin ciclos anteriores." : "Aún no hay hilos."}</p>}
    {threads.map(t=>{
      const list = [...pulls, ...(history && t.archived_at ? c.pulls : [])].filter(p=>p.thread_ids?.includes(t.id));
      return <details key={t.id} className="py-2">
        <summary className="cursor-pointer text-sm">
          <span className="inline-flex w-[calc(100%-1.5rem)] items-center gap-2 align-middle">
            <ThreadDot t={t} />
            <Link to="/threads/$threadId" params={{threadId:t.id}} className="min-w-0 flex-1 truncate font-medium hover:underline" title={t.title}>{t.title || "Abrir hilo"}</Link>
            <span className="text-xs text-slate-500 dark:text-muted">{t.archived_at ? "Archivado" : states[t.status] ?? t.status}</span>
            {!!list.length && <span className="text-xs tabular-nums">{list.filter(p=>p.state==="merged").length}/{list.length} PRs</span>}
          </span>
        </summary>
        <div className="pl-5 pt-2">{!list.length && <span className="text-xs text-slate-500">Sin PRs en este ciclo</span>}{list.map(p=><PullRow key={key(p)} p={p} actions={!history && !t.archived_at} />)}</div>
      </details>;
    })}
  </section>;
}
