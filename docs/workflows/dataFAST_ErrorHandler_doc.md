# [dataFAST_ErrorHandler] Gestor de Errores Global

`Version beta 0.2.9` | `Development` | `MongoDB` | `n8n`

`lastUpdated: 2026-12-07`

---

## 0. PENDIENTES & MEJORAS
*   [ ] **Canal de mensajería del aviso** (C2, pendiente de Tyson; el nodo `Gmail` se quitó el 2026-11-26): conectar el canal elegido (API de notificaciones, Slack, Teams…) en los tres `NoOp_Notify_*`, con el formato de la sección 4.
*   [ ] **Canales de alerta:** webhooks de Slack o Teams.
*   [ ] **Diferenciación de criticidad** según el rol del fallo (ahora `role`/`roleLabel` ya viajan en el aviso).

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.2.9` | 2026-12-07 | Claude Code | La orden de `--find-rejected` que añade `Code_AnalyzeExecution` al `errorMessage` empieza por `python3 .modules/dataFAST/deploy/deploy.py`, no por `deploy.py`, para que se pueda pegar tal cual desde la raíz del proyecto (lo pidió el piloto tras probar `ec3f854`). | `FILAS-Y-HUERFANOS` |
| `beta 0.2.8` | 2026-12-07 | Claude Code | **La orden para ver las filas** (plan `FILAS-Y-HUERFANOS`, P1). Cuando un validador rechaza el documento de un ejecutor (código 121), `Code_AnalyzeExecution` añade al `errorMessage`, ya rellenada, la orden « · filas: deploy.py --find-rejected --process P --operation OP --date D». La necesita porque, en una salida agregada, MongoDB genera el `_id` del documento rechazado al insertar y ese `_id` no lleva a ninguna fila. Lo hace solo con el rol `EXECUTOR` y con proceso, operación y fecha conocidos. Verificado en un n8n 1.89.0 desechable: la orden del log, ejecutada tal cual, muestra la fila rechazada. | `FILAS-Y-HUERFANOS` |
| `beta 0.2.7` | 2026-12-07 | Claude Code | **Sin los valores rechazados** (plan `FILAS-Y-HUERFANOS`, P2; decisión D30). `Code_AnalyzeExecution` cambia `consideredValue` y `consideredValues` de `errInfo` por `<omitido>` en `errorDetails`, y la regla del `errorMessage` ya no lleva «, valor …». Antes, el valor rechazado, que con datos de un cliente puede ser un dato personal, llegaba al log y a `errorsHistory` de la métrica (que copia el `errorMessage`). Quedan el campo, la regla, la razón, el tipo y el `_id`. Verificado en un n8n 1.89.0 desechable con un validador de tipo: el valor no aparece ni en el log ni en la métrica. | `FILAS-Y-HUERFANOS` |
| `beta 0.2.6` | 2026-12-05 | Claude Code | **El motivo del modo degradado en el log** (plan `AVISOS-DESPLIEGUE`, P2). n8n 1.89.0 deja el código HTTP del fallo de `HTTP_GetFailedExecution` en `error.cause.message` ("401 - …") y en la pila, no en un campo propio. `Code_AnalyzeExecution` lo saca de ahí y lo guarda en `apiStatus`. Su `roleLabel`, que encabeza el `errorMessage` del log, pasa a decir:<br>• «Fallo (modo degradado: la API de n8n respondio 401; revisa la credencial n8n API)», si hay código;<br>• «… sin respuesta de la API de n8n, <motivo>», si no lo hay.<br>Antes decía siempre «sin contexto de la API». Verificado en un n8n 1.89.0 desechable con una API key revocada. La comprobación al desplegar la hace `dataFAST_check`. | `AVISOS-DESPLIEGUE` |
| `beta 0.2.5` | 2026-12-04 | Claude Code | **El detalle de MongoDB en el log** (plan `AJUSTES-PILOTO`, P11). n8n 1.89.0 guarda el `errInfo` de un `MongoServerError` en `resultData.error`, el error que da la API: `failingDocumentId` y `details` con la regla del validador. `Code_AnalyzeExecution` lo toma de ahí y, si la API no respondió, del Error Trigger. Con él:<br>• **`errorMessage`** añade, en la misma línea, el `_id` del documento y las reglas que no se cumplieron, hasta cinco: «… Document failed validation · documento _id "m1": faltan zz_obligatorio».<br>• **`errorDetails`**, campo nuevo, guarda `code`, `codeName` y `errInfo` enteros, como texto JSON. Es texto porque una regla puede llevar claves con `$` (`$expr`).<br>`Code_BuildSeal` y `MongoDB_Unified_Update` lo escriben en el log. Un error sin `errInfo` no cambia. Verificado en un n8n 1.89.0 desechable con un `$merge` que viola un validador `required`. | `AJUSTES-PILOTO` |
| `beta 0.2.4` | 2026-11-26 | Claude Code | **Sin nodo de correo (decisión del usuario):** `Gmail` se sustituye por `NoOp_Notify`, en el mismo punto y con las mismas tres entradas (`Code_AnalyzeExecution`, `Code_NormalizeExternalFailFast`, `Code_BuildReconcile`). El aviso queda preparado para otro canal de mensajería; su formato está en la sección 4. Fuera `DATAFAST_ALERT_EMAIL` y la credencial Gmail. Después, `NoOp_Notify` se divide en un punto por flujo (`NoOp_Notify_AnalyzeExecution`, `_NormalizeExternalFailFast`, `_BuildReconcile`) y el lienzo se reordena: cada flujo en su franja, sin conexiones sobre nodos. | `ENTORNOS-PRUEBAS` |
| `beta 0.2.3` | 2026-11-26 | Claude Code | Sin datos personales en el repo: el nodo `Gmail` envía a `alertas@example.com` (el despliegue lo cambia por `DATAFAST_ALERT_EMAIL`) y su credencial es la de ejemplo `Gmail_example` (el despliegue la resuelve por `N8N_GMAIL_CRED_NAME`). Variables: `docs/guides/environment-configuration.md`. | `INTEGRACION-DFA` |
| `beta 0.2.2` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_GetFailedExecution` y `HTTP_GetCandidate` llevan la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. Los enlaces de las alertas (`n8nDomain` de `Code_AnalyzeExecution` y `Code_NormalizeExternalFailFast`) siguen con `resumeUrl`, porque los abren personas desde fuera. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `beta 0.2.1` | 2026-11-22 | Claude Code | G5 (URL base de la instancia): `HTTP_GetFailedExecution`, `HTTP_GetCandidate` y los enlaces de las alertas (`n8nDomain` en `Code_AnalyzeExecution` y `Code_NormalizeExternalFailFast`) se derivan de la instancia. La URL base se obtiene de la propia instancia con `$execution.resumeUrl.split("/webhook-waiting/")[0]` (n8n la construye con su `WEBHOOK_URL`; verificado en `app.sidis.ai`: `https://app.sidis.ai/sidis/workflow/webhook-waiting/<id>`), así que ya no va escrita a mano. Es portabilidad, no cambia el número de nodos. |
| `beta 0.2.0` | 2026-11-21 | Claude Code | G2: **reconciliador de ejecuciones muertas** (7 nodos nuevos, entrada `Schedule_Reconcile` cada 10 min). Cubre lo que el error workflow no dispara (reinicio de n8n, falta de memoria, cortes de red). Lee los logs `PENDING`/`QUEUED`/`RUNNING` sin actividad hace más de 15 min, consulta la API (`GET /executions/{id}` de cada candidata; la API pública de n8n 1.89 solo admite `status` = `error`, `success` o `waiting` en el listado, así que no se puede listar lo que está en curso) y sella como `FAILED` los logs cuya ejecución responsable ya no corre. Pruebas locales `test_g2_reconciler.js` (27/27). Subido a n8n el 2026-11-21. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.1.1` | 2026-11-21 | Claude Code | F1: `Code_NormalizeExternalFailFast` reconoce `source: "control"` (aviso del workflow de control, plantilla `template_datafast_control`): rol `CONTROL`, nombre `dataFAST_control (despacho de …)` y el mensaje tal cual; solo notifica, no sella nada. Además convierte los índices con `Number()`. Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.1.0` | 2026-11-21 | Claude Code | **Reescritura: la API de n8n es la fuente de verdad.** El workflow pasa de 23 a 12 nodos. Se elimina la deducción por niveles (tres consultas a Mongo por `n8nExecutionId`, `n8nParentExecutionId` y `n8nProcessExecutionId`), la regex sobre el payload del error, los cinco `Set_*`, el `Switch` y el nivel 4. Ahora: `Error_Trigger_Global` → `Wait_Buffer` → `HTTP_GetFailedExecution` (GET `/executions/{id}?includeData=true`, credencial `n8nApi`, 3 intentos) → `Code_AnalyzeExecution` (clasifica la ejecución caída por su nodo de entrada, extrae su contexto y decide qué sellar) → aviso (`Gmail`) en paralelo al sellado (`If_HasSealQuery` → `MongoDB_FindSealable` → `Code_BuildSeal` → `MongoDB_Unified_Update` → `MongoDB_UpdateMetricsFailed`). Sin la API entra en modo degradado: un único filtro por el id de la ejecución. El sellado solo toca logs `PENDING`/`QUEUED`/`RUNNING`, y un splitter caído sella únicamente lo que reclamó y sigue `QUEUED`. Las métricas se actualizan una sola vez por fallo, solo si hubo sellado y solo en corridas `RUNNING` o `FAILED`. El aviso incluye tipo de fallo, proceso, módulo, operación, fecha y si hubo contexto de la API. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.4` | 2026-11-20 | Claude Code | R-TRZ1 (A7): los logs que escribe el workflow llevan `updatedAtDate` y `updatedBy` (y `createdAtDate` en los inserts), con las fechas como BSON date. Los cinco `Set_*_Error_Data` asignan `updatedAtDate` y `updatedBy` (`$workflow.name`) y `MongoDB_Unified_Update` los escribe. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.3` | 2026-11-16 | Claude Code | `MongoDB_UpdateMetricsFailed` pasa de `$project` + `$merge replace` a `$set` + `$unset: "_id"` + `$merge replace`: conserva los campos de módulo y de reintento de la métrica (R-EH3). Los textos de `errorsHistory` (`operationName`, `nodeName`, `message`) se escapan con `JSON.stringify` y `$literal`, así que un mensaje con comillas, saltos de línea o `$` ya no rompe el pipeline (R-EH4). | `VALIDACION-SIMULACION` |
| `beta 0.0.2` | 2026-10-13 | Claude Code | Sincronización del doc con el JSON: nombres reales de nodos (`Gmail`, `IF_Is_*`, `Set_*_Error_Data`, `Code_Early_Fail_Context`, `Switch_EarlyFailure_Workflow`, `ItemLists_Split_IDs`), entrada `Trigger_ExternalFailFast`, escritura de métricas y sección 8. El archivo conserva el nombre `dataFAST_ErrorHandler_doc.md` (D13). **Sin cambios en el workflow.** | `REVIEW-EVAL-VALIDATION` |
| `beta 0.0.1` | 2026-07-15 | Antigravity | Reestructuración y estandarización del documento según la guía de documentación y metadatos del proyecto. | `[Initial Documentation Setup]` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise
*   **Credencial:** una credencial `n8nApi` (clave y URL base de la API de n8n) en el almacén de credenciales; la clave no va en el JSON.

