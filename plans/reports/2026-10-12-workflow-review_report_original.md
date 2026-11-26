# Reporte de revisión: workflows del núcleo dataFAST

- **Fecha:** 2026-10-12
- **Revisor:** agente Workflow Reviewer (4 instancias en paralelo, una por workflow)
- **Alcance:** `dataFAST`, `dataFAST_splitter`, `dataFAST_operations`, `dataFAST_ErrorHandler`
- **Tipo de análisis:** estático. No se ejecutó nada ni se consultó la base real. Los validators se asumen como `validationLevel: "moderate"` y `validationAction: "error"`, según el código.

## Limitaciones de la revisión

- Los subagentes no recibieron `ReportFindings`, así que los hallazgos se entregaron como texto.
- Los subagentes no tuvieron Bash, por lo que no se comparó la fecha de cada doc con la del último cambio del workflow en git. Las edades de los docs se calculan solo con la fecha del changelog.
- Verificado con grep por el agente principal: falta `errorWorkflow` en `dataFAST.json` (C1) y `"$NOW"` sin doble `$` en las líneas 318, 340, 372 y 772 (C2). El resto de los hallazgos viene del reviewer y no fue reverificado.
- **Pendiente de verificar en la instancia n8n:** el valor por defecto de `unit` en los nodos Wait. Se supone que es horas, pero es una suposición no comprobada.

## Resumen

| Workflow | Críticos | Altos | Medios | Bajos |
|---|---|---|---|---|
| `dataFAST` | 3 | 4 | 5 | 2 |
| `dataFAST_splitter` | 0 | 3 | 5 | 3 |
| `dataFAST_operations` | 0 | 4 | 4 | 4 |
| `dataFAST_ErrorHandler` | 0 | 5 | 6 | 3 |

Los tres críticos están en el orquestador y bloquean la publicación: rompen el cierre de métricas, los retries y la red de seguridad de errores.

## Patrones transversales

- **Updates por `_id` sin guarda de estado** (los 4 workflows). Permiten COMPLETED→FAILED, FAILED→COMPLETED y que una operación `RUNNING`, `COMPLETED` o `FAILED` vuelva a `QUEUED`. El nodo `update` de n8n no admite filtrar por `status`; hace falta `updateOne` o `findOneAndUpdate` con `{_id, status}`.
- **Nodos Wait sin `unit`:** orquestador (15), operations (15 en 3 nodos), ErrorHandler (2), splitter (`parameters: {}`). Si el default es horas, la espera sería de horas en vez de segundos.
- **Webhook sin autenticación y valores interpolados en pipelines o URLs** (orquestador, splitter, operations y, por `errorMessage`, ErrorHandler). Riesgo de inyección de etapas como `$merge` u `$out`.
- **Docs desincronizados:** ningún doc tiene `lastUpdated`, usan el nombre `dataFAST_*` en vez de `dataFAST_*`, y faltan nodos o los nombres no coinciden con el JSON.
- Este tipo de fallo (schema y clave única) ya aparece en `docs/INCIDENT_REPORT.md`. El reviewer recomienda tratar los hallazgos repetidos como críticos en la próxima revisión.

---

## 1. `dataFAST.json` (orquestador)

Doc: `workflows/docs/dataFAST_doc.md` (no existe `dataFAST_doc.md`).
Sin credenciales hardcodeadas, sin nodos deshabilitados, `pinData` vacío. Los seis estados usados pertenecen al enum válido. `MongoDB_InsertPending` cumple los campos requeridos de `Datafastoperationlogs`.

### Críticos

**C1. No hay `errorWorkflow` en `settings`** (líneas 1454-1456). `settings` solo trae `executionOrder`. El splitter y operations sí tienen `"errorWorkflow": "AbgAI4dfkto9XyCU"`, y el doc §7 afirma que este también. Si el loop de polling falla, nadie sella los logs como FAILED y `Datafastprocessmetrics` queda en RUNNING.

