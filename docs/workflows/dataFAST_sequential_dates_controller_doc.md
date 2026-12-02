# [sequential_dates_controller] Controlador Secuencial de Fechas Ecosistema dataFAST

`Version beta 0.0.12` | `Development` | `MongoDB` | `n8n`

---

## 0. PENDIENTES & MEJORAS
* [x] **ACK inmediato del propio controlador:** el webhook de entrada ahora responde (`Respond_SequenceAccepted`, 200) justo después de `If_ValidPayload`, antes de despachar ninguna fecha. Los antiguos `Respond_SequenceSuccess`/`Respond_SequenceFailed` (que disparaban un segundo `respondToWebhook` sin receptor al terminar/abortar toda la secuencia, potencialmente horas después) se reemplazaron por `NoOp_SequenceSuccessEnd`/`NoOp_SequenceFailedEnd`.
* [x] **Referencias cruzadas dentro del loop de polling:** eliminadas. `HTTP_GetDispatchedExecution`, `MongoDB_PollProcessStatus` y `Code_EvaluatePollResult` solo referencian nodos del propio sub-loop (`Wait_ProcessPolling` y entre ellos), cuyos índices de run siempre están alineados; la query de métricas se precalcula en `Code_ExtractCorrelationId` y viaja en el item.
* [x] **`maxPollingAttempts` eliminado:** el sondeo ya no mide duración ni progreso: pregunta a la API de n8n si el target sigue vivo (ver §4.1). Desde la beta 0.0.8 desaparecen también el latido y los regímenes `IDLE`/`RUNNING`.
* [ ] **Verificar `continueOnFail`/`onError` en `HTTP_DispatchTarget`:** se configuró `continueOnFail: true` (property clásica, compatible con versiones recientes de n8n vía alias interno a `onError: continueRegularOutput`). Confirmar en el editor de la instancia real que el nombre/valor de esta property sigue vigente en la versión de n8n desplegada, y que el item de error resultante trae el campo `error` que consume `If_DispatchFailed`.
* [ ] **Cancelación del target al cortar:** cuando el controlador declara `TIMEOUT` deja de esperar, pero **no cancela** la ejecución aguas abajo (la API pública de n8n 1.89 no tiene endpoint para detenerla). Queda como mejora futura (estado `CANCELLED` y lectura en el sondeo del orquestador).
* [ ] **Notificaciones Slack/Teams:** al igual que `dataFAST_ModuleOrchestrator`, hoy la alerta de Fail-Fast solo llega por Gmail (nodo reutilizado de `dataFAST_ErrorHandler`).

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.0.13` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `beta 0.0.12` | 2026-11-26 | Claude Code | Notas adhesivas sin enlaces a la instancia vieja (`app.sidis.ai` con IDs de workflow): nombran el workflow como texto. Regla: ningún valor del ambiente en los JSON. La nota de `ExecuteWorkflow_TriggerAlert` ya no nombra a Gmail. Lienzo reordenado con `deploy/build/layout_workflows.js` (columnas por distancia al disparador, ramas debajo, sin solapes; solo cambian posiciones). `Respond_ErrorInvalidPayload` se divide en una copia por origen (`_ValidPayload`, `_BlueprintOk`). | `ENTORNOS-PRUEBAS` |
| `beta 0.0.11 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `beta 0.0.11` | 2026-11-25 | Claude Code | R-URL1 (plan `INTEGRACION-DFA`, D0): `HTTP_GetDispatchedExecution` y `Code_PrepareDispatch` (línea `const base = "http://localhost:5678"; // N8N_BASE_URL`) llevan la URL **interna** de ejemplo escrita literal (`http://localhost:5678`) en lugar de derivarla de `$execution.resumeUrl`, que da la URL pública y no siempre es alcanzable desde el propio n8n (caso SUICHE7B, k8s). El despliegue (`deploy/deploy.py`) la reemplaza en la copia con el `N8N_BASE_URL` del ambiente; el JSON versionado no cambia por ambiente. Mismo arreglo que la copia de SUICHE7B, que queda reconciliada. No cambia el número de nodos. Pendiente de subir a n8n. | `INTEGRACION-DFA` |
| `beta 0.0.8` | 2026-11-21 | Claude Code | **G1: el sondeo pregunta a la API de n8n si el target sigue vivo.** El ACK del target trae el id de su ejecución (`n8nModuleExecutionId` del módulo, `n8nExecutionId` del proceso) y `HTTP_GetDispatchedExecution` hace `GET /executions/{id}` en cada sondeo, antes de leer las métricas. Una ejecución que ya no está en curso (`error`, `crashed`, `canceled`, 404, o `success` sin cerrar la métrica) falla la fecha al siguiente sondeo, en lugar de esperar el límite de inactividad (15 min a 6 h). Un módulo termina bien cuando su orquestador termina en `success`. **Elimina** `MongoDB_PollHeartbeat`, `MongoDB_CountModuleProcesses`, `Code_SetExpectedCount`, `If_IsModuleTarget`, la huella de progreso, los regímenes `IDLE`/`RUNNING`, el presupuesto por módulo y el estado `STALLED`; `idleLimitSeconds` y `runningLimitSeconds` se ignoran (queda `maxWaitSeconds`). El aviso fail-fast ya no lleva `stalledSeconds` ni `progressSnapshot` y añade `executionStatus`. Un ACK sin id (versión antigua) no impide seguir: el sondeo usa solo las métricas y el techo. Pruebas locales `test_g1_fechas_api.js` (32/32). Subido a n8n el 2026-11-21 y probado con S10, S10b, S11, S16, S18, S26 y S27. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.10` | 2026-11-22 | Claude Code | G5 (URL base de la instancia): `HTTP_GetDispatchedExecution` y `Code_PrepareDispatch` (destinos `module-orchestrator` y `datafast-entry`) usan la base derivada; el `webhookUrl` del blueprint, si existe, sigue mandando. La URL base se obtiene de la propia instancia con `$execution.resumeUrl.split("/webhook-waiting/")[0]` (n8n la construye con su `WEBHOOK_URL`; verificado en `app.sidis.ai`: `https://app.sidis.ai/sidis/workflow/webhook-waiting/<id>`), así que ya no va escrita a mano. Es portabilidad, no cambia el número de nodos. |
| `beta 0.0.9` | 2026-11-21 | Claude Code | G3 (limpieza): se eliminan `Trigger_Manual_Test`, `Set_TestPayload`, `NoOp_SequenceFailedEnd` y `NoOp_SequenceSuccessEnd` (37 a 33 nodos). Se prueba con `curl` (§2.1). Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.6` | 2026-11-13 | Claude Code | **Presupuesto con la media de corridas exitosas.** `moduleBudgetPipeline` trae `averageDurationSeconds` y `totalSuccessCount` (en lugar de `totalExecutionsCount`); `Code_SetExpectedCount` usa `averageDurationSeconds`, con fallback a `totalDurationSecondsSum / totalSuccessCount` y a 60 s por operación sin éxitos. | `METRICAS-DURACION` |
| `beta 0.0.7` | 2026-11-21 | Claude Code | D2 (plan `ROBUSTEZ-PENDIENTES`): con `targetType: PROCESS` el controlador despacha al **`webhookUrl` del blueprint** de `Datafastprocess` (como hace `dataFAST_ModuleOrchestrator`), no a una URL fija. Así `little`, `batch` y `collection_management` se encadenan por fechas; sin `webhookUrl` se mantiene la entrada de `dataFAST`. Nuevos `If_IsProcessTarget`, `MongoDB_ReadProcessBlueprint`, `Code_ResolveProcessTarget` e `If_BlueprintOk` entre `If_ValidPayload` y `Respond_SequenceAccepted`: un proceso inexistente responde 404 y un nombre inválido 400, antes del ACK (`Respond_ErrorInvalidPayload` toma su código de `statusCode`). `Code_InitParams` valida `moduleName` y `processName` (solo letras, números y `_ . : -`, máximo 100) porque acaban en consultas y en la URL de despacho. El body de PROCESS añade `operationSpecificDate`. D1: `ExecuteWorkflow_TriggerAlert` pasa a `mappingMode: autoMapInputData` (con `value: {}`; `null` hace que n8n rechace el nodo): antes todos los campos estaban `removed` y el ErrorHandler recibía el aviso fail-fast sin módulo, proceso ni fecha. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.5` | 2026-07-30 | Claude Code | **Trazabilidad de secuencia end-to-end.** `Code_PrepareDispatch` propaga `sequenceExecutionId` / `n8nSequenceExecutionId` en el `dispatchBody` de ambos targets. La cadena completa (controller → `dataFAST_ModuleOrchestrator` → `dataFAST` → `Code_PreExpandLogs`) los arrastra hasta cada documento de `Datafastoperationlogs`, de modo que toda operación queda ligada a la secuencia de fechas que la originó. Campos añadidos al schema y al modelo de la colección. | `F4-EXT-DES-FECHAS` |
| `beta 0.0.4` | 2026-07-30 | Claude Code | **Watchdog de progreso en lugar de timeout por intentos.** Se elimina `maxPollingAttempts`: la terminación ya no depende de predecir la duración. Se separan dos señales — completitud (`Datafastprocessmetrics`, autoridad, lógica intacta) y latido (`MongoDB_PollHeartbeat`, nuevo, agrega `Datafastoperationlogs`). Tolerancias auto-calibradas desde el histórico y aplicadas en dos regímenes según `activeOps`. Nuevos estados terminales `STALLED` y `TIMEOUT`, distintos de `FAILED`. Backoff adaptativo en `Wait_ProcessPolling` (10 s → 300 s) sustituyendo el wait fijo. Eliminadas las referencias cruzadas a nodos externos al sub-loop de polling. `ExecuteWorkflow_TriggerAlert` con `onError: continueRegularOutput` para que un fallo del canal de notificación no tumbe el controlador. | `F4-EXT-DES-FECHAS` |
| `beta 0.0.3` | 2026-07-29 | Claude Code | ACK inmediato del propio controlador (`Respond_SequenceAccepted` justo después de `If_ValidPayload`, antes de despachar ninguna fecha). Los antiguos `Respond_SequenceSuccess`/`Respond_SequenceFailed` (respondToWebhook tardíos sin receptor real) se convirtieron en `NoOp_SequenceSuccessEnd`/`NoOp_SequenceFailedEnd`. | `Fase 2 — ACK inmediato ecosistema` |
| `beta 0.0.2` | 2026-07-29 | Claude Code | ACK inmediato en ambos targets (ModuleOrchestrator y dataFAST ya no bloquean): se unifica el sub-loop de polling para MODULE y PROCESS contra `Datafastprocessmetrics` (MODULE ahora requiere `MongoDB_CountModuleProcesses`/`Code_SetExpectedCount` para saber el total esperado de procesos del módulo, ya que la colección es por-proceso, no por-módulo). URL de despacho PROCESS fijada a la ruta única `datafast-entry`. Nuevo manejo de fallos de despacho HTTP (`If_DispatchFailed` + `Code_BuildDispatchFailurePayload`) que enruta timeouts/conexión rota al mismo camino de alerta que un FAILED de negocio, sin crashear la ejecución. | `Fase 2 — ACK inmediato ecosistema` |
| `beta 0.0.1` | 2026-07-28 | Claude Code | Creación del controlador de procesamiento secuencial por fechas, con soporte dual MODULE/PROCESS, Fail-Fast y reutilización del nodo Gmail del ErrorHandler vía Execute Workflow. | `F4-EXT-DES-FECHAS` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise

