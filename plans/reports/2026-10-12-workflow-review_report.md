# Reporte de revisión y evaluación: workflows del núcleo dataFAST

- **Revisión original:** 2026-10-12, agente Workflow Reviewer (4 instancias en paralelo). Texto íntegro en [2026-10-12-workflow-review_report_original.md](2026-10-12-workflow-review_report_original.md).
- **Evaluación (esta versión):** 2026-10-13, plan `REVIEW-EVAL-VALIDATION` ([plan](../historyPlans/2026-10-13-validacion-manual-repo_plan.md); pruebas en [`VALIDACION-SIMULACION`](../2026-11-13-validacion-y-simulacion_plan.md)). Cada hallazgo se contrastó con código, schemas, git, docs y el código fuente de n8n para separar **defecto** de **comportamiento intencional**.
- **Alcance:** `dataFAST`, `dataFAST_splitter`, `dataFAST_operations`, `dataFAST_ErrorHandler`.
- **Estado:** evaluación estática. **Nada se ejecutó contra la base de datos ni contra n8n.** Los hallazgos CONDICIONAL y POR VERIFICAR se cierran con [tests/validacion_repo/](../../tests/validacion_repo/PLAN_DE_PRUEBAS.md), que ejecuta el usuario.
- **Catálogo de decisiones de diseño:** [docs/knowledge/design-decisions.md](../knowledge/design-decisions.md) (IDs `D01…`; defectos abiertos `R-…`).

## 1. Resultado

De los **56 hallazgos** de la revisión original (filas de la tabla maestra):

| Clasificación | Cantidad | Qué significa |
| :--- | :---: | :--- |
| **DEFECTO** (código) | 6 | Confirmado leyendo el JSON, el schema o git. Se corrige en un plan aparte. |
| **CONDICIONAL** | 4 | Depende del validator real de la BD. Lo cierra el bloque B de las pruebas. |
| **POR VERIFICAR** | 2 | Requiere ejecutar el flujo (bloque F de las pruebas). |
| **ENDURECIMIENTO** | 14 | Carrera o fragilidad posible, sin fallo observado y sin que el diseño lo prohíba. |
| **DEFECTO de documentación** | 5 | **Corregido en este plan** (docs sincronizados con los JSON). |
| **INTENCIONAL** | 14 | Decisión de diseño documentada. No es un error. |
| **FALSO POSITIVO** | 6 | Refutado. |
| **PROPUESTA** | 5 | Mejora opcional (nombres, configurabilidad). |

**Los tres "críticos" originales quedan así:**
- **C1** (falta `errorWorkflow`): **DEFECTO**, severidad ALTA. Pendiente de confirmar en la UI de n8n (caso C01).
- **C2** (pipelines `$merge` de métricas): se divide en dos DEFECTOS confirmados (`"$NOW"`, y `createdAt` perdido) y un CONDICIONAL (nulls y tipos).
- **C3** (`ApplyReset`): **CONDICIONAL** (depende del validator real).

Los hallazgos que más inflaban el reporte original eran los **`Wait` sin `unit`** (falso positivo, ver 2) y las **guardas de estado** (endurecimiento, no defecto).

## 2. Evidencia usada