**C2. Los 4 pipelines `$merge` de métricas violan el validator de `Datafastprocessmetrics`** (`MongoDB_InitMetrics` l.318, `MongoDB_UpdateMetricsSuccess` l.340, `MongoDB_UpdateMetricsFailed_Logical` l.372, `MongoDB_RetryMetrics` l.772).
- `updatedAt: "$NOW"` es un field path inexistente, no la variable `$$NOW`. El campo se omite y es requerido.
- Success (l.340): `createdAt` y `createdAtDate` apuntan a campos que no existen tras el `$group`; con `whenMatched: replace` se pierden dos campos requeridos. Debería ser `{$first: "$metric.createdAt"}`.
- RetryMetrics (l.772): escribe `endTimestamp: null`, y el schema exige `date`.
- InitMetrics, primera corrida de un proceso: `endTimestamp: null` y `lastSuccessfulExecution: null` (el schema pide date y object), y `totalDurationSecondsSum` sale como int 0 (el schema pide double).
- Escenario: `DocumentValidationFailure`; los procesos nunca llegan a SUCCESS y los retries fallan antes de entrar al loop.

**C3. `MongoDB_ApplyReset` escribe `null` en campos que `Datafastoperationlogs` no admite** (`Code_ValidateAndPrepareReset` l.501, `MongoDB_ApplyReset` l.512-536).
- Escribe `null` en `errorMessage`, `errorStacktrace`, `n8nNodeNameOnError`, `n8nExecutionId` (string), `startTimestamp`, `endTimestamp` (date) y `durationSeconds` (double), incluso en los ítems no reseteados (`|| null`).
- `errorHistory[].failedAt` se guarda como string ISO y el schema pide date.
- `dateFields` con `startTimestamp`/`endTimestamp` en null podría producir `new Date(null)` (1970). No verificado.
- Escenario: RETRY_FULL y RETRY_GROUP fallan en el update o dejan fechas basura. Corrección: `$unset` o no enviar los campos, y convertir `failedAt` a Date.

### Altos

**A1. `Wait_PollingDelay` con `amount: 15` y sin `unit`** (l.286-288). Si el default es horas, el polling sería de 15 h y no de 15 s como dice el doc. Verificado que falta `unit`; el default no.

**A2. Webhook sin autenticación y pipelines por interpolación.** `Webhook_dataFAST_Entry` (l.401-417) tiene `options: {}`. `processName`, `moduleName`, `moduleExecutionId`, `operationDate` y `processCustomId` entran por `{{ }}` a queries y pipelines (l.33, 121, 318, 340, 482, 772), y el pipeline termina en `$merge`. Corrección: Header Auth y validar con regex en `Code_InitParams` y `Code_ParseRetryRequest`.

**A3. Retry sin guardas de estado.** `MongoDB_ApplyReset` actualiza por `_id`, sin `status` esperado y sin la clave única. RETRY_FULL pasa RUNNING y QUEUED a PENDING; RETRY_GROUP pasa COMPLETED y SKIPPED a PENDING. Son las transiciones RUNNING→PENDING y COMPLETED→PENDING que la spec marca como inválidas. No se comprueba que el loop original haya terminado, así que dos loops pueden despachar el mismo `processCustomId`.

**A4. Documentación desincronizada.**
- Falta `dataFAST_doc.md`; el real es `dataFAST_doc.md`.
- Sin `lastUpdated`; la última entrada del changelog es 2026-07-30 (beta 0.0.4), unos 74 días atrás.
- Nodos citados que no existen: `Webhook_Retry`, `Code_PrepareInitMetrics`, `MongoDB_AggregateFinalLogs`, `MongoDB_GetMetricStart`, `Code_PrepareFinalMetrics`.
- Nodos sin documentar: `Webhook_dataFAST_Entry`, `MongoDB_UpdateMetricsFailed_Logical`, `pass`, `No Operation, do nothing`, `Set_TestMode`, `Switch_TestMode`, `Code_TestPayload_New`, `Code_RETRY_FULL`, `Code_RETRY_GROUP` y los stickies `Doc_*`.
- `MongoDB_InitMetrics` se describe como "inserta" y es un `$merge` por aggregate.
- El §5 solo menciona PENDING/SKIPPED/COMPLETED/FAILED y omite QUEUED y RUNNING.
- Enlace erróneo: `sequential_dates_controller.json` debería ser `dataFAST_sequential_dates_controller.json`.

### Medios

**M1. ACK-immediate parcial.** `Respond_New` (l.100-116) devuelve 200 con JSON, pero en la rama NEW responde después de `MongoDB_ReadDatafastprocess` y de insertar N logs (operaciones × `parallelBatchCount`). Puede ser deliberado, porque el ACK necesita `processCustomId` y los logs persistidos; conviene documentarlo.

