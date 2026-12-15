# ADR-062: Hilos y tareas

- Status: accepted
- Date: 2026-12-15

## Context

Una misma issue puede requerir varias entregas y un hilo puede producir cambios sin una tarea. Usar la rama o la PR de la tarea como contexto de todos los hilos confunde esas entregas.

## Decision

El hilo es la unidad mínima de trabajo y admite varias PRs identificadas por repositorio y número. Una tarea opcional agrupa hilos alrededor de un objetivo, su plan y, cuando procede, una issue de GitHub.

## Consequences

Los agentes vinculan cada PR a los hilos que participan en ella. La ficha distingue los enlaces del ciclo del hilo de la issue de la tarea. Según el [ADR-061](adr-061-ciclos-de-hilo.md), restaurar conserva el historial. Una entrega parcial no autoriza al agente a cerrar la issue ni a dar por terminada la tarea compartida.