| Evidencia | Qué cerró |
| :--- | :--- |
| **Código fuente de n8n** (`Wait.node.ts`): en `typeVersion >= 1.1` el default de `unit` es `seconds` (amount `5`); en la v1 era `hours`. | Todos los hallazgos de `Wait` sin `unit` son **falsos positivos** (D01). Todos los `Wait` del repo (núcleo, `Sidis_ModuleOrchestrator` y `sequential_dates_controller`) son `v1.1`. `check_workflows_static.js` (S04) lo calcula. |
| **Git:** `errorWorkflow` estaba en `dataFAST.json` en el commit inicial `b5cb67d` y se quitó en `30c814e` (2026-07-15). | C1 es una **regresión**, no un diseño. Los otros workflows del núcleo lo conservan. |
| **Pipelines leídos línea a línea:** el ErrorHandler usa `"updatedAt": "$$NOW"`; el orquestador usa `"$NOW"` en 4 sitios. | `"$NOW"` es un typo (**DEFECTO**). |
| `docs/knowledge/architecture.md` §2 (diagrama de estados) y §4.A (splitter: update a `QUEUED` y luego ACK). | Transiciones `PENDING→FAILED` / `QUEUED→FAILED` y el ACK del splitter son **intencionales**. |
| `CHANGELOG.md` (Fixed, template de collection management): el equipo ya corrigió `null` en `endTimestamp`/`durationSeconds`, `durationSeconds` como `double` y `$toDate` de int. `docs/INCIDENT_REPORT.md` (violaciones de schema). | Indicio fuerte de que **el validator está activo con `error` en desarrollo**; refuerza C2/C3, pero sigue **CONDICIONAL** hasta el caso B02. |
| `Sidis_dataFast_Sync_Blueprint` (el generador de ejecutores) emite `$('Code_PrepareRunning').item` en el Switch y la misma forma de updates por `_id`. | Esos patrones son **del generador**, no un descuido de un workflow. |
| `node` (compilación de `jsCode`): `adgfg` compila (es un identificador). | El nodo `error` lanzaría `ReferenceError`, no "error de sintaxis" como decía el reviewer. |
| `Sidis_ModuleOrchestrator`: `MongoDB_VerifyStageStatus` busca métricas por `moduleExecutionId` y `Code_EvaluateStage` espera hasta ver tantas como procesos despachó. | Eleva el impacto de **EH-A3**: si el ErrorHandler borra `moduleExecutionId`, el módulo nunca ve el `FAILED`. |

**Limitaciones:**
- Sin acceso a la BD ni a la instancia de n8n: el validator real, el `errorWorkflow` de la instancia y los tiempos de ejecución no se verificaron.
- El resumen del código fuente de n8n se obtuvo vía WebFetch; el caso F01 (tiempo total < 5 min) lo confirma en tu instancia.

## 3. Tabla maestra

Severidad **recalibrada**. `ID` = workflow + ID original (ORQ = `dataFAST`, SPL = splitter, OPS = operations, EH = ErrorHandler). **Cierra** = caso de [PLAN_DE_PRUEBAS.md](../../tests/validacion_repo/PLAN_DE_PRUEBAS.md).

### 3.1 `dataFAST` (orquestador)

