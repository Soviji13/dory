import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "./ui";

// askConfirm replaces window.confirm with a dialog in the app's style. It
// resolves true when the action is confirmed and false otherwise.
export function askConfirm(message: string, action = "Aceptar"): Promise<boolean> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (ok: boolean) => { root.unmount(); host.remove(); resolve(ok); };
    root.render(<ConfirmDialog message={message} action={action} done={done} />);
  });
}

// askConfirmWithOption is like askConfirm with an optional checkbox; resolves
// null when cancelled, or { checked } when confirmed.
export function askConfirmWithOption(
  message: string,
  optionLabel: string,
  action = "Aceptar",
  defaultChecked = true,
): Promise<{ checked: boolean } | null> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (res: { checked: boolean } | null) => { root.unmount(); host.remove(); resolve(res); };
    root.render(<ConfirmOptionDialog message={message} optionLabel={optionLabel} action={action} defaultChecked={defaultChecked} done={done} />);
  });
}

// askPrompt asks the user for a single line of text in the app's dialog style.
// Resolves the trimmed value on submit, or null when cancelled.
export function askPrompt(message: string, initialValue = "", action = "Guardar"): Promise<string | null> {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (val: string | null) => { root.unmount(); host.remove(); resolve(val); };
    root.render(<PromptDialog message={message} initialValue={initialValue} action={action} done={done} />);
  });
}

function ConfirmDialog({ message, action, done }: { message: string; action: string; done: (ok: boolean) => void }) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Capture first so an open modal underneath does not close on the same Escape.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done(false); } };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); previous?.focus(); };
  }, [done]);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-2 sm:p-4" onClick={() => done(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={message} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-4 shadow-lg dark:bg-surface" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm">{message}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => done(false)}>Cancelar</Button>
          <Button autoFocus type="button" variant="danger" onClick={() => done(true)}>{action}</Button>
        </div>
      </div>
    </div>
  );
}

function ConfirmOptionDialog({
  message, optionLabel, action, defaultChecked, done,
}: {
  message: string; optionLabel: string; action: string; defaultChecked: boolean;
  done: (res: { checked: boolean } | null) => void;
}) {
  const [checked, setChecked] = useState(defaultChecked);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done(null); } };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); previous?.focus(); };
  }, [done]);
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-2 sm:p-4" onClick={() => done(null)}>
      <div role="alertdialog" aria-modal="true" aria-label={message} className="w-full max-w-sm space-y-4 rounded-lg bg-white p-4 shadow-lg dark:bg-surface" onClick={(e) => e.stopPropagation()}>
        <p className="text-sm">{message}</p>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="rounded border-zinc-300 dark:border-zinc-700" />
          <span>{optionLabel}</span>
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => done(null)}>Cancelar</Button>
          <Button autoFocus type="button" variant="danger" onClick={() => done({ checked })}>{action}</Button>
        </div>
      </div>
    </div>
  );
}

function PromptDialog({
  message, initialValue, action, done,
}: {
  message: string; initialValue: string; action: string; done: (val: string | null) => void;
}) {
  const [value, setValue] = useState(initialValue);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); done(null); } };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("keydown", onKey, true); previous?.focus(); };
  }, [done]);
  const submit = () => { const v = value.trim(); if (v) done(v); };
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/40 p-2 sm:p-4" onClick={() => done(null)}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={message}
        className="w-full max-w-sm space-y-4 rounded-lg bg-white p-4 shadow-lg dark:bg-surface"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); submit(); }}
      >
        <p className="text-sm font-medium">{message}</p>
        <input
          autoFocus
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-accent dark:border-zinc-700"
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => done(null)}>Cancelar</Button>
          <Button type="submit" disabled={!value.trim()}>{action}</Button>
        </div>
      </form>
    </div>
  );
}
