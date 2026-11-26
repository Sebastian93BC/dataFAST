# Especificación Técnica y Plan: Procesamiento Secuencial por Fechas

**ID Tarea:** `F4-EXT-DES-FECHAS`  
**Estado:** `Completado`  
**Fecha Creación:** 2026-07-28  
**Fecha Cierre:** 2026-07-31  
**Rama Git:** `Development` → mergeado a `Producction`  

> [!NOTE]
> **Actualización 2026-07-28:** Implementado como workflow standalone `sequential_dates_controller.json` con soporte dual `targetType: MODULE|PROCESS` (decisión tomada tras confirmar que la Fase 3 de orquestación por módulo ya estaba completada). El polling de estado a nivel PROCESS se hace contra `Datafastprocessmetrics.currentStatus` (no `Datafastoperationlogs`, que es granular por sub-operación y no representa el proceso completo). A nivel MODULE no se requiere polling propio porque la llamada HTTP a `Sidis_ModuleOrchestrator` ya es síncrona y bloqueante. Ver detalle completo en `workflows/docs/sequential_dates_controller_doc.md`.

---

## 1. Objetivo y Alcance

Desarrollar la lógica en el orquestador (a nivel de módulo o proceso) para recibir rangos de fechas y procesar estrictamente una fecha a la vez en orden cronológico. La ejecución de la fecha actual debe finalizar por completo antes de iniciar la siguiente.

---

## 2. Consideraciones Clave de Diseño y Trazabilidad Atómica

> [!IMPORTANT]
> **Identificación Atómica de la Ejecución:**  
> No se puede identificar de forma unívoca o atómica el estado de una ejecución basándose únicamente en el campo `operationDate`, ya que podrían existir reintentos o registros previos con la misma fecha.  
> La **única manera confiable** de verificar la finalización de una ejecución es rastreando el **ID único de ejecución**:
> - Para ejecuciones a nivel de proceso: `n8nProcessExecutionId` / `processCustomId`.
> - Para ejecuciones invocadas desde un módulo: `moduleExecutionId` + `processName`.

---

## 3. Flujo Arquitectónico

```mermaid
flowchart TD
    A[Payload JSON: startDate & endDate] --> B[Generar Array de Fechas Diarias]
    B --> C{¿Quedan fechas por procesar?}
    C -- Sí --> D[Seleccionar Fecha actual D_k]
    D --> E[Lanzar Ejecución y Obtener processCustomId / moduleExecutionId]
    E --> F[Polling / Wait en Datafastoperationlogs por processCustomId / moduleExecutionId]
    F --> G{¿Estado Final?}
    G -- SUCCESS / COMPLETED --> C
    G -- FAILED / ERROR --> H[Fail-Fast: Abortar Secuencia]
    H --> I[Disparar Notificación de Alerta HTTP / Email / Slack]
    C -- No --> J[Fin Exitoso de Secuencia]
```

### Detalle de Pasos:
1. **Entrada de Parámetros:** Recibe payload JSON con `[startDate, endDate]` (ej. `startDate: "2026-07-01"`, `endDate: "2026-07-05"`).
2. **Generación de Lista:** Construye dinámicamente un arreglo de fechas en formato ISO `YYYY-MM-DD`.
3. **Iteración Secuencial:**
   - Toma la fecha $D_k$.
   - Invoca el proceso/módulo pasando `operationSpecificDate = D_k`.
   - Captura y almacena el `processCustomId` (o `moduleExecutionId`) retornado por el trigger de inicio.
4. **Monitoreo de Estado:**
   - **Nivel MODULE:** no requiere polling propio — la llamada HTTP a `Sidis_ModuleOrchestrator` (`/webhook/module-orchestrator`) es síncrona y bloqueante; su respuesta ya es el resultado final de la fecha.
   - **Nivel PROCESS:** consulta periódicamente `Datafastprocessmetrics` (no `Datafastoperationlogs`, que es granular por sub-operación) filtrando por `currentProcessCustomId`, esperando a que `currentStatus` cambie de `RUNNING` a `SUCCESS` o `FAILED`, con guard de timeout configurable (`maxPollingAttempts`).