---

## 2. DESCRIPCIÓN FUNCIONAL

El workflow `sequential_dates_controller` es un **controlador standalone** responsable de procesar un rango de fechas `[startDate, endDate]` de forma estrictamente secuencial y cronológica, delegando la ejecución de cada fecha individual a `dataFAST_ModuleOrchestrator` (nivel módulo) o a `dataFAST` (nivel proceso individual), según se indique en el payload de entrada.

Sus principales funciones son:
1. **Punto de Entrada Unificado:** Escucha peticiones vía Webhook HTTP (`POST /webhook/sequential-dates-controller`).
2. **Generación de Rango de Fechas:** Construye dinámicamente un arreglo de fechas ISO (`YYYY-MM-DD`) entre `startDate` y `endDate`, inclusive.
3. **Despacho Dual (MODULE / PROCESS) con ACK inmediato:** Según el campo `targetType`, invoca por HTTP a `dataFAST_ModuleOrchestrator` o a `dataFAST` (ruta única `datafast-entry`) — ambos responden con un ACK inmediato (`{status: "accepted", ...}`), nunca esperan a que termine el trabajo real.
4. **Polling Unificado con estado de la ejecución (G1):** Tras el ACK, ambos targets convergen al mismo sub-loop. El **resultado** se decide contra `Datafastprocessmetrics` (PROCESS: 1 doc por `currentProcessCustomId`; MODULE: N docs por `moduleExecutionId`) y el **«¿sigue vivo?»** contra la API de n8n (`GET /executions/{id}` con el id que devuelve el ACK). PROCESS termina `SUCCESS`/`FAILED` según su métrica; MODULE termina `SUCCESS` cuando su orquestador termina en `success` y `FAILED` si una métrica falla o su ejecución muere. El único límite de tiempo es el techo `maxWaitSeconds`. Ver §4.1.
5. **Manejo de Fallos de Despacho:** Si el propio HTTP de despacho falla (timeout, conexión rota) antes de obtener cualquier ID de correlación, se captura sin crashear la ejecución y se enruta al mismo camino de alerta que un FAILED de negocio.
6. **Trazabilidad Atómica:** Nunca identifica una ejecución solo por fecha — usa `moduleExecutionId` (MODULE) o `processCustomId` (PROCESS) para correlacionar el estado real de cada corrida. Además propaga `sequenceExecutionId` / `n8nSequenceExecutionId` aguas abajo hasta cada documento de `Datafastoperationlogs`: una sola query sobre `sequenceExecutionId` devuelve todas las operaciones de todas las fechas de una corrida (ver §4.2).
7. **Fail-Fast:** Si una fecha no resulta en `SUCCESS` — sea `FAILED` (de negocio o de infraestructura de despacho) o `TIMEOUT` (techo absoluto) — aborta inmediatamente la secuencia sin procesar las fechas subsecuentes. El `outcome` se propaga a la alerta: `STALLED`/`TIMEOUT` significan que el controlador dejó de observar, **no** que el target haya fallado.
8. **Alerta Reutilizada:** Dispara el nodo `Gmail` de `dataFAST_ErrorHandler` (vía `Execute Workflow` hacia el nuevo `Trigger_ExternalFailFast`), sin duplicar lógica de notificación.

