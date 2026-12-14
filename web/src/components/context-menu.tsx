import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export type ContextAction = { label: string; icon?: ReactNode; run?: () => void; content?: ReactNode; children?: ContextAction[]; disabled?: boolean; danger?: boolean; separated?: boolean };

type SubState = { label: string; actions: ContextAction[]; anchor: DOMRect };

// pointInTriangle checks whether p lies inside triangle (a, b, c) so diagonal
// mouse movement from a parent menu item toward its flyout submenu does not
// prematurely close the submenu when crossing sibling items.
function pointInTriangle(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) {
  const sign = (p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }) =>
    (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
  const d1 = sign(p, a, b), d2 = sign(p, b, c), d3 = sign(p, c, a);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

export function ContextMenu({ x, y, actions, onClose, label = "Acciones del item", submenuLabel = "Mover a estado" }: { x: number; y: number; actions: ContextAction[]; onClose: () => void; label?: string; submenuLabel?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const [sub, setSub] = useState<SubState | null>(null);
  const lastPos = useRef<{ x: number; y: number } | null>(null);
  const closeTimer = useRef<number | null>(null);
  const cancelClose = () => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  useLayoutEffect(() => {
    const node = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    const rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(4, Math.min(x, window.innerWidth - rect.width - 4))}px`;
    node.style.top = `${Math.max(4, Math.min(y, window.innerHeight - rect.height - 4))}px`;
    node.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!node.contains(target) && !subRef.current?.contains(target)) onClose();
    };
    // Close when what the menu was opened from scrolls away, not when some
    // other box scrolls (a chat following a reply scrolls all the time).
    const close = (e: Event) => {
      const t = e.target;
      if (e.type === "resize" || t === document || !(t instanceof Node) || !previous || t.contains(previous)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      cancelClose();
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      if (node.contains(document.activeElement) || subRef.current?.contains(document.activeElement)) previous?.focus();
    };
  }, [x, y, onClose]);

  useLayoutEffect(() => {
    if (!sub || !subRef.current) return;
    const el = subRef.current;
    const rect = el.getBoundingClientRect();
    const fitsRight = sub.anchor.right + 4 + rect.width <= window.innerWidth - 4;
    const left = fitsRight ? sub.anchor.right + 4 : Math.max(4, sub.anchor.left - rect.width - 4);
    const top = Math.max(4, Math.min(sub.anchor.top - 4, window.innerHeight - rect.height - 4));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [sub]);

  const panelClass = "fixed z-[100] max-h-[calc(100vh-8px)] w-64 max-w-[calc(100vw-8px)] overflow-auto rounded-md border border-slate-200 bg-white p-1 text-sm shadow-lg dark:border-border dark:bg-surface";
  const itemClass = (action: ContextAction, active = false) =>
    `flex w-full items-center gap-2.5 rounded px-3 py-2 text-left hover:bg-slate-100 focus:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-raised dark:focus:bg-raised ${active ? "bg-slate-100 dark:bg-raised" : ""} ${action.danger ? "text-red-700 dark:text-red-400" : ""}`;

  const openSub = (action: ContextAction, el: HTMLElement) => {
    cancelClose();
    if (!action.children) return;
    setSub({ label: action.label, actions: action.children, anchor: el.getBoundingClientRect() });
  };

  const aimingAtSub = (pt: { x: number; y: number }) => {
    if (!sub || !subRef.current || !lastPos.current) return false;
    const r = subRef.current.getBoundingClientRect();
    const edgeX = r.left >= sub.anchor.right ? r.left : r.right;
    return pointInTriangle(pt, lastPos.current, { x: edgeX, y: r.top - 12 }, { x: edgeX, y: r.bottom + 12 });
  };

  const scheduleCloseSub = (delay: number) => {
    if (!sub || closeTimer.current !== null) return;
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setSub(null);
    }, delay);
  };

  return createPortal(<>
    <div ref={ref} role="menu" aria-label={label}
      style={{ left: x, top: y }} className={panelClass}
      onMouseMove={(e) => { lastPos.current = { x: e.clientX, y: e.clientY }; }}
      onMouseLeave={() => { if (sub) scheduleCloseSub(200); }}
      onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => {
        const nodes = Array.from(ref.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'));
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          nodes[e.key === "Home" ? 0 : e.key === "End" ? nodes.length - 1 : (index + (e.key === "ArrowDown" ? 1 : -1) + nodes.length) % nodes.length]?.focus();
        } else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); onClose(); }
        else if (e.key === "ArrowRight" && actions[index]?.children) {
          e.preventDefault();
          openSub(actions[index], nodes[index]);
          requestAnimationFrame(() => subRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
        }
      }}>
      {actions.map((action) => <div key={action.label} className={action.separated ? "mt-1 border-t border-slate-200 pt-1 dark:border-border" : undefined}>
        {action.content ? <div onClick={onClose}>{action.content}</div> : <button role="menuitem" aria-haspopup={action.children ? "menu" : undefined} aria-expanded={action.children ? sub?.label === action.label : undefined}
          disabled={action.disabled} className={itemClass(action, sub?.label === action.label)}
          onMouseEnter={(e) => {
            if (action.children) {
              openSub(action, e.currentTarget);
            } else if (sub && aimingAtSub({ x: e.clientX, y: e.clientY })) {
              scheduleCloseSub(220);
            } else {
              cancelClose();
              setSub(null);
            }
          }}
          onClick={(e) => { if (action.children) openSub(action, e.currentTarget); else { onClose(); action.run?.(); } }}>
          {action.icon && <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center opacity-70">{action.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{action.label}</span>
          {action.children && <span aria-hidden="true" className="opacity-60">›</span>}
        </button>}
      </div>)}
    </div>
    {sub && <div ref={subRef} role="menu" aria-label={submenuLabel || sub.label}
      style={{ left: sub.anchor.right + 4, top: sub.anchor.top - 4 }} className={panelClass}
      onMouseEnter={cancelClose}
      onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => {
        const nodes = Array.from(subRef.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'));
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
          e.preventDefault();
          nodes[e.key === "Home" ? 0 : e.key === "End" ? nodes.length - 1 : (index + (e.key === "ArrowDown" ? 1 : -1) + nodes.length) % nodes.length]?.focus();
        } else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); onClose(); }
        else if (e.key === "ArrowLeft") {
          e.preventDefault();
          const parentIdx = actions.findIndex((a) => a.label === sub.label);
          setSub(null);
          if (parentIdx >= 0) ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[parentIdx]?.focus();
        }
      }}>
      {sub.actions.map((action) => <div key={action.label} className={action.separated ? "mt-1 border-t border-slate-200 pt-1 dark:border-border" : undefined}>
        {action.content ? <div onClick={onClose}>{action.content}</div> : <button role="menuitem"
          disabled={action.disabled} className={itemClass(action)}
          onClick={() => { onClose(); action.run?.(); }}>
          {action.icon && <span aria-hidden="true" className="grid size-4 shrink-0 place-items-center opacity-70">{action.icon}</span>}
          <span className="min-w-0 flex-1 truncate">{action.label}</span>
        </button>}
      </div>)}
    </div>}
  </>, document.body);
}