5. **Manejo de Errores (Fail-Fast):**
   - Si el estado resulta en `FAILED` o `ERROR`, la secuencia se **detiene de inmediato**.
   - Invoca el subworkflow de Notificación de Alerta con los detalles de la falla (`processName`, `operationSpecificDate`, `errorMessage`).
   - No se continúa con las fechas subsecuentes.

---

## 4. Archivos Creados y Modificados

### [NEW] [sequential_dates_controller.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/sequential_dates_controller.json)
- Workflow standalone en n8n que actúa como controlador de secuencia por fechas, con soporte dual `targetType: MODULE|PROCESS`, Fail-Fast y disparo de alerta. Doc hermano: [sequential_dates_controller_doc.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/docs/sequential_dates_controller_doc.md).

### [MODIFIED] [dataFAST_ErrorHandler.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/dataFAST_ErrorHandler.json)
- Resolución del comentario original ("integrar dentro de dataFAST_ErrorHandler.json si es viable"): en vez de crear un `subwf_alert_notification.json` separado, se agregaron dos nodos nuevos (`Trigger_ExternalFailFast`, un `executeWorkflowTrigger`, y `Code_NormalizeExternalFailFast`) que alimentan directamente al nodo `Gmail` ya existente, reutilizando su destinatario/formato/credential sin duplicar lógica. La cadena original del `Error_Trigger_Global` nativo no fue modificada.

---

## 5. Plan de Verificación

- [x] Probar la generación de un array de 5 días a partir de un rango `[startDate, endDate]`.
- [x] Validar la espera por `moduleExecutionId` (MODULE, sin polling propio) y por `processCustomId` en `Datafastprocessmetrics` (PROCESS, con polling).
- [x] Simular una falla en el día 2 y verificar que el controlador aborte inmediatamente (Fail-Fast) y envíe la alerta por Gmail vía `Trigger_ExternalFailFast`.

> [!NOTE]
> Ejecutado y verificado por el usuario en la instancia real de n8n (Development) el 2026-07-31. Ver sección 6 para el detalle de casos cubiertos.

---

## 6. Plan de Pruebas Detallado

> [!NOTE]
> **Ejecutado y verificado exitosamente por el usuario el 2026-07-31** en la instancia real de n8n (Development) con acceso a MongoDB Atlas. Casos T1–T10 cubren el estado tras la Fase 2 (ACK inmediato, ruta única `datafast-entry`, polling unificado MODULE/PROCESS, manejo de fallo de despacho).

### Precondiciones comunes
- Los 3 workflows importados/actualizados en la instancia: `dataFAST`, `Sidis_ModuleOrchestrator`, `sequential_dates_controller` (más `dataFAST_ErrorHandler` con `Trigger_ExternalFailFast`).
- Al menos un proceso de prueba dado de alta en `Datafastprocess` (ej. `Sidis_ETL_DWH_Global`) y, para casos MODULE, un módulo con 2+ procesos (ej. `Modulo_Finanzas`) también en `Datafastprocess` con `moduleStage` definido.
- Acceso a MongoDB Atlas (Compass o shell) para sembrar/inspeccionar `Datafastoperationlogs` y `Datafastprocessmetrics`, y a la bandeja de `jbustos@sidis.ai` (o cuenta de prueba configurada en el nodo `Gmail`) para confirmar alertas.
- Los 3 workflows en modo `active` (o probados vía `Trigger_Manual_Test` con payload pineado, ver `Set_TestPayload` en `sequential_dates_controller`).

