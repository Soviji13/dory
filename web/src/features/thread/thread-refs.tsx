import { CheckCircle,CircleDashed,GitMerge,GitPullRequest,RadioButton,XCircle,type Icon } from "@phosphor-icons/react";
import { useEffect,useRef,useState } from "react";
import { useGithubDetail,useGithubOverview } from "../../api/queries/github";
import { useBoard } from "../../api/queries/hooks";
import { HoverCard } from "../../components/tooltip";

// A pull request or issue tied to a thread through its task, with its state.
export type GhRef = { kind: "pull" | "issue"; number: number; title: string; state: string; repo?: string };

const LOOK: Record<string, { icon: Icon; tone: string; label: string }> = {
  "pull:open": { icon: GitPullRequest, tone: "text-green-600 dark:text-green-400", label: "Abierta" },
  "pull:draft": { icon: GitPullRequest, tone: "text-slate-400", label: "Borrador" },
  "pull:merged": { icon: GitMerge, tone: "text-purple-600 dark:text-purple-400", label: "Mergeada" },
  "pull:closed": { icon: GitPullRequest, tone: "text-red-600 dark:text-red-400", label: "Cerrada" },
  "issue:open": { icon: RadioButton, tone: "text-green-600 dark:text-green-400", label: "Abierta" },
  "issue:completed": { icon: CheckCircle, tone: "text-purple-600 dark:text-purple-400", label: "Completada" },
  "issue:not_planned": { icon: XCircle, tone: "text-slate-400", label: "No planificada" },
  "issue:closed": { icon: CheckCircle, tone: "text-purple-600 dark:text-purple-400", label: "Cerrada" },
};
const look = (r: GhRef) => LOOK[`${r.kind}:${r.state}`] ?? { icon: CircleDashed, tone: "text-slate-400", label: "Desconocido" };

// A task shares its issue. Each thread only shows PRs from its own cycle.
export function useThreadRefs() {
  const board = useBoard("", { refetchInterval: 30_000 });
  const threads = useBoard("", { refetchInterval: 30_000 }, true);
  const gh = useGithubOverview({ staleTime: 60_000, retry: false });
  const byThread = new Map<string, GhRef[]>();
  const issues = new Map<string, GhRef>();
  for (const c of [...(board.data?.cards ?? []), ...(threads.data?.cards ?? [])]) {
    const number = c.issue_number ?? (c.source === "github" ? c.number : null);
    if (number) {
      const open = gh.data?.issues.find(i => i.number === number && (!c.repo || i.repo === c.repo));
      issues.set(c.id, {kind:"issue", number, repo:c.repo, title:open?.title ?? c.title, state:c.external_state ?? (open ? "open" : gh.data ? "closed" : "")});
    }
    for (const p of c.pulls) for (const id of p.thread_ids ?? []) {
      const refs = byThread.get(id) ?? [];
      if (!refs.some(r => r.repo === p.repo && r.number === p.number)) refs.push({kind:"pull", number:p.number, repo:p.repo, title:p.title ?? "", state:p.state});
      byThread.set(id, refs);
    }
  }
  return (id: string, taskId: string | null) => {
    const issue = taskId && issues.get(taskId);
    const refs = byThread.get(id) ?? [];
    return issue ? [...refs,issue] : refs;
  };
}

export function ThreadRefs({ refs, listVisible }: { refs: GhRef[]; listVisible: boolean }) {
  const pulls = refs.filter(r => r.kind === "pull");
  const label = pulls.map(r => `${r.repo}#${r.number} · ${look(r).label}`).join("\n");
  return <>
    {pulls.length > 1 && (
      <span title={label} aria-label={`${pulls.length} pull requests`}
        className="inline-flex shrink-0 items-center gap-0.5 text-[0.6875rem] tabular-nums text-slate-500 dark:text-muted">
        <GitPullRequest aria-hidden className="size-3.5" />+{pulls.length}
      </span>
    )}
    {refs.filter(r => r.kind === "issue" || pulls.length === 1).map(r =>
      <RefChip key={`${r.kind}-${r.repo}-${r.number}`} r={r} listVisible={listVisible} />)}
  </>;
}

// RefChip shows the reference and reveals its title on hover.
export function RefChip({ r, listVisible }: { r: GhRef; listVisible: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const { icon: Glyph, tone, label } = look(r);
  const isPull = r.kind === "pull";
  const labelKind = isPull ? "PR" : "Issue";
  const kind = isPull ? "pulls" : "issues";
  const repo = r.repo ?? "";
  const needsTitle = !r.title && !!repo;
  useEffect(() => {
    if (!listVisible || !needsTitle || !chip.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(chip.current);
    return () => observer.disconnect();
  }, [listVisible, needsTitle]);

  const detail = useGithubDetail(repo, kind, r.number, {
    enabled: needsTitle && (Boolean(anchor) || (listVisible && inView)),
    staleTime: 60_000,
    retry: false,
  });
  const title = r.title || (isPull ? detail.data?.pull?.title : detail.data?.issue?.title);
  return (
    <span ref={chip} onPointerEnter={(e) => setAnchor(e.currentTarget)} onPointerLeave={() => setAnchor(null)} aria-label={`${labelKind} #${r.number} · ${label}`}
      className={`inline-flex shrink-0 items-center gap-0.5 text-[0.6875rem] tabular-nums ${tone}`}>
      <Glyph className="size-3.5" />#{r.number}
      {anchor && (
        <HoverCard key={title ?? ""} anchor={anchor}>
          {/* One line inside the tooltip bubble: state icon, number and title. */}
          <div className="flex max-w-80 items-center gap-2">
            <Glyph className={`size-3.5 shrink-0 ${tone}`} />
            <span className="shrink-0 font-semibold tabular-nums">#{r.number}</span>
            {title && <span className="min-w-0 truncate">{title}</span>}
          </div>
        </HoverCard>
      )}
    </span>
  );
}