---

### 2.1 Cómo probar (G3)

El disparador manual y su payload (`Trigger_Manual_Test`, `Set_TestPayload`) se eliminaron del lienzo. Se prueba con un POST al webhook (ver también §5):

```bash
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/sequential-dates-controller -H 'Content-Type: application/json' \
  -d '{"targetType":"MODULE","moduleName":"<modulo>","startDate":"2026-07-01","endDate":"2026-07-03","mode":"FULL","triggeredBy":"manual_test"}'
```

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```mermaid
graph TD
    Trigger[Webhook POST: /webhook/sequential-dates-controller] --> InitParams[Code: Code_InitParams]

    InitParams --> ValidPayload{¿Payload válido?}
    ValidPayload -->|No| Err400[Respond: Respond_ErrorInvalidPayload_ValidPayload 400]
    ValidPayload -->|Sí| AckSeq[Respond: Respond_SequenceAccepted 200 — ACK inmediato]
    AckSeq --> ExpandDates[Code: Code_ExpandDateList]

    ExpandDates --> SplitLoop[Loop: Loop_SplitDates]

    subgraph Iteración por Fecha D_k (estrictamente secuencial)
        SplitLoop --> PrepDispatch[Code: Code_PrepareDispatch]
        PrepDispatch --> HTTPDispatch[HTTP: Dispatch a ModuleOrchestrator o al webhookUrl del blueprint del proceso]
        HTTPDispatch --> DispatchFailed{¿Falló el despacho HTTP?}
        DispatchFailed -->|Sí| BuildDispatchAlert[Code: Code_BuildDispatchFailurePayload]
        DispatchFailed -->|No, ACK recibido| ExtractCorr[Code: Code_ExtractCorrelationId]
        ExtractCorr --> WaitPoll[Wait: Wait_ProcessPolling — backoff 10s a 300s]
        WaitPoll --> PollExec["HTTP: GET /executions/id — ¿sigue vivo? (API de n8n)"]
        PollExec --> PollMetrics[(MongoDB: Datafastprocessmetrics — RESULTADO)]
        PollMetrics --> EvalPoll[Code: Code_EvaluatePollResult]
        EvalPoll --> StillRunning{¿Sigue en curso?}
        StillRunning -->|Sí| WaitPoll
        StillRunning -->|No, terminal| EvalResult[Code: Code_EvaluateDateResult]
        EvalResult --> DateFailed{¿dateResult distinto de SUCCESS?}
        DateFailed -->|Sí: FAILED / TIMEOUT| BuildAlert[Code: Code_BuildFailFastPayload]
        DateFailed -->|No| SplitLoop
    end

    BuildAlert --> ExecAlert[Execute Workflow: dataFAST_ErrorHandler]
    BuildDispatchAlert --> ExecAlert

    SplitLoop -->|Fin de Fechas| BuildSuccess[Code: Code_BuildSuccessSummary]
```

