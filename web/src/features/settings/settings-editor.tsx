import { EDITOR_ZOOM_MAX, EDITOR_ZOOM_MIN, useEditorFollowProject, useEditorShowInSidebar, useEditorZoom } from "../../lib/files/editor-settings";

export function EditorSettings() {
  const [showInSidebar, setShowInSidebar] = useEditorShowInSidebar();
  const [followProject, setFollowProject] = useEditorFollowProject();
  const [editorZoom, setEditorZoom] = useEditorZoom();
  const fill = ((editorZoom - EDITOR_ZOOM_MIN) / (EDITOR_ZOOM_MAX - EDITOR_ZOOM_MIN)) * 100;

  return (
    <div className="space-y-3 p-4">
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-border">
        <div className="min-w-0">
          <span className="block text-sm font-medium">Mostrar el Editor en la barra lateral</span>
          <span className="block text-xs text-slate-500 dark:text-muted">Si lo desactivas, desaparece el acceso directo del rail y del menú Más. La ruta /editor sigue disponible.</span>
        </div>
        <input
          type="checkbox"
          checked={showInSidebar}
          onChange={(event) => setShowInSidebar(event.target.checked)}
          className="size-4 shrink-0 rounded border-slate-300 accent-accent dark:border-border-strong"
        />
      </label>
      <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-border">
        <div className="min-w-0">
          <span className="block text-sm font-medium">Seguir al proyecto actual</span>
          <span className="block text-xs text-slate-500 dark:text-muted">Al cambiar de proyecto con el selector global, el editor abre automáticamente ese proyecto. Si lo desactivas, el editor conserva su propio proyecto y solo cambia cuando eliges otro desde su botón de volver.</span>
        </div>
        <input
          type="checkbox"
          checked={followProject}
          onChange={(event) => setFollowProject(event.target.checked)}
          className="size-4 shrink-0 rounded border-slate-300 accent-accent dark:border-border-strong"
        />
      </label>
      <div className="max-w-sm space-y-2 rounded-lg border border-slate-200 px-3 py-2.5 dark:border-border">
        <label htmlFor="editor-zoom" className="flex items-center text-sm font-medium">
          Zoom del editor
          <span className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600 dark:bg-raised dark:text-muted">{editorZoom}%</span>
        </label>
        <input
          id="editor-zoom"
          type="range"
          min={EDITOR_ZOOM_MIN}
          max={EDITOR_ZOOM_MAX}
          step={5}
          value={editorZoom}
          onChange={(event) => setEditorZoom(Number(event.target.value))}
          className="ui-range w-full"
          style={{ "--fill": `${fill}%` } as React.CSSProperties}
        />
        <div className="flex justify-between text-[11px] text-slate-400 dark:text-muted">
          <span>{EDITOR_ZOOM_MIN}%</span>
          <button type="button" className="hover:text-slate-700 dark:hover:text-white" onClick={() => setEditorZoom(100)}>100%</button>
          <span>{EDITOR_ZOOM_MAX}%</span>
        </div>
        <p className="text-xs text-slate-500 dark:text-muted">Tamaño del texto en el editor de archivos (hilos y proyecto). Se aplica al momento y se guarda en este navegador.</p>
      </div>
    </div>
  );
}
