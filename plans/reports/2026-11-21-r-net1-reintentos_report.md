# R-NET1: reintentos en las llamadas HTTP entre workflows

Plan: `ROBUSTEZ-PENDIENTES`, Fase B1. Fecha: 2026-11-21. Estado: **tabla aprobada por el usuario el 2026-11-21.** Pasos 1 y 2 implementados en el repo (pendientes de subir y probar); pasos 3 y 4 implementados en el repo el 2026-11-21 (splitter subido a n8n y probado con S23 y S24 el 2026-11-21; `dataFAST` beta 0.0.12 también subido; regresión S08, S01, S20, S05 y S16 en verde). Cambio respecto a la tabla: la fila 1 incluye `Code_CheckDispatchFailures`, que aborta tras 3 fallos seguidos de `HTTP_SendToSplitter`, porque sin él un splitter caído se sondearía indefinidamente (D07).

## Problema

Ninguna llamada HTTP entre workflows reintenta, y un fallo de red aborta la ejecución que llama. Hubo cortes transitorios («The connection to the server was closed unexpectedly») el 2026-11-16 que tumbaron S11 y S16 (ver R-NET1 en [design-decisions.md](../knowledge/design-decisions.md)). Las llamadas normales tardan de 3 a 13 s y las que fallan se cuelgan de 64 a 85 s antes de cortarse.

Reintentar a ciegas es peligroso: si el destino recibió la petición pero la respuesta se perdió, el reintento la entrega dos veces. Por eso cada llamada se decide según lo que hace el destino al recibirla dos veces.

## Criterio

| Respuesta a «¿qué pasa si el destino la recibe dos veces?» | Decisión |
| :--- | :--- |
| Nada: la operación es idempotente o una clave única lo impide | `retryOnFail` (3 intentos, 5 s) |
| Duplica trabajo o crea una corrida nueva | **No reintentar.** Continuar el flujo y dejar que el estado de Mongo decida (Mongo es la fuente de verdad) |

## Tabla por nodo

| # | Nodo (workflow) | Destino | Si llega dos veces | Hoy | Propuesta |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `HTTP_SendToSplitter` (`dataFAST`) | `webhook-splitter` | **Duplica.** `MongoDB_UpdateToQueued` escribe `QUEUED` por `_id` sin mirar el estado previo (D11) y arranca otro bucle de despacho: cada operación se despacharía dos veces. | Sin reintento ni `onError`. Un fallo aborta el orquestador y el ErrorHandler sella `PENDING` como `FAILED`. | No reintentar. Dos pasos: (a) guarda en el splitter: marcar `QUEUED` solo si el log sigue `PENDING` y despachar únicamente lo que este splitter reclamó; (b) `continueOnFail` en el nodo, de modo que el siguiente sondeo de 15 s relea Mongo: lo `PENDING` se reenvía, lo `QUEUED` no. |
| 2 | `HTTP_CallExecutor` (splitter) | `webhook/<processName>` (ejecutor) | **Duplica.** El ejecutor pasa a `RUNNING` y hace el trabajo; un segundo envío lo ejecutaría otra vez. | Sin reintento. Un fallo aborta el lote y el ErrorHandler (nivel 2) sella como `FAILED` todo lo que quedó `QUEUED`. | No reintentar. `onError: continueErrorOutput` hacia un nodo que selle solo esa operación como `FAILED` («Fallo al despachar el ejecutor») y vuelva al bucle. Las demás operaciones del lote siguen. El reintento lo hace el usuario con `RETRY_FULL`. Si el ejecutor sí había arrancado, sus propias escrituras (`RUNNING` → `COMPLETED`, por `_id`) pisan el `FAILED`, sin daño. |
| 3 | `HTTP_CallProcessExecutor` (`dataFAST_ModuleOrchestrator`) | `webhookUrl` del blueprint (entrada de `dataFAST`) | **Duplica una corrida entera.** Cada llamada NEW genera un `processCustomId` nuevo. | Sin reintento. Un fallo aborta el orquestador del módulo. | No reintentar. `continueOnFail`, como el controlador de fechas. La etapa se evalúa por las métricas: si el proceso arrancó (respuesta perdida) aparece su métrica y todo sigue; si no arrancó, R-MOD1 falla la etapa a los 5 min. Opcional: guardar el error en el item para fallar la etapa al instante cuando no hay métrica. |
| 4 | `HTTP_DispatchTarget` (controlador de fechas) | `module-orchestrator` o `datafast-entry` | **Duplica una corrida** (módulo o proceso). | Ya tiene `continueOnFail` y `If_DispatchFailed` → alerta y fail-fast. | **Sin cambios.** Ya sigue el criterio. |
| 5 | `HTTP_DispatchBatchWorkerAsync` (plantilla `batch`) | `batch-worker` | **No duplica trabajo.** Los documentos ya están `CLAIMED` con ese `batchIndex` y la clave única de logs (`processCustomId` + `batch_worker` + `batchIndex`) hace que un segundo worker falle al insertar su log, antes de tocar datos. Efecto: una ejecución fallida y su aviso (ruido, no daño). | Timeout de 5 s, sin reintento. Con ACKs de 3 a 13 s el timeout corta workers que sí arrancaron. | `retryOnFail` (3 intentos, 5 s) y timeout de 5 s a 30 s. |
| 6 | `HTTP_DispatchWorkerAsync` (plantilla `collection_management`) | `datafast-collection-management-worker` | **No duplica efecto.** El borrado por filtro es idempotente (el segundo borra 0 documentos) y `MongoDB_MarkRunning`/`MarkCompleted` actualizan por clave. | Timeout de 60 s y `onError: continueRegularOutput` con `MongoDB_MarkDispatchFailed`. | Añadir `retryOnFail` (3 intentos, 5 s). Se mantiene `continueRegularOutput` y el sellado de fallos de despacho. |

