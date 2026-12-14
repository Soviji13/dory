import { CaretRight, GitMerge, GitPullRequest } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { Components } from "react-markdown";
import { useGithubOverview } from "../../api/queries/github";
import { useBoard } from "../../api/queries/hooks";
import { githubRoute, RefLink } from "../../components/refs";

type Node = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[] };
const content = (node: Node) => node.children?.filter(n => n.type !== "text" || n.value?.trim()) ?? [];
const labelOf = (node: Node): string => node.value ?? node.children?.map(labelOf).join("") ?? "";

// Only replace complete references. A list with commentary, nested items or
// other destinations keeps its Markdown layout and inline links.
function standalone(node: Node) {
  while (["li", "p", "strong", "em"].includes(node.tagName ?? "")) {
    const parts = content(node);
    if (parts.length !== 1) return;
    node = parts[0];
  }
  const href = node.properties?.href;
  if (node.tagName !== "a" || typeof href !== "string" || node.children?.some(n => n.tagName === "img")) return;
  const route = githubRoute(href);
  if (route?.kind !== "pulls") return;
  const label = labelOf(node).trim();
  const title = label === href ? "" : label.replace(new RegExp(`^(?:PR\\s*)?#${route.number}(?!\\d)\\s*[-–—:·]?\\s*`, "i"), "");
  return { route, title };
}

type Reference = NonNullable<ReturnType<typeof standalone>>;
const states: Record<string, [string, string]> = {
  draft: ["Borrador", "text-slate-500 dark:text-slate-400"],
  open: ["Abierta", "text-emerald-700 dark:text-emerald-400"],
  merged: ["Fusionada", "text-purple-700 dark:text-purple-400"],
  closed: ["Cerrada", "text-red-700 dark:text-red-400"],
};

function PullGroup({ items }: { items: Reference[] }) {
  // Subscribe to existing live data without fetching PRs for old messages.
  const board = useBoard("", { enabled: false });
  const overview = useGithubOverview({ enabled: false });
  return <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white font-sans dark:divide-border dark:border-border dark:bg-surface">
    {items.map(({ route, title }, index) => {
      const repo = `${route.owner}/${route.repo}`;
      const matches = (p: { repo: string; number: number }) => p.number === Number(route.number) && p.repo.toLowerCase() === repo.toLowerCase();
      const open = overview.data?.pulls?.find(matches);
      const saved = board.data?.cards?.find(c => c.pulls?.some(matches))?.pulls.find(matches);
      const state = open ? open.draft ? "draft" : "open" : saved?.state;
      const [status, tone] = states[state ?? ""] ?? ["", "text-accent dark:text-accent-text"];
      const Icon = state === "merged" ? GitMerge : GitPullRequest;
      const heading = title || open?.title || saved?.title;
      return <Link key={index} to="/github/$owner/$repo/$kind/$number" params={route}
        className="group flex min-h-14 items-center gap-3 px-3 py-2.5 transition-colors hover:bg-slate-50 hover:!no-underline focus-visible:outline-offset-[-3px] active:bg-slate-100 dark:hover:bg-raised dark:active:bg-raised">
        <Icon aria-hidden className={`size-5 shrink-0 ${tone}`} weight="bold" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-xs leading-5">
            <span className="shrink-0 font-semibold tabular-nums">#{route.number}</span>
            <span className="truncate text-slate-500 dark:text-muted" title={repo}>{repo}</span>
            {status && <span className={`ml-auto shrink-0 font-medium ${tone}`}>{status}</span>}
          </span>
          {heading && <span className="mt-0.5 block text-sm font-medium leading-5 text-slate-900 [overflow-wrap:anywhere] dark:text-text">{heading}</span>}
        </span>
        <CaretRight aria-hidden className="size-4 shrink-0 text-slate-400 group-hover:text-current" />
      </Link>;
    })}
  </div>;
}

export const answerLinks: Components = {
  ul: ({ node, ...props }) => {
    const items = node ? content(node).map(standalone) : [];
    return items.length && items.every(item => item !== undefined) ? <PullGroup items={items} /> : <ul {...props} />;
  },
  p: ({ node, ...props }) => {
    const item = node && standalone(node);
    return item ? <PullGroup items={[item]} /> : <p {...props} />;
  },
  a: props => {
    const route = githubRoute(props.href);
    if (route?.kind !== "pulls") return <RefLink {...props} />;
    return <RefLink {...props} className="rounded-md bg-indigo-50 px-1 py-0.5 font-medium dark:bg-indigo-400/10">
      <GitPullRequest aria-hidden className="mr-1 inline size-[0.9em] align-[-0.08em]" />
      {props.children === props.href ? `#${route.number}` : props.children}
    </RefLink>;
  },
};