**M2. Inputs sin validar.**
- `Code_InitParams` (l.17) usa `Sidis_Ingesta_Ventas_Diarias` como `processName` por defecto, así que un POST vacío ejecuta ese proceso real.
- `operationDate` no se valida; un valor inválido solo revienta en `$dateFromString` de `MongoDB_UpdateMetricsSuccess`, tras ejecutar todo el proceso.
- `Code_PreExpandLogs` no comprueba que exista el blueprint, que `operations` esté definido ni que `operationName` sea único. Un duplicado produce E11000 a mitad del insert, con logs parciales y sin ACK.

**M3. Loop de polling sin cota ni resiliencia.** No hay máximo de iteraciones ni watchdog; operaciones atascadas en QUEUED/RUNNING dan WAIT infinito. Si `MongoDB_FetchOpLogs` devuelve vacío (`alwaysOutputData` genera `{}`), `Code_EvaluateDependencies` cae en WAIT para siempre. Los nodos Mongo y HTTP no tienen `retryOnFail`. `HTTP_SendToSplitter` tiene `timeout: 100000000` (unas 27 horas) y es bloqueante.

**M4. Métricas singleton por `processName`.** Dos corridas concurrentes del mismo proceso se pisan. `MongoDB_UpdateMetricsFailed_Logical` hace `$match` por `currentProcessCustomId`; si otra corrida sobrescribió el documento, no matchea y el fallo se pierde en silencio. No hay índice sobre `currentProcessCustomId`.

**M5. URL hardcodeada.** `HTTP_SendToSplitter` apunta a `https://app.sidis.ai/sidis/workflow/webhook/webhook-splitter` (l.268); los stickies enlazan a IDs de workflow concretos. Pasar el host a variable de entorno o parámetro.

### Bajos

- **B1.** Nombres genéricos: `Limit_Bypass1` (l.812), `pass` (l.398), `No Operation, do nothing` (l.366), `Sticky Note` (l.312). Sugeridos: `Limit_FirstItem_Retry`, `Noop_WaitBranch`, `Noop_ReloopTrigger`.
- **B2.** Banco de pruebas en el workflow activo: `Code_TestPayload_New` usa el proceso real `Sidis_ETL_DWH_Global`; `Code_RETRY_FULL` y `Code_RETRY_GROUP` usan un `processCustomId` real fijo (`02216bac-…`).

---

## 2. `dataFAST_splitter.json`

Doc: `workflows/docs/dataFAST_splitter_doc.md`.
JSON válido; sin credenciales hardcodeadas, nodos deshabilitados ni `pinData`. Las fechas se escriben como BSON `date` y los campos respetan el schema. Los índices `ix_n8nParentExecutionId` e `ix_n8nExecutionId` respaldan la búsqueda del ErrorHandler.

### Altos

**A1. `MongoDB_UpdateToQueued` no valida el estado previo** (l.207-231). `update` por `_id` sin exigir `status: "PENDING"` ni usar la clave única. Si el orquestador reenvía un lote, una operación `RUNNING`, `COMPLETED` o `FAILED` vuelve a `QUEUED` y se despacha de nuevo. PENDING→QUEUED y el `n8nExecutionId` de `MongoDB_UpdateChildId` son válidos.

**A2. El ACK espera N escrituras a Mongo** (l.11, 40-49, 207; conexiones 320-368). Camino: `Webhook → Code → MongoDB_UpdateToQueued → Limit → Respond`. El nodo `update` escribe un ítem a la vez, no en masa como dice el doc (líneas 48 y 77). `HTTP_SendToSplitter` en `dataFAST.json:273` tiene un timeout de 100000000 ms. El orden "primero QUEUED y luego ACK" es deliberado, pero el ACK no es inmediato. Alternativa: `updateMany` con `$in`.

**A3. Lote vacío o payload inválido sin camino de respuesta** (l.153-165, 320-330). `Code_FormatForQueued` hace `.body.operationsToExecute.map(...)` sin validar. Con un array vacío no corren Mongo, `Limit` ni `Respond_ReleaseOrchestrator`, y el webhook queda sin respuesta. Si falta el campo, el Code lanza excepción sin log que sellar. Veredicto: plausible; depende de que el orquestador nunca envíe un lote vacío.

### Medios