### T1 — Generación del rango de fechas
**Objetivo:** confirmar que `Code_InitParams` + `Code_ExpandDateList` generan el arreglo de fechas correcto.
1. En `sequential_dates_controller`, ejecutar `Code_InitParams` de forma aislada ("Test step") con `{ targetType: "PROCESS", processName: "Sidis_ETL_DWH_Global", startDate: "2026-07-01", endDate: "2026-07-05" }`.
2. **Esperado:** `dateList` con exactamente 5 elementos (`2026-07-01` … `2026-07-05`), `totalDates: 5`, `valid: true`, `sequenceExecutionId` con formato UUID v4.
3. Repetir con `startDate > endDate` y con formato inválido (`"01-07-2026"`) — **esperado:** `valid: false` con `validationError` describiendo el problema, sin generar `dateList`.

### T2 — ACK inmediato del propio controlador
**Objetivo:** confirmar que `Respond_SequenceAccepted` responde antes de procesar ninguna fecha (Decisión A).
1. Disparar el webhook `POST /webhook/sequential-dates-controller` con un payload válido de 3+ fechas (vía `curl` o Postman, midiendo tiempo de respuesta).
2. **Esperado:** respuesta HTTP 200 `{status: "accepted", sequenceExecutionId, totalDates, ...}` en segundos (no minutos/horas), independientemente de cuánto tarde la secuencia completa.
3. En el panel de Executions de n8n, confirmar que la ejecución sigue "running" después de haber respondido — evidencia de que el resto corre en background.

### T3 — Ruta única de `dataFAST` (NEW y RETRY en el mismo webhook)
**Objetivo:** confirmar que `Webhook_Retry` (path `datafast-entry`) discrimina correctamente ambos contratos.
1. **NEW:** `POST /webhook/datafast-entry` con `{ processName: "Sidis_ETL_DWH_Global", operationDate: "2026-07-01T00:00:00.000Z" }` (sin `mode`). **Esperado:** ACK 200 inmediato (`Respond_New`) con `{status: "accepted", processCustomId, mode: "NEW"}`; en Mongo, `Datafastoperationlogs` recibe documentos nuevos en `PENDING` para ese `processCustomId`.
2. **RETRY:** `POST /webhook/datafast-entry` con `{ mode: "RETRY_FULL", processCustomId: "<uuid del paso anterior>" }`. **Esperado:** ACK 200 inmediato (`Respond_Retry`) con `{status: "accepted", processCustomId, mode: "RETRY_FULL"}`; los registros `FAILED`/`RUNNING`/`QUEUED` de ese `processCustomId` vuelven a `PENDING`.
3. Confirmar en el panel de ejecuciones que `Code_RouteEntryMode` clasificó correctamente `entryMode: "NEW"` y `"RETRY"` respectivamente en cada corrida.

### T4 — ACK inmediato de `Sidis_ModuleOrchestrator`
**Objetivo:** confirmar que el módulo responde antes de ejecutar ninguna etapa.
1. `POST /webhook/module-orchestrator` con `{ moduleName: "Modulo_Finanzas", operationDate: "2026-07-01T00:00:00.000Z", mode: "FULL" }`.
2. **Esperado:** respuesta HTTP 200 inmediata (`Respond_ModuleAccepted`) con `{status: "accepted", moduleName, moduleExecutionId, n8nModuleExecutionId}`, en segundos.
3. Confirmar que `Loop_SplitStages` sigue ejecutando etapas en background tras el ACK, y que `NoOp_ModuleSuccessEnd`/`NoOp_ModuleFailedEnd` (al final) no producen ningún efecto de red visible para el cliente HTTP.