| ID | Hallazgo | Clasificación | Sev. | Evidencia / motivo | Cierra |
| :--- | :--- | :--- | :---: | :--- | :--- |
| ORQ-C1 | Sin `errorWorkflow` en `settings` (l.1454-1456). | **DEFECTO** (`R-C1`) | ALTA | Verificado: JSON, git (quitado en `30c814e`), el doc l.206 afirma que existe. Falta confirmar la instancia. Si falla el bucle de polling, nadie sella los logs. | A01, C01, F09 |
| ORQ-C2a | `"updatedAt": "$NOW"` en `MongoDB_InitMetrics`, `…UpdateMetricsSuccess`, `…UpdateMetricsFailed_Logical`, `…RetryMetrics`. | **DEFECTO** (`R-C2`) | ALTA | Verificado (S03). El campo se omite; es requerido. Pasa a CRÍTICA si el validator es `error` (B02 `M01`). | A01, B02, F01, F03 |
| ORQ-C2b | `MongoDB_UpdateMetricsSuccess` referencia `$createdAt`/`$createdAtDate` tras un `$group` que no los conserva; `$merge … replace` los borra. | **DEFECTO** (`R-C2b`) | ALTA | Verificado leyendo el pipeline. | B02 (`M02`), F01 |
| ORQ-C2c | `endTimestamp: null`, `lastSuccessfulExecution: null` y `totalDurationSecondsSum` como int `0` en `InitMetrics` (1a corrida) y `RetryMetrics`. | **CONDICIONAL** | ALTA | El schema pide `date`/`object`/`double`. Depende del validator real. | B02 (`M03`-`M05`), F01 |
| ORQ-C3 | `MongoDB_ApplyReset` escribe `null` en `errorMessage`, `errorStacktrace`, `n8nNodeNameOnError`, `n8nExecutionId`, `startTimestamp`, `endTimestamp`, `durationSeconds`; `errorHistory[].failedAt` queda como string. | **CONDICIONAL** (`R-C3`) | ALTA | El schema declara esos campos sin `null` (solo `errorHistory[]` lo admite). `dateFields` con `null` podría dar 1970: POR VERIFICAR. | B02 (`L01`-`L08`, `L14`), F04, F06 |
| ORQ-A1 | `Wait_PollingDelay` con `amount: 15` sin `unit`. | **FALSO POSITIVO** | — | `v1.1` → segundos (D01). | A02, F01 |
| ORQ-A2a | Webhook sin autenticación. | **INTENCIONAL** | — | D06. | — |
| ORQ-A2b | Valores del body interpolados en queries y pipelines (`processName`, `processCustomId`, `operationDate`…). | **ENDURECIMIENTO** | MEDIA | Sin regex de validación en `Code_InitParams`/`Code_ParseRetryRequest`. Entrada interna. | — |
| ORQ-A3a | Retry mueve `RUNNING/QUEUED/COMPLETED/SKIPPED → PENDING`. | **INTENCIONAL** | — | D04: es la función de retry. | F04, F06 |
| ORQ-A3b | No se comprueba que el loop original haya terminado: dos loops podrían despachar el mismo `processCustomId`. | **ENDURECIMIENTO** | BAJA | Hipotético. | — |
| ORQ-A4 | Doc desincronizado (nodos inexistentes, sin documentar, sin `lastUpdated`, estados, enlace). | **DEFECTO de documentación** | MEDIA | **Corregido** (doc `beta 0.0.5`). La parte "falta `dataFAST_doc.md`" es **falso positivo** (D13). | A03 |
| ORQ-M1 | ACK parcial (`Respond_New` tras insertar logs). | **INTENCIONAL** | — | D03. | F01 |
| ORQ-M2a | `processName` por defecto `Sidis_Ingesta_Ventas_Diarias`. | **INTENCIONAL** | — | D08. | — |
| ORQ-M2b | `operationDate` sin validar (revienta al final en `$dateFromString`); `Code_PreExpandLogs` no valida el blueprint ni nombres duplicados (E11000 a mitad del insert). | **ENDURECIMIENTO** | MEDIA | Lectura del código. | — |
| ORQ-M3a | Loop sin cota ni watchdog; `HTTP_SendToSplitter` con timeout enorme. | **INTENCIONAL** | — | D07. | — |
| ORQ-M3b | Si `MongoDB_FetchOpLogs` devuelve `{}` (por `alwaysOutputData`) el loop cae en `WAIT` para siempre. | **ENDURECIMIENTO** | BAJA | Lectura de `Code_EvaluateDependencies`. | — |
| ORQ-M3c | Nodos Mongo/HTTP sin `retryOnFail`. | **PROPUESTA** | BAJA | Recomendación genérica del skill; no es regla del proyecto. | — |
| ORQ-M4 | Métrica singleton por `processName`; corridas concurrentes del mismo proceso se pisan. | **INTENCIONAL** | — | Diseño: un documento de métricas por proceso (`ux_metrics_processName`). Punto a vigilar. | — |
| ORQ-M4b | `currentProcessCustomId` sin índice en `Datafastprocessmetrics`. | **ENDURECIMIENTO** | BAJA | Colección chica. | B01 |
| ORQ-M5 | URL con host fijo. | **INTENCIONAL** | — | D16. | — |
| ORQ-B1 | Nombres genéricos (`Limit_Bypass1`, `pass`, `No Operation, do nothing`). | **PROPUESTA** | BAJA | Ahora documentados en el doc. | — |
| ORQ-B2 | Banco de pruebas en el workflow activo (`Code_TestPayload_New`, `Code_RETRY_*`). | **INTENCIONAL** | — | Ahora documentado; editar antes de usar. | — |