- **M1.** Webhook sin autenticación (convención en todo el repo) y `HTTP_CallExecutor` construye la URL con `operationConfig.processName` del body (l.5-11, 63-70). Un POST externo podría forzar rutas bajo `/sidis/workflow/webhook/` y marcar `_id` ajenos como `QUEUED`.
- **M2.** `HTTP_CallExecutor` sin `onError`, `retryOnFail` ni timeout (l.63-80). Un fallo de red aborta el lote y el ErrorHandler pasa a `FAILED` todos los `QUEUED` restantes.
- **M3.** `Wait` con `parameters: {}` (l.166-176): el throttle depende del default de n8n y no es configurable, aunque el doc dice "retardo configurable".
- **M4.** Doc: menciona `Wait_ThrottleDelay` (el nodo se llama `Wait`) y cita `dataFAST_ErrorHandler` en vez de `dataFAST_ErrorHandler` (doc líneas 8 y 105).
- **M5.** Doc: faltan `NoOp_EndLoop`, el Sticky Note, la lista de estados, el comportamiento del Merge `chooseBranch` (`useDataOfInput: 2`) y la conversión de `updatedAt` a BSON date con `dateFields`.

### Bajos

- **B1.** Sin `lastUpdated`; la única fecha es 2026-07-15 (beta 0.0.1).
- **B2.** `fields` hardcodeados en ambos nodos Mongo (la convención es el idioma dinámico); el campo `"=updatedAt"` en `Set_PrepareExecutionId` (l.99) lleva un `=` de más; `Wait` y `Sticky Note` son nombres genéricos (l.99, 121, 166, 206).
- **B3.** Credencial con `id: "1"` (l.136-139, 227-230): hay que reasignarla a mano al reimportar.

---

## 3. `dataFAST_operations.json`

Doc: `workflows/docs/dataFAST_operations_doc.md`.
Sin credenciales hardcodeadas (los 3 nodos Mongo usan `MongoDB_example`), sin operaciones destructivas, `pinData` vacío. `errorWorkflow` `AbgAI4dfkto9XyCU` coincide con el id del ErrorHandler.

**ACK-immediate: cumple.** El webhook usa `responseMode: responseNode` y va directo a `Respond_ReturnExecutionId` (l.1240), con 200 y `n8nExecutionId`. Nada pesado corre antes del ACK.

### Altos

**A1. Nodo `error` deshabilitado y conectado que marca COMPLETED sin trabajo** (l.262-275, 458-468). Tiene `disabled: true`, `jsCode: "adgfg"` y está cableado a la salida `op3_transformacion_consolidada` del Switch. Un nodo deshabilitado pasa los datos tal cual, así que `op3` llega a `Code_CalculateDuration` y `MongoDB_UpdateToCompleted` sin ejecutar nada. Si alguien lo habilita, falla por error de sintaxis. Corrección: cablear el trabajo real o enviar `op3` a `Code_UnroutedFailure`.

**A2. Wait con `amount: 15` y sin `unit`** (`process`, `process4`, `process5`; l.5-8, 19-22, 277-280). Si el default es horas, cada operación simulada queda RUNNING unas 15 h. Son mocks de simulación, pero el workflow tiene `active: true`. Corrección: `unit: "seconds"` explícito.

**A3. Updates sin guarda de estado ni clave única** (l.80-90, 237-246, 303-312). Los 3 nodos `update` filtran solo por `_id`. `MongoDB_UpdateToCompleted` puede pisar un FAILED sellado por el ErrorHandler (FAILED→COMPLETED, ilegal); `MongoDB_UpdateToRunning` puede pisar COMPLETED o FAILED si el Splitter reintenta. Corrección: `updateOne` con filtro `{_id, status: "QUEUED"}` para RUNNING y `{_id, status: "RUNNING"}` para COMPLETED.

**A4. `durationSeconds` puede violar el validador `double`** (l.226, 242). `(end - start) / 1000` es un number de JS; si el resultado es entero (por ejemplo 15) el driver lo serializa como int32 y el schema pide `double` con `validationAction: "error"`. Probabilidad baja. Corrección: forzar a double (`$toDouble` o pipeline de update).

### Medios

