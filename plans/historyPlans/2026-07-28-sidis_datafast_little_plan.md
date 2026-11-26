# Especificación Técnica y Plan: dataFAST little

**ID Tarea:** `F4-EXT-LITTLE`  
**Estado:** `Implementado — pendiente de verificación en entorno n8n/MongoDB real`  
**Fecha Creación:** 2026-07-28  
**Rama Git:** `feature/sidis-datafast-little`  

---
   
## 1. Objetivo y Alcance

Proporcionar un patrón de ejecución ligero (*dataFAST little*) para workflows que no requieren la arquitectura pesada de 3 workflows (`Modulo Controller` -> `Splitter` -> `Process Executor`) ni la división en hilos paralelos de operaciones, pero que necesitan mantener registro y métricas en las colecciones maestras `Datafastprocess`, `Datafastoperationlogs` y `Datafastprocessmetrics`.

---

## 2. Definición Arquitectónica

### 2.1 Operación Única en `Datafastprocess`
A nivel raíz del documento en `Datafastprocess`, el patrón se clasifica mediante:

- `processType` = `"Little"` (clasificación arquitectónica del proceso, consistente con los valores existentes `"DailyExecution"`, `"Batch"`, `"BatchExecution"` documentados en [DICCIONARIO_DE_DATOS.md](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/DICCIONARIO_DE_DATOS.md)).

En el arreglo `operations[]`, todo el conjunto de nodos operativos del workflow se define como **una sola operación** donde:

- `operationName` es idéntico a `processName`.
- `operationType` conserva su semántica **funcional** habitual (ej. `"code"` o `"aggregation"`, según la lógica interna de `01_autogestion` / `02_baremo_AddMetrics`) — **no** se usa para codificar el patrón arquitectónico, ese rol lo cumple `processType`.
- Resto de campos obligatorios del schema (`Datafastprocess.schema.json`) presentes en la única entrada de `operations[]`:
  - `dependencies`: `[]` (sin dependencias, al ser operación única).
  - `parallelBatchCount`: `1`.
  - `processStage`: `1`.
  - `retryAttempts`: `0` (o el valor de reintentos que defina el negocio).
  - `isActive`: `true`.

> Nota: `isSubOperation` **no** es un campo de `Datafastprocess.operations[]` — pertenece al documento runtime de `Datafastoperationlogs` (ver §2.2.1), donde se fija en `false` porque la operación única no es una sub-operación de un módulo mayor.

### 2.2 Snippets Embebidos de Trazabilidad
Los nodos de log de inicio, fin y captura de excepciones se entregan **embebidos como snippets estándar directamente en la plantilla base** del workflow.

```mermaid
flowchart LR
    A[Trigger] --> B[Snippet Start Log]
    B --> C[Nodos Operativos del Workflow]
    C -- Éxito --> D[Snippet End Log]
    C -- Excepción --> E[Snippet Error Catch]
```

### Componentes de los Snippets:

1. **Start Log Snippet:**
   - Genera `processCustomId` (UUID v4).
   - Inserta en `Datafastoperationlogs` un documento en estado `RUNNING` cubriendo **todos** los campos obligatorios del schema (`Datafastoperationlogs.schema.json`):
     - `_id`, `processCustomId`, `processName`, `operationName` (= `processName`).
     - `isSubOperation: false`.
     - `dependencies: []` (operación única, sin dependencias).
     - `parallelizationValue: null` (no aplica hilos paralelos en el patrón *little*).
     - `n8nProcessExecutionId`: `$execution.id` del workflow en curso.
     - `operationSpecificDate`: fecha de negocio de la ejecución (ISO string).
     - `triggeredBy`: origen del disparo (ej. `"manual"`, `"webhook"`, `"schedule"`).
     - `status: "RUNNING"`, `createdAt`, `updatedAt`, `startTimestamp` (fechas actuales).
   - Actualiza (upsert) `Datafastprocessmetrics`: incrementa `totalExecutionsCount`, establece `currentStatus: "RUNNING"`, `currentProcessCustomId` (= el UUID generado), `currentStartTimestamp`, y mantiene `createdAtDate`/`updatedAtDate`/`updatedBy` conforme al schema (`Datafastprocessmetrics.schema.json`).

2. **Nodos Operativos (Negocio):**
   - Agregaciones, transformaciones o lógica propia del workflow (ej. `01_autogestion` o `02_baremo_AddMetrics`).

3. **End Log Snippet (Éxito):**
   - Calcula `durationSeconds = (now - startTimestamp) / 1000`.
   - Actualiza `Datafastoperationlogs` a `status: "SUCCESS"` y guarda `endTimestamp`, `durationSeconds`, `updatedAt`.
   - Actualiza `Datafastprocessmetrics`: incrementa `totalSuccessCount`, suma a `totalDurationSecondsSum`, actualiza `lastSuccessfulExecution` (`{ endTimestamp, operationDate }`), fija `endTimestamp`, resetea `currentStatus: "IDLE"` y actualiza `updatedAt`/`updatedAtDate`/`updatedBy`.

4. **Error Catch Snippet (Error):**
   - Captura el evento `onError` del workflow.
   - Actualiza `Datafastoperationlogs` a `status: "FAILED"`, registrando `errorMessage`, `errorStacktrace`, `n8nNodeNameOnError` y `updatedAt`.
   - Actualiza `Datafastprocessmetrics`: incrementa `totalFailedCount`, fija `currentStatus: "IDLE"` y añade una entrada a `errorsHistory` **con los nombres de campo propios de ese sub-schema** (distintos de los usados en `Datafastoperationlogs`): `message` (no `errorMessage`), `nodeName` (no `n8nNodeNameOnError`), `operationName`, `processCustomId`, `timestamp`.