> **Nota:** desde `beta 0.0.3`, `Respond_SequenceAccepted` es la única respuesta HTTP real (dispara justo después de validar el payload, antes de despachar ninguna fecha). Todo el procesamiento de fechas ocurre en background; `NoOp_SequenceSuccessEnd`/`NoOp_SequenceFailedEnd` solo marcan el fin de la ejecución para trazabilidad en el editor de n8n, sin efecto de red.

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

* **`Webhook_SequentialDatesController`**: Endpoint público (`POST /webhook/sequential-dates-controller`) que escucha las peticiones de secuencia.
* **`Code_InitParams`**: Normaliza el payload, valida `targetType` (`MODULE`|`PROCESS`), `startDate`/`endDate` (formato ISO `YYYY-MM-DD`, rango coherente), genera `dateList` y `sequenceExecutionId` (UUID v4) + `n8nSequenceExecutionId` (`$execution.id`). No lanza excepción ante payload inválido — marca `valid: false` para responder 400 sin disparar el ErrorHandler.
* **`If_ValidPayload`**: Bifurca según `valid`.
* **`If_IsProcessTarget`** / **`MongoDB_ReadProcessBlueprint`** / **`Code_ResolveProcessTarget`** / **`If_BlueprintOk`** (beta 0.0.7, D2): solo para `targetType: PROCESS`. Leen el blueprint (`processType`, `webhookUrl`) **antes del ACK**; si el proceso no existe responden 404 por `Respond_ErrorInvalidPayload`. El `webhookUrl` viaja en cada fecha como `blueprintWebhookUrl`. `MODULE` va directo al ACK.
* **`Respond_ErrorInvalidPayload_ValidPayload`** / **`Respond_ErrorInvalidPayload_BlueprintOk`** (una por origen desde el 2026-11-26; antes un solo `Respond_ErrorInvalidPayload`): retornan HTTP 400 (o 404 si el blueprint no existe) con el detalle de validación. Son copias idénticas.
* **`Respond_SequenceAccepted`**: ACK HTTP 200 inmediato (`{status: "accepted", sequenceExecutionId, totalDates, ...}`), disparado justo después de validar el payload — antes de despachar ninguna fecha. Es la única respuesta que llega realmente al llamador.
* **`Code_ExpandDateList`**: Convierte `dateList` en items individuales por fecha (`operationSpecificDate`, `dateIndex`).
* **`Loop_SplitDates`**: Itera secuencialmente cada fecha (batchSize 1), garantizando que D_k termine antes de iniciar D_{k+1}.
* **`Code_PrepareDispatch`** (desde beta 0.0.7 PROCESS usa el `webhookUrl` del blueprint; antes iba fija a `datafast-entry`): Arma `dispatchUrl`/`dispatchBody` según `targetType` — MODULE apunta a `<base>/webhook/module-orchestrator`, PROCESS apunta a `<base>/webhook/datafast-entry` (la base es la URL interna de la línea `const base = "..."; // N8N_BASE_URL`, que el despliegue reemplaza con la del ambiente) (el body ya incluye `processName`).
* **`HTTP_DispatchTarget`**: POST de despacho con `continueOnFail: true` — ambos targets ahora responden con ACK inmediato, por lo que ya no requiere timeout largo por bloqueo; el flag evita que un timeout/conexión rota crashee la ejecución.
* **`If_DispatchFailed`**: Detecta si `HTTP_DispatchTarget` produjo un error de infraestructura (`$json.error` no vacío). TRUE → `Code_BuildDispatchFailurePayload` (fallo pre-dispatch, IDs en `null`) → mismo camino de alerta. FALSE → continúa el flujo normal.
* **`Code_ExtractCorrelationId`**: Extrae el ID de correlación (`moduleExecutionId` o `processCustomId`) y el **id de la ejecución lanzada** (`n8nModuleExecutionId` o `n8nExecutionId`) de la respuesta ACK, y precalcula como string la query de métricas (`metricsQueryJson`) y el techo `maxWaitSeconds`. Un ACK sin id deja `dispatchedExecutionId` en `null`: no impide seguir.
* **`Wait_ProcessPolling`**: Backoff adaptativo — el intervalo lo calcula `Code_EvaluatePollResult` como `clamp(elapsed/20, 10s, 300s)`. Arranca en 10 s (feedback rápido en procesos de segundos) y se relaja hasta 300 s en esperas de horas.
* **`HTTP_GetDispatchedExecution`**: `GET /executions/{id}` de la API de n8n (sin datos, credencial `n8nApi`, 3 reintentos porque es una lectura, `continueRegularOutput` para ver el 404). `running` y `waiting` = viva; `success`, `error`, `crashed`, `canceled` o 404 = terminó. Va **antes** de las métricas: si ya terminó, las métricas que se leen después reflejan su estado final.
* **`MongoDB_PollProcessStatus`**: Señal de **resultado** (autoridad). Query desde `Wait_ProcessPolling` (`metricsQueryJson`).
* **`Code_EvaluatePollResult`**: Combina ambas señales (ver §4.1). Lee su contexto de `$('Wait_ProcessPolling')`, `$('HTTP_GetDispatchedExecution')` y `$('MongoDB_PollProcessStatus')`, los tres **dentro** del sub-loop, de modo que los índices de run siempre están alineados.

