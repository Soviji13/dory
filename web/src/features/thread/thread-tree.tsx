import { CaretRight,ChatCircle,Check,CheckCircle,CircleDashed,CloudSlash,Question,XCircle } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useRef } from "react";
import type { CSSProperties,ReactNode } from "react";
import type { Project,Thread } from "../../api/client";
import { ModelLogo } from "../../components/model-logo";
import { ProjectIcon } from "../../components/project-icon";
import { threadMode } from "../../thread-mode";
import { childPage,childPriority,pageSize,type ThreadGroup } from "./thread-groups";
import "./thread-tree.css";

const states = [
  ["Te necesita", "text-yellow-500", Question],
  ["Error", "text-red-500", XCircle],
  ["En marcha", "text-blue-500", CircleDashed],
  ["Terminado", "text-emerald-500", CheckCircle],
  ["Leído", "text-slate-400", Check],
  ["Sin conexión", "text-slate-400", CloudSlash],
] as const;

export function ChildStatus({ t, icon = false }: { t: Thread; icon?: boolean }) {
  const [label, color, Status] = states[t.state_stale ? 5 : childPriority(t)];
  if (!icon) return <Status role="img" aria-label={label} className={`size-3.5 shrink-0 ${color}`} weight="bold" />;
  return (
    <span className="relative" role="img" aria-label={`${t.title}, ${t.model || t.provider}, ${label}`}>
      <ModelLogo driver={t.provider} model={t.model} />
      <span className={`absolute -right-0.5 -top-0.5 size-2 rounded-full bg-current ring-2 ring-slate-50 dark:ring-canvas ${color}`} />
    </span>
  );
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
  const arrow = useRef<HTMLButtonElement>(null);
  const toggle = () => setLimit(open ? 0 : attention ? Infinity : pageSize);
  const label = `${open ? "Plegar" : "Desplegar"} subagentes de ${parent.title || "Hilo"}`;
  return <li ref={measure} data-index={index}>
    <div className={children.length ? "relative pl-8" : undefined}>
      {children.length > 0 && <button type="button" ref={arrow} aria-expanded={open} aria-label={label}
        onClick={toggle} className={`absolute left-1 grid size-7 cursor-pointer place-items-center text-slate-500 dark:text-muted ${full ? "top-1.5" : "top-0.5"}`}>
        <CaretRight weight="bold" className={`size-3.5 ${open ? "rotate-90" : ""}`} />
      </button>}
      {full ? row(parent, false) : <ParentReference t={parent} project={project} />}
    </div>
    {children.length > 0 && <>
      {!open && <button type="button" aria-expanded={false} aria-label={label}
        onClick={() => { arrow.current?.focus({ preventScroll: true }); toggle(); }}
        className="thread-fork flex h-9 w-full cursor-pointer items-center gap-2 pr-2 text-xs text-slate-500 dark:text-muted">
        {children.slice(0, pageSize).map(t => <ChildStatus key={t.id} t={t} icon />)}
        {children.length > pageSize && <span className="ml-auto">+${children.length - pageSize}</span>}
      </button>}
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
