# [dataFAST_ModuleOrchestrator] Orquestador de Módulos Ecosistema dataFAST

`Version beta 0.0.14` | `Development` | `MongoDB` | `n8n`

---

## 0. PENDIENTES & MEJORAS
* [x] **ACK inmediato:** El webhook ya no bloquea hasta terminar todas las etapas — responde de inmediato (`Respond_ModuleAccepted`) apenas confirma que el módulo tiene procesos, y el resultado final se conoce vía polling externo contra `Datafastprocessmetrics` por `moduleExecutionId` (usado por `sequential_dates_controller`).
* [x] **Gestión descentralizada de URLs (Zero-Hardcoding):** `webhookUrl` se define a nivel de cada documento en `Datafastprocess`. El orquestador valida estrictamente que todos los procesos del módulo la contengan antes de aceptar la ejecución.
* [ ] **Fase 3.2 - Balanceo Dinámico por CPU:** Integrar llamadas de telemetría a la API de MongoDB Atlas antes de la iniciación de etapa.
* [ ] **Fase 3.3 - Notificaciones Slack/Teams:** Inyectar alertas automáticas en caso de fallo de módulo (`NoOp_ModuleFailedEnd`).

---

## 1. CONTROL DE CAMBIOS (CHANGE LOG)

| Versión | Fecha | Autor | Descripción | Tasks |
| :--- | :--- | :--- | :--- | :--- |
| `beta 0.0.15` | 2026-12-02 | Claude Code | Nodos `Respond_*` en `respondToWebhook` **1.1** (antes 1.2): n8n 1.89.0 no trae la 1.2 y su editor los pintaba con "?" e "Install this node to use it", aunque en ejecución respondían. Mismo comportamiento (D25 en `docs/knowledge/design-decisions.md`). | `RESPOND-1.1` |
| `beta 0.0.14` | 2026-11-26 | Claude Code | Notas adhesivas sin enlaces a la instancia vieja (`app.sidis.ai` con IDs de workflow): nombran el workflow como texto. Regla: ningún valor del ambiente en los JSON. Lienzo reordenado con `deploy/build/layout_workflows.js` (columnas por distancia al disparador, ramas debajo, sin solapes; solo cambian posiciones). | `ENTORNOS-PRUEBAS` |
| `beta 0.0.13 (D22)` | 2026-11-26 | Claude Code | Renombrado `sidis` → `dataFAST` (D22 en `docs/knowledge/design-decisions.md`): nombres de workflows, colecciones `Datafast*` y rutas `datafast-*`. Sin cambios de lógica. | `INTEGRACION-DFA` |
| `beta 0.0.13` | 2026-11-21 | Claude Code | G3 (limpieza): se eliminan `Trigger_Manual_Test`, `Code_TestWebhookFixture` y `NoOp_ModuleSuccessEnd` (25 a 22 nodos). Se prueba con `curl` (§2.1). Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.13` | 2026-11-21 | Claude Code | F0: `Code_InitParams` acepta también `operationSpecificDate` (`operationDate` tiene prioridad). Pendiente de subir a n8n. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.12` | 2026-11-21 | Claude Code | R-NET1 (B1): `HTTP_CallProcessExecutor` con `onError: continueRegularOutput`. Un corte de red al despachar un proceso ya no aborta el orquestador del módulo. No se reintenta: una llamada NEW duplicada crearía otra corrida del proceso. La etapa se decide por las métricas: si el proceso arrancó (respuesta perdida) aparece su métrica; si no, R-MOD1 falla la etapa a los 5 minutos y la ejecución termina en error (`Error_ModuleFailed`). | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.11` | 2026-11-20 | Claude Code | A5: `NoOp_ModuleFailedEnd` pasa a `Error_ModuleFailed` (Stop and Error). Un módulo con etapa fallida ya no termina la ejecución en `success`: termina en error con el módulo, el `moduleExecutionId` y los procesos fallidos y completados en el mensaje, y activa el `dataFAST_ErrorHandler` (aviso). El ErrorHandler no sella nada en Mongo para esta ejecución, porque su id no coincide con ningún log. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.10` | 2026-11-20 | Claude Code | N2: `MongoDB_ReadModuleProcesses` y `MongoDB_VerifyStageStatus` escapan `moduleName` y `moduleExecutionId` con `JSON.stringify` en la consulta. Un valor con comillas ya no altera el filtro: no encuentra módulo y responde 404. | `ROBUSTEZ-PENDIENTES` |
| `beta 0.0.9` | 2026-11-17 | Claude Code | R-MOD1 (opción A): `Code_PrepareStageDispatch` registra `stageDispatchedAt`; `MongoDB_VerifyStageStatus` con `alwaysOutputData`; `Code_EvaluateStage` descarta el ítem vacío y da por fallidos los procesos sin métricas 5 minutos después del despacho (`STAGE_TIMEOUT_MS`), en vez de terminar en success sin evaluar. |
| `beta 0.0.8` | 2026-11-17 | Claude Code | Renombrado a `dataFAST_ModuleOrchestrator` (convención `dataFAST_*`; ID `XcjnET2Ta8tt4rRg` sin cambios). `MongoDB_ReadModuleProcesses` con `alwaysOutputData`, para que un módulo sin procesos llegue al 404 de `Code_GroupAndFilterStages` (N3). |
| `beta 0.0.7` | 2026-11-13 | Claude Code | `settings` declara `errorWorkflow` (`AbgAI4dfkto9XyCU`), `saveExecutionProgress` y `callerPolicy`, como el resto de la cadena: un fallo del orquestador de módulos ahora llega al ErrorHandler. | `VALIDACION-SIMULACION` |
| `beta 0.0.6` | 2026-10-23 | Antigravity | Eliminación total de URLs hardcodeadas: `webhookUrl` se define en el registro del proceso en `Datafastprocess`. `Code_GroupAndFilterStages` valida de forma estricta que todo proceso del módulo tenga `webhookUrl` (abortando con HTTP 400 si falta, antes de aceptar el módulo). `HTTP_CallProcessExecutor` despacha dinámicamente a `={{ $json.webhookUrl }}`. | Zero-Hardcoding Webhooks |
| `beta 0.0.5` | 2026-10-22 | Antigravity | Enrutamiento multiti-lanzador: soporte inicial de launcherUrl en paralelo y propagación de processType. | Soporte multiti-lanzador módulo |
| `beta 0.0.4` | 2026-07-30 | Claude Code | Propagación de `sequenceExecutionId` / `n8nSequenceExecutionId` recibidos desde `dataFAST_sequential_dates_controller`: `Code_InitParams` los captura, `Code_GroupAndFilterStages` y `Code_PrepareStageDispatch` los arrastran por etapa, y `HTTP_CallProcessExecutor` los reenvía a `dataFAST` para que terminen en cada documento de `Datafastoperationlogs`. Quedan en `null` cuando el módulo se dispara directo (cron o trigger manual). | `F4-EXT-DES-FECHAS` |
| `beta 0.0.3` | 2026-07-29 | Claude Code | `Respond_Success`/`Respond_ModuleFailed` (respondToWebhook tardíos sin receptor real, disparados al final del loop tras el ACK) se convirtieron en `NoOp_ModuleSuccessEnd`/`NoOp_ModuleFailedEnd` — evita el antipatrón de un segundo `respondToWebhook` sin efecto. | `Fase 2 — ACK inmediato ecosistema` |
| `beta 0.0.2` | 2026-07-29 | Claude Code | ACK HTTP inmediato: nuevo nodo `Respond_ModuleAccepted` entre `If_ModuleHasProcesses` y `Loop_SplitStages`, respondiendo `{status: "accepted", moduleExecutionId}` antes de iniciar el loop de etapas (en vez de esperar a que termine todo el módulo). `HTTP_CallProcessExecutor` ahora apunta a la ruta fija `datafast-entry` de `dataFAST` en vez de una URL dinámica por `processName`. | `Fase 2 — ACK inmediato ecosistema` |
| `beta 0.0.1` | 2026-07-27 | Antigravity | Creación y especificación técnica inicial del Orquestador de Módulo con paralelismo por etapa, trazabilidad `n8nModuleExecutionId` y modos de reejecución (`FULL`, `RETRY_FAILED`, `RETRY_ALL`). | `[Fase 2: Motor Orquestador de Módulo]` |

