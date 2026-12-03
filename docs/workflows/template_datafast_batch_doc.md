# [template_datafast_batch] Procesamiento por lotes (controlador + workers)

`Version 1.2.0` | `Development` | `MongoDB` | `n8n`

---

## 1. CONTROL DE CAMBIOS

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `1.2.0` | 2026-12-02 | Claude Code | **`projectCode`** (plan `N8N-MULTIPROYECTO`): `Code_ValidateProcessBlueprint` lo toma del blueprint, `HTTP_DispatchBatchWorkerAsync` lo pasa al worker, y el log del controller, los logs de los workers y la métrica (`Code_PrepareControllerLog`, `Code_PrepareWorkerRunningLog`, `Code_PrepareProcessMetricsRunning`) lo escriben. Sus copias de marketing (`MKT_01_processwebhook`) se regeneraron. | `N8N-MULTIPROYECTO` |
| `1.1.2` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `1.1.1 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `1.1.1` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_DispatchBatchWorkerAsync` lleva la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. `MKT_01_processwebhook` se rehízo desde esta plantilla con `build_marketing_templates.js update`. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `1.1.0` | 2026-11-23 | Claude Code | R-BATCH2: el controlador **espera a sus workers** antes de cerrar. Al no quedar documentos nuevos entra en un bucle de 15 s (`MongoDB_CountWorkerLogs` → `Code_EvalWorkers` → `If_WorkersDone` → `Wait_WorkersPolling`) hasta que todos los logs `batch_worker` estén `COMPLETED` o `FAILED`. Cierra el log del controlador en `COMPLETED` o `FAILED` (`batchesFailed`, `errorMessage`) y la métrica en `SUCCESS` o `FAILED` con un único pipeline (`MongoDB_CloseProcessMetrics`, que sustituye a `MongoDB_FetchProcessMetricsEnd`, `Code_PrepareProcessMetricsCompleted` y `MongoDB_UpsertProcessMetricsCompleted`). El worker inserta su log `RUNNING` antes de responder el ACK. 40 a 42 nodos. | `ROBUSTEZ-PENDIENTES` |
| `1.0.x` | 2026-10 a 2026-11-22 | Antigravity / Claude Code | Versión inicial y ajustes: esquemas y clave única (incidente de `docs/INCIDENT_REPORT.md`), `settings` con `executionOrder` v1 y `errorWorkflow` (R-BATCH1), `batchesLaunched` antes del despacho (A6), reintento del despacho (R-NET1), ACK con `n8nExecutionId` (G), sin disparador manual (G3), URL base derivada de la instancia (G5). Detalle en `CHANGELOG.md`. | — |

Esta plantilla no tenía documento propio hasta la versión `1.1.0`; la descripción de cada nodo estaba en sus notas del lienzo.

---

## 2. DESCRIPCIÓN FUNCIONAL

Un solo workflow con dos webhooks. El trabajo pesado ocurre en el servidor de Mongo (`$merge`); n8n solo mueve contadores («Zero-RAM»).

### Controlador `POST /webhook/batch-controller`

1. `Code_InitControllerParams` → `MongoDB_FetchDatafastprocess` → `Code_ValidateProcessBlueprint`: lee del blueprint `collectionName` y `batchSize` (obligatorios). Si el proceso no existe, está inactivo o le falta un campo, responde 4xx (`Respond_ErrorInvalidProcess`).
2. `Respond_ControllerAck`: ACK inmediato con `processCustomId` y `n8nExecutionId`.
3. Inserta el log `batch_controller` (`RUNNING`, `batchesLaunched: 0`) y pone la métrica del proceso en `RUNNING` (`currentProcessCustomId` = esta corrida).
4. **Bucle de lanzamiento:** `MongoDB_AtomicServerSideLock` marca hasta `batchSize` documentos con `processCustomId`, `batchIndex` y `batchStatus: CLAIMED`; si reclamó alguno, incrementa `batchesLaunched` **antes** de despachar el worker (`HTTP_DispatchBatchWorkerAsync`) y vuelve a reclamar mientras queden documentos.
5. **Espera de los workers (R-BATCH2).** Solo el controlador sabe cuándo ya no quedan documentos nuevos; en ese momento `batchesLaunched` deja de crecer y es el total de lotes. El controlador cuenta los logs de sus workers cada 15 s:

   ```
   If_HasClaimedDocs (false) ─┐
   If_HasMorePending (false) ─┴─► MongoDB_CountWorkerLogs ─► Code_EvalWorkers ─► If_WorkersDone
                                        ▲                                          │ true ─► cierre
                                        └──────────── Wait_WorkersPolling (15 s) ◄─┘ false
   ```

   `allDone = completed + failed >= batchesLaunched`. Sin lotes lanzados cierra en la primera vuelta.