- **M1.** Doc: dice que `MongoDB_UpdateToRunning` escribe `$execution.id`, pero `fields` es `status,updatedAt,updatedAtDate,updatedBy,startTimestamp` (l.85). Hoy lo escribe el Splitter (`dataFAST_splitter.json:121`).
- **M2.** Doc desactualizado y sin `lastUpdated`: único registro de fecha 2026-07-15 (~89 días); cita `dataFAST_ErrorHandler`; el diagrama muestra 3 operaciones y el Switch tiene 4 reglas más fallback; faltan `op1`-`op4`, `process`, `process4`, `process5`, `error`, y `errorWorkflow`/`callerPolicy`. Los estados del doc coinciden con el workflow.
- **M3.** Webhook `POST /webhook-process` sin autenticación. `Code_PrepareRunning` lee `$input.first().json.body` sin comprobar `body` ni `_id`, después del ACK; un payload vacío lanza excepción tras responder 200 (l.32-38, 49-60).
- **M4.** `updatedAtDate`, `lastUserId` y `lastUserName` no están en `Datafastoperationlogs.schema.json` (l.85, 242). Pasan porque el schema no usa `additionalProperties: false`. Documentarlos en `collections/schemas/` y `field-descriptions.json` si son oficiales.

### Bajos

- **B1.** Nombres genéricos: `process`, `process4`, `process5`. Sugeridos: `Mock_Op1_DescargaVentasFisicas`, `Mock_Op2_DescargaVentasOnline`, `Mock_Op4_CalculoKpis`.
- **B2.** Nodo `error` deshabilitado y conectado (ver A1).
- **B3.** `webhookId` duplicado en los tres Wait (`19a1fd90-...`), residuo de copiar y pegar (l.16, 30, 288).
- **B4.** Las expresiones del Switch usan `$('Code_PrepareRunning').item` en vez de `$json` (l.120, 145, 170, 195); frágil si cambia el emparejamiento de ítems.

---

## 4. `dataFAST_ErrorHandler.json`

Doc real: `workflows/docs/dataFAST_ErrorHandler_doc.md` (no existe `dataFAST_ErrorHandler_doc.md`).
ACK-immediate no aplica: usa `errorTrigger` y `executeWorkflowTrigger` (`Trigger_ExternalFailFast`), sin webhook. Credenciales de Mongo y Gmail por referencia. Fechas en BSON date (`dateFields`, `$$NOW`, `$dateTrunc`). Campos requeridos de `errorsHistory` presentes. `$merge on: processName` respaldado por `ux_metrics_processName`. Sin nodos deshabilitados ni `pinData`.

### Altos

**A1. Sin guardia de estado en el sellado a FAILED.** `MongoDB_Unified_Update` (l.592) actualiza solo por `_id`. `MongoDB_CheckExecutor` (l.48) busca por `n8nExecutionId` sin filtro de estado, así que un log ya COMPLETED o FAILED se vuelve a sellar como FAILED (COMPLETED→FAILED, o FAILED→FAILED con el mensaje sobrescrito). Los niveles 2 y 3 filtran por QUEUED y PENDING, pero el update no es atómico. Los `_id` del nivel 4 (`Set_Early_Splitter`, `Set_Early_Operations`) salen de una regex y no se comprueban. Corrección: `findOneAndUpdate` con `{_id, status: {$in: [...]}}`.

**A2. El update sobrescribe `processCustomId`** (l.596). Está en `fields` y forma parte de la clave única `ux_processCustomId_operationName_parallelizationValue`. En los niveles 4 el valor sale de una regex y puede ser `null` o de otro proceso; el validador lo rechaza o el log queda fuera del polling y el proceso se atasca. Corrección: quitarlo de `fields`.

**A3. `MongoDB_UpdateMetricsFailed` pierde campos** (l.685). `$project` seguido de `$merge whenMatched: replace` borra `moduleName`, `moduleStage`, `moduleExecutionId`, `n8nModuleExecutionId`, `totalRetriesCount` y `retryHistory`. `moduleExecutionId` es la señal de completitud del polling por módulo (`ix_metrics_moduleExecutionId`). Corrección: `$set`, `$mergeObjects` o `whenMatched: merge`.

**A4. `errorMessage` interpolado sin escapar en el pipeline** (l.687). Comillas, saltos de línea o backslashes rompen el JSON; un mensaje controlado externamente podría inyectar etapas como `$out` o `$merge`. Riesgo menor con `failedId` en las queries de los niveles 1 a 3. Corrección: construir el pipeline en un Code node con `JSON.stringify`.