### 3.2 `dataFAST_splitter`

| ID | Hallazgo | Clasificación | Sev. | Evidencia / motivo | Cierra |
| :--- | :--- | :--- | :---: | :--- | :--- |
| SPL-A1 | `MongoDB_UpdateToQueued` por `_id` sin exigir `status: PENDING`. | **ENDURECIMIENTO** | MEDIA | D11/D12: limitación del nodo `update`. | — |
| SPL-A2 | El ACK espera N escrituras (update a `QUEUED` antes de responder). | **INTENCIONAL** | — | D02 (`architecture.md` §4.A). El doc decía "masivo": **corregido**. | — |
| SPL-A3 | Lote vacío o sin `operationsToExecute`: sin camino de respuesta. | **POR VERIFICAR** | BAJA | El orquestador no envía lotes vacíos; un POST externo sí. | F10 |
| SPL-M1 | Webhook sin auth; la URL del ejecutor usa `processName` del body. | **INTENCIONAL** (auth) / **ENDURECIMIENTO** (URL) | BAJA | D06. | — |
| SPL-M2 | `HTTP_CallExecutor` sin `onError`/`retryOnFail`/timeout. | **ENDURECIMIENTO** | MEDIA | El Sanador sella los `QUEUED` (nivel 2, D05). | F08 |
| SPL-M3 | `Wait` con `parameters: {}`. | **FALSO POSITIVO** | — | Default `v1.1` = 5 s (D01). Que no sea configurable es **PROPUESTA** BAJA. | A02 |
| SPL-M4 / M5 | Doc: nombre del `Wait`, nombre del ErrorHandler, nodos y comportamientos faltantes. | **DEFECTO de documentación** | BAJA | **Corregido** (doc `beta 0.0.2`). | A03 |
| SPL-B1 | Sin `lastUpdated`. | **DEFECTO de documentación** | BAJA | **Corregido**. | A03 |
| SPL-B2 | `fields` hardcodeados; `"=updatedAt"` con `=`; nombres genéricos. | **PROPUESTA** | BAJA | `"=updatedAt"` es una expresión que resuelve al literal `updatedAt`: funciona. | — |
| SPL-B3 | Credencial `id: "1"`. | **INTENCIONAL** | — | D15. | — |

### 3.3 `dataFAST_operations`

| ID | Hallazgo | Clasificación | Sev. | Evidencia / motivo | Cierra |
| :--- | :--- | :--- | :---: | :--- | :--- |
| OPS-A1 | Nodo `error` (`jsCode: "adgfg"`, deshabilitado) conectado a `op3`: sella COMPLETED sin trabajo. | **DEFECTO** (`R-OP1`) | BAJA | Verificado (S05). Es un workflow de demostración (D14). El código compila; fallaría con `ReferenceError`, no con error de sintaxis. | A01, F01b |
| OPS-A2 | Tres `Wait` de 15 s sin `unit`. | **FALSO POSITIVO** | — | `v1.1` → segundos (D01); son mocks (D14). | A02 |
| OPS-A3 | Updates por `_id` sin guarda de estado. | **ENDURECIMIENTO** | MEDIA | D11. Riesgo: `UpdateToCompleted` pisando un `FAILED` sellado por el Sanador. | — |
| OPS-A4 | `durationSeconds` entero se serializa como `int` y el schema pide `double`. | **CONDICIONAL** | BAJA | Probabilidad ~0,1 % (milisegundos exactos). | B02 (`L10`) |
| OPS-M1 / M2 | Doc: `n8nExecutionId` no lo escribe `UpdateToRunning`; diagrama de 3 rutas; sin `lastUpdated`; sin `errorWorkflow`. | **DEFECTO de documentación** | MEDIA | **Corregido** (doc `beta 0.0.2`). | A03 |
| OPS-M3 | `Code_PrepareRunning` sin validar `body`: payload vacío lanza excepción tras el ACK. | **ENDURECIMIENTO** | BAJA | El Sanador la atrapa (nivel 4). | F11 |
| OPS-M4 | `updatedAtDate`, `lastUserId`, `lastUserName` fuera del schema. | **INTENCIONAL** | — | D09. | B02 (`L13`) |
| OPS-B1 | Nombres `process`, `process4`, `process5`. | **INTENCIONAL** | — | Mocks (D14). | — |
| OPS-B3 | `webhookId` duplicado en los tres `Wait`. | **PROPUESTA** | BAJA | Residuo de copiar y pegar; sin efecto. | — |
| OPS-B4 | Switch con `$('Code_PrepareRunning').item`. | **INTENCIONAL** | — | Patrón que genera `Sidis_dataFast_Sync_Blueprint`. | — |