---

## 2. DESCRIPCIÓN FUNCIONAL

`dataFAST_ErrorHandler` es la **red de seguridad** del ecosistema. Despierta cuando falla otro workflow con `errorWorkflow` asignado, y hace tres cosas:
1.  **Entender qué falló.** Lee la ejecución caída con la API interna de n8n: lo que recibió (body del webhook) y lo que calculó cada nodo. De ahí sale el rol del workflow (ejecutor, splitter, orquestador de proceso…), el proceso, el módulo y la operación. No depende de que el error traiga un id ni de que un log ya lleve el id de la ejecución.
2.  **Sellar lo que quedó huérfano** en `Datafastoperationlogs` como `FAILED` y marcar la métrica del proceso, siempre con guarda de estado (solo lo que sigue sin terminar).
3.  **Avisar** al equipo de soporte, en paralelo al sellado: el aviso sale aunque MongoDB no responda.

---

### 2.1 Reconciliador de ejecuciones muertas (G2)

El error workflow solo se dispara si n8n lo lanza. Si la instancia se reinicia o se queda sin memoria, la ejecución queda caída sin aviso y sus logs siguen `RUNNING`/`QUEUED`/`PENDING` para siempre. Una segunda entrada con cron lo corrige leyendo la API:

1. `MongoDB_FindStaleLogs`: logs activos sin cambios hace más de 15 min, del más antiguo al más reciente.
2. `Code_FindDead`: para cada log, las ejecuciones que deben seguir vivas (`PENDING`: orquestador del proceso `n8nProcessExecutionId`; `QUEUED`: splitter `n8nParentExecutionId`; `RUNNING`: su ejecutor `n8nExecutionId`, y siempre el orquestador del proceso). Máximo 200 candidatas por pasada.
3. `HTTP_GetCandidate`: `GET /executions/{id}` de cada candidata (sin datos). Solo cuenta como muerta si la API dice `error`, `crashed`, `canceled` o `success` (con el log aún activo, una anomalía), o responde 404 (ya no existe). `running`, `waiting`, `new` o un fallo de la propia consulta no se sellan.
4. `Code_BuildReconcile`: arma un único `aggregate` con `$merge` para los logs (guarda de 15 min y de estado en el filtro), otro para las métricas, y el aviso.
5. `MongoDB_Reconcile_Seal` y `MongoDB_Reconcile_Metrics`: sellan. **La métrica del proceso solo se cierra si murió su orquestador**; si solo murió un ejecutor, el orquestador (vivo) lo resuelve por su cuenta. El aviso sale por `Gmail` en paralelo.

