import type { Thread } from "../../api/types.gen.js";

export type ThreadGroup = {
  id: string;
  parent: Thread;
  full: boolean;
  children: Thread[];
};

export function childPriority(t: Thread) {
  if (t.status === "waiting") return 0;
  if (t.status === "error") return 1;
  if (t.status === "working") return 2;
  return t.unread ? 3 : 4;
}

// Rows already belong to one section and are ordered by pin and recency.
// A missing parent (e.g. outside the query limit) must never hide a child.
export function groupThreads(rows: Thread[], lookup: ReadonlyMap<string, Thread>) {
  const groups = new Map<string, ThreadGroup>();
  for (const t of rows) {
    const parent = (t.parent_id && lookup.get(t.parent_id)) || t;
    let group = groups.get(parent.id);
    if (!group) {
      group = { id: parent.id, parent, full: false, children: [] };
      groups.set(parent.id, group);
    }
    if (t.id === parent.id) group.full = true;
    else group.children.push(t);
  }
  for (const g of groups.values()) g.children.sort((a, b) => childPriority(a) - childPriority(b));
  return { items: [...groups.values()], count: rows.length };
}

export const pageSize = 5;
export function childPage(total: number, attention: boolean, limit?: number) {
  const visible = Math.min(total, limit ?? (attention ? total : 0));
  return { visible, more: visible ? Math.min(pageSize, total - visible) : 0 };
}
