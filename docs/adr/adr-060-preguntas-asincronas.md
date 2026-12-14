# ADR-060 Preguntas asíncronas con entrega según la sesión

- Status: accepted
- Date: 2026-12-14

## Context

Algunas preguntas pueden responderse mientras el agente sigue trabajando. `ask_user` y las preguntas nativas bloqueantes dejan el hilo esperando y viven lo que dura el proceso del proveedor. Codex publica además preguntas propias sin detener el turno.

## Decision

Las preguntas asíncronas se guardan en `thread_questions`, separadas de las solicitudes bloqueantes: no ponen el hilo en espera y sobreviven al turno y al reinicio. La tarjeta del chat se deriva de esa fila. El actor del hilo decide la vía al recibir la respuesta, no al publicar la pregunta: dentro del turno que preguntó si la sesión implementa `harness.AsyncAnswerReceiver`; si no, como un turno nuevo o en la cola del hilo. Un envío sin acuse queda como incierto y no se repite. Iniciar un turno no cuenta como entrega: hace falta una señal del proveedor (salida del modelo o el acuse de `turn/start`); sin ella la pregunta queda fallida si consta que no salió, o incierta. La historia guardada de Codex reconstruye tarjetas de solo lectura y concilia sus respuestas sin enviar nada. Una respuesta nunca para un turno, y detener el hilo cancela las que estuvieran en cola.

## Consequences

Un adaptador nuevo funciona por la cola sin cambios. La entrega directa solo se activa donde hay un acuse comprobable:

| Proveedor | Versión revisada | Vía con el turno activo |
| --- | --- | --- |
| Codex | 0.177.4 | `turn/steer` con `expectedTurnId`; las preguntas propias usan su sobre de respuesta |
| OpenCode | 2.5.1 | Bandeja de la sesión con `delivery: steer` e ID idempotente; lo no consumido se retira al acabar el turno |
| Claude Code | 2.1.346 | Cola: escribir en `stdin` no demuestra admisión |
| Antigravity y ACP | protocolo ACP | Cola: no hay una segunda entrada concurrente garantizada |