* **`Code_EvaluateDateResult`**: Traduce `finalStatus`/`errorMessage` del polling a `dateResult: SUCCESS|FAILED|TIMEOUT`, uniforme para ambos targets.
* **`If_DateFailed`**: Bifurca hacia Fail-Fast cuando `dateResult !== 'SUCCESS'`, o continúa el loop.
* **`Code_BuildFailFastPayload`**: Arma el payload de alerta con `outcome` (el `dateResult` exacto), `processName`/`moduleName`, `operationSpecificDate`, `errorMessage`, IDs de trazabilidad y el diagnóstico del sondeo (`elapsedSeconds`, `pollingAttempts`, `executionStatus`).
* **`Code_BuildDispatchFailurePayload`**: Arma el payload de alerta para fallos de infraestructura en el despacho HTTP (antes de tener `processCustomId`/`moduleExecutionId`, se envían en `null`).
* **`ExecuteWorkflow_TriggerAlert`**: Invoca `dataFAST_ErrorHandler` (entrando por `Trigger_ExternalFailFast`), reutilizando el nodo `Gmail` existente. Compartido por ambos caminos de fallo (negocio e infraestructura). Configurado con `onError: continueRegularOutput`: un fallo del canal de notificación (p. ej. credencial de Gmail expirada) no debe tumbar el controlador ni enmascarar la causa real en el panel de ejecuciones.
* **`ExecuteWorkflow_TriggerAlert`** (rama FAILED): Es el último nodo de la secuencia fallida (`Respond_SequenceAccepted` ya respondió al llamador); los `NoOp` de cierre se quitaron en G3.
* **`Code_BuildSuccessSummary`**: Al agotar todas las fechas sin fallos, arma el resumen final de la secuencia (último nodo de la rama SUCCESS, sin efecto de red).