Límites: no corta ejecuciones colgadas pero vivas (para eso, `executionTimeout`, G4). Los aggregate con `$merge` no devuelven items, por eso `alwaysOutputData`. Primera versión (listas `status=running`): abortó en n8n porque la API no admite ese filtro; no selló nada (corrección en esta versión).

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```
[ Error_Trigger_Global ] ◄── Captura la caída de cualquier workflow vinculado
         │
[ Wait_Buffer (2 s) ] ◄── Deja que n8n guarde los datos de la ejecución caída
         │
[ HTTP_GetFailedExecution ] ◄── API de n8n: GET /executions/{id}?includeData=true (3 intentos)
         │
[ Code_AnalyzeExecution ] ◄── Rol (por el nodo de entrada) + contexto + filtro de sellado
         │
         ├──────────────────────────────┐ (en paralelo)
         ▼                              ▼
[ If_HasSealQuery ]                [ NoOp_Notify_AnalyzeExecution ] ◄── Aviso (canal pendiente; sale aunque Mongo caiga)
    │ sí
    ▼
[ MongoDB_FindSealable ] ◄── Logs del filtro que siguen sin terminar
    │
[ Code_BuildSeal ] ◄── Una actualización FAILED por log (sin logs: se detiene)
    │
[ MongoDB_Unified_Update ] ◄── Sella en Datafastoperationlogs
    │
[ MongoDB_UpdateMetricsFailed ] ◄── Una sola vez: marca la métrica del proceso

[ Trigger_ExternalFailFast ] ──► [ Code_NormalizeExternalFailFast ] ──► [ NoOp_Notify_NormalizeExternalFailFast ]
   (entrada alterna: los controladores de fechas avisan un fallo de negocio sin que n8n lo haya capturado)
```

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

