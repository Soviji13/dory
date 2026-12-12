import { CaretRight,ChatCircle } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { CSSProperties,ReactNode } from "react";
import type { Project,Thread } from "../../api/client";
import { ModelLogo } from "../../components/model-logo";
import { ProjectIcon } from "../../components/project-icon";
import { threadMode } from "../../thread-mode";
import { childPage,childPriority,pageSize,type ThreadGroup } from "./thread-groups";
import "./thread-tree.css";

const states = [
  ["Te necesita", "bg-yellow-500"],
  ["Error", "bg-red-500"],
  ["En marcha", "bg-blue-500"],
  ["Terminado", "bg-emerald-500"],
  ["Leído", "bg-slate-400"],
];

export function ChildStatus({ t, icon = false }: { t: Thread; icon?: boolean }) {
  const [label, color] = t.state_stale ? ["Sin conexión", "bg-slate-400"] : states[childPriority(t)];
  const dot = <span className={`size-2 shrink-0 rounded-full ${color} ${icon ? "absolute -right-0.5 -top-0.5 ring-2 ring-slate-50 dark:ring-canvas" : ""}`} />;
  return icon ? (
    <span className="relative" role="img" aria-label={`${t.title}, ${t.model || t.provider}, ${label}`}>
      <ModelLogo driver={t.provider} model={t.model} />{dot}
    </span>
  ) : <span className="inline-flex items-center gap-1.5 text-[0.6875rem]">{dot}{label}</span>;
}

function ParentReference({ t, project }: { t: Thread; project?: Project }) {
  const chat = threadMode(t) === "chat";
  const label = <>
    {chat ? <ChatCircle className="size-4 shrink-0" /> : <ProjectIcon project={project} className="size-4 shrink-0" />}
    <span className="max-w-[35%] truncate text-slate-500 dark:text-muted">{chat ? "Chat" : project?.name ?? "Sin proyecto"}</span>
    <span className="text-slate-400">/</span>
    <span className="min-w-0 truncate font-medium">{t.title || "Hilo"}</span>
  </>;
  const style = "flex items-center gap-1.5 px-2.5 pt-1.5 text-[0.8125rem]";
  return t.state_stale ? <div className={style}>{label}</div> :
    <Link to="/threads/$threadId" params={{ threadId: t.id }} className={style}>{label}</Link>;
}

export function ThreadTree({ group, project, attention, limit, setLimit, row, measure, index }: {
  group: ThreadGroup; project?: Project; attention: boolean;
  limit?: number; setLimit: (n: number) => void;
  row: (t: Thread, child: boolean) => ReactNode;
  measure?: (el: HTMLElement | null) => void; index?: number;
}) {
  const { parent, full, children } = group;
  const { visible, more } = childPage(children.length, attention, limit);
  const open = visible > 0;
  return <li ref={measure} data-index={index}>
    {full ? row(parent, false) : <ParentReference t={parent} project={project} />}
    {children.length > 0 && <>
      <button type="button" aria-expanded={open}
        aria-label={`${open ? "Plegar" : "Desplegar"} subagentes de ${parent.title || "Hilo"}`}
        onClick={() => setLimit(open ? 0 : attention ? Infinity : pageSize)}
        className="thread-fork flex h-9 w-full cursor-pointer items-center gap-2 pr-2 text-xs text-slate-500 dark:text-muted">
        {children.slice(0, pageSize).map(t => <ChildStatus key={t.id} t={t} icon />)}
        <span className="ml-auto">{children.length > pageSize && `+${children.length - pageSize}`}</span>
        <CaretRight className={open ? "rotate-90" : ""} />
      </button>
      {open && <div className="thread-children"><ul>
        {children.slice(0, visible).map((t, i) => (
          <li key={t.id} className="thread-fork" style={{ "--delay": `${i % pageSize * 20}ms` } as CSSProperties}>
            {row(t, true)}
          </li>
        ))}
        {more > 0 && <li className="thread-fork">
          <button type="button" className="h-9 w-full cursor-pointer text-left text-xs text-slate-500 dark:text-muted"
            onClick={() => setLimit(visible + more)}>Mostrar {more} más</button>
        </li>}
      </ul></div>}
    </>}
  </li>;
}