### T5 — Polling PROCESS (caso simple, 1 documento)
**Objetivo:** validar el sub-loop de polling contra `Datafastprocessmetrics` para `targetType: PROCESS`.
1. Disparar `sequential_dates_controller` con `{ targetType: "PROCESS", processName: "Sidis_ETL_DWH_Global", startDate: "2026-07-01", endDate: "2026-07-01" }` (una sola fecha).
2. Mientras corre, sembrar/observar en Mongo un documento en `Datafastprocessmetrics` con `currentProcessCustomId` igual al devuelto por el ACK de `dataFAST`, `currentStatus: "RUNNING"`.
3. **Esperado:** `Code_EvaluatePollResult` mantiene `isStillRunning: true` mientras el status sea `RUNNING`; al actualizar el documento a `currentStatus: "SUCCESS"` en Mongo, la siguiente vuelta del polling (5s) detecta el estado terminal y avanza a `Code_EvaluateDateResult` con `dateResult: "SUCCESS"`.
4. Repetir forzando `currentStatus: "FAILED"` con un `errorsHistory` poblado — **esperado:** `dateResult: "FAILED"` con `dateErrorMessage` igual al último mensaje de `errorsHistory`.

### T6 — Polling MODULE (caso agregado, N documentos)
**Objetivo:** validar `MongoDB_CountModuleProcesses` + `Code_SetExpectedCount` + la evaluación agregada en `Code_EvaluatePollResult`.
1. Confirmar que `Modulo_Finanzas` tiene, por ejemplo, 3 procesos dados de alta en `Datafastprocess`.
2. Disparar `sequential_dates_controller` con `{ targetType: "MODULE", moduleName: "Modulo_Finanzas", startDate: "2026-07-01", endDate: "2026-07-01" }`.
3. **Esperado:** `MongoDB_CountModuleProcesses` devuelve 3 documentos → `expectedProcessCount: 3`.
4. Sembrar en `Datafastprocessmetrics` 2 documentos con ese `moduleExecutionId` en `SUCCESS` y dejar el tercero sin crear (o en `RUNNING`) — **esperado:** `isStillRunning: true` (no todos los procesos llegaron a estado terminal).
5. Completar el tercer documento con `currentStatus: "SUCCESS"` — **esperado:** en la siguiente vuelta, `allTerminal: true`, `finalStatus: "SUCCESS"`.
6. Repetir marcando uno de los 3 documentos como `FAILED` — **esperado:** el polling declara `FAILED` de inmediato (no espera a que los otros terminen), con `errorMessage` tomado del `errorsHistory` de ese proceso.

### T7 — Timeout de polling (guard `maxPollingAttempts`)
**Objetivo:** confirmar que el guard de timeout evita un loop infinito.
1. Disparar con `customParameters: { maxPollingAttempts: 2 }` (valor bajo para prueba rápida) y **no** actualizar el documento de `Datafastprocessmetrics` a estado terminal.
2. **Esperado:** tras 2 vueltas de `Wait_ProcessPolling` (≈10s), `Code_EvaluatePollResult` declara `finalStatus: "FAILED"` con `errorMessage` de tipo "Timeout de polling excedido...", sin quedar esperando indefinidamente.
3. **Punto crítico a verificar (riesgo documentado en la sección 0 de `sequential_dates_controller_doc.md`):** confirmar que `pollingAttempts` efectivamente se incrementa en cada vuelta (leyendo `$('Wait_ProcessPolling').first().json.pollingAttempts`) y no se queda fijo en 1 — inspeccionar el valor de `pollingAttempts` en cada ejecución del nodo `Code_EvaluatePollResult` desde el panel de ejecuciones.

### T8 — Fail-Fast de negocio (fecha 2 de 3 falla)
**Objetivo:** el caso principal del plan original — abortar la secuencia sin tocar fechas subsecuentes.
1. Disparar `sequential_dates_controller` con un rango de 3 fechas (`targetType: PROCESS` o `MODULE`).
2. Dejar que la fecha 1 complete en `SUCCESS`. Forzar que la fecha 2 resulte `FAILED` (sembrando el estado correspondiente en `Datafastprocessmetrics`).
3. **Esperado:**
   - La fecha 3 nunca se despacha (`HTTP_DispatchTarget` no se ejecuta una tercera vez — confirmar en el log de ejecución).
   - `Code_BuildFailFastPayload` → `ExecuteWorkflow_TriggerAlert` dispara una ejecución de `dataFAST_ErrorHandler` entrando por `Trigger_ExternalFailFast`.
   - Llega el correo de alerta (Gmail) con `errorMessage` conteniendo la referencia a la fecha 2026-07-02 y el `processName`/`moduleName` correcto.
   - `NoOp_SequenceFailedEnd` marca el fin de la ejecución (sin efecto de red — el cliente ya recibió el ACK en T2).

