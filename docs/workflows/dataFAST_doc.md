# [dataFAST] Orquestador Principal

`Version beta 0.0.20` | `Development` | `MongoDB` | `n8n`

`lastUpdated: 2026-12-04`

---

## 0. PENDIENTES & MEJORAS
*   [x] **Fase 3 - Procesamiento Secuencial de Fechas:** Resuelto fuera de este workflow mediante un controlador standalone nuevo — ver `workflows/core/dataFAST_sequential_dates_controller.json` y su doc (`docs/workflows/dataFAST_sequential_dates_controller_doc.md`). No se modificó `dataFAST` para esto.
*   [x] **Ruta única de entrada + ACK inmediato:** `Webhook_dataFAST_Entry` (antes `Webhook_Retry`) pasó a ser el único punto de entrada HTTP activo (path `datafast-entry`), aceptando tanto ejecuciones NEW como RETRY, y respondiendo de inmediato (fire-and-forget) en ambas ramas en vez de esperar a que termine el pipeline. Ver sección 4.
*   [ ] **Fase 3 - Balanceo de Carga Adaptativo:** Integrar lógica para pausar despachos si el clúster experimenta degradación de CPU/conexiones.

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.0.20` | 2026-12-04 | Claude Code | **El reintento también limpia `errorDetails`** (plan `AJUSTES-PILOTO`, P11): `Code_ValidateAndPrepareReset` lo guarda en la entrada de `errorHistory`, lo pone en `null` en los logs que se reinician, lo conserva en los demás y `MongoDB_ApplyReset` lo escribe. `errorDetails` es el detalle de MongoDB que deja el ErrorHandler. Verificado en un n8n 1.89.0 desechable: tras el reintento, el log `COMPLETED` queda con `errorDetails: null` y el detalle en `errorHistory`. | `AJUSTES-PILOTO` |
| `beta 0.0.19` | 2026-12-02 | Claude Code | **`projectCode` en lo que crea** (plan `N8N-MULTIPROYECTO`, la base de control es de un solo proyecto): `Code_PreExpandLogs` copia a cada log el `projectCode` del blueprint de `Datafastprocess`, y los `$merge` a `Datafastprocessmetrics` que pueden insertar (`MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess`, `MongoDB_UpdateMetricsFailed_Logical`, `MongoDB_RetryMetrics`) lo llevan desde el log. No va fijo en el JSON: el mismo workflow sirve a cualquier proyecto. Sus nodos MongoDB son todos de control: el despliegue les pone la credencial de la base de control. | `N8N-MULTIPROYECTO` |
| `beta 0.0.18` | 2026-12-02 | Claude Code | **Cadencia de la operación** (decisión 4 del usuario): `Code_PreExpandLogs` lee `cadence` de cada operación de `Datafastprocess` (la pone `build_project.js` desde la línea `Cadencia` de la cabecera) y la evalúa contra la fecha de la corrida en UTC: `diaria` (o sin el campo) corre siempre, `semanal (<día>)` solo ese día y `fin de mes` solo el último día del mes. La que no toca nace `SKIPPED`, como las de `isActive: false`, y el log lleva `skipReason` (`"isActive: false"`, `"cadencia semanal (lunes): 2026-12-01 es martes"`; `null` en las demás). Una cadencia desconocida, o una fecha que no lo es con una cadencia que no es diaria, se rechaza por `Respond_Rejected_PreExpandLogs`. Verificado en un n8n 1.89.0 desechable. | `CABECERA-GENERADOR` |
| `beta 0.0.17` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `beta 0.0.16` | 2026-11-26 | Claude Code | Notas adhesivas sin enlaces a la instancia vieja (`app.sidis.ai` con IDs de workflow): nombran el workflow como texto. Regla: ningún valor del ambiente en los JSON. Lienzo reordenado con `deploy/build/layout_workflows.js` (columnas por distancia al disparador, ramas debajo, sin solapes; solo cambian posiciones). **Una respuesta por origen:** `Respond_Rejected` y `Respond_Error` se dividen en una copia idéntica por cada salida de error que llegaba a ellas (7 nodos), para que el lienzo no tenga abanicos de conexiones; el comportamiento no cambia. | `ENTORNOS-PRUEBAS` |
| `beta 0.0.15 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `beta 0.0.15` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_SendToSplitter` lleva la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `beta 0.0.14` | 2026-11-22 | Claude Code | G5 (URL base de la instancia): `HTTP_SendToSplitter` calcula `<base>/webhook/webhook-splitter`. La URL base se obtiene de la propia instancia con `$execution.resumeUrl.split("/webhook-waiting/")[0]` (n8n la construye con su `WEBHOOK_URL`; verificado en `app.sidis.ai`: `https://app.sidis.ai/sidis/workflow/webhook-waiting/<id>`), así que ya no va escrita a mano. Es portabilidad, no cambia el número de nodos. |
| `beta 0.0.13` | 2026-11-21 | Claude Code | G3 (limpieza): se eliminan el banco de pruebas manual (`Trigger_Manual_Test`, `Set_TestMode`, `Switch_TestMode`, `Code_TestPayload_New`, `Code_RETRY_FULL`, `Code_RETRY_GROUP` y la nota `Doc_BancoPruebas`) y los dos `NoOp` sin función (`pass`, `No Operation, do nothing`; `Switch_ActionRouter` y `Wait_PollingDelay` se conectan directo). 46 a 37 nodos. Se prueba con `curl` (§2.1). Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.13` | 2026-11-21 | Claude Code | F0: `Code_InitParams` acepta también `operationSpecificDate` como fecha de la operación (nombre que usan la interfaz y el workflow de control; `operationDate` tiene prioridad) y `Code_RouteEntryMode` valida ambos campos como fecha ISO. G (paso 1): `Respond_New` y `Respond_Retry` devuelven también `n8nExecutionId` (el id de esta ejecución), para que quien lanza la corrida (control, controlador de fechas, módulo) pueda consultarla por la API de n8n. Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.12` | 2026-11-21 | Claude Code | R-NET1 (B1, paso 4): `HTTP_SendToSplitter` con `onError: continueRegularOutput`, sin reintento (el splitter duplicaría el despacho si recibe el lote dos veces; desde su beta 0.0.6 además ignora lo que ya no está `PENDING`). Si el envío falla, el flujo sigue y el siguiente sondeo relee Mongo: lo `PENDING` se reenvía, lo `QUEUED` no. Nuevo `Code_CheckDispatchFailures` entre `HTTP_SendToSplitter` y `Wait_PollingDelay`: tras 3 envíos fallidos seguidos aborta con un error (el ErrorHandler sella lo `PENDING`), para no sondear eternamente contra un splitter caído. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.11` | 2026-11-21 | Claude Code | A8 (N10): un `RETRY_FULL` se rechaza con 409 mientras el proceso sigue en ejecución. Nuevo nodo `MongoDB_FetchMetricForRetry` (lee la métrica por `currentProcessCustomId`, con `alwaysOutputData` y salida de error a `Respond_Error`) entre `MongoDB_FetchForRetry` y `Code_ValidateAndPrepareReset`; este lee ahora los logs de `MongoDB_FetchForRetry` y la métrica de su entrada. Si la métrica del `processCustomId` está en `RUNNING`, lanza «El proceso sigue en ejecucion (metrica RUNNING) y no se relanza un RETRY_FULL hasta que termine» (409 por `Respond_Rejected`). `RETRY_GROUP` no se bloquea. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.10` | 2026-11-20 | Claude Code | A10 (N6): `Limit_Bypass` y `Limit_Bypass1` declaran `maxItems: 1` (antes iban sin parámetros, con el default de n8n). | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.9` | 2026-11-20 | Claude Code | R-TRZ1 (A7): los logs que escribe el workflow llevan `updatedAtDate` y `updatedBy` (y `createdAtDate` en los inserts), con las fechas como BSON date. `Code_PreExpandLogs` (una sola marca de tiempo para `createdAt` y `updatedAt`, más `createdAtDate`, `updatedAtDate` y `updatedBy`) y `MongoDB_InsertPending` (`dateFields`); `Code_ValidateAndPrepareReset` y `MongoDB_ApplyReset` (16 campos, `updatedAtDate` y `updatedBy`). | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.8` | 2026-11-20 | Claude Code | N2: `Code_RouteEntryMode` valida los valores del webhook que acaban en consultas Mongo (`processName`, `processCustomId`, `moduleName`, `moduleExecutionId`, `n8nModuleExecutionId`, `sequenceExecutionId`, `n8nSequenceExecutionId`: solo letras, números y `_ . : -`, máximo 100; `moduleStage` numérico; `operationDate` fecha ISO) y rechaza con 400 por `Respond_Rejected`. `MongoDB_ReadDatafastprocess`, `MongoDB_FetchOpLogs` y `MongoDB_FetchForRetry` escapan el valor con `JSON.stringify`. R-API1 (resto): `MongoDB_FetchForRetry` y `MongoDB_ApplyReset` con `continueErrorOutput` hacia el nuevo `Respond_Error`, que responde 500 con motivo genérico en vez de 200 vacío. R-C2d / N5: `MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess` y `MongoDB_UpdateMetricsFailed_Logical` conservan `totalRetriesCount` y `retryHistory` (con `0` y `[]` por defecto); antes una corrida NEW, un SUCCESS o un FAILED los borraba. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.7` | 2026-11-17 | Claude Code | Reintentos sin id responden 400 (N1). Lecturas que pueden devolver 0 documentos con `alwaysOutputData` (`MongoDB_ReadDatafastprocess`, `MongoDB_FetchForRetry`) y 404 de blueprint inexistente en NEW (`Code_PreExpandLogs` → `Respond_Rejected`) (N3). R-API1 queda parcial. |
| `beta 0.0.6` | 2026-11-17 | Claude Code | Rechazos de reintento con HTTP 4xx y motivo (R-API1): `Respond_Rejected` (404 sin operaciones, 409 reintentos agotados, 400 resto), en vez de 200 vacío. |
| `beta 0.0.5` | 2026-10-13 | Claude Code | Sincronización del doc con el JSON: nombres reales de nodos, flujo de cierre de métricas, estados `QUEUED`/`RUNNING`, nodos de prueba y sección 8 (comportamientos intencionales y defectos conocidos). **Sin cambios en el workflow.** | `REVIEW-EVAL-VALIDATION` |
| `beta 0.0.4` | 2026-07-30 | Claude Code | `Code_InitParams` acepta `sequenceExecutionId` / `n8nSequenceExecutionId` del payload de entrada (vía `dataFAST_ModuleOrchestrator` o directo desde `dataFAST_sequential_dates_controller`) y `Code_PreExpandLogs` los escribe en cada documento de `Datafastoperationlogs`. `MongoDB_InsertPending` los incluye automáticamente por su mapeo dinámico de campos. Quedan en `null` en ejecuciones que no vienen del controlador de fechas. | `F4-EXT-DES-FECHAS` |
| `beta 0.0.3` | 2026-07-29 | Claude Code | Ruta única de entrada: reactivación de `Webhook_Retry` (renombrado `datafast-entry`), nuevo router `Code_RouteEntryMode`/`If_EntryModeRouter` que discrimina NEW vs RETRY en un solo webhook, y ACK HTTP inmediato en la rama NEW (`Respond_New`, insertado entre `Limit_Bypass` y `Set_Mode_New`) además de la reactivación de `Respond_Retry`. El pipeline completo sigue ejecutando en background tras responder. | `Fase 2 — ACK inmediato ecosistema` |
| `beta 0.0.2` | 2026-07-15 | Antigravity | Incorporación de la lógica de reintentos parciales y completos (Retry Logic) con soporte para modos RETRY_FULL y RETRY_GROUP, incluyendo reseteo selectivo de registros de operaciones y actualización acumulativa de métricas. | `[Retry Logic Integration]` |
| `beta 0.0.1` | 2026-07-15 | Antigravity | Reestructuración y estandarización del documento según la guía de documentación y metadatos del proyecto. | `[Initial Documentation Setup]` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise

---

## 2. DESCRIPCIÓN FUNCIONAL

El workflow `dataFAST` actúa como el **Cerebro Logístico Cohesivo** del ecosistema distribuido de procesamiento masivo de datos. Sus responsabilidades exclusivas son:
0.  **Punto de Entrada Único (`Webhook_dataFAST_Entry`, path `datafast-entry`; antes `Webhook_Retry`):** Recibe TODAS las peticiones HTTP POST de arranque, tanto ejecuciones nuevas como reintentos, en un único webhook. `Code_RouteEntryMode` discrimina el `entryMode` (`NEW` vs `RETRY`) según si el `body` trae `mode: RETRY_FULL|RETRY_GROUP` + `processCustomId`; `If_EntryModeRouter` bifurca hacia `Code_InitParams` (NEW) o `Code_ParseRetryRequest` (RETRY). `Trigger_Manual_Test` alimenta el mismo router para pruebas manuales.
1.  **Ejecución de Nuevos Procesos (Modo NEW):**
    *   Leer la configuración maestra (*blueprint*) de un proceso desde la colección `Datafastprocess`.
    *   Planificar dinámicamente las sub-operaciones en MongoDB Atlas poblando el lote inicial de tareas en `Datafastoperationlogs`.
    *   Responder con ACK HTTP inmediato (`Respond_New`, 200, `{status: "accepted", processCustomId, mode: "NEW"}`) apenas se insertan los logs `PENDING`, sin esperar a que corra el resto del pipeline.
    *   Aprovisionar su ciclo de vida analítico en `Datafastprocessmetrics` en estado `RUNNING`.
2.  **Gestión de Reintentos (Modo RETRY):**
    *   Reejecutar procesos fallidos o parciales vía el mismo webhook único.
    *   Soportar reintentos de tipo `RETRY_FULL` (resetea únicamente sub-operaciones en estado `FAILED`, `RUNNING` o `QUEUED`, dejando intactas las `COMPLETED` y `SKIPPED`) y `RETRY_GROUP` (resetea un listado específico de operaciones).
    *   Validar los límites máximos de reintentos (`retryAttempts`) de cada operación antes de relanzar el proceso.
    *   Responder con ACK HTTP inmediato (`Respond_Retry`, 200) apenas se aplica el reseteo en Mongo.
    *   Actualizar de forma acumulativa y atómica el registro analítico en `Datafastprocessmetrics`, registrando el número de reintento, modo, operaciones seleccionadas y marca temporal en el arreglo `retryHistory`.
3.  **Monitoreo y Polling Activo:** Tras responder el ACK, el pipeline sigue ejecutando en background: coordina la ejecución asíncrona basada en un motor lógico de dependencias e invoca al Splitter mediante polling activo (bucle de 15 segundos), absteniéndose de procesar cargas de trabajo de cómputo pesado directamente.

---

### 2.1 Cómo probar (G3: sustituye al banco de pruebas del lienzo)

El workflow ya no incluye el disparador manual ni su selector de pruebas (`Trigger_Manual_Test`, `Set_TestMode`, `Switch_TestMode`, `Code_TestPayload_New`, `Code_RETRY_FULL`, `Code_RETRY_GROUP`). Se prueba con un POST al webhook de entrada (los `curl` sirven también con el workflow en modo de prueba, usando la URL `webhook-test`):

```bash
# Ejecución nueva
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/datafast-entry -H 'Content-Type: application/json' \
  -d '{"processName":"<proceso>","operationDate":"2026-07-01","triggeredBy":"manual_test","customParameters":{}}'

