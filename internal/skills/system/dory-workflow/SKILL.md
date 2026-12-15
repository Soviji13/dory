---
name: dory-workflow
description: "How to work in a thread with Dory (MCP server `dory`): register it, plan it, read and save memories, hand it over and close it with few calls. Use for any feature, fix or task in a project that Dory tracks, or to resume one."
version: 10
---

# Dory workflow

Dory tracks projects, tasks, plans and memories, and the user follows them in its interface. Keep that state in Dory, never in files. Every Dory call must answer something the next step needs; never call Dory just to load context.

## Model

| Entity | What it is |
|---|---|
| Thread | Smallest unit of work. It can stand alone or belong to one task. Link each PR to the thread doing the work. |
| Task | An optional shared goal grouping threads, a plan and at most one GitHub issue. `stage` is `inbox`, `ready`, `validating`, `done` or `cancelled`; `description` holds the goal, the scope and how to test it. |
| Column | The kanban state. Dory derives it from threads, `stage`, plans, issue state and relevant PRs. Never set it directly. |
| Plan | One Markdown document per task. Write it with `plan_write`, change it with `plan_edit`. Only the user accepts it. |
| Memory | A durable decision or lesson. `scope` is `project`, `global` or `node`; `kind` is `decision`, `lesson` or `context`; it has a short `title`. |

Task `stage` is independent from the pull request's `draft`/`open` state: a task can be finished and ready for user review (`stage: "validating"`) while its PR is still in `draft`, or stopped mid-way with a `draft` PR without being ready to validate.

If the work needs a state or field that does not exist, ask the user; do not encode it some other way.

## 1. Start with what you have

- In a Dory thread, the session instructions carry a card with the thread, folder, branch, project, repository and linked task. Trust it; do not call `session_start`, `list_tasks` or `recall` to start.
- Outside a Dory thread, or without a project in the card, call `session_start` once with the repository path. It returns an index, not contents.

## 2. Register the work

1. Work in the current thread. A question, investigation or PR does not by itself require a task. Follow project tracking rules. Reuse the linked task when it covers the goal.
2. When a task is needed, search by known issue URL or keywords first. Link an existing goal with `ensure_thread_task(task_id)`. For an existing GitHub issue without a tracked task use `ensure_thread_task(issue_number)`. For a new internal goal use `ensure_thread_task(title, description)`.
3. Use `create_issue` for a new GitHub issue. It can promote an internal task or link a new task to an unassigned thread. If the task already has an issue, a new issue gets a separate task and the thread keeps its original assignment. Keep the issue on the task shared by all contributing threads. Write the shared plan with `plan_write` or `plan_edit` once the task is linked.
4. Use `create_pull` to open a PR on the current thread. For an existing PR or one opened with gh, use `link_pull(repo, number)` if missing. Identify PRs by repository and number. A thread can have several PRs and several threads can share a PR. Avoid the legacy task field `pr_number`.
5. Restoring a thread starts a new cycle. Earlier links remain historical. Use the thread card for current links. `list_pulls` can include earlier cycles. Do not relink historical PRs just because they appear there.

## 3. Ask the user

When a decision belongs to the user, ask with `ask_user` from the Dory MCP: one to four questions, each with a short header and two to four options; the user can always answer freely. The thread waits for the answer. Do not leave questions as loose text at the end of a turn.

When the user can answer later while you keep working on independent steps, ask with `ask_user_async`: it returns at once and the answer arrives later as a message of the user. Its result only confirms publication: never assume an answer, poll for it, repeat the question with `ask_user` or do work that depends on it. When nothing independent is left, end the turn and leave the question open.

- Restarting a machine needs approval first: `ask_user`.
- Choosing a resolution while you research independent alternatives can wait: `ask_user_async`.

When you need a password, sudo password, token, API key, PIN or 2FA code, ask with `request_secret`, never in the chat. You get file paths, not values: read a file only inside the command that uses it (`sudo -S -p '' cmd < "$file"`, `tool --token "$(cat "$file")"`) and never print it.

## 4. Memory: read on demand, write rarely

- Read with `recall(query, project_id)` only before a design decision, when you touch an area with known history, or when something behaves unexpectedly. `recall(id)` reads one memory in full.
- Save with `remember(kind, title, content)` only a `decision` the user agreed that outlasts the task, or a `lesson` you verified that the code and its history do not show.
- Do not save what the code, the task, the plan or the pull request already record: no progress, file lists or commit summaries. Keep content short.
- The same title in the same scope updates that memory. Fix a stale one with `remember(id, ...)`.

## 5. Write when the work changes state

Use the answer of each write as its confirmation; do not read it back.

| Moment | Call |
|---|---|
| Scope agreed or changed | `save_task(id, description)` |
| Existing issue to attach to an internal task | `save_task(id, issue_number)` |
| Blocked by another task | `add_task_dependency` |
| Whole task finished & verified | `save_task(id, stage: "validating")` |
| Whole task abandoned | `save_task(id, stage: "cancelled")` |

Use a plain issue reference for partial work. Reserve `Closes #N` for the PR completing the shared goal.

## 6. Pull requests, hand over and close

- When implementing on a branch/worktree, create the pull request in **draft** mode (`draft: true`) by default and keep pushing updates there. Do **not** mark a draft PR as ready for review unless the user explicitly asks you to.
- When the entire linked task is finished and verified, make sure the task description says how to test it, call `save_task(id, stage: "validating")`, and tell the user. For a partial delivery, report the thread result and leave the shared stage unchanged.
- Do **not** set `stage: "validating"` if you stopped mid-way, hit an error, were told to pause, or are waiting on a question: leave the current stage as-is so the user knows it is not finished yet.
- If the user asks for an independent check, start one subagent with the `single-test-run` skill.
- Let Dory evaluate auto-archive per thread. It requires the option enabled, an idle thread, no pending PRs in its current cycle, at least one merge and a final completion after the last user activity.
- A merge or archive alone does not establish that the shared goal is complete. Leave PR and issue completion to Dory. For internal tasks without PRs, use `save_task(id, stage: "done")` after the user confirms the whole goal.

## Dory diagnostics

Use `dory_diagnostics` for node status and recent failures. Only when the user explicitly requests a screenshot of their own Dory interface, use `dory_screenshot` for the originating window. Its visible contents can be private.

## Other Dory tools

- Long-running processes (dev servers, watchers): `start_service`, `stop_service`.
- Passwords, tokens and other private values: `request_secret`.
- Charts, diagrams, tables or mockups shown in the chat: check the page with `html_preview`, then show it with `render_html`.
- Generated or local images shown in the chat: call `show_image(path, title)` instead of linking a `file://` path.
- Subagents: `subagent_spawn`; do not poll, the child's end wakes you.
- The shared browser: `browser_open` for a URL, `browser_show` to reveal an existing tab. Clients choose the layout unless the user asks for `floating=true` or the side panel (`floating=false`). Android devices: `device_*`.