6. **Cierre:** `Code_PrepareFinishController` → `MongoDB_FinishControllerLog` → `MongoDB_CloseProcessMetrics`.

| Resultado de los workers | Log `batch_controller` | Métrica (`Datafastprocessmetrics`) |
| :--- | :--- | :--- |
| Todos `COMPLETED` | `COMPLETED` | `SUCCESS`: `totalSuccessCount + 1`, duración sumada, `lastSuccessfulExecution`, media recalculada. Solo si la métrica sigue en `RUNNING` con esta corrida. |
| Alguno `FAILED` | `FAILED`, `batchesFailed`, `errorMessage` («N de M lotes fallaron (batchIndex …)») | `FAILED`: `totalFailedCount + 1` y una entrada en `errorsHistory`. Si el ErrorHandler ya la había marcado `FAILED` por un worker caído, **no suma otro fallo**. |

La métrica se cierra con un pipeline de agregación que genera `Code_PrepareFinishController` (`metricsPipelineJson`): filtra por `processName` y `currentProcessCustomId`, así que nunca pisa la métrica de otra corrida, y guarda las fechas como BSON date.

### Por qué el bucle termina sin topes de tiempo

Cada worker lanzado acaba con su log en un estado terminal:

| Caso | Quién lo cierra |
| :--- | :--- |
| El worker termina bien | El propio worker (`MongoDB_UpdateWorkerLogCompleted`) |
| El worker falla con un error capturado por n8n | ErrorHandler, rol `BATCH_WORKER` (sella `FAILED`) |
| La ejecución del worker muere sin error capturado | Reconciliador del ErrorHandler (G2): log activo con la ejecución muerta → `FAILED` |

Para que no haya lotes sin log, el worker **inserta su log `RUNNING` antes de responder el ACK**: un despacho con respuesta 2xx garantiza que el log existe. Si el despacho falla tras sus reintentos, cae el controlador y el ErrorHandler (rol `BATCH_CONTROLLER`) lo sella. No se usa `executionTimeout`: la duración depende de la carga del clúster, de n8n y del volumen de datos.

### Worker `POST /webhook/batch-worker`

`Webhook_BatchWorker` → `Code_PrepareWorkerRunningLog` → `MongoDB_InsertWorkerRunningLog` (log `batch_worker`, `parallelizationValue: batchIndex`) → `Respond_WorkerAck` (`n8nExecutionId`, `processCustomId`, `batchIndex`) → `Code_BusinessLogicPlaceholder` (**punto de extensión**: aquí van los nodos del proceso concreto) → `MongoDB_ExecuteBatchBusinessPipeline` (`$merge` en el servidor, marca `PROCESSED`) → `MongoDB_CountProcessedDocs` → cierre del log del worker (`COMPLETED`, `processedCount`) → `MongoDB_IncrBatchesCompleted` en el log del controlador.

### Encadenamiento

`ModuleOrchestrator` y el controlador de fechas dan un proceso por terminado cuando su métrica pasa a `SUCCESS` o `FAILED`. Desde la `1.1.0` eso ocurre cuando han terminado todos los lotes, así que la etapa o la fecha siguiente ya no arranca con el batch a medias.

### 2.1 Cómo probar

```bash
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/batch-controller -H 'Content-Type: application/json' \
  -d '{"processName":"<proceso con collectionName y batchSize en Datafastprocess>","operationDate":"2026-11-23","triggeredBy":"manual"}'
```

Después, consultar el log `batch_controller` del `processCustomId` del ACK y la métrica del proceso. En el banco de simulación: S11 (batch solo), S15 (batch dentro del módulo `zz_sim_MKT`), S20 (caída del controlador). Prueba local: `node tests/offline/test_r_batch2_cierre.js`.

---

## 3. LIMITACIONES CONOCIDAS

* **Despacho repetido.** Si se pierde la respuesta del worker, el reintento del despacho (R-NET1) lanza un segundo worker para el mismo lote; falla al insertar su log por la clave única, antes de tocar datos. Es ruido (una ejecución fallida y su aviso), no daño.
* **Doble conteo improbable.** Si el controlador cierra la métrica en `FAILED` justo entre los dos pasos del ErrorHandler (sellar el worker y marcar la métrica), `totalFailedCount` puede sumar 2 en esa corrida.
* **Ejecutores ya derivados.** Los workflows construidos sobre una versión anterior a la `1.1.0` siguen con el cierre antiguo hasta que se actualicen desde la plantilla (para marketing, ver el plan `TEMPLATES-MARKETING`).