### Workflow Information
*   **Owner:** Sebastian
*   **Environments:**
    *   Development Cloud
    *   Development On-Premise
    *   Production: On-Premise

---

## 2. DESCRIPCIÓN FUNCIONAL

El workflow `dataFAST_ModuleOrchestrator` es el **Motor Orquestador de Alto Nivel** responsable de coordinar la ejecución agrupada por etapas (`moduleStage`) de múltiples procesos de negocio en la plataforma **dataFAST**.

Sus principales funciones son:
1. **Punto de Entrada Unificado:** Escucha peticiones de ejecución por módulo a través de Webhook HTTP (`POST /webhook/module-orchestrator`).
2. **Generación de Trazabilidad Central:** Asigna un identificador de ejecución único de módulo `moduleExecutionId` (UUID v4) y propaga el ID nativo de n8n `n8nModuleExecutionId` (`$execution.id`).
3. **Agregación por Etapas (`moduleStage`):** Consulta los planos en `Datafastprocess`, agrupa los procesos por su nivel de etapa (`moduleStage` ascendente) y evalúa su paralelismo.
4. **Ejecución Simultánea en Paralelo:** Dispara simultáneamente todas las peticiones HTTP a los ejecutores de procesos (`dataFAST`) que comparten la misma etapa.
5. **Control de Errores y Transiciones:** Bloquea el avance a etapas posteriores si se detecta un fallo (`FAILED`) en cualquier proceso de la etapa actual.
6. **Soporte de Reejecución (`RETRY_FAILED` / `RETRY_ALL`):** Permite relanzar únicamente los procesos que fallaron o reiniciar todo el módulo con una nueva firma de ejecución.

