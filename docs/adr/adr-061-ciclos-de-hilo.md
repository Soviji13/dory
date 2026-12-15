# ADR-061: Ciclos de trabajo por hilo

- Status: accepted
- Date: 2026-12-15

## Context

Una tarea puede agrupar hilos con entregas independientes. Usar una única PR de la tarea para archivar un hilo o retirar su worktree puede afectar a trabajo pendiente.

## Decision

El nodo propietario aplica la política de `internal/domain/cycle` a los enlaces de cada hilo. Restaurar actualiza `cycle_started_at` junto con el estado de archivo en la malla. La fecha de finalización de la PR se conserva en la caché local, separada de la fecha de consulta.

## Consequences

El tablero agrega las entregas por repositorio y número, incluidas las de hilos archivados. Las referencias de ciclos anteriores permanecen en el historial. El archivado manual conserva sus controles y la limpieza automática exige un ciclo terminado. Sin una fecha de finalización fiable la automatización espera.