### 4.1 Sondeo con el estado de la ejecución (G1; sustituye al watchdog de progreso)

Hasta la beta 0.0.7 el controlador deducía si el target había muerto con un **latido** de `Datafastoperationlogs` (huella de progreso, regímenes `IDLE`/`RUNNING`, presupuesto por módulo): detectaba una ejecución muerta tras 15 min a 6 h. Con la API de n8n la pregunta tiene respuesta directa.

**Dos señales, con roles separados:**

| Señal | Fuente | Rol |
| :--- | :--- | :--- |
| Resultado | `Datafastprocessmetrics` | Autoridad del resultado de un proceso (`SUCCESS` / `FAILED`) |
| ¿Sigue vivo? | `GET /executions/{id}` (API de n8n) | Detecta que el target murió; con el estado de su orquestador decide el fin de un módulo |

El id de la ejecución viene en el ACK: `n8nModuleExecutionId` (módulo) o `n8nExecutionId` (proceso; `dataFAST` lo devuelve desde la beta 0.0.13, y las plantillas `little`, `collection_management` y `batch` también).

**Reglas de decisión (por sondeo, en este orden):**

1. Alguna métrica `FAILED` → `FAILED` con el último mensaje de `errorsHistory`.
2. PROCESS con métrica `SUCCESS` → `SUCCESS`.
3. La ejecución lanzada ya no está en curso (`error`, `crashed`, `canceled`, `success` o 404): MODULE con `success` → `SUCCESS` (el orquestador de módulo solo termina bien si todas sus etapas terminaron bien); en cualquier otro caso → `FAILED` («la ejecución X … terminó en estado …»; en un proceso, «sin cerrar su métrica»).
4. Pasados `maxWaitSeconds` (48 h por defecto) → `TIMEOUT`.
5. En otro caso sigue esperando.