### T9 — Fallo de infraestructura en el despacho (`If_DispatchFailed`)
**Objetivo:** confirmar que un timeout/conexión rota en `HTTP_DispatchTarget` no crashea la ejecución.
1. Editar temporalmente `Code_PrepareDispatch` (o usar un `Set` de prueba) para que `dispatchUrl` apunte a un host inexistente/puerto cerrado.
2. Disparar la secuencia.
3. **Esperado:**
   - `HTTP_DispatchTarget` falla pero no aborta la ejecución (gracias a `continueOnFail: true`); el item resultante trae `$json.error` poblado.
   - `If_DispatchFailed` detecta el error y enruta a `Code_BuildDispatchFailurePayload` (con `moduleExecutionId`/`processCustomId` en `null`, ya que el fallo ocurrió antes de obtener cualquier ID de correlación).
   - Se dispara la misma alerta por Gmail vía `ExecuteWorkflow_TriggerAlert`, con `errorMessage` describiendo el fallo de despacho HTTP (no un FAILED de negocio).
   - **Punto crítico a verificar:** confirmar en el editor de la instancia real el nombre/valor exacto de la propiedad de manejo de error de `HTTP Request` (typeVersion 4.2) — se configuró `continueOnFail: true`; si la versión de n8n desplegada usa una property distinta (`onError`), ajustar el nodo antes de dar por válida esta prueba.
   - Revertir el cambio temporal a `dispatchUrl` al finalizar la prueba.

### T10 — Secuencia exitosa de punta a punta (regresión)
**Objetivo:** confirmar el camino feliz completo, sin fallos.
1. Disparar con un rango de 3 fechas válidas, `targetType: PROCESS` (o `MODULE`), dejando que las 3 completen en `SUCCESS` de forma natural (sin sembrar datos manualmente, usando un proceso/módulo de prueba real y corto).
2. **Esperado:** las 3 fechas se procesan en orden estrictamente secuencial (confirmar timestamps de `dispatchTimestamp` en el log — cada despacho ocurre después de que la fecha anterior llegó a estado terminal), `Code_BuildSuccessSummary` → `NoOp_SequenceSuccessEnd` marca el fin exitoso, y no se dispara ninguna alerta.

### Resumen de trazabilidad
| Caso | Cubre | Componentes |
| :--- | :--- | :--- |
| T1 | Generación de fechas | `Code_InitParams`, `Code_ExpandDateList` |
| T2 | ACK inmediato (Decisión A) | `Respond_SequenceAccepted` |
| T3 | Ruta única NEW/RETRY | `dataFAST`: `Webhook_Retry`, `Code_RouteEntryMode`, `Respond_New`, `Respond_Retry` |
| T4 | ACK inmediato del módulo | `Sidis_ModuleOrchestrator`: `Respond_ModuleAccepted` |
| T5 | Polling PROCESS | `Wait_ProcessPolling` → `If_ProcessStillRunning` (caso simple) |
| T6 | Polling MODULE agregado | `MongoDB_CountModuleProcesses`, `Code_SetExpectedCount`, `Code_EvaluatePollResult` |
| T7 | Timeout de polling | `Code_EvaluatePollResult` (guard `maxPollingAttempts`) |
| T8 | Fail-Fast de negocio | `Code_BuildFailFastPayload` → `ExecuteWorkflow_TriggerAlert` → ErrorHandler → Gmail |
| T9 | Fail-Fast de infraestructura | `If_DispatchFailed` → `Code_BuildDispatchFailurePayload` |
| T10 | Regresión end-to-end | Flujo completo sin fallos |