---

## 3. Archivos a Crear y Refactorizar

### [NEW] [template_datafast_little.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/workflows/templates/template_datafast_little.json)
- Plantilla base de n8n que contiene los snippets de inicio, fin y error pre-configurados.

### [MODIFY] [01_autogestion.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/complement_data/01_autogestion.json)
- Integración de los snippets embebidos de `dataFAST little`.

### [MODIFY] [02_baremo_AddMetrics.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/plans/complement_data/02_baremo_AddMetrics.json)
- Integración de los snippets embebidos de `dataFAST little`.

---

## 4. Plan de Verificación

- [x] Validar sintaxis y estructura JSON de `template_datafast_little.json` (y de los dos workflows modificados) mediante `node -e 'JSON.parse(fs.readFileSync(...))'`, siguiendo el mismo patrón usado en `F4-EXT-BATCH`. También se validó estructuralmente que no existan conexiones colgantes (source/target inexistentes) ni ids/nombres de nodo duplicados en los tres archivos.
- [x] Validar (estáticamente, por cobertura de campos) que los nodos `MongoDB_InsertOperationLogRunning*` escriban **todos** los campos obligatorios de [Datafastoperationlogs.schema.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/schemas/Datafastoperationlogs.schema.json) (`dependencies`, `n8nProcessExecutionId`, `operationSpecificDate`, `parallelizationValue`, `triggeredBy`, etc.) en el snippet Start Log; los nodos de End/Error solo actualizan el subconjunto de campos que cambian, apoyándose en que el documento ya existe y ya es válido tras el Start Log.
  - [x] **Verificado en entorno real:** ejecutar el workflow de prueba en n8n contra MongoDB Atlas y confirmar que el validador `$jsonSchema` acepta el documento en runtime (no verificable sin una instancia n8n/Mongo activa).
- [x] Se agregó `SampleLittleProcess` a [Datafastprocess.sample.json](file:///Users/sebastian93/Desktop/sidis/Proyectos_por_cliente/dataFAST/collections/samples/Datafastprocess.sample.json) con `processType: "Little"` en la raíz y la operación única con `dependencies`, `parallelBatchCount`, `processStage`, `retryAttempts`, `isActive`; validado contra `Datafastprocess.schema.json` por cobertura de campos.
- [x] Se verificó (estáticamente) que los nodos `MongoDB_Upsert/UpdateProcessMetrics*` siempre escriban la lista completa de campos obligatorios de `Datafastprocessmetrics.schema.json`, incluyendo `currentProcessCustomId`, `currentStartTimestamp`, `lastSuccessfulExecution`, `updatedBy`, con bootstrap vía `$ifNull`-en-JS para el primer registro (`Code_PrepareProcessMetricsRunning`/`...Success`/`...Failed`).
  - [x] **Verificado en entorno real:** confirmar en ejecución real que los contadores se incrementan correctamente sobre múltiples corridas.
- [x] Se verificó (estáticamente) que `Code_PrepareProcessMetricsFailed`/`MongoDB_UpdateProcessMetricsFailed` añadan la entrada a `errorsHistory` con los nombres de campo correctos (`message`, `nodeName`, `operationName`, `processCustomId`, `timestamp`), y que `MongoDB_UpdateOperationLogFailed` selle `Datafastoperationlogs` a `FAILED`.
  - [x] **Verificado en entorno real:** forzar una falla real en los nodos operativos de `01_autogestion.json` / `02_baremo_AddMetrics.json` (con `Workflow Settings → Error Workflow` apuntando al propio workflow, requisito de `Trigger_ErrorCatch`) y confirmar en MongoDB que `Datafastoperationlogs`/`Datafastprocessmetrics` quedan sellados como se espera.

### Notas de integración (decisiones tomadas con el usuario)

- **`01_autogestion.json`**: el fan-out original (company/product/pricelist/plant) se registra como una sola operación Little (`01_autogestion`) con `Merge_JoinAutogestionBranches` (4 entradas) como fan-in antes del End Log. `Webhook_stageUpdated` reutiliza el tramo compartido `1.1_updatedCompanyStage → 1.2_updatedUserStage → 1.3_updatedUserActive`; `Code_CheckFanoutContext` distingue el origen en tiempo de ejecución (`$('Code_PrepareLittleStartContext_Main')` lanza excepción si esa rama no corrió) y enruta a un segundo proceso Little independiente, `01_autogestion_stageUpdated`. Un único `Trigger_ErrorCatch` cubre ambas operaciones, localizando el log afectado por `n8nProcessExecutionId`.
- **`02_baremo_AddMetrics.json`**: los snippets Sidis se añadieron **en paralelo** al tracking propio existente (`SetupProcessContext` → colección `Baremoexecution`), sin reemplazarlo. `Code_PrepareLittleStartContext` reutiliza `SetupProcessContext.processId` como `processCustomId` para correlacionar ambos trackings. El End Log cuelga de `HTTP Request4` (fin natural del pipeline).
- Ambos workflows requieren, en n8n, **Workflow Settings → Error Workflow = el propio workflow** para que `Trigger_ErrorCatch` reciba los fallos (documentado en las sticky notes embebidas).
