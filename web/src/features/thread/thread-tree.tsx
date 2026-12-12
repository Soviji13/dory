import { CaretRight,ChatCircle,Check,CheckCircle,CircleDashed,CloudSlash,Question,XCircle } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useRef,useState } from "react";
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

function ParentReference({ t, project, disclosure }: { t: Thread; project?: Project; disclosure: ReactNode }) {
  const chat = threadMode(t) === "chat";
  const label = <>
    {chat ? <ChatCircle className="size-4 shrink-0" /> : <ProjectIcon project={project} className="size-4 shrink-0" />}
    <span className="max-w-[35%] truncate text-slate-500 dark:text-muted">{chat ? "Chat" : project?.name ?? "Sin proyecto"}</span>
    <span className="text-slate-400">/</span>
    <span className="min-w-0 truncate font-medium">{t.title || "Hilo"}</span>
  </>;
  const style = "flex h-8 items-center gap-1.5 pl-9 pr-2.5 text-[0.8125rem]";
  return <div className="relative rounded-lg transition-colors hover:bg-slate-100 dark:hover:bg-raised/60">
    {disclosure}
    {t.state_stale ? <div className={style}>{label}</div> :
      <Link to="/threads/$threadId" params={{ threadId: t.id }} className={style}>{label}</Link>}
  </div>;
}

export function ThreadTree({ group, project, attention, limit, setLimit, row, measure, index }: {
  group: ThreadGroup; project?: Project; attention: boolean;
  limit?: number; setLimit: (n: number) => void;
  row: (t: Thread, child: boolean, disclosure?: ReactNode) => ReactNode;
  measure?: (el: HTMLElement | null) => void; index?: number;
}) {
  const { parent, full, children } = group;
  const { visible } = childPage(children.length, attention, limit);
  const open = visible > 0;
  const arrow = useRef<HTMLButtonElement>(null);
  // Keep the current page mounted only until the closing transition finishes.
  const [closing, setClosing] = useState(0);
  const page = childPage(children.length, attention, open ? visible : closing);
  // Bound the whole stagger even when attention shows hundreds of rows.
  const last = page.visible - 1 + Number(page.more > 0);
  const step = Math.min(42, 220 / Math.max(1, last));
  const timing = (index: number) => ({
    "--delay": `${(open ? index : last - index) * step}ms`,
  } as CSSProperties);
  const toggle = () => {
    setClosing(open && window.matchMedia("(prefers-reduced-motion: no-preference)").matches ? visible : 0);
    setLimit(open ? 0 : attention ? Infinity : pageSize);
  };
  const label = `${open ? "Plegar" : "Desplegar"} subagentes de ${parent.title || "Hilo"}`;
  const disclosure = children.length > 0 ? (
    <button type="button" ref={arrow} aria-expanded={open} aria-label={label} onClick={toggle}
      className={`absolute left-1 z-10 grid size-7 cursor-pointer place-items-center text-slate-500 dark:text-muted ${full ? "top-1.5" : "top-0.5"}`}>
      <CaretRight weight="bold" className={`size-3.5 motion-safe:transition-transform motion-safe:duration-200 ${open ? "rotate-90" : ""}`} />
    </button>
  ) : null;
  return <li ref={measure} data-index={index}>
    {full ? row(parent, false, disclosure) : <ParentReference t={parent} project={project} disclosure={disclosure} />}
    {children.length > 0 && <>
      <div className="thread-reveal" inert={open} style={timing(0)}>
        <div>
          <button type="button" aria-expanded={false} aria-label={label}
            onClick={() => { arrow.current?.focus({ preventScroll: true }); toggle(); }}
            className="thread-fork flex h-9 w-full cursor-pointer items-center gap-2 pr-2 text-xs text-slate-500 dark:text-muted">
            {children.slice(0, pageSize).map(t => <ChildStatus key={t.id} t={t} icon />)}
            {children.length > pageSize && <span className="ml-auto">+{children.length - pageSize}</span>}
          </button>
        </div>
      </div>
      <ul className="thread-children" inert={!open}
        onAnimationEnd={e => {
          // The top row is the last one to collapse.
          if (!open && e.animationName === "thread-collapse" && e.target === e.currentTarget.firstElementChild) setClosing(0);
        }}>
        {children.slice(0, page.visible).map((t, i) => (
          <li key={t.id} style={timing(i)}>
            <div className="thread-fork">{row(t, true)}</div>
          </li>
        ))}
        {page.more > 0 && <li style={timing(page.visible)}>
          <div className="thread-fork">
            <button type="button" className="h-9 w-full cursor-pointer text-left text-xs text-slate-500 dark:text-muted"
              onClick={() => setLimit(visible + page.more)}>Mostrar {page.more} más</button>
          </div>
        </li>}
      </ul>
    </>}
  </li>;
}