`running` y `waiting` cuentan como vivas (un `Wait` largo deja la ejecución en `waiting`). Si la consulta a la API falla (que no sea un 404) o el ACK no trae id, **no se concluye nada** y el sondeo sigue con las métricas y el techo.

**Estados terminales.** `SUCCESS` y `FAILED` vienen de las métricas o del estado de la ejecución. `TIMEOUT` (techo absoluto) es del controlador y significa que **dejó de esperar**, no que el target fallara.

**Límite.** Una ejecución viva pero colgada no se distingue de una larga: solo la corta el techo `maxWaitSeconds` (y, a futuro, un `executionTimeout` en el target, G4). `customParameters` admite el override `maxWaitSeconds`; `idleLimitSeconds` y `runningLimitSeconds` se ignoran.

### 4.2 Trazabilidad de secuencia

`Code_InitParams` genera un `sequenceExecutionId` (UUID v4) por cada invocación del controlador y captura el `n8nSequenceExecutionId` (`$execution.id`). Ambos se propagan por toda la cadena hasta el nivel de operación:

```
Code_PrepareDispatch  (dispatchBody, MODULE y PROCESS)
  └─ dataFAST_ModuleOrchestrator: Code_InitParams → Code_GroupAndFilterStages
                               → Code_PrepareStageDispatch → HTTP_CallProcessExecutor
       └─ dataFAST: Code_InitParams → Code_PreExpandLogs
            └─ Datafastoperationlogs.sequenceExecutionId / .n8nSequenceExecutionId
```

En `targetType: PROCESS` el salto por el orquestador no existe y el controlador escribe directo contra `dataFAST`; la propagación es la misma.

Cuando la ejecución **no** viene del controlador (cron, disparo manual del orquestador o de `dataFAST`), ambos campos quedan en `null` — son opcionales en el schema (`["string", "null"]`).

Esto permite, por ejemplo, recuperar todas las operaciones de una corrida de 100 días con una sola query:

```js
db.Datafastoperationlogs.find({ sequenceExecutionId: "63dfa38f-95a2-4c6f-8435-0102bed8a5de" })
```

---

## 5. CONTRATO DE VARIABLES Y EJEMPLOS DE USO

### Payload de Entrada — `targetType: MODULE`
```json
{
  "targetType": "MODULE",
  "moduleName": "Modulo_Finanzas",
  "startDate": "2026-07-01",
  "endDate": "2026-07-05",
  "mode": "FULL",
  "triggeredBy": "manual_datafast",
  "customParameters": {}
}
```

### Payload de Entrada — `targetType: PROCESS`
```json
{
  "targetType": "PROCESS",
  "processName": "Demo_ETL_DWH_Global",
  "startDate": "2026-07-01",
  "endDate": "2026-07-05",
  "triggeredBy": "manual_datafast",
  "customParameters": {}
}
```

### Respuesta ACK Inmediata (HTTP 200, `Respond_SequenceAccepted` — única respuesta HTTP real):
```json
{
  "status": "accepted",
  "targetType": "PROCESS",
  "processName": "Demo_ETL_DWH_Global",
  "moduleName": null,
  "startDate": "2026-07-01",
  "endDate": "2026-07-05",
  "totalDates": 5,
  "sequenceExecutionId": "b21e6e2a-....-uuid",
  "n8nSequenceExecutionId": "39701",
  "timestamp": "2026-07-28T20:00:00.000Z"
}
```

El resultado final de la secuencia (SUCCESS o el punto exacto de Fail-Fast) ya no se entrega por HTTP — debe observarse en el panel de ejecuciones de n8n (nodos `NoOp_SequenceSuccessEnd`/`NoOp_SequenceFailedEnd`) o mediante el correo de alerta que dispara `ExecuteWorkflow_TriggerAlert` en caso de fallo.

### Respuesta de Payload Inválido (HTTP 400):
```json
{
  "status": "ERROR",
  "message": "targetType inválido: \"foo\". Debe ser \"MODULE\" o \"PROCESS\".",
  "timestamp": "2026-07-28T20:00:00.000Z"
}
```