# Reintento completo (solo si el proceso NO sigue en RUNNING: si no, 409)
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/datafast-entry -H 'Content-Type: application/json' \
  -d '{"processCustomId":"<id del proceso>","mode":"RETRY_FULL","triggeredBy":"manual_retry"}'

# Reintento de un grupo de operaciones
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/datafast-entry -H 'Content-Type: application/json' \
  -d '{"processCustomId":"<id del proceso>","mode":"RETRY_GROUP","operations":["<operacion>"],"triggeredBy":"manual_retry"}'
```

El ACK devuelve `processCustomId` y `n8nExecutionId`. Los escenarios de `tests/simulation/escenarios.js` automatizan estas llamadas.

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```
 [Webhook_dataFAST_Entry (NEW)]               [Webhook_dataFAST_Entry (RETRY)]
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ Code_InitParams        │                 │ Code_ParseRetryRequest │ ◄── Valida payload de reintento
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ MongoDB_ReadSidisproc  │                 │ MongoDB_FetchForRetry  │ ◄── Lee logs de Datafastoperationlogs
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ Code_PreExpandLogs     │                 │ Code_ValidatePrepReset │ ◄── Valida límites/resetea a PENDING
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ MongoDB_InsertPending  │                 │ MongoDB_ApplyReset     │ ◄── Persiste reseteos en logs
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ Limit_Bypass           │                 │ Limit_Bypass1          │
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ Respond_New            │                 │ Respond_Retry          │ ◄── Responde HTTP 200 al cliente
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             ▼                                          ▼
 ┌────────────────────────┐                 ┌────────────────────────┐
 │ Set_Mode_New           │                 │ Set_Mode_Retry         │ ◄── Mapea variables de contexto
 └────────────────────────┘                 └────────────────────────┘
             │                                          │
             └───────────────────┬──────────────────────┘
                                 │
                                 ▼
                    ┌──────────────────────────┐
                    │ Code_ResolveContext      │ ◄── Punto de convergencia único
                    └──────────────────────────┘
                                 │
                                 ▼
                    ┌──────────────────────────┐
                    │ IF_Is_New_Execution      │
                    └───────────┬──────────────┘
                               / \
                       SÍ     /   \   NO
                             /     \
                            ▼       ▼
        ┌───────────────────────┐  ┌───────────────────────┐
        │ MongoDB_InitMetrics   │  │ MongoDB_RetryMetrics  │ ◄── Registra el reintento en métricas
        └───────────┬───────────┘  └───────────┬───────────┘
                    │                          │
                    └─────────────┬────────────┘
                                  │
                                  ▼
                     ┌──────────────────────────┐
      ┌─────────────►│ MongoDB_FetchOpLogs      │ ◄── [INICIO LOOP POLLING] Lee logs de corrida
      │              └────────────┬─────────────┘
      │                           ▼
      │              ┌──────────────────────────┐
      │              │ Code_EvaluateDependencies│ ◄── Resuelve mapa lógico dependencies
      │              └────────────┬─────────────┘
      │                           ▼
      │              ┌──────────────────────────┐
      │              │ Switch_ActionRouter      │
      │              └──────────────────────────┘
      │
      │   ├─ EXEC (1) ─► HTTP_SendToSplitter ─► Wait_PollingDelay (15 s) ─────────────────────────────┐
      │   ├─ WAIT (2) ─────────────────────────► Wait_PollingDelay (15 s) ─────────────────────────────┤
      └───────────────────────────────── (vuelve a MongoDB_FetchOpLogs) ◄──────────────────────────────┘
          ├─ DONE (3) ─► MongoDB_UpdateMetricsSuccess         ◄── Sella SUCCESS en Datafastprocessmetrics
          └─ FAIL (4) ─► MongoDB_UpdateMetricsFailed_Logical  ◄── Sella FAILED (dependencia rota)