### 3.4 `dataFAST_ErrorHandler`

| ID | Hallazgo | Clasificación | Sev. | Evidencia / motivo | Cierra |
| :--- | :--- | :--- | :---: | :--- | :--- |
| EH-A1 | `MongoDB_Unified_Update` y `MongoDB_CheckExecutor` sin guarda de estado: un log ya `COMPLETED` podría sellarse `FAILED`. | **ENDURECIMIENTO** | MEDIA | D11. Ventana: los 2 s de `Wait_Buffer`. | — |
| EH-A2 | `processCustomId` en `fields` del `Unified_Update`; en el nivel 4 sale de una regex y puede ser `null`. | **CONDICIONAL** | BAJA | `processCustomId` es `string` en el schema (B02 `L12`). En los niveles 1-3 viene del log. | B02 (`L12`), F11 |
| EH-A3 | `MongoDB_UpdateMetricsFailed` (`$project` + `$merge … replace`) borra `moduleName`, `moduleStage`, `moduleExecutionId`, `n8nModuleExecutionId`, `totalRetriesCount`, `retryHistory`. | **DEFECTO** (`R-EH3`) | **ALTA** | Verificado. `Sidis_ModuleOrchestrator` busca las métricas por `moduleExecutionId`: tras un fallo capturado por el Sanador, la etapa no ve el `FAILED` y espera para siempre. | F07 |
| EH-A4 | `errorMessage` interpolado sin escapar dentro del pipeline JSON. | **DEFECTO** (`R-EH4`) | MEDIA | Verificado: `Code_SanitizePayload` no lo escapa. Cualquier mensaje con comillas o saltos de línea rompe el aggregate y la métrica no se actualiza. | F07 |
| EH-A5 | Doc desincronizado (nombres, nodos, "única escritura", alerta del nivel 4). | **DEFECTO de documentación** | MEDIA | **Corregido** (doc `beta 0.0.2`). | A03 |
| EH-M1 | `Wait_Buffer` sin `unit`. | **FALSO POSITIVO** | — | `v1.1` → 2 s (D01). | A02 |
| EH-M2 | Contadores inflados en sellados masivos; `currentStatus: FAILED` aunque otras ejecuciones paralelas sigan. | **POR VERIFICAR** | MEDIA | `MongoDB_UpdateMetricsFailed` corre una vez por ítem. | F07, F08 |
| EH-M3 | `Code_SanitizePayload` toma el primer `"_id"` del JSON del error. | **ENDURECIMIENTO** | BAJA | Puede no ser un log. | — |
| EH-M4 | Transiciones `PENDING→FAILED` y `QUEUED→FAILED` "no declaradas". | **FALSO POSITIVO** | — | Están en `architecture.md` §2 (D05). | — |
| EH-M5 | `currentProcessCustomId` sin índice. | **ENDURECIMIENTO** | BAJA | = ORQ-M4b. | B01 |
| EH-M6 | `sendTo` fijo y credencial de prueba. | **INTENCIONAL** | — | Desarrollo. | — |
| EH-B1 | Nodo `Gmail` con nombre por defecto. | **PROPUESTA** | BAJA | Sugerido: `Send_Error_Alert`. | — |
| EH-B2 | URLs con `/workflow` repetido. | **FALSO POSITIVO** | — | D10. El otro punto (slug en vez de ID en fail-fast) queda **POR VERIFICAR** (BAJA). | — |
| EH-B3 | `errorsHistory.operationName` guarda el nombre del workflow. | **ENDURECIMIENTO** | BAJA | Documentado en el doc. | — |