*   **`Error_Trigger_Global`**: disparador de n8n. Entrega el id de la ejecución caída, el workflow, el último nodo, el mensaje y el stack.
*   **`Wait_Buffer`**: espera 2 s (`typeVersion 1.1`, segundos por defecto, D01) para que n8n termine de guardar los datos de la ejecución caída antes de leerla.
*   **`HTTP_GetFailedExecution`**: `GET <base de la instancia>/api/v1/executions/{id}?includeData=true` con la credencial `n8nApi`. Es una lectura, así que reintenta (3 intentos, 3 s) con timeout de 15 s; si sigue fallando continúa (`continueRegularOutput`).
*   **`Code_AnalyzeExecution`**: el cerebro. (1) Arma los datos del error. (2) Si la API respondió, recorre `runData` en orden de ejecución y toma el primer valor de `processCustomId`, `processName`, `moduleName`, `moduleExecutionId`, `operationName`, `parallelizationValue`, fecha y `triggeredBy`; clasifica por el **nodo de entrada** presente en la ejecución (los nombres de esos nodos son contrato de cada workflow). (3) Decide el filtro de sellado (`sealQuery`) según el rol, siempre sobre logs sin terminar. Ver la tabla de roles abajo.
*   **`NoOp_Notify_AnalyzeExecution`**, **`NoOp_Notify_NormalizeExternalFailFast`**, **`NoOp_Notify_BuildReconcile`**: un punto de aviso por flujo (error trigger, aviso del controlador de fechas, reconciliador), sin canal todavía (el `Gmail` se quitó el 2026-11-26; uno por flujo para que el lienzo no tenga conexiones largas entre franjas). Al elegir el canal, los tres llaman al mismo notificador (p. ej. un sub-workflow). Reciben el **formato común del aviso**, que debe reproducir ese canal:
    *   asunto: `Error en workflow: <failedWorkflowName>`;
    *   campos: `failedWorkflowName`, `failedId` (ejecución), `lastNodeExecuted`, `roleLabel` (tipo de fallo), `processCustomId`, `processName`, `moduleName` y `moduleExecutionId`, `operationName` (con `#<parallelizationValue>` si es una partición), `operationDate`, `triggeredBy`, `apiContext`/`apiNote` (si el contexto se leyó con la API de n8n o en modo degradado), `workflowUrl`, `executionUrl`, `timestamp` (UTC), `errorMessage` y `errorStack`;
    *   sale en paralelo al sellado: no depende de Mongo.