---

### 2.1 Cómo probar (G3)

El disparador manual y su fixture (`Trigger_Manual_Test`, `Code_TestWebhookFixture`) se eliminaron del lienzo. Se prueba con un POST al webhook:

```bash
curl -X POST https://app.sidis.ai/sidis/workflow/webhook/module-orchestrator -H 'Content-Type: application/json' \
  -d '{"moduleName":"<modulo>","operationDate":"2026-07-01","mode":"FULL","triggeredBy":"manual_test","customParameters":{}}'
```

El ACK devuelve `moduleExecutionId` y `n8nModuleExecutionId`.

## 3. DIAGRAMA DE FLUJO (LÓGICA)

```mermaid
graph TD
    Trigger[Webhook POST: /webhook/module-orchestrator] --> InitParams[Code: Code_InitParams]
    
    InitParams --> FetchDB[(MongoDB: Datafastprocess por moduleName)]
    FetchDB --> GroupStages[Code: Code_GroupAndFilterStages]
    
    GroupStages --> CheckExist{¿Existen procesos?}
    CheckExist -->|No| Err404[Respond: Respond_ErrorNotFound 404]
    CheckExist -->|Sí| AckMod[Respond: Respond_ModuleAccepted 200 — ACK inmediato]
    AckMod --> SplitLoop[Loop: Loop_SplitStages]
    
    subgraph Iteración por Etapas (moduleStage ASC, en background tras el ACK)
        SplitLoop --> PrepDispatch[Code: Code_PrepareStageDispatch]
        PrepDispatch --> HTTPCalls[HTTP Request: Call dataFAST via ruta fija datafast-entry]
        HTTPCalls --> WaitExec[Wait: Wait_StageExecution]
        WaitExec --> VerifyStatus[(MongoDB: Datafastprocessmetrics por moduleExecutionId)]
        VerifyStatus --> EvalStage[Code: Code_EvaluateStage]
        EvalStage --> CheckFail{¿Algún proceso FAILED?}
        CheckFail -->|Sí| ErrMod[Respond: Respond_ModuleFailed 500 — sin receptor HTTP real]
        CheckFail -->|No| SplitLoop
    end
    
    SplitLoop -->|Fin de Etapas| SuccessMod[Respond: Respond_Success 200 — sin receptor HTTP real]
```

> **Nota:** desde `beta 0.0.2`, `Respond_ModuleAccepted` es la única respuesta HTTP real del workflow. Los antiguos `Respond_Success`/`Respond_ModuleFailed` (que quedaban disparando un segundo `respondToWebhook` sin receptor, tras terminar todas las etapas) se reemplazaron por `NoOp_ModuleSuccessEnd`/`NoOp_ModuleFailedEnd` — marcadores de fin de ejecución sin efecto de red, evitando el antipatrón de `respondToWebhook` tardíos. El resultado real del módulo debe consultarse por polling externo contra `Datafastprocessmetrics` filtrando por `moduleExecutionId` (patrón usado por `sequential_dates_controller`).

---

## 4. DETALLE TÉCNICO DE OPERACIONES (NODO POR NODO)

