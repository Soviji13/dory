import type { Thread } from "../../api/types.gen.js";

export type RollupState =
  | "attention-waiting"
  | "attention-error"
  | "working"
  | "waiting-subagents"
  | "idle";

export type ThreadRollup = {
  thread: Thread;
  state: RollupState;
  hasActiveChildren: boolean;
};

type ChildFlags = {
  waiting: boolean;
  error: boolean;
  working: boolean;
  count: number;
};

function rootOf(t: Thread, lookup: ReadonlyMap<string, Thread>): Thread {
  let cur = t;
  const seen = new Set<string>([cur.id]);
  while (cur.parent_id) {
    const parent = lookup.get(cur.parent_id);
    if (!parent || seen.has(parent.id)) break;
    seen.add(parent.id);
    cur = parent;
  }
  return cur;
}

export function rollupPriority(state: RollupState): number {
  if (state === "attention-waiting") return 0;
  if (state === "attention-error") return 1;
  if (state === "working" || state === "waiting-subagents") return 2;
  return 3;
}

export function isAttentionState(state: RollupState): boolean {
  return state === "attention-waiting" || state === "attention-error";
}

export function isActiveState(state: RollupState): boolean {
  return state !== "idle";
}

// rollupThreads computes the effective state of each root thread by rolling up
// active subagent states (attention and working) into their root parent.
// Subagents themselves are not returned as sidebar rows.
export function rollupThreads(
  activeThreads: Thread[],
  lookup: ReadonlyMap<string, Thread>,
  needsAttention: (t: Thread) => boolean,
): Map<string, ThreadRollup> {
  const childrenByRoot = new Map<string, ChildFlags>();

  for (const t of activeThreads) {
    if (!t.parent_id) continue;
    const root = rootOf(t, lookup);
    if (root.id === t.id) continue;
    let flags = childrenByRoot.get(root.id);
    if (!flags) {
      flags = { waiting: false, error: false, working: false, count: 0 };
      childrenByRoot.set(root.id, flags);
    }
    flags.count += 1;
    if (needsAttention(t)) {
      if (t.status === "waiting") flags.waiting = true;
      else if (t.status === "error") flags.error = true;
    }
    if (t.status === "working") flags.working = true;
  }

  const result = new Map<string, ThreadRollup>();
  for (const t of activeThreads) {
    if (t.parent_id) continue;
    const flags = childrenByRoot.get(t.id);
    let state: RollupState = "idle";
    if ((needsAttention(t) && t.status === "waiting") || flags?.waiting) {
      state = "attention-waiting";
    } else if ((needsAttention(t) && t.status === "error") || flags?.error) {
      state = "attention-error";
    } else if (t.status === "working") {
      state = "working";
    } else if (flags?.working) {
      state = "waiting-subagents";
    }
    result.set(t.id, {
      thread: t,
      state,
      hasActiveChildren: (flags?.count ?? 0) > 0,
    });
  }

  return result;
}