## Orden propuesto y esfuerzo

| Paso | Qué | Esfuerzo | Riesgo |
| :--- | :--- | :--- | :--- |
| 1 | Filas 5 y 6: `retryOnFail` y timeout. | Bajo (parámetros) | Bajo |
| 2 | Fila 3: `continueOnFail` en el orquestador de módulos. | Bajo | Bajo |
| 3 | Fila 2: sellado por operación en el splitter. | Medio (nodos nuevos) | Medio: toca el despacho |
| 4 | Fila 1: guarda en el splitter y `continueOnFail`. | Medio-alto | Medio: cambia cómo se reclaman las operaciones |

Los pasos 3 y 4 tocan el mismo workflow. Conviene hacerlos juntos y subirlos de una vez.

## Pruebas previstas

- Local: pruebas estructurales (reintentos, `onError`, cableado) y del código nuevo.
- En n8n, con fallos provocados y sin cortar la red:
  - Filas 5 y 6: un destino que responde 404 muestra los 3 intentos en la ejecución.
  - Fila 2: un proceso cuyo ejecutor no existe (404 «not registered») deja `FAILED` solo esa operación; las demás del lote se despachan.
  - Fila 3: un blueprint con `webhookUrl` inexistente falla la etapa a los 5 min y no deja la ejecución del módulo colgada.
  - Fila 1: reenvío manual del mismo lote al splitter; la segunda entrega no debe cambiar ningún log ni despachar nada.
- Regresión: S01, S08, S11, S12, S14, S16, S20.

## Fuera de esta tabla

- **Salud de la instancia (B2):** los cortes y los ACK lentos apuntan a la instancia o al proxy. Los reintentos reducen el síntoma, no la causa. Depende de los datos de memoria, CPU y reinicios en los cortes del 2026-11-16 (20:44:46, 22:03:12 y 22:52:44 UTC).
- **URL interna en lugar de la pública:** las llamadas salen de n8n hacia `https://app.sidis.ai/...` y vuelven por el proxy. Hacer la URL base configurable (y usar la interna) evitaría ese salto, pero es un cambio de configurabilidad aparte (D16).
- **Ventana N15:** tras un crash, la métrica pasa a `FAILED` mientras el splitter sigue despachando. No es parte de R-NET1.