```

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

*   **`Webhook_dataFAST_Entry`** (path `datafast-entry`; antes `Webhook_Retry`): Único endpoint HTTP POST activo del workflow. Reemplaza el antiguo path exclusivo de retries — ahora acepta el contrato NEW y el contrato RETRY en el mismo `body`.
*   **`Code_RouteEntryMode`**: Discrimina `entryMode: "NEW"|"RETRY"` a partir del `body` recibido (RETRY si `mode` es `RETRY_FULL`/`RETRY_GROUP` y viene `processCustomId`; NEW en cualquier otro caso).
*   **`If_EntryModeRouter`**: Bifurca hacia `Code_InitParams` (NEW) o `Code_ParseRetryRequest` (RETRY) según `entryMode`.
*   **`Respond_New`**: ACK HTTP 200 inmediato en la rama NEW, insertado entre `Limit_Bypass` y `Set_Mode_New` — responde `{status: "accepted", processCustomId, mode: "NEW"}` sin esperar al resto del pipeline (mismo patrón fire-and-forget que ya usaba `Respond_Retry`).
*   **`Code_InitParams`**: Declara las variables operativas `processName` (ej: `Demo_Ingesta_Ventas_Diarias`) y `operationDate` (fecha de corte). Incorpora la clave de auditoría `triggeredBy` (identificador del usuario o sistema).
*   **`MongoDB_ReadDatafastprocess`**: Lee la estructura del proceso de negocio (blueprint) desde `Datafastprocess` filtrando por `processName`.
*   **`Code_PreExpandLogs`**: Expande masivamente la configuración duplicando los ítems de acuerdo a `parallelBatchCount`. Inyecta `processCustomId` (UUID v4) y traduce la inactividad (`isActive: false`) y la cadencia que no toca ese día (`cadence` de la operación frente a la fecha de la corrida, en UTC: `semanal (<día>)`, `fin de mes`; `diaria` o sin el campo corre siempre) al estado de control `SKIPPED`, con su motivo en `skipReason` (`null` en las que corren). Inicializa los campos de reintento (`retryAttempts`, `retryCount: 0`, `isSelected: true`, `errorHistory: []`, `executionHistory: []`).
*   **`MongoDB_InsertPending`**: Guarda masivamente los registros generados en la colección transaccional `Datafastoperationlogs` con estado `PENDING` (o `SKIPPED`).
*   **`Limit_Bypass`** / **`Limit_Bypass1`**: Reducen el flujo de confirmaciones de MongoDB a un único elemento técnico para evitar bucles repetitivos downstream.
*   **`MongoDB_InitMetrics`**: Aggregate sobre `Datafastprocess` con `$lookup` a `Datafastprocessmetrics` y `$merge` (`on: processName`, `whenMatched: replace`, `whenNotMatched: insert`): crea o reinicia el documento analítico del proceso con `currentStatus: RUNNING`, incrementa `totalExecutionsCount` y conserva los acumulados previos, incluidos `lastExecutionDurationSeconds` y `averageDurationSeconds` (`null` si no existen). Sin histórico, `totalDurationSecondsSum` arranca en `double` 0 (`$toDouble`). No es un `insert` simple.
*   **`Code_ParseRetryRequest`**: Valida y parsea el cuerpo de la solicitud de reintento (`processCustomId`, `mode`, `operations`, `triggeredBy`).
*   **`MongoDB_FetchForRetry`**: Recupera todos los logs de ejecución para el `processCustomId` desde `Datafastoperationlogs`.
*   **`MongoDB_FetchMetricForRetry`** (beta 0.0.11, A8): Lee de `Datafastprocessmetrics` la métrica cuyo `currentProcessCustomId` es el del reintento. Sin documento devuelve un item vacío (`alwaysOutputData`); un fallo de base de datos va a `Respond_Error` (500).
*   **`Code_ValidateAndPrepareReset`**: Ejecuta las reglas de validación de reintentos. **Rechaza un `RETRY_FULL` mientras la métrica de ese `processCustomId` siga en `RUNNING`** (409): los logs `RUNNING`/`QUEUED` tienen su ejecutor vivo y resetearlos a `PENDING` duplicaría su ejecución (A8). Controla que no se exceda el límite de reintentos (`retryAttempts`), determina qué registros se van a resetear (`RETRY_FULL` vs `RETRY_GROUP`), marca el flag `isSelected`, incrementa el `retryCount`, limpia marcas de tiempo de ejecución previas, y almacena el estado de error en `errorHistory` y la ejecución en `executionHistory`.
*   **`MongoDB_ApplyReset`**: Realiza un update atómico en `Datafastoperationlogs` aplicando el reseteo de los campos modificados.
*   **`Respond_Retry`**: Responde HTTP 200 al cliente indicando que la solicitud de reintento ha sido aceptada (`status: accepted`).
*   **`Respond_Error_FetchForRetry`**, **`Respond_Error_FetchMetricForRetry`**, **`Respond_Error_ApplyReset`** (una por origen desde el 2026-11-26; antes un solo `Respond_Error`): (beta 0.0.8, R-API1): Respuesta 500 `{status: "error", reason}` para la salida de error de `MongoDB_FetchForRetry` y `MongoDB_ApplyReset` (fallo de base de datos en un reintento). El motivo es genérico a propósito: no se filtra el mensaje interno. Las tres copias son idénticas (lo comprueba `test_a1_a4_robustez.js`): están separadas para que cada salida de error tenga su respuesta al lado en el lienzo.
*   **`Respond_Rejected_RouteEntryMode`**, **`Respond_Rejected_PreExpandLogs`**, **`Respond_Rejected_ParseRetryRequest`**, **`Respond_Rejected_ValidateAndPrepareReset`** (una por origen desde el 2026-11-26; antes un solo `Respond_Rejected`): (beta 0.0.6, R-API1; ampliado en beta 0.0.7 con blueprint inexistente en NEW y `mode` RETRY sin `processCustomId`, que responde 400 desde `Code_RouteEntryMode`): Responde el rechazo de `Code_ParseRetryRequest` y `Code_ValidateAndPrepareReset` (salida de error de ambos nodos, `continueErrorOutput`). Body `{status: "rejected", reason}`. Código: 404 si no existen operaciones para el `processCustomId`, 409 si se agotaron los reintentos, 400 en el resto (payload inválido, operaciones inexistentes, nada que reejecutar). Las cuatro copias son idénticas.
*   **`Set_Mode_New`** / **`Set_Mode_Retry`**: Configuran variables contextuales estandarizadas para el flujo según el tipo de ejecución (NEW vs RETRY).
*   **`Code_ResolveContext`**: Punto de convergencia que unifica el payload contextual y prepara un contrato de ejecución común.
*   **`IF_Is_New_Execution`**: Evalúa si se trata de una nueva ejecución (`NEW`) o un reintento (`RETRY_FULL` / `RETRY_GROUP`) para enrutar el registro de métricas.
*   **`MongoDB_RetryMetrics`**: Aggregation pipeline que incrementa de forma atómica el campo `totalRetriesCount` en `Datafastprocessmetrics` y adjunta detalles de la re-ejecución al arreglo `retryHistory`. Conserva `totalDurationSecondsSum`, `lastExecutionDurationSeconds` y `averageDurationSeconds`.
*   **`MongoDB_FetchOpLogs`**: Nodo inicial del bucle de polling. Recupera el estado actual de todas las operaciones de la corrida desde `Datafastoperationlogs` utilizando el `processCustomId`.
*   **`Code_EvaluateDependencies`**: Núcleo algorítmico que construye el mapa de dependencias y despacha las tareas listas (resolviendo `COMPLETED` y `SKIPPED` de manera análoga). Emite el código de decisión.
*   **`Switch_ActionRouter`**: Bifurca el flujo según el resultado de la evaluación (`1: EXEC`, `2: WAIT`, `3: DONE`, `4: FAIL`).
*   **`HTTP_SendToSplitter`**: Petición asíncrona POST enviada al Splitter con las operaciones listas (`operationsToExecute`).
*   **`Wait_PollingDelay`**: Pausa la secuencia operativa 15 segundos para liberar CPU antes de reevaluar.
*   **`MongoDB_UpdateMetricsSuccess`**: Un solo aggregate (`$group` de los logs de la corrida + `$lookup` a la métrica + `$merge`) que marca `SUCCESS`, calcula la duración de la corrida (`$$NOW` menos `currentStartTimestamp`, en segundos con 2 decimales) en un `$addFields` previo, la guarda en `lastExecutionDurationSeconds`, la suma a `totalDurationSecondsSum`, incrementa `totalSuccessCount`, recalcula `averageDurationSeconds` y fija `lastSuccessfulExecution`. Conserva `createdAt`/`createdAtDate` leyéndolos de la métrica (`$metric`).
*   **`MongoDB_UpdateMetricsFailed_Logical`**: Salida `FAIL (4)` del router. Aggregate con `$merge` sobre `Datafastprocessmetrics` que marca `FAILED`, suma `totalFailedCount` y añade a `errorsHistory` la entrada `Orchestrator_LogicalFailure` (dependencia rota: hay operaciones `FAILED` sin cómputo activo). Registra `lastExecutionDurationSeconds`; no suma a `totalDurationSecondsSum` ni cambia `averageDurationSeconds`.

**Banco de pruebas manual:** eliminado en G3 (ver §2.1 «Cómo probar»). Antes, `Trigger_Manual_Test` → `Set_TestMode` → `Switch_TestMode` → `Code_TestPayload_New`/`Code_RETRY_FULL`/`Code_RETRY_GROUP` emitían un payload de prueba que entraba por `Code_RouteEntryMode`.

---

## 5. REGLAS DE NEGOCIO Y MATRIZ DE ESTADOS

Las transiciones de estado e inyección de datos de negocio siguen las siguientes reglas:
*   **Estados del log:** `PENDING` (a la espera de dependencias), `SKIPPED` (`isActive: false`, o su cadencia no toca en la fecha de la corrida; cuenta como terminado, y `skipReason` dice por qué), `QUEUED` (el splitter se apropió del lote; el orquestador lo ignora), `RUNNING` (el ejecutor trabaja), `COMPLETED` y `FAILED`. El orquestador solo despacha `PENDING` con dependencias satisfechas y, mientras haya `QUEUED`/`RUNNING`, espera.
*   **Retry:** `RETRY_FULL` y `RETRY_GROUP` devuelven operaciones a `PENDING` (ver `docs/knowledge/design-decisions.md`, D04); no es una transición inválida.
*   Si una operación posee `isActive: false` en el blueprint $\rightarrow$ El estado inicial se fuerza a `SKIPPED`.
*   Si la cadencia de la operación (`cadence`: `semanal (<día>)` o `fin de mes`) no toca en la fecha de la corrida $\rightarrow$ El estado inicial se fuerza a `SKIPPED`, con `skipReason`. Un `RETRY_GROUP` que la nombre la lleva a `PENDING` y la ejecuta igual (D04): es la forma de correrla a mano fuera de su día.
*   Si el Orquestador detecta que una operación tiene dependencias $\rightarrow$ Espera a que todas estén en `COMPLETED` o `SKIPPED`.
*   Si hay dependencias no resueltas pero no quedan procesos activos (todos cayeron en `FAILED` o no avanzan) $\rightarrow$ Emite código de error `4 (FAIL)` interrumpiendo el flujo para mitigar deadlocks.
*   **Métricas de duración:** `totalDurationSecondsSum` solo acumula corridas `SUCCESS`; `lastExecutionDurationSeconds` guarda la duración de la última corrida terminada (éxito o fallo) y `averageDurationSeconds` = `totalDurationSecondsSum / totalSuccessCount` (ambos `null` sin histórico).

---

## 6. ESTÁNDARES DE INGENIERÍA APLICADOS

*   **Trazabilidad de Metadatos:** En cumplimiento estricto de la normativa de base de datos:
    *   Se inyectan `createdAtDate` y `updatedAtDate` calculados mediante truncado al día.
    *   Los campos `createdBy` y `updatedBy` heredan dinámicamente el nombre del flujo actual (`$workflow.name`).
    *   Se inicializa y asocia el ID de proceso (`processCustomId`) a todas las tareas hijas.
*   **Optimización de Memoria:** Uso de nodos `Limit` para aplanar respuestas de MongoDB y liberación inmediata de memoria entre iteraciones.

---

## 7. MONITOREO Y EXCEPCIONES

*   **Red de Seguridad Global (diseño):** debe estar vinculado al gestor de errores a nivel de metadatos (`errorWorkflow: "AbgAI4dfkto9XyCU"`). **Desde el 2026-11-13 `settings` declara `errorWorkflow: "AbgAI4dfkto9XyCU"`, igual que el splitter (`saveExecutionProgress`, `callerPolicy: workflowsFromSameOwner`). Esto corrige R-C1: el `errorWorkflow` se había perdido en `30c814e`.** Si el motor de polling o la base de datos caen por fallas de conexión o desbordamiento, el error invoca al sanador para que cambie el estado transaccional e indexado a `FAILED` e informe al personal de soporte técnico.

---

## 8. COMPORTAMIENTOS INTENCIONALES Y DEFECTOS CONOCIDOS

Catálogo completo en [`docs/knowledge/design-decisions.md`](../../docs/knowledge/design-decisions.md). Lo que aplica a este workflow:

**Intencional (no es un error):**
*   `Wait_PollingDelay` tiene `amount: 15` sin `unit`: en `typeVersion 1.1` el default es **segundos** (D01).
*   `Respond_New` responde tras insertar los logs porque devuelve `processCustomId` (D03).
*   Los retries llevan operaciones de `FAILED`/`RUNNING`/`QUEUED` (y, en `RETRY_GROUP`, también `COMPLETED`/`SKIPPED`) de vuelta a `PENDING` (D04).
*   El polling no tiene timeout (D07); `Code_InitParams` usa un `processName` por defecto de pruebas (D08); el webhook no tiene autenticación (D06); `HTTP_SendToSplitter` usa un host fijo (D16).

**Defectos abiertos (se corrigen en un plan aparte):**

**Resueltos (plan `VALIDACION-SIMULACION`, 2026-11-13):**
*   **R-C1:** `settings` vuelve a declarar `errorWorkflow` (ver §7).
*   **R-C2c:** `endTimestamp` y `lastSuccessfulExecution` en `null` (1a corrida y reintentos) ya los admite el schema de métricas (D18).
*   **R-C3 (2026-11-16):** los `null` que escribe `MongoDB_ApplyReset` al reintentar y `errorHistory[].failedAt` como texto ya los admite el schema de logs (D19, tipos flexibles).

**Resueltos (plan `METRICAS-DURACION`, 2026-11-13):**
*   **R-C2:** `updatedAt` usaba `"$NOW"` (field path inexistente) en `MongoDB_InitMetrics`, `MongoDB_UpdateMetricsSuccess`, `MongoDB_UpdateMetricsFailed_Logical` y `MongoDB_RetryMetrics`. Ahora usa `"$$NOW"`.
*   **R-C2b:** `MongoDB_UpdateMetricsSuccess` perdía `createdAt`/`createdAtDate` tras el `$group`. Ahora los toma de `$metric`.