**A5. Documentación desincronizada.**
- El archivo se llama `dataFAST_ErrorHandler_doc.md` ("DAS" en vez de "DAST").
- Única fecha: `beta 0.0.1`, 2026-07-15 (~89 días).
- Nodos sin documentar: `Trigger_ExternalFailFast`, `Code_NormalizeExternalFailFast`, `MongoDB_UpdateMetricsFailed`.
- Nombres del doc que no existen en el JSON: `Send_Email_Support` (el nodo es `Gmail`, texto plano), `Code_Early_Context`, `Switch_EarlyFailure`, `Split_IDs`, `Set_Executor`, `Set_Splitter`, `Set_Orchestrator`, `Set_Early_S`, `Set_Early_O`.
- Dice que `MongoDB_Unified_Update` es la "única escritura en BD", pero también se escribe en `Datafastprocessmetrics`.
- Dice que el nivel 4 "dispara alerta grave", pero `End_Unknown_Early_Failure` es un NoOp.
- Falta una sección con estados y transiciones.

### Medios

- **M1.** `Wait_Buffer` con `amount: 2` y sin `unit` (l.17). Si el default es horas, el email de alerta y el sellado FAILED se retrasarían 2 h; el doc dice 2 s.
- **M2.** Métricas inflan los contadores: en sellados masivos (niveles 2, 3 y 4 con varios `_id`), `MongoDB_UpdateMetricsFailed` corre una vez por ítem. `totalFailedCount` suma +1 por operación y `errorsHistory` repite entradas. También marca `currentStatus: FAILED` aunque las demás ejecuciones paralelas del lote sigan corriendo (nivel 1).
- **M3.** `Code_SanitizePayload` (l.31) toma el primer `"_id"` del JSON del error como operación; puede ser un `_id` ajeno a `Datafastoperationlogs` y, junto con A1, sellar el documento equivocado.
- **M4.** Transiciones no declaradas: PENDING→FAILED (niveles 3 y 4) y QUEUED→FAILED (nivel 2) están en el doc pero fuera del diagrama canónico. Formalizarlas en el doc y en el skill de ciclo de vida.
- **M5.** El `$match` de métricas filtra por `currentProcessCustomId`, que no tiene índice en `Datafastprocessmetrics`. Colección chica, impacto bajo.
- **M6.** `sendTo` fijo en `jbustos@sidis.ai` y credencial "Gmail account Sebastian Test"; las credenciales de Mongo tienen `id: "1"` (placeholder).

### Bajos

- **B1.** El nodo `Gmail` conserva el nombre por defecto. Sugerido: `Send_Error_Alert`.
- **B2.** En fail-fast, `workflowUrl` y `executionUrl` usan el slug `sequential-dates-controller` y no el ID del workflow, así que el enlace no sirve; además `n8nDomain` ya incluye `/workflow` y la plantilla lo repite.
- **B3.** En `errorsHistory`, `operationName` guarda el nombre del workflow (`failedWorkflowName`), no el de la operación.

---

## Orden de corrección sugerido

1. Críticos C1-C3 del orquestador (publicación bloqueada).
2. Guarda de estado en los updates de los 4 workflows (`updateOne` / `findOneAndUpdate` con `{_id, status}`).
3. ErrorHandler A2 y A3 (`processCustomId` en `fields`, pérdida de campos en métricas).
4. Fijar `unit` en todos los Wait, previa verificación del default en la instancia.
5. Validación de payload y autenticación en los webhooks.
6. Sincronizar los docs (nombres de archivo, `lastUpdated`, nodos, estados).

Antes de implementar: crear el plan `plans/YYYY-MM-DD-<nombre>_plan.md`, registrarlo en `plans/registry.md` y esperar aprobación, según el CLAUDE.md.

## Archivos revisados

- `workflows/dataFAST.json`, `workflows/dataFAST_splitter.json`, `workflows/dataFAST_operations.json`, `workflows/dataFAST_ErrorHandler.json`
- `workflows/docs/dataFAST_doc.md`, `dataFAST_splitter_doc.md`, `dataFAST_operations_doc.md`, `dataFAST_ErrorHandler_doc.md`
- `collections/schemas/Datafastoperationlogs.schema.json`, `collections/schemas/Datafastprocessmetrics.schema.json`, `collections/indexes.manifest.json`