## 4. Defectos confirmados (para el plan de correcciones)

Orden sugerido. **No se corrige nada en este plan:** solo reporte, docs, agente y pruebas.

| # | ID | Qué cambiar | Archivo |
| :--- | :--- | :--- | :--- |
| 1 | `R-C1` | Restaurar `"errorWorkflow": "AbgAI4dfkto9XyCU"` en `settings` (o reexportar desde la instancia si ya está configurado). | `workflows/dataFAST.json` |
| 2 | `R-C2` | Cambiar `"$NOW"` por `"$$NOW"` en `MongoDB_InitMetrics`, `…UpdateMetricsSuccess`, `…UpdateMetricsFailed_Logical` y `…RetryMetrics`. | `workflows/dataFAST.json` |
| 3 | `R-C2b` | En `MongoDB_UpdateMetricsSuccess`, tomar `createdAt`/`createdAtDate` de `$metric` (`{ $first: "$metric.createdAt" }`). | `workflows/dataFAST.json` |
| 4 | `R-EH3` | Incluir los campos de módulo y retry en el `$project` (o usar `$set` / `whenMatched: merge`). | `workflows/dataFAST_ErrorHandler.json` |
| 5 | `R-EH4` | Armar el pipeline en un Code node con `JSON.stringify` (o escapar `errorMessage`). | `workflows/dataFAST_ErrorHandler.json` |
| 6 | `R-C2c`, `R-C3` | **Si B02 los confirma:** no enviar `null` (usar `$unset` o dejar el campo fuera), valores `double` explícitos (`$toDouble`), `failedAt` como fecha, y centinelas válidos para `endTimestamp`/`lastSuccessfulExecution`. | `workflows/dataFAST.json` |
| 7 | `R-OP1` | Cablear el trabajo real de `op3` o enviarlo a `Code_UnroutedFailure`. | `workflows/dataFAST_operations.json` |

**Después**, y solo si hace falta: guardas de estado (`updateOne` con `{_id, status}`) en los 4 workflows; validación de inputs en el orquestador; `retryOnFail` en los nodos de red. Son decisiones de **endurecimiento**.

Antes de implementar cualquiera: plan en `plans/`, registro en `registry.md` y aprobación del usuario.

## 5. Descartados (no son errores)

Para el agente y para quien lea el reporte original. El detalle de cada decisión está en [design-decisions.md](../knowledge/design-decisions.md).

| De la revisión original | Por qué se descarta |
| :--- | :--- |
| `Wait` sin `unit` (6 nodos en los 4 workflows del núcleo) | `typeVersion 1.1` → segundos (D01). |
| "Transiciones no declaradas / inválidas" (retry, `PENDING→FAILED`, `QUEUED→FAILED`) | Retry y Sanador son funcionalidad documentada (D04, D05). |
| ACK del splitter "no inmediato" y ACK de `Respond_New` "parcial" | Decisión de diseño (D02, D03). |
| Webhooks sin autenticación | Convención del repo (D06). |
| Loop sin timeout, `HTTP_SendToSplitter` con timeout enorme | Decisión conocida (D07). |
| `processName` por defecto y banco de pruebas en el workflow | Pruebas manuales (D08). |
| `updatedAtDate`, `lastUserId`, `lastUserName` | Campos extra permitidos (D09). |
| `n8nDomain` con `/workflow` | Es la ruta real (D10). |
| "Falta `dataFAST_doc.md`" | Convención `dataFAST_*_doc.md` (D13). |
| Credenciales `id: "1"`, host fijo | Importación / instancia única (D15, D16). |
| Nombres `process*` y `$('Code_PrepareRunning').item` en operations | Mock de demostración y patrón del generador (D14). |
| Métrica singleton por `processName` | Diseño: un documento de métricas por proceso. |
| "Syntax error" en el nodo `error` | `adgfg` compila; es un `ReferenceError` en ejecución. |