* **`Webhook_ModuleOrchestrator`**: Endpoint público que escucha las peticiones HTTP POST entrantes.
* **`Code_InitParams`**: Normaliza parámetros de entrada, genera un UUID v4 para `moduleExecutionId` (si no se especifica) y captura `$execution.id` como `n8nModuleExecutionId`.
* **`MongoDB_ReadModuleProcesses`**: Consulta la colección `Datafastprocess` en MongoDB Atlas filtrando por `{ moduleName: $json.moduleName }`.
* **`Code_GroupAndFilterStages`**: Agrupa los procesos devueltos por `moduleStage` en orden ascendente y valida estrictamente que cada proceso cuente con su `webhookUrl` definida. Si algún proceso carece de ella, aborta retornando error con código 400.
* **`If_ModuleHasProcesses`**: Bifurca el flujo si no se encontraron procesos o si ocurrió un error de validación de configuración.
* **`Respond_ErrorNotFound`**: Retorna una respuesta HTTP de error (404 si el módulo no existe, 400 si faltan `webhookUrl`s) detallando la causa antes de iniciar cualquier ejecución.
* **`Respond_ModuleAccepted`**: ACK HTTP 200 inmediato (`{status: "accepted", moduleName, moduleExecutionId, n8nModuleExecutionId, operationDate}`), disparado una vez superada la validación de procesos y URLs — antes de iniciar el loop de etapas.
* **`Loop_SplitStages`**: Itera secuencialmente sobre cada etapa (`moduleStage`), ya en background tras el ACK.
* **`Code_PrepareStageDispatch`**: Genera un ítem independiente por cada proceso de la etapa actual con su `webhookUrl` correspondiente.
* **`HTTP_CallProcessExecutor`**: Emite peticiones HTTP POST en paralelo hacia la URL dinámica `={{ $json.webhookUrl }}` de cada proceso (sin URLs fijas en el código), inyectando `processName`, `processType` y variables de trazabilidad. Desde beta 0.0.12 con `onError: continueRegularOutput` y sin reintento (R-NET1).
* **`Wait_StageExecution`**: Espera la ejecución y estabilización de los métricos en base de datos.
* **`MongoDB_VerifyStageStatus`**: Consulta `Datafastprocessmetrics` filtrando por `moduleExecutionId`.
* **`Code_EvaluateStage`**: Evalúa si todos los procesos de la etapa concluyeron con estado `SUCCESS` o si ocurrió algún fallo (`FAILED`).
* **`If_StageFailed`**: Interrumpe la ejecución del módulo en caso de fallos.
* **`Error_ModuleFailed`** (antes `NoOp_ModuleFailedEnd`, beta 0.0.11): Stop and Error. Marca el fin del módulo en FAILED y termina la ejecución en error, con el mensaje `El modulo <nombre> (moduleExecutionId <id>) termino en FAILED. Procesos fallidos [...]. Procesos completados [...]`, para que el workflow de errores global avise. Sin efecto de red: `Respond_ModuleAccepted` ya respondió al llamador. Solo se alcanza cuando ya no hay procesos en curso.
* **`Loop_SplitStages`** (salida `done`): queda sin conectar a propósito; marca el fin del módulo en SUCCESS una vez completadas todas las etapas (el `NoOp_ModuleSuccessEnd` se quitó en G3).

---

## 5. CONTRATO DE VARIABLES Y EJEMPLOS DE USO

### Payload de Entrada (Webhook):
```json
{
  "moduleName": "Modulo_Finanzas",
  "operationDate": "2026-07-27T00:00:00.000Z",
  "mode": "FULL",
  "moduleExecutionId": null,
  "triggeredBy": "manual_datafast",
  "customParameters": {}
}
```

### Respuesta ACK Inmediata (HTTP 200, `Respond_ModuleAccepted` — única respuesta HTTP real):
```json
{
  "status": "accepted",
  "moduleName": "Modulo_Finanzas",
  "moduleExecutionId": "a3f89e21-4d10-4b8c-9e12-881fa2c4e510",
  "n8nModuleExecutionId": "129845",
  "operationDate": "2026-07-27T00:00:00.000Z",
  "timestamp": "2026-07-27T18:00:00.000Z"
}
```

El resultado final (`SUCCESS`/`FAILED` de todas las etapas) debe consultarse por polling externo contra `Datafastprocessmetrics` filtrando por `moduleExecutionId`, ya que `Respond_Success`/`Respond_ModuleFailed` no tienen receptor HTTP tras el ACK.