*   **`If_HasSealQuery`**: ¿hay algo que sellar? Los orquestadores de módulos y controladores de fechas solo avisan.
*   **`MongoDB_FindSealable`**: `find` con el filtro del rol; `executeOnce` y `alwaysOutputData`.
*   **`Code_BuildSeal`**: una actualización `FAILED` por log encontrado, con mensaje `<tipo de fallo>: <error>`, stack, último nodo y la trazabilidad (`updatedAt`, `updatedAtDate`, `updatedBy`). Sin logs, no devuelve nada y el flujo se detiene.
*   **`MongoDB_Unified_Update`**: `update` por `_id` de `Datafastoperationlogs` (fechas como BSON date vía `dateFields`).
*   **`MongoDB_UpdateMetricsFailed`**: aggregate + `$merge` sobre `Datafastprocessmetrics`, **una sola vez por fallo** (`executeOnce`). Filtra por el `currentProcessCustomId` del primer log sellado y solo si la métrica está `RUNNING` o `FAILED` (no reabre una corrida con éxito). Marca `FAILED`, suma `totalFailedCount`, agrega a `errorsHistory`, registra `lastExecutionDurationSeconds` y conserva el resto de campos (R-EH3, R-EH4).
*   **`Trigger_ExternalFailFast`** / **`Code_NormalizeExternalFailFast`**: entrada alterna (`executeWorkflowTrigger`) para el controlador de fechas, que avisa un fallo de negocio. Normalizan el payload (con `role: DATES_CONTROLLER` y el contexto) y van al aviso; no sellan nada.

### Roles y qué se sella

| Nodo de entrada de la ejecución caída | Rol | Qué se sella (siempre solo lo que sigue sin terminar) |
| :--- | :--- | :--- |
| `Webhook_ReceiveSingleOp` | `EXECUTOR` | Su operación, por la clave única (`processCustomId` + `operationName` + `parallelizationValue`), en `PENDING`, `QUEUED` o `RUNNING`. |
| `Webhook_ReceiveBatch` | `SPLITTER` | Lo que ese splitter reclamó y sigue `QUEUED` (`n8nParentExecutionId` = id de la ejecución). Lo no reclamado sigue `PENDING` y el orquestador lo reenvía. |
| `Webhook_dataFAST_Entry` | `PROCESS_ORCHESTRATOR` | Lo `PENDING` de su `processCustomId` (NEW o RETRY). Si cayó antes de crearlo, no hay nada que sellar. |
| `Webhook_BatchController` | `BATCH_CONTROLLER` | Su log `batch_controller`. |
| `Webhook_BatchWorker` | `BATCH_WORKER` | Su log `batch_worker` con su `batchIndex`. |
| `Webhook_CollectionMgmtController` | `CM_CONTROLLER` | Su log `collection_management_controller`. |
| `Webhook_CollectionMgmtWorker` | `CM_WORKER` | Su operación. |
| `Webhook_ModuleOrchestrator` | `MODULE_ORCHESTRATOR` | Nada: solo avisa, con el módulo y su `moduleExecutionId`. El fallo de las etapas lo sellan los procesos. |
| `Webhook_SequentialDatesController` | `DATES_CONTROLLER` | Nada: solo avisa. |
| Otro (p. ej. ejecución manual) | `UNKNOWN` | Nada: solo avisa. |