## 6. Cambios aplicados con esta evaluación

- **Docs sincronizados:** `dataFAST_doc.md` (`beta 0.0.5`), `…splitter_doc.md`, `…operations_doc.md` y `…ErrorHandler_doc.md` (`beta 0.0.2`). Nombres reales de nodos, estados, nodos de prueba, `lastUpdated` y una sección 8 de intencionales y defectos conocidos. Los JSON no se tocaron.
- **Conocimiento:** nuevo [design-decisions.md](../knowledge/design-decisions.md) (fuente única para distinguir bug de diseño).
- **Agente `Workflow Reviewer`:** lee `design-decisions.md` antes de reportar, aplica las reglas anti falso positivo (Wait, estados, guardas, schemas), clasifica cada hallazgo (DEFECTO / CONDICIONAL / ENDURECIMIENTO / PROPUESTA) con evidencia y puede entregar tabla en texto si `ReportFindings` no está disponible. Los skills genéricos (`02`, `11`) no se modificaron.
- **Pruebas:** nueva carpeta `tests/validacion_repo/` (scripts y plan manual). `check_workflows_static.js` y `check_docs_sync.js` ya se ejecutaron sin tocar la BD; su salida es la base de los hallazgos "verificado".

## 7. Qué falta cerrar (lo hace el usuario)

| Pendiente | Caso | Resultado que cambia la clasificación |
| :--- | :--- | :--- |
| ¿El validator real rechaza los `null`/tipos? | B01, B02 | `rechaza` → ORQ-C2c y ORQ-C3 pasan a **DEFECTO** (severidad CRÍTICA para ORQ-C2a). `acepta` → ENDURECIMIENTO. |
| ¿Tiene `errorWorkflow` la instancia? | C01, F09 | Vacío → ORQ-C1 se confirma. Configurado → "export desactualizado" (reexportar). |
| ¿Los `Wait` están en segundos? | F01 (< 5 min) | Se confirma D01. |
| ¿`dateFields` con `null` escribe 1970? | F04 | POR VERIFICAR → DEFECTO o descartado. |
| ¿Contadores inflados y lote vacío? | F07, F08, F10 | POR VERIFICAR → ENDURECIMIENTO o descartado. |
| ¿El agente ya no repite los falsos positivos? | E01 | Calibración. |

Las salidas se pegan en [RESULTADOS.md](../../tests/validacion_repo/RESULTADOS.md).

## 8. Archivos revisados

- `workflows/dataFAST.json`, `dataFAST_splitter.json`, `dataFAST_operations.json`, `dataFAST_ErrorHandler.json`; además `Sidis_ModuleOrchestrator.json` y `Sidis_dataFast_Sync_Blueprint.json` para contrastar patrones.
- `workflows/docs/dataFAST_doc.md`, `…splitter_doc.md`, `…operations_doc.md`, `…ErrorHandler_doc.md`.
- `collections/schemas/Datafastoperationlogs.schema.json`, `Datafastprocessmetrics.schema.json`, `Datafastprocess.schema.json`.
- `docs/knowledge/architecture.md`, `CHANGELOG.md`, `docs/INCIDENT_REPORT.md`.
- Historial git de `dataFAST.json` y los docs.
- Código fuente de n8n: `Wait.node.ts`.