**Modo degradado (la API no responde):** un único filtro por el id de la ejecución caída — `n8nExecutionId` (ejecutor), `n8nParentExecutionId` + `QUEUED` (splitter) o `n8nProcessExecutionId` + `PENDING` (orquestador de proceso) — y el aviso indica que no hubo contexto. Sin id de ejecución no hay nada que sellar.

---

## 5. REGLAS DE NEGOCIO Y MATRIZ DE ESTADOS

1.  **Solo se sella lo que sigue sin terminar.** El filtro de `MongoDB_FindSealable` ya excluye `COMPLETED`, `FAILED` y `SKIPPED`: un lote reenviado o un log que terminó justo antes no se pisa.
2.  **Un ejecutor caído** sella solo su operación; las demás del lote siguen. Un **splitter caído** sella lo reclamado que no llegó a despacharse. Un **orquestador de proceso caído** cierra lo `PENDING`, que nadie iba a ejecutar.
3.  **La métrica se marca una sola vez por fallo**, y solo si se selló algo. Mientras otras operaciones del mismo proceso sigan en marcha, la métrica dice `FAILED` y el orquestador cierra la corrida después (N15).
4.  **El aviso no depende del sellado.** Sale en paralelo y lleva el contexto leído de la API.

**Transiciones a `FAILED` que aplica el Sanador:** `RUNNING→FAILED`, `QUEUED→FAILED` y `PENDING→FAILED` según el rol (D05).

---

## 6. ESTÁNDARES DE INGENIERÍA APLICADOS

*   **Una sola fuente de verdad:** lo que la ejecución caída realmente recibió y calculó, no lo que se pueda deducir de los logs.
*   **Un solo sellado (DRY):** una cadena lineal `Find → BuildSeal → Update` para todos los roles, en lugar de ramas por nivel.
*   **Resiliencia de notificación (Fan-Out):** el aviso sale en paralelo al sellado y no depende de MongoDB.
*   **Guarda de estado en la propia consulta:** el filtro de sellado nunca incluye logs terminados.

---

## 7. MONITOREO Y EXCEPCIONES

*   **Registro analítico:** el fallo también se agrega a `errorsHistory` de `Datafastprocessmetrics` (`operationName` guarda el nombre del workflow fallido).
*   **Qué mirar si algo no se selló:** la ejecución del ErrorHandler en n8n. `Code_AnalyzeExecution` deja `role`, `apiContext`, `apiNote` y `sealQuery`; si `apiContext` es `false`, el motivo está en `apiNote`.

---

## 8. COMPORTAMIENTOS INTENCIONALES Y DEFECTOS CONOCIDOS

Catálogo completo en [`docs/knowledge/design-decisions.md`](../../docs/knowledge/design-decisions.md). Lo que aplica a este workflow:

**Intencional (no es un error):**
*   `Wait_Buffer` tiene `amount: 2` sin `unit`: en `typeVersion 1.1` el default es **segundos** (D01).
*   Las transiciones `PENDING/QUEUED/RUNNING → FAILED` son el trabajo del Sanador (D05).
*   `MongoDB_Unified_Update` actualiza por `_id` sin guarda propia (D11), pero los `_id` salen de un `find` que ya filtró por estado. Queda la ventana de milisegundos entre el `find` y el `update`.
*   `n8nDomain` incluye `/workflow`; la URL `.../workflow/workflow/<id>` es correcta (D10).
*   Las caídas de los orquestadores de módulos y del controlador de fechas solo avisan: no hay nada propio que sellar.

**Resueltos:** R-EH3 y R-EH4 (2026-11-16). Prueba: `tests/offline/test_errorhandler_metricas.js`. Pruebas de la versión 0.1.0: `tests/offline/test_c1_errorhandler_api.js` y los escenarios S05, S20, S16, S22 y S25.

**Defectos abiertos:** ninguno propio de este workflow.

**Puntos a vigilar (no confirmados):**
*   Una respuesta muy grande de la API (controlador batch con cientos de lotes) puede tardar. El timeout de 15 s y el modo degradado lo acotan.
*   En `errorsHistory`, `operationName` guarda el nombre del workflow fallido, no el de la operación.
*   Los nombres de los nodos de entrada (`Webhook_*`) son el contrato con el que se clasifica: un workflow nuevo con otro nombre de entrada se clasifica como `UNKNOWN` (solo avisa) hasta añadirlo a `Code_AnalyzeExecution`.
